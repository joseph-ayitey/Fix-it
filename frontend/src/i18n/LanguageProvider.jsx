import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { getLanguage, initialLanguage, LANGUAGES, loadLanguage, setLanguage, t } from "./index.js";

// The chosen language, shared with the switcher, and kept in step with the account:
//   - a visitor's choice is remembered in this browser (i18n/index.js);
//   - signing in switches to the language saved on the account, so it follows the person
//     to every device;
//   - choosing a language while signed in saves it on the account (PATCH /auth/me).
// Changing the language re-mounts the app below (key={language}), so every text is
// rendered again in the new language, including those from plain functions.

const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const { user, replaceUser } = useAuth();
  const [language, setLanguageState] = useState(() => {
    const code = initialLanguage();
    if (code === "en") setLanguage("en");
    return code;
  });
  const [ready, setReady] = useState(language === "en");
  const syncedFor = useRef(null); // the account whose saved language has been applied

  const apply = useCallback(async (code) => {
    await loadLanguage(code);
    setLanguage(code);
    setLanguageState(code);
    setReady(true);
  }, []);

  // First load in Spanish or French: download those texts before showing anything, so
  // the page doesn't appear in English first.
  useEffect(() => {
    if (!ready) apply(language).catch(() => apply("en"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // On sign-in, the account's saved language wins.
  useEffect(() => {
    if (!user) {
      syncedFor.current = null;
      return;
    }
    if (syncedFor.current === user.id) return;
    syncedFor.current = user.id;
    if (user.language && user.language !== getLanguage()) apply(user.language).catch(() => {});
  }, [user, apply]);

  const choose = useCallback(
    async (code) => {
      await apply(code);
      if (user && user.language !== code) {
        try {
          replaceUser((await api.updateMe({ language: code })).user);
        } catch {
          // not saved on the account this time; it still applies in this browser
        }
      }
    },
    [apply, user, replaceUser],
  );

  const value = useMemo(() => ({ language, choose }), [language, choose]);
  if (!ready) return null;
  return (
    <LanguageContext.Provider value={value}>
      <Fragment key={language}>{children}</Fragment>
    </LanguageContext.Provider>
  );
}

/** { language, choose(code) }. Outside a provider (some tests), English and no switching. */
export function useLanguage() {
  return useContext(LanguageContext) ?? { language: "en", choose: async () => {} };
}

/** The header's language picker, each language named in its own language. */
export function LanguageSwitcher() {
  const { language, choose } = useLanguage();
  return (
    <span className="language-switch">
      <span className="language-switch__icon" aria-hidden="true">
        🌐
      </span>
      <select aria-label={t("common.language")} value={language} onChange={(e) => choose(e.target.value)}>
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} lang={l.code}>
            {l.name}
          </option>
        ))}
      </select>
    </span>
  );
}
