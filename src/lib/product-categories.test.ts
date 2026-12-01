import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isAlcoholProductName, inferProductCategory, isDepositItem } from "./product-categories.ts";

describe("isAlcoholProductName", () => {
  it("recognizes common English and Hungarian alcohol names", () => {
    assert.equal(isAlcoholProductName("Craft IPA Beer 500ml"), true);
    assert.equal(isAlcoholProductName("Sauvignon Blanc Wine"), true);
    assert.equal(isAlcoholProductName("Szilva Pálinka"), true);
    assert.equal(isAlcoholProductName("Dreher Sör"), true);
  });

  it("does not move ordinary soft drinks", () => {
    assert.equal(isAlcoholProductName("Orange Juice 1L"), false);
    assert.equal(isAlcoholProductName("Ginger Ale Zero"), false);
    assert.equal(isAlcoholProductName("Ginger Beer"), false);
    assert.equal(isAlcoholProductName("Ginger Shot"), false);
    assert.equal(isAlcoholProductName("Tonic Water"), false);
  });
});

describe("inferProductCategory", () => {
  it("correctly identifies common grocery items across categories", () => {
    assert.equal(inferProductCategory("Fresh Whole Milk 2L"), "cat-dairy");
    assert.equal(inferProductCategory("Free Range Large Eggs 6pk"), "cat-dairy");
    assert.equal(inferProductCategory("Cottage Cheese 250g"), "cat-dairy");
    assert.equal(inferProductCategory("Greek Style Yogurt"), "cat-dairy");

    assert.equal(inferProductCategory("Chicken Breast Fillets 500g"), "cat-meat");
    assert.equal(inferProductCategory("Smoked Salmon 100g"), "cat-meat");
    assert.equal(inferProductCategory("Lean Beef Mince"), "cat-meat");

    assert.equal(inferProductCategory("Vine Tomatoes 500g"), "cat-produce");
    assert.equal(inferProductCategory("Organic Bananas"), "cat-produce");
    assert.equal(inferProductCategory("Baby Spinach 200g"), "cat-produce");
    assert.equal(inferProductCategory("Red Onions 750g"), "cat-produce");

    assert.equal(inferProductCategory("Sourdough Bread Loaf"), "cat-bakery");
    assert.equal(inferProductCategory("Butter Croissants 4pk"), "cat-bakery");

    assert.equal(inferProductCategory("Fusilli Pasta 1kg"), "cat-pantry");
    assert.equal(inferProductCategory("Olive Oil 750ml"), "cat-pantry");
    assert.equal(inferProductCategory("Peanut Butter Smooth"), "cat-pantry");

    assert.equal(inferProductCategory("Toilet Paper 9 Rolls"), "cat-household");
    assert.equal(inferProductCategory("Laundry Detergent Capsules"), "cat-household");
    assert.equal(inferProductCategory("Screen Wash 5L"), "cat-household");

    assert.equal(inferProductCategory("Baby Wipes 64pk"), "cat-personal");
    assert.equal(inferProductCategory("Toothpaste Total Care"), "cat-personal");

    assert.equal(inferProductCategory("Sparkling Water 2L"), "cat-drinks");
    assert.equal(inferProductCategory("Coca-Cola Zero Sugar"), "cat-drinks");

    assert.equal(inferProductCategory("Milk Chocolate Bar 100g"), "cat-snacks");
    assert.equal(inferProductCategory("Tortilla Chips Chilli"), "cat-snacks");

    assert.equal(inferProductCategory("Sauvignon Blanc White Wine"), "cat-alcohol");
  });

  it("returns null for ambiguous or unclassifiable items", () => {
    assert.equal(inferProductCategory("Special Promo Item X"), null);
    assert.equal(inferProductCategory(""), null);
    assert.equal(inferProductCategory(null), null);
  });
});

describe("isDepositItem", () => {
  it("identifies Irish Deposit Return Scheme (DRS) items", () => {
    assert.equal(isDepositItem("Deposit Return Scheme"), true);
    assert.equal(isDepositItem("4 x Deposit Return Scheme"), true);
    assert.equal(isDepositItem("DRS DEPOSIT"), true);
    assert.equal(isDepositItem("0.15 Deposit"), true);
    assert.equal(isDepositItem("0.25 Deposit"), true);
    assert.equal(isDepositItem("6 x 0.15 Deposit"), true);
    assert.equal(isDepositItem("733657 €0.25 DEPOSIT X 1"), true);
    assert.equal(isDepositItem("Deposit charged"), true);
    assert.equal(isDepositItem("Deposit Refund"), true);
  });

  it("identifies German Pfand and Hungarian Betétdíj", () => {
    assert.equal(isDepositItem("Pfand 0,25"), true);
    assert.equal(isDepositItem("Flaschenpfand"), true);
    assert.equal(isDepositItem("Betétdíj 50 Ft"), true);
    assert.equal(isDepositItem("Betetdij"), true);
  });

  it("does not flag regular grocery items", () => {
    assert.equal(isDepositItem("Fresh Whole Milk 2L"), false);
    assert.equal(isDepositItem("Brown Onions 1kg"), false);
    assert.equal(isDepositItem("Beef Mince 5% 300g"), false);
    assert.equal(isDepositItem("Coca-Cola Zero Sugar"), false);
    assert.equal(isDepositItem("Sparkling Water 2L"), false);
    assert.equal(isDepositItem(""), false);
    assert.equal(isDepositItem(null), false);
    assert.equal(isDepositItem(undefined), false);
  });
});

