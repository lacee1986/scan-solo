"use client";

import React, { useState } from "react";
import { formatCurrency, getCurrencyMeta, type CurrencyCode } from "@/lib/currency";
import { convertCents } from "@/lib/fx";
import type { InsightsResponse } from "@/lib/insights";
import { cn } from "@/lib/utils";

interface SpendingHeroChartProps {
  data: InsightsResponse;
}

type ChartMode = "monthly" | "pace";

function formatAxisLabel(cents: number, currency: CurrencyCode): string {
  const major = cents / 100;
  const meta = getCurrencyMeta(currency);
  const compact =
    major >= 1000
      ? meta.decimals === 0
        ? `${Math.round(major / 1000)}k`
        : `${(major / 1000).toFixed(1)}k`
      : `${Math.round(major)}`;

  return meta.symbolPosition === "suffix"
    ? `${compact} ${meta.symbol}`
    : `${meta.symbol}${compact}`;
}

function niceCeiling(maxCents: number): number {
  if (maxCents <= 0) return 10000;
  const padded = maxCents * 1.15;
  const magnitude = Math.pow(10, Math.floor(Math.log10(padded)));
  const normalized = padded / magnitude;
  let step = 10;
  if (normalized <= 1.5) step = 1.5;
  else if (normalized <= 2) step = 2;
  else if (normalized <= 2.5) step = 2.5;
  else if (normalized <= 3) step = 3;
  else if (normalized <= 4) step = 4;
  else if (normalized <= 5) step = 5;
  else if (normalized <= 6) step = 6;
  else if (normalized <= 8) step = 8;
  return Math.ceil(step * magnitude);
}

