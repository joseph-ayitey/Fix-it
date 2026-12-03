// The FixIt MCP server: the tools an AI assistant can use, each one a thin wrapper around a
// FixIt API endpoint (decision record 0007). Answers are trimmed to what's useful to read,
// so the assistant doesn't spend its context on map coordinates and ids it can't use.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ApiError } from "./api.js";

const STATUS = ["open", "in_progress", "resolved", "closed"];
const URGENCY = ["low", "normal", "urgent"];
const CATEGORY = ["plumbing", "electrical", "heating", "appliance", "structural", "pest", "security", "other"];

const INSTRUCTIONS = `FixIt is a property maintenance app: tenants report what's broken, landlords organise the repair, workers fix it.
You are signed in as one FixIt user, and you see exactly what that user sees in the web app (call whoami to find out who and what role).
- Issue statuses: open -> in_progress -> resolved -> closed (closed once both tenant and landlord confirm the fix).
- Use get_issue before changing anything: its allowedTransitions say which status changes this user may make right now, and which need a note.
- Comments with visibility "internal" are private between the landlord and the worker. Tenants never see them.
- add_comment and change_status act in the user's name and everyone on the issue sees them. Confirm the exact text with the user before calling them.`;

const ok = (data) => ({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }] });

/** Turn an API error into a tool error the assistant can read and act on. */
function fail(err) {
  if (!(err instanceof ApiError)) throw err;
  const p = err.problem ?? {};
  const lines = [`FixIt said no (${err.status || "no answer"}): ${p.detail || p.title || err.message}`];
  for (const e of p.errors ?? []) lines.push(`- ${e.field}: ${e.message}`);
  return { isError: true, content: [{ type: "text", text: lines.join("\n") }] };
}

const tool = (handler) => async (args) => {
  try {
    return ok(await handler(args ?? {}));
  } catch (err) {
    return fail(err);
  }
};

const propertyName = (p) => p.label || p.address || p.addressInput;
const person = (p) => (p ? p.name : null);
const worker = (w) => (w ? (w.tradeLabel ? `${w.name} (${w.tradeLabel})` : w.name) : null);

export function briefIssue(i) {
  return {
    id: i.id,
    title: i.title,
    status: i.status,
    urgency: i.urgency,
    category: i.category,
    property: propertyName(i.property),
    city: i.property.city,
    reportedBy: person(i.reporter),
    assignedTo: worker(i.assignee),
    acknowledged: i.acknowledgedAt !== null,
    reportedAt: i.createdAt,
    updatedAt: i.updatedAt,
    photos: i.photoCount,
  };
}

export function detailedIssue(i) {
  const detail = {
    ...briefIssue(i),
    description: i.description,
    address: i.property.address,
    assignedAt: i.assignedAt,
    resolvedAt: i.resolvedAt,
    closedAt: i.closedAt,
    confirmedBy: { tenant: i.confirmations.tenant, landlord: i.confirmations.landlord },
    youCanChangeStatusTo: i.allowedTransitions.map((t) => (t.noteRequired ? `${t.to} (needs a note)` : t.to)),
    youCanConfirmTheFix: i.canConfirm,
    timeline: i.events.map((e) => ({
      at: e.createdAt,
      what: e.type,
      by: `${e.actor.name} (${e.actor.role})`,
      ...(e.visibility === "internal" ? { private: true } : {}),
      ...(e.subject ? { worker: worker(e.subject) } : {}),
      ...(e.toStatus ? { status: e.fromStatus ? `${e.fromStatus} -> ${e.toStatus}` : e.toStatus } : {}),
      ...(e.body ? { text: e.body } : {}),
      ...(e.photos.length ? { photos: e.photos.length } : {}),
    })),
  };
  if (i.offers) {
    detail.jobOffers = i.offers.map((o) => ({
      worker: worker(o.worker),
      status: o.status,
      sentAt: o.createdAt,
      message: o.message,
      response: o.response,
    }));
  }
  return detail;
}

const page = (p) => (p.hasMore ? { more: true, nextCursor: p.nextCursor } : { more: false });

const limit = z.number().int().min(1).max(50).optional().describe("How many to return (default 20).");
const cursor = z.string().optional().describe("nextCursor from the previous answer, to get the next page.");
const issueId = z.number().int().positive().describe("The issue's id (from list_issues).");

