# 0008: Telemetry with OpenTelemetry, viewed in Grafana, off by default

- **Status:** Accepted
- **Date:** 2026-12-03

## Context
When FixIt is slow or fails, the only evidence is `console.log`. There is no way to see
which endpoint is slow, whether the time goes to PostgreSQL, OpenStreetMap or the Ollama
model, or how often requests fail. The week's assignment offers OpenTelemetry and Grafana
as an advanced option. It must cost nothing, run locally, and change nothing for tests or
for developers who don't want it.

## Decision
- **OpenTelemetry in the API**, started by `src/telemetry/start.js` through
  `node --import` (in `npm run dev`, `npm start` and the Dockerfile), so it wraps Express,
  `pg` and `fetch` before the app loads them. It's **off unless
  `OTEL_EXPORTER_OTLP_ENDPOINT` is set**. Then traces and metrics go over OTLP/HTTP.
- **What's recorded automatically:** one trace per request, named by route
  (`GET /api/issues/:issueId`), with a span per middleware, per SQL query and per outgoing
  call (OpenStreetMap, Ollama), plus request, query and outgoing-call duration metrics.
  The health check is left out (it's polled constantly), and so are SQL queries outside
  a request (startup migrations).
- **FixIt's own signals** (`src/telemetry/index.js`, using only `@opentelemetry/api`,
  which does nothing while telemetry is off):
  `fixit.issues.reported` (by category and urgency, counted once even when a report is
  retried with the same Idempotency-Key), `fixit.issues.status_changes` (by new status,
  closing by confirmation included), and a `report check` span with a
  `fixit.report_check.duration` histogram labelled by who answered (`ai`, `rules`,
  `skipped`, `error`).
- **Grafana's `otel-lgtm` image** (collector, Tempo, Prometheus, Loki and Grafana in one
  container) as the `telemetry` service in `docker-compose.yml`, under its own profile,
  bound to 127.0.0.1, with Grafana on port 3001 and a ready-made **FixIt API** dashboard
  (`backend/telemetry/dashboards/fixit-api.json`).

## Alternatives considered
- **Structured logs (`pino`) only:** cheaper, and still planned (roadmap Phase 3), but
  logs can't show where the time in one request went, or trends over time.
- **Separate Collector, Tempo, Prometheus and Grafana containers:** closer to a real
  production setup, but four services to configure and keep in step. The all-in-one image
  is meant exactly for local development; the API only speaks OTLP, so it can move to
  separate services or a hosted backend by changing one setting.
- **A hosted backend (Grafana Cloud, Honeycomb):** free tiers exist, but they need an
  account, send data off the computer, and nothing is deployed yet.
- **Auto-instrumentation meta-package:** pulls in dozens of instrumentations FixIt
  doesn't use. Four are listed explicitly instead: HTTP, Express, pg, undici.
- **Business metrics from the database (counting rows):** the dashboard endpoints already
  do this for users (decision record 0004). Telemetry counts events as they happen, next
  to the request metrics, without querying the database.

## Consequences
- 9 new packages in the backend (OpenTelemetry SDK, exporters and four
  instrumentations), loaded only when telemetry is on.
- Tests run without the SDK; a test file checks FixIt's metrics and spans with in-memory
  exporters, and that `start.js` stays off without an endpoint.
- **Privacy:** metric labels are fixed lists (category, urgency, status, route), never
  ids, names or text. SQL spans hold the statement with `$1` placeholders, never the
  values. But traces do include request paths and query strings (e.g. a search term) and
  OpenStreetMap lookup URLs, which contain the address. Fine on a developer's computer; a
  production setup would need to strip these before sending data anywhere else.
- The `otel-lgtm` image is large (over 1 GB) and uses roughly 1 GB of memory while
  running. Its data is lost when the container is removed.
- Telemetry adds a little work per request; with the endpoint unset it adds none.
