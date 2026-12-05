// Error messages: from the API client, and translations of the API's English ones
// (src/i18n/messages.js).
export default {
  unreachable: "Can't reach the FixIt server. Is the backend running?",
  unexpectedResponse: "Unexpected response from the server (HTTP {status})",
  requestFailed: "Request failed (HTTP {status})",
  photosTooLarge: "Your photos add up to {total} MB, more than the {max} MB that can be sent at once. Remove one or two and try again.",
  photoLoadFailed: "Couldn't load photo (HTTP {status})",
  checkFields: "Some fields need changing: see the messages next to them.",

  required: "is required",
  requiredForWorkers: "is required for workers",
  onlyForRole: "is only for accounts of type: {role}",
  minLength: { one: "must be at least {count} character", other: "must be at least {count} characters" },
  maxLength: { one: "must be at most {count} character", other: "must be at most {count} characters" },
  email: "must be a valid email address",
  oneOf: "isn't one of the choices",
  pattern: "contains characters that aren't allowed",
  incorrect: "is incorrect",
  integer: "must be a whole number",
  boolean: "must be yes or no",
  notImage: "\"{name}\" must be a JPEG, PNG, WebP or GIF image",
  wrongLogin: "email or password is incorrect",
  emailTaken: "an account with that email already exists",
  wrongCurrentPassword: "your current password is incorrect",
  sessionExpired: "your session has expired. Please sign in again",

  "title_validation-error": "Some fields are invalid",
  title_unauthorized: "You need to sign in",
  title_forbidden: "You're not allowed to do this",
  "title_not-found": "Not found",
  "title_method-not-allowed": "This action isn't available here",
  title_conflict: "This clashes with something that already exists",
  "title_idempotency-request-in-progress": "This is still being sent. Wait a moment",
  "title_payload-too-large": "That's too large to send",
  "title_unsupported-media-type": "That file type isn't supported",
  "title_idempotency-key-reused": "This was already sent with different details",
  "title_internal-error": "Something went wrong on the server",
  "title_service-unavailable": "The service is unavailable right now. Try again in a minute",

  // Deactivating an account (roadmap phase 6).
  formerName: "is kept for deactivated accounts",
  landlordHasHomes: "you still have homes with tenants or unfinished issues. Sort those out first",
};
