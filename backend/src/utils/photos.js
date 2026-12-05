// Photo uploads for issues: a tenant's "here's the leak" picture, a landlord's "fixed it"
// picture. Uploads go through multer (multipart/form-data) into memory and are checked
// here; the models then save them in the database, in the same transaction as the issue
// or comment they belong to (decision record 0009). Photos from before that change are
// files in UPLOAD_DIR, and are still read from there.
//
// Safety rules:
//   - The file type is decided by the file's own first bytes (its "magic number"), NOT
//     by the filename or the Content-Type the browser sent; both are trivially faked.
//     Only JPEG, PNG, WebP and GIF are accepted: formats every browser can display.
//   - Every photo gets a random stored name with OUR extension, so a user-supplied name
//     can never become a path ("../../server.js") or an executable type.
//   - Photos are served only through an authenticated route that checks the viewer can
//     see the issue (routes/issues.js), never as public static files.

import multer from "multer";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { badRequest } from "./errors.js";

export const MAX_PHOTOS = 5;
export const MAX_PHOTO_BYTES = 8 * 1024 * 1024; // 8 MB: a full-size phone photo fits

const DEFAULT_UPLOAD_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "data", "uploads");

export function uploadDir() {
  return process.env.UPLOAD_DIR || DEFAULT_UPLOAD_DIR;
}

/** multer middleware: up to MAX_PHOTOS files in the "photos" field, kept in memory. */
export const acceptPhotos = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: MAX_PHOTOS, fields: 20 },
}).array("photos", MAX_PHOTOS);

/**
 * multer middleware for a profile photo (roadmap phase 5): one file in the "photo" field.
 * As a list of one (req.files), because that's where the contract check looks for files.
 */
export const acceptProfilePhoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 0 },
}).array("photo", 1);

/**
 * Turn multer's limit errors into messages a person can act on.
 * @param {string} field the upload's form field: "photos" (issues) or "photo" (profile)
 */
export function describeMulterError(err, field = "photos") {
  if (field === "photo") {
    return err.code === "LIMIT_FILE_SIZE"
      ? `the photo must be at most ${MAX_PHOTO_BYTES / 1024 / 1024} MB`
      : `send one photo, in the "photo" field`;
  }
  switch (err.code) {
    case "LIMIT_FILE_SIZE":
      return `each photo must be at most ${MAX_PHOTO_BYTES / 1024 / 1024} MB`;
    case "LIMIT_FILE_COUNT":
    case "LIMIT_UNEXPECTED_FILE":
      return `you can attach at most ${MAX_PHOTOS} photos, in the "photos" field`;
    default:
      return `upload failed: ${err.message}`;
  }
}

const SIGNATURES = [
  { mime: "image/jpeg", ext: "jpg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/png", ext: "png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: "image/gif", ext: "gif", test: (b) => ["GIF87a", "GIF89a"].includes(b.subarray(0, 6).toString("latin1")) },
  { mime: "image/webp", ext: "webp", test: (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" },
];

/** @returns {{ mime: string, ext: string } | null} */
export function detectImageType(buffer) {
  if (!buffer || buffer.length < 12) return null;
  const match = SIGNATURES.find((s) => s.test(buffer));
  return match ? { mime: match.mime, ext: match.ext } : null;
}

/** Keep a display name safe and short: no path parts, no control characters. */
function cleanOriginalName(name) {
  const base = path.basename(String(name ?? "photo")).replace(/[\u0000-\u001f\u007f]/g, "");
  return base.slice(0, 200) || "photo";
}

/**
 * Check every uploaded file. Throws 400 if any of them isn't a supported image.
 *
 * @param {Array<{ buffer: Buffer, originalname: string, size: number }>} files from multer
 * @param {string} field the form field, named in the error: "photos" or "photo" (profile)
 * @returns {Array<{ storedName, originalName, mimeType, sizeBytes, data: Buffer }>}
 */
export function checkPhotos(files = [], field = "photos") {
  return files.map((f) => {
    const type = detectImageType(f.buffer);
    if (!type) {
      throw badRequest(`"${cleanOriginalName(f.originalname)}" isn't a JPEG, PNG, WebP or GIF image`, [
        { field, message: `"${cleanOriginalName(f.originalname)}" must be a JPEG, PNG, WebP or GIF image` },
      ]);
    }
    return {
      storedName: `${randomBytes(16).toString("hex")}.${type.ext}`,
      originalName: cleanOriginalName(f.originalname),
      mimeType: type.mime,
      sizeBytes: f.size,
      data: f.buffer,
    };
  });
}

/** Where a photo saved before migration 004 lives on disk. */
export function photoFilePath(storedName) {
  return path.join(uploadDir(), path.basename(storedName));
}
