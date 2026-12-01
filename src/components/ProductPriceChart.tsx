"use client";

import React, { useState } from "react";
import { formatCurrency, type CurrencyCode } from "@/lib/currency";
import { convertCents, DEFAULT_FX_RATES, type FxRates } from "@/lib/fx";
import { formatStoreName } from "@/lib/store-names";
import type { HistoryLog } from "./ProductHistoryModal";

interface ProductPriceChartProps {
  history: HistoryLog[];
  baseCurrency?: CurrencyCode;
  fx?: FxRates;
}

export function ProductPriceChart({
  history,
  baseCurrency = "EUR",
  fx = DEFAULT_FX_RATES,
}: ProductPriceChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  // History is passed newest-first; chronological order is oldest-first
  const chronological = [...history].reverse();

  if (chronological.length < 2) {
    return null;
  }

  const isMixedCurrency = new Set(chronological.map((h) => h.currency)).size > 1;
  const displayCurrency: CurrencyCode = isMixedCurrency ? baseCurrency : chronological[0].currency;
  const plotPrices = chronological.map((h) =>
    isMixedCurrency ? convertCents(h.unitPriceCents, h.currency, baseCurrency, fx) : h.unitPriceCents
  );
  const minPrice = Math.min(...plotPrices);
  const maxPrice = Math.max(...plotPrices);
  const priceRange = Math.max(1, maxPrice - minPrice);

  const width = 360;
  const height = 120;
  const padX = 24;
  const padTop = 16;
  const padBottom = 24;
  const chartW = width - padX * 2;
  const chartH = height - padTop - padBottom;

  const points = chronological.map((item, idx) => {
    const x = padX + (idx / (chronological.length - 1)) * chartW;
    // Normalize y: minPrice at bottom, maxPrice at top
    const plotPrice = plotPrices[idx];
    const normalized = maxPrice === minPrice ? 0.5 : (plotPrice - minPrice) / priceRange;
    const y = padTop + chartH - normalized * chartH;
    return { x, y, item, plotPrice, idx };
  });

  const pathD = points.reduce((acc, pt, i) => {
    return i === 0 ? `M ${pt.x},${pt.y}` : `${acc} L ${pt.x},${pt.y}`;
  }, "");

  // Area under the curve
  const areaD = `${pathD} L ${points[points.length - 1].x},${padTop + chartH} L ${points[0].x},${padTop + chartH} Z`;

  const selectedPoint = selectedIdx !== null ? points[selectedIdx] : points[points.length - 1];

  return (
    <div className="fam-panel p-3.5 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="fam-eyebrow">Price Trend Over Time</span>
        <div className="flex items-center space-x-2 text-micro tabular-nums">
          <span className="text-grass-green font-semibold">
            Low: {formatCurrency(minPrice, displayCurrency)}
          </span>
          {maxPrice !== minPrice && (
            <span className="text-body-brown">
              High: {formatCurrency(maxPrice, displayCurrency)}
            </span>
          )}
        </div>
      </div>

      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto overflow-visible select-none"
        >
          <defs>
            <linearGradient id="priceGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f172a" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#0f172a" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Reference baseline */}
          <line
            x1={padX}
            y1={padTop + chartH}
            x2={width - padX}
            y2={padTop + chartH}
            stroke="#d8cfbe"
            strokeDasharray="3 3"
            strokeWidth="1"
          />

          {/* Gradient area */}
          <path d={areaD} fill="url(#priceGradient)" />

          {/* Price line */}
          <path
            d={pathD}
            fill="none"
            stroke="#0f172a"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Data Points */}
          {points.map((pt) => {
            const isSelected = selectedPoint?.idx === pt.idx;
            const isMin = pt.plotPrice === minPrice && minPrice !== maxPrice;
            const isLatest = pt.idx === points.length - 1;

            return (
              <g
                key={pt.idx}
                className="cursor-pointer transition-transform"
                onClick={() => setSelectedIdx(pt.idx)}
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 6 : isMin || isLatest ? 4.5 : 3.5}
                  fill={isMin ? "#059669" : isSelected ? "#0284c7" : "#0f172a"}
                  stroke="#ffffff"
                  strokeWidth="2"
                  className="transition-all"
                />
              </g>
            );
          })}
        </svg>

        {/* Selected data point tooltip badge */}
        {selectedPoint && (
          <div className="flex items-center justify-between text-micro pt-1 border-t border-stone-border/20 mt-1">
            <span className="text-body-brown">
              {selectedPoint.item.purchasedAt || "Recent"} •{" "}
              <strong className="text-ink-black">{formatStoreName(selectedPoint.item.store) || "Supermarket"}</strong>
            </span>
            <span className="font-display font-semibold text-ink-black tabular-nums">
              {formatCurrency(selectedPoint.item.unitPriceCents, selectedPoint.item.currency)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
