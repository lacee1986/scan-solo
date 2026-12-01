"use client";

import React, { useEffect, useState, useMemo } from "react";
import { formatCurrency, toCurrencyCode, type CurrencyCode } from "@/lib/currency";
import { convertCents, DEFAULT_FX_RATES, type FxRates } from "@/lib/fx";
import { Search, ShoppingBag, TrendingUp, TrendingDown, ArrowUpDown, X } from "lucide-react";
import { ProductHistoryModal, type ProductItem } from "@/components/ProductHistoryModal";

interface CategoryOption {
  id: string;
  name: string;
  icon: string | null;
}

type SortOption =
  | "recent"
  | "name_asc"
  | "name_desc"
  | "price_asc"
  | "price_desc"
  | "movers"
  | "frequent";

export default function ProductsPage() {
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>("EUR");
  const [fx, setFx] = useState<FxRates>(DEFAULT_FX_RATES);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState("all");
  const [sortBy, setSortBy] = useState<SortOption>("recent");
  const [loading, setLoading] = useState(true);
  const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(null);

  useEffect(() => {
    fetch("/api/products")
      .then((res) => res.json())
      .then((data) => {
        setProducts(data.products || []);
        setCategories(data.categories || []);
        if (data.baseCurrency) setBaseCurrency(toCurrencyCode(data.baseCurrency));
        if (data.fx) setFx(data.fx);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredAndSortedProducts = useMemo(() => {
    const filtered = products.filter((product) => {
      const matchesCategory =
        selectedCategoryId === "all" ||
        product.categoryId === selectedCategoryId ||
        (selectedCategoryId === "cat-other" && !product.categoryId);

      const matchesSearch =
        !normalizedQuery ||
        product.canonicalName.toLowerCase().includes(normalizedQuery) ||
        (product.categoryName || "").toLowerCase().includes(normalizedQuery);

      return matchesCategory && matchesSearch;
    });

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "name_asc":
          return a.canonicalName.localeCompare(b.canonicalName, undefined, { numeric: true, sensitivity: "base" });
        case "name_desc":
          return b.canonicalName.localeCompare(a.canonicalName, undefined, { numeric: true, sensitivity: "base" });
        case "price_asc": {
          if (a.lastUnitPriceCents == null && b.lastUnitPriceCents == null) return 0;
          if (a.lastUnitPriceCents == null) return 1;
          if (b.lastUnitPriceCents == null) return -1;
          return (
            convertCents(a.lastUnitPriceCents, a.currency, baseCurrency, fx) -
            convertCents(b.lastUnitPriceCents, b.currency, baseCurrency, fx)
          );
        }
        case "price_desc": {
          if (a.lastUnitPriceCents == null && b.lastUnitPriceCents == null) return 0;
          if (a.lastUnitPriceCents == null) return 1;
          if (b.lastUnitPriceCents == null) return -1;
          return (
            convertCents(b.lastUnitPriceCents, b.currency, baseCurrency, fx) -
            convertCents(a.lastUnitPriceCents, a.currency, baseCurrency, fx)
          );
        }
        case "movers":
          return Math.abs(b.priceChangePercent ?? 0) - Math.abs(a.priceChangePercent ?? 0);
        case "frequent":
          return (b.historyCount ?? 0) - (a.historyCount ?? 0);
        case "recent":
        default:
          return (b.lastPurchasedAt || "").localeCompare(a.lastPurchasedAt || "");
      }
    });
  }, [products, selectedCategoryId, normalizedQuery, sortBy, baseCurrency, fx]);

  const chipClass = (isActive: boolean) =>
    `shrink-0 px-3.5 py-2 text-micro rounded-full transition-all active-scale ${
      isActive ? "fam-pill-dark shadow-xs" : "fam-pill-sand hover:bg-stone-surface"
    }`;

  return (
    <div className="space-y-4 fam-fade-in pb-12">
      {/* Title & Count */}
      <div className="flex items-baseline justify-between pt-1 lg:pt-0">
        <div>
          <h2 className="font-display text-heading-lg text-ink-black">Products</h2>
          <p className="text-caption text-body-brown mt-0.5">Price trends across every purchase</p>
        </div>
        {!loading && (
          <span className="text-micro font-semibold text-muted-gray bg-sand-surface px-2.5 py-1 rounded-full border border-stone-border/40 tabular-nums">
            {filteredAndSortedProducts.length} product{filteredAndSortedProducts.length !== 1 ? "s" : ""}
          </span>
        )}
      </div>

      {/* Search & Sort Toolbar */}
      <div className="space-y-4 lg:space-y-0 lg:flex lg:items-center lg:gap-3">
        <div className="relative lg:flex-1">
          <Search className="w-4 h-4 text-muted-gray absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search products by name…"
            className="fam-input w-full rounded-full pl-11 pr-10 h-12 text-caption bg-pure-white shadow-xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-gray hover:text-ink-black p-1 active-scale"
              title="Clear search"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="fam-panel px-3.5 py-2.5 lg:h-12 flex items-center justify-between lg:shrink-0 lg:gap-3">
          <div className="flex items-center space-x-2 text-micro font-semibold text-heading-charcoal">
            <ArrowUpDown className="w-3.5 h-3.5 text-link-blue" />
            <span>Sort by</span>
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="Sort products"
            className="text-micro font-semibold bg-pure-white border border-stone-border/60 text-ink-black rounded-lg px-2.5 py-1.5 focus:outline-hidden focus:border-ink-black cursor-pointer"
          >
            <option value="recent">Recently Purchased</option>
            <option value="name_asc">Name (A → Z)</option>
            <option value="name_desc">Name (Z → A)</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="movers">Biggest Price Movers (%)</option>
            <option value="frequent">Most Frequently Bought</option>
          </select>
        </div>
      </div>

      {/* Category Filter Chips */}
      <div
        className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none lg:flex-wrap lg:overflow-visible lg:pb-0"
        aria-label="Filter products by category"
      >
        <button
          type="button"
          onClick={() => setSelectedCategoryId("all")}
          className={chipClass(selectedCategoryId === "all")}
        >
          All
        </button>
        {categories.map((category) => (
          <button
            key={category.id}
            type="button"
            onClick={() => setSelectedCategoryId(category.id)}
            className={chipClass(selectedCategoryId === category.id)}
          >
            <span className="mr-1.5" aria-hidden="true">
              {category.icon || "🛒"}
            </span>
            {category.name}
          </button>
        ))}
      </div>

      {/* Product List */}
      {loading ? (
        <div className="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="fam-card p-4 h-[72px] animate-pulse" />
          ))}
        </div>
      ) : filteredAndSortedProducts.length === 0 ? (
        <div className="fam-card p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-sand-surface border border-stone-border/40 flex items-center justify-center text-ink-black mx-auto">
            <ShoppingBag className="w-6 h-6 text-muted-gray" />
          </div>
          <h4 className="font-display text-heading text-ink-black">No products found</h4>
          <p className="text-caption text-body-brown max-w-xs mx-auto">
            {products.length === 0
              ? "Scan receipts to populate your product list automatically."
              : "Nothing matches the current search and filters."}
          </p>
          {(searchQuery || selectedCategoryId !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setSelectedCategoryId("all");
              }}
              className="fam-pill-sand px-4 py-2 text-micro active-scale mt-2"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5 lg:space-y-0 lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3">
          {filteredAndSortedProducts.map((p) => {
            const isUp = (p.priceChangePercent || 0) > 0;

            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedProduct(p)}
                className="fam-card fam-card-interactive p-4 text-left w-full cursor-pointer active-scale"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center space-x-3 min-w-0">
                    <span className="text-2xl shrink-0" aria-hidden="true">
                      {p.categoryIcon || "🛒"}
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-caption font-semibold text-heading-charcoal truncate">
                        {p.canonicalName}
                      </h3>
                      <span className="text-micro text-muted-gray block truncate tabular-nums">
                        {p.categoryName || "Grocery"} • {p.historyCount} purchase
                        {p.historyCount !== 1 ? "s" : ""}
                        {p.lastStore && ` • ${p.lastStore}`}
                      </span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-display text-subheading text-ink-black tabular-nums">
                      {p.lastUnitPriceCents ? formatCurrency(p.lastUnitPriceCents, p.currency) : "N/A"}
                    </div>

                    {p.priceChangePercent !== null && p.priceChangePercent !== 0 && (
                      <div
                        className={`fam-badge tabular-nums inline-flex items-center space-x-1 mt-1 ${
                          isUp
                            ? "bg-alert-red/10 text-alert-red"
                            : "bg-grass-green/10 text-grass-green"
                        }`}
                      >
                        {isUp ? (
                          <TrendingUp className="w-3 h-3 stroke-[2.5px]" />
                        ) : (
                          <TrendingDown className="w-3 h-3 stroke-[2.5px]" />
                        )}
                        <span>
                          {isUp ? "+" : ""}
                          {p.priceChangePercent}%
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <ProductHistoryModal
        product={selectedProduct}
        baseCurrency={baseCurrency}
        fx={fx}
        onClose={() => setSelectedProduct(null)}
      />
    </div>
  );
}
