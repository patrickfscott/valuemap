import Link from "next/link";
import { db, schema } from "@/db";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Graph } from "@/components/Graph";
import { SearchBar } from "@/components/SearchBar";
import { sectorColor } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function CompanyPage({
  params,
}: {
  params: { ticker: string };
}) {
  const ticker = params.ticker.toUpperCase();
  const company = await db.query.companies.findFirst({
    where: and(
      eq(schema.companies.ticker, ticker),
      eq(schema.companies.inSp100, true),
    ),
  });
  if (!company) notFound();

  return (
    <div className="flex-1 flex flex-col">
      <div className="border-b">
        <div className="container mx-auto py-4 flex items-center gap-4 flex-wrap">
          <Link
            href="/"
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            ← Back
          </Link>
          <div className="flex items-center gap-3">
            <span
              className="size-3 rounded-full"
              style={{ background: sectorColor(company.sector) }}
            />
            <span className="font-mono font-semibold">{company.ticker}</span>
            <span className="text-lg font-medium">{company.name}</span>
            <span className="text-xs text-muted-foreground">
              {company.sector}
            </span>
          </div>
          <div className="ml-auto w-full md:w-96">
            <SearchBar />
          </div>
        </div>
        {company.last10kDate && (
          <div className="container mx-auto pb-3 text-xs text-muted-foreground">
            Data from 10-K filed {company.last10kDate}
            {company.last10kAccession && (
              <>
                {" · "}
                <span className="font-mono">{company.last10kAccession}</span>
              </>
            )}
          </div>
        )}
      </div>
      <Graph ticker={ticker} />
    </div>
  );
}
