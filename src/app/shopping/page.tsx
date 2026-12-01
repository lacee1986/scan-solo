"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { formatCurrency, toCurrencyCode, type CurrencyCode } from "@/lib/currency";
import {
  Check,
  Plus,
  Trash2,
  Share2,
  ChevronDown,
  ChevronUp,
  TrendingDown,
  ShoppingCart,
  CheckCircle2,
  Clock,
} from "lucide-react";
import { formatShoppingListForShare, copyTextToClipboard } from "@/lib/shopping-share";
import { useToast } from "@/components/ToastProvider";
import { cn } from "@/lib/utils";

interface ShoppingItem {
  id: string;
  productId: string | null;
  name: string;
  categoryId: string | null;
  categoryName?: string;
  categoryIcon?: string;
  quantity: number;
  unit: string | null;
  isCompleted: boolean;
  estimatedPriceCents: number | null;
  targetStore: string | null;
  notes: string | null;
  createdAt: string;
}

interface StoreComparison {
  store: string;
  estimatedTotalCents: number;
  matchedItemsCount: number;
}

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
  purchaseCount: number;
  urgencyLevel: "urgent" | "due_soon" | "staple_check";
  reason: string;
}

interface ProductCatalogItem {
  id: string;
  canonicalName: string;
  categoryId: string | null;
  categoryName?: string;
  categoryIcon?: string;
  lastUnitPriceCents: number | null;
  currency: CurrencyCode;
}

interface ProductsApiProduct {
  id: string;
  canonicalName: string;
  categoryId: string | null;
  categoryName?: string;
  categoryIcon?: string;
  lastUnitPriceCents: number | null;
  currency?: string;
}

