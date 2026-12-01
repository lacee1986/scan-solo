"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { TopHeader } from "@/components/TopHeader";
import { BottomNav } from "@/components/BottomNav";
import { DesktopSidebar } from "@/components/DesktopSidebar";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLoginPage = pathname === "/login";
  const [authEnabled, setAuthEnabled] = useState(false);

  useEffect(() => {
    if (isLoginPage) return;

    let cancelled = false;
    fetch("/api/auth/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { authEnabled?: boolean } | null) => {
        if (!cancelled && data?.authEnabled) {
          setAuthEnabled(true);
        }
      })
      .catch(() => {
        // Ignore transient status lookup failures
      });

    return () => {
      cancelled = true;
    };
  }, [isLoginPage]);

  const handleSignOut = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.assign("/login");
    }
  };

  if (isLoginPage) {
    return (
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        {children}
      </main>
    );
  }

  return (
    <>
      <TopHeader authEnabled={authEnabled} onSignOut={handleSignOut} />
      <DesktopSidebar authEnabled={authEnabled} onSignOut={handleSignOut} />
      <div className="flex-1 flex flex-col lg:pl-60">
        <main className="flex-1 pb-28 lg:pb-12 max-w-md lg:max-w-6xl w-full mx-auto px-4 lg:px-8 pt-2 lg:pt-8">
          {children}
        </main>
      </div>
      <BottomNav />
    </>
  );
}
