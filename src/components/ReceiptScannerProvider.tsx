"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Images, Plus, Sparkles, Upload, X } from "lucide-react";
import { MAX_RECEIPT_IMAGES } from "@/lib/receipt-images";
import { useToast } from "@/components/ToastProvider";

/** A photo picked but not uploaded yet. The preview URL is revoked when removed. */
interface PendingPhoto {
  file: File;
  previewUrl: string;
}

interface ReceiptScannerContextValue {
  openScanner: () => void;
  openAlbumPicker: () => void;
  addFileList: (files: FileList | null) => void;
  isUploading: boolean;
}

const ReceiptScannerContext = createContext<ReceiptScannerContextValue | null>(null);

/** Shared receipt upload/staging workflow used by mobile BottomNav and desktop Sidebar. */
export function ReceiptScannerProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { showToast } = useToast();

  // `capture` makes a file input open the camera for a single shot, which means
  // it cannot also be a multi-select. Long receipts need both, so there are two.
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const albumInputRef = useRef<HTMLInputElement>(null);

  const [pending, setPending] = useState<PendingPhoto[]>([]);
  const [showSourceModal, setShowSourceModal] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");

  const addFiles = useCallback(
    (fileList: FileList | null, inputEl: HTMLInputElement | null = null) => {
      const files = Array.from(fileList || []).filter(
        (file) => file.size > 0 && (!file.type || file.type.startsWith("image/"))
      );
      if (inputEl) inputEl.value = "";
      if (files.length === 0) return;

      let errorMsg: string | null = null;
      setPending((current) => {
        const room = MAX_RECEIPT_IMAGES - current.length;
        if (room <= 0) {
          errorMsg = `A receipt can have at most ${MAX_RECEIPT_IMAGES} photos.`;
          return current;
        }
        if (files.length > room) {
          errorMsg = `Only ${room} more photo${room === 1 ? "" : "s"} can be added to this receipt.`;
        }
        const accepted = files.slice(0, room).map((file) => ({
          file,
          previewUrl: URL.createObjectURL(file),
        }));
        return [...current, ...accepted];
      });

      if (errorMsg) {
        showToast(errorMsg, "error");
      }
      setShowSourceModal(false);
    },
    [showToast]
  );

  const addFileList = useCallback(
    (files: FileList | null) => {
      addFiles(files, null);
    },
    [addFiles]
  );

  const removePhoto = (index: number) => {
    setPending((current) => {
      const target = current[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return current.filter((_, idx) => idx !== index);
    });
  };

  const discardAll = useCallback(() => {
    setPending((current) => {
      current.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
      return [];
    });
  }, []);

  useEffect(() => {
    if (!showSourceModal && (pending.length === 0 || isUploading)) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showSourceModal) {
        setShowSourceModal(false);
      } else if (pending.length > 0 && !isUploading) {
        discardAll();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showSourceModal, pending.length, isUploading, discardAll]);

  const handleUpload = async () => {
    if (pending.length === 0) return;

    try {
      setIsUploading(true);
      setUploadStatus(
        pending.length === 1 ? "Uploading receipt photo..." : `Uploading ${pending.length} photos...`
      );

      const formData = new FormData();
      for (const photo of pending) {
        formData.append("image", photo.file);
      }

      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();

      if (!res.ok) {
        showToast(data.error || "Failed to scan receipt image.", "error");
        setIsUploading(false);
        return;
      }

      discardAll();

      // Extraction continues on the server; the review screen shows its progress.
      setUploadStatus("Opening review...");
      router.push(`/receipts/${data.receiptId}`);
      setIsUploading(false);
    } catch (err) {
      console.error(err);
      showToast("An error occurred while scanning the receipt.", "error");
      setIsUploading(false);
    }
  };

  const openScanner = useCallback(() => {
    setShowSourceModal(true);
  }, []);

  const openAlbumPicker = useCallback(() => {
    albumInputRef.current?.click();
  }, []);

  const canAddMore = pending.length < MAX_RECEIPT_IMAGES;

  return (
    <ReceiptScannerContext.Provider
      value={{ openScanner, openAlbumPicker, addFileList, isUploading }}
    >
      {children}

      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => addFiles(e.target.files, e.target)}
      />
      <input
        ref={albumInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => addFiles(e.target.files, e.target)}
      />

      {/* Staging sheet: confirm the shot, or add more sections of a long receipt */}
      {pending.length > 0 && !isUploading && (
        <div
          className="fixed inset-0 z-50 bg-ink-black/25 flex items-end sm:items-center justify-center p-4 fam-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) discardAll();
          }}
        >
          <div className="fam-card w-full max-w-md p-5 space-y-4 mb-2 sm:mb-0 shadow-xl fam-sheet-in">
            <div className="flex items-start justify-between">
              <div className="pr-3">
                <h3 className="font-display text-heading text-ink-black">
                  {pending.length === 1 ? "Receipt photo ready" : `${pending.length} photos ready`}
                </h3>
                <p className="text-micro text-body-brown mt-1.5">
                  Receipt too long for one shot? Add the next section — photos are read top to bottom.
                </p>
              </div>
              <button
                type="button"
                onClick={discardAll}
                className="p-2 rounded-full bg-stone-surface text-muted-gray hover:text-ink-black active-scale"
                title="Discard"
                aria-label="Discard staged photos"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {pending.map((photo, idx) => (
                <div key={photo.previewUrl} className="relative shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.previewUrl}
                    alt={`Section ${idx + 1}`}
                    className="w-16 h-20 object-cover rounded-card"
                  />
                  <span className="absolute bottom-1 left-1 text-[10px] font-semibold text-cream-canvas bg-ink-black/75 rounded-badge px-1.5">
                    {idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removePhoto(idx)}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-alert-red text-white flex items-center justify-center active-scale"
                    title={`Remove photo ${idx + 1}`}
                    aria-label={`Remove photo ${idx + 1}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>

            {canAddMore && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="fam-pill-sand flex items-center justify-center space-x-1.5 py-2.5 text-micro active-scale"
                >
                  <Plus className="w-4 h-4" />
                  <span>Next section</span>
                </button>
                <button
                  type="button"
                  onClick={() => albumInputRef.current?.click()}
                  className="fam-pill-sand flex items-center justify-center space-x-1.5 py-2.5 text-micro active-scale"
                >
                  <Images className="w-4 h-4" />
                  <span>From album</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleUpload}
              className="fam-pill-dark w-full py-3.5 text-caption flex items-center justify-center space-x-2 active-scale"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {pending.length === 1 ? "Scan receipt" : `Scan ${pending.length} photos as one receipt`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Source selection modal: Camera/Album on mobile, plus Drag & Drop on desktop */}
      {showSourceModal && (
        <div
          className="fixed inset-0 z-50 bg-ink-black/30 backdrop-blur-xs flex items-end sm:items-center justify-center p-4 fam-fade-in"
          onClick={() => setShowSourceModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="scan-modal-title"
            className="fam-card w-full max-w-sm lg:max-w-md p-5 space-y-4 mb-2 sm:mb-0 shadow-xl fam-sheet-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 id="scan-modal-title" className="font-display text-heading text-ink-black">
                  Scan Receipt
                </h3>
                <p className="text-micro text-body-brown mt-0.5">
                  Add up to {MAX_RECEIPT_IMAGES} photos for one receipt
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSourceModal(false)}
                className="p-1.5 rounded-full bg-stone-surface text-muted-gray hover:text-ink-black active-scale"
                aria-label="Close scan dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Desktop Drag & Drop Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                addFiles(e.dataTransfer.files);
              }}
              onClick={() => albumInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  albumInputRef.current?.click();
                }
              }}
              className={`hidden lg:flex flex-col items-center justify-center text-center p-6 rounded-card border-2 border-dashed cursor-pointer transition-colors ${
                isDragging
                  ? "border-ink-black bg-stone-surface/70"
                  : "border-stone-border bg-sand-surface hover:border-ink-black/40"
              }`}
            >
              <div className="w-11 h-11 rounded-full bg-pure-white border border-stone-border flex items-center justify-center text-ink-black mb-2.5">
                <Upload className="w-5 h-5" />
              </div>
              <p className="text-caption font-semibold text-ink-black">
                Drop receipt photos here, or click to browse
              </p>
              <p className="text-micro text-muted-gray mt-0.5">
                JPEG, PNG, WebP, or HEIC — multi-select supported
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowSourceModal(false);
                  cameraInputRef.current?.click();
                }}
                className="fam-pill-dark w-full py-3.5 px-4 flex items-center justify-start space-x-3.5 active-scale text-left lg:hidden"
              >
                <div className="w-9 h-9 rounded-full bg-cream-canvas/20 flex items-center justify-center shrink-0">
                  <Camera className="w-4 h-4 text-cream-canvas" />
                </div>
                <div>
                  <div className="text-caption font-semibold text-cream-canvas">Take a Picture</div>
                  <div className="text-[11px] text-cream-canvas/75">Use camera for a quick snap</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowSourceModal(false);
                  albumInputRef.current?.click();
                }}
                className="fam-pill-sand w-full py-3.5 px-4 flex items-center justify-start space-x-3.5 active-scale text-left lg:hidden"
              >
                <div className="w-9 h-9 rounded-full bg-stone-surface flex items-center justify-center shrink-0">
                  <Images className="w-4 h-4 text-ink-black" />
                </div>
                <div>
                  <div className="text-caption font-semibold text-ink-black">Choose from Album</div>
                  <div className="text-[11px] text-body-brown">Select existing photo(s) from gallery</div>
                </div>
              </button>

              <div className="hidden lg:grid lg:grid-cols-2 lg:gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowSourceModal(false);
                    albumInputRef.current?.click();
                  }}
                  className="fam-pill-dark py-2.5 px-4 text-micro flex items-center justify-center space-x-2 active-scale"
                >
                  <Images className="w-4 h-4" />
                  <span>Choose files</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowSourceModal(false);
                    cameraInputRef.current?.click();
                  }}
                  className="fam-pill-sand py-2.5 px-4 text-micro flex items-center justify-center space-x-2 active-scale"
                >
                  <Camera className="w-4 h-4" />
                  <span>Use camera</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upload progress: extraction itself continues on the review screen */}
      {isUploading && (
        <div className="fixed inset-0 z-50 bg-cream-canvas flex flex-col items-center justify-center p-6 text-center fam-fade-in">
          <div className="w-16 h-16 rounded-full bg-ink-black flex items-center justify-center text-cream-canvas mb-6 animate-pulse">
            <Sparkles className="w-7 h-7" />
          </div>
          <h3 className="font-display text-heading-lg text-ink-black mb-2">Sending</h3>
          <p className="text-caption text-body-brown max-w-xs">{uploadStatus}</p>
        </div>
      )}
    </ReceiptScannerContext.Provider>
  );
}

export function useReceiptScanner(): ReceiptScannerContextValue {
  const ctx = useContext(ReceiptScannerContext);
  if (!ctx) {
    throw new Error("useReceiptScanner must be used within ReceiptScannerProvider");
  }
  return ctx;
}