export function SpendingHeroChart({ data }: SpendingHeroChartProps) {
  const [mode, setMode] = useState<ChartMode>("monthly");
  const [hoveredMonthIdx, setHoveredMonthIdx] = useState<number | null>(null);
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  const { currency, fx, summary, monthlySeries, currentMonthPace } = data;
  const secondaryCurrency: CurrencyCode | null =
    data.secondaryCurrency && data.secondaryCurrency !== currency
      ? data.secondaryCurrency
      : null;

  const latestMonth = monthlySeries[monthlySeries.length - 1];
  const activeMonthIdx =
    hoveredMonthIdx !== null ? hoveredMonthIdx : monthlySeries.length - 1;
  const activeMonth = monthlySeries[activeMonthIdx] ?? latestMonth;

  const currentPaceSpent =
    currentMonthPace.days[currentMonthPace.todayDay - 1]?.currentCumulativeCents ?? 0;
  const activeDayIdx =
    hoveredDayIdx !== null ? hoveredDayIdx : Math.max(0, currentMonthPace.todayDay - 1);
  const activeDay = currentMonthPace.days[activeDayIdx];

  const remainingCents =
    currentMonthPace.budgetCents > 0
      ? currentMonthPace.budgetCents - currentPaceSpent
      : 0;

  return (
    <section className="fam-card p-6 space-y-5">
      {/* Header + Mode Switch */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-heading text-ink-black">
            {mode === "monthly" ? "Monthly spend vs. budget" : `${currentMonthPace.monthLabel} daily pace`}
          </h2>
          <p className="text-micro text-muted-gray mt-0.5">
            {mode === "monthly"
              ? `Confirmed grocery totals across the last ${data.monthsCount} months in ${currency}`
              : `Cumulative spend day by day compared to ${currentMonthPace.previousMonthLabel} and linear budget pace`}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Spending chart view"
          className="inline-flex items-center bg-stone-surface/75 p-1 rounded-full border border-stone-border/60 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "monthly"}
            onClick={() => setMode("monthly")}
            className={cn(
              "px-3.5 py-1.5 rounded-full text-micro font-semibold transition-colors",
              mode === "monthly"
                ? "bg-pure-white text-ink-black shadow-xs"
                : "text-body-brown hover:text-ink-black"
            )}
          >
            Monthly
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "pace"}
            onClick={() => setMode("pace")}
            className={cn(
              "px-3.5 py-1.5 rounded-full text-micro font-semibold transition-colors",
              mode === "pace"
                ? "bg-pure-white text-ink-black shadow-xs"
                : "text-body-brown hover:text-ink-black"
            )}
          >
            This month
          </button>
        </div>
      </div>

      {/* 3-Column Typographic Summary Strip */}
      <div className="grid grid-cols-3 divide-x divide-stone-border/60 py-3 px-4 fam-panel">
        <div className="pr-5">
          <div className="text-micro text-muted-gray">
            {mode === "monthly" ? "Average per active month" : `${currentMonthPace.monthLabel} to date`}
          </div>
          <div className="flex items-baseline gap-2.5 mt-1">
            <span className="font-display text-heading text-ink-black tabular-nums">
              {formatCurrency(
                mode === "monthly" ? summary.avgMonthlySpentCents : currentPaceSpent,
                currency
              )}
            </span>
            {secondaryCurrency && (
              <span className="text-micro text-muted-gray tabular-nums">
                ≈{" "}
                {formatCurrency(
                  convertCents(
                    mode === "monthly" ? summary.avgMonthlySpentCents : currentPaceSpent,
                    currency,
                    secondaryCurrency,
                    fx
                  ),
                  secondaryCurrency
                )}
              </span>
            )}
          </div>
        </div>

        <div className="px-5">
          <div className="text-micro text-muted-gray">Trips &amp; average basket</div>
          <div className="flex items-baseline gap-2.5 mt-1">
            <span className="font-display text-heading text-ink-black tabular-nums">
              {summary.receiptCount} {summary.receiptCount === 1 ? "trip" : "trips"}
            </span>
            <span className="text-micro text-muted-gray tabular-nums">
              {summary.receiptCount > 0
                ? `${formatCurrency(summary.avgBasketCents, currency)} avg`
                : "No trips yet"}
            </span>
          </div>
        </div>

        <div className="pl-5">
          <div className="text-micro text-muted-gray">
            {mode === "monthly" ? "Discounts saved" : "Month budget headroom"}
          </div>
          <div className="flex items-baseline gap-2.5 mt-1">
            {mode === "monthly" ? (
              <>
                <span className="font-display text-heading text-grass-green tabular-nums">
                  {formatCurrency(summary.totalDiscountCents, currency)}
                </span>
                <span className="text-micro text-muted-gray tabular-nums">
                  across {data.monthsCount}m
                </span>
              </>
            ) : currentMonthPace.budgetCents > 0 ? (
              <>
                <span
                  className={cn(
                    "font-display text-heading tabular-nums",
                    remainingCents >= 0 ? "text-grass-green" : "text-alert-red"
                  )}
                >
                  {formatCurrency(Math.abs(remainingCents), currency)}
                </span>
                <span className="text-micro text-muted-gray">
                  {remainingCents >= 0 ? "remaining" : "over budget"}
                </span>
              </>
            ) : (
              <span className="font-display text-heading text-muted-gray">No budget</span>
            )}
          </div>
        </div>
      </div>

      {/* Interactive Readout Strip */}
      <div className="flex items-center justify-between gap-4 min-h-[28px] text-micro">
        {mode === "monthly" && activeMonth ? (
          <div className="flex items-center gap-3 flex-wrap">
            <span className="font-semibold text-ink-black">{activeMonth.label}</span>
            <span className="font-display text-subheading text-ink-black tabular-nums">
              {formatCurrency(activeMonth.spentCents, currency)}
            </span>
            {secondaryCurrency && (
              <span className="text-muted-gray tabular-nums">
                ≈{" "}
                {formatCurrency(
                  convertCents(activeMonth.spentCents, currency, secondaryCurrency, fx),
                  secondaryCurrency
                )}
              </span>
            )}
            <span className="text-muted-gray tabular-nums">
              {activeMonth.receiptCount}{" "}
              {activeMonth.receiptCount === 1 ? "receipt" : "receipts"}
            </span>
            {activeMonth.budgetCents > 0 && (
              <span
                className={cn(
                  "fam-badge tabular-nums",
                  activeMonth.spentCents > activeMonth.budgetCents
                    ? "bg-alert-red/10 text-alert-red"
                    : "bg-grass-green/10 text-grass-green"
                )}
              >
                {activeMonth.spentCents > activeMonth.budgetCents
                  ? `+${formatCurrency(activeMonth.spentCents - activeMonth.budgetCents, currency)} over`
                  : `${formatCurrency(activeMonth.budgetCents - activeMonth.spentCents, currency)} under`}
              </span>
            )}
          </div>
        ) : activeDay ? (
          <div className="flex items-center gap-4 flex-wrap">
            <span className="font-semibold text-ink-black">
              {currentMonthPace.monthLabel} {activeDay.day}
            </span>
            {activeDay.currentCumulativeCents !== null ? (
              <span className="inline-flex items-center gap-1.5 text-ink-black tabular-nums">
                <span className="w-2 h-2 rounded-full bg-ink-black" />
                {currentMonthPace.monthLabel}:{" "}
                <strong className="font-display text-caption">
                  {formatCurrency(activeDay.currentCumulativeCents, currency)}
                </strong>
              </span>
            ) : (
              <span className="text-muted-gray">Upcoming day</span>
            )}
            <span className="inline-flex items-center gap-1.5 text-muted-gray tabular-nums">
              <span className="w-2 h-2 rounded-full bg-slate-400" />
              {currentMonthPace.previousMonthLabel}:{" "}
              {formatCurrency(activeDay.previousCumulativeCents, currency)}
            </span>
            {currentMonthPace.budgetCents > 0 && (
              <span className="inline-flex items-center gap-1.5 text-gold tabular-nums">
                <span className="w-3 border-t-2 border-dashed border-gold" />
                Budget pace: {formatCurrency(activeDay.budgetPaceCents, currency)}
              </span>
            )}
          </div>
        ) : null}

        {/* Quiet legend */}
        <div className="flex items-center gap-4 text-muted-gray shrink-0">
          {mode === "monthly" ? (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-ink-black" />
                Current month
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-300" />
                Prior months
              </span>
              {summary.currentMonthBudgetCents > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 border-t-2 border-dashed border-gold" />
                  Budget
                </span>
              )}
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-ink-black rounded-full" />
                {currentMonthPace.monthLabel}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-slate-400 rounded-full" />
                {currentMonthPace.previousMonthLabel}
              </span>
            </>
          )}
        </div>
      </div>

      {/* SVG Canvas */}
      {mode === "monthly" ? (
        <MonthlyBarSvg
          series={monthlySeries}
          currency={currency}
          activeIdx={activeMonthIdx}
          onSelectIdx={setHoveredMonthIdx}
        />
      ) : (
        <DailyPaceSvg
          pace={currentMonthPace}
          currency={currency}
          activeIdx={activeDayIdx}
          onSelectIdx={setHoveredDayIdx}
        />
      )}
    </section>
  );
}

