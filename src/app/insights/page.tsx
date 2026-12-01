"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Monitor } from "lucide-react";
import type { InsightsResponse, InsightsWindowMonths } from "@/lib/insights";
import { SpendingHeroChart } from "@/components/insights/SpendingHeroChart";
import { CategoryMixCard } from "@/components/insights/CategoryMixCard";
import { StoreSplitCard } from "@/components/insights/StoreSplitCard";
import { BasketInflationCard } from "@/components/insights/BasketInflationCard";
import { cn } from "@/lib/utils";

const WINDOW_OPTIONS: InsightsWindowMonths[] = [3, 6, 12];

export default function InsightsPage() {
  const [months, setMonths] = useState<InsightsWindowMonths>(6);
  const [data, setData] = useState<InsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    fetch(`/api/insights?months=${months}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Failed to load insights (HTTP ${res.status})`);
        }
        return (await res.json()) as InsightsResponse;
      })
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Unable to load insights");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [months, reloadKey]);

  const handleWindowChange = (nextMonths: InsightsWindowMonths) => {
    if (nextMonths === months) return;
    setLoading(true);
    setError(null);
    setMonths(nextMonths);
  };

  return (
    <>
      {/* Mobile / Narrow Viewport Guard */}
      <div className="lg:hidden py-10">
        <div className="fam-card p-6 text-center space-y-4">
          <div className="w-11 h-11 rounded-full bg-sand-surface border border-stone-border/60 flex items-center justify-center mx-auto text-ink-black">
            <Monitor className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h1 className="font-display text-heading text-ink-black">
              Insights is designed for desktop screens
            </h1>
            <p className="text-caption text-muted-gray">
              Open Scan Solo on a larger display to view multi-month spending graphs, store splits, and staple inflation.
            </p>
          </div>
          <Link
            href="/"
            className="fam-pill-dark inline-flex items-center justify-center px-5 py-2.5 text-micro active-scale"
          >
            Back to overview
          </Link>
        </div>
      </div>

      {/* Desktop Insights Dashboard */}
      <div className="hidden lg:block space-y-6">
        <header className="flex items-baseline justify-between gap-4">
          <div>
            <h1 className="font-display text-heading-lg text-ink-black">Insights</h1>
            <p className="text-caption text-body-brown mt-0.5">
              Spending trends, store habits, and staple prices
            </p>
          </div>

          <div
            role="group"
            aria-label="Timeframe window"
            className="inline-flex items-center bg-stone-surface/75 p-1 rounded-full border border-stone-border/60"
          >
            {WINDOW_OPTIONS.map((option) => {
              const isSelected = months === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleWindowChange(option)}
                  className={cn(
                    "px-3.5 py-1.5 rounded-full text-micro font-semibold transition-colors tabular-nums",
                    isSelected
                      ? "bg-ink-black text-pure-white shadow-xs"
                      : "text-body-brown hover:text-ink-black"
                  )}
                >
                  {option}M
                </button>
              );
            })}
          </div>
        </header>

        {loading && !data ? (
          <InsightsSkeleton />
        ) : error ? (
          <div className="fam-card p-8 flex items-center justify-between gap-6">
            <div>
              <h2 className="font-display text-subheading text-ink-black">
                Could not load insights
              </h2>
              <p className="text-caption text-muted-gray mt-1">{error}</p>
            </div>
            <button
              type="button"
              onClick={retryLoad}
              className="fam-pill-dark px-5 py-2.5 text-micro active-scale shrink-0"
            >
              Try again
            </button>
          </div>
        ) : data ? (
          <div className={cn("space-y-6", loading && "opacity-60 transition-opacity")}>
            <SpendingHeroChart data={data} />

            <div className="grid grid-cols-12 gap-6 items-start">
              <div className="col-span-7">
                <CategoryMixCard
                  categories={data.categories}
                  currency={data.currency}
                />
              </div>
              <div className="col-span-5">
                <StoreSplitCard stores={data.stores} currency={data.currency} />
              </div>
            </div>

            <BasketInflationCard
              inflation={data.inflation}
              currency={data.currency}
            />
          </div>
        ) : null}
      </div>
    </>
  );
}

function InsightsSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="fam-card p-6 h-96 bg-pure-white/80" />
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-7 fam-card p-6 h-72 bg-pure-white/80" />
        <div className="col-span-5 fam-card p-6 h-72 bg-pure-white/80" />
      </div>
      <div className="fam-card p-6 h-48 bg-pure-white/80" />
    </div>
  );
}
