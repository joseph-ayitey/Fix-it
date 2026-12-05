import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { navLinks, ROLE_LABELS } from "../labels.js";
import Avatar from "./Avatar.jsx";
import ThemeToggle from "./ThemeToggle.jsx";
import { t } from "../i18n/index.js";
import { LanguageSwitcher } from "../i18n/LanguageProvider.jsx";

/**
 * The signed-in person's photo and name, opening a small panel: who you're signed in as,
 * your profile, and sign out (roadmap phase 5). A disclosure button, not an ARIA menu:
 * Tab moves through the panel, Escape or a click outside closes it.
 */
function AccountMenu({ user, signOut }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const buttonRef = useRef(null);
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]); // close after going to another page

  useEffect(() => {
    if (!open) return;
    const onPointer = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="account" ref={ref}>
      <button
        ref={buttonRef}
        type="button"
        className="account__button button--ghost"
        aria-expanded={open}
        aria-controls="account-panel"
        onClick={() => setOpen((o) => !o)}
      >
        <Avatar name={user.name} photoUrl={user.photoUrl} size="medium" />
        <span className="account__name">{user.name}</span>
        <span className="account__caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div id="account-panel" className="account__panel">
          <p className="account__who">
            {t("header.signedInAs")} <span className="badge">{ROLE_LABELS[user.role]}</span>
            <span className="muted small account__email">{user.email}</span>
          </p>
          <Link to="/profile" className="account__link" onClick={() => setOpen(false)}>
            {t("header.profile")}
          </Link>
          <button type="button" className="account__link account__signout" onClick={signOut}>
            {t("header.signOut")}
          </button>
        </div>
      )}
    </div>
  );
}

export default function Header() {
  const { user, signOut } = useAuth();
  return (
    <header className="site-header">
      <div className="container site-header__inner">
        <NavLink to="/" className="brand">
          FixIt
        </NavLink>
        <div className="site-header__end">
          {!user && (
            <nav className="nav" aria-label={t("header.accountNav")}>
              <NavLink to="/login">{t("header.signIn")}</NavLink>
              <NavLink to="/signup" className="button button--small">
                {t("header.createAccount")}
              </NavLink>
            </nav>
          )}
          {user && (
            <>
              <nav className="nav" aria-label={t("header.mainNav")}>
                <NavLink to="/" end>
                  {t("header.dashboard")}
                </NavLink>
                {navLinks(user.role).map((link) => (
                  <NavLink key={link.to} to={link.to}>
                    {link.label}
                  </NavLink>
                ))}
              </nav>
              <AccountMenu user={user} signOut={signOut} />
            </>
          )}
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
