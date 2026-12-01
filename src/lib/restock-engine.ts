export interface PurchaseRecord {
  productId: string;
  purchasedAt: string; // YYYY-MM-DD
  unitPriceCents: number | null;
  store: string | null;
  currency: string;
}

export interface RestockCandidate {
  productId: string;
  canonicalName: string;
  categoryId: string | null;
  categoryName: string;
  categoryIcon: string;
  lastUnitPriceCents: number | null;
  currency: string;
  lastStore: string | null;
  lastPurchasedAt: string;
  daysSinceLastPurchase: number;
  averageIntervalDays: number;
  purchaseCount: number;
  urgencyLevel: "urgent" | "due_soon" | "staple_check";
  urgencyRatio: number;
  reason: string;
}

const COMMON_STAPLE_REGEX =
  /(milk|egg|bread|butter|coffee|banana|apple|potato|onion|cheese|yogurt|yoghurt|water|pasta|rice|toilet|paper|oil|flour|sugar)/i;

const LUXURY_OR_TREAT_REGEX =
  /\b(doughnuts?|donuts?|fánk|cakes?|cupcakes?|muffins?|brownies?|pastr(y|ies)|croissants?|turnovers?|pain\s+suisse|danish|tarts?|eclairs?|scones?|waffles?|pancakes?|cookies?|biscuits?|wafers?|shortbread|brioche|ice\s+cream|loll(y|ies)|popsicles?|gelatos?|sorbets?|sundaes?|puddings?|mousse|desserts?|chocolates?|choc|cand(y|ies)|gumm(y|ies)|sweets?|crisps?|chips|popcorn|pretzels?|energy\s+drinks?|colas?|coke|pepsi|fanta|sprites?|7up|sodas?|fizzy|rock\s+shandy|lucozade|red\s*bull|monster|beers?|lagers?|ales?|ciders?|wines?|vodkas?|whiskey|whisky|gin|rum|prosecco|champagne|liqueurs?|flowers?|bouquets?|orchids?|plants?|toys?|deposits?|drs|pfand|betétdíj|betetdij)\b/i;

const EXCLUDED_CATEGORIES = new Set(["cat-snacks", "cat-alcohol"]);

/**
 * Determines whether a product qualifies as a basic grocery staple for
 * restock recommendations, excluding luxury/treat items, sweets, snacks,
 * alcohol, soft drinks, and non-groceries.
 */
export function isBasicRestockItem(canonicalName: string, categoryId: string | null): boolean {
  if (categoryId && EXCLUDED_CATEGORIES.has(categoryId)) {
    return false;
  }
  if (!canonicalName) return false;
  if (LUXURY_OR_TREAT_REGEX.test(canonicalName)) {
    return false;
  }
  return true;
}

/**
 * Calculates restock suggestions based on purchase intervals and days since last purchase.
 */
