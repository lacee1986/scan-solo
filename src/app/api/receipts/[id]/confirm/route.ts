import { NextResponse } from "next/server";
import { db, prepareDb, FALLBACK_CATEGORY_ID } from "@/db";
import { receipts, lineItems, products, productAliases, categories } from "@/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import crypto from "crypto";
import { normalizeAliasText } from "@/lib/aliases";
import { toCurrencyCode, toCents, toPositiveNumber } from "@/lib/currency";
import { getBaseCurrency } from "@/lib/fx";
import { normalizeReceiptDate } from "@/lib/dates";
import { RECEIPT_STATUS } from "@/lib/receipt-status";
import { formatStoreName } from "@/lib/store-names";
import { inferProductCategory } from "@/lib/product-categories";

interface ConfirmItemPayload {
  id?: unknown;
  rawText?: unknown;
  productId?: unknown;
  newCanonicalName?: unknown;
  categoryId?: unknown;
  quantity?: unknown;
  unit?: unknown;
  unitPriceCents?: unknown;
  lineTotalCents?: unknown;
  discountCents?: unknown;
}

function toTrimmedString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await prepareDb();
    const { id: receiptId } = await params;
    const body = await request.json();

    const [receipt] = await db.select().from(receipts).where(eq(receipts.id, receiptId));
    if (!receipt) {
      return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    }

    const items: ConfirmItemPayload[] = Array.isArray(body?.items) ? body.items : [];
    const store = formatStoreName(toTrimmedString(body?.store)) || null;
    const purchasedAt = normalizeReceiptDate(typeof body?.purchasedAt === "string" ? body.purchasedAt : null);
    const currency = toCurrencyCode(
      body?.currency,
      toCurrencyCode(receipt.currency, getBaseCurrency())
    );

    // Only line items that belong to this receipt may be updated.
    const existingItems = await db
      .select({ id: lineItems.id })
      .from(lineItems)
      .where(eq(lineItems.receiptId, receiptId));
    const ownedItemIds = new Set(existingItems.map((item) => item.id));

    const knownCategoryIds = new Set((await db.select({ id: categories.id }).from(categories)).map((c) => c.id));
    const knownProductIds = new Set((await db.select({ id: products.id }).from(products)).map((p) => p.id));

    const submittedItemIds = new Set(
      items.map((item) => (typeof item.id === "string" ? item.id : null)).filter((id): id is string => Boolean(id))
    );

    const now = new Date().toISOString();
    const createdProductNames = new Map<string, string>();

    await db.transaction(async (tx) => {
      // 1. Delete line items that the user removed in the review UI
      for (const existing of existingItems) {
        if (!submittedItemIds.has(existing.id)) {
          await tx.delete(lineItems).where(eq(lineItems.id, existing.id));
        }
      }

      // 2. Process all submitted items (both existing and newly added)
      for (let idx = 0; idx < items.length; idx++) {
        const item = items[idx];
        const itemId = typeof item.id === "string" ? item.id : null;
        const isExistingItem = itemId && ownedItemIds.has(itemId);

        const requestedProductId = typeof item.productId === "string" ? item.productId : null;
        let finalProductId = requestedProductId && knownProductIds.has(requestedProductId) ? requestedProductId : null;
        const newCanonicalName = toTrimmedString(item.newCanonicalName);

        if (!finalProductId && newCanonicalName) {
          const lowerName = newCanonicalName.toLowerCase();
          if (createdProductNames.has(lowerName)) {
            finalProductId = createdProductNames.get(lowerName)!;
          } else {
            const [existing] = await tx
              .select({ id: products.id })
              .from(products)
              .where(eq(products.canonicalName, newCanonicalName));

            if (existing) {
              finalProductId = existing.id;
              createdProductNames.set(lowerName, finalProductId);
            } else {
              let categoryId =
                typeof item.categoryId === "string" && knownCategoryIds.has(item.categoryId)
                  ? item.categoryId
                  : null;

              if (!categoryId || categoryId === FALLBACK_CATEGORY_ID) {
                const inferred =
                  inferProductCategory(newCanonicalName) || inferProductCategory(toTrimmedString(item.rawText));
                categoryId = inferred && knownCategoryIds.has(inferred) ? inferred : FALLBACK_CATEGORY_ID;
              }

              finalProductId = `prod_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;

              await tx.insert(products).values({
                id: finalProductId,
                canonicalName: newCanonicalName,
                categoryId,
                defaultUnit: toTrimmedString(item.unit) || "piece",
                createdAt: now,
              });
              knownProductIds.add(finalProductId);
              createdProductNames.set(lowerName, finalProductId);
            }
          }
        }

        // Learn or update the alias so corrections replace stale mappings.
        const rawText = toTrimmedString(item.rawText);
        if (finalProductId && rawText) {
          const normalizedAlias = normalizeAliasText(rawText);
          if (store) {
            await tx
              .insert(productAliases)
              .values({
                id: `alias_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
                productId: finalProductId,
                aliasText: normalizedAlias,
                store,
              })
              .onConflictDoUpdate({
                target: [productAliases.aliasText, productAliases.store],
                set: { productId: finalProductId },
              });
          } else {
            const [existingAlias] = await tx
              .select({ id: productAliases.id })
              .from(productAliases)
              .where(and(eq(productAliases.aliasText, normalizedAlias), isNull(productAliases.store)));

            if (existingAlias) {
              await tx
                .update(productAliases)
                .set({ productId: finalProductId })
                .where(eq(productAliases.id, existingAlias.id));
            } else {
              await tx.insert(productAliases).values({
                id: `alias_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
                productId: finalProductId,
                aliasText: normalizedAlias,
                store: null,
              });
            }
          }
        }

        const quantity = toPositiveNumber(item.quantity, 1);
        const lineTotalCents = toCents(item.lineTotalCents);
        const requestedUnitPrice = toCents(item.unitPriceCents);
        const unitPriceCents =
          requestedUnitPrice > 0 ? requestedUnitPrice : Math.round(lineTotalCents / quantity);
        const unit = toTrimmedString(item.unit) || "piece";
        const discountCents = Math.abs(toCents(item.discountCents));

        if (isExistingItem && itemId) {
          await tx
            .update(lineItems)
            .set({
              productId: finalProductId,
              rawText: rawText || "Item",
              quantity,
              unit,
              unitPriceCents,
              lineTotalCents,
              discountCents,
              position: idx + 1,
            })
            .where(eq(lineItems.id, itemId));
        } else {
          // Newly added line item by the user
          const newItemId = `item_${Date.now()}_${idx + 1}_${crypto.randomBytes(3).toString("hex")}`;
          await tx.insert(lineItems).values({
            id: newItemId,
            receiptId,
            productId: finalProductId,
            rawText: rawText || "Item",
            quantity,
            unit,
            unitPriceCents,
            lineTotalCents,
            discountCents,
            position: idx + 1,
          });
        }
      }

      await tx
        .update(receipts)
        .set({
          store,
          purchasedAt,
          currency,
          totalCents: toCents(body?.totalCents),
          status: RECEIPT_STATUS.confirmed,
          errorMessage: null,
        })
        .where(eq(receipts.id, receiptId));
    });

    return NextResponse.json({ success: true, receiptId });
  } catch (error) {
    console.error("Confirm API error:", error);
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Failed to confirm receipt", details }, { status: 500 });
  }
}
