import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const SECTOR_COLORS: Record<string, string> = {
  "Information Technology": "#3b82f6",
  "Health Care": "#10b981",
  Financials: "#f59e0b",
  "Consumer Discretionary": "#ef4444",
  "Consumer Staples": "#a855f7",
  "Communication Services": "#06b6d4",
  Industrials: "#64748b",
  Energy: "#facc15",
  Utilities: "#84cc16",
  Materials: "#f97316",
  "Real Estate": "#ec4899",
};

export function sectorColor(sector: string | null | undefined): string {
  if (!sector) return "#94a3b8";
  return SECTOR_COLORS[sector] ?? "#94a3b8";
}

export const SECTORS = Object.keys(SECTOR_COLORS);
export { SECTOR_COLORS };
