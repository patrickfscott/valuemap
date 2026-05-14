import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import "@xyflow/react/dist/style.css";

export const metadata: Metadata = {
  title: "SupplyChainMap",
  description:
    "Visualize supplier relationships of S&P 100 companies, extracted from SEC 10-K filings.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col">
        <header className="border-b">
          <div className="container mx-auto flex items-center justify-between py-3">
            <Link
              href="/"
              className="font-semibold tracking-tight text-lg flex items-center gap-2"
            >
              <span className="inline-block size-2 rounded-full bg-foreground" />
              SupplyChainMap
            </Link>
            <nav className="text-sm text-muted-foreground flex gap-4">
              <a
                href="https://www.sec.gov/edgar"
                target="_blank"
                rel="noreferrer"
                className="hover:text-foreground"
              >
                SEC EDGAR
              </a>
              <a
                href="https://github.com/patrickfscott/valuemap"
                target="_blank"
                rel="noreferrer"
                className="hover:text-foreground"
              >
                GitHub
              </a>
            </nav>
          </div>
        </header>
        <main className="flex-1 flex flex-col">{children}</main>
        <footer className="border-t text-xs text-muted-foreground">
          <div className="container mx-auto py-4 leading-relaxed">
            Relationships are extracted via LLM from public SEC 10-K filings.
            Verify against original sources before relying on this data.
            Filings can be up to a year old; coverage is limited to disclosures
            mandated by the SEC, so this map is inherently incomplete.
          </div>
        </footer>
      </body>
    </html>
  );
}
