import { GoogleGenAI, Type, type Schema } from "@google/genai";
import fs from "fs";
import {
  CURRENCY_CODES,
  toCents,
  toCurrencyCode,
  toPositiveNumber,
  type CurrencyCode,
} from "./currency.ts";
import { formatLocalDate } from "./dates.ts";
import { getBaseCurrency } from "./fx.ts";

export type LlmProvider = "gemini" | "openai" | "anthropic";

/**
 * Google retires older models for new API keys (the 2.5 series stopped accepting
 * them), so the id is configurable — a future deprecation is a config change and
 * a restart rather than a code change.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.6-flash";
export const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";
export const DEFAULT_ANTHROPIC_MODEL = "claude-sonnet-4-20250514";
export const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";
export const DEFAULT_ANTHROPIC_BASE_URL = "https://api.anthropic.com";

const GEMINI_PLACEHOLDER_KEY = "your_gemini_api_key_here";

export interface LlmConfig {
  provider: LlmProvider;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export interface ExtractedLineItem {
  raw_text: string;
  quantity: number;
  unit?: string;
  unit_price_cents: number;
  line_total_cents: number;
  discount_cents: number;
}

export interface ReceiptExtractionResult {
  is_receipt: boolean;
  store: string | null;
  purchased_at: string | null; // YYYY-MM-DD
  currency: CurrencyCode;
  total_cents: number;
  items: ExtractedLineItem[];
}

export interface MatchResult {
  productId: string | null;
  canonicalName?: string;
  categoryId?: string;
  isNew?: boolean;
}

interface ImagePart {
  mimeType: string;
  base64: string;
}

function isUsableKey(value: string | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || trimmed === GEMINI_PLACEHOLDER_KEY) return "";
  return trimmed;
}

function normalizeProvider(raw: string): LlmProvider {
  const lower = raw.trim().toLowerCase();
  if (lower === "gemini" || lower === "google") return "gemini";
  if (
    lower === "openai" ||
    lower === "openai-compatible" ||
    lower === "openrouter" ||
    lower === "ollama" ||
    lower === "lmstudio" ||
    lower === "vllm" ||
    lower === "local"
  ) {
    return "openai";
  }
  if (lower === "anthropic" || lower === "claude") return "anthropic";

  throw new Error(
    `Unsupported LLM_PROVIDER "${raw}". Use "gemini", "openai" (for OpenAI, OpenRouter, Ollama, LM Studio, or vLLM), or "anthropic".`
  );
}

/**
 * Resolves the active LLM provider, API key, model, and optional base URL from
 * environment variables while preserving full backward compatibility with
 * GEMINI_API_KEY / GEMINI_MODEL.
 */
export function resolveLlmConfig(
  env: Record<string, string | undefined> = process.env
): LlmConfig {
  const explicitProvider = env.LLM_PROVIDER?.trim();
  let provider: LlmProvider;

  if (explicitProvider) {
    provider = normalizeProvider(explicitProvider);
  } else if (isUsableKey(env.GEMINI_API_KEY)) {
    provider = "gemini";
  } else if (
    env.LLM_BASE_URL?.trim() ||
    env.OPENAI_BASE_URL?.trim() ||
    isUsableKey(env.OPENAI_API_KEY)
  ) {
    provider = "openai";
  } else if (isUsableKey(env.ANTHROPIC_API_KEY)) {
    provider = "anthropic";
  } else {
    provider = "gemini";
  }

  if (provider === "openai") {
    const baseUrl = (
      env.LLM_BASE_URL?.trim() ||
      env.OPENAI_BASE_URL?.trim() ||
      DEFAULT_OPENAI_BASE_URL
    ).replace(/\/+$/, "");
    return {
      provider,
      apiKey: isUsableKey(env.LLM_API_KEY) || isUsableKey(env.OPENAI_API_KEY),
      model: env.LLM_MODEL?.trim() || env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL,
      baseUrl,
    };
  }

  if (provider === "anthropic") {
    const baseUrl = (
      env.LLM_BASE_URL?.trim() ||
      env.ANTHROPIC_BASE_URL?.trim() ||
      DEFAULT_ANTHROPIC_BASE_URL
    ).replace(/\/+$/, "");
    return {
      provider,
      apiKey: isUsableKey(env.LLM_API_KEY) || isUsableKey(env.ANTHROPIC_API_KEY),
      model: env.LLM_MODEL?.trim() || env.ANTHROPIC_MODEL?.trim() || DEFAULT_ANTHROPIC_MODEL,
      baseUrl,
    };
  }

  return {
    provider: "gemini",
    apiKey: isUsableKey(env.LLM_API_KEY) || isUsableKey(env.GEMINI_API_KEY),
    model: env.LLM_MODEL?.trim() || env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
  };
}

