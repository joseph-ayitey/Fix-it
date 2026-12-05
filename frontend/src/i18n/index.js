// Translations (roadmap phase 5): the whole interface in English, Spanish or French.
//
// Texts live in src/i18n/locales/<language>/<namespace>.js, one file per page or area,
// each exporting a flat object: { key: "text" }. Code asks for "namespace.key":
//
//   t("profile.title")                          -> "Your profile"
//   t("issues.count", { count: 3 })             -> "3 issues" (plural forms, see below)
//   t("header.signedInAs", { role: "tenant" })  -> "Signed in as tenant"
//
// - {name} in a text is replaced by vars.name.
// - A text can be an object of plural forms, chosen with vars.count by the language's
//   own rules (Intl.PluralRules): { one: "{count} issue", other: "{count} issues" }.
//   French and Spanish may also have "many"; "other" is the fallback.
// - A missing text falls back to English, then to the key itself (and a warning in
//   development), so a forgotten translation never breaks a page.
// - rich() handles texts with markup, e.g. "Use <b>Find a worker</b>".
//
// English is bundled with the app; Spanish and French are separate files, downloaded
// only by people who choose them. The language is module state (getLanguage()), not
// React state: LanguageProvider re-mounts the app when it changes, so every t() call,
// in components and in plain functions like labels.js, sees the new language at once.

import { cloneElement, isValidElement } from "react";

const english = import.meta.glob("./locales/en/*.js", { eager: true, import: "default" });
const others = import.meta.glob(["./locales/es/*.js", "./locales/fr/*.js"], { import: "default" });

/** The languages offered, each named in its own language. */
export const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "es", name: "Español" },
  { code: "fr", name: "Français" },
];

/** Dates and numbers per language. British English: dates as 15/03/2027, not 03/15/2027. */
export const LOCALES = { en: "en-GB", es: "es-ES", fr: "fr-FR" };

const STORAGE_KEY = "fixit-language";

export const isSupported = (code) => LANGUAGES.some((l) => l.code === code);

/** { "./locales/en/profile.js": {...} } -> { profile: {...} } */
function byNamespace(modules) {
  return Object.fromEntries(Object.entries(modules).map(([path, dict]) => [path.match(/([\w-]+)\.js$/)[1], dict]));
}

const loaded = { en: byNamespace(english) };
let current = "en";

export const getLanguage = () => current;
/** The locale for Intl formatting in the current language, e.g. "fr-FR". */
export const locale = () => LOCALES[current];

/** Download a language's texts (once). English is always there. */
export async function loadLanguage(code) {
  if (loaded[code]) return;
  const files = Object.entries(others).filter(([path]) => path.startsWith(`./locales/${code}/`));
  const dicts = await Promise.all(files.map(async ([path, load]) => [path, await load()]));
  loaded[code] = byNamespace(Object.fromEntries(dicts));
}

/** Use a language that loadLanguage() has loaded, and remember the choice in this browser. */
export function setLanguage(code) {
  current = code;
  document.documentElement.lang = code;
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    // private mode or blocked storage: the choice lasts until the page is reloaded
  }
}

/** The language to start with: chosen before in this browser, else the browser's own, else English. */
export function initialLanguage() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isSupported(stored)) return stored;
  } catch {
    // storage blocked: fall through to the browser's languages
  }
  const wanted = (typeof navigator !== "undefined" && (navigator.languages?.length ? navigator.languages : [navigator.language])) || [];
  for (const tag of wanted) {
    const code = String(tag ?? "").slice(0, 2).toLowerCase();
    if (isSupported(code)) return code;
  }
  return "en";
}

function lookup(key) {
  const dot = key.indexOf(".");
  const ns = key.slice(0, dot);
  const name = key.slice(dot + 1);
  return loaded[current]?.[ns]?.[name] ?? loaded.en[ns]?.[name];
}

/** The text for `key` in the current language, with {placeholders} filled from `vars`. */
export function t(key, vars = {}) {
  let value = lookup(key);
  if (value === undefined) {
    if (import.meta.env.DEV) console.warn(`[i18n] missing text: ${key}`);
    return key;
  }
  if (typeof value === "object") {
    const form = new Intl.PluralRules(LOCALES[current]).select(Number(vars.count ?? 0));
    value = value[form] ?? value.other;
  }
  return value.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
}

/**
 * A text with simple markup, as React children: `parts` maps each tag to a function
 * that wraps its content. Tags can't be nested.
 *   rich("team.howToHire", { b: (text) => <strong>{text}</strong> })
 *   "To hire someone, use <b>Find a worker</b>." -> ["To hire someone, use ", <strong>…</strong>, "."]
 */
export function rich(key, parts, vars = {}) {
  const text = t(key, vars);
  const out = [];
  const tag = /<(\w+)>(.*?)<\/\1>/g;
  let last = 0;
  let match;
  let n = 0;
  while ((match = tag.exec(text))) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const wrap = parts[match[1]];
    const content = wrap ? wrap(match[2], n) : match[2];
    out.push(isValidElement(content) ? cloneElement(content, { key: content.key ?? `rich-${n}` }) : content);
    n++;
    last = tag.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** A number in the current language: 5.5 -> "5,5" in Spanish and French. */
export const formatNumber = (n, options) => new Intl.NumberFormat(LOCALES[current], options).format(n);

/** Whether `key` has a text (in the current language or English). */
export const exists = (key) => lookup(key) !== undefined;
