import { api } from "../api.js";
import { useApi } from "../useApi.js";

// Developers get told how to fix it; everyone else gets a plain "try again soon".
const MESSAGES = import.meta.env.DEV
  ? {
      unreachable: "Can't reach the FixIt server. Start it with `npm run dev` in backend/.",
      noDatabase: "The server is running but can't reach PostgreSQL. Start it with `docker compose up -d db` in backend/.",
    }
  : {
      unreachable: "Can't reach FixIt right now. Check your connection, or try again in a minute.",
      noDatabase: "FixIt is having trouble right now. Please try again in a minute.",
    };

/** Shows a warning across the top while the server or its database is down. */
export default function HealthBanner() {
  const { error, data } = useApi((signal) => api.health({ signal }), [], { live: true }); // the banner clears by itself once the server is back
  if (!error && data?.status !== "degraded") return null;
  return (
    <div className="banner banner--error banner--top" role="alert">
      {error && error.status !== 503 ? MESSAGES.unreachable : MESSAGES.noDatabase}
    </div>
  );
}
