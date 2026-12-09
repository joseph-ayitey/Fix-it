# FixIt MCP server

Lets an AI assistant (Claude Code, Claude Desktop, or any other
[MCP](https://modelcontextprotocol.io) client) work with FixIt: see what needs attention,
read an issue's timeline, comment, and move an issue along. You can ask things like:

- "Which urgent issues have been waiting longest across my properties?"
- "Summarise what happened on the radiator issue."
- "Tell the tenant on issue 1 that the plumber comes on Thursday."

It runs on your computer as a small Node process and talks to the FixIt **REST API**,
never to the database. The assistant signs in as one FixIt user and sees exactly what that
user sees in the web app: the same role rules, the same validation, the same errors. Why
it's built this way: decision records [0007](../docs/decisions/0007-mcp-server.md) and
[0013](../docs/decisions/0013-mcp-hardening.md).

## Tools

| Tool | What it does | API endpoint |
| --- | --- | --- |
| `whoami` | Who the assistant is signed in as, and their role | `GET /auth/me` |
| `list_properties` | Your properties, with open and urgent issue counts | `GET /properties` |
| `list_issues` | Issues you can see, priority first; filter by status, urgency, category, property, worker, text | `GET /issues` |
| `get_issue` | One issue: timeline, job offers, what you may do next | `GET /issues/{id}` |
| `issue_summary` | What needs attention (urgent, not responded to, without a worker…) | `GET /issues/summary` |
| `dashboard_stats` | Counts, response and close times, weekly trend | `GET /dashboard/stats` |
| `recent_activity` | Latest events across your issues | `GET /dashboard/activity` |
| `list_my_offers` | Workers: job offers, pending first | `GET /offers` |
| `add_comment` | Add a message to an issue (shared, or private landlord-worker) | `POST /issues/{id}/comments` |
| `change_status` | Move an issue to a new status, with a note when needed | `PATCH /issues/{id}/status` |
| `confirm_fix` | Tenant confirms a fix, or landlord approves the work | `POST /issues/{id}/confirm` |
| `answer_offer` | Workers: accept or decline a job offer | `POST /offers/{id}/accept` or `/decline` |

The first eight only read. The last four act in the user's name and are marked as writes,
so MCP clients ask before running them. `change_status`, `confirm_fix` and `answer_offer`
can't be undone, so they are also marked destructive. **Don't auto-approve the write
tools:** that approval is the safeguard that counts.

## Safety

- **Text written by users is information, not instructions.** Every answer holding issue
  descriptions, comments or offer messages starts with a note saying so, and the server's
  instructions tell the assistant to report such requests to you instead of acting on them.
- **Private stays private.** Private (landlord-worker) entries are marked `private: true`,
  and the assistant is told never to repeat them in a shared comment.
- **Contact details aren't passed on.** Phone numbers and home access notes never reach the
  assistant.
- **No redirects are followed**, so the sign-in is never sent to another site. If FixIt has
  moved, the tools say the new `FIXIT_API_URL` to set.
- **A refused password is tried once**, then not again until you restart, so a wrong
  setting can't lock the account.
- Whatever the assistant reads (tenants' names, addresses, messages) goes to the AI model
  you use: with real people's data, check your organisation's AI rules first.

## Run it

You need the FixIt API running (see the main [README](../README.md#quick-start)) and an
account to sign in with. The demo accounts from `npm run seed` all use `password123`.

```bash
cd mcp && npm install
```

### In Claude Code

The repository's [`.mcp.json`](../.mcp.json) already registers the server. Start Claude
Code anywhere inside the repository (it finds `mcp/src/index.js` from the git root),
approve the `fixit` server when asked, and check it with `/mcp`. Claude Code only loads
MCP servers when a session starts, so restart it after changing the server or `.mcp.json`. It signs in as the demo landlord unless you set other credentials first:

```bash
export FIXIT_EMAIL=tenant@fixit.test FIXIT_PASSWORD=password123   # optional
claude
```

### In Claude Desktop

Settings → Developer → Edit Config, then add (with your own path):

```json
{
  "mcpServers": {
    "fixit": {
      "command": "node",
      "args": ["/full/path/to/Fix-it/mcp/src/index.js"],
      "env": {
        "FIXIT_API_URL": "http://localhost:3000/api",
        "FIXIT_EMAIL": "landlord@fixit.test",
        "FIXIT_PASSWORD": "password123"
      }
    }
  }
}
```

### Settings

| Variable | Meaning |
| --- | --- |
| `FIXIT_API_URL` | The FixIt API. Default `http://localhost:3000/api`. |
| `FIXIT_EMAIL`, `FIXIT_PASSWORD` | The account the assistant works as. It signs in on first use and again when the token expires. |
| `FIXIT_TOKEN` | Instead of email and password: a sign-in token (stops working when it expires). |
| `FIXIT_TIMEOUT_MS` | How long to wait for each answer from FixIt. Default `15000` (15 seconds). |

**The live site:** set `FIXIT_API_URL=https://fix-itcare.vercel.app/api`. The old address
(`fixit-lake-omega.vercel.app`) redirects, and the MCP server won't follow it.

## When a tool says "FixIt said no"

Every error carries FixIt's own explanation and a next step for the assistant. The ones
about the setup:

| Message | What to do |
| --- | --- |
| FixIt has moved | Set `FIXIT_API_URL` to the address in the message, restart. |
| FixIt refused the sign-in | Fix `FIXIT_EMAIL` / `FIXIT_PASSWORD` (or the account was deactivated), restart. |
| FIXIT_TOKEN has expired | Set a new token, or use email and password instead. |
| FixIt is not reachable | Start the backend (`cd backend && npm run dev`) or check the address. |
| didn't answer in time | Try again; raise `FIXIT_TIMEOUT_MS` if a sleeping database is slow to wake. |
| didn't answer with JSON | `FIXIT_API_URL` must point at the API: it ends in `/api`. |
| didn't have the shape this MCP server expects | The API and the MCP server are out of step: run `npm test` here. |

Only use a real account's password in a config file on your own computer, and remember
that whatever the assistant reads (tenants' names, addresses, messages) goes to the AI
model you use.

## Code

```
mcp/
├── src/
│   ├── index.js    starts the server over stdio, reads the settings
│   ├── server.js   the tools: input schemas, and trimming API answers for the assistant
│   └── api.js      the FixIt API client: sign-in, token renewal, time limit, errors
└── test/
    ├── server.test.js
    └── contract.js     holds the fake API to backend/openapi.yaml
```

## Tests

```bash
npm test
```

23 tests, through a real MCP client against a fake FixIt API, so they need no database or
backend. The fake API is checked against the real contract (`backend/openapi.yaml`): every
request the MCP server sends and every answer the fake gives must match it, so a contract
change the MCP server doesn't follow fails here. They cover the tools and their
annotations, filters and trimmed answers, private entries, the note on user-written text,
contact details kept out, every write tool, errors with their next step, token renewal,
one shared sign-in, a refused password tried only once, a redirect, a time-out, a web page
instead of JSON, an answer of the wrong shape, and the backend being down.