/**
 * Verifies the resolved LLM configuration has credentials when talking to a
 * hosted endpoint. Local OpenAI-compatible servers (custom LLM_BASE_URL) may
 * omit an API key.
 */
export function assertLlmConfigured(config: LlmConfig): void {
  if (config.provider === "openai") {
    const isHostedDefault = (config.baseUrl || DEFAULT_OPENAI_BASE_URL) === DEFAULT_OPENAI_BASE_URL;
    if (isHostedDefault && !config.apiKey) {
      throw new Error(
        "LLM API key is not configured. Set OPENAI_API_KEY (or LLM_API_KEY), or set LLM_BASE_URL for a local OpenAI-compatible server."
      );
    }
    return;
  }

  if (config.provider === "anthropic") {
    if (!config.apiKey) {
      throw new Error(
        "Anthropic API key is not configured. Set ANTHROPIC_API_KEY (or LLM_API_KEY) in .env."
      );
    }
    return;
  }

  if (!config.apiKey) {
    throw new Error(
      "No LLM API key configured. Set GEMINI_API_KEY (or configure LLM_PROVIDER with LLM_API_KEY / LLM_BASE_URL) in .env."
    );
  }
}

/**
 * Extracts and parses JSON from an LLM response, tolerating markdown code fences
 * and leading/trailing prose emitted by looser or local vision models.
 */
export function parseJsonFromLlm(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error("Empty response received from LLM.");
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    // Strip markdown code fences if present (```json ... ``` or ``` ... ```)
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (fenceMatch?.[1]) {
      try {
        return JSON.parse(fenceMatch[1].trim());
      } catch {
        // Fall through to bracket scanning
      }
    }

    const firstObj = trimmed.indexOf("{");
    const lastObj = trimmed.lastIndexOf("}");
    if (firstObj !== -1 && lastObj > firstObj) {
      try {
        return JSON.parse(trimmed.slice(firstObj, lastObj + 1));
      } catch {
        // Fall through to array check
      }
    }

    const firstArr = trimmed.indexOf("[");
    const lastArr = trimmed.lastIndexOf("]");
    if (firstArr !== -1 && lastArr > firstArr) {
      try {
        return JSON.parse(trimmed.slice(firstArr, lastArr + 1));
      } catch {
        // Fall through to error
      }
    }

    throw new Error("LLM response did not contain valid JSON.");
  }
}

function cleanOptionalString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === "null" || trimmed.toLowerCase() === "none") {
    return null;
  }
  return trimmed;
}

/**
 * Normalizes loosely typed receipt extraction JSON from any LLM into the strict
 * shape expected by `processReceipt`.
 */
