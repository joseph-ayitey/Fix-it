# FixIt

Property maintenance between landlords, tenants and the workers who do the repairs,
without the lost texts and "I told you weeks ago".

A tenant reports what's broken, with how urgent it is and photos. The landlord sees it in
one inbox, urgent and longest-waiting first, and assigns a worker from their team, who
sees just their own jobs. Everyone follows the issue on one timeline that records every
message and status change with who and when. The worker or landlord marks it fixed, and
the tenant confirms it or reopens it with a reason.

```
fixit/
  backend/    Node.js + Express API, OpenStreetMap (Nominatim) client, CSV import,
              PostgreSQL schema + docker-compose.yml
  frontend/   Vite + React web app for landlords, tenants and workers
  mcp/        MCP server: lets an AI assistant use FixIt through the API
```

## Project structure

```
FIX-IT/
├── README.md                  this file
├── .gitignore                 keeps .env, node_modules and runtime data out of git
├── docs/
│   ├── ARCHITECTURE.md        diagrams, architecture review, roadmap
│   ├── problems.md            the API's error types (RFC 9457 Problem Details)
│   └── decisions/             decision records (why the API looks the way it does)
├── scripts/                   check-all.mjs (every pre-push check), pre-push-agent.sh
├── .claude/agents/            pre-push-checker.md: the developer agent (Claude Code)
├── .mcp.json                  registers the FixIt MCP server for Claude Code
├── vercel.json                how Vercel builds and serves FixIt (see Deploying)
├── api/index.mjs              the Vercel function: runs the backend's Express app
│
├── backend/                   Node.js + Express API (port 3000)
│   ├── openapi.yaml           THE API CONTRACT (OpenAPI 3.1), enforced by the server
│   ├── redocly.yaml           lint rules for the contract (npm run lint:api)
│   ├── docker-compose.yml     PostgreSQL in Docker (+ optional API and Grafana containers)
│   ├── telemetry/             Grafana dashboard for the telemetry container
│   ├── Dockerfile             the API as a container image
│   ├── .env.example           settings to copy into .env (never commit .env)
│   ├── samples/               properties.csv for `npm run import`
│   ├── scripts/               seed.js (demo data), import.js (CSV import), db-status.js
│   ├── src/
│   │   ├── server.js          builds the Express app, starts it
│   │   ├── routes/            HTTP endpoints: auth, properties, issues, offers, team, assistant, health
│   │   ├── assistant/         the report check: agent loop, built-in rules, Ollama client
│   │   ├── telemetry/         OpenTelemetry start-up, FixIt's own metrics and spans
│   │   ├── middleware/        auth.js (token -> user, role), idempotency.js (Idempotency-Key)
│   │   ├── models/            the repository layer: the ONLY code that runs SQL
│   │   ├── db/                connection pool, schema.sql, migrations/
│   │   ├── import/            CSV parser + idempotent import
│   │   └── utils/             OpenStreetMap client, photos, tokens, validation, trades
│   └── test/                  node:test, against a throwaway Postgres schema
│
├── frontend/                  Vite + React web app (port 5173)
│   ├── index.html
│   ├── vite.config.js         dev server; forwards /api to the backend
│   └── src/
│       ├── main.jsx, App.jsx  start-up and page routes
│       ├── api.js             the only code that calls the backend
│       ├── auth.jsx           who is signed in (one sign-in per browser tab)
│       ├── pages/             one file per screen (landing, dashboard, issues, …)
│       ├── components/        reusable pieces (map, timeline, photo picker, …)
│       └── test/              Vitest tests + helpers
│
└── mcp/                       MCP server for AI assistants (decision record 0007)
    ├── src/                   index.js (stdio), server.js (the tools), api.js (API client)
    └── test/                  node:test, real MCP client against a fake API
```

**Diagrams and an architecture review:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

How a request travels: **page** (`frontend/src/pages`) → **`api.js`** → Vite forwards
`/api` → **route** (`backend/src/routes`) checks the sign-in and the input → **model**
(`backend/src/models`) applies the rules and runs SQL → **PostgreSQL** in Docker. The
answer goes back the same way as JSON.

