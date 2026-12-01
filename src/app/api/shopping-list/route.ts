import { NextRequest, NextResponse } from "next/server";
import { db, prepareDb, FALLBACK_CATEGORY_ID } from "@/db";
import { shoppingItems, products, categories, lineItems, receipts } from "@/db/schema";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { toCurrencyCode } from "@/lib/currency";
import { convertCents, getBaseCurrency, getFxRates } from "@/lib/fx";
import { RECEIPT_STATUS } from "@/lib/receipt-status";
import { calculateRestockSuggestions, PurchaseRecord } from "@/lib/restock-engine";
import { computeStoreComparison, resolveItemBasePriceCents } from "@/lib/shopping-math";
import { formatStoreName } from "@/lib/store-names";
import crypto from "crypto";

export async function GET() {
  try {
    await prepareDb();

    const baseCurrency = getBaseCurrency();
    const fx = getFxRates();

    // 1. Fetch current shopping list items
    const [rawItems, allCategories, allProducts, confirmedPurchases] = await Promise.all([
      db
        .select({
          id: shoppingItems.id,
          productId: shoppingItems.productId,
          name: shoppingItems.name,
          categoryId: shoppingItems.categoryId,
          quantity: shoppingItems.quantity,
          unit: shoppingItems.unit,
          isCompleted: shoppingItems.isCompleted,
          estimatedPriceCents: shoppingItems.estimatedPriceCents,
          targetStore: shoppingItems.targetStore,
          notes: shoppingItems.notes,
          createdAt: shoppingItems.createdAt,
        })
        .from(shoppingItems)
        .orderBy(desc(shoppingItems.createdAt)),
      db.select().from(categories),
      db.select().from(products),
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

    // Map purchases by product
    const purchasesByProduct = new Map<string, PurchaseRecord[]>();
    // Latest purchase by store for store comparison
    const productStorePrices = new Map<string, Map<string, number>>();

    for (const p of confirmedPurchases) {
      if (!p.productId) continue;
      const formattedStore = formatStoreName(p.store);
      const record: PurchaseRecord = {
        productId: p.productId,
        purchasedAt: p.purchasedAt || "",
        unitPriceCents: p.unitPriceCents,
        store: formattedStore || null,
        currency: p.currency,
      };

      const existing = purchasesByProduct.get(p.productId);
      if (existing) {
        existing.push(record);
      } else {
        purchasesByProduct.set(p.productId, [record]);
      }

      if (formattedStore && p.unitPriceCents) {
        const storeKey = formattedStore;
        let storePrices = productStorePrices.get(p.productId);
        if (!storePrices) {
          storePrices = new Map();
          productStorePrices.set(p.productId, storePrices);
        }
        if (!storePrices.has(storeKey)) {
          const priceBase = convertCents(
            p.unitPriceCents,
            toCurrencyCode(p.currency),
            baseCurrency,
            fx
          );
          storePrices.set(storeKey, priceBase);
        }
      }
    }

    // Enrich shopping items with category details and latest known price in baseCurrency
    const enrichedItems = rawItems.map((item) => {
      const cat = item.categoryId ? categoryMap.get(item.categoryId) : null;
      const latestPurchase = item.productId ? purchasesByProduct.get(item.productId)?.[0] : undefined;
      const estPrice = resolveItemBasePriceCents(
        item.estimatedPriceCents,
        latestPurchase,
        baseCurrency,
        fx
      );

      return {
        ...item,
        categoryName: cat?.name || "General",
        categoryIcon: cat?.icon || "🛒",
        estimatedPriceCents: estPrice,
      };
    });

    // Calculate Basket Totals
    const activeItems = enrichedItems.filter((i) => !i.isCompleted);
    const completedItems = enrichedItems.filter((i) => i.isCompleted);

    let estimatedTotalCents = 0;
    for (const item of activeItems) {
      if (item.estimatedPriceCents) {
        estimatedTotalCents += Math.round(item.estimatedPriceCents * (item.quantity || 1));
      }
    }

    const storeComparison = computeStoreComparison(activeItems, productStorePrices);


    // Compute Restock Radar suggestions
    const productMetaMap = new Map<
      string,
      { canonicalName: string; categoryId: string | null; categoryName: string; categoryIcon: string }
    >();
    for (const p of allProducts) {
      const cat = p.categoryId ? categoryMap.get(p.categoryId) : null;
      productMetaMap.set(p.id, {
        canonicalName: p.canonicalName,
        categoryId: p.categoryId,
        categoryName: cat?.name || "General",
        categoryIcon: cat?.icon || "🛒",
      });
    }

    const activeProductIds = new Set(
      activeItems.filter((i) => i.productId).map((i) => i.productId as string)
    );

    const restockSuggestions = calculateRestockSuggestions(
      purchasesByProduct,
      productMetaMap,
      activeProductIds
    );

    return NextResponse.json({
      items: enrichedItems,
      stats: {
        totalActive: activeItems.length,
        totalCompleted: completedItems.length,
        estimatedTotalCents,
        currency: baseCurrency,
      },
      storeComparison,
      restockSuggestions: restockSuggestions.slice(0, 10),
    });
  } catch (error) {
    console.error("GET /api/shopping-list failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load shopping list" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    await prepareDb();

    const body = await req.json();
    const {
      name,
      productId,
      categoryId,
      quantity = 1,
      unit,
      estimatedPriceCents,
      estimatedPriceCurrency,
      targetStore,
      notes,
    } = body;

    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Item name is required" }, { status: 400 });
    }

    const baseCurrency = getBaseCurrency();
    const fx = getFxRates();

    let finalCategoryId = categoryId || FALLBACK_CATEGORY_ID;
    let finalEstimatedPrice: number | null = null;
    if (estimatedPriceCents != null && Number.isFinite(Number(estimatedPriceCents))) {
      const rawPrice = Math.round(Number(estimatedPriceCents));
      finalEstimatedPrice = estimatedPriceCurrency
        ? convertCents(rawPrice, toCurrencyCode(estimatedPriceCurrency, baseCurrency), baseCurrency, fx)
        : rawPrice;
    }

    // If productId provided, auto-fill category and latest confirmed price (converted to baseCurrency) if missing
    if (productId) {
      const prod = await db.select().from(products).where(eq(products.id, productId)).limit(1);
      if (prod.length > 0) {
        if (!categoryId && prod[0].categoryId) {
          finalCategoryId = prod[0].categoryId;
        }
        if (finalEstimatedPrice == null) {
          const recent = await db
            .select({ unitPriceCents: lineItems.unitPriceCents, currency: receipts.currency })
            .from(lineItems)
            .innerJoin(receipts, eq(lineItems.receiptId, receipts.id))
            .where(
              and(
                eq(lineItems.productId, productId),
                eq(receipts.status, RECEIPT_STATUS.confirmed),
                isNotNull(lineItems.unitPriceCents)
              )
            )
            .orderBy(desc(receipts.purchasedAt), desc(receipts.createdAt))
            .limit(1);
          if (recent.length > 0 && recent[0].unitPriceCents != null) {
            finalEstimatedPrice = convertCents(
              recent[0].unitPriceCents,
              toCurrencyCode(recent[0].currency),
              baseCurrency,
              fx
            );
          }
        }
      }
    }

    const newItem = {
      id: `shop-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
      productId: productId || null,
      name: name.trim(),
      categoryId: finalCategoryId,
      quantity: Number(quantity) || 1,
      unit: unit ? String(unit).trim() : null,
      isCompleted: false,
      estimatedPriceCents: finalEstimatedPrice,
      targetStore: targetStore ? String(targetStore).trim() : null,
      notes: notes ? String(notes).trim() : null,
      createdAt: new Date().toISOString(),
    };

    await db.insert(shoppingItems).values(newItem);

    return NextResponse.json({ success: true, item: newItem });
  } catch (error) {
    console.error("POST /api/shopping-list failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to add item" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await prepareDb();

    const body = await req.json();
    const { id, isCompleted, quantity, name, notes, targetStore } = body;

    if (!id || typeof id !== "string") {
      return NextResponse.json({ error: "Item id is required" }, { status: 400 });
    }

    const updateFields: Partial<typeof shoppingItems.$inferInsert> = {};
    if (typeof isCompleted === "boolean") updateFields.isCompleted = isCompleted;
    if (typeof quantity === "number" && quantity > 0) updateFields.quantity = quantity;
    if (typeof name === "string" && name.trim()) updateFields.name = name.trim();
    if (notes !== undefined) updateFields.notes = notes;
    if (targetStore !== undefined) updateFields.targetStore = targetStore;

    if (Object.keys(updateFields).length === 0) {
      return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    }

    await db.update(shoppingItems).set(updateFields).where(eq(shoppingItems.id, id));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PATCH /api/shopping-list failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update item" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await prepareDb();

    const { searchParams } = new URL(req.url);
    const action = searchParams.get("action");
    const id = searchParams.get("id");

    if (action === "clear_completed") {
      await db.delete(shoppingItems).where(eq(shoppingItems.isCompleted, true));
      return NextResponse.json({ success: true, message: "Completed items cleared" });
    }

    if (!id) {
      return NextResponse.json({ error: "Missing item id" }, { status: 400 });
    }

    await db.delete(shoppingItems).where(eq(shoppingItems.id, id));
    return NextResponse.json({ success: true, message: "Item deleted" });
  } catch (error) {
    console.error("DELETE /api/shopping-list failed:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to delete item" },
      { status: 500 }
    );
  }
}
