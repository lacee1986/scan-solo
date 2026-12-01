import path from "path";
import crypto from "crypto";
import { eq } from "drizzle-orm";
import { db, RECEIPTS_DIR, FALLBACK_CATEGORY_ID, prepareDb } from "@/db";
import { categories, lineItems, productAliases, products, receipts } from "@/db/schema";
import { extractReceiptFromImages, matchUnmatchedItems, type MatchResult } from "./llm";
import { AliasIndex } from "./aliases";
import { toCurrencyCode, toCents, toPositiveNumber } from "./currency";
import { getBaseCurrency } from "./fx";
import { normalizeReceiptDate } from "./dates";
import { getReceiptImageFilenames } from "./receipt-images";
import { RECEIPT_STATUS } from "./receipt-status";
import { isStrictProductMatch } from "./product-matching";
import { formatStoreName } from "./store-names";
import { inferProductCategory, isDepositItem } from "./product-categories";
export { isDepositItem, normalizeReceiptDate };

/** A receipt stuck in `processing` for longer than this lost its worker (e.g. restart). */
export const STALE_PROCESSING_MS = 5 * 60 * 1000;

export interface StoredSuggestion {
  canonicalName?: string;
  categoryId?: string;
}

/**
 * AI naming/category suggestions are persisted with the raw extraction so
 * the review screen can offer them without paying for a second LLM call.
 */
export function parseStoredSuggestions(
  rawExtraction: string | null | undefined
): Record<string, StoredSuggestion> {
  if (!rawExtraction) return {};

  try {
    const parsed = JSON.parse(rawExtraction) as {
      aiMatches?: Record<string, MatchResult>;
      geminiMatches?: Record<string, MatchResult>;
    };
    const matches = parsed?.aiMatches ?? parsed?.geminiMatches;
    if (!matches || typeof matches !== "object") return {};

    const suggestions: Record<string, StoredSuggestion> = {};
    for (const [rawText, match] of Object.entries(matches)) {
      if (!match) continue;
      suggestions[rawText] = {
        canonicalName: match.canonicalName?.trim() || undefined,
        categoryId: match.categoryId || undefined,
      };
    }
    return suggestions;
  } catch {
    return {};
  }
}

/**
 * Performs resilient lookup for a line item's suggestion, handling casing,
 * whitespace, or minor character differences from Gemini's response.
 */
export function findStoredSuggestion<T extends StoredSuggestion>(
  suggestions: Record<string, T>,
  rawText: string
): T | undefined {
  if (suggestions[rawText]) return suggestions[rawText];

  const normTarget = rawText.trim().toLowerCase();
  for (const [key, val] of Object.entries(suggestions)) {
    if (key.trim().toLowerCase() === normTarget) {
      return val;
    }
  }

  // Also try collapsing whitespace and symbols
  const cleanTarget = normTarget.replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
  for (const [key, val] of Object.entries(suggestions)) {
    const cleanKey = key.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
    if (cleanKey === cleanTarget) {
      return val;
    }
  }

  return undefined;
}



async function markFailed(receiptId: string, message: string): Promise<void> {
  try {
    await prepareDb();
    await db
      .update(receipts)
      .set({ status: RECEIPT_STATUS.failed, errorMessage: message.slice(0, 500) })
      .where(eq(receipts.id, receiptId));
  } catch (err) {
    console.error(`Failed to mark receipt ${receiptId} as failed:`, err);
  }
}

/**
 * Runs extraction and product matching for an already-stored receipt image set,
 * then replaces the receipt's line items. Safe to run again on the same receipt:
 * it is used both for the initial scan and for the retry action.
 */
