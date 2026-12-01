"use client";

import React, { useEffect, useState } from "react";
import { formatCurrency, type CurrencyCode } from "@/lib/currency";
import { convertCents, type FxRates } from "@/lib/fx";
import { ChevronRight } from "lucide-react";
import Link from "next/link";

interface BudgetData {
  month: string;
  currency: CurrencyCode;
  secondaryCurrency?: CurrencyCode | null;
  fx: FxRates;
  overallBudgetCents: number;
  overallSpentCents: number;
}

export function SpendSummary() {
  const [data, setData] = useState<BudgetData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/budgets", { cache: "no-store" })
      .then((res) => res.json())
      .then((res) => {
        setData(res);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="fam-card p-6 h-40 lg:h-full flex items-center justify-center animate-pulse">
        <span className="text-micro text-muted-gray">Loading spending summary…</span>
      </div>
    );
  }

  const spent = data?.overallSpentCents || 0;
  const budget = data?.overallBudgetCents || 0;
  const percent = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0;
  const currency: CurrencyCode = data?.currency ?? "EUR";
  const secondaryCurrency: CurrencyCode | null =
    data?.secondaryCurrency && data.secondaryCurrency !== currency
      ? data.secondaryCurrency
      : null;

  return (
    <div className="fam-card p-6 space-y-5 lg:h-full lg:flex lg:flex-col lg:justify-between">
      <div className="flex items-center justify-between">
        <span className="fam-eyebrow">Monthly spend</span>
        <Link
          href="/budgets"
          className="text-micro font-semibold text-link-blue flex items-center space-x-0.5"
        >
          <span>Budgets</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      <div>
        <h2 className="font-display text-heading-lg text-ink-black tabular-nums">
          {formatCurrency(spent, currency)}
        </h2>
        <div className="flex items-baseline justify-between mt-1.5">
          {secondaryCurrency && data?.fx && (
            <p className="text-caption text-muted-gray tabular-nums">
              ≈{" "}
              {formatCurrency(
                convertCents(spent, currency, secondaryCurrency, data.fx),
                secondaryCurrency
              )}
            </p>
          )}
          {budget > 0 ? (
            <span className="text-caption text-body-brown tabular-nums">
              of {formatCurrency(budget, currency)}
            </span>
          ) : (
            <span className="text-caption text-muted-gray">No budget set</span>
          )}
        </div>
      </div>

      {budget > 0 && (
        <div className="space-y-2.5">
          <div className="fam-track w-full h-2 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                percent > 90 ? "bg-alert-red" : percent > 75 ? "bg-honey" : "bg-ink-black"
              }`}
              style={{ width: `${percent}%` }}
            />
          </div>
          <div className="flex justify-between items-center text-micro text-body-brown tabular-nums">
            <span>{percent}% used</span>
            <span className="text-grass-green font-medium">
              {formatCurrency(Math.max(0, budget - spent), currency)} left
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
