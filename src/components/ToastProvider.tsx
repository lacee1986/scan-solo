"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, Info } from "lucide-react";

type ToastVariant = "success" | "error" | "info";

interface ToastState {
  id: number;
  message: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  showToast: (message: string, variant?: ToastVariant) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

/** Global toast notifications positioned for mobile top-center and desktop bottom-right. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const counterRef = useRef(0);

  const showToast = useCallback((message: string, variant: ToastVariant = "success") => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    const id = ++counterRef.current;
    setToast({ id, message, variant });
    timerRef.current = setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className="fixed top-4 left-1/2 -translate-x-1/2 lg:top-auto lg:bottom-6 lg:right-6 lg:left-auto lg:translate-x-0 z-[60] max-w-[calc(100vw-2rem)] bg-ink-black text-cream-canvas px-4 py-2.5 rounded-full text-caption shadow-xl flex items-center space-x-2 fam-toast-in"
        >
          {toast.variant === "success" && (
            <Check className="w-4 h-4 text-grass-green stroke-[3px] shrink-0" />
          )}
          {toast.variant === "error" && (
            <AlertTriangle className="w-4 h-4 text-honey shrink-0" />
          )}
          {toast.variant === "info" && <Info className="w-4 h-4 text-sky-blue shrink-0" />}
          <span className="truncate">{toast.message}</span>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return ctx;
}
