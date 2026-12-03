// Tests the MCP server end to end through a real MCP client, with a fake FixIt API (a
// stand-in for fetch), so they need no database or backend.

import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createApi } from "../src/api.js";
import { createServer } from "../src/server.js";

const USER = { id: 1, email: "landlord@fixit.test", name: "Maria Garcia", role: "landlord", trade: null, area: null, createdAt: "2026-11-01T09:00:00.000Z" };

const ISSUE = {
  id: 7,
  property: { id: 3, label: "Gràcia flat", address: "Carrer de Verdi 12, Barcelona", city: "Barcelona", latitude: 41.4, longitude: 2.15 },
  reporter: { id: 2, name: "Anna Soler" },
  assignee: { id: 4, name: "Pau Vidal", trade: "heating_engineer", tradeLabel: "Heating engineer" },
  assignedAt: "2026-11-20T10:00:00.000Z",
  title: "No hot water",
  description: "The boiler shows error E1 since this morning.",
  category: "heating",
  urgency: "urgent",
  status: "in_progress",
  acknowledgedAt: "2026-11-20T09:30:00.000Z",
  resolvedAt: null,
  confirmations: { tenant: null, landlord: null },
  closedAt: null,
  createdAt: "2026-11-20T09:00:00.000Z",
  updatedAt: "2026-11-20T10:00:00.000Z",
  photoCount: 1,
  allowedTransitions: [{ to: "resolved", noteRequired: false }, { to: "open", noteRequired: true }],
  canConfirm: false,
};

const DETAIL = {
  ...ISSUE,
  events: [
    { id: 1, type: "reported", visibility: "shared", actor: { id: 2, name: "Anna Soler", role: "tenant" }, subject: null, body: "The boiler shows error E1.", fromStatus: null, toStatus: "open", createdAt: "2026-11-20T09:00:00.000Z", photos: [{ id: 1, url: "/api/issues/7/photos/1", originalName: "boiler.jpg", mimeType: "image/jpeg", sizeBytes: 1000 }] },
    { id: 2, type: "comment", visibility: "internal", actor: { id: 1, name: "Maria Garcia", role: "landlord" }, subject: null, body: "Pau, the key is with the neighbour.", fromStatus: null, toStatus: null, createdAt: "2026-11-20T09:40:00.000Z", photos: [] },
    { id: 3, type: "assigned", visibility: "shared", actor: { id: 4, name: "Pau Vidal", role: "worker" }, subject: { id: 4, name: "Pau Vidal", tradeLabel: "Heating engineer" }, body: null, fromStatus: "open", toStatus: "in_progress", createdAt: "2026-11-20T10:00:00.000Z", photos: [] },
  ],
  offers: [{ id: 9, status: "accepted", worker: ISSUE.assignee, message: "Can you go today?", response: "Yes, at 5pm", createdAt: "2026-11-20T09:45:00.000Z", respondedAt: "2026-11-20T09:50:00.000Z" }],
};

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const problem = (status, detail, errors) => json(status, { type: "about:blank", title: "Problem", status, detail, ...(errors ? { errors } : {}) });

/** A fake FixIt API. `routes` maps "METHOD /path" to (request) => Response. Records every call. */
function fakeApi(routes) {
  const calls = [];
  let tokens = 0;
  const fetch = async (url, init) => {
    const u = new URL(url);
    const call = { method: init.method, path: u.pathname.replace(/^\/api/, ""), query: Object.fromEntries(u.searchParams), auth: init.headers.Authorization ?? null, body: init.body ? JSON.parse(init.body) : undefined };
    calls.push(call);
    if (call.method === "POST" && call.path === "/auth/login") {
      if (call.body.password !== "password123") return problem(401, "wrong email or password");
      tokens += 1;
      return json(200, { token: `token-${tokens}`, user: USER });
    }
    const handler = routes[`${call.method} ${call.path}`];
    return handler ? handler(call) : problem(404, "not found");
  };
  return { fetch, calls };
}

async function connect(fetch, options = {}) {
  const api = createApi({ baseUrl: "http://fixit.test/api", email: "landlord@fixit.test", password: "password123", fetch, ...options });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer(api).connect(serverSide);
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(clientSide);
  return client;
}

const call = async (client, name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content[0].text;
  return { isError: r.isError === true, text, data: r.isError ? null : JSON.parse(text) };
};

test("offers the FixIt tools, with reads marked read-only and writes not", async () => {
  const client = await connect(fakeApi({}).fetch);
  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name).sort();
  assert.deepEqual(names, ["add_comment", "change_status", "dashboard_stats", "get_issue", "issue_summary", "list_issues", "list_properties", "recent_activity", "whoami"]);
  for (const t of tools) {
    const writes = t.name === "add_comment" || t.name === "change_status";
    assert.equal(t.annotations.readOnlyHint, !writes, t.name);
  }
  assert.match(client.getInstructions(), /allowedTransitions/);
});