export async function processReceipt(receiptId: string): Promise<void> {
  await prepareDb();
  const [receipt] = await db.select().from(receipts).where(eq(receipts.id, receiptId));
  if (!receipt) return;

  try {
    const filenames = getReceiptImageFilenames(receipt);
    if (filenames.length === 0) {
      await markFailed(receiptId, "Receipt has no stored images.");
      return;
    }

    const absolutePaths = filenames.map((filename) => path.join(RECEIPTS_DIR, filename));
    const extraction = await extractReceiptFromImages(absolutePaths);

    if (!extraction.is_receipt) {
      await markFailed(receiptId, "Image does not appear to be a grocery receipt.");
      return;
    }

    const store = formatStoreName(extraction.store) || null;
    const rawItems = Array.isArray(extraction.items) ? extraction.items : [];
    const depositTotalCents = rawItems
      .filter((item) => isDepositItem(item.raw_text))
      .reduce((sum, item) => sum + toCents(item.line_total_cents), 0);
    const extractedItems = rawItems.filter((item) => !isDepositItem(item.raw_text));

    const aliasRows = await db
      .select({
        aliasText: productAliases.aliasText,
        store: productAliases.store,
        productId: productAliases.productId,
      })
      .from(productAliases);

    const aliasIndex = new AliasIndex(aliasRows);
    const matchedByAlias = extractedItems.map((item) => aliasIndex.resolve(item.raw_text, store));

    const unmatchedTexts = Array.from(
      new Set(extractedItems.filter((_, idx) => !matchedByAlias[idx]).map((item) => item.raw_text))
    );

    const aiMatches: Record<string, MatchResult> = {};
    if (unmatchedTexts.length > 0) {
      const [productList, categoryList] = await Promise.all([
        db
          .select({
            id: products.id,
            canonicalName: products.canonicalName,
            categoryId: products.categoryId,
          })
          .from(products),
        db.select({ id: categories.id, name: categories.name }).from(categories),
      ]);

      const rawMatches = await matchUnmatchedItems(unmatchedTexts, productList, categoryList);

      // The model can hallucinate or make vague matches; verify exact product identity.
      const productMap = new Map(productList.map((p) => [p.id, p]));
      const knownCategoryIds = new Set(categoryList.map((c) => c.id));

      for (const [rawText, match] of Object.entries(rawMatches)) {
        let productId = match.productId && productMap.has(match.productId) ? match.productId : null;

        // Reject non-strict matches (must be exact match or >= 90% similarity)
        if (productId) {
          const candidateProduct = productMap.get(productId)!;
          if (!isStrictProductMatch(candidateProduct.canonicalName, rawText, match.canonicalName)) {
            console.warn(
              `Rejecting non-strict match for raw item "${rawText}" (suggested "${match.canonicalName}") -> candidate "${candidateProduct.canonicalName}"`
            );
            productId = null;
          }
        }

        let categoryId =
          match.categoryId && knownCategoryIds.has(match.categoryId) ? match.categoryId : null;

        if (!categoryId || categoryId === FALLBACK_CATEGORY_ID) {
          const inferred = inferProductCategory(match.canonicalName) || inferProductCategory(rawText);
          if (inferred && knownCategoryIds.has(inferred)) {
            categoryId = inferred;
          } else {
            categoryId = FALLBACK_CATEGORY_ID;
          }
        }

        aiMatches[rawText] = {
          productId,
          canonicalName: match.canonicalName?.trim() || undefined,
          categoryId,
          isNew: !productId,
        };
      }
    }

    const rows = extractedItems.map((item, idx) => {
      const quantity = toPositiveNumber(item.quantity, 1);
      const lineTotalCents = toCents(item.line_total_cents);
      const extractedUnitPrice = toCents(item.unit_price_cents);
      const unitPriceCents =
        extractedUnitPrice > 0 ? extractedUnitPrice : Math.round(lineTotalCents / quantity);

      const resolvedProductId =
        matchedByAlias[idx] ??
        findStoredSuggestion(aiMatches, item.raw_text)?.productId ??
        null;

      return {
        id: `item_${Date.now()}_${idx + 1}_${crypto.randomBytes(3).toString("hex")}`,
        receiptId,
        productId: resolvedProductId,
        rawText: item.raw_text,
        quantity,
        unit: item.unit?.trim() || "piece",
        unitPriceCents,
        lineTotalCents,
        discountCents: Math.abs(toCents(item.discount_cents)),
        position: idx + 1,
      };
    });

    const itemsSum = rows.reduce((sum, row) => sum + row.lineTotalCents, 0);
    const extractedTotal = toCents(extraction.total_cents);
    const adjustedExtractedTotal =
      extractedTotal > 0 && depositTotalCents > 0 && extractedTotal > depositTotalCents
        ? extractedTotal - depositTotalCents
        : extractedTotal;

    // Replace items and update receipt atomically so a failure or concurrent delete cannot leave partial/orphan rows.
    await db.transaction(async (tx) => {
      const [stillExists] = await tx
        .select({ id: receipts.id })
        .from(receipts)
        .where(eq(receipts.id, receiptId));
      if (!stillExists) return;

      await tx.delete(lineItems).where(eq(lineItems.receiptId, receiptId));
      if (rows.length > 0) {
        await tx.insert(lineItems).values(rows);
      }

      await tx
        .update(receipts)
        .set({
          status: RECEIPT_STATUS.needsReview,
          store: store || "Supermarket",
          purchasedAt: normalizeReceiptDate(extraction.purchased_at, { maxAgeDays: 180 }),
          currency: toCurrencyCode(extraction.currency, getBaseCurrency()),
          totalCents: adjustedExtractedTotal > 0 ? adjustedExtractedTotal : itemsSum,
          rawExtraction: JSON.stringify({ extraction, aiMatches }),
          errorMessage: null,
        })
        .where(eq(receipts.id, receiptId));
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to process receipt image";
    console.error(`Receipt processing failed for ${receiptId}:`, err);
    await markFailed(receiptId, message);
  }
}
