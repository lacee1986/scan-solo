"use client";

import React from "react";
import { formatCurrency, type CurrencyCode } from "@/lib/currency";
import type { StoreSplitItem } from "@/lib/insights";

interface StoreSplitCardProps {
  stores: StoreSplitItem[];
  currency: CurrencyCode;
}

export function StoreSplitCard({ stores, currency }: StoreSplitCardProps) {
  if (stores.length === 0) {
    return (
      <section className="fam-card p-6 flex flex-col justify-between">
        <div>
          <h3 className="font-display text-subheading text-ink-black">Stores &amp; basket size</h3>
          <p className="text-micro text-muted-gray mt-0.5">Where you shop</p>
        </div>
        <div className="py-12 text-center text-caption text-muted-gray">
          No confirmed store receipts in this window yet.
        </div>
      </section>
    );
  }

  const topStores = stores.slice(0, 6);
  const maxSpent = Math.max(1, ...topStores.map((s) => s.spentCents));

  return (
    <section className="fam-card p-6 space-y-5">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h3 className="font-display text-subheading text-ink-black">Stores &amp; basket size</h3>
          <p className="text-micro text-muted-gray mt-0.5">
            Spend, trip frequency, and average checkout
          </p>
        </div>
        <span className="text-micro text-muted-gray tabular-nums">
          {stores.length} {stores.length === 1 ? "store" : "stores"}
        </span>
      </div>

      <div className="space-y-4">
        {topStores.map((store, idx) => {
          const widthPct = Math.max(4, Math.round((store.spentCents / maxSpent) * 100));

          return (
            <div key={store.store} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-caption font-semibold text-ink-black truncate">
                  {store.store}
                </span>
                <span className="font-display text-caption font-semibold text-ink-black tabular-nums shrink-0">
                  {formatCurrency(store.spentCents, currency)}
                </span>
              </div>

              <div className="fam-track h-2 w-full rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${widthPct}%`,
                    backgroundColor: idx === 0 ? "#0f172a" : "#475569",
                  }}
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-muted-gray tabular-nums">
                <span>
                  {store.tripCount} {store.tripCount === 1 ? "trip" : "trips"} • avg{" "}
                  {formatCurrency(store.avgBasketCents, currency)}
                </span>
                {store.discountCents > 0 ? (
                  <span className="text-grass-green font-semibold">
                    −{formatCurrency(store.discountCents, currency)} saved
                  </span>
                ) : (
                  <span>{store.sharePercent.toFixed(0)}% of spend</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
