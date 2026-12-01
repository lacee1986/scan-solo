"use client";

import React, { useState } from "react";
import { Lock, ShoppingCart } from "lucide-react";

function safeNextTarget(): string {
  if (typeof window === "undefined") return "/";
  const raw = new URLSearchParams(window.location.search).get("next")?.trim() ?? "";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return "/";
  }
  if (raw === "/login" || raw.startsWith("/login?")) {
    return "/";
  }
  return raw;
}

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error || "Invalid password");
        setSubmitting(false);
        return;
      }

      window.location.assign(safeNextTarget());
    } catch {
      setError("Could not reach the server. Please try again.");
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-sm mx-auto space-y-6 fam-fade-in">
      <div className="flex flex-col items-center text-center space-y-3">
        <div className="w-12 h-12 rounded-card bg-ink-black flex items-center justify-center text-cream-canvas">
          <ShoppingCart className="w-6 h-6 stroke-[2.2px]" />
        </div>
        <div>
          <h1 className="font-display text-heading text-ink-black">Scan Solo</h1>
          <p className="text-caption text-muted-gray mt-0.5">
            Enter your household password to continue
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="fam-card p-6 space-y-4">
        <div>
          <label htmlFor="app-password" className="fam-label block mb-1.5">
            Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-muted-gray absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="app-password"
              type="password"
              autoFocus
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="fam-input w-full pl-10 pr-3.5 py-2.5 text-caption"
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="text-micro font-medium text-alert-red">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting || !password}
          className="fam-pill-dark w-full py-3 px-4 text-caption active-scale disabled:opacity-60"
        >
          {submitting ? "Signing in..." : "Unlock"}
        </button>
      </form>
    </div>
  );
}
