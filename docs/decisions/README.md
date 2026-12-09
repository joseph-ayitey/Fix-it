# Decision records

Short records of API and architecture decisions: what was decided, why, and what else
was considered, so that later readers know *why* things are the way they are.

The rule for the API: **the contract (`backend/openapi.yaml`) changes first.** If the web
app (or any other consumer) needs something the contract doesn't offer, add it to the
contract, write a record here, and only then change the code.

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-problem-details-errors.md) | Errors are RFC 9457 Problem Details | Accepted |
| [0002](0002-cursor-pagination.md) | Collections use cursor pagination | Accepted |
| [0003](0003-idempotency-keys.md) | `POST /issues` is idempotent with an `Idempotency-Key` | Accepted |
| [0004](0004-dashboard-endpoints.md) | Dashboard statistics and activity feed endpoints | Accepted |
| [0005](0005-report-check-assistant.md) | A report check, done by a local AI agent with rule-based fallback | Accepted |
| [0006](0006-edit-and-delete-properties.md) | Landlords can edit a property's address and delete an unused property | Accepted |
| [0007](0007-mcp-server.md) | An MCP server that works through the REST API, as a signed-in user | Accepted |
| [0008](0008-opentelemetry-grafana.md) | Telemetry with OpenTelemetry, viewed in Grafana, off by default | Accepted |
| [0009](0009-deploy-vercel-neon.md) | Deploy to Vercel (website + API) and Neon (PostgreSQL), photos in the database | Accepted |
| [0010](0010-profiles.md) | Profiles, profile photos, and contact details on an issue | Accepted |
| [0011](0011-interface-languages.md) | The interface in English, Spanish and French | Accepted |
| [0012](0012-account-deactivation.md) | Deactivating an account: instant, final, history kept under an anonymous name | Accepted |
| [0013](0013-mcp-hardening.md) | A safer, sturdier MCP server, kept in step with the contract | Accepted |

Template: **Status · Date · Context · Decision · Alternatives considered · Consequences.**
