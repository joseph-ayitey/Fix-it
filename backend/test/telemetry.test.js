// Telemetry (decision record 0008): FixIt's own metrics and spans are recorded, with
// in-memory exporters instead of Grafana, and start.js stays off unless it's configured.

import { metrics, trace } from "@opentelemetry/api";
import { MeterProvider, MetricReader } from "@opentelemetry/sdk-metrics";
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { startServer } from "./helpers.js";

// Registered before the app records anything (the app creates its instruments on first use).
class TestReader extends MetricReader {
  async onForceFlush() {}
  async onShutdown() {}
}
const reader = new TestReader();
metrics.setGlobalMeterProvider(new MeterProvider({ readers: [reader] }));
const spans = new InMemorySpanExporter();
trace.setGlobalTracerProvider(new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter: spans })] }));

/** The data points of one FixIt metric, as [{ attributes, value }]. */
async function points(name) {
  const { resourceMetrics } = await reader.collect();
  const metric = resourceMetrics.scopeMetrics.flatMap((s) => s.metrics).find((m) => m.descriptor.name === name);
  return metric?.dataPoints ?? [];
}
const count = async (name, attrs) =>
  (await points(name)).filter((p) => Object.entries(attrs).every(([k, v]) => p.attributes[k] === v)).reduce((n, p) => n + p.value, 0);

const ctx = startServer();
let landlord;
let tenant;
let property;

before(async () => {
  landlord = await ctx.signUp("landlord");
  tenant = await ctx.signUp("tenant");
  property = (await ctx.api("POST", "/properties", { token: landlord.token, body: { address: "Metric street 1, Barcelona" } })).body;
  await ctx.api("POST", "/properties/join", { token: tenant.token, body: { code: property.joinCode } });
});

const REPORT = { title: "Sparks from the socket", description: "The kitchen socket sparks when I plug anything in.", category: "electrical", urgency: "urgent" };

test("reporting an issue is counted by category and urgency, once, even when the request is retried", async () => {
  const headers = { "Idempotency-Key": "telemetry-test-1" };
  const first = await ctx.api("POST", "/issues", { token: tenant.token, headers, body: { propertyId: property.id, ...REPORT } });
  const replay = await ctx.api("POST", "/issues", { token: tenant.token, headers, body: { propertyId: property.id, ...REPORT } });
  assert.equal(first.status, 201);
  assert.equal(replay.headers.get("idempotent-replayed"), "true");

  assert.equal(await count("fixit.issues.reported", { "fixit.issue.category": "electrical", "fixit.issue.urgency": "urgent" }), 1);
  // Only fixed lists as attributes: no ids, names or text.
  for (const p of await points("fixit.issues.reported")) {
    assert.deepEqual(Object.keys(p.attributes).sort(), ["fixit.issue.category", "fixit.issue.urgency"]);
  }
});

test("status changes are counted by the new status, including closing by confirmation", async () => {
  const { body: issue } = await ctx.api("POST", "/issues", { token: tenant.token, body: { propertyId: property.id, ...REPORT, title: "Lifecycle" } });
  const move = (who, status, note) => ctx.api("PATCH", `/issues/${issue.id}/status`, { token: who.token, body: { status, note } });
  await move(landlord, "in_progress");
  await move(landlord, "resolved", "Socket replaced");
  assert.equal((await move(tenant, "closed")).status, 403, "refused changes aren't counted");
  const closed = await ctx.api("POST", `/issues/${issue.id}/confirm`, { token: tenant.token, body: {} });
  assert.equal(closed.body.status, "closed");

  assert.equal(await count("fixit.issues.status_changes", { "fixit.issue.status": "in_progress" }), 1);
  assert.equal(await count("fixit.issues.status_changes", { "fixit.issue.status": "resolved" }), 1);
  assert.equal(await count("fixit.issues.status_changes", { "fixit.issue.status": "closed" }), 1);
});

test("the report check gets its own span and a duration, labelled with who answered", async () => {
  spans.reset();
  const res = await ctx.api("POST", "/assistant/report-check", { token: tenant.token, body: { propertyId: property.id, ...REPORT, urgency: "low" } });
  assert.equal(res.status, 200);
  assert.equal(res.body.checkedBy, "rules", "no AI model in the tests");

  const span = spans.getFinishedSpans().find((s) => s.name === "report check");
  assert.ok(span, "a 'report check' span");
  assert.equal(span.attributes["fixit.report_check.checked_by"], "rules");
  assert.equal(span.attributes["fixit.report_check.suggestions"], res.body.suggestions.length);

  const [duration] = (await points("fixit.report_check.duration")).filter((p) => p.attributes["fixit.report_check.checked_by"] === "rules");
  assert.equal(duration.value.count, 1);
  assert.ok(duration.value.sum >= 0);
});

// start.js runs in a child process: it changes the whole process (loader hooks, globals).
const run = promisify(execFile);
const startWith = (endpoint) =>
  run(process.execPath, ["--import", "./src/telemetry/start.js", "-e", "console.log('app ran')"], {
    env: { ...process.env, OTEL_EXPORTER_OTLP_ENDPOINT: endpoint, OTEL_METRIC_EXPORT_INTERVAL: "60000" },
  });

test("start.js does nothing unless OTEL_EXPORTER_OTLP_ENDPOINT is set", async () => {
  const { stdout } = await startWith(""); // empty also stops dotenv filling it in from .env
  assert.equal(stdout.trim(), "app ran");
});

test("with an endpoint, start.js turns telemetry on and the app still starts", async () => {
  // Nothing listens on this port: exporting fails quietly, the app is unaffected.
  const { stdout } = await startWith("http://127.0.0.1:9");
  assert.match(stdout, /Telemetry: sending traces and metrics to http:\/\/127\.0\.0\.1:9/);
  assert.match(stdout, /app ran/);
});
