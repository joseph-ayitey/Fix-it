# 0011: The interface in English, Spanish and French

- **Status:** Accepted
- **Date:** 05/12/2026

## Context
Roadmap phase 5: FixIt is for people from many countries, so everyone should be able to
use it in their own language, chosen from the very first page (before signing up), and
kept when they sign in on another device. The app had about 600 English texts spread
over 30 files, plus English words from the API (trade names, error messages).

## Decision
- **Our own small translation module** (`frontend/src/i18n/index.js`, about 150 lines)
  instead of a library: `t("namespace.key", vars)` with `{placeholders}`, plural forms
  chosen by `Intl.PluralRules` (French says "0 jour", English "0 days"), and `rich()` for
  texts with a link or bold words in them. A missing text falls back to English, then to
  the key, so a forgotten translation never breaks a page.
- **One dictionary file per page or area and language:** `i18n/locales/<en|es|fr>/<namespace>.js`.
  A test checks that every Spanish and French file has exactly the English keys, with
  the same placeholders and markup.
- **English is bundled; Spanish and French are downloaded only by people who choose
  them**, so the landing page stays as fast as before for everyone else.
- **Changing the language re-mounts the app** (`LanguageProvider`, `key={language}`).
  The current language is module state, so plain functions (`labels.js`) translate too,
  without passing the language around. A form being filled in is reset when someone
  switches language, which is rare.
- **Which language:** the one chosen before in this browser (localStorage), else the
  browser's own language if it's one of the three, else English. A new account starts
  in the visitor's language. Signing in switches to the account's saved language
  (`users.language`, migration 006); choosing another one while signed in saves it.
- **Dates and numbers** use the language's own format, with the day before the month in
  all three: `en-GB`, `es-ES`, `fr-FR`.
- **The API keeps speaking English.** Its common messages ("is required", "must be at
  least 8 characters", "email or password is incorrect") are translated in the browser
  by matching their wording (`i18n/messages.js`); rarer ones are shown as the API wrote
  them. Trade names the API sends as English words (`tradeLabel`) are translated through
  their trade.
- **The report check's findings** are sent as data next to the English message, and
  written in the tenant's language by the browser (see Consequences).
- **What people write themselves stays as they wrote it:** issue descriptions,
  comments, offer messages, notes.

## Alternatives considered
- **react-i18next:** the usual choice and very capable, but it adds two packages for
  what the app needs, which is a lookup, placeholders and plurals. The project prefers
  only what it really needs. The dictionary files would move over almost unchanged if
  that changes.
- **Translating on the server (`Accept-Language`):** every message would be right, but
  every endpoint and the contract tests would need it, for texts the browser can mostly
  translate on its own.
- **Language in the URL (`/es/issues`):** good for search engines, but only the landing
  page is public, and it would touch every link and route.

## Consequences
- New texts must be added in three files. The key test fails until they are.
- The translations were written without a native-speaker review. Someone fluent should
  read the Spanish and French before real users see them.
- The report check's rules (decision record 0005) are kept in step with the languages:
  danger signs are recognised in English, Spanish and French reports (matched without
  accents), the duplicate check ignores filler words in all three, and each suggestion
  and step carries what was found as data (`signs`, `issue`, counts). In Spanish and
  French the web app writes the message from that data, safety advice included; in
  English it shows the server's text, which may include the AI's own reason. Adding a
  language means adding its danger-word patterns too.
