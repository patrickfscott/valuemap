import Fuse from "fuse.js";
import type { CompanyTickerEntry } from "./sec";

export interface ResolvedCompany {
  cik: string;
  ticker: string;
  name: string;
  inSp100: boolean;
}

export interface ResolverIndex {
  sp100: ResolvedCompany[];
  all: ResolvedCompany[];
  sp100Fuse: Fuse<ResolvedCompany>;
  allFuse: Fuse<ResolvedCompany>;
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[,.]/g, " ")
    .replace(
      /\b(inc|corp|corporation|co|company|ltd|plc|holdings|llc|sa|nv|ag|the)\b/g,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();
}

export function buildResolverIndex(
  sp100Companies: ResolvedCompany[],
  allTickers: CompanyTickerEntry[],
): ResolverIndex {
  const sp100Tickers = new Set(sp100Companies.map((c) => c.ticker));
  const all: ResolvedCompany[] = allTickers.map((t) => ({
    cik: String(t.cik_str).padStart(10, "0"),
    ticker: t.ticker,
    name: t.title,
    inSp100: sp100Tickers.has(t.ticker),
  }));

  const fuseOpts = {
    includeScore: true,
    threshold: 0.35,
    keys: ["name", "ticker"],
  };
  return {
    sp100: sp100Companies,
    all,
    sp100Fuse: new Fuse(sp100Companies, fuseOpts),
    allFuse: new Fuse(all, fuseOpts),
  };
}

export function resolveSupplierName(
  rawName: string,
  index: ResolverIndex,
): ResolvedCompany | null {
  const normalized = normalize(rawName);
  if (normalized.length < 2) return null;

  for (const c of index.sp100) {
    if (normalize(c.name) === normalized) return c;
  }
  for (const c of index.all) {
    if (normalize(c.name) === normalized) return c;
    if (c.ticker.toLowerCase() === rawName.toLowerCase()) return c;
  }

  const sp100Hits = index.sp100Fuse.search(rawName, { limit: 1 });
  if (sp100Hits.length && (sp100Hits[0].score ?? 1) < 0.2) {
    return sp100Hits[0].item;
  }

  const allHits = index.allFuse.search(rawName, { limit: 1 });
  if (allHits.length && (allHits[0].score ?? 1) < 0.15) {
    return allHits[0].item;
  }

  return null;
}
