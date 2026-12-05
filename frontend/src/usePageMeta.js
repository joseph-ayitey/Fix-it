import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { t } from "./i18n/index.js";

const SITE = "FixIt";

// Public pages: the only ones search engines should list. Everything else is private
// (your dashboard, issues, properties), so it's marked noindex. robots.txt says the same
// for crawlers that don't run JavaScript. Titles are in the current language (i18n/locales/<language>/meta.js).
const PUBLIC_TITLES = {
  "/": () => t("meta.home"),
  "/login": () => `${t("meta.login")} · ${SITE}`,
  "/signup": () => `${t("meta.signup")} · ${SITE}`,
};

const PRIVATE_TITLES = [
  [/^\/$/, "dashboard"],
  [/^\/issues\/new$/, "newIssue"],
  [/^\/issues\/\d+$/, "issue"],
  [/^\/issues$/, "issues"],
  [/^\/properties\/new$/, "newProperty"],
  [/^\/properties\/\d+$/, "property"],
  [/^\/properties$/, "properties"],
  [/^\/join$/, "join"],
  [/^\/team$/, "team"],
  [/^\/profile$/, "profile"],
];

function setRobots(content) {
  let tag = document.querySelector('meta[name="robots"]');
  if (!tag) {
    tag = document.createElement("meta");
    tag.name = "robots";
    document.head.appendChild(tag);
  }
  tag.content = content;
}

/**
 * Keeps the browser tab title and the robots meta tag right for the current page.
 * Titles help people with many tabs open, screen readers (the title is announced), and
 * search results. `signedIn` matters for "/": the landing page when signed out (public),
 * your dashboard when signed in (private).
 */
export function usePageMeta(signedIn) {
  const { pathname } = useLocation();
  useEffect(() => {
    const isPublic = pathname in PUBLIC_TITLES && !(pathname === "/" && signedIn);
    if (isPublic) {
      document.title = PUBLIC_TITLES[pathname]();
      setRobots("index, follow");
      return;
    }
    const match = PRIVATE_TITLES.find(([pattern]) => pattern.test(pathname));
    document.title = `${t(`meta.${match ? match[1] : "notFound"}`)} · ${SITE}`;
    setRobots("noindex, nofollow");
  }, [pathname, signedIn]);
}
