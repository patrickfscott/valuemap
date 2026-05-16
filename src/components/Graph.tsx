"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  type Node,
  type Edge,
  type NodeMouseHandler,
  type EdgeMouseHandler,
  Panel,
} from "@xyflow/react";
import * as d3 from "d3-force";
import Link from "next/link";
import { sectorColor, SECTOR_COLORS } from "@/lib/utils";

interface GraphNode {
  id: string;
  type: "customer" | "supplier";
  ticker: string | null;
  name: string;
  sector: string | null;
  isPublic: boolean;
  isCenter: boolean;
}
interface GraphEdge {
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
interface GraphResponse {
  center: { ticker: string; name: string; sector: string | null };
  nodes: GraphNode[];
  edges: GraphEdge[];
}

interface Selection {
  kind: "node" | "edge";
  node?: GraphNode;
  edge?: GraphEdge;
  sourceNode?: GraphNode;
  targetNode?: GraphNode;
}

function layout(nodes: GraphNode[], edges: GraphEdge[]) {
  const simNodes = nodes.map((n) => ({
    ...n,
    x: n.isCenter ? 0 : Math.random() * 400 - 200,
    y: n.isCenter ? 0 : Math.random() * 400 - 200,
    fx: n.isCenter ? 0 : null,
    fy: n.isCenter ? 0 : null,
  })) as Array<GraphNode & d3.SimulationNodeDatum & { fx: number | null; fy: number | null }>;

  const simEdges = edges.map((e) => ({ ...e }));

  const sim = d3
    .forceSimulation(simNodes)
    .force(
      "link",
      d3
        .forceLink(simEdges)
        .id((d: any) => d.id)
        .distance(180)
        .strength(0.6),
    )
    .force("charge", d3.forceManyBody().strength(-600))
    .force("collide", d3.forceCollide().radius(60))
    .force("center", d3.forceCenter(0, 0))
    .stop();

  for (let i = 0; i < 220; i++) sim.tick();

  return simNodes;
}

export function Graph({ ticker }: { ticker: string }) {
  const [data, setData] = useState<GraphResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [depth, setDepth] = useState(1);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/graph/${ticker}?depth=${depth}`)
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json()).error ?? "Failed");
        return r.json();
      })
      .then((d: GraphResponse) => {
        setData(d);
        setSelection(null);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [ticker, depth]);

  const flow = useMemo(() => {
    if (!data) return { nodes: [] as Node[], edges: [] as Edge[] };
    const positioned = layout(data.nodes, data.edges);
    const nodes: Node[] = positioned.map((n) => {
      const color = sectorColor(n.sector);
      const isCenter = n.isCenter;
      return {
        id: n.id,
        position: { x: n.x ?? 0, y: n.y ?? 0 },
        data: { label: renderLabel(n) },
        type: "default",
        style: {
          background: n.isPublic ? color : "transparent",
          color: n.isPublic ? "#fff" : "#0f172a",
          border: n.isPublic
            ? `2px solid ${color}`
            : `2px dashed ${color || "#94a3b8"}`,
          borderRadius: 12,
          padding: isCenter ? 14 : 8,
          fontSize: isCenter ? 14 : 12,
          fontWeight: isCenter ? 600 : 500,
          minWidth: isCenter ? 160 : 120,
          textAlign: "center" as const,
          opacity: n.isPublic ? 1 : 0.85,
        },
      };
    });
    const edges: Edge[] = data.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      style: {
        strokeWidth: 1 + e.confidence * 3,
        stroke: e.relationshipType === "concentration_risk" ? "#ef4444" : "#94a3b8",
      },
      animated: false,
    }));
    return { nodes, edges };
  }, [data]);

  const nodeById = useMemo(() => {
    const map = new Map<string, GraphNode>();
    data?.nodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [data]);

  const onNodeClick: NodeMouseHandler = useCallback(
    (_e, node) => {
      const n = nodeById.get(node.id);
      if (n) setSelection({ kind: "node", node: n });
    },
    [nodeById],
  );

  const onEdgeClick: EdgeMouseHandler = useCallback(
    (_e, edge) => {
      const found = data?.edges.find((ed) => ed.id === edge.id);
      if (found) {
        setSelection({
          kind: "edge",
          edge: found,
          sourceNode: nodeById.get(found.source),
          targetNode: nodeById.get(found.target),
        });
      }
    },
    [data, nodeById],
  );

  if (loading)
    return (
      <div className="flex-1 grid place-items-center text-muted-foreground">
        Loading graph…
      </div>
    );
  if (error)
    return (
      <div className="flex-1 grid place-items-center text-center">
        <div>
          <p className="text-lg font-medium">Couldn't load graph</p>
          <p className="text-sm text-muted-foreground mt-1">{error}</p>
          <Link href="/" className="mt-4 inline-block underline text-sm">
            Back to search
          </Link>
        </div>
      </div>
    );
  if (!data) return null;

  const hasEdges = data.edges.length > 0;

  return (
    <div className="flex-1 flex relative">
      <div className="flex-1 h-[calc(100vh-160px)] min-h-[500px]">
        <ReactFlow
          nodes={flow.nodes}
          edges={flow.edges}
          fitView
          onNodeClick={onNodeClick}
          onEdgeClick={onEdgeClick}
          nodesDraggable
          minZoom={0.2}
          maxZoom={2}
        >
          <Background gap={24} />
          <Controls />
          <MiniMap pannable zoomable />
          <Panel position="top-left" className="bg-background/80 backdrop-blur border rounded-md p-3 shadow-sm">
            <div className="text-xs font-medium mb-2">Depth</div>
            <div className="flex gap-1">
              {[1, 2].map((d) => (
                <button
                  key={d}
                  onClick={() => setDepth(d)}
                  className={`px-3 py-1 text-xs rounded ${
                    depth === d
                      ? "bg-foreground text-background"
                      : "bg-muted hover:bg-muted/70"
                  }`}
                >
                  {d}
                </button>
              ))}
            </div>
          </Panel>
          <Panel position="bottom-left" className="bg-background/80 backdrop-blur border rounded-md p-3 shadow-sm text-xs max-w-[220px]">
            <div className="font-medium mb-2">Legend</div>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="size-3 rounded border-2 border-slate-400 bg-slate-400" />
                <span>Public S&P 100</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="size-3 rounded border-2 border-dashed border-slate-400" />
                <span>Private / unmatched</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="block h-[2px] w-6 bg-red-500" />
                <span>Concentration risk</span>
              </div>
              <div className="pt-1 mt-1 border-t">
                <div className="font-medium mb-1">Sectors</div>
                <div className="grid grid-cols-1 gap-y-0.5">
                  {Object.entries(SECTOR_COLORS).slice(0, 6).map(([s, c]) => (
                    <div key={s} className="flex items-center gap-2">
                      <span className="size-2 rounded-full" style={{ background: c }} />
                      <span className="truncate">{s}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Panel>
        </ReactFlow>
      </div>

      <aside className="w-[340px] border-l p-5 overflow-y-auto bg-background">
        <SidebarBody
          ticker={ticker}
          data={data}
          selection={selection}
          hasEdges={hasEdges}
        />
      </aside>
    </div>
  );
}

function renderLabel(n: GraphNode) {
  if (n.ticker) {
    return (
      <div className="leading-tight">
        <div className="font-mono text-[11px] opacity-80">{n.ticker}</div>
        <div>{truncate(n.name, 26)}</div>
      </div>
    );
  }
  return <div className="leading-tight">{truncate(n.name, 28)}</div>;
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

function SidebarBody({
  ticker,
  data,
  selection,
  hasEdges,
}: {
  ticker: string;
  data: GraphResponse;
  selection: Selection | null;
  hasEdges: boolean;
}) {
  if (!selection) {
    return (
      <div className="space-y-3 text-sm">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">
          Viewing
        </div>
        <div>
          <div className="font-mono font-semibold">{data.center.ticker}</div>
          <div className="text-lg font-medium">{data.center.name}</div>
          <div className="text-muted-foreground text-xs">
            {data.center.sector}
          </div>
        </div>
        <p className="text-muted-foreground">
          Click a node or edge to see its source citation and excerpt.
        </p>
        {!hasEdges && (
          <div className="rounded-md border bg-muted/30 p-3 text-xs">
            No supplier relationships have been extracted for{" "}
            <span className="font-mono">{ticker}</span> yet. Run the ingestion
            script to populate this graph.
          </div>
        )}
      </div>
    );
  }

  if (selection.kind === "node" && selection.node) {
    const n = selection.node;
    return (
      <div className="space-y-3 text-sm">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">
          {n.isCenter ? "Center" : n.isPublic ? "Public supplier" : "Unmatched supplier"}
        </div>
        <div>
          {n.ticker && (
            <div className="font-mono font-semibold">{n.ticker}</div>
          )}
          <div className="text-lg font-medium">{n.name}</div>
          {n.sector && (
            <div className="text-muted-foreground text-xs">{n.sector}</div>
          )}
        </div>
        {n.ticker && !n.isCenter && (
          <Link
            href={`/company/${n.ticker}`}
            className="inline-block text-sm underline"
          >
            View this company's suppliers →
          </Link>
        )}
        {!n.isPublic && (
          <p className="text-xs text-muted-foreground">
            This supplier was named in a filing but couldn't be matched to a
            US-listed public company. It may be private, foreign, or a
            subsidiary.
          </p>
        )}
      </div>
    );
  }

  if (selection.kind === "edge" && selection.edge) {
    const e = selection.edge;
    return (
      <div className="space-y-3 text-sm">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">
          Supplier relationship
        </div>
        <div>
          <div className="text-base">
            <span className="font-medium">
              {selection.sourceNode?.name}
            </span>{" "}
            <span className="text-muted-foreground">←</span>{" "}
            <span className="font-medium">
              {selection.targetNode?.name}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded bg-muted px-2 py-0.5">
            {e.relationshipType.replace(/_/g, " ")}
          </span>
          <span className="rounded bg-muted px-2 py-0.5">
            confidence {Math.round(e.confidence * 100)}%
          </span>
          {e.sourceSection && (
            <span className="rounded bg-muted px-2 py-0.5">
              {e.sourceSection.replace(/_/g, " ")}
            </span>
          )}
        </div>
        {e.excerpt && (
          <blockquote className="border-l-2 pl-3 text-muted-foreground italic">
            "{e.excerpt}"
          </blockquote>
        )}
        <div className="text-xs space-y-1">
          {e.filingDate && (
            <div>
              Filed{" "}
              <span className="font-medium text-foreground">
                {e.filingDate}
              </span>
            </div>
          )}
          {e.sourceUrl && (
            <a
              href={e.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              View source filing on SEC.gov →
            </a>
          )}
        </div>
      </div>
    );
  }

  return null;
}
