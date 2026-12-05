import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { getLanguage, locale, t } from "../i18n/index.js";

// What the report check (decision record 0005) found, shown before a report is sent.
// The tenant decides: apply a suggestion, open the earlier issue, edit, or send anyway.
//
// The server writes its messages in English. In English we show them as they are (they
// may include the AI's own reason); in other languages we write them here from what the
// server found: the danger signs, the earlier issue, the counts (decision record 0011).

const english = () => getLanguage() === "en";
const list = (items) => new Intl.ListFormat(locale(), { type: "conjunction" }).format(items);

function when(createdAt) {
  const days = Math.max(0, Math.floor((Date.now() - Date.parse(createdAt)) / 86_400_000));
  if (days === 0) return t("newIssue.when_today");
  if (days === 1) return t("newIssue.when_yesterday");
  return t("newIssue.when_days", { count: days });
}

/** A suggestion's message in the current language. */
export function suggestionText(s) {
  if (english()) return s.message;
  const signs = s.signs ?? [];
  if (s.kind === "safety") return signs.map((id) => t(`newIssue.advice_${id}`)).join(" ");
  if (s.kind === "urgency") {
    const reason = signs.length ? t("newIssue.urgencyBecause", { what: t(`newIssue.sign_${signs[0]}`) }) : t("newIssue.urgencySafetyRisk");
    return t("newIssue.urgencyMessage", { reason });
  }
  const { issue } = s;
  return t("newIssue.duplicateMessage", {
    title: issue.title,
    id: issue.id,
    when: when(issue.createdAt),
    status: t(`newIssue.dupStatus_${issue.status === "open" ? "open" : "in_progress"}`),
  });
}

/** One line of "how was this checked?" in the current language. */
export function stepText(step) {
  if (english()) return step.summary;
  switch (step.action) {
    case "check_danger_signs":
      return step.signs?.length ? t("newIssue.step_signsFound", { list: list(step.signs.map((id) => t(`newIssue.sign_${id}`))) }) : t("newIssue.step_noSigns");
    case "find_my_open_issues":
      if (!step.openIssues) return t("newIssue.step_noOpenIssues");
      return t("newIssue.step_openIssues", {
        count: step.openIssues,
        similar: step.similar ? t("newIssue.step_similar", { count: step.similar }) : t("newIssue.step_similarNone"),
      });
    case "verdict":
      if (step.suggestUrgent && step.duplicateOf) return t("newIssue.step_verdictBoth", { id: step.duplicateOf });
      if (step.suggestUrgent) return t("newIssue.step_verdictUrgent");
      if (step.duplicateOf) return t("newIssue.step_verdictDuplicate", { id: step.duplicateOf });
      return t("newIssue.step_verdictNothing");
    case "ai_unavailable":
      return step.timeoutSeconds ? t("newIssue.step_aiTimeout", { seconds: step.timeoutSeconds }) : t("newIssue.step_aiUnavailable");
    default:
      return step.summary;
  }
}


/** While the check runs: what's happening, and a way out. */
export function ReportCheckProgress({ onSkip }) {
  return (
    <div className="report-check report-check--progress" role="status">
      <span className="report-check__spinner" aria-hidden="true" />
      <div>
        <p className="report-check__lead">{t("newIssue.checking")}</p>
        <p className="small muted">{t("newIssue.checkingNote")}</p>
      </div>
      <button type="button" className="button--ghost button--small" onClick={onSkip}>
        {t("newIssue.skipCheck")}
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
        {t("newIssue.beforeSend")}
      </h2>
      {suggestions.length === 0 && <p>{t("newIssue.allSet")}</p>}
      <ul className="report-check__list">
        {suggestions.map((s) => (
          <li key={`${s.kind}-${s.issue?.id ?? ""}`} className={`report-check__item report-check__item--${s.kind}`}>
            <h3>{t(`newIssue.check_${s.kind}`)}</h3>
            <p>{suggestionText(s)}</p>
            {s.kind === "urgency" && (
              <button type="button" className="button--small" onClick={() => onApplyUrgency(s.urgency)} disabled={busy}>
                {t("newIssue.markUrgent")}
              </button>
            )}
            {s.kind === "duplicate" && (
              <Link to={`/issues/${s.issue.id}`} className="button button--ghost button--small">
                {t("newIssue.openIssue", { id: s.issue.id, title: s.issue.title })}
              </Link>
            )}
          </li>
        ))}
      </ul>

      <details className="report-check__how">
        <summary>{t("newIssue.howChecked")}</summary>
        <p className="small muted">
          {result.checkedBy === "ai"
            ? t("newIssue.checkedByAi")
            : t("newIssue.checkedByRules")}
        </p>
        <ol className="small">
          {result.steps.map((step, i) => (
            <li key={i}>{stepText(step)}</li>
          ))}
        </ol>
      </details>

      <div className="button-row">
        <button type="button" onClick={onSend} disabled={busy}>
          {busy ? t("newIssue.sending") : t("newIssue.sendReport")}
        </button>
        <button type="button" className="button--ghost" onClick={onEdit} disabled={busy}>
          {t("newIssue.editReport")}
        </button>
      </div>
    </section>
  );
}
