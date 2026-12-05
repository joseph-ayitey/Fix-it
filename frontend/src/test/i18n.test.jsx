import { afterEach, describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../auth.jsx";
import App from "../App.jsx";
import { tokenStore } from "../api.js";
import { getLanguage, initialLanguage, loadLanguage, LANGUAGES, rich, setLanguage, t } from "../i18n/index.js";
import { translateMessage } from "../i18n/messages.js";
import { fakeFetch, page, tenantUser } from "./fakeFetch.js";

// Translations (roadmap phase 5): every text exists in every language, with the same
// placeholders, and the app switches language, remembers it, and saves it on the account.

const en = import.meta.glob("../i18n/locales/en/*.js", { eager: true, import: "default" });
const all = import.meta.glob("../i18n/locales/*/*.js", { eager: true, import: "default" });

const placeholders = (value) =>
  [...new Set((typeof value === "object" ? Object.values(value).join(" ") : value).match(/\{\w+\}|<\/?\w+>/g) ?? [])].sort();

afterEach(() => setLanguage("en"));

describe("every text in every language", () => {
  for (const [path, english] of Object.entries(en)) {
    const ns = path.match(/(\w+)\.js$/)[1];
    for (const { code } of LANGUAGES.filter((l) => l.code !== "en")) {
      it(`${code}/${ns}.js has exactly the English keys, with the same placeholders`, () => {
        const other = all[`../i18n/locales/${code}/${ns}.js`];
        expect(other, `missing file i18n/locales/${code}/${ns}.js`).toBeTruthy();
        expect(Object.keys(other).sort()).toEqual(Object.keys(english).sort());
        for (const [key, value] of Object.entries(english)) {
          expect(typeof other[key], `${code}/${ns}.${key}: plural forms must stay an object`).toBe(typeof value);
          if (typeof value === "object") expect(other[key].other, `${code}/${ns}.${key} needs an "other" form`).toBeTruthy();
          expect(placeholders(other[key]), `${code}/${ns}.${key}`).toEqual(placeholders(value));
        }
      });
    }
  }
});

describe("t()", () => {
  it("fills placeholders, picks plural forms per language, and falls back to English then the key", async () => {
    expect(t("labels.days", { count: 1 })).toBe("1 day");
    expect(t("labels.days", { count: 3 })).toBe("3 days");
    await loadLanguage("fr");
    setLanguage("fr");
    expect(t("labels.days", { count: 0 })).toBe("0 jour"); // French: 0 is singular
    expect(t("labels.ago", { duration: "2 jours" })).toBe("il y a 2 jours");
    expect(t("nope.missing")).toBe("nope.missing");
  });

  it("rich() turns markup into elements", () => {
    const parts = rich("labels.activity_assigned", {}, { worker: "<b>Marc</b>" });
    expect(parts).toEqual(["assigned ", "Marc"]); // unknown tag: just its text
  });

  it("translates the API's common English messages", async () => {
    await loadLanguage("es");
    setLanguage("es");
    expect(translateMessage("is required")).toBe("es obligatorio");
    expect(translateMessage("must NOT have fewer than 3 characters")).toBe("debe tener al menos 3 caracteres");
    expect(translateMessage("something the API never said before")).toBe("something the API never said before");
  });
});

describe("choosing a language", () => {
  function renderApp(path) {
    return render(
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );
  }

  it("starts in the browser's language when it's one we have", () => {
    const original = Object.getOwnPropertyDescriptor(window.navigator, "languages");
    Object.defineProperty(window.navigator, "languages", { value: ["fr-BE", "en"], configurable: true });
    expect(initialLanguage()).toBe("fr");
    Object.defineProperty(window.navigator, "languages", { value: ["de-DE"], configurable: true });
    expect(initialLanguage()).toBe("en");
    if (original) Object.defineProperty(window.navigator, "languages", original);
    else delete window.navigator.languages;
  });

  it("a visitor switches to Spanish, and it's remembered in this browser", async () => {
    fakeFetch({ "GET /health": () => ({ body: { status: "ok", database: "up" } }) });
    const user = userEvent.setup();
    renderApp("/login");
    await user.selectOptions(await screen.findByLabelText("Language"), "es");
    const nav = await screen.findByRole("navigation", { name: "Cuenta" });
    expect(within(nav).getByRole("link", { name: "Iniciar sesión" })).toBeInTheDocument();
    expect(localStorage.getItem("fixit-language")).toBe("es");
    expect(document.documentElement.lang).toBe("es");
    expect(getLanguage()).toBe("es");
  });

  it("signing in switches to the account's language; choosing another saves it on the account", async () => {
    tokenStore.set("token");
    const patches = [];
    const me = { ...tenantUser, language: "fr", phone: null, photoUrl: null, accessNotes: null, visitTimes: null };
    fakeFetch({
      "GET /health": () => ({ body: { status: "ok", database: "up" } }),
      "GET /auth/me": () => ({ body: { user: me } }),
      "GET /issues": () => page([]),
      "PATCH /auth/me": (_u, init) => {
        patches.push(JSON.parse(init.body));
        return { body: { user: { ...me, ...JSON.parse(init.body) } } };
      },
    });
    const user = userEvent.setup();
    renderApp("/issues");
    expect(await screen.findByRole("link", { name: "Signalements" })).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Langue"), "en");
    expect(await screen.findByRole("link", { name: "Issues" })).toBeInTheDocument();
    expect(patches).toEqual([{ language: "en" }]);
  });
});
