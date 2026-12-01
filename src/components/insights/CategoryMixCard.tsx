"use client";

import React, { useState } from "react";
import { formatCurrency, type CurrencyCode } from "@/lib/currency";
import type { CategoryMixItem } from "@/lib/insights";
import { cn } from "@/lib/utils";

interface CategoryMixCardProps {
  categories: CategoryMixItem[];
  currency: CurrencyCode;
}

const CATEGORY_COLORS = [
  "#0f172a", // slate ink
  "#059669", // emerald
  "#0284c7", // cerulean
  "#d97706", // amber gold
  "#7c3aed", // muted violet
  "#94a3b8", // stone slate (Other)
] as const;

export function CategoryMixCard({ categories, currency }: CategoryMixCardProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  if (categories.length === 0) {
    return (
      <section className="fam-card p-6 flex flex-col justify-between">
        <div>
          <h3 className="font-display text-subheading text-ink-black">Where it went</h3>
          <p className="text-micro text-muted-gray mt-0.5">Spend by aisle</p>
        </div>
        <div className="py-12 text-center text-caption text-muted-gray">
          Confirm a receipt with matched items to see your aisle breakdown.
        </div>
      </section>
    );
  }

  const topCategories = categories.slice(0, 5);
  const restCategories = categories.slice(5);
  const otherSpentCents = restCategories.reduce((s, c) => s + c.spentCents, 0);
  const otherShare = Math.round(
    restCategories.reduce((s, c) => s + c.sharePercent, 0) * 10
  ) / 10;

  const segments: Array<{
    id: string;
    name: string;
    icon: string;
    spentCents: number;
    sharePercent: number;
    momDeltaPercent: number | null;
    color: string;
  }> = topCategories.map((cat, idx) => ({
    id: cat.categoryId,
    name: cat.name,
    icon: cat.icon,
    spentCents: cat.spentCents,
    sharePercent: cat.sharePercent,
    momDeltaPercent: cat.momDeltaPercent,
    color: CATEGORY_COLORS[idx] ?? CATEGORY_COLORS[5],
  }));

  if (otherSpentCents > 0) {
    segments.push({
      id: "__other__",
      name: `Other (${restCategories.length} aisles)`,
      icon: "🧺",
      spentCents: otherSpentCents,
      sharePercent: otherShare,
      momDeltaPercent: null,
      color: CATEGORY_COLORS[5],
    });
  }

  return (
    <section className="fam-card p-6 space-y-5">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h3 className="font-display text-subheading text-ink-black">Where it went</h3>
          <p className="text-micro text-muted-gray mt-0.5">
            Share of itemized spend &amp; month-over-month shift
          </p>
        </div>
        <span className="text-micro text-muted-gray tabular-nums">
          {categories.length} {categories.length === 1 ? "aisle" : "aisles"}
        </span>
      </div>

      {/* Segmented horizontal proportion bar */}
      <div
        className="flex items-center gap-0.5 h-3.5 w-full rounded-full overflow-hidden bg-stone-surface/50"
        onMouseLeave={() => setHoveredId(null)}
      >
        {segments.map((seg) => {
          const isDimmed = hoveredId !== null && hoveredId !== seg.id;
          return (
            <div
              key={seg.id}
              onMouseEnter={() => setHoveredId(seg.id)}
              title={`${seg.name}: ${seg.sharePercent}%`}
              className="h-full transition-opacity duration-150 first:rounded-l-full last:rounded-r-full cursor-pointer"
              style={{
                width: `${Math.max(2, seg.sharePercent)}%`,
                backgroundColor: seg.color,
                opacity: isDimmed ? 0.3 : 1,
              }}
            />
          );
        })}
      </div>

      {/* Ranked Category Rows */}
      <div
        className="divide-y divide-stone-border/40"
        onMouseLeave={() => setHoveredId(null)}
      >
        {segments.map((seg) => {
          const isHighlighted = hoveredId === seg.id;
          const isDimmed = hoveredId !== null && hoveredId !== seg.id;

          return (
            <div
              key={seg.id}
              onMouseEnter={() => setHoveredId(seg.id)}
              className={cn(
                "py-2.5 px-2 -mx-2 rounded-lg flex items-center justify-between gap-3 transition-colors",
                isHighlighted && "bg-sand-surface",
                isDimmed && "opacity-60"
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="text-base leading-none" aria-hidden="true">
                  {seg.icon}
                </span>
                <span className="text-caption font-medium text-ink-black truncate">
                  {seg.name}
                </span>
              </div>

              <div className="flex items-center gap-3 shrink-0 tabular-nums">
                {seg.momDeltaPercent !== null && seg.momDeltaPercent !== 0 && (
                  <span
                    className={cn(
                      "text-[11px] font-semibold px-1.5 py-0.5 rounded",
                      seg.momDeltaPercent > 0
                        ? "bg-alert-red/10 text-alert-red"
                        : "bg-grass-green/10 text-grass-green"
                    )}
                  >
                    {seg.momDeltaPercent > 0 ? "+" : ""}
                    {seg.momDeltaPercent}%
                  </span>
                )}
                <span className="text-micro text-muted-gray w-11 text-right">
                  {seg.sharePercent.toFixed(0)}%
                </span>
                <span className="font-display text-caption font-semibold text-ink-black w-24 text-right">
                  {formatCurrency(seg.spentCents, currency)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
