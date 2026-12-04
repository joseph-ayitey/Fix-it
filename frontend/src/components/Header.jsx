import { NavLink } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { navLinks } from "../labels.js";
import ThemeToggle from "./ThemeToggle.jsx";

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
            <nav className="nav" aria-label="Account">
              <NavLink to="/login">Sign in</NavLink>
              <NavLink to="/signup" className="button button--small">
                Create account
              </NavLink>
            </nav>
          )}
          {user && (
            <nav className="nav" aria-label="Main">
              <NavLink to="/" end>
                Dashboard
              </NavLink>
              {navLinks(user.role).map((link) => (
                <NavLink key={link.to} to={link.to}>
                  {link.label}
                </NavLink>
              ))}
              <span className="nav__user" title={user.email}>
                {user.name} <span className="badge">{user.role}</span>
              </span>
              <button type="button" className="button--ghost button--small" onClick={signOut}>
                Sign out
              </button>
            </nav>
          )}
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
