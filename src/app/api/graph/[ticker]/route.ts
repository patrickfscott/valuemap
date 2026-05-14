import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { and, eq, inArray } from "drizzle-orm";
import { cacheGet, cacheSet } from "@/lib/kv";

export const runtime = "nodejs";

export interface GraphNode {
  id: string;
  type: "customer" | "supplier";
  ticker: string | null;
  name: string;
  sector: string | null;
  isPublic: boolean;
  isCenter: boolean;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  relationshipType: string;
  confidence: number;
  excerpt: string | null;
  sourceUrl: string | null;
  filingDate: string | null;
  sourceSection: string | null;
}

export interface GraphResponse {
  center: { ticker: string; name: string; sector: string | null };
  nodes: GraphNode[];
  edges: GraphEdge[];
}

async function fetchDirectSuppliers(customerCik: string) {
  const rels = await db
    .select()
    .from(schema.supplierRelationships)
    .where(eq(schema.supplierRelationships.customerCik, customerCik));

  // Look up supplier company data for resolved suppliers.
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
  return { rels, byCik };
}

export async function GET(
  req: NextRequest,
  { params }: { params: { ticker: string } },
) {
  const ticker = params.ticker.toUpperCase();
  const depthRaw = parseInt(req.nextUrl.searchParams.get("depth") ?? "1", 10);
  const depth = Math.min(2, Math.max(1, isNaN(depthRaw) ? 1 : depthRaw));

  const cacheKey = `graph:${ticker}:d${depth}`;
  const cached = await cacheGet<GraphResponse>(cacheKey);
  if (cached) return NextResponse.json(cached);

  const center = await db.query.companies.findFirst({
    where: and(eq(schema.companies.ticker, ticker), eq(schema.companies.inSp100, true)),
  });
  if (!center) {
    return NextResponse.json({ error: "Company not found" }, { status: 404 });
  }

  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];

  nodes.set(center.cik, {
    id: center.cik,
    type: "customer",
    ticker: center.ticker,
    name: center.name,
    sector: center.sector,
    isPublic: true,
    isCenter: true,
  });

  const { rels: level1Rels, byCik: level1ByCik } = await fetchDirectSuppliers(
    center.cik,
  );

  for (const rel of level1Rels) {
    const supplierId =
      rel.supplierCik ?? `raw:${rel.supplierNameRaw.toLowerCase()}`;
    if (!nodes.has(supplierId)) {
      if (rel.supplierCik) {
        const c = level1ByCik.get(rel.supplierCik);
        nodes.set(supplierId, {
          id: supplierId,
          type: "supplier",
          ticker: c?.ticker ?? null,
          name: c?.name ?? rel.supplierNameRaw,
          sector: c?.sector ?? null,
          isPublic: true,
          isCenter: false,
        });
      } else {
        nodes.set(supplierId, {
          id: supplierId,
          type: "supplier",
          ticker: null,
          name: rel.supplierNameRaw,
          sector: null,
          isPublic: false,
          isCenter: false,
        });
      }
    }
    edges.push({
      id: `e${rel.id}`,
      source: center.cik,
      target: supplierId,
      relationshipType: rel.relationshipType,
      confidence: rel.confidenceScore,
      excerpt: rel.excerpt,
      sourceUrl: rel.sourceUrl,
      filingDate: rel.filingDate,
      sourceSection: rel.sourceSection,
    });
  }

  if (depth >= 2) {
    // Expand suppliers of suppliers, but only for resolved (public, in S&P 100) suppliers.
    const expandCiks = Array.from(level1ByCik.values())
      .filter((c) => c.inSp100)
      .map((c) => c.cik);

    for (const cik of expandCiks) {
      const { rels: subRels, byCik: subByCik } = await fetchDirectSuppliers(cik);
      for (const rel of subRels) {
        const supplierId =
          rel.supplierCik ?? `raw:${rel.supplierNameRaw.toLowerCase()}`;
        if (supplierId === center.cik) continue;
        if (!nodes.has(supplierId)) {
          if (rel.supplierCik) {
            const c = subByCik.get(rel.supplierCik);
            nodes.set(supplierId, {
              id: supplierId,
              type: "supplier",
              ticker: c?.ticker ?? null,
              name: c?.name ?? rel.supplierNameRaw,
              sector: c?.sector ?? null,
              isPublic: true,
              isCenter: false,
            });
          } else {
            nodes.set(supplierId, {
              id: supplierId,
              type: "supplier",
              ticker: null,
              name: rel.supplierNameRaw,
              sector: null,
              isPublic: false,
              isCenter: false,
            });
          }
        }
        edges.push({
          id: `e${rel.id}`,
          source: cik,
          target: supplierId,
          relationshipType: rel.relationshipType,
          confidence: rel.confidenceScore,
          excerpt: rel.excerpt,
          sourceUrl: rel.sourceUrl,
          filingDate: rel.filingDate,
          sourceSection: rel.sourceSection,
        });
      }
    }
  }

  const response: GraphResponse = {
    center: { ticker: center.ticker!, name: center.name, sector: center.sector },
    nodes: Array.from(nodes.values()),
    edges,
  };

  await cacheSet(cacheKey, response, 3600);
  return NextResponse.json(response);
}
