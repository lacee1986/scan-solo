import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildInsightsData, getWindowMonths } from "./insights.ts";

const FX = { hufPerEur: 400 };
const NOW = new Date(2026, 11, 10, 12, 0, 0); // 2026-12-10

describe("getWindowMonths", () => {
  it("returns chronological YYYY-MM strings ending in current month", () => {
    assert.deepEqual(getWindowMonths(3, NOW), ["2026-10", "2026-11", "2026-12"]);
    const jan = new Date(2026, 0, 15);
    assert.deepEqual(getWindowMonths(3, jan), ["2025-11", "2025-12", "2026-01"]);
  });
});

describe("buildInsightsData", () => {
  it("returns safe zeroed structure when dataset is empty", () => {
    const result = buildInsightsData({
      monthsCount: 6,
      baseCurrency: "EUR",
      fx: FX,
      receipts: [],
      lineItems: [],
      categories: [],
      overallBudgets: [],
      fallbackCategoryId: "cat-other",
      now: NOW,
    });

    assert.equal(result.monthlySeries.length, 6);
    assert.equal(result.summary.totalSpentCents, 0);
    assert.equal(result.summary.avgMonthlySpentCents, 0);
    assert.equal(result.summary.receiptCount, 0);
    assert.equal(result.summary.avgBasketCents, 0);
    assert.equal(result.categories.length, 0);
    assert.equal(result.stores.length, 0);
    assert.equal(result.inflation.overallChangePercent, null);
    assert.equal(result.inflation.trackedProductCount, 0);
    assert.equal(result.currentMonthPace.days.length, 31);
    assert.equal(result.currentMonthPace.days[9].currentCumulativeCents, 0); // day 10
    assert.equal(result.currentMonthPace.days[10].currentCumulativeCents, null); // day 11
  });

  it("converts mixed EUR/HUF receipts, inherits overall budgets, and computes daily pace", () => {
    const result = buildInsightsData({
      monthsCount: 3,
      baseCurrency: "EUR",
      fx: FX,
      receipts: [
        { id: "r1", store: "LIDL", purchasedAt: "2026-10-15", currency: "EUR", totalCents: 4000 },
        // 40,000 Ft = 4,000,000 minor units -> at 400 HUF/EUR = 10,000 EUR cents (€100)
        { id: "r2", store: "Lidl", purchasedAt: "2026-11-05", currency: "HUF", totalCents: 4000000 },
        { id: "r3", store: "ALDI", purchasedAt: "2026-11-20", currency: "EUR", totalCents: 5000 },
        { id: "r4", store: "Lidl", purchasedAt: "2026-12-02", currency: "EUR", totalCents: 3000 },
        { id: "r5", store: "Aldi", purchasedAt: "2026-12-08", currency: "EUR", totalCents: 2000 },
      ],
      lineItems: [
        {
          receiptId: "r1",
          productId: "p-milk",
          productName: "Milk",
          categoryId: "cat-dairy",
          unitPriceCents: 100,
          lineTotalCents: 4000,
          discountCents: 500,
          purchasedAt: "2026-10-15",
          currency: "EUR",
        },
        {
          receiptId: "r2",
          productId: "p-milk",
          productName: "Milk",
          categoryId: "cat-dairy",
          unitPriceCents: 48000, // 480 Ft -> €1.20 (+20%)
          lineTotalCents: 4000000,
          discountCents: 0,
          purchasedAt: "2026-11-05",
          currency: "HUF",
        },
        {
          receiptId: "r3",
          productId: "p-coffee",
          productName: "Coffee",
          categoryId: "cat-pantry",
          unitPriceCents: 500,
          lineTotalCents: 5000,
          discountCents: 250,
          purchasedAt: "2026-11-20",
          currency: "EUR",
        },
        {
          receiptId: "r4",
          productId: "p-coffee",
          productName: "Coffee",
          categoryId: "cat-pantry",
          unitPriceCents: 450, // -10%
          lineTotalCents: 3000,
          discountCents: 0,
          purchasedAt: "2026-12-02",
          currency: "EUR",
        },
        {
          receiptId: "r5",
          productId: null,
          productName: "Misc Bag",
          categoryId: null,
          unitPriceCents: null,
          lineTotalCents: 2000,
          discountCents: 0,
          purchasedAt: "2026-12-08",
          currency: "EUR",
        },
      ],
      categories: [
        { id: "cat-dairy", name: "Dairy", icon: "🥛" },
        { id: "cat-pantry", name: "Pantry", icon: "🥫" },
        { id: "cat-other", name: "Other", icon: "🛒" },
      ],
      overallBudgets: [
        { month: "2026-09", amountCents: 30000 },
        { month: "2026-11", amountCents: 31000 },
      ],
      fallbackCategoryId: "cat-other",
      now: NOW,
    });

    // Monthly spend + inherited budgets
    assert.deepEqual(
      result.monthlySeries.map((m) => ({
        month: m.month,
        spentCents: m.spentCents,
        budgetCents: m.budgetCents,
        receiptCount: m.receiptCount,
        discountCents: m.discountCents,
      })),
      [
        { month: "2026-10", spentCents: 4000, budgetCents: 30000, receiptCount: 1, discountCents: 500 },
        { month: "2026-11", spentCents: 15000, budgetCents: 31000, receiptCount: 2, discountCents: 250 },
        { month: "2026-12", spentCents: 5000, budgetCents: 31000, receiptCount: 2, discountCents: 0 },
      ]
    );

    // Summary
    assert.equal(result.summary.totalSpentCents, 24000);
    assert.equal(result.summary.avgMonthlySpentCents, 8000);
    assert.equal(result.summary.receiptCount, 5);
    assert.equal(result.summary.avgBasketCents, 4800);
    assert.equal(result.summary.totalDiscountCents, 750);
    assert.equal(result.summary.currentMonthBudgetCents, 31000);

    // Daily pace: Dec 2 (+3000), Dec 8 (+2000), Dec 10 still 5000, Dec 11 null; Nov 5 (+10000), Nov 20 (+5000)
    const day2 = result.currentMonthPace.days[1];
    const day5 = result.currentMonthPace.days[4];
    const day10 = result.currentMonthPace.days[9];
    const day11 = result.currentMonthPace.days[10];
    const day31 = result.currentMonthPace.days[30];
    assert.equal(day2.currentCumulativeCents, 3000);
    assert.equal(day5.previousCumulativeCents, 10000);
    assert.equal(day10.currentCumulativeCents, 5000);
    assert.equal(day11.currentCumulativeCents, null);
    assert.equal(day31.previousCumulativeCents, 15000);
    assert.equal(day31.budgetPaceCents, 31000);

    // Category mix + MoM delta + fallback
    assert.equal(result.categories[0].name, "Dairy");
    assert.equal(result.categories[0].spentCents, 14000);
    assert.equal(result.categories[0].momDeltaPercent, -100); // 0 in Dec vs 10000 in Nov
    assert.equal(result.categories[1].name, "Pantry");
    assert.equal(result.categories[1].spentCents, 8000);
    assert.equal(result.categories[1].momDeltaPercent, -40); // 3000 vs 5000
    assert.equal(result.categories[2].name, "Other");
    assert.equal(result.categories[2].spentCents, 2000);
    assert.equal(result.categories[2].momDeltaPercent, null); // 0 in Nov

    // Store split canonicalizes LIDL/Lidl and ALDI/Aldi
    assert.deepEqual(
      result.stores.map((s) => ({
        store: s.store,
        spentCents: s.spentCents,
        tripCount: s.tripCount,
        discountCents: s.discountCents,
      })),
      [
        { store: "Lidl", spentCents: 17000, tripCount: 3, discountCents: 500 },
        { store: "Aldi", spentCents: 7000, tripCount: 2, discountCents: 250 },
      ]
    );

    // Personal basket inflation: Milk +20%, Coffee -10% -> overall +5%
    assert.equal(result.inflation.trackedProductCount, 2);
    assert.equal(result.inflation.overallChangePercent, 5);
    assert.deepEqual(result.inflation.risers, [
      {
        productId: "p-milk",
        name: "Milk",
        icon: "🥛",
        earliestCents: 100,
        latestCents: 120,
        changePercent: 20,
      },
    ]);
    assert.deepEqual(result.inflation.drops, [
      {
        productId: "p-coffee",
        name: "Coffee",
        icon: "🥫",
        earliestCents: 500,
        latestCents: 450,
        changePercent: -10,
      },
    ]);
    assert.equal(result.inflation.monthlyIndex[0].index, 100); // Oct: Milk 100
    assert.equal(result.inflation.monthlyIndex[1].index, 110); // Nov: Milk 120, Coffee 100 -> avg 110
    assert.equal(result.inflation.monthlyIndex[2].index, 90); // Dec: Coffee 90
  });
});
