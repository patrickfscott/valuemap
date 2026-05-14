import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { and, eq, inArray } from "drizzle-orm";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  { params }: { params: { ticker: string } },
) {
  const ticker = params.ticker.toUpperCase();
  const company = await db.query.companies.findFirst({
    where: and(
      eq(schema.companies.ticker, ticker),
      eq(schema.companies.inSp100, true),
    ),
  });
  if (!company) {
    return NextResponse.json({ error: "Company not found" }, { status: 404 });
  }

  const rels = await db
    .select()
    .from(schema.supplierRelationships)
    .where(eq(schema.supplierRelationships.customerCik, company.cik));

  const supplierCiks = Array.from(
    new Set(
      rels
        .map((r) => r.supplierCik)
        .filter((c): c is string => typeof c === "string"),
    ),
  );
  const supplierCompanies = supplierCiks.length
    ? await db
        .select()
        .from(schema.companies)
        .where(inArray(schema.companies.cik, supplierCiks))
    : [];
  const byCik = new Map(supplierCompanies.map((c) => [c.cik, c]));

  return NextResponse.json({
    company: {
      cik: company.cik,
      ticker: company.ticker,
      name: company.name,
      sector: company.sector,
      industry: company.industry,
      last10kAccession: company.last10kAccession,
      last10kDate: company.last10kDate,
      lastProcessedAt: company.lastProcessedAt,
    },
    relationships: rels.map((r) => ({
      id: r.id,
      supplierName: r.supplierCik
        ? byCik.get(r.supplierCik)?.name ?? r.supplierNameRaw
        : r.supplierNameRaw,
      supplierTicker: r.supplierCik ? byCik.get(r.supplierCik)?.ticker : null,
      supplierIsPublic: r.supplierIsPublic,
      relationshipType: r.relationshipType,
      confidence: r.confidenceScore,
      excerpt: r.excerpt,
      sourceSection: r.sourceSection,
      sourceUrl: r.sourceUrl,
      filingDate: r.filingDate,
    })),
  });
}
