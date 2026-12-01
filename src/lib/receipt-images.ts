/** Hard cap so a single Gemini call stays within a reasonable payload and cost. */
export const MAX_RECEIPT_IMAGES = 5;

function basename(filePath: string): string {
  const trimmed = String(filePath || "").trim();
  const parts = trimmed.split(/[\\/]/);
  return parts[parts.length - 1] || trimmed;
}

/**
 * Resolves the ordered list of receipt photo filenames.
 *
 * New receipts store a JSON array in `image_paths`. Older rows only have
 * `image_path`, so that remains the fallback.
 */
export function getReceiptImageFilenames(receipt: {
  imagePath: string;
  imagePaths?: string | null;
}): string[] {
  if (receipt.imagePaths) {
    try {
      const parsed = JSON.parse(receipt.imagePaths) as unknown;
      if (Array.isArray(parsed)) {
        const names = parsed
          .filter((entry): entry is string => typeof entry === "string" && entry.trim().length > 0)
          .map((entry) => basename(entry));
        if (names.length > 0) return names;
      }
    } catch {
      // Fall through to the legacy single-path column.
    }
  }

  const legacy = receipt.imagePath?.trim();
  return legacy ? [basename(legacy)] : [];
}

export function serializeImagePaths(filenames: string[]): string {
  const names = filenames.map((name) => basename(name)).filter((name) => name.length > 0);

  if (names.length === 0) {
    throw new Error("At least one receipt image is required");
  }

  return JSON.stringify(names);
}
