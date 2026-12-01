import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatStoreName } from "./store-names.ts";

describe("formatStoreName", () => {
  it("capitalizes uppercase store names properly", () => {
    assert.equal(formatStoreName("LIDL"), "Lidl");
    assert.equal(formatStoreName("ALDI"), "Aldi");
    assert.equal(formatStoreName("TESCO"), "Tesco");
    assert.equal(formatStoreName("SPAR"), "Spar");
    assert.equal(formatStoreName("DUNNES STORES"), "Dunnes Stores");
  });

  it("handles lowercase store names", () => {
    assert.equal(formatStoreName("lidl"), "Lidl");
    assert.equal(formatStoreName("aldi"), "Aldi");
  });

  it("handles empty or null inputs", () => {
    assert.equal(formatStoreName(null), "");
    assert.equal(formatStoreName(undefined), "");
    assert.equal(formatStoreName(""), "");
    assert.equal(formatStoreName("   "), "");
  });

  it("handles generic multi-word uppercase store names", () => {
    assert.equal(formatStoreName("LOCAL BUTCHER SHOP"), "Local Butcher Shop");
  });
});
