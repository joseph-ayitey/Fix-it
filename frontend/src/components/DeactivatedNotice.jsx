import { useEffect, useState } from "react";
import { t } from "../i18n/index.js";

// The goodbye after deactivating an account (roadmap phase 6). Kept in this tab's
// sessionStorage rather than in the route, because signing out and leaving the profile
// page happen at the same moment and either may win: wherever the person lands, it shows.

const KEY = "fixit-deactivated";

/** Call right after the account is deactivated, before signing out. */
export function markDeactivated() {
  try {
    sessionStorage.setItem(KEY, "1");
  } catch {
    // storage blocked: no goodbye message, everything else still works
  }
}

function wasMarked() {
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export default function DeactivatedNotice() {
  const [show] = useState(wasMarked);
  useEffect(() => {
    try {
      sessionStorage.removeItem(KEY); // once: not again after a reload
    } catch {
      // nothing to clean up
    }
  }, []);
  if (!show) return null;
  return (
    <div className="banner banner--success" role="status">
      {t("landing.deactivatedNotice")}
    </div>
  );
}
