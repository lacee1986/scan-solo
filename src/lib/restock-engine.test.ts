import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { calculateRestockSuggestions, isBasicRestockItem } from "./restock-engine.ts";
import type { PurchaseRecord } from "./restock-engine.ts";

describe("isBasicRestockItem", () => {
  it("accepts basic household and pantry staples", () => {
    assert.equal(isBasicRestockItem("Fresh Whole Milk 2L", "cat-dairy"), true);
    assert.equal(isBasicRestockItem("Be Good White Bread", "cat-bakery"), true);
    assert.equal(isBasicRestockItem("French Baguette", "cat-bakery"), true);
    assert.equal(isBasicRestockItem("Belview Eggs 20 Pack", "cat-dairy"), true);
    assert.equal(isBasicRestockItem("Beef Mince 5% 300g", "cat-meat"), true);
    assert.equal(isBasicRestockItem("Brown Onions 1kg", "cat-produce"), true);
    assert.equal(isBasicRestockItem("Basmati Rice 1kg", "cat-pantry"), true);
    assert.equal(isBasicRestockItem("2-Ply Toilet Tissue", "cat-household"), true);
    assert.equal(isBasicRestockItem("Toothpaste Whitening", "cat-personal"), true);
  });

  it("rejects luxury bakery treats and confectionery", () => {
    assert.equal(isBasicRestockItem("Jam Doughnut", "cat-bakery"), false);
    assert.equal(isBasicRestockItem("Sugar Doughnut", "cat-bakery"), false);
    assert.equal(isBasicRestockItem("Boston Cream Donut", "cat-bakery"), false);
    assert.equal(isBasicRestockItem("Chocolate Croissant", "cat-bakery"), false);
    assert.equal(isBasicRestockItem("Apple Turnover", "cat-bakery"), false);
    assert.equal(isBasicRestockItem("Blueberry Muffin", "cat-bakery"), false);
    assert.equal(isBasicRestockItem("Chocolate Fudge Cake", "cat-bakery"), false);
    assert.equal(isBasicRestockItem("Chocolate Digestives", "cat-snacks"), false);
  });

  it("rejects snacks, alcohol, soft drinks, desserts, and deposit items", () => {
    assert.equal(isBasicRestockItem("Tortilla Chips", "cat-snacks"), false);
    assert.equal(isBasicRestockItem("Potato Crisps", "cat-snacks"), false);
    assert.equal(isBasicRestockItem("Heineken Beer", "cat-alcohol"), false);
    assert.equal(isBasicRestockItem("Red Wine 750ml", "cat-alcohol"), false);
    assert.equal(isBasicRestockItem("Vanilla Ice Cream", "cat-frozen"), false);
    assert.equal(isBasicRestockItem("Coca-Cola 2L", "cat-drinks"), false);
    assert.equal(isBasicRestockItem("Lucozade Energy Drink", "cat-drinks"), false);
    assert.equal(isBasicRestockItem("Deposit Charge", "cat-other"), false);
    assert.equal(isBasicRestockItem("DRS DEPOSIT", "cat-drinks"), false);
    assert.equal(isBasicRestockItem("Deposit Return Scheme", "cat-other"), false);
  });
});

