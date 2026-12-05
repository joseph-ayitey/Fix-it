import { api } from "../api.js";
import { useApi } from "../useApi.js";
import { t } from "../i18n/index.js";

// Developers get told how to fix it; everyone else gets a plain "try again soon".
const KEYS = import.meta.env.DEV
  ? { unreachable: "header.devUnreachable", noDatabase: "header.devNoDatabase" }
  : { unreachable: "header.unreachable", noDatabase: "header.noDatabase" };

/** Shows a warning across the top while the server or its database is down. */
export default function HealthBanner() {
  const { error, data } = useApi((signal) => api.health({ signal }), [], { live: true }); // the banner clears by itself once the server is back
  if (!error && data?.status !== "degraded") return null;
  return (
    <div className="banner banner--error banner--top" role="alert">
      {t(error && error.status !== 503 ? KEYS.unreachable : KEYS.noDatabase)}
    </div>
  );
}
