import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";

// What the report check (decision record 0005) found, shown before a report is sent.
// The tenant decides: apply a suggestion, open the earlier issue, edit, or send anyway.

const HEADINGS = {
  safety: "Stay safe",
  urgency: "Is it urgent?",
  duplicate: "Already reported?",
};

/** While the check runs: what's happening, and a way out. */
export function ReportCheckProgress({ onSkip }) {
  return (
    <div className="report-check report-check--progress" role="status">
      <span className="report-check__spinner" aria-hidden="true" />
      <div>
        <p className="report-check__lead">Checking your report before it's sent…</p>
        <p className="small muted">The assistant runs on this computer, so it can take up to a minute.</p>
      </div>
      <button type="button" className="button--ghost button--small" onClick={onSkip}>
        Skip and send now
      </button>
    </div>
  );
}

/**
 * @param {{ result: { checkedBy, suggestions, steps }, onApplyUrgency: (urgency) => void,
 *           onSend: () => void, onEdit: () => void, busy?: boolean }} props
 */
export function ReportCheckReview({ result, onApplyUrgency, onSend, onEdit, busy = false }) {
  const headingRef = useRef(null);
  useEffect(() => headingRef.current?.focus(), []); // screen readers hear the panel straight away

  const { suggestions } = result;
  return (
    <section className="report-check" aria-labelledby="report-check-title">
      <h2 id="report-check-title" tabIndex={-1} ref={headingRef}>
        Before you send
      </h2>
      {suggestions.length === 0 && <p>All set. Your report is ready to send.</p>}
      <ul className="report-check__list">
        {suggestions.map((s) => (
          <li key={`${s.kind}-${s.issue?.id ?? ""}`} className={`report-check__item report-check__item--${s.kind}`}>
            <h3>{HEADINGS[s.kind]}</h3>
            <p>{s.message}</p>
            {s.kind === "urgency" && (
              <button type="button" className="button--small" onClick={() => onApplyUrgency(s.urgency)} disabled={busy}>
                Mark as Urgent
              </button>
            )}
            {s.kind === "duplicate" && (
              <Link to={`/issues/${s.issue.id}`} className="button button--ghost button--small">
                Open #{s.issue.id}: {s.issue.title}
              </Link>
            )}
          </li>
        ))}
      </ul>

      <details className="report-check__how">
        <summary>How was this checked?</summary>
        <p className="small muted">
          {result.checkedBy === "ai"
            ? "An AI model running on this computer looked into it, step by step. Safety advice always comes from FixIt's built-in rules."
            : "FixIt's built-in rules checked it."}
        </p>
        <ol className="small">
          {result.steps.map((step, i) => (
            <li key={i}>{step.summary}</li>
          ))}
        </ol>
      </details>

      <div className="button-row">
        <button type="button" onClick={onSend} disabled={busy}>
          {busy ? "Sending…" : "Send report"}
        </button>
        <button type="button" className="button--ghost" onClick={onEdit} disabled={busy}>
          Edit report
        </button>
      </div>
    </section>
  );
}
