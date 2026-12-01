"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Receipt, ShoppingBag, Camera, ShoppingCart } from "lucide-react";
import { cn } from "@/lib/utils";
import { useReceiptScanner } from "@/components/ReceiptScannerProvider";

export function BottomNav() {
  const pathname = usePathname();
  const { openScanner } = useReceiptScanner();

  const navItems = [
    { label: "Home", href: "/", icon: Home },
    { label: "List", href: "/shopping", icon: ShoppingCart },
    { label: "Products", href: "/products", icon: ShoppingBag },
    { label: "Receipts", href: "/receipts", icon: Receipt },
  ];

  const navLinkClass = (isActive: boolean) =>
    cn(
      "flex flex-col items-center justify-center py-1.5 px-3.5 rounded-full transition-colors active-scale min-w-[64px]",
      isActive ? "bg-stone-surface text-ink-black" : "text-muted-gray hover:text-heading-charcoal"
    );

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 left-0 right-0 z-40 bg-cream-canvas/98 backdrop-blur-xl border-t border-stone-border/60 px-3 py-2.5 safe-area-pb shadow-sm lg:hidden select-none"
    >
      <div className="max-w-md mx-auto flex items-center justify-between">
        <div className="flex items-center space-x-1">
          {navItems.slice(0, 2).map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href} className={navLinkClass(isActive)}>
                <Icon className={cn("w-5 h-5 mb-0.5", isActive && "stroke-[2.2px]")} />
                <span className="text-[11px] tracking-tight">{item.label}</span>
              </Link>
            );
          })}
        </div>

        {/* The single dark surface in the system: the primary action */}
        <div className="px-1">
          <button
            type="button"
            onClick={openScanner}
            className="fam-pill-dark px-4 py-2.5 text-micro flex items-center space-x-1.5 active-scale"
            title="Scan receipt photo"
          >
            <Camera className="w-4 h-4 stroke-[2.2px]" />
            <span>Scan</span>
          </button>
        </div>

        <div className="flex items-center space-x-1">
          {navItems.slice(2, 4).map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link key={item.href} href={item.href} className={navLinkClass(isActive)}>
                <Icon className={cn("w-5 h-5 mb-0.5", isActive && "stroke-[2.2px]")} />
                <span className="text-[11px] tracking-tight">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
