"use client";

import React, { useState, useRef, useEffect, useMemo } from "react";
import { Search, ChevronDown, Check, Plus, X } from "lucide-react";

export interface ProductOption {
  id: string;
  canonicalName: string;
  categoryId: string | null;
}

interface SearchableProductSelectProps {
  productId: string | null;
  newCanonicalName?: string;
  rawText: string;
  products: ProductOption[];
  onSelectProduct: (productId: string | null, newCanonicalName?: string) => void;
}

export function SearchableProductSelect({
  productId,
  newCanonicalName,
  rawText,
  products,
  onSelectProduct,
}: SearchableProductSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Alphabetically sorted products
  const sortedProducts = useMemo(() => {
    return [...products].sort((a, b) =>
      a.canonicalName.localeCompare(b.canonicalName, undefined, { numeric: true, sensitivity: "base" })
    );
  }, [products]);

  // Filtered products based on search
  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sortedProducts.slice(0, 50);
    return sortedProducts.filter((p) => p.canonicalName.toLowerCase().includes(q)).slice(0, 50);
  }, [sortedProducts, search]);

  const selectedProduct = useMemo(() => {
    if (!productId) return null;
    return products.find((p) => p.id === productId) || null;
  }, [products, productId]);

  // Handle click outside and Escape to close
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleSelectExisting = (prod: ProductOption) => {
    onSelectProduct(prod.id, undefined);
    setIsOpen(false);
    setSearch("");
  };

  const handleCreateNew = (nameToUse: string) => {
    onSelectProduct(null, nameToUse);
    setIsOpen(false);
    setSearch("");
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onSelectProduct(null, undefined);
    setSearch("");
  };

  return (
    <div ref={containerRef} className="relative w-full">
      {/* Trigger Container (sibling buttons avoid invalid nested <button> HTML) */}
      <div
        className={`fam-input w-full flex items-center transition-colors ${
          isOpen ? "border-ink-black shadow-xs" : ""
        }`}
      >
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          aria-expanded={isOpen}
          className="flex-1 min-w-0 px-3 py-2 text-micro font-semibold text-left truncate"
        >
          {selectedProduct ? (
            <span className="text-ink-black">{selectedProduct.canonicalName}</span>
          ) : (
            <span className="text-ember-orange font-semibold">
              + New: &quot;{newCanonicalName || rawText}&quot;
            </span>
          )}
        </button>

        <div className="flex items-center space-x-0.5 pr-2 shrink-0">
          {(selectedProduct || newCanonicalName) && (
            <button
              type="button"
              onClick={handleClear}
              className="p-1 text-muted-gray hover:text-alert-red active-scale rounded"
              title="Clear product match"
              aria-label="Clear product match"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            aria-label={isOpen ? "Close product list" : "Open product list"}
            className="p-1 text-muted-gray hover:text-ink-black"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${isOpen ? "rotate-180" : ""}`}
            />
          </button>
        </div>
      </div>

      {/* Searchable Dropdown Popover */}
      {isOpen && (
        <div className="absolute top-full left-0 right-0 mt-1 z-40 bg-pure-white rounded-card border border-stone-border shadow-xl overflow-hidden fam-fade-in">
          {/* Search Header */}
          <div className="p-2 border-b border-stone-surface bg-sand-surface flex items-center space-x-2">
            <Search className="w-4 h-4 text-muted-gray shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Type to search products..."
              className="w-full bg-transparent text-micro font-medium text-ink-black placeholder:text-muted-gray focus:outline-hidden"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="text-muted-gray hover:text-ink-black p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Action: Create New Product */}
          <div className="p-1.5 border-b border-stone-surface">
            <button
              type="button"
              onClick={() => handleCreateNew(search.trim() || newCanonicalName || rawText)}
              className={`w-full p-2 rounded-card text-left flex items-center justify-between transition-colors text-micro font-semibold ${
                !productId
                  ? "bg-ember-orange/15 text-ember-orange ring-1 ring-ember-orange/30"
                  : "text-ember-orange hover:bg-ember-orange/10"
              }`}
            >
              <div className="flex items-center space-x-2 truncate">
                <Plus className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  Create new: &quot;{search.trim() || newCanonicalName || rawText}&quot;
                </span>
              </div>
              {!productId && (
                <Check className="w-3.5 h-3.5 text-ember-orange shrink-0 stroke-[3px]" />
              )}
            </button>
          </div>


          {/* Product Items List (Alphabetical) */}
          <div className="max-h-56 overflow-y-auto p-1.5 space-y-0.5 scrollbar-thin">
            {filteredProducts.length === 0 ? (
              <div className="p-4 text-center text-micro text-muted-gray">
                No existing product matches &quot;{search}&quot;.
              </div>
            ) : (
              filteredProducts.map((p) => {
                const isSelected = p.id === productId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectExisting(p)}
                    className={`w-full p-2 rounded-card text-left flex items-center justify-between text-micro transition-colors ${
                      isSelected
                        ? "bg-stone-surface text-ink-black font-semibold"
                        : "text-heading-charcoal hover:bg-sand-surface font-medium"
                    }`}
                  >
                    <span className="truncate pr-2">{p.canonicalName}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-grass-green shrink-0 stroke-[3px]" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
