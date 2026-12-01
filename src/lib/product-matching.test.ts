import { test, describe } from "node:test";
import assert from "node:assert";
import {
  isStrictProductMatch,
  cleanReceiptText,
  extractNumericTokens,
} from "./product-matching.ts";

describe("cleanReceiptText", () => {
  test("strips quantity and SKU prefixes", () => {
    assert.strictEqual(cleanReceiptText("1 Tesco Macaroni Pasta 1kg"), "Tesco Macaroni Pasta 1kg");
    assert.strictEqual(cleanReceiptText("2 x Fresh Milk 2L"), "Fresh Milk 2L");
    assert.strictEqual(cleanReceiptText("745910 MILK FRESH 3L"), "MILK FRESH 3L");
  });
});

describe("extractNumericTokens", () => {
  test("extracts weights, volumes, and counts", () => {
    assert.deepStrictEqual(extractNumericTokens("White Bread 400g"), ["400"]);
    assert.deepStrictEqual(extractNumericTokens("Beef Mince 5% 300g"), ["300", "5"]);
    assert.deepStrictEqual(extractNumericTokens("Fresh Milk 2L"), ["2"]);
  });
});

describe("isStrictProductMatch & calculateProductSimilarity", () => {
  test("accepts exact matches regardless of casing and spacing", () => {
    assert.strictEqual(isStrictProductMatch("Brown Onions 1kg", "Brown Onions 1Kg"), true);
    assert.strictEqual(isStrictProductMatch("Cottage Cheese", "cottage   cheese"), true);
    assert.strictEqual(isStrictProductMatch("Naughty Boy Micronised Creatine Powder 300g", "Naughty Boy Micronised Creatine Powder 300g"), true);
  });

  test("accepts 90%+ near-exact matches and word order variations", () => {
    assert.strictEqual(isStrictProductMatch("Deposit Charge", "Deposit charged"), true);
    assert.strictEqual(isStrictProductMatch("Kids Strawberry Toothpaste", "Kids Toothpaste Strawberry"), true);
    assert.strictEqual(isStrictProductMatch("Chocolate Croissant", "Croissant Chocolate"), true);
  });

  test("rejects items with differing sizes, weights, or fat percentages", () => {
    // 400g vs 800g
    assert.strictEqual(isStrictProductMatch("White Bread 400g", "White Bread 800g"), false);
    // 500g vs 1kg
    assert.strictEqual(isStrictProductMatch("Macaroni Pasta 500g", "1 Tesco Macaroni Pasta 1kg"), false);
    assert.strictEqual(isStrictProductMatch("Everyday Essentials Spaghetti 500g", "1 Tesco Spaghetti Pasta 1kg"), false);
    // 300g 5% vs 750g 3%
    assert.strictEqual(isStrictProductMatch("Beef Mince 5% 300g", "1 Tesco Irish Lean Beef Mince 3% Fat 750g"), false);
    // 20 pack vs 12 pack
    assert.strictEqual(isStrictProductMatch("Large Eggs 20 Pack", "1 Ballyfree Free Range 12 Pack Mini Eggs"), false);
  });

  test("rejects vague category or single-word overlap matches", () => {
    // Household mismatches
    assert.strictEqual(isStrictProductMatch("Recycled Kitchen Towel", "Toilet Tissue 2Ply"), false);
    assert.strictEqual(isStrictProductMatch("Recycled Kitchen Towel", "Paper Plates 20Stk"), false);
    assert.strictEqual(isStrictProductMatch("Recycled Kitchen Towel", "Sponge Scourers Normal"), false);

    // Bakery mismatches
    assert.strictEqual(isStrictProductMatch("Gingerbread People", "Apple Turnover"), false);
    assert.strictEqual(isStrictProductMatch("Gingerbread People", "Pain Suisse"), false);
    assert.strictEqual(isStrictProductMatch("Gingerbread People", "Jam Donut"), false);

    // Produce mismatches
    assert.strictEqual(isStrictProductMatch("Bananas 6 Pack", "Baby Watermelon"), false);
    assert.strictEqual(isStrictProductMatch("Garlic", "Avocado"), false);
    assert.strictEqual(isStrictProductMatch("Premium Strawberries", "Lemons"), false);
    assert.strictEqual(isStrictProductMatch("Spinach Leaves", "Little Gem Lettuce 2p"), false);

    // Sauces & Prepared
    assert.strictEqual(isStrictProductMatch("Italian Chicken Pasta Sauce", "1 Tesco Finest Tomato, Feta & Basil Sauce 470g"), false);
    assert.strictEqual(isStrictProductMatch("Deep Pan Pizza", "Fish & Chips"), false);
  });

  test("supports match against suggested canonical name", () => {
    // Raw text might be an abbreviated receipt code, but Gemini suggested the exact name
    assert.strictEqual(
      isStrictProductMatch("Fresh Milk 3L", "745910 MILK FRESH 3L", "Fresh Milk 3L"),
      true
    );
    // But if suggested canonical name is totally different, it must be rejected
    assert.strictEqual(
      isStrictProductMatch("Italian Chicken Pasta Sauce", "1 Tesco Finest Butter Chicken Sauce 340g", "Tesco Finest Butter Chicken Sauce 340g"),
      false
    );
  });
});
