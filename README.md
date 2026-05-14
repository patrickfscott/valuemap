# SupplyChainMap

Interactive visualization of supplier relationships among **S&P 100** companies, extracted from their most recent **10-K** filings via SEC EDGAR + an LLM.

This is a v1 scope: 100 large-cap US companies, one filing each, no earnings call transcripts. The goal is to validate extraction quality on a tractable universe before scaling.

## Stack

- **Next.js 14** (App Router), TypeScript, Tailwind CSS
- **React Flow** (`@xyflow/react`) + `d3-force` for the network graph
- **Vercel Postgres** via **Drizzle ORM**
- **Vercel KV** for query-result caching
- **Anthropic Claude** (tool use) for supplier extraction
- Ingestion runs **outside** the Vercel runtime (10-Ks are too slow for serverless timeouts) — `npm run ingest` on a workstation or via GitHub Actions

## Project layout

```
data/sp100.json          # S&P 100 tickers + sectors
drizzle/0000_init.sql    # initial schema migration
scripts/
  seed-sp100.ts          # load S&P 100 → companies table (resolves CIKs)
  ingest.ts              # end-to-end 10-K fetch → parse → extract → resolve → save
src/
  db/                    # Drizzle schema + client
  lib/
    sec.ts               # SEC EDGAR client with 10 req/s rate limiter
    parser.ts            # 10-K HTML → plaintext, section slicing
    extractor.ts         # Claude tool-use call for structured extraction
    resolver.ts          # supplier-name → CIK fuzzy resolver (S&P 100 first, then full SEC universe)
    kv.ts                # Vercel KV helpers
    utils.ts             # sector palette + cn()
  app/
    page.tsx             # landing page
    company/[ticker]/    # graph view
    api/                 # search, graph, company, stats, admin
  components/
    SearchBar.tsx
    Graph.tsx            # React Flow + d3-force layout + sidebar
```

## Local setup

1. Install deps:
   ```bash
   npm install
   ```

2. Copy env template and fill in values:
   ```bash
   cp .env.example .env
   ```
   You need:
   - `ANTHROPIC_API_KEY` — for the supplier extractor
   - `POSTGRES_URL` — any Postgres works locally; Vercel Postgres for production
   - `KV_REST_API_URL` / `KV_REST_API_TOKEN` — optional; KV is best-effort cache
   - `SEC_USER_AGENT` — **required by the SEC**, format `"AppName your.email@example.com"`

3. Create the schema:
   ```bash
   # option A: apply the hand-written initial migration
   psql "$POSTGRES_URL" -f drizzle/0000_init.sql
   # option B: let Drizzle push the schema directly
   npm run db:push
   ```

4. Seed the S&P 100 (this hits SEC once to resolve CIKs):
   ```bash
   npm run seed
   ```

5. Run the ingestion pipeline. Start with a 5-company smoke test:
   ```bash
   npm run ingest -- --tickers AAPL,TSLA,NVDA,F,BA
   ```
   Then run the full S&P 100:
   ```bash
   npm run ingest
   ```
   Flags:
   - `--tickers AAPL,TSLA` — restrict to a comma-separated list
   - `--limit 10` — process only the first N companies
   - `--force` — re-process even if the same accession was processed in the last 90 days

6. Start the dev server:
   ```bash
   npm run dev
   ```

## How extraction works

For each company:

1. `findLatest10K(cik)` looks up the most recent 10-K filing via `data.sec.gov/submissions/CIK{padded}.json`.
2. The primary document HTML is downloaded with a 10 req/s rate-limited client (`User-Agent` header required by the SEC).
3. `extractSections()` strips HTML with cheerio, converts to plaintext, and slices out **Item 1 (Business)** and **Item 1A (Risk Factors)** — the two places suppliers are most commonly disclosed.
4. Each section is sent to Claude (`claude-sonnet-4-6`) with a `extract_suppliers` tool call. The tool schema enforces structured JSON: `supplier_name`, `relationship_type`, `confidence`, `excerpt`.
5. `resolveSupplierName()` tries to match each extracted name against the S&P 100, then the full SEC ticker universe, using a normalized exact match then a Fuse.js fuzzy match. Unresolved names land in `unresolved_suppliers` for review.
6. All relationships for that filing are written transactionally (replace-by-accession to make the run idempotent).

## API routes

| Route | Description |
| --- | --- |
| `GET /api/search?q=…` | Autocomplete over S&P 100 names and tickers. |
| `GET /api/graph/{ticker}?depth=1\|2` | Returns `{ center, nodes, edges }` for the graph view. Depth 2 expands suppliers-of-suppliers for any S&P 100 supplier. Cached in KV for 1 hour. |
| `GET /api/company/{ticker}` | Full relationship list with excerpts and source URLs. |
| `GET /api/stats` | Mapped-company count, relationship count, last refresh timestamp. |
| `POST /api/admin/refresh/{cik}` | Stub; requires `Authorization: Bearer $ADMIN_TOKEN`. Returns a message telling you to run `npm run ingest` locally because the Vercel function timeout is too short for 10-K extraction. |
| `GET /api/cron/refresh` | Weekly Vercel Cron tick (see `vercel.json`); informational only. |

## Deploying to Vercel

1. `vercel link` the project.
2. Create a **Vercel Postgres** database and a **Vercel KV** store; copy their env vars to the project.
3. Set `ANTHROPIC_API_KEY` and `SEC_USER_AGENT` in the project settings.
4. Apply the schema once (`psql "$POSTGRES_URL" -f drizzle/0000_init.sql`) and run `npm run seed` once locally against the production database.
5. Deploy: `vercel deploy --prod`.
6. Re-run `npm run ingest` whenever you want fresh data. A weekly Vercel Cron at `/api/cron/refresh` is included as a placeholder hook — wire it up to a GitHub Action that triggers `npm run ingest` if you want fully automated refreshes.

## Costs (rough)

- **SEC EDGAR**: free.
- **Anthropic API**: roughly **$5–15** to process all 100 companies once end-to-end with `claude-sonnet-4-6`. Two sections (Business + Risk Factors) per company, capped at ~30K tokens each.
- **Vercel Postgres / KV**: free tier is enough for v1.

## Caveats

- 10-K disclosure is uneven. Many filings say only "we rely on a limited number of suppliers" without names — there's nothing to extract. The graph will be sparse for companies in commoditized supply chains (banks, software, retailers).
- Every relationship has a `confidence_score` and a `filing_date`. Treat anything below ~0.7 as "worth verifying."
- Earnings call transcripts are out of scope for v1 due to licensing.
- Re-ingestion is run by hand. The cron hook on Vercel only logs a tick; the heavy lifting still belongs on a workstation.

## License

Internal / experimental.
