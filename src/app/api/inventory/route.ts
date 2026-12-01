import { NextRequest, NextResponse } from "next/server";
import { db, prepareDb, FALLBACK_CATEGORY_ID } from "@/db";
import { constantTimeEquals, isAuthEnabled, isRequestAuthenticated } from "@/lib/auth";
import { receipts, lineItems, products } from "@/db/schema";
import { and, desc, eq, gte } from "drizzle-orm";
import { formatLocalDate } from "@/lib/dates";
import { RECEIPT_STATUS } from "@/lib/receipt-status";
import { formatStoreName } from "@/lib/store-names";
import { isDepositItem } from "@/lib/product-categories";

export const dynamic = "force-dynamic";

const NON_FOOD_CATEGORIES = new Set([
  "cat-household",
  "cat-personal",
]);

type FoodCategory = "protein" | "produce" | "dairy" | "carb" | "pantry" | "frozen" | "snack" | "drink" | "other";
type FreshnessStatus = "urgent_cook" | "fresh" | "shelf_stable";

interface InventoryItem {
  name: string;
  category: FoodCategory;
  quantity: number;
  unit: string;
  store: string;
  date: string;
  days_ago: number;
  shelf_life_days: number;
  freshness_status: FreshnessStatus;
  is_high_protein: boolean;
}

interface UrgentPerishable {
  name: string;
  category: FoodCategory;
  store: string;
  date: string;
  days_ago: number;
  days_remaining: number;
}

interface StapleEntry {
  name: string;
  category: FoodCategory;
  store: string;
  date: string;
  quantity: string;
  days_ago: number;
  freshness_status: FreshnessStatus;
}

function isAuthorized(req: NextRequest): boolean {
  const secretKey = process.env.GROCERY_API_KEY?.trim();
  if (secretKey) {
    const authHeader = req.headers.get("x-api-key") || req.headers.get("authorization");
    if (authHeader) {
      const token = authHeader.replace(/^Bearer\s+/i, "").trim();
      if (token.length > 0 && constantTimeEquals(token, secretKey)) {
        return true;
      }
    }
  }

  if (isAuthEnabled()) {
    return isRequestAuthenticated(req);
  }

  // Open on internal homelab network when neither GROCERY_API_KEY nor APP_PASSWORD is set.
  return !secretKey;
}

function estimateShelfLifeDays(name: string, categoryId: string | null): number {
  const lower = name.toLowerCase();

  // Very short shelf life (1-2 days)
  if (/salmon|fish|darnes|seafood|prawn|mince|ground beef/i.test(lower)) {
    return 2;
  }

  // Short shelf life (3-4 days)
  if (/chicken|turkey|pork|steak|beef|berries|strawberry|raspberry|blueberry|spinach|salad|lettuce|mushroom/i.test(lower)) {
    return 4;
  }

  // Chilled produce / dairy / bakery (5-7 days)
  if (/bread|loaf|bagel|croissant|yogurt|fromage frais|milk|cream|cheese|asparagus|tomato|cucumber|pepper|avocado/i.test(lower)) {
    return 7;
  }

  // Longer lasting produce / dairy (14-21 days)
  if (/egg|butter|apple|orange|onion|carrot|potato|garlic|lemon|lime/i.test(lower)) {
    return 14;
  }

  // Frozen (90 days)
  if (categoryId === "cat-frozen" || /frozen/i.test(lower)) {
    return 90;
  }

  // Pantry & shelf-stable staples (180 days)
  return 180;
}

function isHighProteinItem(name: string, categoryId: string | null): boolean {
  if (categoryId === "cat-meat") return true;
  const lower = name.toLowerCase();
  return /chicken|turkey|beef|mince|salmon|tuna|steak|fillet|pork|meat|egg|quark|turo|skyr|protein|cottage cheese|fromage frais|yogurt 0%/i.test(lower);
}

