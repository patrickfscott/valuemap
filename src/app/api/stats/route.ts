import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { sql, eq } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const [companyRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.companies)
    .where(eq(schema.companies.inSp100, true));
  const [processedRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.companies)
    .where(
      sql`${schema.companies.inSp100} = true AND ${schema.companies.lastProcessedAt} IS NOT NULL`,
    );
  const [relRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(schema.supplierRelationships);
  const [lastRefreshRow] = await db
    .select({ ts: sql<Date | null>`max(${schema.companies.lastProcessedAt})` })
    .from(schema.companies);

  return NextResponse.json({
    sp100Total: companyRow?.count ?? 0,
    processed: processedRow?.count ?? 0,
    relationships: relRow?.count ?? 0,
    lastRefresh: lastRefreshRow?.ts ?? null,
  });
}
