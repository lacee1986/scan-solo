"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CURRENCY_CODES, formatCurrency, getCurrencyMeta, CurrencyCode } from "@/lib/currency";
import {
  CheckCircle2,
  AlertTriangle,
  Trash2,
  ArrowLeft,
  Eye,
  Check,
  RefreshCw,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Plus,
  Maximize2,
} from "lucide-react";
import { SearchableProductSelect } from "@/components/SearchableProductSelect";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useToast } from "@/components/ToastProvider";
import { formatStoreName } from "@/lib/store-names";
import { formatLocalDate } from "@/lib/dates";

interface LineItemData {
  id: string;
  rawText: string;
  productId: string | null;
  productCanonicalName: string | null;
  newCanonicalName?: string;
  categoryId: string | null;
  quantity: number;
  unit: string;
  unitPriceCents: number;
  lineTotalCents: number;
  discountCents: number;
}

interface ApiLineItem extends Omit<LineItemData, "unit" | "unitPriceCents" | "discountCents"> {
  unit: string | null;
  unitPriceCents: number | null;
  discountCents: number | null;
  suggestedCanonicalName: string | null;
  suggestedCategoryId: string | null;
}

interface ReceiptData {
  id: string;
  store: string;
  purchasedAt: string;
  currency: CurrencyCode;
  totalCents: number;
  imagePath: string;
  imagePaths: string[];
  status: string;
  errorMessage?: string | null;
}

interface CategoryOption {
  id: string;
  name: string;
  icon?: string;
}

interface ProductOption {
  id: string;
  canonicalName: string;
  categoryId: string | null;
}

const POLL_INTERVAL_MS = 2000;

interface DecimalInputProps {
  value: number;
  decimals: number;
  min?: number;
  className?: string;
  onCommit: (next: number) => void;
}

function formatNumericText(value: number, decimals: number): string {
  if (!Number.isFinite(value)) return "";
  return decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));
}

function DecimalInput({ value, decimals, min = 0, className, onCommit }: DecimalInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatNumericText(value, decimals));

  const displayValue = focused ? draft : formatNumericText(value, decimals);

  return (
    <input
      type="text"
      inputMode="decimal"
      value={displayValue}
      onFocus={() => {
        setDraft(Number.isFinite(value) ? (decimals > 0 ? value.toFixed(decimals) : String(value)) : "");
        setFocused(true);
      }}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const normalized = raw.replace(",", ".").trim();
        if (normalized === "" || normalized === "." || normalized === "-") return;
        const parsed = Number(normalized);
        if (Number.isFinite(parsed) && parsed >= min) {
          onCommit(parsed);
        }
      }}
      onBlur={() => {
        setFocused(false);
        const normalized = draft.replace(",", ".").trim();
        const parsed = Number(normalized);
        if (normalized === "" || !Number.isFinite(parsed) || parsed < min) {
          onCommit(min);
        } else {
          onCommit(parsed);
        }
      }}
      className={className}
    />
  );
}

/**
 * Gemini's naming/category suggestion is pre-filled for items it could not match
 * to an existing product, so confirming is a single tap instead of retyping the
 * receipt line.
 */
function hydrateItem(item: ApiLineItem): LineItemData {
  const base: LineItemData = {
    ...item,
    unit: item.unit || "piece",
    unitPriceCents: item.unitPriceCents ?? 0,
    discountCents: item.discountCents ?? 0,
  };

  if (base.productId) return base;

  return {
    ...base,
    newCanonicalName: item.suggestedCanonicalName?.trim() || item.rawText.trim(),
    categoryId: item.suggestedCategoryId || base.categoryId || "cat-other",
  };
}