export function calculateRestockSuggestions(
  purchasesByProduct: Map<string, PurchaseRecord[]>,
  productMetaMap: Map<
    string,
    { canonicalName: string; categoryId: string | null; categoryName: string; categoryIcon: string }
  >,
  existingProductIdsOnList: Set<string>,
  now: Date = new Date()
): RestockCandidate[] {
  const suggestions: RestockCandidate[] = [];

  for (const [productId, purchases] of purchasesByProduct.entries()) {
    if (existingProductIdsOnList.has(productId)) {
      continue;
    }

    const meta = productMetaMap.get(productId);
    if (!meta) continue;

    // Filter out luxury / treat items, snacks, alcohol, soft drinks, deposits, etc.
    if (!isBasicRestockItem(meta.canonicalName, meta.categoryId)) {
      continue;
    }

    // Filter valid dates and sort ascending
    const validPurchases = purchases
      .filter((p) => p.purchasedAt && !isNaN(Date.parse(p.purchasedAt)))
      .sort((a, b) => Date.parse(a.purchasedAt) - Date.parse(b.purchasedAt));

    if (validPurchases.length === 0) continue;

    const latest = validPurchases[validPurchases.length - 1];
    const latestTime = Date.parse(latest.purchasedAt);
    const daysSinceLastPurchase = Math.max(
      0,
      Math.floor((now.getTime() - latestTime) / (1000 * 60 * 60 * 24))
    );

    // Products not purchased in the last 60 days are stale, not "running low in pantry"
    if (daysSinceLastPurchase > 60) continue;

    const purchaseCount = validPurchases.length;

    if (purchaseCount >= 2) {
      // Calculate average interval between distinct purchase dates
      const uniqueDates = Array.from(new Set(validPurchases.map((p) => p.purchasedAt))).sort();
      if (uniqueDates.length >= 2) {
        const firstTime = Date.parse(uniqueDates[0]);
        const lastTime = Date.parse(uniqueDates[uniqueDates.length - 1]);
        const totalSpanDays = Math.max(1, Math.round((lastTime - firstTime) / (1000 * 60 * 60 * 24)));
        const avgInterval = Math.max(2, Math.round(totalSpanDays / (uniqueDates.length - 1)));

        // If it's been more than 2.5x the normal interval, it's inactive / abandoned rather than running low
        if (daysSinceLastPurchase > Math.max(30, avgInterval * 2.5)) continue;

        const rawUrgencyRatio = daysSinceLastPurchase / avgInterval;
        const urgencyRatio = Math.min(2.5, rawUrgencyRatio);

        if (rawUrgencyRatio >= 0.75 || (daysSinceLastPurchase >= avgInterval - 2 && daysSinceLastPurchase >= 3)) {
          let urgencyLevel: "urgent" | "due_soon" | "staple_check" = "due_soon";
          let reason = `Usually bought every ${avgInterval} days (${daysSinceLastPurchase}d ago)`;

          if (rawUrgencyRatio >= 1.2 || daysSinceLastPurchase >= avgInterval + 3) {
            urgencyLevel = "urgent";
            reason = `Overdue! Usually every ${avgInterval} days (${daysSinceLastPurchase}d ago)`;
          }

          suggestions.push({
            productId,
            canonicalName: meta.canonicalName,
            categoryId: meta.categoryId,
            categoryName: meta.categoryName,
            categoryIcon: meta.categoryIcon,
            lastUnitPriceCents: latest.unitPriceCents,
            currency: latest.currency || "EUR",
            lastStore: latest.store,
            lastPurchasedAt: latest.purchasedAt,
            daysSinceLastPurchase,
            averageIntervalDays: avgInterval,
            purchaseCount,
            urgencyLevel,
            urgencyRatio,
            reason,
          });
        }
      }
    } else if (purchaseCount === 1 && COMMON_STAPLE_REGEX.test(meta.canonicalName)) {
      // Single purchase of a known family staple within the last 28 days
      if (daysSinceLastPurchase >= 6 && daysSinceLastPurchase <= 28) {
        suggestions.push({
          productId,
          canonicalName: meta.canonicalName,
          categoryId: meta.categoryId,
          categoryName: meta.categoryName,
          categoryIcon: meta.categoryIcon,
          lastUnitPriceCents: latest.unitPriceCents,
          currency: latest.currency || "EUR",
          lastStore: latest.store,
          lastPurchasedAt: latest.purchasedAt,
          daysSinceLastPurchase,
          averageIntervalDays: 7,
          purchaseCount: 1,
          urgencyLevel: daysSinceLastPurchase >= 10 ? "urgent" : "staple_check",
          urgencyRatio: Math.min(1.8, daysSinceLastPurchase / 7),
          reason: `Pantry staple (${daysSinceLastPurchase}d ago)`,
        });
      }
    }
  }

  // Sort by urgency ratio descending
  return suggestions.sort((a, b) => b.urgencyRatio - a.urgencyRatio);
}

