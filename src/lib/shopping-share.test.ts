import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatCurrency } from "./currency.ts";
import { formatShoppingListForShare } from "./shopping-share.ts";

describe("formatShoppingListForShare", () => {
  it("returns empty string when both active and completed lists are empty", () => {
    const result = formatShoppingListForShare({
      activeItems: [],
      completedItems: [],
      groupedActiveItems: {},
      currency: "EUR",
      estimatedTotalCents: 0,
    });
    assert.equal(result, "");
  });

  it("formats grouped active items cleanly without markdown characters or trailing newline", () => {
    const activeItems = [
      { name: "Milk", quantity: 2 },
      { name: "Sourdough Bread", quantity: 1 },
    ];
    const result = formatShoppingListForShare({
      activeItems,
      completedItems: [],
      groupedActiveItems: {
        Dairy: { icon: "🥛", items: [{ name: "Milk", quantity: 2 }] },
        Empty: { icon: "📦", items: [] },
        Bakery: { icon: "🥖", items: [{ name: "Sourdough Bread", quantity: 1 }] },
      },
      currency: "EUR",
      estimatedTotalCents: 650,
    });

    const expectedEstimate = formatCurrency(650, "EUR");
    assert.equal(
      result,
      [
        `🛒 Shopping List (2 items • est. ${expectedEstimate})`,
        "",
        "🥛 Dairy",
        "☐ Milk (2x)",
        "",
        "🥖 Bakery",
        "☐ Sourdough Bread",
      ].join("\n")
    );
    assert.ok(!result.includes("*"));
    assert.ok(!result.includes("~"));
    assert.ok(!result.endsWith("\n"));
  });

  it("uses singular item label and omits estimate when estimatedTotalCents <= 0", () => {
    const result = formatShoppingListForShare({
      activeItems: [{ name: "Apples", quantity: 1 }],
      completedItems: [],
      groupedActiveItems: {
        Produce: { icon: "🍎", items: [{ name: "Apples", quantity: 1 }] },
      },
      currency: "EUR",
      estimatedTotalCents: 0,
    });

    assert.equal(
      result,
      ["🛒 Shopping List (1 item)", "", "🍎 Produce", "☐ Apples"].join("\n")
    );
  });

  it("includes Checked off section with quantity suffixes when completedItems exist", () => {
    const result = formatShoppingListForShare({
      activeItems: [{ name: "Butter", quantity: 1 }],
      completedItems: [
        { name: "Eggs", quantity: 2 },
        { name: "Coffee", quantity: 1 },
      ],
      groupedActiveItems: {
        Dairy: { icon: "🥛", items: [{ name: "Butter", quantity: 1 }] },
      },
      currency: "HUF",
      estimatedTotalCents: 120000,
    });

    const expectedEstimate = formatCurrency(120000, "HUF");
    assert.equal(
      result,
      [
        `🛒 Shopping List (1 item • est. ${expectedEstimate})`,
        "",
        "🥛 Dairy",
        "☐ Butter",
        "",
        "Checked off:",
        "☑ Eggs (2x)",
        "☑ Coffee",
      ].join("\n")
    );
  });

  it("formats completed-only list with all checked off header", () => {
    const result = formatShoppingListForShare({
      activeItems: [],
      completedItems: [{ name: "Bananas", quantity: 3 }],
      groupedActiveItems: {},
      currency: "EUR",
      estimatedTotalCents: 0,
    });

    assert.equal(
      result,
      [
        "🛒 Shopping List (all checked off)",
        "",
        "Checked off:",
        "☑ Bananas (3x)",
      ].join("\n")
    );
  });
});
