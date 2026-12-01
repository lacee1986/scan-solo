"use client";

import React, { useEffect, useState } from "react";
import { formatCurrency, toCurrencyCode, type CurrencyCode } from "@/lib/currency";
import { convertCents, DEFAULT_FX_RATES, type FxRates } from "@/lib/fx";
import { Store, Calendar, TrendingUp, TrendingDown, Minus, X, Check, ShoppingCart } from "lucide-react";
import { ProductPriceChart } from "./ProductPriceChart";
import { formatStoreName } from "@/lib/store-names";
import { useToast } from "@/components/ToastProvider";

export interface HistoryLog {
  lineItemId: string;
  productId: string;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  purchasedAt: string;
  store: string;
  currency: CurrencyCode;
}

export interface ProductItem {
  id: string;
  canonicalName: string;
  categoryId?: string | null;
  categoryName?: string;
  categoryIcon?: string;
  lastUnitPriceCents: number | null;
  lastPurchasedAt?: string | null;
  lastStore?: string | null;
  currency: CurrencyCode;
  priceChangePercent: number | null;
  historyCount?: number;
  history?: HistoryLog[];
}

interface ProductHistoryModalProps {
  product: ProductItem | null;
  baseCurrency?: CurrencyCode;
  fx?: FxRates;
  onClose: () => void;
}

