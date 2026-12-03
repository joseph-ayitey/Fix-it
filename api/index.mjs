// Vercel entry point (decision record 0009). Vercel runs this file as a function for
// every /api/... request (see vercel.json); the website itself is served as static files
// from frontend/dist. Locally you don't need this: `npm run dev` in backend/ runs the same
// app as a normal server.
//
// Settings come from the Vercel project's environment variables: DATABASE_URL, JWT_SECRET,
// ASSISTANT_MODEL=off, NOMINATIM_USER_AGENT... (README, "Deploying").

import { appFromEnv } from "../backend/src/server.js";
import { initDb } from "../backend/src/db/index.js";
import { assertTokenConfig } from "../backend/src/utils/token.js";

assertTokenConfig(); // no JWT_SECRET: fail loudly in the logs instead of signing weak tokens
const app = appFromEnv();

export default async function handler(req, res) {
  // Connects and applies pending migrations once per instance; later requests reuse it.
  await initDb();
  return app(req, res);
}
