import { NextResponse } from "next/server";
import { db, prepareDb } from "@/db";
import { receipts } from "@/db/schema";
import { desc } from "drizzle-orm";
import { formatStoreName } from "@/lib/store-names";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await prepareDb();

    // Order receipts by scan/creation timestamp descending so newly scanned receipts
    // (including those in 'processing' or 'needs_review') always appear at the top.
    const rawReceipts = await db
      .select({
        id: receipts.id,
        store: receipts.store,
        purchasedAt: receipts.purchasedAt,
        currency: receipts.currency,
        totalCents: receipts.totalCents,
        status: receipts.status,
        errorMessage: receipts.errorMessage,
        createdAt: receipts.createdAt,
      })
      .from(receipts)
      .orderBy(desc(receipts.createdAt));

    const formattedReceipts = rawReceipts.map((r) => ({
      ...r,
      store: formatStoreName(r.store),
    }));

    return NextResponse.json(
      { receipts: formattedReceipts },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Failed to fetch receipts list", details }, { status: 500 });
  }
}