export function ProductHistoryModal({
  product,
  baseCurrency = "EUR",
  fx = DEFAULT_FX_RATES,
  onClose,
}: ProductHistoryModalProps) {
  const { showToast } = useToast();
  const [isAdding, setIsAdding] = useState(false);
  const [addedProductId, setAddedProductId] = useState<string | null>(null);
  const addedToList = Boolean(product && addedProductId === product.id);

  useEffect(() => {
    if (!product) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  const history = product.history || [];
  const latestPurchase = history[0];
  const previousPurchase = history[1];

  let diffPercent: number | null = null;
  if (latestPurchase && previousPurchase) {
    const latestBase = convertCents(
      latestPurchase.unitPriceCents,
      toCurrencyCode(latestPurchase.currency),
      baseCurrency,
      fx
    );
    const prevBase = convertCents(
      previousPurchase.unitPriceCents,
      toCurrencyCode(previousPurchase.currency),
      baseCurrency,
      fx
    );
    if (prevBase > 0) {
      diffPercent = Math.round(((latestBase - prevBase) / prevBase) * 100);
    }
  }

  const handleAddToList = async () => {
    if (isAdding || addedToList) return;
    setIsAdding(true);
    try {
      const res = await fetch("/api/shopping-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: product.canonicalName,
          productId: product.id,
          categoryId: product.categoryId,
          estimatedPriceCents: product.lastUnitPriceCents,
          estimatedPriceCurrency: product.currency,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to add to shopping list");
      }
      setAddedProductId(product.id);
      showToast(`Added ${product.canonicalName} to shopping list`);
    } catch (e) {
      console.error("Failed to add to shopping list", e);
      showToast(e instanceof Error ? e.message : "Failed to add to shopping list", "error");
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-ink-black/40 backdrop-blur-xs p-4 flex flex-col justify-end sm:justify-center sm:items-center fam-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-history-title"
        className="fam-card p-6 space-y-5 max-h-[85vh] w-full sm:max-w-lg lg:max-w-2xl overflow-y-auto fam-sheet-in shadow-xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between">
          <div className="flex items-center space-x-3">
            <span className="text-3xl" aria-hidden="true">
              {product.categoryIcon || "🛒"}
            </span>
            <div>
              <h3 id="product-history-title" className="font-display text-heading text-ink-black">
                {product.canonicalName}
              </h3>
              <span className="text-micro text-muted-gray tabular-nums">
                {product.categoryName || "Grocery"} • {history.length} recorded purchase
                {history.length !== 1 ? "s" : ""}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="fam-pill-sand p-2 text-muted-gray hover:text-ink-black active-scale"
            title="Close"
            aria-label="Close product history"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Add to Shopping List Banner */}
        <button
          type="button"
          onClick={handleAddToList}
          disabled={isAdding || addedToList}
          className={`w-full py-2.5 px-4 rounded-full flex items-center justify-center space-x-2 text-caption font-semibold transition-all active-scale ${
            addedToList
              ? "bg-grass-green/15 text-grass-green border border-grass-green/30"
              : "fam-pill-sand text-ink-black hover:bg-stone-surface"
          }`}
        >
          {addedToList ? (
            <>
              <Check className="w-4 h-4 text-grass-green stroke-[2.5px]" />
              <span>Added to Shopping List</span>
            </>
          ) : (
            <>
              <ShoppingCart className="w-4 h-4 text-ink-black" />
              <span>+ Add to Shopping List</span>
            </>
          )}
        </button>

        {/* Latest vs Previous Price Comparison Card */}
        {latestPurchase && previousPurchase ? (
          <div className="fam-panel p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="fam-eyebrow">Price comparison</span>
              {diffPercent !== null && (
                <div
                  className={`fam-badge tabular-nums inline-flex items-center space-x-1 ${
                    diffPercent > 0
                      ? "bg-alert-red/10 text-alert-red"
                      : diffPercent < 0
                        ? "bg-grass-green/10 text-grass-green"
                        : "bg-muted-gray/10 text-muted-gray"
                  }`}
                >
                  {diffPercent > 0 ? (
                    <TrendingUp className="w-3.5 h-3.5" />
                  ) : diffPercent < 0 ? (
                    <TrendingDown className="w-3.5 h-3.5" />
                  ) : (
                    <Minus className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {diffPercent > 0 ? "+" : ""}
                    {diffPercent}%
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              {/* Previous Price on Left */}
              <div className="bg-pure-white p-3 rounded-card border border-stone-border/30">
                <span className="text-micro text-muted-gray block mb-1">Previous Price</span>
                <div className="font-display text-subheading text-heading-charcoal tabular-nums">
                  {formatCurrency(previousPurchase.unitPriceCents, previousPurchase.currency)}
                </div>
                <div className="text-micro text-muted-gray truncate mt-1">
                  {formatStoreName(previousPurchase.store) || "Store"} • {previousPurchase.purchasedAt || "Prior"}
                </div>
              </div>

              {/* Latest Price on Right */}
              <div className="bg-pure-white p-3 rounded-card border border-stone-border/30">
                <span className="text-micro text-muted-gray block mb-1">Latest Price</span>
                <div className="font-display text-subheading text-ink-black tabular-nums">
                  {formatCurrency(latestPurchase.unitPriceCents, latestPurchase.currency)}
                </div>
                <div className="text-micro text-muted-gray truncate mt-1">
                  {formatStoreName(latestPurchase.store) || "Store"} • {latestPurchase.purchasedAt || "Recent"}
                </div>
              </div>
            </div>
          </div>
        ) : latestPurchase ? (
          <div className="fam-panel p-3.5 flex items-center justify-between">
            <div>
              <span className="text-micro text-muted-gray block">Current price</span>
              <span className="text-caption font-semibold text-heading-charcoal">
                {formatStoreName(latestPurchase.store) || "Supermarket"} • {latestPurchase.purchasedAt}
              </span>
            </div>
            <div className="font-display text-heading text-ink-black tabular-nums">
              {formatCurrency(latestPurchase.unitPriceCents, latestPurchase.currency)}
            </div>
          </div>
        ) : null}

        {/* Visual SVG Price Trend Chart */}
        {history.length >= 2 && (
          <ProductPriceChart history={history} baseCurrency={baseCurrency} fx={fx} />
        )}

        {/* Purchase History Timeline */}
        <div className="space-y-2">
          <h4 className="fam-eyebrow">Purchase Records</h4>

          {history.length === 0 ? (
            <p className="text-caption text-muted-gray">No recorded purchases yet.</p>
          ) : (
            <div className="space-y-2">
              {history.map((h, idx) => {
                const prev = history[idx + 1];
                let itemDiffPct: number | null = null;
                if (prev) {
                  const currBase = convertCents(h.unitPriceCents, toCurrencyCode(h.currency), baseCurrency, fx);
                  const prevBase = convertCents(prev.unitPriceCents, toCurrencyCode(prev.currency), baseCurrency, fx);
                  if (prevBase > 0) {
                    itemDiffPct = Math.round(((currBase - prevBase) / prevBase) * 100);
                  }
                }

                return (
                  <div key={h.lineItemId || idx} className="fam-panel flex items-center justify-between p-3.5">
                    <div>
                      <div className="text-caption font-semibold text-heading-charcoal flex items-center space-x-1.5">
                        <Store className="w-3.5 h-3.5 text-muted-gray" />
                        <span>{formatStoreName(h.store) || "Supermarket"}</span>
                        {idx === 0 && (
                          <span className="text-micro px-1.5 py-0.5 rounded bg-ink-black text-cream-canvas font-semibold ml-1">
                            Latest
                          </span>
                        )}
                      </div>
                      <div className="text-micro text-muted-gray flex items-center space-x-1 mt-0.5 tabular-nums">
                        <Calendar className="w-3 h-3" />
                        <span>{h.purchasedAt || "Unknown date"}</span>
                        <span className="mx-1">•</span>
                        <span>Qty {h.quantity}</span>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="font-display text-subheading text-ink-black tabular-nums">
                        {formatCurrency(h.unitPriceCents, h.currency)}
                      </div>
                      {itemDiffPct !== null ? (
                        <div
                          className={`text-micro font-semibold tabular-nums inline-flex items-center space-x-0.5 ${
                            itemDiffPct > 0
                              ? "text-alert-red"
                              : itemDiffPct < 0
                                ? "text-grass-green"
                                : "text-muted-gray"
                          }`}
                        >
                          {itemDiffPct > 0 ? (
                            <>
                              <TrendingUp className="w-3 h-3" />
                              <span>+{itemDiffPct}%</span>
                            </>
                          ) : itemDiffPct < 0 ? (
                            <>
                              <TrendingDown className="w-3 h-3" />
                              <span>{itemDiffPct}%</span>
                            </>
                          ) : (
                            <span>No change</span>
                          )}
                        </div>
                      ) : (
                        <span className="text-micro text-muted-gray">First recorded</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="pt-2">
          <button onClick={onClose} className="fam-pill-dark w-full py-3 text-caption active-scale">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
