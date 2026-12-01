"use client";

import React from "react";
import { formatCurrency, type CurrencyCode } from "@/lib/currency";
import type { InsightsResponse } from "@/lib/insights";
import { cn } from "@/lib/utils";

interface BasketInflationCardProps {
  inflation: InsightsResponse["inflation"];
  currency: CurrencyCode;
}

export function BasketInflationCard({
  inflation,
  currency,
}: BasketInflationCardProps) {
  if (inflation.trackedProductCount === 0 || inflation.overallChangePercent === null) {
    return (
      <section className="fam-card p-6 flex items-center justify-between gap-6">
        <div>
          <h3 className="font-display text-subheading text-ink-black">
            Your basket inflation
          </h3>
          <p className="text-caption text-muted-gray mt-1">
            Scan repeat staples across at least two different months in this window to track how store prices are shifting for your household.
          </p>
        </div>
        <span className="text-micro text-muted-gray shrink-0">
          Needs 2+ months of repeat items
        </span>
      </section>
    );
  }

  const overall = inflation.overallChangePercent;
  const overallSign = overall > 0 ? "+" : "";
  const overallColor =
    overall > 0
      ? "text-alert-red"
      : overall < 0
        ? "text-grass-green"
        : "text-ink-black";

  return (
    <section className="fam-card p-6">
      <div className="grid grid-cols-12 gap-8 items-center">
        {/* Left: Household CPI Headline + Mini Trend Line */}
        <div className="col-span-5 space-y-4">
          <div>
            <h3 className="font-display text-subheading text-ink-black">
              Your basket inflation
            </h3>
            <p className="text-micro text-muted-gray mt-0.5">
              Average unit-price shift across {inflation.trackedProductCount} repeat{" "}
              {inflation.trackedProductCount === 1 ? "staple" : "staples"}
            </p>
          </div>

          <div className="flex items-baseline gap-3">
            <span className={cn("font-display text-heading-lg tabular-nums", overallColor)}>
              {overallSign}
              {overall.toFixed(1)}%
            </span>
            <span className="text-micro text-muted-gray">
              earliest vs. latest month
            </span>
          </div>

          {inflation.monthlyIndex.length >= 2 && (
            <InflationIndexSvg points={inflation.monthlyIndex} />
          )}
        </div>

        {/* Right: Biggest Risers & Price Drops */}
        <div className="col-span-7 grid grid-cols-2 gap-6 border-l border-stone-border/50 pl-8">
          <div className="space-y-3">
            <div className="text-micro font-semibold text-heading-charcoal">
              Biggest risers
            </div>
            {inflation.risers.length === 0 ? (
              <p className="text-micro text-muted-gray py-2">
                No staples rose in price over this window.
              </p>
            ) : (
              <div className="space-y-2.5">
                {inflation.risers.map((item) => (
                  <div
                    key={item.productId}
                    className="fam-panel px-3 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-base leading-none" aria-hidden="true">
                        {item.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="text-micro font-semibold text-ink-black truncate">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-muted-gray tabular-nums">
                          {formatCurrency(item.earliestCents, currency)} →{" "}
                          {formatCurrency(item.latestCents, currency)}
                        </div>
                      </div>
                    </div>
                    <span className="fam-badge bg-alert-red/10 text-alert-red tabular-nums shrink-0">
                      +{item.changePercent.toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div className="text-micro font-semibold text-heading-charcoal">
              Price drops
            </div>
            {inflation.drops.length === 0 ? (
              <p className="text-micro text-muted-gray py-2">
                No staples dropped in price over this window.
              </p>
            ) : (
              <div className="space-y-2.5">
                {inflation.drops.map((item) => (
                  <div
                    key={item.productId}
                    className="fam-panel px-3 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-base leading-none" aria-hidden="true">
                        {item.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="text-micro font-semibold text-ink-black truncate">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-muted-gray tabular-nums">
                          {formatCurrency(item.earliestCents, currency)} →{" "}
                          {formatCurrency(item.latestCents, currency)}
                        </div>
                      </div>
                    </div>
                    <span className="fam-badge bg-grass-green/10 text-grass-green tabular-nums shrink-0">
                      {item.changePercent.toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function InflationIndexSvg({
  points,
}: {
  points: InsightsResponse["inflation"]["monthlyIndex"];
}) {
  const width = 360;
  const height = 100;
  const padX = 20;
  const padTop = 14;
  const padBottom = 22;
  const chartW = width - padX * 2;
  const chartH = height - padTop - padBottom;

  const values = points.map((p) => p.index);
  const minVal = Math.min(98, ...values);
  const maxVal = Math.max(102, ...values);
  const span = Math.max(2, maxVal - minVal);

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? padX + chartW / 2
        : padX + (idx / (points.length - 1)) * chartW;
    const y = padTop + chartH - ((p.index - minVal) / span) * chartH;
    return { x, y, point: p };
  });

  const baselineY = padTop + chartH - ((100 - minVal) / span) * chartH;
  const pathD = coords
    .map((c, i) => `${i === 0 ? "M" : "L"} ${c.x},${c.y}`)
    .join(" ");

  return (
    <div className="fam-panel px-3 py-2.5">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto select-none overflow-visible">
        <line
          x1={padX}
          y1={baselineY}
          x2={width - padX}
          y2={baselineY}
          stroke="#d8cfbe"
          strokeDasharray="3 3"
          strokeWidth="1"
        />
        <text
          x={padX - 4}
          y={baselineY + 3}
          textAnchor="end"
          fill="#64748b"
          fontSize="9"
          className="tabular-nums"
        >
          100
        </text>

        <path
          d={pathD}
          fill="none"
          stroke="#0f172a"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {coords.map((c) => (
          <g key={c.point.month}>
            <circle
              cx={c.x}
              cy={c.y}
              r={3.5}
              fill={c.point.index > 100 ? "#dc2626" : c.point.index < 100 ? "#059669" : "#0f172a"}
              stroke="#ffffff"
              strokeWidth="1.5"
            />
            <text
              x={c.x}
              y={height - 4}
              textAnchor="middle"
              fill="#64748b"
              fontSize="10"
            >
              {c.point.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
