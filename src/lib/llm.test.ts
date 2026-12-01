import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assertLlmConfigured,
  DEFAULT_ANTHROPIC_MODEL,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OPENAI_BASE_URL,
  DEFAULT_OPENAI_MODEL,
  normalizeExtractionResult,
  normalizeMatchResults,
  parseJsonFromLlm,
  resolveLlmConfig,
} from "./llm.ts";

describe("resolveLlmConfig", () => {
  it("defaults to Gemini and preserves GEMINI_API_KEY / GEMINI_MODEL", () => {
    const cfg = resolveLlmConfig({
      GEMINI_API_KEY: "test-gemini-key",
      GEMINI_MODEL: "gemini-3.0-flash",
    });
    assert.deepEqual(cfg, {
      provider: "gemini",
      apiKey: "test-gemini-key",
      model: "gemini-3.0-flash",
    });
  });

  it("auto-detects OpenAI-compatible provider from LLM_BASE_URL or OPENAI_API_KEY", () => {
    const localOllama = resolveLlmConfig({
      LLM_BASE_URL: "http://localhost:11434/v1/",
      LLM_MODEL: "qwen2.5vl:7b",
    });
    assert.deepEqual(localOllama, {
      provider: "openai",
      apiKey: "",
      model: "qwen2.5vl:7b",
      baseUrl: "http://localhost:11434/v1",
    });
    assert.doesNotThrow(() => assertLlmConfigured(localOllama));

    const hostedOpenAi = resolveLlmConfig({
      OPENAI_API_KEY: "sk-test",
    });
    assert.deepEqual(hostedOpenAi, {
      provider: "openai",
      apiKey: "sk-test",
      model: DEFAULT_OPENAI_MODEL,
      baseUrl: DEFAULT_OPENAI_BASE_URL,
    });
  });

  it("supports provider aliases like ollama, openrouter, and claude", () => {
    const ollama = resolveLlmConfig({
      LLM_PROVIDER: "ollama",
      LLM_BASE_URL: "http://127.0.0.1:11434/v1",
    });
    assert.equal(ollama.provider, "openai");

    const claude = resolveLlmConfig({
      LLM_PROVIDER: "claude",
      ANTHROPIC_API_KEY: "sk-ant-test",
    });
    assert.deepEqual(claude, {
      provider: "anthropic",
      apiKey: "sk-ant-test",
      model: DEFAULT_ANTHROPIC_MODEL,
      baseUrl: "https://api.anthropic.com",
    });
  });

  it("rejects missing API keys for hosted providers and placeholder Gemini keys", () => {
    const placeholderGemini = resolveLlmConfig({
      GEMINI_API_KEY: "your_gemini_api_key_here",
    });
    assert.equal(placeholderGemini.model, DEFAULT_GEMINI_MODEL);
    assert.throws(() => assertLlmConfigured(placeholderGemini), /No LLM API key configured/);

    const missingOpenAi = resolveLlmConfig({ LLM_PROVIDER: "openai" });
    assert.throws(() => assertLlmConfigured(missingOpenAi), /LLM API key is not configured/);

    const missingAnthropic = resolveLlmConfig({ LLM_PROVIDER: "anthropic" });
    assert.throws(() => assertLlmConfigured(missingAnthropic), /Anthropic API key/);
  });

  it("throws a clear error on unsupported LLM_PROVIDER values", () => {
    assert.throws(() => resolveLlmConfig({ LLM_PROVIDER: "unknown-llm" }), /Unsupported LLM_PROVIDER/);
  });
});

describe("parseJsonFromLlm", () => {
  it("parses raw JSON, markdown-fenced JSON, and prose-wrapped JSON", () => {
    assert.deepEqual(parseJsonFromLlm('{"total_cents": 450}'), { total_cents: 450 });

    const fenced = "Here is the receipt:\n```json\n{\"store\": \"Lidl\", \"total_cents\": 1299}\n```\n";
    assert.deepEqual(parseJsonFromLlm(fenced), { store: "Lidl", total_cents: 1299 });

    const prose = 'Sure! Output: {"matches": [{"raw_text": "MILK"}]} Hope that helps.';
    assert.deepEqual(parseJsonFromLlm(prose), { matches: [{ raw_text: "MILK" }] });
  });

  it("throws when the response is empty or contains no valid JSON", () => {
    assert.throws(() => parseJsonFromLlm("   "), /Empty response/);
    assert.throws(() => parseJsonFromLlm("Not JSON at all"), /did not contain valid JSON/);
  });
});

describe("normalizeExtractionResult", () => {
  it("tolerates loose model outputs, string numbers, missing unit prices, and unknown currency", () => {
    const normalized = normalizeExtractionResult(
      {
        store: "null",
        purchased_at: "",
        currency: "INVALID",
        total_cents: "1250",
        items: [
          {
            raw_text: "  WHOLE MILK 2L  ",
            quantity: "2",
            line_total_cents: "398",
            discount_cents: "-20",
          },
          {
            raw_text: "   ",
            quantity: 1,
            line_total_cents: 100,
          },
        ],
      },
      "USD"
    );

    assert.deepEqual(normalized, {
      is_receipt: true,
      store: null,
      purchased_at: null,
      currency: "USD",
      total_cents: 1250,
      items: [
        {
          raw_text: "WHOLE MILK 2L",
          quantity: 2,
          unit: undefined,
          unit_price_cents: 199,
          line_total_cents: 398,
          discount_cents: 20,
        },
      ],
    });
  });

  it("respects explicit is_receipt: false", () => {
    const normalized = normalizeExtractionResult({
      is_receipt: false,
      total_cents: 0,
      items: [],
    });
    assert.equal(normalized.is_receipt, false);
  });
});

describe("normalizeMatchResults", () => {
  it("normalizes both wrapped { matches } objects and bare arrays", () => {
    const fromObj = normalizeMatchResults({
      matches: [
        {
          raw_text: "MILK 2L",
          matched_product_id: "null",
          suggested_canonical_name: "Whole Milk 2L",
          suggested_category_id: "cat-dairy",
        },
        {
          raw_text: "BREAD",
          matched_product_id: "prod-1",
          suggested_canonical_name: "",
          suggested_category_id: "none",
        },
      ],
    });

    assert.deepEqual(fromObj, {
      "MILK 2L": {
        productId: null,
        canonicalName: "Whole Milk 2L",
        categoryId: "cat-dairy",
        isNew: true,
      },
      BREAD: {
        productId: "prod-1",
        canonicalName: undefined,
        categoryId: undefined,
        isNew: false,
      },
    });

    const fromArr = normalizeMatchResults([
      { raw_text: "EGGS", matched_product_id: "", suggested_canonical_name: "Free Range Eggs" },
    ]);
    assert.deepEqual(fromArr, {
      EGGS: {
        productId: null,
        canonicalName: "Free Range Eggs",
        categoryId: undefined,
        isNew: true,
      },
    });
  });
});
