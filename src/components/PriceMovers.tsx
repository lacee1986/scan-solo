"use client";

import React, { useEffect, useState } from "react";
import { formatCurrency, toCurrencyCode, type CurrencyCode } from "@/lib/currency";
import { DEFAULT_FX_RATES, type FxRates } from "@/lib/fx";
import { TrendingUp, TrendingDown, ChevronRight } from "lucide-react";
import Link from "next/link";
import { ProductHistoryModal, type ProductItem } from "./ProductHistoryModal";

export function PriceMovers() {
  const [movers, setMovers] = useState<ProductItem[]>([]);
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>("EUR");
  const [fx, setFx] = useState<FxRates>(DEFAULT_FX_RATES);
  const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/products")
      .then((res) => res.json())
      .then((data) => {
        const list: ProductItem[] = (data.products || []).filter(
          (p: ProductItem) => p.priceChangePercent !== null && p.priceChangePercent !== 0
        );
        setMovers(list);
        if (data.baseCurrency) setBaseCurrency(toCurrencyCode(data.baseCurrency));
        if (data.fx) setFx(data.fx);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  if (loading || movers.length === 0) {
    return null;
  }

  return (
    <>
      <div className="fam-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="fam-eyebrow">Price moves</h3>
          <Link
            href="/products"
            className="text-micro font-semibold text-link-blue flex items-center space-x-0.5"
          >
            <span>View all</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="space-y-2">
          {movers.slice(0, 3).map((item) => {
            const isUp = (item.priceChangePercent || 0) > 0;
            const prevItem = item.history && item.history.length > 1 ? item.history[1] : null;

            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedProduct(item)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedProduct(item);
                  }
                }}
                className="fam-panel fam-card-interactive flex items-center justify-between p-3.5 cursor-pointer active-scale"
              >
                <div className="flex items-center space-x-3">
                  <span className="text-2xl" aria-hidden="true">
                    {item.categoryIcon || "🛒"}
                  </span>
                  <div>
                    <h4 className="text-caption font-semibold text-heading-charcoal">
                      {item.canonicalName}
                    </h4>
                    <span className="text-micro text-muted-gray tabular-nums">
                      Latest {formatCurrency(item.lastUnitPriceCents || 0, item.currency)}
                      {prevItem && (
                        <> • Prev {formatCurrency(prevItem.unitPriceCents, prevItem.currency)}</>
                      )}
                    </span>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <div
                    className={`fam-badge tabular-nums flex items-center space-x-1 ${
                      isUp ? "bg-alert-red/10 text-alert-red" : "bg-grass-green/10 text-grass-green"
                    }`}
                  >
                    {isUp ? (
                      <TrendingUp className="w-3.5 h-3.5" />
                    ) : (
                      <TrendingDown className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {isUp ? "+" : ""}
                      {item.priceChangePercent}%
                    </span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted-gray/60" />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <ProductHistoryModal
        product={selectedProduct}
        baseCurrency={baseCurrency}
        fx={fx}
        onClose={() => setSelectedProduct(null)}
      />
    </>
  );
}
