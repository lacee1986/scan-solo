"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { formatCurrency, CurrencyCode } from "@/lib/currency";
import { ShoppingCart, Plus, Check, ChevronRight, Clock } from "lucide-react";
import { useToast } from "@/components/ToastProvider";

interface RestockSuggestion {
  productId: string;
  canonicalName: string;
  categoryId: string | null;
  categoryName: string;
  categoryIcon: string;
  lastUnitPriceCents: number | null;
  currency: string;
  lastStore: string | null;
  lastPurchasedAt: string;
  daysSinceLastPurchase: number;
  averageIntervalDays: number;
  urgencyLevel: "urgent" | "due_soon" | "staple_check";
  reason: string;
}

interface ShoppingStats {
  totalActive: number;
  totalCompleted: number;
  estimatedTotalCents: number;
  currency: CurrencyCode;
}

export function RestockRadar() {
  const { showToast } = useToast();
  const [stats, setStats] = useState<ShoppingStats | null>(null);
  const [suggestions, setSuggestions] = useState<RestockSuggestion[]>([]);
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const refreshData = async () => {
    try {
      const res = await fetch("/api/shopping-list");
      if (res.ok) {
        const data = await res.json();
        setStats(data.stats);
        setSuggestions(data.restockSuggestions || []);
      }
    } catch (e) {
      console.error("Failed to fetch shopping data", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await fetch("/api/shopping-list");
        if (!cancelled && res.ok) {
          const data = await res.json();
          setStats(data.stats);
          setSuggestions(data.restockSuggestions || []);
        }
      } catch (e) {
        console.error("Failed to fetch shopping data", e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleQuickAdd = async (item: RestockSuggestion) => {
    setAddedIds((prev) => new Set([...prev, item.productId]));
    try {
      const res = await fetch("/api/shopping-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: item.canonicalName,
          productId: item.productId,
          categoryId: item.categoryId,
          estimatedPriceCents: item.lastUnitPriceCents,
          estimatedPriceCurrency: item.currency,
          quantity: 1,
        }),
      });
      if (!res.ok) {
        throw new Error("Failed to add item to shopping list");
      }
      showToast(`Added ${item.canonicalName} to shopping list`);
      await refreshData();
    } catch (e) {
      console.error("Failed to add restock item", e);
      setAddedIds((prev) => {
        const next = new Set(prev);
        next.delete(item.productId);
        return next;
      });
      showToast(e instanceof Error ? e.message : "Failed to add item to shopping list", "error");
    }
  };

  if (loading) {
    return null;
  }

  return (
    <div className="space-y-3 lg:h-full fam-fade-in">
      {/* Shopping List Hero Card */}
      <div className="fam-card p-5 space-y-4 lg:h-full lg:flex lg:flex-col lg:justify-between">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2.5">
              <div className="w-8 h-8 rounded-full bg-ink-black flex items-center justify-center text-cream-canvas shrink-0">
                <ShoppingCart className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display text-subheading text-ink-black">Family Shopping List</h3>
                <p className="text-micro text-body-brown tabular-nums">
                  {stats && stats.totalActive > 0
                    ? `${stats.totalActive} item${stats.totalActive !== 1 ? "s" : ""} to buy • Est. ${formatCurrency(stats.estimatedTotalCents, stats.currency)}`
                    : "All caught up! Tap below to plan groceries"}
                </p>
              </div>
            </div>
          </div>

          {/* Running Low Staples inside the card if any */}
          {suggestions.length > 0 && (
            <div className="pt-3 border-t border-stone-border/30 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-1.5 text-micro font-semibold text-body-brown">
                  <Clock className="w-3.5 h-3.5 text-alert-red" />
                  <span>Running Low in Pantry</span>
                </div>
                <span className="text-[11px] text-muted-gray">Smart radar</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                {suggestions.slice(0, 2).map((item) => {
                  const isAdded = addedIds.has(item.productId);
                  return (
                    <div
                      key={item.productId}
                      className="p-3 rounded-card bg-pure-white border border-stone-border/40 flex items-center justify-between shadow-2xs"
                    >
                      <div className="flex items-center space-x-2.5 min-w-0 pr-2">
                        <span className="text-xl shrink-0" aria-hidden="true">
                          {item.categoryIcon || "🛒"}
                        </span>
                        <div className="min-w-0">
                          <div className="text-caption font-semibold text-ink-black truncate">
                            {item.canonicalName}
                          </div>
                          <div className="text-micro text-muted-gray truncate tabular-nums">
                            {item.daysSinceLastPurchase}d ago
                            {item.lastUnitPriceCents
                              ? ` • ${formatCurrency(item.lastUnitPriceCents, item.currency as CurrencyCode)}`
                              : ""}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleQuickAdd(item)}
                        disabled={isAdded}
                        className={`px-2.5 py-1.5 rounded-full text-micro font-semibold flex items-center space-x-1 active-scale shrink-0 ${
                          isAdded
                            ? "bg-grass-green/15 text-grass-green"
                            : "fam-pill-sand text-ink-black hover:bg-stone-surface"
                        }`}
                      >
                        {isAdded ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-grass-green stroke-[3px]" />
                            <span>Added</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Open Shopping List Action Button placed at the bottom */}
        <div className="pt-2">
          <Link
            href="/shopping"
            className="fam-pill-dark w-full py-3 px-4 text-caption font-semibold flex items-center justify-center space-x-2 active-scale shadow-sm"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>Open Shopping List</span>
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </div>
  );
}
