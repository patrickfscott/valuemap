import { NextResponse } from "next/server";

export const runtime = "nodejs";

// Placeholder cron handler. The actual 10-K ingestion exceeds Vercel's
// serverless time limits, so the cron job is informational and the heavy
// lifting still runs via `npm run ingest` on a workstation or GitHub Action.
export async function GET() {
  return NextResponse.json({
    ok: true,
    message:
      "Cron tick received. Run scripts/ingest.ts on a workstation or via GitHub Actions to refresh data.",
    at: new Date().toISOString(),
  });
}
