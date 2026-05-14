import Anthropic from "@anthropic-ai/sdk";

export interface ExtractedSupplier {
  supplier_name: string;
  relationship_type:
    | "named_supplier"
    | "concentration_risk"
    | "raw_material"
    | "manufacturer"
    | "technology_provider";
  confidence: number;
  excerpt: string;
}

const RELATIONSHIP_TYPES = [
  "named_supplier",
  "concentration_risk",
  "raw_material",
  "manufacturer",
  "technology_provider",
] as const;

const TOOL_SCHEMA: Anthropic.Tool = {
  name: "extract_suppliers",
  description:
    "Return the list of specific suppliers identified in the provided 10-K excerpt.",
  input_schema: {
    type: "object",
    properties: {
      suppliers: {
        type: "array",
        items: {
          type: "object",
          properties: {
            supplier_name: {
              type: "string",
              description: "The exact name of the supplier as written.",
            },
            relationship_type: {
              type: "string",
              enum: RELATIONSHIP_TYPES as unknown as string[],
            },
            confidence: {
              type: "number",
              description: "0.0 to 1.0",
            },
            excerpt: {
              type: "string",
              description:
                "Verbatim quote where this supplier appears (max 400 chars).",
            },
          },
          required: [
            "supplier_name",
            "relationship_type",
            "confidence",
            "excerpt",
          ],
        },
      },
    },
    required: ["suppliers"],
  },
};

function buildPrompt(args: {
  companyName: string;
  ticker: string;
  sectionName: string;
  sectionText: string;
}): string {
  return `You are extracting supplier relationships from a 10-K filing for ${args.companyName} (ticker: ${args.ticker}).

Below is text from ${args.sectionName}. Identify every specific supplier, vendor, or source of raw materials/components mentioned BY NAME. Do NOT include:
- Generic references like "various suppliers" or "third-party manufacturers"
- Customers (this is the reverse direction)
- Service providers unrelated to physical/digital supply (law firms, auditors, consultants)
- The company's own subsidiaries

For each supplier found, return:
- supplier_name: the exact name as written
- relationship_type: one of named_supplier, concentration_risk, raw_material, manufacturer, technology_provider
- confidence: 0.0-1.0 (how clearly this is stated as a supplier relationship)
- excerpt: the sentence or short phrase where this appears, max 400 chars verbatim

Return an empty array if no specific suppliers are named.

TEXT:
${args.sectionText}`;
}

export async function extractSuppliersFromSection(args: {
  companyName: string;
  ticker: string;
  sectionName: string;
  sectionText: string;
  client?: Anthropic;
  model?: string;
}): Promise<ExtractedSupplier[]> {
  const client = args.client ?? new Anthropic();
  const model = args.model ?? "claude-sonnet-4-6";

  const resp = await client.messages.create({
    model,
    max_tokens: 4096,
    tools: [TOOL_SCHEMA],
    tool_choice: { type: "tool", name: "extract_suppliers" },
    messages: [
      {
        role: "user",
        content: buildPrompt(args),
      },
    ],
  });

  for (const block of resp.content) {
    if (block.type === "tool_use" && block.name === "extract_suppliers") {
      const input = block.input as { suppliers?: ExtractedSupplier[] };
      const suppliers = input.suppliers ?? [];
      return suppliers
        .filter(
          (s) =>
            typeof s.supplier_name === "string" &&
            s.supplier_name.trim().length > 1 &&
            typeof s.confidence === "number",
        )
        .map((s) => ({
          ...s,
          supplier_name: s.supplier_name.trim(),
          excerpt: (s.excerpt ?? "").slice(0, 400),
          confidence: Math.max(0, Math.min(1, s.confidence)),
        }));
    }
  }
  return [];
}
