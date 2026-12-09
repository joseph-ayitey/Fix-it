# 0007: An MCP server that works through the REST API, as a signed-in user

- **Status:** Accepted, extended by [0013](0013-mcp-hardening.md) (twelve tools, safety and error handling)
- **Date:** 2026-12-03

## Context
The week's assignment offers an MCP server as an advanced option. FixIt's users don't need
one: landlords, tenants and workers use the web app. But an AI assistant that can read and
act on FixIt is useful to a landlord with many properties ("which urgent issues have
waited longest?", "tell the tenant the plumber comes Thursday"), and to us while
developing (checking live issues without opening the browser). It must cost nothing and
must not weaken the rules the API enforces.

## Decision
Add `mcp/`, a small Node package using the official MCP SDK, run locally over **stdio** by
the AI client. It has nine tools, each a thin wrapper around one existing endpoint:
`whoami`, `list_properties`, `list_issues`, `get_issue`, `issue_summary`,
`dashboard_stats`, `recent_activity` (read only) and `add_comment`, `change_status`
(writes, annotated as such so clients ask before running them).

- **It goes through the REST API, never the database.** It signs in with a FixIt account
  (`FIXIT_EMAIL` / `FIXIT_PASSWORD`, or `FIXIT_TOKEN`) and renews the token when it
  expires. So the role rules (a worker sees only their jobs, tenants never see private
  comments), contract validation and "other people's data is a 404" apply unchanged, and
  only the repository layer still runs SQL.
- **Answers are trimmed** to what an assistant can use (names instead of nested objects,
  no coordinates or photo URLs), and `get_issue` spells out `youCanChangeStatusTo`, so the
  assistant knows what's allowed before it tries.
- **API errors become tool errors** carrying the Problem Details `detail` and field
  errors, so the assistant can explain or correct, not just fail.
- The server's instructions tell the assistant to confirm the text of a comment or status
  change with the user first.
- `.mcp.json` registers it for Claude Code in this repository, signed in as the demo
  landlord by default.

No change to the API or the contract.

## Alternatives considered
- **Query PostgreSQL directly:** fewer moving parts, but it would bypass every permission
  rule and duplicate the API's logic. Rejected.
- **Generate one tool per OpenAPI operation:** quick, but 30-odd tools with raw shapes
  (photo uploads, join codes, registration) are harder for an assistant to choose from
  and expose actions it shouldn't take casually. A small hand-picked set is clearer.
- **An HTTP (Streamable HTTP) server inside the backend:** needed for a hosted, multi-user
  setup with OAuth. Much more work, and nothing is deployed yet. stdio is enough for
  local use; this can be added in roadmap Phase 3.
- **More write tools** (accept offers, confirm fixes, report issues): possible later. Two
  writes cover the common case and keep mistakes cheap to undo.

## Consequences
- A third test suite (`cd mcp && npm test`), run by `scripts/check-all.mjs`; it uses a
  fake API, so it needs no database.
- Whatever the assistant reads (tenants' names, addresses, messages) is sent to the AI
  model the client uses. Fine with demo data; with real users, sign in with an account
  that sees only what's needed and check the organisation's AI rules first.
- The account's password sits in the client's config file on the developer's computer.
- The backend must be running for the tools to work; when it isn't, each tool says so and
  how to start it.
