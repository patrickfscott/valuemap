const SEC_BASE = "https://www.sec.gov";
const SEC_DATA = "https://data.sec.gov";

const USER_AGENT =
  process.env.SEC_USER_AGENT ?? "SupplyChainMap [email protected]";

// Token-bucket rate limiter for SEC's 10 req/s ceiling.
// One request is allowed roughly every 110 ms with a small jitter buffer.
class RateLimiter {
  private last = 0;
  constructor(private minIntervalMs: number) {}
  async wait() {
    const now = Date.now();
    const elapsed = now - this.last;
    if (elapsed < this.minIntervalMs) {
      await new Promise((r) => setTimeout(r, this.minIntervalMs - elapsed));
    }
    this.last = Date.now();
  }
}

const limiter = new RateLimiter(120);

async function secFetch(url: string): Promise<Response> {
  await limiter.wait();
  const res = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      "Accept-Encoding": "gzip, deflate",
    },
  });
  if (!res.ok) {
    throw new Error(`SEC fetch failed (${res.status}): ${url}`);
  }
  return res;
}

export function padCik(cik: string | number): string {
  return String(cik).replace(/^0+/, "").padStart(10, "0");
}

export interface CompanyTickerEntry {
  cik_str: number;
  ticker: string;
  title: string;
}

export async function fetchCompanyTickers(): Promise<CompanyTickerEntry[]> {
  const res = await secFetch(`${SEC_BASE}/files/company_tickers.json`);
  const json = (await res.json()) as Record<string, CompanyTickerEntry>;
  return Object.values(json);
}

export interface SubmissionsResponse {
  cik: string;
  name: string;
  sicDescription?: string;
  filings: {
    recent: {
      accessionNumber: string[];
      filingDate: string[];
      reportDate: string[];
      form: string[];
      primaryDocument: string[];
    };
  };
}

export async function fetchSubmissions(
  cik: string,
): Promise<SubmissionsResponse> {
  const padded = padCik(cik);
  const res = await secFetch(`${SEC_DATA}/submissions/CIK${padded}.json`);
  return (await res.json()) as SubmissionsResponse;
}

export interface Latest10K {
  accessionNumber: string;
  filingDate: string;
  primaryDocument: string;
  url: string;
}

export async function findLatest10K(cik: string): Promise<Latest10K | null> {
  const subs = await fetchSubmissions(cik);
  const { form, accessionNumber, filingDate, primaryDocument } =
    subs.filings.recent;

  for (let i = 0; i < form.length; i++) {
    if (form[i] === "10-K") {
      const acc = accessionNumber[i];
      const accClean = acc.replace(/-/g, "");
      const doc = primaryDocument[i];
      const numericCik = String(parseInt(cik, 10));
      return {
        accessionNumber: acc,
        filingDate: filingDate[i],
        primaryDocument: doc,
        url: `${SEC_BASE}/Archives/edgar/data/${numericCik}/${accClean}/${doc}`,
      };
    }
  }
  return null;
}

export async function fetchFilingDocument(url: string): Promise<string> {
  const res = await secFetch(url);
  return await res.text();
}
