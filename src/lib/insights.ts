import { toCurrencyCode, type CurrencyCode } from "./currency.ts";
import { convertCents, type FxRates } from "./fx.ts";
import { formatStoreName } from "./store-names.ts";

export type InsightsWindowMonths = 3 | 6 | 12;

export interface RawInsightReceipt {
  id: string;
  store: string | null;
  purchasedAt: string | null;
  currency: string;
  totalCents: number | null;
}

export interface RawInsightLineItem {
  receiptId: string;
  productId: string | null;
  productName: string | null;
  categoryId: string | null;
  unitPriceCents: number | null;
  lineTotalCents: number;
  discountCents: number;
  purchasedAt: string | null;
  currency: string;
}

export interface RawInsightCategory {
  id: string;
  name: string;
  icon: string | null;
}

export interface RawOverallBudget {
  month: string;
  amountCents: number;
}

export interface MonthlySpendPoint {
  month: string;
  label: string;
  spentCents: number;
  budgetCents: number;
  receiptCount: number;
  discountCents: number;
}

export interface DailyPacePoint {
  day: number;
  currentCumulativeCents: number | null;
  previousCumulativeCents: number;
  budgetPaceCents: number;
}

export interface CategoryMixItem {
  categoryId: string;
  name: string;
  icon: string;
  spentCents: number;
  sharePercent: number;
  currentMonthCents: number;
  previousMonthCents: number;
  momDeltaPercent: number | null;
}

export interface StoreSplitItem {
  store: string;
  spentCents: number;
  tripCount: number;
  avgBasketCents: number;
  discountCents: number;
  sharePercent: number;
}

export interface InflationMover {
  productId: string;
  name: string;
  icon: string;
  earliestCents: number;
  latestCents: number;
  changePercent: number;
}

export interface InflationIndexPoint {
  month: string;
  label: string;
  index: number;
  sampleSize: number;
}

export interface InsightsResponse {
  monthsCount: InsightsWindowMonths;
  currency: CurrencyCode;
  secondaryCurrency?: CurrencyCode | null;
  fx: FxRates;
  currentMonth: string;
  summary: {
    totalSpentCents: number;
    avgMonthlySpentCents: number;
    receiptCount: number;
    avgBasketCents: number;
    totalDiscountCents: number;
    currentMonthBudgetCents: number;
  };
  monthlySeries: MonthlySpendPoint[];
  currentMonthPace: {
    month: string;
    monthLabel: string;
    previousMonth: string;
    previousMonthLabel: string;
    daysInMonth: number;
    todayDay: number;
    budgetCents: number;
    days: DailyPacePoint[];
  };
  categories: CategoryMixItem[];
  stores: StoreSplitItem[];
  inflation: {
    overallChangePercent: number | null;
    trackedProductCount: number;
    monthlyIndex: InflationIndexPoint[];
    risers: InflationMover[];
    drops: InflationMover[];
  };
}