function MonthlyBarSvg({
  series,
  currency,
  activeIdx,
  onSelectIdx,
}: {
  series: InsightsResponse["monthlySeries"];
  currency: CurrencyCode;
  activeIdx: number;
  onSelectIdx: (idx: number | null) => void;
}) {
  const width = 820;
  const height = 260;
  const padLeft = 64;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 34;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const maxRaw = Math.max(
    1,
    ...series.map((m) => Math.max(m.spentCents, m.budgetCents))
  );
  const yMax = niceCeiling(maxRaw);

  const yFor = (cents: number) =>
    padTop + chartH - (Math.max(0, cents) / yMax) * chartH;

  const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMax * t));
  const colStep = chartW / Math.max(1, series.length);
  const barWidth = Math.min(44, Math.max(18, colStep * 0.54));

  const latestBudget = series[series.length - 1]?.budgetCents ?? 0;
  const hasUniformBudget =
    latestBudget > 0 && series.every((m) => m.budgetCents === latestBudget);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto select-none overflow-visible"
      onMouseLeave={() => onSelectIdx(null)}
    >
      {/* Horizontal gridlines */}
      {gridTicks.map((tick) => {
        const y = yFor(tick);
        return (
          <g key={tick}>
            <line
              x1={padLeft}
              y1={y}
              x2={width - padRight}
              y2={y}
              stroke="#e7e2d6"
              strokeWidth="1"
            />
            <text
              x={padLeft - 10}
              y={y + 4}
              textAnchor="end"
              fill="#64748b"
              fontSize="11"
              className="tabular-nums"
            >
              {formatAxisLabel(tick, currency)}
            </text>
          </g>
        );
      })}

      {/* Bars */}
      {series.map((point, idx) => {
        const centerX = padLeft + colStep * idx + colStep / 2;
        const barX = centerX - barWidth / 2;
        const barY = yFor(point.spentCents);
        const barH = Math.max(point.spentCents > 0 ? 4 : 0, padTop + chartH - barY);
        const isCurrent = idx === series.length - 1;
        const isActive = idx === activeIdx;
        const isOver = point.budgetCents > 0 && point.spentCents > point.budgetCents;

        const fill = isCurrent
          ? isOver
            ? "#dc2626"
            : "#0f172a"
          : isActive
            ? "#475569"
            : "#cbd5e1";

        return (
          <g
            key={point.month}
            tabIndex={0}
            role="button"
            aria-label={`${point.label}: ${formatCurrency(point.spentCents, currency)}`}
            className="cursor-pointer focus:outline-none"
            onMouseEnter={() => onSelectIdx(idx)}
            onFocus={() => onSelectIdx(idx)}
          >
            {/* Full-height invisible hit column */}
            <rect
              x={padLeft + colStep * idx}
              y={padTop}
              width={colStep}
              height={chartH + padBottom}
              fill="transparent"
            />

            {isActive && (
              <rect
                x={barX - 4}
                y={padTop}
                width={barWidth + 8}
                height={chartH}
                rx={8}
                fill="#f9f8f5"
              />
            )}

            {barH > 0 && (
              <rect
                x={barX}
                y={barY}
                width={barWidth}
                height={barH}
                rx={6}
                fill={fill}
                className="transition-colors duration-150"
              />
            )}

            {/* Per-month budget tick when budgets varied across months */}
            {!hasUniformBudget && point.budgetCents > 0 && (
              <line
                x1={barX - 3}
                y1={yFor(point.budgetCents)}
                x2={barX + barWidth + 3}
                y2={yFor(point.budgetCents)}
                stroke="#d97706"
                strokeWidth="2"
                strokeDasharray="3 2"
              />
            )}

            <text
              x={centerX}
              y={height - 10}
              textAnchor="middle"
              fill={isCurrent || isActive ? "#0f172a" : "#64748b"}
              fontSize="11"
              fontWeight={isCurrent || isActive ? "600" : "500"}
            >
              {point.label}
            </text>
          </g>
        );
      })}

      {/* Uniform horizontal dashed budget line */}
      {hasUniformBudget && (
        <g pointerEvents="none">
          <line
            x1={padLeft}
            y1={yFor(latestBudget)}
            x2={width - padRight}
            y2={yFor(latestBudget)}
            stroke="#d97706"
            strokeWidth="1.75"
            strokeDasharray="5 4"
          />
          <rect
            x={width - padRight - 106}
            y={yFor(latestBudget) - 20}
            width={106}
            height={17}
            rx={4}
            fill="#ffffff"
            fillOpacity="0.92"
          />
          <text
            x={width - padRight - 4}
            y={yFor(latestBudget) - 8}
            textAnchor="end"
            fill="#d97706"
            fontSize="11"
            fontWeight="600"
            className="tabular-nums"
          >
            Budget {formatAxisLabel(latestBudget, currency)}
          </text>
        </g>
      )}
    </svg>
  );
}

