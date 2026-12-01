"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, PieChart, ShoppingCart } from "lucide-react";
import { cn } from "@/lib/utils";

interface TopHeaderProps {
  authEnabled?: boolean;
  onSignOut?: () => void;
}

export function TopHeader({ authEnabled = false, onSignOut }: TopHeaderProps) {
  const pathname = usePathname();
  const isBudgetsActive = pathname.startsWith("/budgets");

  return (
    <header className="sticky top-0 z-40 w-full bg-cream-canvas/95 backdrop-blur-xl border-b border-stone-border/60 lg:hidden select-none">
      <div className="max-w-md mx-auto h-14 px-4 flex items-center justify-between">
        <Link href="/" className="flex items-center space-x-2.5 active-scale">
          <div className="w-8 h-8 rounded-card bg-ink-black flex items-center justify-center text-cream-canvas">
            <ShoppingCart className="w-4 h-4 stroke-[2.2px]" />
          </div>
          <span className="font-display text-subheading text-ink-black">Scan Solo</span>
        </Link>

        <div className="flex items-center space-x-2">
          <Link
            href="/budgets"
            className={cn(
              "px-3 py-1.5 text-micro flex items-center space-x-1.5 active-scale rounded-full font-semibold transition-colors",
              isBudgetsActive
                ? "bg-ink-black text-cream-canvas border border-ink-black"
                : "fam-pill-sand text-ink-black"
            )}
            title="Monthly Budgets & Category Spend"
          >
            <PieChart
              className={cn("w-3.5 h-3.5", isBudgetsActive ? "text-cream-canvas" : "text-ink-black")}
            />
            <span>Budgets</span>
          </Link>

          {authEnabled && onSignOut && (
            <button
              type="button"
              onClick={onSignOut}
              className="fam-pill-sand p-2 text-body-brown hover:text-ink-black active-scale rounded-full"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
