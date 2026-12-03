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
it's built this way: [decision record 0007](../docs/decisions/0007-mcp-server.md).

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
| `add_comment` | Add a message to an issue (shared, or private landlord-worker) | `POST /issues/{id}/comments` |
| `change_status` | Move an issue to a new status, with a note when needed | `PATCH /issues/{id}/status` |

The first seven only read. The last two act in the user's name and are marked as writes,
so MCP clients ask before running them.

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

Only use a real account's password in a config file on your own computer, and remember
that whatever the assistant reads (tenants' names, addresses, messages) goes to the AI
model you use.

## Code

```
mcp/
├── src/
│   ├── index.js    starts the server over stdio, reads the settings
│   ├── server.js   the tools: input schemas, and trimming API answers for the assistant
│   └── api.js      the FixIt API client: sign-in, token renewal, Problem Details errors
└── test/
    └── server.test.js
```

## Tests

```bash
npm test
```

11 tests, through a real MCP client against a fake FixIt API, so they need no database or
backend: the tool list and annotations, filters and trimmed answers, timelines with
private entries marked, API errors and validation errors, token renewal, a wrong password,
and the backend being down.
