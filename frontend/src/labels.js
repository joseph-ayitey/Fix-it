// Human wording for the API's enum values, kept in one place. The words themselves are
// in i18n/locales/<language>/labels.js (roadmap phase 5). The maps below look the word up
// each time they're read, so STATUS_LABELS[status] is always in the current language.

import { formatNumber, locale, t } from "./i18n/index.js";

/** { key: translated text } for every key, read fresh on each access (and by Object.entries). */
function translatedMap(prefix, keys) {
  const map = {};
  for (const key of keys) Object.defineProperty(map, key, { enumerable: true, get: () => t(`labels.${prefix}_${key}`) });
  return Object.freeze(map);
}

const STATUSES = ["open", "in_progress", "resolved", "closed"];
export const STATUS_LABELS = translatedMap("status", STATUSES);
export const STATUS_SHORT = translatedMap("statusShort", STATUSES);

export const CATEGORY_LABELS = translatedMap("category", ["plumbing", "electrical", "heating", "appliance", "structural", "pest", "security", "other"]);

/**
 * The main menu links each role sees, in order. A label of null means that role has no
 * such page. Roles: "landlord", "tenant", "worker".
 */
export function navLinks(role) {
  return [
    { to: "/issues", label: t(role === "worker" ? "labels.nav_jobs" : "labels.nav_issues") },
    { to: "/properties", label: { landlord: t("labels.nav_properties"), tenant: t("labels.nav_myHome") }[role] ?? null },
    { to: "/team", label: { landlord: t("labels.nav_team"), worker: t("labels.nav_landlords") }[role] ?? null },
  ].filter((link) => link.label);
}

const URGENCIES = ["low", "normal", "urgent"];
export const URGENCY_LABELS = translatedMap("urgency", URGENCIES);
export const URGENCY_HINTS = translatedMap("urgencyHint", URGENCIES);

// The keys must match backend/src/utils/people.js.
const TRADE_KEYS = ["plumber", "electrician", "heating_engineer", "appliance_repair", "builder", "locksmith", "pest_control", "handyman"];
export const TRADES = translatedMap("trade", TRADE_KEYS);

// The API sends some trades as English words only ("tradeLabel": "Plumber"). This finds
// the trade for such a word, to show it in the current language.
const ENGLISH_TRADES = { plumber: "Plumber", electrician: "Electrician", heating_engineer: "Heating engineer", appliance_repair: "Appliance repair", builder: "Builder", locksmith: "Locksmith", pest_control: "Pest control", handyman: "Handyman" };

/** An API `tradeLabel` ("Plumber") in the current language; unknown words are kept as they are. */
export function tradeName(tradeLabel) {
  if (!tradeLabel) return tradeLabel;
  const key = Object.keys(ENGLISH_TRADES).find((k) => ENGLISH_TRADES[k] === tradeLabel);
  return key ? TRADES[key] : tradeLabel;
}

/** "Landlord", "Tenant", "Worker" */
export const ROLE_LABELS = translatedMap("role", ["landlord", "tenant", "worker"]);

/** The trade pre-selected in "Find a worker" for each issue category. */
export const TRADE_FOR_CATEGORY = {
  plumbing: "plumber",
  electrical: "electrician",
  heating: "heating_engineer",
  appliance: "appliance_repair",
  structural: "builder",
  pest: "pest_control",
  security: "locksmith",
  other: "handyman",
};

/** What each status button says, from the viewer's point of view. */
const TRANSITIONS = { tenant: ["closed", "open"], sendBack: ["in_progress", "closed"], work: ["in_progress", "resolved"] };

export function transitionLabel(to, role, fromStatus) {
  const group = role === "tenant" ? "tenant" : role === "landlord" && fromStatus === "resolved" ? "sendBack" : "work";
  return TRANSITIONS[group].includes(to) ? t(`labels.transition_${group}_${to}`) : to;
}

/** "Marc R. · Plumber" */
export function workerLabel(worker) {
  if (!worker) return null;
  return worker.tradeLabel ? `${worker.name} · ${tradeName(worker.tradeLabel)}` : worker.name;
}

