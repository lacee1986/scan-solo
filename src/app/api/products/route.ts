import { NextResponse } from "next/server";
import { db, prepareDb } from "@/db";
import { products, lineItems, receipts, categories } from "@/db/schema";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { toCurrencyCode, type CurrencyCode } from "@/lib/currency";
import { convertCents, getBaseCurrency, getFxRates } from "@/lib/fx";
import { RECEIPT_STATUS } from "@/lib/receipt-status";
import { formatStoreName } from "@/lib/store-names";

/** Purchases kept per product for the price-history view. */
const MAX_HISTORY_ENTRIES = 50;

export async function GET() {
  try {
    await prepareDb();

    const baseCurrency = getBaseCurrency();
    const fx = getFxRates();

    // One pass over all purchases instead of a query per product.
    const [allProducts, allCategories, purchases] = await Promise.all([
      db.select().from(products),
      db.select().from(categories),
      db
        .select({
          lineItemId: lineItems.id,
          productId: lineItems.productId,
          unitPriceCents: lineItems.unitPriceCents,
          quantity: lineItems.quantity,
          lineTotalCents: lineItems.lineTotalCents,
          purchasedAt: receipts.purchasedAt,
          store: receipts.store,
          currency: receipts.currency,
        })
        .from(lineItems)
        .innerJoin(receipts, eq(lineItems.receiptId, receipts.id))
        .where(and(isNotNull(lineItems.productId), eq(receipts.status, RECEIPT_STATUS.confirmed)))
        .orderBy(desc(receipts.purchasedAt), desc(receipts.createdAt)),
    ]);

    const categoryMap = new Map(allCategories.map((c) => [c.id, c]));
    const historyByProduct = new Map<string, typeof purchases>();

    for (const purchase of purchases) {
      if (!purchase.productId) continue;
      const history = historyByProduct.get(purchase.productId);
      if (history) {
        history.push(purchase);
      } else {
        historyByProduct.set(purchase.productId, [purchase]);
      }
    }

    const productDetails = allProducts.map((product) => {
      const history = historyByProduct.get(product.id) ?? [];
      const [last, previous] = history;

      // Purchases can be in different currencies, so compare in one currency.
      let priceChangePercent: number | null = null;
      if (last?.unitPriceCents && previous?.unitPriceCents) {
        const lastBase = convertCents(
          last.unitPriceCents,
          toCurrencyCode(last.currency),
          baseCurrency,
          fx
        );
        const previousBase = convertCents(
          previous.unitPriceCents,
          toCurrencyCode(previous.currency),
          baseCurrency,
          fx
        );
        if (previousBase > 0) {
          priceChangePercent = Math.round(((lastBase - previousBase) / previousBase) * 100);
        }
      }

      const category = product.categoryId ? categoryMap.get(product.categoryId) : null;

      return {
        ...product,
        categoryName: category?.name || "Other",
        categoryIcon: category?.icon || "🛒",
        lastUnitPriceCents: last?.unitPriceCents ?? null,
        lastPurchasedAt: last?.purchasedAt ?? null,
        lastStore: last?.store ? formatStoreName(last.store) : null,
        currency: (last ? toCurrencyCode(last.currency) : baseCurrency) as CurrencyCode,
        priceChangePercent,
        historyCount: history.length,
        history: history.slice(0, MAX_HISTORY_ENTRIES).map((h) => ({
          ...h,
          store: formatStoreName(h.store),
        })),
      };
    });

    return NextResponse.json({
      products: productDetails,
      categories: allCategories,
      baseCurrency,
      fx,
    });
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Failed to fetch products", details }, { status: 500 });
  }
}
