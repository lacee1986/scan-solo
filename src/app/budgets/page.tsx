"use client";

import React, { useEffect, useState } from "react";
import { formatCurrency, getCurrencyMeta, toCurrencyCode, type CurrencyCode } from "@/lib/currency";
import { formatLocalMonth } from "@/lib/dates";
import { Save, Check, BarChart2, TrendingUp, PieChart, Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ToastProvider";

function formatMonthName(monthStr: string): string {
  const [y, m] = monthStr.split("-").map(Number);
  if (!y || !m) return monthStr;
  const date = new Date(y, m - 1, 1);
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function getPrevMonth(monthStr: string): string {
  const [y, m] = monthStr.split("-").map(Number);
  const date = new Date(y, m - 2, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function getNextMonth(monthStr: string): string {
  const [y, m] = monthStr.split("-").map(Number);
  const date = new Date(y, m, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

interface CategoryBreakdown {
  categoryId: string;
  categoryName: string;
  icon: string;
  budgetAmountCents: number;
  spentCents: number;
}

export default function BudgetsPage() {
  const { showToast } = useToast();
  const [month, setMonth] = useState(() => formatLocalMonth());
  const [overallBudget, setOverallBudget] = useState<number>(0);
  const [overallSpent, setOverallSpent] = useState<number>(0);
  const [categories, setCategories] = useState<CategoryBreakdown[]>([]);
  const [currency, setCurrency] = useState<CurrencyCode>("EUR");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const currencyMeta = getCurrencyMeta(currency);
  const currencyLabel = currencyMeta.symbol;

  useEffect(() => {
    let cancelled = false;

    fetch(`/api/budgets?month=${month}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        setOverallBudget(data.overallBudgetCents || 0);
        setOverallSpent(data.overallSpentCents || 0);
        setCurrency(toCurrencyCode(data.currency));
        setCategories(data.categoryBreakdown || []);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [month, reloadKey]);

  const handleCategoryBudgetChange = (catId: string, amount: number) => {
    const cents = Math.round(amount * 100);
    setCategories((prev) =>
      prev.map((c) => (c.categoryId === catId ? { ...c, budgetAmountCents: cents } : c))
    );
  };

  const handleSaveBudgets = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/budgets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month,
          overallBudgetCents: overallBudget,
          categories: categories.map((c) => ({
            categoryId: c.categoryId,
            amountCents: c.budgetAmountCents,
          })),
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Saving budgets failed (HTTP ${res.status}).`);
      }

      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 2000);
      showToast("Budgets saved");

      // Re-read so the screen shows what was actually persisted.
      setReloadKey((key) => key + 1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to save budgets", "error");
    } finally {
      setSaving(false);
    }
  };

  // Date and burn-rate pacing math
  const year = parseInt(month.split("-")[0]) || new Date().getFullYear();
  const monthIdx = (parseInt(month.split("-")[1]) || 1) - 1;
  const totalDaysInMonth = new Date(year, monthIdx + 1, 0).getDate();

  const now = new Date();
  let daysPassed = totalDaysInMonth;
  if (year === now.getFullYear() && monthIdx === now.getMonth()) {
    daysPassed = Math.max(1, now.getDate());
  }

  const dailySpentAvg = Math.round(overallSpent / daysPassed);
  const projectedMonthSpent = Math.round(dailySpentAvg * totalDaysInMonth);
  const overallPercent = overallBudget > 0 ? Math.round((overallSpent / overallBudget) * 100) : 0;

  const saveButton = (
    <button
      type="button"
      onClick={handleSaveBudgets}
      disabled={saving}
      className="fam-pill-dark w-full py-3.5 text-caption flex items-center justify-center space-x-2 active-scale"
    >
      {savedSuccess ? (
        <>
          <Check className="w-5 h-5" />
          <span>Budgets saved</span>
        </>
      ) : (
        <>
          <Save className="w-4 h-4" />
          <span>Save budget settings</span>
        </>
      )}
    </button>
  );

  return (
    <div className="space-y-5 fam-fade-in">
      <div className="pt-2 lg:pt-0">
        <h2 className="font-display text-heading-lg text-ink-black">Budgets</h2>
        <p className="text-caption text-body-brown mt-1">Monthly spending targets &amp; trends</p>
      </div>

      <div className="space-y-5 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
        {/* Left Column: Month Navigator + Overall Status + Desktop Save */}
        <div className="space-y-5 lg:col-span-5 lg:sticky lg:top-8">
          {/* Month Navigator Bar */}
          <div className="fam-panel p-1.5 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setMonth(getPrevMonth(month));
              }}
              aria-label="Previous month"
              className="p-2 rounded-xl text-ink-black hover:bg-stone-surface active:scale-95 transition-all flex items-center justify-center"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <label className="relative flex items-center gap-2 px-3 py-1.5 rounded-xl hover:bg-stone-surface cursor-pointer transition-colors group">
              <Calendar className="w-4 h-4 text-muted-gray group-hover:text-ink-black transition-colors" />
              <span className="font-semibold text-caption text-ink-black tracking-tight select-none">
                {formatMonthName(month)}
              </span>
              <input
                type="month"
                value={month}
                onChange={(e) => {
                  if (e.target.value) {
                    setLoading(true);
                    setMonth(e.target.value);
                  }
                }}
                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
              />
            </label>

            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setMonth(getNextMonth(month));
              }}
              aria-label="Next month"
              className="p-2 rounded-xl text-ink-black hover:bg-stone-surface active:scale-95 transition-all flex items-center justify-center"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {loading ? (
            <div className="fam-card p-5 h-64 animate-pulse" />
          ) : (
            <>
              {/* Overall Spend vs Target Card with Progress Bar & Daily Pace */}
              <div className="fam-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="fam-eyebrow flex items-center space-x-1.5">
                    <PieChart className="w-4 h-4 text-ink-black" />
                    <span>Monthly Budget Status</span>
                  </span>
                  {overallBudget > 0 && (
                    <span
                      className={cn(
                        "text-micro font-semibold px-2.5 py-0.5 rounded-full tabular-nums",
                        overallPercent > 90
                          ? "bg-alert-red/15 text-alert-red"
                          : overallPercent > 75
                            ? "bg-honey/25 text-gold"
                            : "bg-grass-green/15 text-grass-green"
                      )}
                    >
                      {overallPercent}% Used
                    </span>
                  )}
                </div>

                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-display text-heading-lg text-ink-black tabular-nums">
                      {formatCurrency(overallSpent, currency)}
                    </span>
                    {overallBudget > 0 && (
                      <span className="text-caption text-body-brown tabular-nums">
                        target {formatCurrency(overallBudget, currency)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Visual Gauge Progress Bar */}
                {overallBudget > 0 && (
                  <div className="space-y-2">
                    <div className="fam-track w-full h-3 rounded-full overflow-hidden bg-stone-surface p-0.5 relative">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          overallPercent > 90
                            ? "bg-alert-red"
                            : overallPercent > 75
                              ? "bg-sun-yellow"
                              : "bg-ink-black"
                        }`}
                        style={{ width: `${Math.min(100, overallPercent)}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-micro text-body-brown tabular-nums">
                      <span className="text-grass-green font-medium">
                        {formatCurrency(Math.max(0, overallBudget - overallSpent), currency)} remaining
                      </span>
                      <span>
                        Day {daysPassed} of {totalDaysInMonth}
                      </span>
                    </div>
                  </div>
                )}

                {/* Daily Burn Rate & Pacing Grid */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-stone-surface">
                  <div className="bg-stone-surface/60 p-2.5 rounded-card">
                    <span className="text-[11px] text-muted-gray block">Daily Average</span>
                    <span className="text-caption font-semibold text-ink-black tabular-nums">
                      {formatCurrency(dailySpentAvg, currency)}/day
                    </span>
                  </div>
                  <div className="bg-stone-surface/60 p-2.5 rounded-card">
                    <span className="text-[11px] text-muted-gray flex items-center space-x-1">
                      <TrendingUp className="w-3 h-3 text-muted-gray" />
                      <span>Projected Month Total</span>
                    </span>
                    <span className="text-caption font-semibold text-ink-black tabular-nums">
                      ~{formatCurrency(projectedMonthSpent, currency)}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-stone-surface">
                  <label className="fam-label block mb-1">
                    Overall Target Amount ({currencyLabel})
                  </label>
                  <input
                    type="number"
                    step={currencyMeta.budgetStep}
                    value={overallBudget > 0 ? (overallBudget / 100).toString() : ""}
                    onChange={(e) =>
                      setOverallBudget(Math.round(parseFloat(e.target.value || "0") * 100))
                    }
                    placeholder={`Set total budget e.g. ${currencyMeta.exampleBudget}`}
                    className="fam-input w-full px-3 py-2 text-micro font-medium text-ink-black tabular-nums"
                  />
                </div>
              </div>

              <div className="hidden lg:block">{saveButton}</div>
            </>
          )}
        </div>

        {/* Right Column: Category Breakdown + Target Editors */}
        <div className="space-y-5 lg:col-span-7">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="fam-card p-4 h-28 animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              {/* Category Spend Graph / Visual Bar Breakdown */}
              {categories.some((c) => c.spentCents > 0 || c.budgetAmountCents > 0) && (
                <div className="fam-card p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="fam-eyebrow flex items-center space-x-1.5">
                      <BarChart2 className="w-4 h-4 text-ink-black" />
                      <span>Category Spending Breakdown</span>
                    </h3>
                    <span className="text-micro text-muted-gray">Relative share</span>
                  </div>

                  <div className="space-y-3 pt-1">
                    {categories
                      .filter((c) => c.spentCents > 0 || c.budgetAmountCents > 0)
                      .sort((a, b) => b.spentCents - a.spentCents)
                      .map((cat) => {
                        const maxVal = Math.max(
                          overallSpent,
                          ...categories.map((c) => Math.max(c.spentCents, c.budgetAmountCents)),
                          1
                        );
                        const spentWidth = Math.min(100, Math.round((cat.spentCents / maxVal) * 100));
                        const budgetWidth =
                          cat.budgetAmountCents > 0
                            ? Math.min(100, Math.round((cat.budgetAmountCents / maxVal) * 100))
                            : 0;
                        const catPercent =
                          cat.budgetAmountCents > 0
                            ? Math.round((cat.spentCents / cat.budgetAmountCents) * 100)
                            : null;

                        return (
                          <div key={cat.categoryId} className="space-y-1.5">
                            <div className="flex items-center justify-between text-micro">
                              <div className="flex items-center space-x-2 truncate pr-2">
                                <span className="text-lg">{cat.icon}</span>
                                <span className="font-semibold text-heading-charcoal truncate">
                                  {cat.categoryName}
                                </span>
                              </div>
                              <div className="text-right shrink-0 tabular-nums">
                                <span className="font-semibold text-ink-black">
                                  {formatCurrency(cat.spentCents, currency)}
                                </span>
                                {catPercent !== null && (
                                  <span
                                    className={cn(
                                      "ml-1.5 text-[10px] font-medium px-1.5 py-0.5 rounded-badge",
                                      catPercent > 90
                                        ? "bg-alert-red/15 text-alert-red"
                                        : catPercent > 75
                                          ? "bg-honey/25 text-gold"
                                          : "bg-stone-surface text-muted-gray"
                                    )}
                                  >
                                    {catPercent}%
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Dual Bar: Spent Bar with Budget Target Indicator Line */}
                            <div className="relative w-full h-3 bg-stone-surface rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  catPercent && catPercent > 90
                                    ? "bg-alert-red"
                                    : catPercent && catPercent > 75
                                      ? "bg-sun-yellow"
                                      : "bg-ink-black"
                                }`}
                                style={{ width: `${spentWidth}%` }}
                              />
                              {budgetWidth > 0 && (
                                <div
                                  className="absolute top-0 bottom-0 w-0.5 bg-muted-gray/70 z-10"
                                  style={{ left: `${budgetWidth}%` }}
                                  title={`Target: ${formatCurrency(cat.budgetAmountCents, currency)}`}
                                />
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Individual Category Target Editors */}
              <div className="space-y-2">
                <h3 className="fam-eyebrow px-1">Category Target Settings</h3>

                <div className="space-y-2 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
                  {categories.map((cat) => {
                    const spent = cat.spentCents;
                    const budget = cat.budgetAmountCents;
                    const percent =
                      budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0;

                    return (
                      <div key={cat.categoryId} className="fam-card p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center space-x-2.5 min-w-0">
                            <span className="text-2xl shrink-0">{cat.icon}</span>
                            <h4 className="text-caption font-semibold text-heading-charcoal truncate">
                              {cat.categoryName}
                            </h4>
                          </div>

                          <div className="text-right shrink-0 tabular-nums">
                            <span className="font-display text-subheading text-ink-black">
                              {formatCurrency(spent, currency)}
                            </span>
                            {budget > 0 && (
                              <span className="text-micro text-muted-gray block">
                                of {formatCurrency(budget, currency)}
                              </span>
                            )}
                          </div>
                        </div>

                        {budget > 0 && (
                          <div className="fam-track w-full h-2 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                percent > 90
                                  ? "bg-alert-red"
                                  : percent > 75
                                    ? "bg-sun-yellow"
                                    : "bg-ink-black"
                              }`}
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                        )}

                        <div className="flex items-center space-x-2">
                          <label className="fam-label shrink-0">Target ({currencyLabel})</label>
                          <input
                            type="number"
                            step={currencyMeta.categoryBudgetStep}
                            value={budget > 0 ? (budget / 100).toString() : ""}
                            onChange={(e) =>
                              handleCategoryBudgetChange(
                                cat.categoryId,
                                parseFloat(e.target.value || "0")
                              )
                            }
                            placeholder="Optional"
                            className="fam-input w-full px-3 py-2 text-micro tabular-nums"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="lg:hidden pt-1 pb-8">{saveButton}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