/** Who still has to confirm a resolved issue: e.g. ["tenant", "landlord"]. */
export function pendingConfirmations(issue) {
  if (issue.status !== "resolved" || !issue.confirmations) return [];
  return ["tenant", "landlord"].filter((who) => !issue.confirmations[who]);
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "3 days", "5 hours", "less than a minute" */
export function duration(ms) {
  if (ms < MINUTE) return t("labels.lessThanAMinute");
  if (ms < HOUR) return t("labels.minutes", { count: Math.floor(ms / MINUTE) });
  if (ms < DAY) return t("labels.hours", { count: Math.floor(ms / HOUR) });
  return t("labels.days", { count: Math.floor(ms / DAY) });
}

/** "3 days ago", "just now" */
export function ago(iso, now = Date.now()) {
  const ms = now - Date.parse(iso);
  return ms < MINUTE ? t("labels.justNow") : t("labels.ago", { duration: duration(ms) });
}

/** A date and time in the current language, day before month: "4 Dec 2026, 21:24". */
export function formatDate(iso) {
  return new Date(iso).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" });
}

/**
 * The one-line "where does this stand" message for an issue, the thing both sides
 * argue about without FixIt: how long has it been waiting, and on whom.
 */
export function waitingText(issue, now = Date.now()) {
  if (issue.status === "closed") return t("labels.waiting_closed", { ago: ago(issue.closedAt, now) });
  if (issue.status === "resolved") {
    const waiting = pendingConfirmations(issue);
    const who = t(waiting.length === 2 ? "labels.waiting_who_both" : `labels.waiting_who_${waiting[0] ?? "none"}`);
    return t("labels.waiting_resolved", { ago: ago(issue.resolvedAt, now), who });
  }
  if (!issue.acknowledgedAt) return t("labels.waiting_noResponse", { duration: duration(now - Date.parse(issue.createdAt)) });
  const responded = duration(Date.parse(issue.acknowledgedAt) - Date.parse(issue.createdAt));
  return t("labels.waiting_responded", { responded, open: duration(now - Date.parse(issue.createdAt)) });
}

export const propertyName = (p) => p.label || p.streetAddress || p.addressInput || p.address;

/** Issue inbox sort orders (GET /issues `sort`). */
export const SORT_LABELS = translatedMap("sort", ["priority", "newest", "updated"]);

/**
 * A median from GET /dashboard/stats, in hours, as words: "40 min", "5.5 hours",
 * "3.2 days". `null` means there was nothing to measure yet.
 */
export function formatHours(hours) {
  if (hours === null || hours === undefined) return null;
  if (hours < 1) return t("labels.hoursShort_min", { n: Math.max(1, Math.round(hours * 60)) });
  if (hours < 48) {
    const n = hours < 10 ? Math.round(hours * 10) / 10 : Math.round(hours);
    return t("labels.hoursShort_hours", { count: n, n: formatNumber(n) });
  }
  const days = hours / 24;
  const n = days < 10 ? Math.round(days * 10) / 10 : Math.round(days);
  return t("labels.hoursShort_days", { count: n, n: formatNumber(n) });
}

/** "16 Nov" for a week start date ("2026-11-16", a date without a time). */
export function shortDate(isoDate) {
  // Parse as UTC midnight and format in UTC, so the label is the same day in every time zone.
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString(locale(), { day: "numeric", month: "short", timeZone: "UTC" });
}

/**
 * One line for an event in the dashboard's activity feed (GET /dashboard/activity),
 * after the actor's name: "commented", "assigned Marc R. (Plumber)", …
 */
export function describeActivity(event) {
  const photos = event.photoCount ?? 0;
  const withPhotos = photos ? t("labels.withPhotos", { count: photos }) : "";
  const worker = event.subject
    ? `${event.subject.name}${event.subject.tradeLabel ? ` (${tradeName(event.subject.tradeLabel)})` : ""}`
    : t("labels.activity_aWorker");
  switch (event.type) {
    case "reported":
      return t("labels.activity_reported", { withPhotos });
    case "comment":
      return event.excerpt ? t("labels.activity_commented", { withPhotos }) : t("labels.activity_addedPhotos", { count: photos });
    case "status_change":
      return event.toStatus ? t("labels.activity_movedTo", { status: STATUS_SHORT[event.toStatus] }) : t("labels.activity_changedStatus");
    case "assigned":
      return t("labels.activity_assigned", { worker });
    case "unassigned":
      return t("labels.activity_unassigned", { worker });
    case "confirmed":
      return t(event.actor.role === "landlord" ? "labels.activity_approved" : "labels.activity_confirmed");
    case "offer_sent":
      return t("labels.activity_offerSent", { worker });
    case "offer_accepted":
      return t("labels.activity_offerAccepted");
    case "offer_declined":
      return t("labels.activity_offerDeclined");
    case "offer_withdrawn":
      return t("labels.activity_offerWithdrawn", { worker });
    case "account_deactivated":
      return t("labels.activity_deactivated");
    default:
      return t("labels.activity_updated");
  }
}

/**
 * What a property's map pin says: "urgent" (urgent open issues), "open" (open issues)
 * or "clear" (nothing open). Shared by the map, its legend and the property cards.
 * (Kept here rather than in PropertyMap.jsx, which tests replace with a stub.)
 */
export function pinState(p) {
  if (p.urgentIssueCount > 0) return "urgent";
  if (p.openIssueCount > 0) return "open";
  return "clear";
}

export const PIN_LABELS = translatedMap("pin", ["urgent", "open", "clear"]);
