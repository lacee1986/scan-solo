import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeStoreComparison, resolveItemBasePriceCents } from "./shopping-math.ts";

const FX = { hufPerEur: 400 };

describe("resolveItemBasePriceCents", () => {
  it("keeps stored base-currency price when present", () => {
    assert.equal(
      resolveItemBasePriceCents(450, { unitPriceCents: 150000, currency: "HUF" }, "EUR", FX),
      450
    );
  });

  it("converts HUF fallback purchase price to EUR base currency", () => {
    // 1500 Ft (150000 minor units) at 400 HUF/EUR -> 375 EUR cents (€3.75), not 150000.
    assert.equal(
      resolveItemBasePriceCents(null, { unitPriceCents: 150000, currency: "HUF" }, "EUR", FX),
      375
    );
  });

  it("returns null when neither stored price nor history is available", () => {
    assert.equal(resolveItemBasePriceCents(null, undefined, "EUR", FX), null);
  });
});

describe("computeStoreComparison", () => {
  it("ranks stores by estimated basket total across matched and unmatched items", () => {
    const activeItems = [
      { productId: "prod-milk", quantity: 2, estimatedPriceCents: 200 },
      { productId: "prod-bread", quantity: 1, estimatedPriceCents: 150 },
      { productId: null, quantity: 1, estimatedPriceCents: 300 },
    ];

    const productStorePrices = new Map<string, Map<string, number>>([
      [
        "prod-milk",
        new Map([
          ["Aldi", 180],
          ["Lidl", 220],
        ]),
      ],
      [
        "prod-bread",
        new Map([
          ["Aldi", 140],
          ["Lidl", 160],
        ]),
      ],
    ]);

    const result = computeStoreComparison(activeItems, productStorePrices);
    assert.equal(result.length, 2);
    assert.equal(result[0].store, "Aldi");
    assert.equal(result[0].matchedItemsCount, 2);
    assert.equal(result[1].store, "Lidl");
    assert.ok(result[0].estimatedTotalCents < result[1].estimatedTotalCents);
  });
});
