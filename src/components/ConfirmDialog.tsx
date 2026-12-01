"use client";

import React, { useEffect } from "react";
import { AlertTriangle } from "lucide-react";

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Accessible confirmation dialog replacing native window.confirm(). */
export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-ink-black/40 backdrop-blur-xs p-4 flex items-end sm:items-center justify-center fam-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        className="fam-card w-full max-w-sm p-5 space-y-4 shadow-xl fam-sheet-in"
      >
        <div className="flex items-start space-x-3">
          {destructive && (
            <div className="w-9 h-9 rounded-full bg-alert-red/10 text-alert-red flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
          )}
          <div>
            <h3 id="confirm-dialog-title" className="font-display text-heading text-ink-black">
              {title}
            </h3>
            <p className="text-caption text-body-brown mt-1">{description}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="fam-pill-sand py-2.5 px-4 text-micro font-semibold active-scale"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={
              destructive
                ? "rounded-full bg-alert-red text-white hover:bg-alert-red/90 py-2.5 px-4 text-micro font-semibold transition-colors active-scale"
                : "fam-pill-dark py-2.5 px-4 text-micro active-scale"
            }
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