describe("calculateRestockSuggestions", () => {
  const metaMap = new Map([
    [
      "prod-milk",
      {
        canonicalName: "Fresh Whole Milk 2L",
        categoryId: "cat-dairy",
        categoryName: "Dairy & Eggs",
        categoryIcon: "🥛",
      },
    ],
    [
      "prod-doughnut",
      {
        canonicalName: "Jam Doughnut",
        categoryId: "cat-bakery",
        categoryName: "Bakery",
        categoryIcon: "🍞",
      },
    ],
    [
      "prod-deposit",
      {
        canonicalName: "Deposit Charge",
        categoryId: "cat-other",
        categoryName: "Other",
        categoryIcon: "🛒",
      },
    ],
    [
      "prod-coffee",
      {
        canonicalName: "Espresso Beans 1kg",
        categoryId: "cat-drinks",
        categoryName: "Beverages",
        categoryIcon: "☕",
      },
    ],
  ]);

  it("identifies product due for restock based on interval", () => {
    // Milk purchased every 7 days, last purchased 9 days ago
    const purchases: PurchaseRecord[] = [
      {
        productId: "prod-milk",
        purchasedAt: "2026-08-10",
        unitPriceCents: 229,
        store: "Aldi",
        currency: "EUR",
      },
      {
        productId: "prod-milk",
        purchasedAt: "2026-08-17",
        unitPriceCents: 229,
        store: "Aldi",
        currency: "EUR",
      },
      {
        productId: "prod-milk",
        purchasedAt: "2026-08-24",
        unitPriceCents: 229,
        store: "Aldi",
        currency: "EUR",
      },
    ];

    const purchasesByProduct = new Map([["prod-milk", purchases]]);
    const existingOnList = new Set<string>();
    const now = new Date("2026-09-02T12:00:00Z"); // 9 days after Aug 24

    const suggestions = calculateRestockSuggestions(purchasesByProduct, metaMap, existingOnList, now);

    assert.equal(suggestions.length, 1);
    assert.equal(suggestions[0].productId, "prod-milk");
    assert.equal(suggestions[0].urgencyLevel, "urgent");
    assert.equal(suggestions[0].daysSinceLastPurchase, 9);
  });

  it("never recommends luxury items like jam doughnuts or deposit charges even if purchased frequently", () => {
    const doughnutPurchases: PurchaseRecord[] = [
      { productId: "prod-doughnut", purchasedAt: "2026-08-10", unitPriceCents: 100, store: "Lidl", currency: "EUR" },
      { productId: "prod-doughnut", purchasedAt: "2026-08-17", unitPriceCents: 100, store: "Lidl", currency: "EUR" },
      { productId: "prod-doughnut", purchasedAt: "2026-08-24", unitPriceCents: 100, store: "Lidl", currency: "EUR" },
    ];
    const depositPurchases: PurchaseRecord[] = [
      { productId: "prod-deposit", purchasedAt: "2026-08-10", unitPriceCents: 15, store: "Lidl", currency: "EUR" },
      { productId: "prod-deposit", purchasedAt: "2026-08-17", unitPriceCents: 15, store: "Lidl", currency: "EUR" },
      { productId: "prod-deposit", purchasedAt: "2026-08-24", unitPriceCents: 15, store: "Lidl", currency: "EUR" },
    ];

    const purchasesByProduct = new Map([
      ["prod-doughnut", doughnutPurchases],
      ["prod-deposit", depositPurchases],
    ]);
    const existingOnList = new Set<string>();
    const now = new Date("2026-09-02T12:00:00Z");

    const suggestions = calculateRestockSuggestions(purchasesByProduct, metaMap, existingOnList, now);
    assert.equal(suggestions.length, 0);
  });

  it("skips products already on active shopping list", () => {
    const purchases: PurchaseRecord[] = [
      {
        productId: "prod-milk",
        purchasedAt: "2026-08-10",
        unitPriceCents: 229,
        store: "Aldi",
        currency: "EUR",
      },
      {
        productId: "prod-milk",
        purchasedAt: "2026-08-24",
        unitPriceCents: 229,
        store: "Aldi",
        currency: "EUR",
      },
    ];
    const purchasesByProduct = new Map([["prod-milk", purchases]]);
    const existingOnList = new Set(["prod-milk"]);
    const now = new Date("2026-09-02T12:00:00Z");

    const suggestions = calculateRestockSuggestions(purchasesByProduct, metaMap, existingOnList, now);
    assert.equal(suggestions.length, 0);
  });

  it("excludes stale purchases older than the recency cutoff", () => {
    // Milk purchased 1104 days ago
    const purchases: PurchaseRecord[] = [
      {
        productId: "prod-milk",
        purchasedAt: "2023-08-31",
        unitPriceCents: 229,
        store: "Aldi",
        currency: "EUR",
      },
    ];
    const purchasesByProduct = new Map([["prod-milk", purchases]]);
    const existingOnList = new Set<string>();
    const now = new Date("2026-09-08T12:00:00Z");

    const suggestions = calculateRestockSuggestions(purchasesByProduct, metaMap, existingOnList, now);
    assert.equal(suggestions.length, 0);
  });
});