export function normalizeExtractionResult(
  raw: unknown,
  fallbackCurrency: CurrencyCode = "EUR"
): ReceiptExtractionResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("LLM receipt extraction did not return a JSON object.");
  }

  const record = raw as Record<string, unknown>;
  const rawItems = Array.isArray(record.items) ? record.items : [];

  const items: ExtractedLineItem[] = [];
  for (const entry of rawItems) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const rawText = typeof item.raw_text === "string" ? item.raw_text.trim() : "";
    if (!rawText) continue;

    const quantity = toPositiveNumber(item.quantity, 1);
    const lineTotalCents = toCents(item.line_total_cents, 0);
    const rawUnitPrice = toCents(item.unit_price_cents, 0);
    const unitPriceCents =
      rawUnitPrice > 0 ? rawUnitPrice : Math.round(lineTotalCents / quantity);
    const discountCents = Math.abs(toCents(item.discount_cents, 0));
    const unit = cleanOptionalString(item.unit) ?? undefined;

    items.push({
      raw_text: rawText,
      quantity,
      unit,
      unit_price_cents: unitPriceCents,
      line_total_cents: lineTotalCents,
      discount_cents: discountCents,
    });
  }

  const totalCents = toCents(record.total_cents, 0);
  const isReceipt =
    typeof record.is_receipt === "boolean"
      ? record.is_receipt
      : items.length > 0 || totalCents > 0;

  return {
    is_receipt: isReceipt,
    store: cleanOptionalString(record.store),
    purchased_at: cleanOptionalString(record.purchased_at),
    currency: toCurrencyCode(record.currency, fallbackCurrency),
    total_cents: totalCents,
    items,
  };
}

/**
 * Normalizes product-matching JSON from either `{ matches: [...] }` or a bare
 * `[...]` array into a raw-text keyed dictionary.
 */
export function normalizeMatchResults(raw: unknown): Record<string, MatchResult> {
  const entries = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as Record<string, unknown>).matches)
      ? ((raw as Record<string, unknown>).matches as unknown[])
      : [];

  const results: Record<string, MatchResult> = {};
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const m = entry as Record<string, unknown>;
    const rawText = typeof m.raw_text === "string" ? m.raw_text : "";
    if (!rawText.trim()) continue;

    const productId = cleanOptionalString(m.matched_product_id);
    const canonicalName = cleanOptionalString(m.suggested_canonical_name) ?? undefined;
    const categoryId = cleanOptionalString(m.suggested_category_id) ?? undefined;

    results[rawText] = {
      productId,
      canonicalName,
      categoryId,
      isNew: !productId,
    };
  }
  return results;
}

const receiptSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    is_receipt: { type: Type.BOOLEAN, description: "True if the image is a valid grocery/store receipt" },
    store: {
      type: Type.STRING,
      nullable: true,
      description: "Store or supermarket name (e.g. LIDL, ALDI, SPAR, Tesco). Null if unknown.",
    },
    purchased_at: {
      type: Type.STRING,
      nullable: true,
      description: "Date of purchase in YYYY-MM-DD format. Null if not explicitly printed on the receipt.",
    },
    currency: {
      type: Type.STRING,
      description: `ISO 4217 currency code (e.g. ${CURRENCY_CODES.join(", ")})`,
    },
    total_cents: {
      type: Type.INTEGER,
      description: "Total amount on receipt in integer minor units (e.g., €12.50 = 1250, 1250 Ft = 125000)",
    },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          raw_text: { type: Type.STRING, description: "Raw item description as printed on receipt" },
          quantity: { type: Type.NUMBER, description: "Quantity purchased or weight (default 1)" },
          unit: { type: Type.STRING, description: "Unit if specified: piece, kg, g, l, ml" },
          unit_price_cents: { type: Type.INTEGER, description: "Unit price or per-kg price in minor units" },
          line_total_cents: { type: Type.INTEGER, description: "Line total in minor units after item discount" },
          discount_cents: { type: Type.INTEGER, description: "Item discount in minor units if applicable (positive number)" },
        },
        required: ["raw_text", "quantity", "line_total_cents"],
      },
    },
  },
  required: ["is_receipt", "total_cents", "items"],
};

function mimeTypeForPath(imagePath: string): string {
  const lower = imagePath.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".heic") || lower.endsWith(".heif")) return "image/heic";
  return "image/jpeg";
}