**Week 3: the API contract.** [`backend/openapi.yaml`](backend/openapi.yaml) (OpenAPI 3.1,
linted with Redocly) describes every endpoint; the server enforces it on every request,
and on every response in development and tests. Errors are [Problem Details](docs/problems.md),
lists are cursor-paginated, creating an issue is idempotent, and every design decision is
recorded in [docs/decisions/](docs/decisions/README.md).

**Week 4: two agents, free to run.**
- **Report check** (in the app): when a tenant presses Send, an AI agent checks the report
  first. It suggests marking it Urgent when it sounds like a safety risk (and gives safety
  advice for gas or sparks), and points out when it repeats one of the tenant's own open
  issues. It works in a loop with two tools, runs on a free local model
  ([Ollama](https://ollama.com), `qwen2.5:3b`), and falls back to built-in rules when the
  model is off or slow. The tenant always decides. Why and how:
  [decision record 0005](docs/decisions/0005-report-check-assistant.md).
- **Pre-push checker** (for development): `./scripts/pre-push-agent.sh` runs every check
  (database, contract, both test suites, build, test counts in the docs), fixes what it
  safely can, checks again and reports. It's a Claude Code agent
  ([`.claude/agents/pre-push-checker.md`](.claude/agents/pre-push-checker.md)) driving
  [`scripts/check-all.mjs`](scripts/check-all.mjs); it can't commit, push or read `.env`.
- **MCP server** (advanced option): [`mcp/`](mcp/README.md) lets an AI assistant such as
  Claude Code or Claude Desktop use FixIt: "which urgent issues have waited longest?",
  "tell the tenant the plumber comes Thursday". Twelve tools over the REST API, signed in as
  one FixIt user, so it sees and may do exactly what that user can in the web app. Runs
  locally, free. Why and how: decision records [0007](docs/decisions/0007-mcp-server.md)
  and [0013](docs/decisions/0013-mcp-hardening.md) (safety, error handling, contract-checked tests).
- **Telemetry** (advanced option): OpenTelemetry in the API sends a trace for every
  request (route, middleware, each SQL query, OpenStreetMap and Ollama calls) and metrics,
  including FixIt's own (issues reported, status changes, report check time), to Grafana
  running locally in Docker, with a ready-made dashboard. Off unless you turn it on; see
  [Telemetry](#telemetry-optional) below and
  [decision record 0008](docs/decisions/0008-opentelemetry-grafana.md).
- **Deploy** (advanced option): the website and API on Vercel, the database on Neon, both
  on free plans. Photos are stored in the database and made smaller in the browser before
  upload, since Vercel keeps no files and limits request size. See
  [Deploying](#deploying-vercel--neon) below and
  [decision record 0009](docs/decisions/0009-deploy-vercel-neon.md).

**Week 1 hand-in:** the API choice, how to run it, the schema and what was surprising in
the data are all in **[backend/README.md](backend/README.md)**, which starts with a table
mapping each assignment item to its file.

## Quick start

```bash
# terminal 1: database + API
cd backend
cp .env.example .env        # set PGPASSWORD and JWT_SECRET
npm install
docker compose up -d db     # PostgreSQL 16 in Docker
npm run seed                # optional: demo accounts (password: password123)
npm run import              # optional: import samples/properties.csv (needs the demo landlord, or --landlord you@x.com)
npm run dev                 # http://localhost:3000/api
                            # optional, for the AI report check: install Ollama
                            # (ollama.com), then `ollama pull qwen2.5:3b`

# terminal 2: web app
cd frontend
npm install
npm run dev                 # http://localhost:5173

# optional: the MCP server, for Claude Code / Claude Desktop (see mcp/README.md)
cd mcp && npm install
```

Open http://localhost:5173: the landing page explains how FixIt works and lets you join
as a landlord, tenant or worker. To test all three at once, use three browser tabs: each
tab has its own sign-in. (`npm run seed` creates demo accounts instead, all with password
`password123`: `landlord@fixit.test`, `tenant@fixit.test`, `worker@fixit.test`.)

## Before you push

```bash
node scripts/check-all.mjs      # every check, with a summary (full logs in .check-logs/)
./scripts/pre-push-agent.sh     # the same, plus an agent that fixes what it safely can
```

## Checking the API contract

```bash
npx @redocly/cli lint                          # from the repository root
cd backend && npx @redocly/cli lint openapi.yaml   # or from backend/ (same rules)
```

## Tests

```bash
cd backend && npm test     # 137 tests against real PostgreSQL (needs `docker compose up -d db`)
cd frontend && npm test    # 144 tests, offline (jsdom, fake fetch)
cd mcp && npm test         # 23 tests, offline (real MCP client, fake API checked against the contract)
```

## Telemetry (optional)

See what the API is doing: how long each endpoint takes, where the time goes (database,
OpenStreetMap, the AI model), what fails, and how many issues are reported.

```bash
cd backend
docker compose --profile telemetry up -d telemetry   # Grafana + OpenTelemetry collector
# in backend/.env, uncomment:  OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
npm run dev                                          # prints "Telemetry: sending traces and metrics to …"
```

Open http://localhost:3001 → Dashboards → FixIt → **FixIt API**. Use the app for a minute
and the panels fill in (metrics are sent every 10 seconds). At the bottom, **Recent
requests** lists traces: click one to see every step of that request. Explore → Tempo
lets you search traces, and Explore → Prometheus the metrics (`fixit_issues_reported_total`,
`http_server_request_duration_seconds`, …).

To turn it off, comment the line in `.env` again; `docker compose stop telemetry` stops
Grafana. The image is large (over 1 GB) and needs about 1 GB of memory while running.

## Deploying (Vercel + Neon)

The website and the API run as one Vercel project (`vercel.json`, `api/index.mjs`), and
the database is a Neon PostgreSQL, both on free plans. Why it's built this way:
[decision record 0009](docs/decisions/0009-deploy-vercel-neon.md).

**1. Database (Neon).** Create a project, in the region **AWS Europe Central 1
(Frankfurt)**, close to Vercel's `fra1` region set in `vercel.json`. On the project page,
click **Connect** and copy the connection string. Then edit it in a text editor:

- **Remove `-pooler`** from the host if it's there (the direct connection, not the pooled
  one: the migration lock needs it).
- **Add the port `:5432`** after `.neon.tech`. Without it, the seed script on your
  computer borrows `PGPORT=5433` from `backend/.env` (the local Docker port) and times out.
- **End it at `?sslmode=require`** (drop `&channel_binding=require`).

It should look like this:

```
postgresql://neondb_owner:PASSWORD@ep-xxxx.c-10.eu-central-1.aws.neon.tech:5432/neondb?sslmode=require
```

Keep it secret: it contains the password. Never put it in the code or in `backend/.env`
(your local server would then use the online database).

**2. Demo data.** From your computer, run the seed script against Neon once. The first
connection also creates all the tables. It must be **one line**: the variable only
reaches `npm` when it's on the same line.

```bash
cd backend
DATABASE_URL='postgresql://…:5432/neondb?sslmode=require' npm run seed
```

If it says "Demo data already present", the variable didn't reach it and it seeded your
local Docker database instead.

**3. Website + API (Vercel).** Go to [vercel.com/new](https://vercel.com/new) and use
**Import Git Repository** to import *this* repository. Don't use a "Clone" or "Deploy"
button: those create a new copy of the code in another repository, and your own pushes
then never reach the live site. If the repository isn't listed, give Vercel access to it
under GitHub → Settings → Applications → Installed GitHub Apps → Vercel → Configure. The
project name must be lowercase (`fix-it`, `fixit`). Leave the root directory and framework
settings as they are (`vercel.json` sets them).

Under **Environment Variables** add these, with **Production** ticked for every one
(variables set only for Development or Preview don't reach the live site):

| Name | Value |
| --- | --- |
| `DATABASE_URL` | the Neon connection string from step 1 |
| `JWT_SECRET` | a new random secret: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` (the 64 characters it prints, not the command) |
| `NODEJS_HELPERS` | `0` (Vercel's own request helpers clash with Express: without this, every request fails with "Unknown query parameter 'path'") |
| `ASSISTANT_MODEL` | `off` (Ollama isn't available online; the built-in rules check reports) |
| `NOMINATIM_USER_AGENT` | `fixit-course-project/1.0` (map locations; leave out to turn them off) |
| `GEOCODE_LANGUAGE` | `en` |
| `PG_POOL_MAX` | `3` |

Then **Deploy**. Every push to `main` deploys again. A change to the variables only takes
effect after a new deploy (Deployments → ⋯ → **Redeploy**). Check
`https://<your-project>.vercel.app/api/health`; it should say `"database":"up"`.

**If it doesn't work:** the website shows "Can't reach FixIt right now" when the API
function fails. The reason is in the project's **Logs** tab (not the build log):

| Log says | Fix |
| --- | --- |
| `JWT_SECRET must be set to at least 32 characters` | The variables aren't set for **Production**, or no redeploy since. |
| `Unknown query parameter 'path'` | Add `NODEJS_HELPERS=0` and redeploy. |
| `ETIMEDOUT` or `password authentication failed` | Check `DATABASE_URL` (step 1): port `:5432`, no `-pooler`, current password. |

**Changing the database password** (for example after it was shared by mistake): reset it
in Neon (Roles → `neondb_owner` → Reset password), replace `DATABASE_URL` in Vercel, and
redeploy. The data stays; there's no need to seed again.

**Good to know:**
- The demo accounts (`password123`) work for anyone with the link: put only fake data in.
- No AI report check online (the rules answer instead), and no telemetry.
- Neon's free database sleeps when idle, so the first request after a quiet period takes
  a second or two longer.

## What's next: roadmap

FixIt works end to end locally. These are the steps to make it safe for real users,
ready to run in production, able to pay workers through Stripe, and then personal:
profiles, photos, your own language, and closing your account. Each phase builds on
the one before it. The reasons, and the design of the bigger items, are in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#roadmap-what-to-fix-and-in-which-order).

### Phase 0: safety net (small, do first)
- [ ] **CI:** a GitHub Actions workflow that starts PostgreSQL and runs both test suites on every push
- [ ] **ESLint + Prettier**, checked in CI
- [ ] **One list of trades and photo limits** shared by frontend and backend (no copies to drift apart)
- [ ] **Protect the timeline in the database:** a trigger that refuses `UPDATE`/`DELETE` on `issue_events`
- [ ] **Guard `npm run seed -- --reset`:** development only, and ask before emptying tables

### Phase 1: protect accounts
- [ ] **Rate limiting** (`express-rate-limit`) on login, sign-up and join codes
- [ ] **Security headers** (`helmet`, Content-Security-Policy)
- [ ] **Sending email:** one mail service (Resend or Postmark in production; Mailpit in Docker for local testing). Verification, password reset and notifications all depend on it
- [ ] **Verify email addresses** before an account can send job offers
- [ ] **Password reset** with a short-lived, single-use emailed link
- [ ] **Safer sessions** (JWT stays, used better):
  - [ ] short-lived access token (15 min), kept in memory, never in browser storage
  - [ ] refresh token in an `httpOnly`, `Secure`, `SameSite` cookie, so JavaScript can't read it
  - [ ] refresh tokens rotated on every use and stored hashed in a `refresh_tokens` table, so "log out" and "log out everywhere" really work
  - [ ] CSRF protection for the cookie (SameSite plus an Origin check)
- [ ] **Optional:** two-factor sign-in (TOTP app) for landlords and workers, who will handle money

### Phase 2: growth and the user experience
- [x] **Pagination** on issue and property lists; the dashboard summary computed by one SQL query (week 3)
- [ ] **Email notifications:** new job offer, offer answered, worker assigned, "please confirm the fix"
- [ ] **Job offers expire** (e.g. after 48 hours), so a forgotten offer doesn't block an issue
- [ ] **Workers choose whether they appear in the directory**, and landlords get a daily offer limit

### Phase 3: ready for production
- [ ] **Background jobs** (`pg-boss`, a queue stored in PostgreSQL) for geocoding and emails, so requests never wait on OpenStreetMap, with one shared 1-request/second limit
- [ ] **Photos in object storage** (S3 or Cloudflare R2; MinIO in Docker locally), served through short-lived links
- [ ] **Structured logs** (`pino`) with a request id per request
- [ ] **Split the biggest files:** `services/` (who may do what) apart from `repositories/` (SQL only); `IssueDetailPage` into one file per panel
- [ ] **Serve the built frontend** from the API (one origin), then **deploy** behind HTTPS
- [ ] **Browser tests** (Playwright) for the main journey: report → offer → accept → fix → confirm

### Phase 4: landlords pay workers (Stripe Connect)
Needs phases 1 and 3 first: verified accounts, HTTPS (Stripe must reach your webhook)
and background jobs.
- [ ] **Workers connect a payout account** with Stripe Connect (Express). Stripe checks their identity and pays them out; FixIt never sees bank details
- [ ] **Price on the job:** the offer (or the worker's quote) carries an amount the landlord agrees to
- [ ] **Pay on approval:** when the landlord approves the work, they pay through Stripe Checkout, and Stripe sends the money to the worker's account (optionally minus a platform fee)
- [ ] **Webhooks decide what's paid:** the payment counts only once Stripe confirms it (`payment_intent.succeeded`, signature verified), never because the browser says so
- [ ] **A `payments` table** and timeline entries ("Maria paid Marc R. 85 EUR"), with refunds and disputes handled
- [ ] **Later:** hold the payment when the offer is accepted and release it when both confirm (escrow-style)
- [ ] **Develop in Stripe test mode**, with `stripe listen` forwarding webhooks to your machine

### Phase 5: profiles, photos and your own language
Everyone (tenants, landlords and workers) gets a profile page, and the whole app can be
used in English, Spanish or French. FixIt is for people from many countries, so
understanding every page in your own language matters.
- [x] **Account menu in the header:** the name and role become one menu button with the user's photo (or their initials until they add one): *Signed in as tenant · Profile · Sign out*
- [x] **Profile page** (`/profile`), one card per topic:
  - [x] **About you** (everyone): name, phone (optional), profile photo
  - [x] **Your work** (workers): trade and area (exist already), a short bio, availability (*available* / *fully booked*)
  - [x] **Your business** (landlords): company name (optional), contact phone
  - [x] **Access to your home** (tenants): notes for workers ("ring bell 2, there's a dog") and the best times to visit
  - [x] **Sign-in:** change email or password, both confirmed with the current password
- [x] **Profile photo:** shrunk in the browser like issue photos (square, small), stored in the database until photos move to object storage (phase 3); shown in the menu, on the timeline and in the worker directory
- [x] **Privacy:** phone numbers and home access notes are shown only to people who share an active issue with you, never in the directory or to strangers. Every extra field is optional
- [x] **Choose your language from the first page:** a language switcher (English, Español, Français) in the header, next to the light/dark switch, on every page including the landing page and sign-up. The first visit follows the browser's language
- [x] **The language is saved to your profile**, so it follows you to every device after you sign in
- [x] **The whole interface translated:** every button, label, status and error message comes from one translation file per language, with dates and numbers in that language's format. What people write themselves (issue descriptions, comments) stays as they wrote it ([decision record 0011](docs/decisions/0011-interface-languages.md))
- [x] **The report check speaks all three languages:** it spots danger signs (gas, leaks, no heating, broken locks…) in Spanish and French reports too, and its safety advice and suggestions are shown in the tenant's language
- [ ] **Later:** emails (phase 1) sent in each person's chosen language
- [x] **API:** `PATCH /auth/me` for the profile, separate endpoints to change the password and email, profile photos, and migration 005, all described in `openapi.yaml` ([decision record 0010](docs/decisions/0010-profiles.md))

### Phase 6: deactivate your account (instant and final)
Lives at the bottom of the profile page (phase 5). Deactivation happens straight away
and can't be undone, so the page explains exactly what will happen first.
- [x] **A "Deactivate account" card** set apart in red, confirmed by typing your password
- [x] **Instant:** you're signed out everywhere at once and can never sign in to that account again
- [x] **Final:** personal details are erased immediately: name becomes "Former tenant" (or landlord, worker), and email, phone, photo, bio and access notes are deleted. The email address can then be used for a new account
- [x] **The repair history stays** for the other people on each issue, under the anonymous name ("Former tenant reported the leak"), so their records remain complete
- [x] **Rules per role, so nobody is left stranded:**
  - [x] **Tenants:** their open issues stay with the landlord (the problem is still in the home), and the home is freed for a new tenant and join code
  - [x] **Workers:** pending offers are cancelled and active jobs go back to the landlord to reassign, as already happens when a landlord removes a worker
  - [x] **Landlords:** can't deactivate while they have properties with tenants or open issues; the page lists what to resolve first
- [x] **API:** `GET /auth/me/deactivation` (what would happen, and what's in the way) and `POST /auth/me/deactivate`, migration 007, all described in `openapi.yaml` ([decision record 0012](docs/decisions/0012-account-deactivation.md))
- [ ] **Later:** a confirmation email (phase 1) once the account is gone
