import { useTheme } from "../theme.js";
import Icon from "./Icons.jsx";

/** A sliding sun/moon switch between light and dark mode. */
export default function ThemeToggle() {
  const [theme, setTheme] = useTheme();
  const dark = theme === "dark";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      className="theme-switch"
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      <span className="theme-switch__track" aria-hidden="true">
        <Icon name="sun" size={14} className="theme-switch__icon theme-switch__icon--sun" />
        <Icon name="moon" size={14} className="theme-switch__icon theme-switch__icon--moon" />
        <span className="theme-switch__thumb">
          <Icon name={dark ? "moon" : "sun"} size={16} />
        </span>
      </span>
    </button>
  );
}
