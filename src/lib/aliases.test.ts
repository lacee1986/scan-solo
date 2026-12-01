import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AliasIndex, normalizeAliasText } from "./aliases.ts";

describe("normalizeAliasText", () => {
  it("upper-cases, trims and collapses whitespace", () => {
    assert.equal(normalizeAliasText("  avonmore   milk  2l \n"), "AVONMORE MILK 2L");
  });

  it("produces the same key for equivalent receipt lines", () => {
    assert.equal(normalizeAliasText("Milk 2L"), normalizeAliasText("milk  2l"));
  });
});

describe("AliasIndex", () => {
  const index = new AliasIndex([
    { aliasText: "MILK 2L", store: "LIDL", productId: "prod-lidl-milk" },
    { aliasText: "MILK 2L", store: null, productId: "prod-generic-milk" },
    { aliasText: "BREAD", store: "ALDI", productId: "prod-aldi-bread" },
  ]);

  it("prefers an alias learned at the same store", () => {
    assert.equal(index.resolve("Milk 2L", "Lidl"), "prod-lidl-milk");
  });

  it("falls back to a store-agnostic alias for other stores", () => {
    assert.equal(index.resolve("MILK 2L", "SPAR"), "prod-generic-milk");
  });

  it("falls back to an alias learned at any store as a last resort", () => {
    assert.equal(index.resolve("bread", "SPAR"), "prod-aldi-bread");
    assert.equal(index.resolve("bread", null), "prod-aldi-bread");
  });

  it("normalizes the looked-up text", () => {
    assert.equal(index.resolve("  milk   2l  ", "lidl"), "prod-lidl-milk");
  });

  it("returns null for unknown lines", () => {
    assert.equal(index.resolve("PFAND 0,25", "LIDL"), null);
  });
});
