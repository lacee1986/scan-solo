"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { formatCurrency, CurrencyCode } from "@/lib/currency";
import { describeReceiptStatus, RECEIPT_STATUS } from "@/lib/receipt-status";
import { ShoppingBag, ChevronRight } from "lucide-react";

interface ReceiptItem {
  id: string;
  store: string;
  purchasedAt: string;
  currency: CurrencyCode;
  totalCents: number;
  status: string;
}

export function RecentReceipts() {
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

  if (loading) {
    return (
      <div className="space-y-2">
        {[1, 2, 3].map((i) => (
          <div key={i} className="fam-card p-4 h-[68px] animate-pulse" />
        ))}
      </div>
    );
  }

  if (receipts.length === 0) {
    return (
      <div className="fam-card p-8 text-center space-y-3">
        <div className="w-12 h-12 rounded-full bg-sand-surface border border-stone-border/50 flex items-center justify-center text-ink-black mx-auto">
          <ShoppingBag className="w-6 h-6" />
        </div>
        <h4 className="font-display text-heading text-ink-black">No receipts yet</h4>
        <p className="text-caption text-body-brown max-w-xs mx-auto">
          Use Scan to photograph or upload a receipt — items and prices are extracted for you.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {receipts.slice(0, 5).map((r) => {
        const status = describeReceiptStatus(r.status);

        return (
          <Link
            key={r.id}
            href={`/receipts/${r.id}`}
            className="fam-card fam-card-interactive flex items-center justify-between p-4 active-scale group"
          >
            <div className="flex items-center space-x-3.5">
              <div className="w-11 h-11 rounded-full bg-stone-surface flex items-center justify-center text-heading-charcoal font-display text-caption">
                {r.store ? r.store.charAt(0).toUpperCase() : "S"}
              </div>
              <div>
                <h4 className="text-caption font-semibold text-heading-charcoal">
                  {r.store || "Supermarket"}
                </h4>
                <div className="flex items-center space-x-2 text-micro text-muted-gray mt-0.5">
                  <span>{r.purchasedAt || "Today"}</span>
                  <span>•</span>
                  <span
                    className={`${status.className} ${
                      r.status === RECEIPT_STATUS.processing ? "animate-pulse" : ""
                    }`}
                  >
                    {status.label}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center space-x-1.5">
              <span className="font-display text-subheading text-ink-black tabular-nums">
                {formatCurrency(r.totalCents || 0, r.currency)}
              </span>
              <ChevronRight className="w-4 h-4 text-muted-gray" />
            </div>
          </Link>
        );
      })}
    </div>
  );
}
