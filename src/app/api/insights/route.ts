import { NextResponse } from "next/server";
import { db, prepareDb, FALLBACK_CATEGORY_ID } from "@/db";
import { budgets, receipts, lineItems, products, categories } from "@/db/schema";
import { and, eq, gte, isNull } from "drizzle-orm";
import { getBaseCurrency, getFxRates, getSecondaryCurrency } from "@/lib/fx";
import { RECEIPT_STATUS } from "@/lib/receipt-status";
import {
  buildInsightsData,
  getWindowMonths,
  type InsightsWindowMonths,
} from "@/lib/insights";

export const dynamic = "force-dynamic";

function parseWindowMonths(raw: string | null): InsightsWindowMonths {
  if (raw === "3") return 3;
  if (raw === "12") return 12;
  return 6;
}

export async function GET(request: Request) {
  try {
    await prepareDb();

    const url = new URL(request.url);
    const monthsCount = parseWindowMonths(url.searchParams.get("months"));
    const now = new Date();
    const windowMonths = getWindowMonths(monthsCount, now);
    const startDate = `${windowMonths[0]}-01`;

    const baseCurrency = getBaseCurrency();
    const fx = getFxRates();
    const inWindow = and(
      eq(receipts.status, RECEIPT_STATUS.confirmed),
      gte(receipts.purchasedAt, startDate)
    );

    const [windowReceipts, windowItems, allCategories, overallBudgets] =
      await Promise.all([
        db
          .select({
            id: receipts.id,
            store: receipts.store,
            purchasedAt: receipts.purchasedAt,
            currency: receipts.currency,
            totalCents: receipts.totalCents,
          })
          .from(receipts)
          .where(inWindow),
        db
          .select({
            receiptId: lineItems.receiptId,
            productId: lineItems.productId,
            productName: products.canonicalName,
            categoryId: products.categoryId,
            unitPriceCents: lineItems.unitPriceCents,
            lineTotalCents: lineItems.lineTotalCents,
            discountCents: lineItems.discountCents,
            purchasedAt: receipts.purchasedAt,
            currency: receipts.currency,
          })
          .from(lineItems)
          .innerJoin(receipts, eq(lineItems.receiptId, receipts.id))
          .leftJoin(products, eq(lineItems.productId, products.id))
          .where(inWindow),
        db
          .select({
            id: categories.id,
            name: categories.name,
            icon: categories.icon,
          })
          .from(categories),
        db
          .select({
            month: budgets.month,
            amountCents: budgets.amountCents,
          })
          .from(budgets)
          .where(isNull(budgets.categoryId)),
      ]);

    const payload = buildInsightsData({
      monthsCount,
      baseCurrency,
      secondaryCurrency: getSecondaryCurrency(),
      fx,
      receipts: windowReceipts,
      lineItems: windowItems,
      categories: allCategories,
      overallBudgets,
      fallbackCategoryId: FALLBACK_CATEGORY_ID,
      now,
    });

    return NextResponse.json(payload);
  } catch (error) {
    console.error("Error computing insights:", error);
    return NextResponse.json(
      { error: "Failed to load insights" },
      { status: 500 }
    );
  }
}
