"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { formatCurrency, CurrencyCode } from "@/lib/currency";
import { describeReceiptStatus } from "@/lib/receipt-status";
import { ShoppingBag, ChevronRight, AlertTriangle } from "lucide-react";

/** Errors from the Android share target, which cannot show an alert() dialog. */
const UPLOAD_ERRORS: Record<string, string> = {
  no_file: "No image was received. Try sharing the photo again.",
  unsupported_type: "That file is not a supported image (JPEG, PNG, WebP or HEIC).",
  too_large: "That image is too large to upload.",
  too_many_images: "Too many photos — a receipt can have at most 5 overlapping shots.",
  server_error: "The server could not accept the upload. Check the app logs.",
};

function UploadErrorBanner() {
  const code = useSearchParams().get("uploadError");
  if (!code) return null;

  return (
    <div className="flex items-start space-x-2.5 p-4 rounded-card bg-alert-red/10 text-caption text-alert-red">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
      <span className="font-medium">{UPLOAD_ERRORS[code] || "The receipt upload failed."}</span>
    </div>
  );
}

interface ReceiptItem {
  id: string;
  store: string;
  purchasedAt: string;
  currency: CurrencyCode;
  totalCents: number;
  status: string;
  createdAt: string;
}

export default function ReceiptsHistoryPage() {
  const [receipts, setReceipts] = useState<ReceiptItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/receipts/list", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        setReceipts(data.receipts || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-5 fam-fade-in">
      <div className="pt-2 lg:pt-0">
        <h2 className="font-display text-heading-lg text-ink-black">Receipts</h2>
        <p className="text-caption text-body-brown mt-1">Every scan and its extracted prices</p>
      </div>

      <Suspense fallback={null}>
        <UploadErrorBanner />
      </Suspense>

      {loading ? (
        <div className="space-y-2 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="fam-card p-4 h-[68px] animate-pulse" />
          ))}
        </div>
      ) : receipts.length === 0 ? (
        <div className="fam-card p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-sand-surface border border-stone-border/50 flex items-center justify-center text-ink-black mx-auto">
            <ShoppingBag className="w-6 h-6" />
          </div>
          <h4 className="font-display text-heading text-ink-black">Nothing scanned yet</h4>
          <p className="text-caption text-body-brown max-w-xs mx-auto">
            Use Scan to upload your first receipt.
          </p>
        </div>
      ) : (
        <div className="space-y-2 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
          {receipts.map((r) => {
            const status = describeReceiptStatus(r.status);

            return (
              <Link
                key={r.id}
                href={`/receipts/${r.id}`}
                className="fam-card fam-card-interactive flex items-center justify-between p-4 active-scale"
              >
                <div className="flex items-center space-x-3.5 min-w-0 pr-3">
                  <div className="w-11 h-11 rounded-full bg-stone-surface flex items-center justify-center text-heading-charcoal font-display text-caption shrink-0">
                    {r.store ? r.store.charAt(0).toUpperCase() : "S"}
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-caption font-semibold text-heading-charcoal truncate">
                      {r.store || "Supermarket"}
                    </h4>
                    <div className="flex items-center space-x-2 text-micro text-muted-gray mt-0.5 tabular-nums">
                      <span>{r.purchasedAt || "Today"}</span>
                      <span>•</span>
                      <span className={status.className}>{status.label}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center space-x-1.5 shrink-0">
                  <span className="font-display text-subheading text-ink-black tabular-nums">
                    {formatCurrency(r.totalCents || 0, r.currency)}
                  </span>
                  <ChevronRight className="w-4 h-4 text-muted-gray" />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
