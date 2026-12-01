import { NextResponse, after } from "next/server";
import { db, RECEIPTS_DIR, prepareDb } from "@/db";
import { receipts } from "@/db/schema";
import { processReceipt } from "@/lib/receipt-processing";
import { MAX_RECEIPT_IMAGES, serializeImagePaths } from "@/lib/receipt-images";
import { RECEIPT_STATUS } from "@/lib/receipt-status";
import { isRequestAuthenticated } from "@/lib/auth";
import path from "path";
import fs from "fs/promises";
import crypto from "crypto";
import convert from "heic-convert";

/** Extensions we are willing to write to disk and hand to Gemini. */
const EXTENSION_BY_MIME = new Map([
  ["image/jpeg", ".jpg"],
  ["image/jpg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
  ["image/heic", ".heic"],
  ["image/heif", ".heic"],
]);

const ALLOWED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"]);

function maxUploadBytes(): number {
  const parsed = Number.parseFloat(process.env.MAX_UPLOAD_MB ?? "");
  const megabytes = Number.isFinite(parsed) && parsed > 0 ? parsed : 12;
  return Math.round(megabytes * 1024 * 1024);
}

function resolveExtension(file: File): string | null {
  const fromMime = EXTENSION_BY_MIME.get(file.type.trim().toLowerCase());
  if (fromMime) return fromMime;

  // Android share targets sometimes send a generic content type; fall back to the name.
  const fromName = path.extname(file.name || "").toLowerCase();
  if (ALLOWED_EXTENSIONS.has(fromName)) {
    return fromName === ".jpeg" ? ".jpg" : fromName === ".heif" ? ".heic" : fromName;
  }
  return null;
}

/**
 * Collect receipt photos from the multipart body. The in-app picker and the PWA
 * share target both post under the field name `image`; getAll covers multi-file
 * shares of a long till slip.
 */
function collectImageFiles(formData: FormData): File[] {
  const files = formData
    .getAll("image")
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);

  // Some share sheets send a single file under another common name.
  if (files.length === 0) {
    const fallback = formData.get("file");
    if (fallback instanceof File && fallback.size > 0) files.push(fallback);
  }

  return files;
}

/**
 * The PWA share target posts here as a browser navigation, so those requests get
 * a 303 redirect (which the browser follows as a GET) instead of JSON.
 */
function isNavigation(request: Request): boolean {
  return (request.headers.get("accept") || "").includes("text/html");
}

function failure(request: Request, code: string, message: string, status: number) {
  if (isNavigation(request)) {
    return NextResponse.redirect(new URL(`/receipts?uploadError=${code}`, request.url), 303);
  }
  return NextResponse.json({ error: message, code }, { status });
}

export async function POST(request: Request) {
  if (!isRequestAuthenticated(request)) {
    if (isNavigation(request)) {
      return NextResponse.redirect(new URL("/login?next=/receipts", request.url), 303);
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const writtenFiles: string[] = [];

  try {
    await prepareDb();

    const formData = await request.formData();
    const files = collectImageFiles(formData);

    if (files.length === 0) {
      return failure(request, "no_file", "No image file provided", 400);
    }

    if (files.length > MAX_RECEIPT_IMAGES) {
      return failure(
        request,
        "too_many_images",
        `A receipt can have at most ${MAX_RECEIPT_IMAGES} photos`,
        400
      );
    }

    const sizeLimit = maxUploadBytes();
    for (const file of files) {
      const extension = resolveExtension(file);
      if (!extension) {
        return failure(request, "unsupported_type", "Only JPEG, PNG, WebP or HEIC images are supported", 415);
      }
      if (file.size > sizeLimit) {
        return failure(
          request,
          "too_large",
          `Each image must be under ${Math.round(sizeLimit / 1024 / 1024)} MB`,
          413
        );
      }
    }

    const receiptId = `rcpt_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    const filenames: string[] = [];

    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      const extension = resolveExtension(file)!;
      let buffer = Buffer.from(await file.arrayBuffer());
      let finalExtension = extension;

      if (extension === ".heic" || extension === ".heif") {
        try {
          const converted = await convert({
            buffer,
            format: "JPEG",
            quality: 0.92,
          });
          buffer = Buffer.from(converted);
          finalExtension = ".jpg";
        } catch (convErr) {
          console.warn("Failed to convert HEIC to JPEG, keeping original:", convErr);
        }
      }

      const filename =
        files.length === 1 ? `${receiptId}${finalExtension}` : `${receiptId}_${index + 1}${finalExtension}`;
      await fs.writeFile(path.join(RECEIPTS_DIR, filename), buffer);
      writtenFiles.push(filename);
      filenames.push(filename);
    }

    await db.insert(receipts).values({
      id: receiptId,
      imagePath: filenames[0],
      imagePaths: serializeImagePaths(filenames),
      status: RECEIPT_STATUS.processing,
      createdAt: new Date().toISOString(),
    });

    // Extraction takes several seconds; run it after responding and let the
    // review screen poll for the result.
    after(() => processReceipt(receiptId));

    if (isNavigation(request)) {
      return NextResponse.redirect(new URL(`/receipts/${receiptId}`, request.url), 303);
    }

    return NextResponse.json(
      { receiptId, status: RECEIPT_STATUS.processing, imageCount: filenames.length },
      { status: 202 }
    );
  } catch (error) {
    console.error("Upload API error:", error);
    await Promise.all(
      writtenFiles.map((filename) => fs.rm(path.join(RECEIPTS_DIR, filename), { force: true }))
    );
    return failure(request, "server_error", "Internal server error", 500);
  }
}