function mapFoodCategory(categoryId: string | null): "protein" | "produce" | "dairy" | "carb" | "pantry" | "frozen" | "snack" | "drink" | "other" {
  switch (categoryId) {
    case "cat-meat":
      return "protein";
    case "cat-produce":
      return "produce";
    case "cat-dairy":
      return "dairy";
    case "cat-bakery":
      return "carb";
    case "cat-pantry":
      return "pantry";
    case "cat-frozen":
      return "frozen";
    case "cat-snacks":
      return "snack";
    case "cat-drinks":
      return "drink";
    default:
      return "other";
  }
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await prepareDb();

    const { searchParams } = new URL(req.url);
    const parsedDays = parseInt(searchParams.get("days") || "14", 10);
    const days = Number.isFinite(parsedDays) && parsedDays > 0 ? Math.min(parsedDays, 60) : 14;

    const now = new Date();
    const cutoffDateObj = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    const cutoffDateStr = formatLocalDate(cutoffDateObj);

    // Fetch confirmed receipts in the window
    const recentReceipts = await db
      .select({
        id: receipts.id,
        store: receipts.store,
        purchasedAt: receipts.purchasedAt,
        createdAt: receipts.createdAt,
      })
      .from(receipts)
      .where(
        and(
          eq(receipts.status, RECEIPT_STATUS.confirmed),
          gte(receipts.purchasedAt, cutoffDateStr)
        )
      )
      .orderBy(desc(receipts.purchasedAt), desc(receipts.createdAt));

    if (recentReceipts.length === 0) {
      return NextResponse.json(
        {
          days,
          receipts_count: 0,
          latest_receipt_date: null,
          high_protein_staples: [],
          produce_and_carbs: [],
          urgent_perishables: [],
          all_recent_items: [],
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    const [allProducts, items] = await Promise.all([
      db.select().from(products),
      db
        .select({
          id: lineItems.id,
          receiptId: lineItems.receiptId,
          productId: lineItems.productId,
          rawText: lineItems.rawText,
          quantity: lineItems.quantity,
          unit: lineItems.unit,
          store: receipts.store,
          purchasedAt: receipts.purchasedAt,
          createdAt: receipts.createdAt,
        })
        .from(lineItems)
        .innerJoin(receipts, eq(lineItems.receiptId, receipts.id))
        .where(
          and(
            eq(receipts.status, RECEIPT_STATUS.confirmed),
            gte(receipts.purchasedAt, cutoffDateStr)
          )
        )
        .orderBy(desc(receipts.purchasedAt), desc(receipts.createdAt)),
    ]);

    const productMap = new Map(allProducts.map((p) => [p.id, p]));

    const highProteinMap = new Map<string, StapleEntry>();
    const produceCarbsMap = new Map<string, StapleEntry>();
    const urgentPerishables: UrgentPerishable[] = [];
    const allRecentItems: InventoryItem[] = [];

    const todayMs = now.getTime();

    for (const item of items) {
      if (isDepositItem(item.rawText)) continue;

      const product = item.productId ? productMap.get(item.productId) : null;
      const categoryId = product?.categoryId || FALLBACK_CATEGORY_ID;

      // Skip non-food items
      if (NON_FOOD_CATEGORIES.has(categoryId)) continue;

      const name = product?.canonicalName || item.rawText.trim();
      const store = formatStoreName(item.store) || "Supermarket";
      const date = item.purchasedAt || item.createdAt.split("T")[0];

      const purchaseMs = new Date(date).getTime();
      const daysAgo = Math.max(0, Math.floor((todayMs - purchaseMs) / (1000 * 60 * 60 * 24)));
      const shelfLifeDays = estimateShelfLifeDays(name, categoryId);
      const remainingDays = shelfLifeDays - daysAgo;

      let freshnessStatus: FreshnessStatus = "fresh";
      if (shelfLifeDays >= 60) {
        freshnessStatus = "shelf_stable";
      } else if (remainingDays <= 2) {
        freshnessStatus = "urgent_cook";
      }

      const foodCategory = mapFoodCategory(categoryId);
      const isHighProtein = isHighProteinItem(name, categoryId);

      const formattedItem = {
        name,
        category: foodCategory,
        quantity: item.quantity,
        unit: item.unit || "piece",
        store,
        date,
        days_ago: daysAgo,
        shelf_life_days: shelfLifeDays,
        freshness_status: freshnessStatus,
        is_high_protein: isHighProtein,
      };

      allRecentItems.push(formattedItem);

      if (freshnessStatus === "urgent_cook" && daysAgo <= shelfLifeDays + 1) {
        urgentPerishables.push({
          name,
          category: foodCategory,
          store,
          date,
          days_ago: daysAgo,
          days_remaining: Math.max(0, remainingDays),
        });
      }

      const key = name.toLowerCase();
      if (isHighProtein && !highProteinMap.has(key)) {
        highProteinMap.set(key, {
          name,
          category: foodCategory,
          store,
          date,
          quantity: `${item.quantity} ${item.unit || "piece"}`.trim(),
          days_ago: daysAgo,
          freshness_status: freshnessStatus,
        });
      } else if ((foodCategory === "produce" || foodCategory === "carb") && !produceCarbsMap.has(key)) {
        produceCarbsMap.set(key, {
          name,
          category: foodCategory,
          store,
          date,
          quantity: `${item.quantity} ${item.unit || "piece"}`.trim(),
          days_ago: daysAgo,
          freshness_status: freshnessStatus,
        });
      }
    }

    return NextResponse.json(
      {
        days,
        receipts_count: recentReceipts.length,
        latest_receipt_date: recentReceipts[0]?.purchasedAt || null,
        urgent_perishables: urgentPerishables.sort((a, b) => a.days_remaining - b.days_remaining),
        high_protein_staples: Array.from(highProteinMap.values()),
        produce_and_carbs: Array.from(produceCarbsMap.values()),
        all_recent_items: allRecentItems,
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    console.error("GET /api/inventory failed:", error);
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Failed to fetch inventory", details }, { status: 500 });
  }
}
