# 0009: Deploy to Vercel (website + API) and Neon (PostgreSQL), photos in the database

- **Status:** Accepted
- **Date:** 2026-12-03

## Context
FixIt only ran on a developer's computer. The week's assignment offers a production
deploy as an advanced option. It must cost nothing (free plans only, no card), and the
same code must keep working locally with Docker exactly as before.

Two things in the app didn't fit a hosted, serverless setup:
- **Photos were files on the server's disk** (`backend/data/uploads`). Vercel functions
  have no disk that survives a restart, so photos would disappear.
- **Vercel accepts at most 4.5 MB per request** on the free plan, while the app allowed up
  to 5 photos of 8 MB each in one report.

## Decision
- **One Vercel project** for the website and the API, so both share one address and the
  frontend's `/api` calls work unchanged (no CORS):
  - `vercel.json` installs `backend/` and `frontend/`, builds the frontend, and serves
    `frontend/dist` as static files, with every other path falling back to
    `index.html` (the React router handles it).
  - `api/index.mjs` is the one function: it builds the same Express app as
    `npm run dev` (`appFromEnv()` in `backend/src/server.js`) and handles every
    `/api/...` request. The contract and migrations are bundled with `includeFiles`.
  - The function runs in Vercel's Frankfurt region (`fra1`), next to the Neon database,
    since one request makes several queries.
  - Migrations run on the first request of each new instance (`initDb()`), guarded by
    the existing advisory lock, so two instances starting at once can't both migrate.
- **Neon** for PostgreSQL. The API reads `DATABASE_URL` when it's set (Neon's connection
  string with `?sslmode=require`), otherwise the `PG*` variables as before. Use Neon's
  **direct** connection string, not the "pooled" one: the migration lock is a session
  lock, which a transaction pooler (PgBouncer) doesn't keep. `PG_POOL_MAX` limits the
  connections per instance.
- **Photos are stored in the database** (`issue_photos.data`, migration 004), in the same
  transaction as the issue or comment they belong to. Photos saved before that are still
  read from `UPLOAD_DIR`.
- **The browser makes photos smaller before uploading** (`frontend/src/shrinkPhoto.js`):
  at most 1600 px, JPEG, typically 200 to 400 KB. If the photos still add up to more than
  4 MB, the app says so before sending anything.
- **Online settings:** `ASSISTANT_MODEL=off` (Ollama runs on a computer, not on Vercel,
  so the built-in rules check reports), telemetry off.

## Alternatives considered
- **Render for the API** (free Docker web service, using the existing Dockerfile): no
  code changes for the server, but it sleeps after 15 minutes and the first visit then
  takes 30 to 60 seconds, its free disk doesn't persist either, and it needs another
  account. Vercel and Neon accounts already existed.
- **Fly.io:** asks for a payment card, which rules it out (free plans only).
- **Supabase** (database and file storage): works, but a free project pauses after a week
  without use, and photos would stop loading until it's restored by hand. Neon scales to
  zero and wakes up by itself.
- **Photos in Supabase Storage or another file store:** the usual choice at scale, but one
  more service, more secrets, and uploads that can succeed while the database write fails.
  For a demo, photos of a few hundred KB fit easily in Neon's 0.5 GB.
- **Raising the upload limit instead of shrinking photos:** not possible on the free plan.

## Consequences
- Vercel's rewrite of `/api/:path*` passes the matched part on as `?path=…`, and Vercel's
  own request helpers fill in `req.query` before Express does. The API rejects unknown
  query parameters, so the project needs `NODEJS_HELPERS=0`, and `api/index.mjs` removes
  `path` from the URL before the app sees it (found on the first deploy, 04/12/2026).
- Every photo is now in the database: backups include them, and a database of thousands
  of photos would grow large. At that point move photos to a file store, keeping the
  `GET /issues/{id}/photos/{photoId}` route as it is.
- The demo accounts (`password123`) are public once deployed. Only fake data goes in.
- No AI report check online, only the rules. No telemetry online.
- Vercel's free plan is for non-commercial use, which fits a course project.
- Neon's free database sleeps when idle; the first query after that takes about a second.
