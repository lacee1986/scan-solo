import { NextResponse } from "next/server";
import { db, prepareDb, FALLBACK_CATEGORY_ID } from "@/db";
import { budgets, receipts, lineItems, products, categories } from "@/db/schema";
import { and, desc, eq, isNull, like, lte } from "drizzle-orm";
import crypto from "crypto";
import { toCurrencyCode } from "@/lib/currency";
import { formatLocalMonth } from "@/lib/dates";
import { convertCents, getBaseCurrency, getFxRates, getSecondaryCurrency } from "@/lib/fx";
import { RECEIPT_STATUS } from "@/lib/receipt-status";

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export const dynamic = "force-dynamic";

async function upsertBudgetEntries(
  month: string,
  entries: Array<{ categoryId: string | null; amountCents: number }>
): Promise<void> {
  await db.transaction(async (tx) => {
    for (const entry of entries) {
      const [existing] = await tx
        .select({ id: budgets.id })
        .from(budgets)
        .where(
          and(
            eq(budgets.month, month),
            entry.categoryId ? eq(budgets.categoryId, entry.categoryId) : isNull(budgets.categoryId)
          )
        );

      if (existing) {
        await tx.update(budgets).set({ amountCents: entry.amountCents }).where(eq(budgets.id, existing.id));
      } else {
        await tx.insert(budgets).values({
          id: `bgt_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
          categoryId: entry.categoryId,
          month,
          amountCents: entry.amountCents,
        });
      }
    }
  });
}

/**
 * Spend is reported in a single base currency (see `BASE_CURRENCY`/`HUF_PER_EUR`);
 * budget amounts are stored in that same currency.
 */
export async function GET(request: Request) {
  try {
    await prepareDb();

    const requestedMonth = new URL(request.url).searchParams.get("month");
    const month = requestedMonth && MONTH_PATTERN.test(requestedMonth) ? requestedMonth : formatLocalMonth();

    const baseCurrency = getBaseCurrency();
    const fx = getFxRates();
    const inMonth = and(like(receipts.purchasedAt, `${month}%`), eq(receipts.status, RECEIPT_STATUS.confirmed));

    const [monthBudgets, allCategories, monthReceipts, monthItems] = await Promise.all([
      db.select().from(budgets).where(eq(budgets.month, month)),
      db.select().from(categories),
      db
        .select({ totalCents: receipts.totalCents, currency: receipts.currency })
        .from(receipts)
        .where(inMonth),
      // Single join instead of per-receipt and per-product lookups.
      db
        .select({
          lineTotalCents: lineItems.lineTotalCents,
          currency: receipts.currency,
          categoryId: products.categoryId,
        })
        .from(lineItems)
        .innerJoin(receipts, eq(lineItems.receiptId, receipts.id))
        .leftJoin(products, eq(lineItems.productId, products.id))
        .where(inMonth),
    ]);

    let effectiveBudgets = monthBudgets;
    // If no budget definitions exist for the requested month, inherit the most recent month's budget settings.
    if (effectiveBudgets.length === 0) {
      const [latestBudgetMonth] = await db
        .select({ month: budgets.month })
        .from(budgets)
        .where(lte(budgets.month, month))
        .orderBy(desc(budgets.month))
        .limit(1);

      if (latestBudgetMonth?.month) {
        effectiveBudgets = await db.select().from(budgets).where(eq(budgets.month, latestBudgetMonth.month));
      } else {
        // If there are no budgets prior to this month either, look for ANY latest month budget
        const [anyLatestMonth] = await db
          .select({ month: budgets.month })
          .from(budgets)
          .orderBy(desc(budgets.month))
          .limit(1);
        if (anyLatestMonth?.month) {
          effectiveBudgets = await db.select().from(budgets).where(eq(budgets.month, anyLatestMonth.month));
        }
      }
    }

    const overallSpentCents = monthReceipts.reduce(
      (sum, receipt) =>
        sum + convertCents(receipt.totalCents || 0, toCurrencyCode(receipt.currency), baseCurrency, fx),
      0
    );

    const spentByCategory = new Map<string, number>();
    for (const item of monthItems) {
      const categoryId = item.categoryId || FALLBACK_CATEGORY_ID;
      const cents = convertCents(item.lineTotalCents, toCurrencyCode(item.currency), baseCurrency, fx);
      spentByCategory.set(categoryId, (spentByCategory.get(categoryId) || 0) + cents);
    }

    const overallBudget = effectiveBudgets.find((b) => !b.categoryId) || null;
    const categoryBreakdown = allCategories.map((category) => ({
      categoryId: category.id,
      categoryName: category.name,
      icon: category.icon,
      budgetAmountCents: effectiveBudgets.find((b) => b.categoryId === category.id)?.amountCents || 0,
      spentCents: spentByCategory.get(category.id) || 0,
    }));

    return NextResponse.json(
      {
        month,
        currency: baseCurrency,
        secondaryCurrency: getSecondaryCurrency(),
        fx,
        overallBudgetCents: overallBudget?.amountCents || 0,
        overallSpentCents,
        categoryBreakdown,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Failed to fetch budgets", details }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await prepareDb();
    const body = await request.json();

    const month = typeof body?.month === "string" ? body.month.trim() : "";
    if (!MONTH_PATTERN.test(month)) {
      return NextResponse.json({ error: "Invalid month format. Must be YYYY-MM." }, { status: 400 });
    }

    // Handle batch budget save: { month, overallBudgetCents, categories: [{ categoryId, amountCents }] }
    if (Array.isArray(body?.categories) || typeof body?.overallBudgetCents === "number") {
      const allCategories = await db.select({ id: categories.id }).from(categories);
      const validCategoryIds = new Set(allCategories.map((c) => c.id));

      const entriesToSave: Array<{ categoryId: string | null; amountCents: number }> = [];

      if (typeof body?.overallBudgetCents === "number") {
        const overallAmount = Math.max(0, Math.round(body.overallBudgetCents));
        entriesToSave.push({ categoryId: null, amountCents: overallAmount });
      }

      if (Array.isArray(body?.categories)) {
        for (const item of body.categories) {
          const catId = typeof item?.categoryId === "string" ? item.categoryId : null;
          if (catId && validCategoryIds.has(catId)) {
            const amount = typeof item?.amountCents === "number" ? Math.max(0, Math.round(item.amountCents)) : 0;
            entriesToSave.push({ categoryId: catId, amountCents: amount });
          }
        }
      }

      await upsertBudgetEntries(month, entriesToSave);

      return NextResponse.json({ success: true, count: entriesToSave.length });
    }

    // Single category update (legacy/singular mode)
    const amountCents = typeof body?.amountCents === "number" ? Math.round(body.amountCents) : NaN;
    const categoryId = typeof body?.categoryId === "string" && body.categoryId ? body.categoryId : null;

    if (!Number.isFinite(amountCents) || amountCents < 0) {
      return NextResponse.json({ error: "Invalid amount" }, { status: 400 });
    }

    if (categoryId) {
      const [category] = await db.select({ id: categories.id }).from(categories).where(eq(categories.id, categoryId));
      if (!category) {
        return NextResponse.json({ error: "Unknown category" }, { status: 400 });
      }
    }

    await upsertBudgetEntries(month, [{ categoryId, amountCents }]);

    return NextResponse.json({ success: true });
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Failed to set budget", details }, { status: 500 });
  }
}
