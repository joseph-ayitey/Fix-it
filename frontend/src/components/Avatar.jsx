import { useEffect, useState } from "react";
import { api } from "../api.js";

// A person's profile photo, or their initials when they have none (roadmap phase 5).
// Photos need the sign-in token, so they're fetched as blobs (like issue photos). Each
// photo address is fetched once and shared by every Avatar that shows it: a timeline
// with twenty entries by the same person makes one request, not twenty. A new photo
// gets a new address (?v=...), so the cache never shows an old one.
const cache = new Map(); // photoUrl -> Promise<object URL>

/** Forget every loaded photo, e.g. on sign-out, so the next person in this tab re-checks access. */
export function clearAvatarCache() {
  for (const p of cache.values()) p.then(URL.revokeObjectURL, () => {});
  cache.clear();
}

/** "Anna Soler" -> "AS", "Marc R." -> "MR", "Pau" -> "P" */
export function initials(name) {
  const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts.at(-1)[0] : "";
  return (first + last).toUpperCase();
}

function load(photoUrl) {
  if (!cache.has(photoUrl)) {
    const p = api.photoBlob(photoUrl).then((blob) => URL.createObjectURL(blob));
    p.catch(() => cache.delete(photoUrl)); // failed: try again next time it's shown
    cache.set(photoUrl, p);
  }
  return cache.get(photoUrl);
}

/**
 * Decorative: the person's name is always written next to it, so screen readers skip it.
 * size: "small" (lists, timeline), "medium" (header), "large" (profile page).
 */
export default function Avatar({ name, photoUrl, size = "small" }) {
  const [src, setSrc] = useState(null);

  useEffect(() => {
    setSrc(null);
    if (!photoUrl) return;
    let live = true;
    load(photoUrl).then(
      (url) => live && setSrc(url),
      () => {}, // no photo after all: the initials stay
    );
    return () => {
      live = false;
    };
  }, [photoUrl]);

  return (
    <span className={`avatar avatar--${size}`} aria-hidden="true">
      {src ? <img src={src} alt="" /> : initials(name)}
    </span>
  );
}
