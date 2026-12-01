import { NextResponse, after } from "next/server";
import { db, prepareDb } from "@/db";
import { receipts } from "@/db/schema";
import { eq } from "drizzle-orm";
import { processReceipt, STALE_PROCESSING_MS } from "@/lib/receipt-processing";
import { RECEIPT_STATUS } from "@/lib/receipt-status";

/** Re-runs extraction for a receipt whose scan failed or was interrupted. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await prepareDb();
    const { id } = await params;

    const [receipt] = await db.select().from(receipts).where(eq(receipts.id, id));
    if (!receipt) {
      return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    }

    const startedAt = Date.parse(receipt.createdAt);
    const isActive =
      receipt.status === RECEIPT_STATUS.processing &&
      Number.isFinite(startedAt) &&
      Date.now() - startedAt <= STALE_PROCESSING_MS;

    if (isActive) {
      return NextResponse.json(
        { error: "This receipt is already being processed", status: receipt.status },
        { status: 409 }
      );
    }

    const now = new Date().toISOString();
    await db
      .update(receipts)
      .set({ status: RECEIPT_STATUS.processing, createdAt: now, errorMessage: null })
      .where(eq(receipts.id, id));

    after(() => processReceipt(id));

    return NextResponse.json({ receiptId: id, status: RECEIPT_STATUS.processing }, { status: 202 });
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Failed to restart extraction", details }, { status: 500 });
  }
}