function loadImages(imagePaths: string[]): ImagePart[] {
  return imagePaths.map((imagePath) => ({
    mimeType: mimeTypeForPath(imagePath),
    base64: fs.readFileSync(imagePath).toString("base64"),
  }));
}

async function callGemini(params: {
  config: LlmConfig;
  systemInstruction?: string;
  userText: string;
  images?: ImagePart[];
  schema: Schema;
}): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: params.config.apiKey });
  const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [
    ...(params.images ?? []).map((img) => ({
      inlineData: { mimeType: img.mimeType, data: img.base64 },
    })),
    { text: params.userText },
  ];

  const response = await ai.models.generateContent({
    model: params.config.model,
    contents: [{ role: "user", parts }],
    // Temperature is deliberately left at the model default: Gemini 3 is tuned
    // for 1.0 and lowering it can cause looping or degraded output.
    config: {
      ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
      responseMimeType: "application/json",
      responseSchema: params.schema,
    },
  });

  if (!response.text) {
    throw new Error("Empty response received from Gemini.");
  }
  return response.text;
}

function extractOpenAiContent(payload: unknown): string {
  const data = payload as {
    choices?: Array<{
      message?: {
        content?: string | Array<{ type?: string; text?: string }>;
      };
    }>;
  };
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part?.text === "string" ? part.text : ""))
      .join("\n");
  }
  return "";
}

async function callOpenAiCompatible(params: {
  config: LlmConfig;
  systemInstruction?: string;
  userText: string;
  images?: ImagePart[];
}): Promise<string> {
  const baseUrl = params.config.baseUrl || DEFAULT_OPENAI_BASE_URL;
  const endpoint = `${baseUrl}/chat/completions`;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (params.config.apiKey) {
    headers.Authorization = `Bearer ${params.config.apiKey}`;
  }

  const userContent =
    params.images && params.images.length > 0
      ? [
          { type: "text", text: params.userText },
          ...params.images.map((img) => ({
            type: "image_url",
            image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
          })),
        ]
      : params.userText;

  const messages: Array<{ role: string; content: unknown }> = [];
  if (params.systemInstruction) {
    messages.push({ role: "system", content: params.systemInstruction });
  }
  messages.push({ role: "user", content: userContent });

  const send = async (useJsonFormat: boolean) => {
    const body: Record<string, unknown> = {
      model: params.config.model,
      messages,
    };
    if (useJsonFormat) {
      body.response_format = { type: "json_object" };
    }
    return fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  };

  let res = await send(true);
  if (!res.ok && res.status === 400) {
    const errText = await res.text();
    // Many local OpenAI-compatible servers / vision models reject response_format=json_object.
    if (/response_format|json_object|unsupported/i.test(errText)) {
      res = await send(false);
    } else {
      throw new Error(`LLM request failed (HTTP ${res.status}): ${errText.slice(0, 300)}`);
    }
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`LLM request failed (HTTP ${res.status}): ${errText.slice(0, 300)}`);
  }

  const json = await res.json();
  const text = extractOpenAiContent(json);
  if (!text.trim()) {
    throw new Error("Empty response received from OpenAI-compatible LLM.");
  }
  return text;
}

async function callAnthropic(params: {
  config: LlmConfig;
  systemInstruction?: string;
  userText: string;
  images?: ImagePart[];
}): Promise<string> {
  const baseUrl = params.config.baseUrl || DEFAULT_ANTHROPIC_BASE_URL;
  const endpoint = `${baseUrl}/v1/messages`;

  const content: Array<Record<string, unknown>> = [
    ...(params.images ?? []).map((img) => ({
      type: "image",
      source: {
        type: "base64",
        media_type: img.mimeType,
        data: img.base64,
      },
    })),
    { type: "text", text: params.userText },
  ];

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": params.config.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: params.config.model,
      max_tokens: 4096,
      ...(params.systemInstruction ? { system: params.systemInstruction } : {}),
      messages: [{ role: "user", content }],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Anthropic request failed (HTTP ${res.status}): ${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const text = (json.content ?? [])
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text!)
    .join("\n");

  if (!text.trim()) {
    throw new Error("Empty response received from Anthropic.");
  }
  return text;
}

