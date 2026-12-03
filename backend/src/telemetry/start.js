// Starts OpenTelemetry before the app loads (decision record 0008). It must run first, so
// it can wrap Express, pg and fetch as they're imported: npm run dev / npm start load it
// with `node --import ./src/telemetry/start.js src/server.js`.
//
// OFF unless OTEL_EXPORTER_OTLP_ENDPOINT is set (in .env or the environment). Then traces
// and metrics go over OTLP/HTTP to that address: locally, the Grafana "otel-lgtm"
// container (docker compose --profile telemetry up -d telemetry).

import "dotenv/config";
import { register } from "node:module";
import { setSdk } from "./index.js";

const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;

if (endpoint && process.env.OTEL_SDK_DISABLED !== "true") {
  // Lets the instrumentations wrap packages loaded with `import` (this app is ESM). Newer
  // Node versions run the hook in-thread (module.registerHooks); older ones fall back to
  // module.register, which Node 26 deprecates.
  const hooks = await import("import-in-the-middle/register-hooks.mjs");
  if (hooks.supportsSyncHooks()) hooks.register();
  else register("@opentelemetry/instrumentation/hook.mjs", import.meta.url);

  const { NodeSDK } = await import("@opentelemetry/sdk-node");
  const { PeriodicExportingMetricReader } = await import("@opentelemetry/sdk-metrics");
  const { OTLPTraceExporter } = await import("@opentelemetry/exporter-trace-otlp-http");
  const { OTLPMetricExporter } = await import("@opentelemetry/exporter-metrics-otlp-http");
  const { HttpInstrumentation } = await import("@opentelemetry/instrumentation-http");
  const { ExpressInstrumentation } = await import("@opentelemetry/instrumentation-express");
  const { PgInstrumentation } = await import("@opentelemetry/instrumentation-pg");
  const { UndiciInstrumentation } = await import("@opentelemetry/instrumentation-undici");

  const sdk = new NodeSDK({
    serviceName: process.env.OTEL_SERVICE_NAME || "fixit-api",
    // The exporters read OTEL_EXPORTER_OTLP_ENDPOINT themselves and add /v1/traces, /v1/metrics.
    traceExporter: new OTLPTraceExporter(),
    metricReaders: [
      new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter(),
        exportIntervalMillis: Number(process.env.OTEL_METRIC_EXPORT_INTERVAL) || 10_000,
      }),
    ],
    instrumentations: [
      // Incoming requests (one trace each) and their duration metrics. The health check
      // is polled constantly and would drown out everything else. Outgoing calls are off
      // here: FixIt's own go through fetch (undici, below), and the only other ones are
      // the exporter sending telemetry to the collector.
      new HttpInstrumentation({
        ignoreIncomingRequestHook: (req) => req.url?.startsWith("/api/health") ?? false,
        disableOutgoingRequestInstrumentation: true,
      }),
      // Names each request by its route (GET /api/issues/:issueId), with a span per middleware.
      new ExpressInstrumentation(),
      // One span per SQL query: the statement with $1 placeholders, never the values. Only
      // inside a request (or the report check), so startup migrations don't become traces.
      new PgInstrumentation({ enhancedDatabaseReporting: false, requireParentSpan: true }),
      // Outgoing fetch(): OpenStreetMap lookups and the Ollama model.
      new UndiciInstrumentation(),
    ],
  });
  sdk.start();
  setSdk(sdk);
  console.log(`Telemetry: sending traces and metrics to ${endpoint}`);
}
