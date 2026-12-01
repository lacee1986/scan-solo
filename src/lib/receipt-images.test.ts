import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getReceiptImageFilenames, serializeImagePaths } from "./receipt-images.ts";

describe("getReceiptImageFilenames", () => {
  it("prefers the image_paths JSON array when present", () => {
    assert.deepEqual(
      getReceiptImageFilenames({
        imagePath: "old.jpg",
        imagePaths: JSON.stringify(["a.jpg", "b.jpg", "c.jpg"]),
      }),
      ["a.jpg", "b.jpg", "c.jpg"]
    );
  });

  it("falls back to the legacy single image_path", () => {
    assert.deepEqual(getReceiptImageFilenames({ imagePath: "rcpt_1.jpg", imagePaths: null }), [
      "rcpt_1.jpg",
    ]);
  });

  it("strips directory components for safety", () => {
    assert.deepEqual(
      getReceiptImageFilenames({
        imagePath: "ignored.jpg",
        imagePaths: JSON.stringify(["../evil/a.jpg", "b.png"]),
      }),
      ["a.jpg", "b.png"]
    );
  });

  it("ignores malformed image_paths JSON", () => {
    assert.deepEqual(
      getReceiptImageFilenames({ imagePath: "fallback.webp", imagePaths: "{not-json" }),
      ["fallback.webp"]
    );
  });
});

describe("serializeImagePaths", () => {
  it("stores basenames as JSON", () => {
    assert.equal(serializeImagePaths(["/tmp/a.jpg", "b.png"]), JSON.stringify(["a.jpg", "b.png"]));
  });

  it("rejects an empty list", () => {
    assert.throws(() => serializeImagePaths([]), /At least one/);
  });
});
