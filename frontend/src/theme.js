import { useSyncExternalStore } from "react";

// Light or dark. The source of truth is <html data-theme="...">, which styles.css reads.
// index.html sets it before the first paint (no white flash for dark-mode visitors); this
// module keeps it up to date afterwards.
//
// Until someone flips the switch, the theme follows their system setting, live. Once they
// choose, that choice is remembered in this browser (localStorage) and wins from then on.

const KEY = "fixit-theme";
const listeners = new Set();
const media = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

function storedTheme() {
  try {
    const value = localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : null;
  } catch {
    return null; // private mode or blocked storage: just follow the system
  }
}

function systemTheme() {
  return media?.matches ? "dark" : "light";
}

export function currentTheme() {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function apply(theme) {
  document.documentElement.dataset.theme = theme;
  listeners.forEach((notify) => notify());
}

/** Switch theme and remember the choice. Colours fade briefly unless motion is reduced. */
export function setTheme(theme) {
  const root = document.documentElement;
  const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!reduceMotion) {
    root.classList.add("theme-switching");
    window.setTimeout(() => root.classList.remove("theme-switching"), 350);
  }
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Can't remember it, but still switch for this visit.
  }
  apply(theme);
}

// Covers anything index.html's script didn't (tests, or a page loaded without it).
if (typeof document !== "undefined" && !document.documentElement.dataset.theme) {
  document.documentElement.dataset.theme = storedTheme() ?? systemTheme();
}
media?.addEventListener?.("change", () => {
  if (!storedTheme()) apply(systemTheme());
});

function subscribe(notify) {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** @returns {["light"|"dark", (theme: "light"|"dark") => void]} */
export function useTheme() {
  return [useSyncExternalStore(subscribe, currentTheme, () => "light"), setTheme];
}