/** @param {ReturnType<import("./api.js").createApi>} api */
export function createServer(api) {
  const server = new McpServer({ name: "fixit", version: "1.0.0" }, { instructions: INSTRUCTIONS });
  const read = { readOnlyHint: true, openWorldHint: false };
  const write = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

  server.registerTool(
    "whoami",
    {
      title: "Who am I signed in as?",
      description: "The FixIt user this server is signed in as, and their role (landlord, tenant or worker). Everything else you see is scoped to this user.",
      annotations: read,
    },
    tool(async () => {
      const u = await api.me();
      return { id: u.id, name: u.name, email: u.email, role: u.role, ...(u.role === "worker" ? { trade: u.trade, area: u.area } : {}) };
    }),
  );

  server.registerTool(
    "list_properties",
    {
      title: "List properties",
      description: "Landlord: the properties you own. Tenant: the ones you've joined. Worker: the ones where you have an active job. With open and urgent issue counts.",
      inputSchema: { search: z.string().min(1).max(200).optional().describe("Search in the label and address."), limit, cursor },
      annotations: read,
    },
    tool(async ({ search, limit, cursor }) => {
      const r = await api.request("GET", "/properties", { query: { q: search, limit, cursor } });
      return {
        properties: r.items.map((p) => ({
          id: p.id,
          name: propertyName(p),
          address: p.displayName || p.addressInput,
          city: p.city,
          tenants: p.tenantCount,
          openIssues: p.openIssueCount,
          urgentIssues: p.urgentIssueCount,
        })),
        ...page(r.page),
      };
    }),
  );

  server.registerTool(
    "list_issues",
    {
      title: "List issues",
      description:
        "Issues the user can see (landlord: all on their properties; tenant: the ones they reported; worker: the ones assigned to them). " +
        "Default order is priority: active first, then urgent, then longest waiting. Filters combine with AND.",
      inputSchema: {
        status: z.enum(["active", ...STATUS]).optional().describe("A status, or active for open + in_progress."),
        propertyId: z.number().int().positive().optional(),
        assignment: z.enum(["assigned", "unassigned"]).optional().describe("Only issues with or without a worker."),
        urgency: z.enum(URGENCY).optional(),
        category: z.enum(CATEGORY).optional(),
        search: z.string().min(1).max(200).optional().describe("Search in the title and description."),
        sort: z.enum(["priority", "newest", "updated"]).optional(),
        limit,
        cursor,
      },
      annotations: read,
    },
    tool(async ({ search, ...filters }) => {
      const r = await api.request("GET", "/issues", { query: { ...filters, q: search } });
      return { issues: r.items.map(briefIssue), ...page(r.page) };
    }),
  );

  server.registerTool(
    "get_issue",
    {
      title: "Get one issue",
      description: "One issue with its full timeline (messages, status changes, assignments), job offers (landlords), and what the user may do next.",
      inputSchema: { issueId },
      annotations: read,
    },
    tool(async ({ issueId }) => detailedIssue(await api.request("GET", `/issues/${issueId}`))),
  );

  server.registerTool(
    "issue_summary",
    {
      title: "What needs attention",
      description: "Counts of what needs attention from the user's point of view: active, urgent, not yet responded to, without a worker, waiting for confirmation (and pending job offers for workers).",
      annotations: read,
    },
    tool(() => api.request("GET", "/issues/summary")),
  );

  server.registerTool(
    "dashboard_stats",
    {
      title: "Dashboard statistics",
      description: "Counts by status, urgency and category; median response and close times over the last 90 days; issues reported vs closed per week for the last 12 weeks.",
      annotations: read,
    },
    tool(() => api.request("GET", "/dashboard/stats")),
  );

  server.registerTool(
    "recent_activity",
    {
      title: "Recent activity",
      description: "The latest events across the user's issues, newest first: reports, messages, status changes, assignments, job offers.",
      inputSchema: { limit, cursor },
      annotations: read,
    },
    tool(async ({ limit, cursor }) => {
      const r = await api.request("GET", "/dashboard/activity", { query: { limit, cursor } });
      return {
        events: r.items.map((e) => ({
          at: e.createdAt,
          what: e.type,
          by: `${e.actor.name} (${e.actor.role})`,
          issue: { id: e.issue.id, title: e.issue.title, status: e.issue.status, urgency: e.issue.urgency, property: e.issue.propertyLabel },
          ...(e.visibility === "internal" ? { private: true } : {}),
          ...(e.subject ? { worker: worker(e.subject) } : {}),
          ...(e.toStatus ? { status: e.toStatus } : {}),
          ...(e.excerpt ? { text: e.excerpt } : {}),
        })),
        ...page(r.page),
      };
    }),
  );

  server.registerTool(
    "add_comment",
    {
      title: "Comment on an issue",
      description:
        "Adds a message to an issue's timeline, in the user's name. visibility internal = private between landlord and worker (tenants can't use it). " +
        "Confirm the text with the user first.",
      inputSchema: {
        issueId,
        text: z.string().trim().min(1).max(5000).describe("The message, as it will appear on the timeline."),
        visibility: z.enum(["shared", "internal"]).optional().describe("Default shared: everyone on the issue sees it."),
      },
      annotations: write,
    },
    tool(async ({ issueId, text, visibility }) => {
      const i = await api.request("POST", `/issues/${issueId}/comments`, { body: { body: text, visibility: visibility ?? "shared" } });
      return { done: `Comment added to issue ${i.id} "${i.title}"`, issue: briefIssue(i) };
    }),
  );

  server.registerTool(
    "change_status",
    {
      title: "Change an issue's status",
      description:
        "Moves an issue to a new status, in the user's name. Only the changes listed in get_issue's youCanChangeStatusTo are allowed; some need a note (e.g. reopening). " +
        "Confirm with the user first.",
      inputSchema: {
        issueId,
        status: z.enum(STATUS),
        note: z.string().trim().min(1).max(5000).optional().describe("Why. Required for some changes, shown on the timeline."),
      },
      annotations: write,
    },
    tool(async ({ issueId, status, note }) => {
      const i = await api.request("PATCH", `/issues/${issueId}/status`, { body: { status, ...(note ? { note } : {}) } });
      return { done: `Issue ${i.id} "${i.title}" is now ${i.status}`, issue: briefIssue(i) };
    }),
  );

  return server;
}