export async function extractReceiptFromImages(imagePaths: string[]): Promise<ReceiptExtractionResult> {
  const config = resolveLlmConfig();
  assertLlmConfigured(config);

  if (imagePaths.length === 0) {
    throw new Error("No receipt images provided for extraction.");
  }

  const images = loadImages(imagePaths);
  const baseCurrency = getBaseCurrency();
  const todayStr = formatLocalDate();
  const currentYear = Number.parseInt(todayStr.slice(0, 4), 10);

  const multiPhotoRules =
    imagePaths.length > 1
      ? `
- Multi-photo input: the images are ordered parts of ONE long receipt (typically top → bottom).
- Merge them into a single receipt. Do not double-count line items that appear in the overlapping region of adjacent photos.
- Prefer store name and date from whichever photo shows them clearly (usually the top).
- Prefer the printed grand total from the bottom/final photo when available.
`
      : "";

  const jsonShapeHint =
    config.provider === "gemini"
      ? ""
      : `
Return ONLY a valid JSON object matching this exact structure (no markdown fences or commentary):
{
  "is_receipt": true,
  "store": "Store Name or null",
  "purchased_at": "YYYY-MM-DD or null",
  "currency": "${baseCurrency}",
  "total_cents": 1250,
  "items": [
    {
      "raw_text": "RAW RECEIPT LINE",
      "quantity": 1,
      "unit": "piece",
      "unit_price_cents": 1250,
      "line_total_cents": 1250,
      "discount_cents": 0
    }
  ]
}
`;

  const systemInstruction = `
You extract structured data from grocery receipt photos.
Rules:
- Current date context: Today is ${todayStr} (current year: ${currentYear}).
- Date of purchase: Detect explicit printed purchase date and output in YYYY-MM-DD format. If a 2-digit year is printed (e.g. "31/08/26" -> 2026-08-31), interpret it relative to current year ${currentYear}.
- CRITICAL FOR DATES: Only extract explicitly labeled calendar dates (e.g. "21/09/2026", "21.09.26", "21-09-2026", "Sep 21 2026"). NEVER extract or guess dates from transaction IDs, receipt sequence numbers, barcode strings, terminal numbers, card authorization codes, or TRN-IDs (e.g. "TRN-ID: IE000000000020260001" is a transaction ID, NOT a date). If no explicit calendar date is clearly visible on the receipt, you MUST set purchased_at = null.
- Read every line item carefully. Do not skip any item.
- Currency detection: Detect the receipt's ISO 4217 currency code from [${CURRENCY_CODES.join(", ")}] (default to ${baseCurrency} if unclear). Output all money amounts in integer minor units (e.g. 4.50 EUR/USD/GBP = 450, 1500 HUF = 150000).
- Quantities: If a line shows "2 x 1.99", set quantity=2, unit_price_cents=199, line_total_cents=398.
- Weighted items: E.g. "0.450 kg x 3.99/kg" -> quantity=0.45, unit="kg", unit_price_cents=399.
- Discounts: Item discounts go into discount_cents as a positive number.
- Deposit Return Scheme / DRS / Bottle & can deposits / Pfand / Betétdíj: DO NOT include container deposit charges or deposit refunds as items. These are container deposits, not grocery products.
- If image is not a receipt, set is_receipt=false.
${multiPhotoRules}${jsonShapeHint}
  `.trim();

  const userText =
    imagePaths.length > 1
      ? `These ${imagePaths.length} photos are sequential overlapping parts of the same grocery receipt, in order from top to bottom. Extract all items, totals, store name, and date as one merged receipt.`
      : "Extract all items, totals, store name, and date from this receipt.";

  let responseText: string;
  if (config.provider === "openai") {
    responseText = await callOpenAiCompatible({ config, systemInstruction, userText, images });
  } else if (config.provider === "anthropic") {
    responseText = await callAnthropic({ config, systemInstruction, userText, images });
  } else {
    responseText = await callGemini({
      config,
      systemInstruction,
      userText,
      images,
      schema: receiptSchema,
    });
  }

  return normalizeExtractionResult(parseJsonFromLlm(responseText), baseCurrency);
}

