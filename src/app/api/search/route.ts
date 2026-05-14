import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { sql, eq } from "drizzle-orm";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 1) return NextResponse.json({ results: [] });

  const pattern = `%${q.toLowerCase()}%`;
  const rows = await db
    .select({
      ticker: schema.companies.ticker,
      name: schema.companies.name,
      sector: schema.companies.sector,
    })
    .from(schema.companies)
    .where(
      sql`${schema.companies.inSp100} = true AND (lower(${schema.companies.ticker}) LIKE ${pattern} OR lower(${schema.companies.name}) LIKE ${pattern})`,
    )
    .limit(10);

  // Rank: exact ticker first, then prefix matches.
  const ql = q.toLowerCase();
  rows.sort((a, b) => {
    const at = a.ticker?.toLowerCase() ?? "";
    const bt = b.ticker?.toLowerCase() ?? "";
    if (at === ql) return -1;
    if (bt === ql) return 1;
    if (at.startsWith(ql) && !bt.startsWith(ql)) return -1;
    if (bt.startsWith(ql) && !at.startsWith(ql)) return 1;
    return 0;
  });

  return NextResponse.json({ results: rows });
}