function DailyPaceSvg({
  pace,
  currency,
  activeIdx,
  onSelectIdx,
}: {
  pace: InsightsResponse["currentMonthPace"];
  currency: CurrencyCode;
  activeIdx: number;
  onSelectIdx: (idx: number | null) => void;
}) {
  const width = 820;
  const height = 260;
  const padLeft = 64;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 34;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const maxRaw = Math.max(
    1,
    pace.budgetCents,
    ...pace.days.map((d) =>
      Math.max(d.currentCumulativeCents ?? 0, d.previousCumulativeCents)
    )
  );
  const yMax = niceCeiling(maxRaw);

  const xForDay = (day: number) =>
    padLeft + ((day - 1) / Math.max(1, pace.daysInMonth - 1)) * chartW;
  const yFor = (cents: number) =>
    padTop + chartH - (Math.max(0, cents) / yMax) * chartH;

  const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMax * t));

  const prevPath = pace.days
    .map((d, i) => `${i === 0 ? "M" : "L"} ${xForDay(d.day)},${yFor(d.previousCumulativeCents)}`)
    .join(" ");

  const currentDays = pace.days.filter(
    (d): d is typeof d & { currentCumulativeCents: number } =>
      d.currentCumulativeCents !== null
  );

  const currentPath = currentDays
    .map((d, i) => `${i === 0 ? "M" : "L"} ${xForDay(d.day)},${yFor(d.currentCumulativeCents)}`)
    .join(" ");

  const currentArea =
    currentDays.length > 0
      ? `${currentPath} L ${xForDay(currentDays[currentDays.length - 1].day)},${padTop + chartH} L ${xForDay(currentDays[0].day)},${padTop + chartH} Z`
      : "";

  const activeDay = pace.days[activeIdx];
  const dayMarkers = [1, 5, 10, 15, 20, 25, pace.daysInMonth].filter(
    (d, i, arr) => d <= pace.daysInMonth && arr.indexOf(d) === i
  );
  const colStep = chartW / Math.max(1, pace.daysInMonth);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto select-none overflow-visible"
      onMouseLeave={() => onSelectIdx(null)}
    >
      <defs>
        <linearGradient id="insightsPaceGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0f172a" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#0f172a" stopOpacity="0.0" />
        </linearGradient>
      </defs>

      {/* Gridlines */}
      {gridTicks.map((tick) => {
        const y = yFor(tick);
        return (
          <g key={tick}>
            <line
              x1={padLeft}
              y1={y}
              x2={width - padRight}
              y2={y}
              stroke="#e7e2d6"
              strokeWidth="1"
            />
            <text
              x={padLeft - 10}
              y={y + 4}
              textAnchor="end"
              fill="#64748b"
              fontSize="11"
              className="tabular-nums"
            >
              {formatAxisLabel(tick, currency)}
            </text>
          </g>
        );
      })}

      {/* X-axis day ticks */}
      {dayMarkers.map((d) => (
        <text
          key={d}
          x={xForDay(d)}
          y={height - 10}
          textAnchor="middle"
          fill="#64748b"
          fontSize="11"
          className="tabular-nums"
        >
          {d}
        </text>
      ))}

      {/* Linear budget pace diagonal */}
      {pace.budgetCents > 0 && (
        <line
          x1={xForDay(1)}
          y1={yFor(pace.days[0]?.budgetPaceCents ?? 0)}
          x2={xForDay(pace.daysInMonth)}
          y2={yFor(pace.budgetCents)}
          stroke="#d97706"
          strokeWidth="1.75"
          strokeDasharray="5 4"
        />
      )}

      {/* Previous month curve */}
      <path
        d={prevPath}
        fill="none"
        stroke="#94a3b8"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Current month area & curve */}
      {currentArea && <path d={currentArea} fill="url(#insightsPaceGrad)" />}
      {currentPath && (
        <path
          d={currentPath}
          fill="none"
          stroke="#0f172a"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Active crosshair & marker dots */}
      {activeDay && (
        <g pointerEvents="none">
          <line
            x1={xForDay(activeDay.day)}
            y1={padTop}
            x2={xForDay(activeDay.day)}
            y2={padTop + chartH}
            stroke="#cbd5e1"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <circle
            cx={xForDay(activeDay.day)}
            cy={yFor(activeDay.previousCumulativeCents)}
            r={3.5}
            fill="#94a3b8"
            stroke="#ffffff"
            strokeWidth="1.5"
          />
          {activeDay.currentCumulativeCents !== null && (
            <circle
              cx={xForDay(activeDay.day)}
              cy={yFor(activeDay.currentCumulativeCents)}
              r={5}
              fill="#0f172a"
              stroke="#ffffff"
              strokeWidth="2"
            />
          )}
        </g>
      )}

      {/* Day hover hit columns */}
      {pace.days.map((d, idx) => (
        <rect
          key={d.day}
          x={xForDay(d.day) - colStep / 2}
          y={padTop}
          width={colStep}
          height={chartH + padBottom}
          fill="transparent"
          className="cursor-pointer focus:outline-none"
          tabIndex={0}
          aria-label={`Day ${d.day}`}
          onMouseEnter={() => onSelectIdx(idx)}
          onFocus={() => onSelectIdx(idx)}
        />
      ))}
    </svg>
  );
}