test("signs in on first use and sends the token; list_issues passes filters and trims each issue", async () => {
  const { fetch, calls } = fakeApi({
    "GET /issues": () => json(200, { items: [ISSUE], page: { limit: 20, nextCursor: "abc", hasMore: true } }),
  });
  const client = await connect(fetch);
  const r = await call(client, "list_issues", { status: "active", urgency: "urgent", search: "boiler" });

  assert.equal(calls[0].path, "/auth/login");
  const list = calls.find((c) => c.path === "/issues");
  assert.equal(list.auth, "Bearer token-1");
  assert.deepEqual(list.query, { status: "active", urgency: "urgent", q: "boiler" });
  assert.deepEqual(r.data.issues[0], {
    id: 7, title: "No hot water", status: "in_progress", urgency: "urgent", category: "heating",
    property: "Gràcia flat", city: "Barcelona", reportedBy: "Anna Soler", assignedTo: "Pau Vidal (Heating engineer)",
    acknowledged: true, reportedAt: ISSUE.createdAt, updatedAt: ISSUE.updatedAt, photos: 1,
  });
  assert.deepEqual({ more: r.data.more, nextCursor: r.data.nextCursor }, { more: true, nextCursor: "abc" });
});

test("get_issue gives the timeline, private entries marked, what the user may do, and the offers", async () => {
  const client = await connect(fakeApi({ "GET /issues/7": () => json(200, DETAIL) }).fetch);
  const { data } = await call(client, "get_issue", { issueId: 7 });

  assert.deepEqual(data.youCanChangeStatusTo, ["resolved", "open (needs a note)"]);
  assert.equal(data.youCanConfirmTheFix, false);
  assert.equal(data.timeline.length, 3);
  assert.deepEqual(data.timeline[0], { at: "2026-11-20T09:00:00.000Z", what: "reported", by: "Anna Soler (tenant)", status: "open", text: "The boiler shows error E1.", photos: 1 });
  assert.equal(data.timeline[1].private, true);
  assert.equal(data.timeline[2].worker, "Pau Vidal (Heating engineer)");
  assert.equal(data.timeline[2].status, "open -> in_progress");
  assert.deepEqual(data.jobOffers[0].worker, "Pau Vidal (Heating engineer)");
});

test("an API error comes back as a tool error with the API's own explanation", async () => {
  const client = await connect(
    fakeApi({
      "PATCH /issues/7/status": () => problem(400, "the request isn't valid", [{ field: "note", message: "a note is required to reopen an issue" }]),
    }).fetch,
  );
  const r = await call(client, "change_status", { issueId: 7, status: "open" });
  assert.equal(r.isError, true);
  assert.match(r.text, /400/);
  assert.match(r.text, /note: a note is required to reopen an issue/);
});

test("someone else's issue is a 404, and the assistant is told so", async () => {
  const client = await connect(fakeApi({}).fetch);
  const r = await call(client, "get_issue", { issueId: 999 });
  assert.equal(r.isError, true);
  assert.match(r.text, /404/);
});

test("an expired token is renewed once by signing in again", async () => {
  const { fetch, calls } = fakeApi({
    "GET /issues/summary": (c) => (c.auth === "Bearer old-token" ? problem(401, "your session has expired") : json(200, { active: 3, urgent: 1, unacknowledged: 0, unassigned: 1, awaitingConfirmation: 0, needsYourConfirmation: 0 })),
  });
  const client = await connect(fetch, { token: "old-token" });
  const r = await call(client, "issue_summary");
  assert.equal(r.data.active, 3);
  assert.deepEqual(calls.map((c) => `${c.method} ${c.path} ${c.auth}`), [
    "GET /issues/summary Bearer old-token",
    "POST /auth/login null",
    "GET /issues/summary Bearer token-1",
  ]);
});

test("a wrong password is a clear error, not a crash", async () => {
  const client = await connect(fakeApi({}).fetch, { password: "nope" });
  const r = await call(client, "whoami");
  assert.equal(r.isError, true);
  assert.match(r.text, /wrong email or password/);
});

test("add_comment posts the text as a shared comment unless told otherwise", async () => {
  const { fetch, calls } = fakeApi({ "POST /issues/7/comments": () => json(201, DETAIL) });
  const client = await connect(fetch);

  const r = await call(client, "add_comment", { issueId: 7, text: "  The plumber comes on Thursday.  " });
  assert.match(r.data.done, /Comment added to issue 7/);
  assert.deepEqual(calls.at(-1).body, { body: "The plumber comes on Thursday.", visibility: "shared" });

  await call(client, "add_comment", { issueId: 7, text: "Key is with the neighbour", visibility: "internal" });
  assert.equal(calls.at(-1).body.visibility, "internal");
});

test("bad arguments are refused before anything is sent to FixIt", async () => {
  const { fetch, calls } = fakeApi({});
  const client = await connect(fetch);
  const r = await client.callTool({ name: "change_status", arguments: { issueId: 7, status: "fixed" } });
  assert.equal(r.isError, true);
  assert.equal(calls.length, 0);
});

test("when the backend is down, the assistant is told how to start it", async () => {
  const fetch = async () => {
    throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
  };
  const client = await connect(fetch);
  const r = await call(client, "whoami");
  assert.equal(r.isError, true);
  assert.match(r.text, /not reachable|Couldn't reach/);
  assert.match(r.text, /npm run dev/);
});

test("refuses to start without a way to sign in", () => {
  assert.throws(() => createApi({ baseUrl: "http://fixit.test/api" }), /FIXIT_EMAIL/);
});
