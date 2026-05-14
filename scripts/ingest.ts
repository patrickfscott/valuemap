import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "@vercel/postgres";
import { drizzle } from "drizzle-orm/vercel-postgres";
import { and, eq, gte, sql as dsql } from "drizzle-orm";
import Anthropic from "@anthropic-ai/sdk";
import * as schema from "../src/db/schema";
import {
  fetchCompanyTickers,
  findLatest10K,
  fetchFilingDocument,
} from "../src/lib/sec";
import { extractSections } from "../src/lib/parser";
import { extractSuppliersFromSection } from "../src/lib/extractor";
import {
  buildResolverIndex,
  resolveSupplierName,
  type ResolvedCompany,
} from "../src/lib/resolver";

interface Sp100Entry {
  ticker: string;
  name: string;
  sector: string;
}

function makeDb() {
  return drizzle(sql, { schema });
}

interface CliOptions {
  force: boolean;
  limit?: number;
  tickers?: string[];
}

function parseArgs(): CliOptions {
  const opts: CliOptions = { force: false };
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--force") opts.force = true;
    else if (a === "--limit") opts.limit = parseInt(args[++i], 10);
    else if (a === "--tickers") opts.tickers = args[++i].split(",");
  }
  return opts;
}

async function main() {
  const opts = parseArgs();
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY is required");
  }
  if (!process.env.POSTGRES_URL) {
    throw new Error("POSTGRES_URL is required");
  }

  const db = makeDb();
  const anthropic = new Anthropic();

  const sp100: Sp100Entry[] = JSON.parse(
    readFileSync(join(process.cwd(), "data/sp100.json"), "utf8"),
  );

  console.log("Fetching SEC ticker map for resolver...");
  const allTickers = await fetchCompanyTickers();
  const byTicker = new Map(allTickers.map((t) => [t.ticker, t]));

  const sp100Resolved: ResolvedCompany[] = sp100
    .map((s) => {
      const sec =
        byTicker.get(s.ticker) ??
        byTicker.get(s.ticker.replace(".", "-")) ??
        byTicker.get(s.ticker.replace(".", ""));
      if (!sec) return null;
      return {
        cik: String(sec.cik_str).padStart(10, "0"),
        ticker: s.ticker,
        name: s.name,
        inSp100: true,
      };
    })
    .filter((x): x is ResolvedCompany => !!x);

  const resolverIndex = buildResolverIndex(sp100Resolved, allTickers);

  let targets = sp100Resolved;
  if (opts.tickers) {
    const set = new Set(opts.tickers.map((t) => t.toUpperCase()));
    targets = targets.filter((c) => set.has(c.ticker));
  }
  if (opts.limit) targets = targets.slice(0, opts.limit);

  console.log(`Ingesting ${targets.length} companies...`);

  const cutoff = new Date(Date.now() - 90 * 24 * 3600 * 1000);

  for (const company of targets) {
    console.log(`\n=== ${company.ticker} (${company.name}) cik=${company.cik}`);
    try {
      const latest = await findLatest10K(company.cik);
      if (!latest) {
        console.log("  no 10-K found, skipping");
        continue;
      }
      console.log(
        `  latest 10-K: ${latest.accessionNumber} dated ${latest.filingDate}`,
      );

      if (!opts.force) {
        const already = await db
          .select()
          .from(schema.filingsProcessed)
          .where(
            and(
              eq(schema.filingsProcessed.cik, company.cik),
              eq(
                schema.filingsProcessed.accessionNumber,
                latest.accessionNumber,
              ),
              gte(schema.filingsProcessed.processedAt, cutoff),
            ),
          );
        if (already.length > 0) {
          console.log("  already processed within 90 days, skipping");
          continue;
        }
      }

      console.log("  downloading filing...");
      const html = await fetchFilingDocument(latest.url);
      const sections = extractSections(html);
      console.log(
        `  parsed sections: ${sections.map((s) => `${s.name}(${s.text.length})`).join(", ") || "none"}`,
      );

      if (sections.length === 0) {
        await recordProcessed(
          db,
          company.cik,
          latest.accessionNumber,
          "no_suppliers_found",
          "no parseable sections",
        );
        continue;
      }

      const allSuppliers: {
        section: string;
        supplier_name: string;
        relationship_type: string;
        confidence: number;
        excerpt: string;
      }[] = [];

      for (const section of sections) {
        console.log(`  extracting from ${section.name}...`);
        const extracted = await extractSuppliersFromSection({
          companyName: company.name,
          ticker: company.ticker,
          sectionName: section.name,
          sectionText: section.text,
          client: anthropic,
        });
        console.log(`    found ${extracted.length} candidates`);
        for (const s of extracted) {
          allSuppliers.push({ section: section.name, ...s });
        }
      }

      if (allSuppliers.length === 0) {
        await recordProcessed(
          db,
          company.cik,
          latest.accessionNumber,
          "no_suppliers_found",
        );
        continue;
      }

      // Dedupe by normalized supplier name, keeping highest confidence.
      const deduped = new Map<string, (typeof allSuppliers)[number]>();
      for (const s of allSuppliers) {
        const key = s.supplier_name.toLowerCase().trim();
        const existing = deduped.get(key);
        if (!existing || s.confidence > existing.confidence) {
          deduped.set(key, s);
        }
      }

      let resolved = 0;
      let unresolved = 0;
      const rows: schema.NewSupplierRelationship[] = [];

      for (const s of deduped.values()) {
        const match = resolveSupplierName(s.supplier_name, resolverIndex);
        if (match && match.cik !== company.cik) {
          // Ensure the matched supplier exists in the companies table.
          await db
            .insert(schema.companies)
            .values({
              cik: match.cik,
              ticker: match.ticker,
              name: match.name,
              inSp100: match.inSp100,
            })
            .onConflictDoNothing();
          rows.push({
            customerCik: company.cik,
            supplierNameRaw: s.supplier_name,
            supplierCik: match.cik,
            supplierIsPublic: true,
            confidenceScore: s.confidence,
            relationshipType: s.relationship_type,
            excerpt: s.excerpt,
            sourceSection: s.section,
            sourceAccession: latest.accessionNumber,
            sourceUrl: latest.url,
            filingDate: latest.filingDate,
          });
          resolved++;
        } else {
          rows.push({
            customerCik: company.cik,
            supplierNameRaw: s.supplier_name,
            supplierCik: null,
            supplierIsPublic: false,
            confidenceScore: s.confidence,
            relationshipType: s.relationship_type,
            excerpt: s.excerpt,
            sourceSection: s.section,
            sourceAccession: latest.accessionNumber,
            sourceUrl: latest.url,
            filingDate: latest.filingDate,
          });
          await db
            .insert(schema.unresolvedSuppliers)
            .values({ nameRaw: s.supplier_name })
            .onConflictDoUpdate({
              target: schema.unresolvedSuppliers.nameRaw,
              set: {
                occurrenceCount: dsql`${schema.unresolvedSuppliers.occurrenceCount} + 1`,
              },
            });
          unresolved++;
        }
      }

      // Replace prior relationships for this customer from this accession.
      await db
        .delete(schema.supplierRelationships)
        .where(
          and(
            eq(schema.supplierRelationships.customerCik, company.cik),
            eq(
              schema.supplierRelationships.sourceAccession,
              latest.accessionNumber,
            ),
          ),
        );
      if (rows.length) {
        await db.insert(schema.supplierRelationships).values(rows);
      }

      await db
        .update(schema.companies)
        .set({
          last10kAccession: latest.accessionNumber,
          last10kDate: latest.filingDate,
          lastProcessedAt: new Date(),
        })
        .where(eq(schema.companies.cik, company.cik));

      await recordProcessed(
        db,
        company.cik,
        latest.accessionNumber,
        "success",
      );

      console.log(
        `  saved ${rows.length} relationships (resolved=${resolved}, unresolved=${unresolved})`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  ERROR: ${msg}`);
      await recordProcessed(db, company.cik, "error", "error", msg).catch(
        () => {},
      );
    }
  }

  console.log("\nIngestion complete.");
}

async function recordProcessed(
  db: ReturnType<typeof makeDb>,
  cik: string,
  accessionNumber: string,
  status: string,
  errorMessage?: string,
) {
  await db
    .insert(schema.filingsProcessed)
    .values({
      cik,
      accessionNumber,
      filingType: "10-K",
      extractionStatus: status,
      errorMessage: errorMessage ?? null,
    })
    .onConflictDoUpdate({
      target: [schema.filingsProcessed.cik, schema.filingsProcessed.accessionNumber],
      set: {
        processedAt: new Date(),
        extractionStatus: status,
        errorMessage: errorMessage ?? null,
      },
    });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
