import Link from "next/link";
import { sql, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { SearchBar } from "@/components/SearchBar";
import { sectorColor } from "@/lib/utils";

export const runtime = "nodejs";
export const revalidate = 300;

async function getStats() {
  try {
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

    return {
      sp100Total: companyRow?.count ?? 0,
      processed: processedRow?.count ?? 0,
      relationships: relRow?.count ?? 0,
      lastRefresh: lastRefreshRow?.ts ?? null,
    };
  } catch {
    return null;
  }
}

const EXAMPLES = [
  { ticker: "AAPL", name: "Apple", sector: "Information Technology" },
  { ticker: "TSLA", name: "Tesla", sector: "Consumer Discretionary" },
  { ticker: "NVDA", name: "Nvidia", sector: "Information Technology" },
];

export default async function Home() {
  const stats = await getStats();
  return (
    <div className="container mx-auto py-16 flex flex-col items-center">
      <h1 className="text-4xl md:text-5xl font-bold tracking-tight text-center max-w-3xl">
        Map the suppliers behind the S&P 100
      </h1>
      <p className="mt-4 text-muted-foreground text-center max-w-2xl">
        Search any S&P 100 company to see the supplier relationships disclosed
        in its latest 10-K filing, with the exact excerpt and a link back to
        SEC EDGAR.
      </p>

      <div className="mt-8 w-full flex justify-center">
        <SearchBar autoFocus />
      </div>

      <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-4 w-full max-w-2xl">
        {EXAMPLES.map((e) => (
          <Link
            key={e.ticker}
            href={`/company/${e.ticker}`}
            className="group rounded-lg border p-5 hover:shadow-sm transition"
          >
            <div className="flex items-center gap-2">
              <span
                className="size-3 rounded-full"
                style={{ background: sectorColor(e.sector) }}
              />
              <span className="font-mono font-semibold">{e.ticker}</span>
            </div>
            <div className="mt-1 text-sm text-muted-foreground">
              {e.name} →
            </div>
          </Link>
        ))}
      </div>

      {stats && (
        <div className="mt-12 text-sm text-muted-foreground flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
          <span>
            <strong className="text-foreground">{stats.processed}</strong> of{" "}
            {stats.sp100Total} companies mapped
          </span>
          <span>·</span>
          <span>
            <strong className="text-foreground">{stats.relationships}</strong>{" "}
            supplier relationships
          </span>
          {stats.lastRefresh && (
            <>
              <span>·</span>
              <span>
                last refresh{" "}
                {new Date(stats.lastRefresh).toLocaleDateString()}
              </span>
            </>
          )}
        </div>
      )}

      <p className="mt-10 text-xs text-muted-foreground max-w-xl text-center">
        Built from SEC 10-K filings via LLM extraction. v1 covers the S&P 100.
        Coverage is sparse where disclosures are vague — most filings only name
        suppliers when they exceed materiality thresholds.
      </p>
    </div>
  );
}
