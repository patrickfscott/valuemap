import * as cheerio from "cheerio";
import { convert } from "html-to-text";

export interface ExtractedSection {
  name: string;
  text: string;
}

const SECTION_PATTERNS: { key: string; regex: RegExp }[] = [
  {
    key: "item_1_business",
    regex: /item\s*1\.?\s*(?:business|\b)/i,
  },
  {
    key: "item_1a_risk_factors",
    regex: /item\s*1a\.?\s*(?:risk\s*factors|\b)/i,
  },
];

// End markers for slicing — we cut off when the next major item starts.
const ITEM_END_REGEX = /item\s*\d+[a-z]?\.?\s/gi;

function htmlToPlainText(html: string): string {
  // First, attempt to clean with cheerio (strip script/style, decode entities).
  const $ = cheerio.load(html);
  $("script, style, noscript").remove();
  const cleaned = $.html();
  const text = convert(cleaned, {
    wordwrap: false,
    selectors: [
      { selector: "a", options: { ignoreHref: true } },
      { selector: "img", format: "skip" },
      { selector: "table", format: "dataTable" },
    ],
  });
  // Collapse excessive whitespace.
  return text
    .replace(/ /g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function findFirstMatch(text: string, regex: RegExp): number {
  const m = regex.exec(text);
  return m ? m.index : -1;
}

function findNextItemBoundary(text: string, fromIndex: number): number {
  ITEM_END_REGEX.lastIndex = fromIndex + 50; // skip past the current item header
  let m: RegExpExecArray | null;
  while ((m = ITEM_END_REGEX.exec(text))) {
    // Skip if it's a sub-item like "Item 1A" right after "Item 1".
    if (m.index > fromIndex + 500) return m.index;
  }
  return text.length;
}

const MAX_CHARS_PER_SECTION = 120_000; // ~30K tokens at ~4 chars/token

export function extractSections(html: string): ExtractedSection[] {
  const text = htmlToPlainText(html);
  const sections: ExtractedSection[] = [];

  for (const { key, regex } of SECTION_PATTERNS) {
    const start = findFirstMatch(text, regex);
    if (start === -1) continue;
    const end = findNextItemBoundary(text, start);
    let chunk = text.slice(start, end).trim();
    if (chunk.length > MAX_CHARS_PER_SECTION) {
      chunk = chunk.slice(0, MAX_CHARS_PER_SECTION);
    }
    // Skip sections that are too small to contain useful disclosure.
    if (chunk.length < 500) continue;
    sections.push({ name: key, text: chunk });
  }

  return sections;
}