export interface BuildInsightsParams {
  monthsCount: InsightsWindowMonths;
  baseCurrency: CurrencyCode;
  secondaryCurrency?: CurrencyCode | null;
  fx: FxRates;
  receipts: RawInsightReceipt[];
  lineItems: RawInsightLineItem[];
  categories: RawInsightCategory[];
  overallBudgets: RawOverallBudget[];
  fallbackCategoryId: string;
  now?: Date;
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function formatYearMonth(year: number, monthIndexZeroBased: number): string {
  const dt = new Date(year, monthIndexZeroBased, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(monthStr: string, includeYear: boolean): string {
  const [yStr, mStr] = monthStr.split("-");
  const y = Number.parseInt(yStr ?? "", 10);
  const m = Number.parseInt(mStr ?? "", 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
    return monthStr;
  }
  const short = SHORT_MONTHS[m - 1];
  return includeYear ? `${short} '${String(y).slice(-2)}` : short;
}

function getDaysInMonth(monthStr: string): number {
  const [yStr, mStr] = monthStr.split("-");
  const y = Number.parseInt(yStr ?? "", 10);
  const m = Number.parseInt(mStr ?? "", 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) {
    return 30;
  }
  return new Date(y, m, 0).getDate();
}

function resolveOverallBudgetForMonth(
  month: string,
  sortedDescBudgets: RawOverallBudget[]
): number {
  if (sortedDescBudgets.length === 0) return 0;

  const exact = sortedDescBudgets.find((b) => b.month === month);
  if (exact) return exact.amountCents;

  const prior = sortedDescBudgets.find((b) => b.month <= month);
  if (prior) return prior.amountCents;

  // Fallback to latest available budget when all defined budgets are in future months.
  return sortedDescBudgets[0].amountCents;
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Returns `monthsCount` chronological YYYY-MM strings ending in `now`'s local month.
 */
export function getWindowMonths(
  monthsCount: InsightsWindowMonths,
  now: Date = new Date()
): string[] {
  const year = now.getFullYear();
  const monthIdx = now.getMonth();
  const months: string[] = [];
  for (let offset = monthsCount - 1; offset >= 0; offset--) {
    months.push(formatYearMonth(year, monthIdx - offset));
  }
  return months;
}

/**
 * Aggregates confirmed receipts, line items, categories, and overall budgets
 * into chart-ready data for the desktop Insights dashboard.
 */
export function buildInsightsData({
  monthsCount,
  baseCurrency,
  secondaryCurrency = null,
  fx,
  receipts,
  lineItems,
  categories,
  overallBudgets,
  fallbackCategoryId,
  now = new Date(),
}: BuildInsightsParams): InsightsResponse {
  const windowMonths = getWindowMonths(monthsCount, now);
  const windowMonthSet = new Set(windowMonths);
  const currentMonth = windowMonths[windowMonths.length - 1];
  const previousMonth =
    windowMonths.length >= 2
      ? windowMonths[windowMonths.length - 2]
      : formatYearMonth(now.getFullYear(), now.getMonth() - 1);

  const firstYear = windowMonths[0].slice(0, 4);
  const lastYear = currentMonth.slice(0, 4);
  const spansMultipleYears = firstYear !== lastYear;

  const monthLabels = new Map<string, string>();
  windowMonths.forEach((monthStr, idx) => {
    const isJan = monthStr.endsWith("-01");
    const includeYear = spansMultipleYears && (idx === 0 || isJan);
    monthLabels.set(monthStr, formatMonthLabel(monthStr, includeYear));
  });

  const sortedDescBudgets = [...overallBudgets].sort((a, b) =>
    b.month.localeCompare(a.month)
  );

  // Filter receipts inside the requested window and pre-convert totals.
  const windowReceipts = receipts
    .filter((r) => {
      const month = r.purchasedAt?.slice(0, 7);
      return Boolean(month && windowMonthSet.has(month));
    })
    .map((r) => {
      const month = r.purchasedAt!.slice(0, 7);
      const day = Number.parseInt(r.purchasedAt!.slice(8, 10), 10);
      const convertedTotal = convertCents(
        r.totalCents || 0,
        toCurrencyCode(r.currency),
        baseCurrency,
        fx
      );
      return {
        ...r,
        month,
        day: Number.isFinite(day) ? day : 1,
        convertedTotal,
      };
    });

  // Pre-index receiptId -> discount cents converted to baseCurrency
  const discountByReceipt = new Map<string, number>();
  const discountByMonth = new Map<string, number>();

  const windowLineItems = lineItems.filter((item) => {
    const month = item.purchasedAt?.slice(0, 7);
    return Boolean(month && windowMonthSet.has(month));
  });

  for (const item of windowLineItems) {
    if (item.discountCents > 0) {
      const disc = convertCents(
        item.discountCents,
        toCurrencyCode(item.currency),
        baseCurrency,
        fx
      );
      discountByReceipt.set(
        item.receiptId,
        (discountByReceipt.get(item.receiptId) ?? 0) + disc
      );
      const month = item.purchasedAt!.slice(0, 7);
      discountByMonth.set(month, (discountByMonth.get(month) ?? 0) + disc);
    }
  }

  // Monthly Spend Series
  const spendByMonth = new Map<string, number>();
  const countByMonth = new Map<string, number>();
  for (const r of windowReceipts) {
    spendByMonth.set(r.month, (spendByMonth.get(r.month) ?? 0) + r.convertedTotal);
    countByMonth.set(r.month, (countByMonth.get(r.month) ?? 0) + 1);
  }

  const monthlySeries: MonthlySpendPoint[] = windowMonths.map((month) => ({
    month,
    label: monthLabels.get(month) ?? formatMonthLabel(month, false),
    spentCents: spendByMonth.get(month) ?? 0,
    budgetCents: resolveOverallBudgetForMonth(month, sortedDescBudgets),
    receiptCount: countByMonth.get(month) ?? 0,
    discountCents: discountByMonth.get(month) ?? 0,
  }));

  const totalSpentCents = monthlySeries.reduce((sum, m) => sum + m.spentCents, 0);
  const receiptCount = windowReceipts.length;
  const activeMonthsWithSpend = monthlySeries.filter((m) => m.spentCents > 0).length;
  const avgMonthlySpentCents =
    activeMonthsWithSpend > 0
      ? Math.round(totalSpentCents / activeMonthsWithSpend)
      : 0;
  const avgBasketCents =
    receiptCount > 0 ? Math.round(totalSpentCents / receiptCount) : 0;
  const totalDiscountCents = monthlySeries.reduce(
    (sum, m) => sum + m.discountCents,
    0
  );
  const currentMonthBudgetCents =
    monthlySeries[monthlySeries.length - 1]?.budgetCents ?? 0;

  // Current Month Daily Pace
  const daysInMonth = getDaysInMonth(currentMonth);
  const todayDay = Math.min(daysInMonth, Math.max(1, now.getDate()));
  const currentDaily = new Map<number, number>();
  const previousDaily = new Map<number, number>();
  const prevDaysInMonth = getDaysInMonth(previousMonth);

  for (const r of windowReceipts) {
    if (r.month === currentMonth) {
      const clampedDay = Math.min(daysInMonth, Math.max(1, r.day));
      currentDaily.set(
        clampedDay,
        (currentDaily.get(clampedDay) ?? 0) + r.convertedTotal
      );
    } else if (r.month === previousMonth) {
      const clampedDay = Math.min(prevDaysInMonth, Math.max(1, r.day));
      previousDaily.set(
        clampedDay,
        (previousDaily.get(clampedDay) ?? 0) + r.convertedTotal
      );
    }
  }

  const paceDays: DailyPacePoint[] = [];
  let runningCurrent = 0;
  let runningPrevious = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    runningPrevious += previousDaily.get(day) ?? 0;
    let currentCumulativeCents: number | null = null;
    if (day <= todayDay) {
      runningCurrent += currentDaily.get(day) ?? 0;
      currentCumulativeCents = runningCurrent;
    }
    const budgetPaceCents =
      currentMonthBudgetCents > 0
        ? Math.round((currentMonthBudgetCents * day) / daysInMonth)
        : 0;
    paceDays.push({
      day,
      currentCumulativeCents,
      previousCumulativeCents: runningPrevious,
      budgetPaceCents,
    });
  }

  // Category Mix
  const categoryLookup = new Map(categories.map((c) => [c.id, c]));
  const catTotals = new Map<string, number>();
  const catCurrent = new Map<string, number>();
  const catPrevious = new Map<string, number>();

  for (const item of windowLineItems) {
    const catId =
      item.categoryId && categoryLookup.has(item.categoryId)
        ? item.categoryId
        : fallbackCategoryId;
    const cents = convertCents(
      item.lineTotalCents,
      toCurrencyCode(item.currency),
      baseCurrency,
      fx
    );
    catTotals.set(catId, (catTotals.get(catId) ?? 0) + cents);

    const month = item.purchasedAt!.slice(0, 7);
    if (month === currentMonth) {
      catCurrent.set(catId, (catCurrent.get(catId) ?? 0) + cents);
    } else if (month === previousMonth) {
      catPrevious.set(catId, (catPrevious.get(catId) ?? 0) + cents);
    }
  }

  const totalCategorySpend = Array.from(catTotals.values()).reduce(
    (sum, v) => sum + v,
    0
  );

  const categoryMix: CategoryMixItem[] = [];
  for (const [catId, spentCents] of catTotals.entries()) {
    if (spentCents <= 0) continue;
    const meta = categoryLookup.get(catId);
    const currentMonthCents = catCurrent.get(catId) ?? 0;
    const previousMonthCents = catPrevious.get(catId) ?? 0;
    const momDeltaPercent =
      previousMonthCents > 0
        ? Math.round(
            ((currentMonthCents - previousMonthCents) / previousMonthCents) * 100
          )
        : null;

    categoryMix.push({
      categoryId: catId,
      name: meta?.name ?? "Other",
      icon: meta?.icon ?? "🛒",
      spentCents,
      sharePercent:
        totalCategorySpend > 0
          ? roundOneDecimal((spentCents / totalCategorySpend) * 100)
          : 0,
      currentMonthCents,
      previousMonthCents,
      momDeltaPercent,
    });
  }
  categoryMix.sort((a, b) => b.spentCents - a.spentCents);

  // Store Split
  const storeAcc = new Map<
    string,
    { spentCents: number; tripCount: number; discountCents: number }
  >();
  for (const r of windowReceipts) {
    const storeName = formatStoreName(r.store) || "Other Store";
    const existing = storeAcc.get(storeName) ?? {
      spentCents: 0,
      tripCount: 0,
      discountCents: 0,
    };
    existing.spentCents += r.convertedTotal;
    existing.tripCount += 1;
    existing.discountCents += discountByReceipt.get(r.id) ?? 0;
    storeAcc.set(storeName, existing);
  }

  const stores: StoreSplitItem[] = Array.from(storeAcc.entries())
    .map(([store, stats]) => ({
      store,
      spentCents: stats.spentCents,
      tripCount: stats.tripCount,
      avgBasketCents:
        stats.tripCount > 0
          ? Math.round(stats.spentCents / stats.tripCount)
          : 0,
      discountCents: stats.discountCents,
      sharePercent:
        totalSpentCents > 0
          ? roundOneDecimal((stats.spentCents / totalSpentCents) * 100)
          : 0,
    }))
    .sort((a, b) => b.spentCents - a.spentCents);

  // Personal Basket Inflation across repeat products (>= 2 distinct months)
  const productMonthlyPrices = new Map<
    string,
    {
      name: string;
      icon: string;
      months: Map<string, { sumCents: number; count: number }>;
    }
  >();

  for (const item of windowLineItems) {
    if (!item.productId || !item.unitPriceCents || item.unitPriceCents <= 0) {
      continue;
    }
    const month = item.purchasedAt!.slice(0, 7);
    const unitCents = convertCents(
      item.unitPriceCents,
      toCurrencyCode(item.currency),
      baseCurrency,
      fx
    );
    if (unitCents <= 0) continue;

    let entry = productMonthlyPrices.get(item.productId);
    if (!entry) {
      const cat = item.categoryId ? categoryLookup.get(item.categoryId) : null;
      entry = {
        name: item.productName || "Unknown item",
        icon: cat?.icon || "🛒",
        months: new Map(),
      };
      productMonthlyPrices.set(item.productId, entry);
    }
    const monthBucket = entry.months.get(month) ?? { sumCents: 0, count: 0 };
    monthBucket.sumCents += unitCents;
    monthBucket.count += 1;
    entry.months.set(month, monthBucket);
  }

  const trackedProducts: Array<{
    productId: string;
    name: string;
    icon: string;
    earliestCents: number;
    latestCents: number;
    changePercent: number;
    monthAvgs: Map<string, number>;
  }> = [];

  for (const [productId, entry] of productMonthlyPrices.entries()) {
    if (entry.months.size < 2) continue;

    const orderedMonths = windowMonths.filter((m) => entry.months.has(m));
    if (orderedMonths.length < 2) continue;

    const monthAvgs = new Map<string, number>();
    for (const m of orderedMonths) {
      const bucket = entry.months.get(m)!;
      monthAvgs.set(m, Math.round(bucket.sumCents / bucket.count));
    }

    const earliestCents = monthAvgs.get(orderedMonths[0])!;
    const latestCents = monthAvgs.get(orderedMonths[orderedMonths.length - 1])!;
    if (earliestCents <= 0) continue;

    const changePercent = roundOneDecimal(
      ((latestCents - earliestCents) / earliestCents) * 100
    );

    trackedProducts.push({
      productId,
      name: entry.name,
      icon: entry.icon,
      earliestCents,
      latestCents,
      changePercent,
      monthAvgs,
    });
  }

  const overallChangePercent =
    trackedProducts.length > 0
      ? roundOneDecimal(
          trackedProducts.reduce((sum, p) => sum + p.changePercent, 0) /
            trackedProducts.length
        )
      : null;

  const monthlyIndex: InflationIndexPoint[] = [];
  for (const month of windowMonths) {
    const ratios: number[] = [];
    for (const p of trackedProducts) {
      const avg = p.monthAvgs.get(month);
      if (avg != null && p.earliestCents > 0) {
        ratios.push((avg / p.earliestCents) * 100);
      }
    }
    if (ratios.length > 0) {
      const index = roundOneDecimal(
        ratios.reduce((sum, r) => sum + r, 0) / ratios.length
      );
      monthlyIndex.push({
        month,
        label: monthLabels.get(month) ?? formatMonthLabel(month, false),
        index,
        sampleSize: ratios.length,
      });
    }
  }

  const risers: InflationMover[] = trackedProducts
    .filter((p) => p.changePercent > 0)
    .sort((a, b) => b.changePercent - a.changePercent)
    .slice(0, 3)
    .map(({ productId, name, icon, earliestCents, latestCents, changePercent }) => ({
      productId,
      name,
      icon,
      earliestCents,
      latestCents,
      changePercent,
    }));

  const drops: InflationMover[] = trackedProducts
    .filter((p) => p.changePercent < 0)
    .sort((a, b) => a.changePercent - b.changePercent)
    .slice(0, 3)
    .map(({ productId, name, icon, earliestCents, latestCents, changePercent }) => ({
      productId,
      name,
      icon,
      earliestCents,
      latestCents,
      changePercent,
    }));

  return {
    monthsCount,
    currency: baseCurrency,
    secondaryCurrency: secondaryCurrency && secondaryCurrency !== baseCurrency ? secondaryCurrency : null,
    fx,
    currentMonth,
    summary: {
      totalSpentCents,
      avgMonthlySpentCents,
      receiptCount,
      avgBasketCents,
      totalDiscountCents,
      currentMonthBudgetCents,
    },
    monthlySeries,
    currentMonthPace: {
      month: currentMonth,
      monthLabel: formatMonthLabel(currentMonth, false),
      previousMonth,
      previousMonthLabel: formatMonthLabel(previousMonth, false),
      daysInMonth,
      todayDay,
      budgetCents: currentMonthBudgetCents,
      days: paceDays,
    },
    categories: categoryMix,
    stores,
    inflation: {
      overallChangePercent,
      trackedProductCount: trackedProducts.length,
      monthlyIndex,
      risers,
      drops,
    },
  };
}
