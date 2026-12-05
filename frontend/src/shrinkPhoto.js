// Photos are made smaller in the browser before they're uploaded (decision record 0009):
// a phone photo of 4 to 8 MB becomes a JPEG of at most 1600 px, typically 200 to 400 KB.
// Uploads get faster, the database stays small, and a report with several photos fits in
// one request on hosts that limit request size (Vercel: 4.5 MB).
//
// If the browser can't do it (an unusual format, an old browser, the test environment),
// the original file is sent unchanged: the server checks every photo either way.

const MAX_SIDE = 1600;
const QUALITY = 0.82;
const SMALL_ENOUGH = 500 * 1024; // already small and not too big in pixels: leave it alone

/** What all photos in one upload may add up to, safely under Vercel's 4.5 MB. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

// The same File always gives the same result, so a retried report (same Idempotency-Key)
// sends exactly the same bytes as the first attempt.
const cache = new WeakMap();

/** @param {File} file @returns {Promise<File>} */
export function shrinkPhoto(file) {
  if (!cache.has(file)) cache.set(file, shrink(file));
  return cache.get(file);
}

async function shrink(file) {
  // GIFs may be animated, and a canvas would keep only the first frame.
  if (file.type === "image/gif" || typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= SMALL_ENOUGH) {
      bitmap.close();
      return file;
    }
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; // JPEG has no transparency: transparent PNG areas become white
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], `${file.name.replace(/\.[^.]*$/, "") || "photo"}.jpg`, { type: "image/jpeg" });
  } catch {
    return file;
  }
}

const AVATAR_SIDE = 512;

/**
 * A profile photo (roadmap phase 5): the middle square of the picture, at most 512 px,
 * as a JPEG of typically 30 to 80 KB. Like shrinkPhoto, it falls back to the original
 * file when the browser can't do it; the server checks the file either way.
 * @param {File} file @returns {Promise<File>}
 */
export async function squarePhoto(file) {
  if (file.type === "image/gif" || typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const side = Math.min(bitmap.width, bitmap.height);
    const out = Math.min(AVATAR_SIDE, side);
    const canvas = document.createElement("canvas");
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, out, out);
    ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, out, out);
    bitmap.close();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
    return blob ? new File([blob], "profile.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}
