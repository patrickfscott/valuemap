import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  { params }: { params: { cik: string } },
) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!process.env.ADMIN_TOKEN || token !== process.env.ADMIN_TOKEN) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  // Ingestion is too long-running for a serverless function — surface a clear
  // message instead of pretending to enqueue work that isn't actually wired up.
  return NextResponse.json({
    accepted: false,
    cik: params.cik,
    message:
      "Re-ingestion must be run via `npm run ingest -- --tickers <TICKER> --force` outside the Vercel runtime.",
  });
}
