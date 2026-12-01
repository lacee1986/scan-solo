import { toCurrencyCode, type CurrencyCode } from "./currency.ts";
import { convertCents, type FxRates } from "./fx.ts";

/**
 * Resolves a shopping item's estimated price in `baseCurrency` minor units.
 * Stored `estimatedPriceCents` is already in `baseCurrency`; fallback prices
 * come from historical receipt line items and must be FX-converted first.
 */
export function resolveItemBasePriceCents(
  storedEstimatedPriceCents: number | null,
  latestPurchase: { unitPriceCents: number | null; currency: string } | undefined,
  baseCurrency: CurrencyCode,
  fx: FxRates
): number | null {
  if (storedEstimatedPriceCents != null) {
    return storedEstimatedPriceCents;
  }
  if (latestPurchase?.unitPriceCents != null) {
    return convertCents(
      latestPurchase.unitPriceCents,
      toCurrencyCode(latestPurchase.currency),
      baseCurrency,
      fx
    );
  }
  return null;
}

export interface ShoppingComparisonItem {
  productId: string | null;
  quantity: number;
  estimatedPriceCents: number | null;
}

export interface StoreComparisonResult {
  store: string;
  estimatedTotalCents: number;
  matchedItemsCount: number;
}

/**
 * Estimates total basket cost per store using direct historical store prices
 * (already converted to base currency) and relative store price factors for
 * unpriced items.
 */
export function computeStoreComparison(
  activeItems: ShoppingComparisonItem[],
  productStorePrices: Map<string, Map<string, number>>
): StoreComparisonResult[] {
  const storeRatios = new Map<string, number[]>();
  for (const storeMap of productStorePrices.values()) {
    if (storeMap.size < 2) continue;
    const avg = Array.from(storeMap.values()).reduce((a, b) => a + b, 0) / storeMap.size;
    if (avg <= 0) continue;
    for (const [store, price] of storeMap.entries()) {
      const list = storeRatios.get(store) || [];
      list.push(price / avg);
      storeRatios.set(store, list);
    }
  }

  const storePriceFactors = new Map<string, number>();
  for (const [store, ratios] of storeRatios.entries()) {
    if (ratios.length > 0) {
      storePriceFactors.set(store, ratios.reduce((a, b) => a + b, 0) / ratios.length);
    }
  }

  const knownStores = new Set<string>();
  for (const storeMap of productStorePrices.values()) {
    for (const s of storeMap.keys()) {
      knownStores.add(s);
    }
  }

  const storeComparison: StoreComparisonResult[] = [];
  const minMatchesRequired =
    activeItems.length <= 2 ? 1 : Math.max(2, Math.ceil(activeItems.length * 0.2));

  if (activeItems.length > 0 && knownStores.size > 0) {
    for (const store of knownStores) {
      let storeTotal = 0;
      let matched = 0;
      const storeFactor = storePriceFactors.get(store) ?? 1.0;

      for (const item of activeItems) {
        if (!item.productId) {
          if (item.estimatedPriceCents != null) {
            storeTotal += Math.round(item.estimatedPriceCents * storeFactor * (item.quantity || 1));
          }
          continue;
        }
        const prices = productStorePrices.get(item.productId);
        if (prices?.has(store)) {
          const price = prices.get(store)!;
          storeTotal += Math.round(price * (item.quantity || 1));
          matched++;
        } else if (item.estimatedPriceCents != null) {
          const estimatedPrice = Math.round(item.estimatedPriceCents * storeFactor);
          storeTotal += Math.round(estimatedPrice * (item.quantity || 1));
        }
      }
      if (matched >= minMatchesRequired) {
        storeComparison.push({
          store,
          estimatedTotalCents: storeTotal,
          matchedItemsCount: matched,
        });
      }
    }
    storeComparison.sort((a, b) => a.estimatedTotalCents - b.estimatedTotalCents);
  }

  return storeComparison;
}
