import "dotenv/config";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "@vercel/postgres";
import { drizzle } from "drizzle-orm/vercel-postgres";
import { eq } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { fetchCompanyTickers } from "../src/lib/sec";

interface Sp100Entry {
  ticker: string;
  name: string;
  sector: string;
}

async function main() {
  const db = drizzle(sql, { schema });

  const path = join(process.cwd(), "data/sp100.json");
  const sp100: Sp100Entry[] = JSON.parse(readFileSync(path, "utf8"));
  console.log(`Loaded ${sp100.length} S&P 100 entries from data/sp100.json`);

  console.log("Fetching SEC company tickers map...");
  const tickerEntries = await fetchCompanyTickers();
  const byTicker = new Map(tickerEntries.map((t) => [t.ticker, t]));

  let inserted = 0;
  let updated = 0;
  let missing = 0;

  for (const entry of sp100) {
    // Some SEC ticker entries use a dot-free form (e.g. BRKB vs. BRK.B).
    const sec =
      byTicker.get(entry.ticker) ??
      byTicker.get(entry.ticker.replace(".", "-")) ??
      byTicker.get(entry.ticker.replace(".", ""));
    if (!sec) {
      console.warn(`  ! No CIK found for ${entry.ticker} (${entry.name})`);
      missing++;
      continue;
    }
    const cik = String(sec.cik_str).padStart(10, "0");

    const existing = await db.query.companies.findFirst({
      where: eq(schema.companies.cik, cik),
    });
    if (existing) {
      await db
        .update(schema.companies)
        .set({
          ticker: entry.ticker,
          name: entry.name,
          sector: entry.sector,
          inSp100: true,
        })
        .where(eq(schema.companies.cik, cik));
      updated++;
    } else {
      await db.insert(schema.companies).values({
        cik,
        ticker: entry.ticker,
        name: entry.name,
        sector: entry.sector,
        inSp100: true,
      });
      inserted++;
    }
  }

  console.log(
    `Done. Inserted: ${inserted}, updated: ${updated}, missing CIK: ${missing}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