export async function matchUnmatchedItems(
  unmatchedRawTexts: string[],
  existingProducts: { id: string; canonicalName: string; categoryId: string | null }[],
  categories: { id: string; name: string }[]
): Promise<Record<string, MatchResult>> {
  if (unmatchedRawTexts.length === 0) return {};

  const config = resolveLlmConfig();
  try {
    assertLlmConfigured(config);
  } catch {
    return {};
  }

  const matchingSchema: Schema = {
    type: Type.OBJECT,
    properties: {
      matches: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            raw_text: { type: Type.STRING },
            matched_product_id: {
              type: Type.STRING,
              description: "ID of existing product if match found, else null",
            },
            suggested_canonical_name: {
              type: Type.STRING,
              description: "Human-readable Title Case product name if new",
            },
            suggested_category_id: {
              type: Type.STRING,
              description: "ID of best matching category from provided list",
            },
          },
          required: ["raw_text"],
        },
      },
    },
    required: ["matches"],
  };

  const jsonShapeHint =
    config.provider === "gemini"
      ? ""
      : `
Return ONLY a valid JSON object matching this exact structure (no markdown fences or commentary):
{
  "matches": [
    {
      "raw_text": "EXACT INPUT RAW TEXT",
      "matched_product_id": null,
      "suggested_canonical_name": "Clean Title Case Product Name",
      "suggested_category_id": "cat-other"
    }
  ]
}
`;

  const prompt = `
Match these raw receipt items to existing products or suggest new clean canonical names and category IDs.

Unmatched Raw Items:
${JSON.stringify(unmatchedRawTexts, null, 2)}

Existing Products List:
${JSON.stringify(existingProducts, null, 2)}

Available Categories:
${JSON.stringify(categories, null, 2)}

CRITICAL RULES (STRICT EXACT MATCHES ONLY - 90%+ SIMILARITY):
- Only set matched_product_id if the raw text is an EXACT MATCH or 90%+ match with an existing product in name, brand, volume/weight, and variety.
- If the size, weight, package count, fat %, flavor, or brand differs in ANY way (e.g. 400g vs 800g, 500g vs 1kg, 5% fat vs 3% fat, strawberry vs blueberry, milk vs cream), set matched_product_id = null.
- ABSOLUTELY NEVER match different items (e.g. NEVER match toilet paper to kitchen towels, pastry/turnovers to gingerbread, or different pasta sauces).
- If there is any doubt whatsoever, set matched_product_id = null.
- When matched_product_id is null, suggest a clean Title Case suggested_canonical_name representing the raw item itself (e.g. "Tesco Finest Tomato, Feta & Basil Sauce 470g", "Fresh Baby Spinach 250g"), and select the best suggested_category_id from the available categories list.
${jsonShapeHint}
  `.trim();

  try {
    let responseText: string;
    if (config.provider === "openai") {
      responseText = await callOpenAiCompatible({ config, userText: prompt });
    } else if (config.provider === "anthropic") {
      responseText = await callAnthropic({ config, userText: prompt });
    } else {
      responseText = await callGemini({
        config,
        userText: prompt,
        schema: matchingSchema,
      });
    }
    return normalizeMatchResults(parseJsonFromLlm(responseText));
  } catch (err) {
    console.error("LLM item matching error:", err);
    return {};
  }
}
