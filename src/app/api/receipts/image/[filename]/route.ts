import { NextResponse } from "next/server";
import { RECEIPTS_DIR } from "@/db";
import path from "path";
import fs from "fs/promises";
import convert from "heic-convert";

const MIME_BY_EXTENSION = new Map([
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".png", "image/png"],
  [".webp", "image/webp"],
  [".heic", "image/heic"],
  [".heif", "image/heic"],
]);

export async function GET(request: Request, { params }: { params: Promise<{ filename: string }> }) {
  try {
    const { filename } = await params;
    const safeFilename = path.basename(filename);
    const extension = path.extname(safeFilename).toLowerCase();

    const mimeType = MIME_BY_EXTENSION.get(extension);
    if (!mimeType) {
      return new NextResponse("Unsupported image type", { status: 400 });
    }

    let fileBuffer = await fs.readFile(path.join(RECEIPTS_DIR, safeFilename));
    let contentType = mimeType;

    if (extension === ".heic" || extension === ".heif") {
      try {
        const converted = await convert({
          buffer: fileBuffer,
          format: "JPEG",
          quality: 0.92,
        });
        fileBuffer = Buffer.from(converted);
        contentType = "image/jpeg";
      } catch (convErr) {
        console.warn("Failed to transcode HEIC on the fly:", convErr);
      }
    }

    return new NextResponse(new Uint8Array(fileBuffer), {
      headers: {
        "Content-Type": contentType,
        // Receipt images are immutable: the filename contains the receipt id.
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      return new NextResponse("Image not found", { status: 404 });
    }
    return new NextResponse("Server Error", { status: 500 });
  }
}
