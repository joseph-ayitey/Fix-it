// /api/assistant: see "Assistant" in openapi.yaml and decision record 0005.

import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { checkReport } from "../assistant/agent.js";
import { validate } from "../utils/validate.js";
import { traceReportCheck } from "../telemetry/index.js";

/** @param {{ model: object|null, timeoutMs?: number, logError?: Function }} options model = null: rules only */
export default function assistantRouter({ model, timeoutMs, logError }) {
  const router = Router();
  router.use(requireAuth);

  // POST /api/assistant/report-check: suggestions for a report the tenant is about to send
  router.post("/report-check", requireRole("tenant"), async (req, res) => {
    const input = validate(req.body, {
      propertyId: { type: "integer", required: true },
      title: { required: true, min: 3, max: 120 },
      description: { required: true, min: 10, max: 5000 },
      category: { required: true },
      urgency: {},
    });
    // If the tenant presses "Skip and send now", the browser drops this request: stop
    // the model too, instead of keeping the CPU busy for an answer nobody will read.
    const stop = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) stop.abort();
    });
    let result;
    try {
      result = await traceReportCheck(() => checkReport(req.user, input, { model, timeoutMs, signal: stop.signal, logError }), stop.signal);
    } catch (err) {
      if (stop.signal.aborted) return; // skipped: there's no one left to answer
      throw err;
    }
    if (!stop.signal.aborted) res.json(result);
  });

  return router;
}
