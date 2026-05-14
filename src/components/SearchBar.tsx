"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { sectorColor } from "@/lib/utils";

interface SearchResult {
  ticker: string;
  name: string;
  sector: string | null;
}

export function SearchBar({ autoFocus = false }: { autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const router = useRouter();
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (q.length < 1) {
      setResults([]);
      return;
    }
    const ctrl = new AbortController();
    fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((d) => {
        setResults(d.results ?? []);
        setActive(0);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [q]);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  function go(ticker: string) {
    router.push(`/company/${ticker}`);
  }

  return (
    <div className="relative w-full max-w-xl" ref={wrapRef}>
      <input
        autoFocus={autoFocus}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(results.length - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(0, a - 1));
          } else if (e.key === "Enter") {
            const pick = results[active];
            if (pick) go(pick.ticker);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        placeholder="Search S&P 100 by ticker or company name (e.g. AAPL, Tesla)"
        className="w-full rounded-md border border-input bg-background px-4 py-3 text-base shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
      />
      {open && results.length > 0 && (
        <div className="absolute z-20 mt-1 w-full rounded-md border bg-background shadow-md overflow-hidden">
          {results.map((r, i) => (
            <button
              key={r.ticker}
              onClick={() => go(r.ticker)}
              onMouseEnter={() => setActive(i)}
              className={`flex w-full items-center gap-3 px-4 py-2 text-left text-sm ${
                i === active ? "bg-muted" : ""
              }`}
            >
              <span
                className="size-2 rounded-full"
                style={{ background: sectorColor(r.sector) }}
              />
              <span className="font-mono font-semibold w-16">{r.ticker}</span>
              <span className="flex-1 truncate">{r.name}</span>
              <span className="text-xs text-muted-foreground">{r.sector}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
