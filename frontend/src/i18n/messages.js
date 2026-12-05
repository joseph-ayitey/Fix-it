// The API writes its error messages in English (docs/problems.md). The common ones are
// translated here, matched by their wording; anything else is shown as the API wrote it.
// Code never branches on these texts: only on `status` and the problem `type`.

import { exists, getLanguage, t } from "./index.js";
import { problemKind } from "../api.js";

/** [pattern, key, (match) => vars] for field messages and frequent details. */
const PATTERNS = [
  [/^is required$|^must have required property '.+'$/, "errors.required"],
  [/^is required for workers$/, "errors.requiredForWorkers"],
  [/^is only for (worker|landlord|tenant) accounts$/, "errors.onlyForRole", (m) => ({ role: t(`labels.role_${m[1]}`) })],
  [/^must be at least (\d+) characters$|^must NOT have fewer than (\d+) characters$/, "errors.minLength", (m) => ({ count: Number(m[1] ?? m[2]) })],
  [/^must be at most (\d+) characters$|^must NOT have more than (\d+) characters$/, "errors.maxLength", (m) => ({ count: Number(m[1] ?? m[2]) })],
  [/^must be a valid email address$|^must match format "email"$/, "errors.email"],
  [/^must be one of: .*$|^must be equal to one of the allowed values$/, "errors.oneOf"],
  [/^must match pattern .*$/, "errors.pattern"],
  [/^is incorrect$/, "errors.incorrect"],
  [/^must be a positive integer$|^must be integer$/, "errors.integer"],
  [/^must be true or false$|^must be boolean$/, "errors.boolean"],
  [/^"(.+)" must be a JPEG, PNG, WebP or GIF image$/, "errors.notImage", (m) => ({ name: m[1] })],
  [/^email or password is incorrect$/, "errors.wrongLogin"],
  [/^an account with that email already exists$/, "errors.emailTaken"],
  [/^your current password is incorrect$/, "errors.wrongCurrentPassword"],
  [/^your session has expired\. Please sign in again$/, "errors.sessionExpired"],
  [/^is kept for deactivated accounts$/, "errors.formerName"],
  [/^you still have homes with tenants or unfinished issues\. Sort those out first$/, "errors.landlordHasHomes"],
];

/** One message from the API (a field error or a `detail`) in the current language. */
export function translateMessage(message) {
  if (!message || getLanguage() === "en") return message;
  for (const [pattern, key, vars] of PATTERNS) {
    const match = pattern.exec(message);
    if (match) return t(key, vars ? vars(match) : {});
  }
  return message;
}

/**
 * What to show for an error from api.js: its message, translated where we can. For
 * validation errors the fields are listed next to the form, so outside English this
 * says so instead of repeating the API's English summary.
 */
export function errorText(error) {
  if (!error) return "";
  if (getLanguage() === "en") return error.message;
  if (error.errors?.length) return t("errors.checkFields");
  const translated = translateMessage(error.detail ?? error.message);
  if (translated !== (error.detail ?? error.message)) return translated;
  const kind = problemKind(error);
  if (!error.detail && kind && exists(`errors.title_${kind}`)) return t(`errors.title_${kind}`);
  return error.message;
}
