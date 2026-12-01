"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Camera,
  Home,
  LogOut,
  PieChart,
  Receipt,
  ShoppingBag,
  ShoppingCart,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useReceiptScanner } from "@/components/ReceiptScannerProvider";

const NAV_ITEMS = [
  { label: "Home", href: "/", icon: Home },
  { label: "Shopping List", href: "/shopping", icon: ShoppingCart },
  { label: "Products", href: "/products", icon: ShoppingBag },
  { label: "Receipts", href: "/receipts", icon: Receipt },
  { label: "Budgets", href: "/budgets", icon: PieChart },
  { label: "Insights", href: "/insights", icon: BarChart3 },
];

interface DesktopSidebarProps {
  authEnabled?: boolean;
  onSignOut?: () => void;
}

/** Fixed left sidebar rail visible exclusively on desktop (>= lg). */
export function DesktopSidebar({ authEnabled = false, onSignOut }: DesktopSidebarProps) {
  const pathname = usePathname();
  const { openScanner, addFileList } = useReceiptScanner();
  const [isDragOver, setIsDragOver] = useState(false);

  return (
    <aside className="hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 lg:w-60 bg-sand-surface border-r border-stone-border/70 z-40 select-none p-5 justify-between">
      <div className="space-y-6">
        {/* Brand Lockup */}
        <Link href="/" className="flex items-center space-x-3 px-1 active-scale">
          <div className="w-9 h-9 rounded-card bg-ink-black flex items-center justify-center text-cream-canvas shrink-0">
            <ShoppingCart className="w-4 h-4 stroke-[2.2px]" />
          </div>
          <div>
            <div className="font-display text-subheading text-ink-black leading-tight">Scan Solo</div>
            <div className="text-[11px] text-muted-gray">Family Grocery Ledger</div>
          </div>
        </Link>

        {/* Primary Scan Action + Drop Target */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            addFileList(e.dataTransfer.files);
          }}
          className={cn(
            "rounded-card p-1 transition-colors",
            isDragOver && "bg-stone-surface ring-2 ring-ink-black/40"
          )}
        >
          <button
            type="button"
            onClick={openScanner}
            className="fam-pill-dark w-full py-3 px-4 text-caption flex items-center justify-center space-x-2 active-scale shadow-xs"
          >
            <Camera className="w-4 h-4 stroke-[2.2px]" />
            <span>Scan receipt</span>
          </button>
          <p className="text-[11px] text-muted-gray text-center mt-1.5">
            {isDragOver ? "Release to stage photos" : "Or drop receipt photos here"}
          </p>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Primary navigation" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center space-x-3 px-3 py-2.5 rounded-card text-caption transition-colors active-scale",
                  isActive
                    ? "bg-stone-surface text-ink-black font-semibold"
                    : "text-body-brown hover:bg-stone-surface/50 hover:text-ink-black font-medium"
                )}
              >
                <Icon className={cn("w-4 h-4 shrink-0", isActive && "stroke-[2.2px]")} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="px-2 pt-4 border-t border-stone-border/50 flex items-center justify-between gap-2 text-[11px] text-muted-gray">
        <span>Homelab Receipt Tracker</span>
        {authEnabled && onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center space-x-1 text-body-brown hover:text-ink-black font-medium transition-colors"
            title="Sign out"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        )}
      </div>
    </aside>
  );
}
