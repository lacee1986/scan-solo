import { NextResponse } from "next/server";
import { db, RECEIPTS_DIR, prepareDb } from "@/db";
import { receipts, lineItems, products, categories } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import { parseStoredSuggestions, findStoredSuggestion, STALE_PROCESSING_MS } from "@/lib/receipt-processing";
import { getReceiptImageFilenames } from "@/lib/receipt-images";
import { RECEIPT_STATUS } from "@/lib/receipt-status";
import { inferProductCategory } from "@/lib/product-categories";
import path from "path";
import fs from "fs/promises";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await prepareDb();
    const { id } = await params;

    const [row] = await db.select().from(receipts).where(eq(receipts.id, id));
    if (!row) {
      return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    }

    let receipt = row;

    // A receipt still "processing" long after upload lost its worker (typically a
    // container restart); surface it as failed so the retry action is offered.
    const startedAt = Date.parse(receipt.createdAt);
    if (
      receipt.status === RECEIPT_STATUS.processing &&
      Number.isFinite(startedAt) &&
      Date.now() - startedAt > STALE_PROCESSING_MS
    ) {
      const errorMessage = "Extraction did not finish. Retry the scan.";
      await db
        .update(receipts)
        .set({ status: RECEIPT_STATUS.failed, errorMessage })
        .where(eq(receipts.id, id));
      receipt = { ...receipt, status: RECEIPT_STATUS.failed, errorMessage };
    }

    const [items, allProducts, allCategories] = await Promise.all([
      db.select().from(lineItems).where(eq(lineItems.receiptId, id)).orderBy(asc(lineItems.position)),
      db.select().from(products).orderBy(asc(products.canonicalName)),
      db.select().from(categories),
    ]);

    const productMap = new Map(allProducts.map((p) => [p.id, p]));
    const categoryMap = new Map(allCategories.map((c) => [c.id, c]));
    const suggestions = parseStoredSuggestions(receipt.rawExtraction);
    const imagePaths = getReceiptImageFilenames(receipt);

    const enrichedItems = items.map((item) => {
      const product = item.productId ? productMap.get(item.productId) : null;
      const category = product?.categoryId ? categoryMap.get(product.categoryId) : null;
      const suggestion = findStoredSuggestion(suggestions, item.rawText);

      let suggestedCategoryId: string | null = null;
      if (suggestion?.categoryId && categoryMap.has(suggestion.categoryId) && suggestion.categoryId !== "cat-other") {
        suggestedCategoryId = suggestion.categoryId;
      } else {
        const inferred = inferProductCategory(suggestion?.canonicalName) || inferProductCategory(item.rawText);
        if (inferred && categoryMap.has(inferred)) {
          suggestedCategoryId = inferred;
        } else if (suggestion?.categoryId && categoryMap.has(suggestion.categoryId)) {
          suggestedCategoryId = suggestion.categoryId;
        }
      }

      return {
        ...item,
        productCanonicalName: product?.canonicalName || null,
        categoryId: product?.categoryId || null,
        categoryName: category?.name || null,
        suggestedCanonicalName: suggestion?.canonicalName || null,
        suggestedCategoryId,
      };
    });


    return NextResponse.json({
      // rawExtraction is a large debug blob and is deliberately not returned.
      receipt: {
        id: receipt.id,
        store: receipt.store,
        purchasedAt: receipt.purchasedAt,
        currency: receipt.currency,
        totalCents: receipt.totalCents,
        imagePath: imagePaths[0] || receipt.imagePath,
        imagePaths,
        status: receipt.status,
        errorMessage: receipt.errorMessage,
        createdAt: receipt.createdAt,
      },
      items: enrichedItems,
      products: allProducts,
      categories: allCategories,
    });
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Failed to load receipt", details }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await prepareDb();
    const { id } = await params;

    const [receipt] = await db.select().from(receipts).where(eq(receipts.id, id));
    if (!receipt) {
      return NextResponse.json({ success: true });
    }

    const filenames = getReceiptImageFilenames(receipt);
    await db.delete(receipts).where(eq(receipts.id, id));
    await Promise.all(
      filenames.map((filename) => fs.rm(path.join(RECEIPTS_DIR, path.basename(filename)), { force: true }))
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Failed to delete receipt", details }, { status: 500 });
  }
}