export default function ReceiptReviewPage() {
  const params = useParams();
  const router = useRouter();
  const { showToast } = useToast();
  const receiptId = params.id as string;

  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [items, setItems] = useState<LineItemData[]>([]);
  const [productsList, setProductsList] = useState<ProductOption[]>([]);
  const [categoriesList, setCategoriesList] = useState<CategoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [showImageModal, setShowImageModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [imageIndex, setImageIndex] = useState(0);

  // Form fields
  const [store, setStore] = useState("");
  const [purchasedAt, setPurchasedAt] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>("EUR");
  const [totalCents, setTotalCents] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const res = await fetch(`/api/receipts/${receiptId}`, { cache: "no-store" });
        const data = await res.json();
        if (cancelled) return;

        if (data.receipt) {
          const imagePaths: string[] =
            Array.isArray(data.receipt.imagePaths) && data.receipt.imagePaths.length > 0
              ? data.receipt.imagePaths
              : data.receipt.imagePath
                ? [data.receipt.imagePath]
                : [];

          setReceipt({ ...data.receipt, imagePaths });
          setImageIndex(0);
          setStore(formatStoreName(data.receipt.store) || "");
          setPurchasedAt(data.receipt.purchasedAt || formatLocalDate());
          setCurrency(data.receipt.currency || "EUR");
          setTotalCents(data.receipt.totalCents || 0);
          setItems((data.items || []).map(hydrateItem));
          setProductsList(data.products || []);
          setCategoriesList(data.categories || []);

          // Extraction runs in the background after upload; keep checking until done.
          if (data.receipt.status === "processing") {
            timer = setTimeout(load, POLL_INTERVAL_MS);
          }
        } else {
          setReceipt(null);
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [receiptId, reloadKey]);

  useEffect(() => {
    if (!showImageModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowImageModal(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showImageModal]);

  const handleRetryExtraction = async () => {
    try {
      setRetrying(true);
      const res = await fetch(`/api/receipts/${receiptId}/reprocess`, { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Could not restart extraction.");
      }
      setReceipt((prev) => (prev ? { ...prev, status: "processing", errorMessage: null } : prev));
      setReloadKey((key) => key + 1);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not restart extraction.", "error");
    } finally {
      setRetrying(false);
    }
  };

  const handleDeleteReceipt = async () => {
    setShowDeleteConfirm(false);
    try {
      const res = await fetch(`/api/receipts/${receiptId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to delete receipt.");
      }
      showToast("Receipt deleted");
      router.push("/");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete receipt.", "error");
    }
  };

  const handleDeleteItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAddItem = () => {
    const newItem: LineItemData = {
      id: `new_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      rawText: "New Item",
      productId: null,
      productCanonicalName: null,
      newCanonicalName: "New Item",
      categoryId: "cat-other",
      quantity: 1,
      unit: "piece",
      unitPriceCents: 0,
      lineTotalCents: 0,
      discountCents: 0,
    };
    setItems((prev) => [...prev, newItem]);
  };

  const updateItem = (index: number, patch: Partial<LineItemData>) => {
    setItems((prev) => {
      const updated = [...prev];
      const current = updated[index];
      if (!current) return prev;
      const merged = { ...current, ...patch };

      if ("lineTotalCents" in patch || "quantity" in patch) {
        const lineTot = merged.lineTotalCents;
        const qty = merged.quantity;
        if (qty > 0) {
          merged.unitPriceCents = Math.round(lineTot / qty);
        }
      }
      updated[index] = merged;
      return updated;
    });
  };

  const handleItemChange = (index: number, field: keyof LineItemData, value: unknown) => {
    updateItem(index, { [field]: value });
  };

  const handleConfirmSave = async () => {
    try {
      setSaving(true);
      const res = await fetch(`/api/receipts/${receiptId}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          store,
          purchasedAt,
          currency,
          totalCents,
          items,
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to confirm receipt.");
      }

      showToast("Receipt saved");
      router.refresh();
      router.push("/");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Error saving receipt.", "error");
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-3">
        <div className="w-8 h-8 border-2 border-ink-black border-t-transparent rounded-full animate-spin" />
        <p className="text-caption text-muted-gray">Loading receipt review…</p>
      </div>
    );
  }

  if (!receipt) {
    return (
      <div className="text-center py-12 space-y-3">
        <p className="text-caption text-body-brown">Receipt not found.</p>
        <button onClick={() => router.push("/")} className="fam-link text-caption">
          Return home
        </button>
      </div>
    );
  }

  const isProcessing = receipt.status === "processing";
  const isFailed = receipt.status === "failed";
  const calculatedItemsTotal = items.reduce((sum, i) => sum + (i.lineTotalCents || 0), 0);
  const totalDiffCents = Math.abs(calculatedItemsTotal - totalCents);
  const isTotalMatching = totalDiffCents <= 5;
  const photoCount = receipt.imagePaths.length;
  const activeImage = receipt.imagePaths[imageIndex] || receipt.imagePaths[0] || receipt.imagePath;

  return (
    <div className="space-y-4 fam-fade-in">
      <div className="flex items-center justify-between pt-2 lg:pt-0">
        <button
          type="button"
          onClick={() => router.back()}
          className="flex items-center space-x-1 text-link-blue text-caption font-semibold active-scale"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        <div className="flex items-center space-x-2">
          {activeImage && (
            <button
              type="button"
              onClick={() => {
                setImageIndex(0);
                setShowImageModal(true);
              }}
              className="fam-pill-sand flex items-center space-x-1.5 px-3.5 py-2 text-micro active-scale lg:hidden"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{photoCount > 1 ? `Photos (${photoCount})` : "Photo"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            className="fam-pill-sand p-2.5 text-muted-gray hover:text-alert-red active-scale"
            title="Delete receipt"
            aria-label="Delete receipt"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {isProcessing && (
        <div className="fam-card p-8 text-center space-y-4 max-w-lg mx-auto">
          <div className="w-14 h-14 rounded-full bg-ink-black flex items-center justify-center mx-auto animate-pulse text-cream-canvas">
            <Sparkles className="w-7 h-7" />
          </div>
          <h3 className="font-display text-heading text-ink-black">Reading receipt</h3>
          <p className="text-caption text-body-brown max-w-xs mx-auto">
            Gemini is extracting line items and prices. This page updates automatically — you can
            leave and come back.
          </p>
        </div>
      )}

      {isFailed && (
        <div className="fam-card p-6 text-center space-y-4 max-w-lg mx-auto">
          <div className="w-12 h-12 rounded-full bg-alert-red/10 flex items-center justify-center mx-auto text-alert-red">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h3 className="font-display text-heading text-ink-black">Scan failed</h3>
          <p className="text-caption text-body-brown max-w-xs mx-auto">
            {receipt.errorMessage || "The receipt could not be extracted."}
          </p>
          <button
            type="button"
            onClick={handleRetryExtraction}
            disabled={retrying}
            className="fam-pill-dark w-full py-3 text-caption flex items-center justify-center space-x-2 active-scale"
          >
            <RefreshCw className={`w-4 h-4 ${retrying ? "animate-spin" : ""}`} />
            <span>{retrying ? "Restarting…" : "Retry extraction"}</span>
          </button>
        </div>
      )}

      {!isProcessing && !isFailed && (
        <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
          {/* Desktop Sticky Photo Viewer */}
          {activeImage && (
            <div className="hidden lg:block lg:col-span-5 lg:sticky lg:top-8">
              <div className="fam-card p-3 space-y-3">
                <div className="flex items-center justify-between px-1">
                  <span className="fam-eyebrow">
                    {photoCount > 1 ? `Receipt Photo ${imageIndex + 1} / ${photoCount}` : "Receipt Photo"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowImageModal(true)}
                    className="fam-pill-sand px-2.5 py-1 text-micro flex items-center space-x-1 active-scale"
                  >
                    <Maximize2 className="w-3 h-3" />
                    <span>Expand</span>
                  </button>
                </div>

                <div className="relative w-full h-[calc(100vh-14rem)] min-h-[420px] max-h-[680px] rounded-[10px] overflow-hidden bg-sand-surface border border-stone-border/40">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/receipts/image/${activeImage}`}
                    alt={
                      photoCount > 1
                        ? `Receipt photo ${imageIndex + 1} of ${photoCount}`
                        : "Receipt photo"
                    }
                    className="w-full h-full object-contain"
                  />
                </div>

                {photoCount > 1 && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        disabled={imageIndex === 0}
                        onClick={() => setImageIndex((idx) => Math.max(0, idx - 1))}
                        className="fam-pill-sand flex items-center space-x-1 px-3 py-1.5 text-micro disabled:opacity-30 active-scale"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Prev</span>
                      </button>
                      <span className="text-micro text-muted-gray tabular-nums">
                        {imageIndex + 1} / {photoCount}
                      </span>
                      <button
                        type="button"
                        disabled={imageIndex >= photoCount - 1}
                        onClick={() => setImageIndex((idx) => Math.min(photoCount - 1, idx + 1))}
                        className="fam-pill-sand flex items-center space-x-1 px-3 py-1.5 text-micro disabled:opacity-30 active-scale"
                      >
                        <span>Next</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-center gap-2 overflow-x-auto pb-1">
                      {receipt.imagePaths.map((filename, idx) => (
                        <button
                          key={filename}
                          type="button"
                          onClick={() => setImageIndex(idx)}
                          className={`shrink-0 w-12 h-12 rounded-card overflow-hidden border-2 transition-opacity ${
                            idx === imageIndex
                              ? "border-ink-black opacity-100"
                              : "border-transparent opacity-60 hover:opacity-90"
                          }`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={`/api/receipts/image/${filename}`}
                            alt={`Thumbnail ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Right Editable Column */}
          <div className={activeImage ? "lg:col-span-7 space-y-4" : "lg:col-span-12 max-w-3xl space-y-4"}>
            <div className="fam-card p-5">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="fam-label block mb-1.5">Store</label>
                  <input
                    type="text"
                    value={store}
                    onChange={(e) => setStore(e.target.value)}
                    placeholder="Supermarket"
                    className="fam-input w-full px-3 py-2 text-micro font-semibold"
                  />
                </div>

                <div>
                  <label className="fam-label block mb-1.5">Purchase date</label>
                  <input
                    type="date"
                    value={purchasedAt}
                    onChange={(e) => setPurchasedAt(e.target.value)}
                    className="fam-input w-full px-3 py-2 text-micro font-semibold"
                  />
                </div>

                <div>
                  <label className="fam-label block mb-1.5">Currency</label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="fam-input w-full px-3 py-2 text-micro font-semibold"
                  >
                    {CURRENCY_CODES.map((code) => (
                      <option key={code} value={code}>
                        {code} ({getCurrencyMeta(code).symbol})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="fam-label block mb-1.5">Total</label>
                  <DecimalInput
                    value={totalCents / 100}
                    decimals={getCurrencyMeta(currency).decimals}
                    onCommit={(num) => setTotalCents(Math.round(num * 100))}
                    className="fam-input w-full px-3 py-2 text-micro font-semibold text-ink-black tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div
              className={`p-3.5 rounded-card flex items-center justify-between text-micro font-semibold ${
                isTotalMatching ? "bg-grass-green/10 text-grass-green" : "bg-honey/20 text-gold"
              }`}
            >
              <div className="flex items-center space-x-2">
                {isTotalMatching ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {isTotalMatching
                    ? "Items sum matches the receipt total"
                    : "Items sum does not match the total"}
                </span>
              </div>
              <span className="tabular-nums">{formatCurrency(calculatedItemsTotal, currency)}</span>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h3 className="fam-eyebrow">Line items ({items.length})</h3>
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="text-micro font-semibold text-link-blue flex items-center space-x-1 active-scale"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add item</span>
                </button>
              </div>

              {items.map((item, idx) => (
                <div key={item.id} className="fam-card p-4 space-y-3">
                  <div className="fam-panel flex items-center justify-between px-3 py-2 text-micro">
                    <span className="font-mono font-semibold text-heading-charcoal truncate max-w-[200px] lg:max-w-md">
                      {item.rawText}
                    </span>
                    <div className="flex items-center space-x-2">
                      <span className="text-muted-gray tabular-nums">#{idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(idx)}
                        className="p-1 text-muted-gray hover:text-alert-red transition-colors active-scale"
                        title="Delete item"
                        aria-label={`Delete item ${idx + 1}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="fam-label block mb-1">Matched product</label>
                    <SearchableProductSelect
                      productId={item.productId}
                      newCanonicalName={item.newCanonicalName}
                      rawText={item.rawText}
                      products={productsList}
                      onSelectProduct={(newProductId, newName) => {
                        if (newProductId) {
                          const prod = productsList.find((p) => p.id === newProductId);
                          updateItem(idx, {
                            productId: newProductId,
                            productCanonicalName: prod ? prod.canonicalName : null,
                            newCanonicalName: undefined,
                            ...(prod?.categoryId ? { categoryId: prod.categoryId } : {}),
                          });
                        } else {
                          updateItem(idx, {
                            productId: null,
                            productCanonicalName: null,
                            newCanonicalName: newName || item.rawText,
                          });
                        }
                      }}
                    />
                  </div>

                  {!item.productId && (
                    <div className="fam-panel grid grid-cols-2 gap-2 p-3">
                      <div>
                        <label className="fam-label block mb-1">Canonical name</label>
                        <input
                          type="text"
                          value={item.newCanonicalName ?? ""}
                          placeholder={item.rawText}
                          onChange={(e) => handleItemChange(idx, "newCanonicalName", e.target.value)}
                          className="fam-input w-full bg-pure-white px-2.5 py-1.5 text-micro"
                        />
                      </div>
                      <div>
                        <label className="fam-label block mb-1">Category</label>
                        <select
                          value={item.categoryId || "cat-other"}
                          onChange={(e) => handleItemChange(idx, "categoryId", e.target.value)}
                          className="fam-input w-full bg-pure-white px-2.5 py-1.5 text-micro"
                        >
                          {categoriesList.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.icon} {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="fam-label block mb-1">Qty</label>
                      <DecimalInput
                        value={item.quantity}
                        decimals={Number.isInteger(item.quantity) ? 0 : 2}
                        min={0.01}
                        onCommit={(num) => handleItemChange(idx, "quantity", num)}
                        className="fam-input w-full px-2.5 py-1.5 text-micro font-semibold tabular-nums"
                      />
                    </div>

                    <div>
                      <label className="fam-label block mb-1">Discount</label>
                      <DecimalInput
                        value={item.discountCents / 100}
                        decimals={getCurrencyMeta(currency).decimals}
                        onCommit={(num) => handleItemChange(idx, "discountCents", Math.round(num * 100))}
                        className="fam-input w-full px-2.5 py-1.5 text-micro font-semibold text-alert-red tabular-nums"
                      />
                    </div>

                    <div>
                      <label className="fam-label block mb-1">Total</label>
                      <DecimalInput
                        value={item.lineTotalCents / 100}
                        decimals={getCurrencyMeta(currency).decimals}
                        onCommit={(num) => handleItemChange(idx, "lineTotalCents", Math.round(num * 100))}
                        className="fam-input w-full px-2.5 py-1.5 text-micro font-semibold text-ink-black tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              ))}

              {items.length === 0 && (
                <div className="fam-card p-6 text-center text-caption text-muted-gray">
                  No items on this receipt. Tap below to add one.
                </div>
              )}

              <button
                type="button"
                onClick={handleAddItem}
                className="fam-pill-sand w-full py-2.5 px-4 text-micro font-semibold flex items-center justify-center space-x-1.5 active-scale"
              >
                <Plus className="w-4 h-4" />
                <span>Add line item</span>
              </button>
            </div>

            <div className="pt-2 pb-8 lg:pb-2">
              <button
                type="button"
                onClick={handleConfirmSave}
                disabled={saving}
                className="fam-pill-dark w-full py-3.5 px-6 text-caption flex items-center justify-center space-x-2 active-scale"
              >
                {saving ? (
                  <span>Saving receipt…</span>
                ) : (
                  <>
                    <Check className="w-5 h-5" />
                    <span>Confirm &amp; save receipt</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={showDeleteConfirm}
        title="Delete receipt?"
        description="This removes the receipt and its extracted items permanently."
        confirmLabel="Delete receipt"
        destructive
        onConfirm={handleDeleteReceipt}
        onCancel={() => setShowDeleteConfirm(false)}
      />

      {showImageModal && activeImage && (
        <div
          className="fixed inset-0 z-50 bg-ink-black/95 p-4 flex flex-col items-center justify-center fam-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowImageModal(false);
          }}
        >
          <button
            type="button"
            onClick={() => setShowImageModal(false)}
            className="fam-pill-sand absolute top-4 right-4 px-4 py-2 text-micro active-scale"
          >
            Close
          </button>

          <div className="relative w-full max-w-sm lg:max-w-3xl h-[70vh] lg:h-[82vh] rounded-card overflow-hidden bg-pure-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/receipts/image/${activeImage}`}
              alt={photoCount > 1 ? `Receipt photo ${imageIndex + 1} of ${photoCount}` : "Receipt photo"}
              className="w-full h-full object-contain"
            />
          </div>

          {photoCount > 1 && (
            <div className="mt-4 w-full max-w-sm lg:max-w-md space-y-3">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  disabled={imageIndex === 0}
                  onClick={() => setImageIndex((idx) => Math.max(0, idx - 1))}
                  className="fam-pill-sand flex items-center space-x-1 px-3 py-2 text-micro disabled:opacity-30 active-scale"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Prev</span>
                </button>
                <span className="text-micro text-cream-canvas tabular-nums">
                  Photo {imageIndex + 1} / {photoCount}
                </span>
                <button
                  type="button"
                  disabled={imageIndex >= photoCount - 1}
                  onClick={() => setImageIndex((idx) => Math.min(photoCount - 1, idx + 1))}
                  className="fam-pill-sand flex items-center space-x-1 px-3 py-2 text-micro disabled:opacity-30 active-scale"
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-center gap-2 overflow-x-auto pb-1">
                {receipt.imagePaths.map((filename, idx) => (
                  <button
                    key={filename}
                    type="button"
                    onClick={() => setImageIndex(idx)}
                    className={`shrink-0 w-12 h-12 rounded-card overflow-hidden border-2 ${
                      idx === imageIndex ? "border-cream-canvas" : "border-transparent opacity-60"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/receipts/image/${filename}`}
                      alt={`Thumbnail ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
