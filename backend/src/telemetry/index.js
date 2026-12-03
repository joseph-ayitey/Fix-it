// FixIt's own telemetry: a few business metrics and spans on top of what OpenTelemetry
// records by itself (HTTP requests, Express routes, SQL queries, outgoing calls). See
// decision record 0008.
//
// Everything here uses only @opentelemetry/api, which does nothing until the SDK is
// started (src/telemetry/start.js, loaded with `node --import`). So the app, and the
// tests, run exactly the same with telemetry off.
//
// Attributes are kept to fixed lists (category, urgency, status…): never ids, names or
// free text, so the metrics don't grow without bound and carry no personal data.

import { metrics, trace, SpanStatusCode } from "@opentelemetry/api";

const NAME = "fixit";
let sdk = null;
let instruments = null;

/** Called by start.js once the SDK is running, so the server can flush it on shutdown. */
export function setSdk(started) {
  sdk = started;
}

/** Send what's still buffered before the process exits. Does nothing when telemetry is off. */
export async function shutdownTelemetry() {
  if (!sdk) return;
  try {
    await sdk.shutdown();
  } catch {
    // The collector may already be gone: losing the last few seconds is fine.
  }
}

// Created on first use, after the SDK has registered its meter provider.
function get() {
  if (!instruments) {
    const meter = metrics.getMeter(NAME);
    instruments = {
      reported: meter.createCounter("fixit.issues.reported", {
        description: "Issues reported by tenants",
        unit: "{issue}",
      }),
      statusChanges: meter.createCounter("fixit.issues.status_changes", {
        description: "Issues moved to a new status (closing by confirmation included)",
        unit: "{change}",
      }),
      reportCheck: meter.createHistogram("fixit.report_check.duration", {
        description: "How long the report check took (decision record 0005)",
        unit: "s",
        advice: { explicitBucketBoundaries: [0.05, 0.25, 1, 2.5, 5, 10, 20, 30, 60, 90, 120] },
      }),
    };
  }
  return instruments;
}

export function issueReported(issue) {
  get().reported.add(1, { "fixit.issue.category": issue.category, "fixit.issue.urgency": issue.urgency });
}

export function statusChanged(to) {
  get().statusChanges.add(1, { "fixit.issue.status": to });
}

/**
 * Runs the report check inside its own span and records how long it took and who
 * answered: `ai`, `rules`, `skipped` (the tenant didn't wait) or `error`.
 * @template T @param {() => Promise<T>} fn @param {AbortSignal} [signal] aborted = skipped
 */
export async function traceReportCheck(fn, signal) {
  const tracer = trace.getTracer(NAME);
  return tracer.startActiveSpan("report check", async (span) => {
    const started = performance.now();
    let checkedBy = "error";
    try {
      const result = await fn();
      checkedBy = signal?.aborted ? "skipped" : (result?.checkedBy ?? "error");
      span.setAttribute("fixit.report_check.suggestions", result?.suggestions?.length ?? 0);
      return result;
    } catch (err) {
      if (signal?.aborted) {
        checkedBy = "skipped";
      } else {
        span.recordException(err);
        span.setStatus({ code: SpanStatusCode.ERROR });
      }
      throw err;
    } finally {
      span.setAttribute("fixit.report_check.checked_by", checkedBy);
      get().reportCheck.record((performance.now() - started) / 1000, { "fixit.report_check.checked_by": checkedBy });
      span.end();
    }
  });
}