export default function ShoppingListPage() {
  const { showToast } = useToast();
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [storeComparison, setStoreComparison] = useState<StoreComparison[]>([]);
  const [restockSuggestions, setRestockSuggestions] = useState<RestockSuggestion[]>([]);
  const [currency, setCurrency] = useState<CurrencyCode>("EUR");
  const [loading, setLoading] = useState(true);

  // Quick Add State
  const [inputValue, setInputValue] = useState("");
  const [catalog, setCatalog] = useState<ProductCatalogItem[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showCompleted, setShowCompleted] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const quickAddRef = useRef<HTMLDivElement>(null);

  const refreshList = async () => {
    try {
      const res = await fetch("/api/shopping-list");
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
        setStoreComparison(data.storeComparison || []);
        setRestockSuggestions(data.restockSuggestions || []);
        if (data.stats?.currency) {
          setCurrency(data.stats.currency);
        }
      }
    } catch (e) {
      console.error("Failed to load shopping list", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    async function loadInitial() {
      try {
        const [listRes, productsRes] = await Promise.all([
          fetch("/api/shopping-list"),
          fetch("/api/products"),
        ]);

        if (!cancelled && listRes.ok) {
          const data = await listRes.json();
          setItems(data.items || []);
          setStoreComparison(data.storeComparison || []);
          setRestockSuggestions(data.restockSuggestions || []);
          if (data.stats?.currency) {
            setCurrency(data.stats.currency);
          }
        }

        if (!cancelled && productsRes.ok) {
          const data = await productsRes.json();
          setCatalog(
            ((data.products || []) as ProductsApiProduct[]).map((p) => ({
              id: p.id,
              canonicalName: p.canonicalName,
              categoryId: p.categoryId,
              categoryName: p.categoryName,
              categoryIcon: p.categoryIcon,
              lastUnitPriceCents: p.lastUnitPriceCents,
              currency: toCurrencyCode(p.currency),
            }))
          );
        }
      } catch (e) {
        console.error("Failed to load shopping list", e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadInitial();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!showSuggestions) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (quickAddRef.current && !quickAddRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showSuggestions]);

  // Filtered catalog for autocomplete
  const matchedCatalog = useMemo(() => {
    const q = inputValue.trim().toLowerCase();
    if (!q || q.length < 2) return [];
    return catalog
      .filter((p) => p.canonicalName.toLowerCase().includes(q))
      .slice(0, 5);
  }, [inputValue, catalog]);

  // Add Item
  const handleAddItem = async (nameToAdd: string, product?: ProductCatalogItem) => {
    const trimmed = nameToAdd.trim();
    if (!trimmed) return;

    setInputValue("");
    setShowSuggestions(false);

    try {
      const payload = {
        name: product ? product.canonicalName : trimmed,
        productId: product?.id,
        categoryId: product?.categoryId,
        estimatedPriceCents: product?.lastUnitPriceCents,
        estimatedPriceCurrency: product?.currency,
        quantity: 1,
      };

      const res = await fetch("/api/shopping-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        throw new Error("Failed to add item");
      }
      await refreshList();
    } catch (e) {
      console.error("Error adding item", e);
      showToast("Failed to add item", "error");
    }
  };

  // Add from Restock Radar
  const handleAddRestock = async (restock: RestockSuggestion) => {
    try {
      const res = await fetch("/api/shopping-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: restock.canonicalName,
          productId: restock.productId,
          categoryId: restock.categoryId,
          estimatedPriceCents: restock.lastUnitPriceCents,
          estimatedPriceCurrency: restock.currency,
          quantity: 1,
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to add restock item");
      }
      showToast(`Added ${restock.canonicalName} to list`);
      await refreshList();
    } catch (e) {
      console.error("Error adding restock item", e);
      showToast("Failed to add item", "error");
    }
  };

  // Toggle Completed
  const handleToggleComplete = async (item: ShoppingItem) => {
    const nextState = !item.isCompleted;
    // Optimistic UI
    setItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, isCompleted: nextState } : i))
    );

    try {
      const res = await fetch("/api/shopping-list", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, isCompleted: nextState }),
      });
      if (!res.ok) {
        throw new Error("Failed to update item");
      }
      await refreshList();
    } catch (e) {
      console.error("Error toggling item", e);
      showToast("Could not update item", "error");
      await refreshList();
    }
  };

  // Update Quantity
  const handleUpdateQuantity = async (item: ShoppingItem, newQty: number) => {
    if (newQty < 1) return;
    setItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, quantity: newQty } : i))
    );

    try {
      const res = await fetch("/api/shopping-list", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, quantity: newQty }),
      });
      if (!res.ok) {
        throw new Error("Failed to update quantity");
      }
      await refreshList();
    } catch (e) {
      console.error("Error updating quantity", e);
      showToast("Could not update quantity", "error");
      await refreshList();
    }
  };

  // Delete Item
  const handleDeleteItem = async (id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
    try {
      const res = await fetch(`/api/shopping-list?id=${id}`, { method: "DELETE" });
      if (!res.ok) {
        throw new Error("Failed to delete item");
      }
      await refreshList();
    } catch (e) {
      console.error("Error deleting item", e);
      showToast("Could not delete item", "error");
      await refreshList();
    }
  };

  // Clear Completed
  const handleClearCompleted = async () => {
    setItems((prev) => prev.filter((i) => !i.isCompleted));
    try {
      const res = await fetch("/api/shopping-list?action=clear_completed", { method: "DELETE" });
      if (!res.ok) {
        throw new Error("Failed to clear completed items");
      }
      showToast("Cleared checked off items");
      await refreshList();
    } catch (e) {
      console.error("Error clearing completed", e);
      showToast("Could not clear checked items", "error");
      await refreshList();
    }
  };

  // Active and Completed lists
  const activeItems = useMemo(() => items.filter((i) => !i.isCompleted), [items]);
  const completedItems = useMemo(() => items.filter((i) => i.isCompleted), [items]);

  // Group active items by category (Aisles)
  const groupedActiveItems = useMemo(() => {
    const groups: { [catName: string]: { icon: string; items: ShoppingItem[] } } = {};
    for (const item of activeItems) {
      const cat = item.categoryName || "General";
      const icon = item.categoryIcon || "🛒";
      if (!groups[cat]) {
        groups[cat] = { icon, items: [] };
      }
      groups[cat].items.push(item);
    }
    return groups;
  }, [activeItems]);

  // Calculate estimated total
  const estimatedTotalCents = useMemo(() => {
    return activeItems.reduce((sum, item) => {
      if (item.estimatedPriceCents) {
        return sum + Math.round(item.estimatedPriceCents * (item.quantity || 1));
      }
      return sum;
    }, 0);
  }, [activeItems]);

  // Best store calculation
  const bestStore = storeComparison.length > 0 ? storeComparison[0] : null;
  const secondStore = storeComparison.length > 1 ? storeComparison[storeComparison.length - 1] : null;
  const potentialSavings =
    bestStore && secondStore && secondStore.estimatedTotalCents > bestStore.estimatedTotalCents
      ? secondStore.estimatedTotalCents - bestStore.estimatedTotalCents
      : 0;

  const handleShareList = async () => {
    const text = formatShoppingListForShare({
      activeItems,
      completedItems,
      groupedActiveItems,
      currency,
      estimatedTotalCents,
    });

    if (!text) {
      showToast("Shopping list is empty");
      return;
    }

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "Shopping List",
          text,
        });
        return;
      } catch (err) {
        const errName =
          err instanceof Error
            ? err.name
            : (err as { name?: string } | null)?.name;
        if (errName === "AbortError") {
          return;
        }
      }
    }

    const copied = await copyTextToClipboard(text);
    if (copied) {
      showToast("Copied shopping list to clipboard");
    } else {
      showToast("Unable to share or copy shopping list", "error");
    }
  };

  const hasSidebarContent = activeItems.length > 0 || restockSuggestions.length > 0;

  return (
    <div className="space-y-6 pb-20 lg:pb-6 fam-fade-in">
      {/* Header & Quick Share */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-heading-lg text-ink-black tracking-tight">Shopping List</h1>
          <p className="text-caption text-body-brown mt-0.5 tabular-nums">
            {activeItems.length === 0
              ? "All caught up! Nothing to buy."
              : `${activeItems.length} item${activeItems.length !== 1 ? "s" : ""} to pick up`}
          </p>
        </div>

        <button
          type="button"
          onClick={handleShareList}
          className="fam-pill-dark px-3.5 py-2 text-micro flex items-center space-x-1.5 active-scale shadow-sm shrink-0"
          title="Share shopping list"
        >
          <Share2 className="w-4 h-4" />
          <span>Share List</span>
        </button>
      </div>

      {/* Responsive 2-column workspace on desktop; exact vertical order preserved on mobile */}
      <div className="space-y-6 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
        {hasSidebarContent && (
          <div className="space-y-6 lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:sticky lg:top-8">
            {/* Basket Total & Store Price Optimizer */}
            {activeItems.length > 0 && (
              <div className="fam-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <ShoppingCart className="w-5 h-5 text-ink-black" />
                    <span className="font-display text-subheading text-ink-black">
                      Estimated Basket
                    </span>
                  </div>
                  <span className="font-display text-heading text-ink-black tabular-nums">
                    {formatCurrency(estimatedTotalCents, currency)}
                  </span>
                </div>

                {/* Store Comparison Strip */}
                {storeComparison.length > 0 && (
                  <div className="pt-2 border-t border-stone-border/30">
                    <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                      <span className="text-micro font-medium text-muted-gray uppercase tracking-wider">
                        Store Cost Comparison
                      </span>
                      {potentialSavings > 0 && bestStore && (
                        <span className="text-micro font-semibold text-grass-green bg-grass-green/10 px-2 py-0.5 rounded-full inline-flex items-center space-x-1 tabular-nums">
                          <TrendingDown className="w-3 h-3" />
                          <span>
                            Save ~{formatCurrency(potentialSavings, currency)} at {bestStore.store}
                          </span>
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2">
                      {storeComparison.slice(0, 3).map((st, idx) => (
                        <div
                          key={st.store}
                          className={`p-2.5 rounded-card border text-left ${
                            idx === 0 && potentialSavings > 0
                              ? "bg-pure-white border-grass-green/40 shadow-xs"
                              : "bg-pure-white/60 border-stone-border/30"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-micro font-semibold text-heading-charcoal truncate">
                              {st.store}
                            </span>
                            {idx === 0 && potentialSavings > 0 && (
                              <span className="text-[10px] font-bold text-grass-green uppercase">
                                Cheapest
                              </span>
                            )}
                          </div>

                          <div className="font-display text-subheading text-ink-black mt-0.5 tabular-nums">
                            {formatCurrency(st.estimatedTotalCents, currency)}
                          </div>
                          <span className="text-[10px] text-muted-gray tabular-nums">
                            {st.matchedItemsCount} price{st.matchedItemsCount !== 1 ? "s" : ""} matched
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Restock Radar: "Running Low" Pantry Staples */}
            {restockSuggestions.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <div className="flex items-center space-x-1.5">
                    <Clock className="w-4 h-4 text-alert-red" />
                    <h3 className="fam-eyebrow text-ink-black">Running Low in Pantry</h3>
                  </div>
                  <span className="text-micro text-muted-gray">Predicted from receipts</span>
                </div>

                <div className="flex space-x-2.5 overflow-x-auto pb-1.5 scrollbar-none lg:grid lg:grid-cols-1 lg:space-x-0 lg:gap-2.5 lg:overflow-visible lg:pb-0">
                  {restockSuggestions.slice(0, 6).map((restock) => (
                    <div
                      key={restock.productId}
                      className="fam-panel min-w-[200px] lg:min-w-0 p-3 flex flex-col justify-between shrink-0 bg-pure-white border border-stone-border/40 hover:border-ink-black/30 transition-all"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-xl" aria-hidden="true">
                            {restock.categoryIcon || "🛒"}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full tabular-nums ${
                              restock.urgencyLevel === "urgent"
                                ? "bg-alert-red/10 text-alert-red"
                                : "bg-stone-surface text-heading-charcoal"
                            }`}
                          >
                            {restock.daysSinceLastPurchase}d ago
                          </span>
                        </div>
                        <div className="font-medium text-caption text-ink-black line-clamp-1">
                          {restock.canonicalName}
                        </div>
                        <p className="text-[11px] text-muted-gray mt-0.5 line-clamp-1">
                          {restock.reason}
                        </p>
                      </div>

                      <div className="mt-3 pt-2 border-t border-stone-border/20 flex items-center justify-between">
                        <span className="text-micro font-semibold text-heading-charcoal tabular-nums">
                          {restock.lastUnitPriceCents
                            ? formatCurrency(
                                restock.lastUnitPriceCents,
                                restock.currency as CurrencyCode
                              )
                            : ""}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAddRestock(restock)}
                          className="fam-pill-sand px-2.5 py-1 text-micro flex items-center space-x-1 active-scale text-ink-black hover:bg-stone-surface font-semibold"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div
          className={cn(
            "space-y-6 lg:col-start-1 lg:row-start-1",
            hasSidebarContent ? "lg:col-span-7" : "lg:col-span-8"
          )}
        >
          {/* Quick Add Bar with Autocomplete */}
          <div ref={quickAddRef} className="relative">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const exact = catalog.find(
                  (p) => p.canonicalName.toLowerCase() === inputValue.trim().toLowerCase()
                );
                if (exact) {
                  handleAddItem(exact.canonicalName, exact);
                } else {
                  handleAddItem(inputValue);
                }
              }}
              className="flex items-center space-x-2"
            >
              <div className="relative flex-1">
                <input
                  ref={inputRef}
                  type="text"
                  value={inputValue}
                  onChange={(e) => {
                    setInputValue(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onFocus={() => setShowSuggestions(true)}
                  placeholder="Add item (e.g. Milk, Eggs, Bread)..."
                  className="w-full pl-4 pr-10 py-3 rounded-full bg-pure-white border border-stone-border/60 text-caption text-ink-black placeholder:text-muted-gray focus:outline-hidden focus:border-ink-black transition-colors shadow-xs"
                />
                {inputValue && (
                  <button
                    type="button"
                    onClick={() => {
                      setInputValue("");
                      setShowSuggestions(false);
                    }}
                    aria-label="Clear item input"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-gray hover:text-ink-black p-1"
                  >
                    ×
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={!inputValue.trim()}
                aria-label="Add item to list"
                className="fam-pill-dark px-4 py-3 flex items-center justify-center shrink-0 active-scale disabled:opacity-50"
              >
                <Plus className="w-4 h-4 stroke-[2.5px]" />
              </button>
            </form>

            {/* Autocomplete Dropdown */}
            {showSuggestions && matchedCatalog.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-1.5 bg-pure-white rounded-card border border-stone-border shadow-lg z-30 overflow-hidden fam-fade-in">
                <div className="p-1.5 space-y-0.5">
                  {matchedCatalog.map((prod) => (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => handleAddItem(prod.canonicalName, prod)}
                      className="w-full p-2.5 rounded-card flex items-center justify-between text-left hover:bg-stone-surface/60 transition-colors"
                    >
                      <div className="flex items-center space-x-2.5">
                        <span className="text-xl" aria-hidden="true">
                          {prod.categoryIcon || "🛒"}
                        </span>
                        <div>
                          <div className="text-caption font-medium text-ink-black">
                            {prod.canonicalName}
                          </div>
                          <div className="text-micro text-muted-gray">
                            {prod.categoryName || "Grocery"}
                          </div>
                        </div>
                      </div>
                      {prod.lastUnitPriceCents && (
                        <span className="font-display text-micro font-semibold text-heading-charcoal tabular-nums">
                          {formatCurrency(prod.lastUnitPriceCents, prod.currency)}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Active Items Grouped by Aisle / Category */}
          <div className="space-y-5">
            {activeItems.length === 0 && completedItems.length === 0 && !loading && (
              <div className="fam-card p-8 text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-sand-surface border border-stone-border/50 flex items-center justify-center mx-auto text-2xl">
                  🛒
                </div>
                <h3 className="font-display text-subheading text-ink-black">
                  Your shopping list is empty
                </h3>
                <p className="text-caption text-body-brown max-w-xs mx-auto">
                  Add items above or tap suggestions from the restock radar to build your family
                  grocery list.
                </p>
              </div>
            )}

            {Object.entries(groupedActiveItems).map(([catName, group]) => (
              <div key={catName} className="space-y-2">
                <div className="flex items-center space-x-2 px-1">
                  <span className="text-lg" aria-hidden="true">
                    {group.icon}
                  </span>
                  <h3 className="fam-eyebrow text-heading-charcoal">{catName}</h3>
                  <span className="text-micro text-muted-gray tabular-nums">
                    ({group.items.length})
                  </span>
                </div>

                <div className="fam-card divide-y divide-stone-surface overflow-hidden">
                  {group.items.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 flex items-center justify-between hover:bg-stone-surface/20 transition-colors"
                    >
                      <div className="flex items-center space-x-3 flex-1 min-w-0 pr-3">
                        <button
                          type="button"
                          onClick={() => handleToggleComplete(item)}
                          aria-label={`Mark ${item.name} as purchased`}
                          className="w-6 h-6 rounded-md border-2 border-stone-border hover:border-ink-black flex items-center justify-center shrink-0 transition-colors active-scale"
                        >
                          {item.isCompleted && (
                            <Check className="w-4 h-4 text-grass-green stroke-[3px]" />
                          )}
                        </button>

                        <div className="min-w-0">
                          <div className="text-caption font-medium text-ink-black truncate">
                            {item.name}
                          </div>
                          {item.estimatedPriceCents && (
                            <div className="text-micro text-muted-gray tabular-nums">
                              est. {formatCurrency(item.estimatedPriceCents, currency)}
                              {item.quantity > 1 && ` each`}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Quantity & Delete Controls */}
                      <div className="flex items-center space-x-2.5 shrink-0">
                        <div className="flex items-center space-x-1.5 bg-stone-surface/60 rounded-full px-2 py-0.5 border border-stone-border/40">
                          <button
                            type="button"
                            onClick={() => handleUpdateQuantity(item, item.quantity - 1)}
                            disabled={item.quantity <= 1}
                            aria-label={`Decrease ${item.name} quantity`}
                            className="text-muted-gray hover:text-ink-black disabled:opacity-30 text-caption font-bold px-1"
                          >
                            -
                          </button>
                          <span className="text-micro font-semibold text-ink-black min-w-[14px] text-center tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleUpdateQuantity(item, item.quantity + 1)}
                            aria-label={`Increase ${item.name} quantity`}
                            className="text-muted-gray hover:text-ink-black text-caption font-bold px-1"
                          >
                            +
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item.id)}
                          className="p-1.5 text-muted-gray/70 hover:text-alert-red transition-colors"
                          title="Remove item"
                          aria-label={`Remove ${item.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Completed Items Section */}
          {completedItems.length > 0 && (
            <div className="pt-4 border-t border-stone-surface space-y-3">
              <div className="flex items-center justify-between px-1">
                <button
                  type="button"
                  onClick={() => setShowCompleted(!showCompleted)}
                  className="flex items-center space-x-1.5 text-micro font-semibold text-muted-gray hover:text-ink-black"
                >
                  <span className="tabular-nums">Checked off ({completedItems.length})</span>
                  {showCompleted ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleClearCompleted}
                  className="text-micro font-semibold text-alert-red hover:underline"
                >
                  Clear checked
                </button>
              </div>

              {showCompleted && (
                <div className="fam-card divide-y divide-stone-surface opacity-75">
                  {completedItems.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 flex items-center justify-between bg-stone-surface/30"
                    >
                      <div className="flex items-center space-x-3 flex-1 min-w-0 pr-3">
                        <button
                          type="button"
                          onClick={() => handleToggleComplete(item)}
                          aria-label={`Mark ${item.name} as unpurchased`}
                          className="w-6 h-6 rounded-md bg-grass-green border-2 border-grass-green flex items-center justify-center shrink-0 active-scale"
                        >
                          <Check className="w-4 h-4 text-pure-white stroke-[3px]" />
                        </button>
                        <span className="text-caption text-muted-gray line-through truncate">
                          {item.name} {item.quantity > 1 ? `(${item.quantity}x)` : ""}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item.id)}
                        aria-label={`Remove ${item.name}`}
                        className="p-1.5 text-muted-gray hover:text-alert-red transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Joyful Celebration Banner when all items checked off */}
          {activeItems.length === 0 && completedItems.length > 0 && (
            <div className="fam-panel p-4 bg-grass-green/10 border border-grass-green/30 text-center space-y-1.5 fam-fade-in">
              <CheckCircle2 className="w-8 h-8 text-grass-green mx-auto" />
              <h4 className="font-display text-subheading text-grass-green">All done!</h4>
              <p className="text-caption text-heading-charcoal">
                You checked off everything on the list. Enjoy your family dinner! 🎉
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
