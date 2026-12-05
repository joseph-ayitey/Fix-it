import { useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useApi } from "../useApi.js";
import { StatusBadge, UrgencyBadge } from "../components/Badges.jsx";
import Timeline from "../components/Timeline.jsx";
import IssuePeople from "../components/IssuePeople.jsx";
import PhotoGallery from "../components/PhotoGallery.jsx";
import PhotoPicker from "../components/PhotoPicker.jsx";
import { ErrorMessage, Skeleton } from "../components/Status.jsx";
import {
  ago,
  CATEGORY_LABELS,
  formatDate,
  pendingConfirmations,
  STATUS_LABELS,
  TRADE_FOR_CATEGORY,
  TRADES,
  transitionLabel,
  waitingText,
  workerLabel,
} from "../labels.js";
import { rich, t } from "../i18n/index.js";

/**
 * An action's error. A 409 means the issue changed under us (someone else acted a
 * moment ago, or the offer was already answered): offer to reload it, then decide again.
 */
function ActionError({ error, title, onReload }) {
  return <ErrorMessage error={error} title={title} onRetry={error?.status === 409 ? onReload : undefined} retryLabel={t("issue.reloadIssue")} />;
}

/** Runs an API action with busy/error state; `onDone` gets the result. */
function useAction(onDone) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function run(action) {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      onDone?.(result);
      return true;
    } catch (err) {
      setError(err);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

/** Status buttons: exactly the transitions the server says this viewer may make now. */
function StatusActions({ issue, role, onChanged, onReload }) {
  const [pending, setPending] = useState(null); // transition waiting for its note
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction(onChanged);

  if (!issue.allowedTransitions.length) return null;

  async function submit(to) {
    if (await run(() => api.changeStatus(issue.id, to, note.trim() || undefined))) {
      setPending(null);
      setNote("");
    }
  }

  const label = (to) => transitionLabel(to, role, issue.status);
  const help = pending?.noteRequired
    ? role === "tenant"
      ? t("issue.noteRequiredTenant")
      : t("issue.noteRequiredLandlord")
    : t("issue.noteOptional");

  return (
    <div className="panel">
      <h2 className="panel__title">{role === "tenant" ? t("issue.yourResponse") : t("issue.updateStatus")}</h2>
      {pending ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            submit(pending.to);
          }}
        >
          <label htmlFor="status-note" className="small">
            {help}
          </label>
          <textarea id="status-note" rows={3} required={pending.noteRequired} maxLength={5000} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="button-row">
            <button type="submit" disabled={busy || (pending.noteRequired && !note.trim())}>
              {label(pending.to)}
            </button>
            <button type="button" className="button--ghost" onClick={() => setPending(null)} disabled={busy}>
              {t("issue.cancel")}
            </button>
          </div>
        </form>
      ) : (
        <div className="button-row">
          {issue.allowedTransitions.map((tr) => (
            <button key={tr.to} type="button" className={tr.noteRequired || tr.to === "closed" ? "button--ghost" : ""} onClick={() => setPending(tr)}>
              {label(tr.to)}
            </button>
          ))}
        </div>
      )}
      <ActionError error={error} title={t("issue.couldntUpdate")} onReload={onReload} />
    </div>
  );
}

/**
 * A resolved issue closes when BOTH have confirmed: the tenant (it works) and the
 * landlord (the work is approved). Shows who has, and the button for whoever is next.
 */
function ConfirmationPanel({ issue, role, onChanged, onReload }) {
  const [note, setNote] = useState("");
  const { busy, error, run } = useAction(onChanged);
  if (issue.status !== "resolved") return null;

  const waiting = pendingConfirmations(issue);
  const row = (who, label) => (
    <li className={issue.confirmations[who] ? "check check--done" : "check"}>
      {issue.confirmations[who] ? "✓" : "○"} {label}
      {issue.confirmations[who] && <span className="muted small"> · {formatDate(issue.confirmations[who])}</span>}
    </li>
  );
  const buttonText = role === "landlord" ? t("issue.approveWork") : t("issue.confirmFixed");

  return (
    <div className="panel panel--highlight">
      <h2 className="panel__title">{t("issue.confirmingTitle")}</h2>
      <ul className="checklist">
        {row("tenant", t("issue.tenantConfirms"))}
        {row("landlord", t("issue.landlordApproves"))}
      </ul>
      {issue.canConfirm ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => api.confirmFix(issue.id, note.trim() || undefined));
          }}
        >
          <label className="field">
            <span className="small">{t("issue.noteOptionalLabel")}</span>
            <input value={note} maxLength={5000} onChange={(e) => setNote(e.target.value)} placeholder={role === "landlord" ? t("issue.confirmPlaceholderLandlord") : t("issue.confirmPlaceholderTenant")} />
          </label>
          <div>
            <button type="submit" disabled={busy}>
              {busy ? t("issue.saving") : buttonText}
            </button>
          </div>
        </form>
      ) : (
        <p className="muted small">
          {waiting.length ? t(waiting.length === 2 ? "issue.waitingFor_both" : `issue.waitingFor_${waiting[0]}`) : ""}
          {role === "worker" && t("issue.workerSeesClose")}
        </p>
      )}
      <ActionError error={error} title={t("issue.couldntConfirm")} onReload={onReload} />
    </div>
  );
}

/**
 * Landlord: who's on the job. Assigned -> show them (unassign). An offer waiting ->
 * show it (withdraw). Otherwise: find a worker by trade and send an offer.
 */
function WorkerPanel({ issue, onChanged, onReload }) {
  const suggested = TRADE_FOR_CATEGORY[issue.category];
  const [trade, setTrade] = useState(suggested);
  const [workerId, setWorkerId] = useState(null);
  const [message, setMessage] = useState("");
  const pendingOffer = issue.offers?.find((o) => o.status === "pending");
  // Search only when the search is what's shown: active, nobody assigned, no offer waiting.
  const searching = ["open", "in_progress"].includes(issue.status) && !issue.assignee && !pendingOffer;
  const found = useApi(
    (signal) => (searching ? api.findWorkers({ trade, city: issue.property.city ?? undefined }, { signal }) : Promise.resolve(null)),
    [trade, searching],
  );
  const { busy, error, run } = useAction(onChanged);

  if (!["open", "in_progress"].includes(issue.status)) return null;

  // The contract doesn't promise an order for `offers`, so pick the most recent answer explicitly.
  const lastAnswer = (issue.offers ?? [])
    .filter((o) => ["declined", "withdrawn", "cancelled"].includes(o.status))
    .sort((a, b) => Date.parse(b.respondedAt ?? b.createdAt) - Date.parse(a.respondedAt ?? a.createdAt))[0];

  if (issue.assignee) {
    return (
      <div className="panel">
        <h2 className="panel__title">{t("issue.workerTitle")}</h2>
        <p className="assignee-line">
          <span>{rich("issue.acceptedJob", { b: (text) => <strong>{text}</strong> }, { worker: workerLabel(issue.assignee) })}</span>
          <button type="button" className="button--ghost button--small" disabled={busy} onClick={() => run(() => api.unassignWorker(issue.id))}>
            {t("issue.unassign")}
          </button>
        </p>
        <p className="muted small">{t("issue.talkPrivately")}</p>
        <ActionError error={error} title={t("issue.couldntUnassign")} onReload={onReload} />
      </div>
    );
  }

  if (pendingOffer) {
    return (
      <div className="panel">
        <h2 className="panel__title">{t("issue.workerTitle")}</h2>
        <p className="assignee-line">
          <span>{rich("issue.offerSent", { b: (text) => <strong>{text}</strong> }, { worker: workerLabel(pendingOffer.worker) })}</span>
          <button type="button" className="button--ghost button--small" disabled={busy} onClick={() => run(() => api.withdrawOffer(pendingOffer.id))}>
            {t("issue.withdraw")}
          </button>
        </p>
        <ActionError error={error} title={t("issue.couldntWithdraw")} onReload={onReload} />
      </div>
    );
  }

  return (
    <div className="panel">
      <h2 className="panel__title">{t("issue.findWorker")}</h2>
      {lastAnswer?.status === "declined" && (
        <p className="small text-warning">
          {lastAnswer.response ? t("issue.declinedWithReason", { name: lastAnswer.worker.name, reason: lastAnswer.response }) : t("issue.declined", { name: lastAnswer.worker.name })}
        </p>
      )}
      <label className="field">
        <span className="small">{t("issue.trade")}</span>
        <select value={trade} onChange={(e) => { setTrade(e.target.value); setWorkerId(null); }}>
          {Object.entries(TRADES).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
              {v === suggested ? t("issue.suggested") : ""}
            </option>
          ))}
        </select>
      </label>
      <ErrorMessage error={found.error} title={t("issue.couldntSearch")} onRetry={found.reload} />
      {found.loading && !found.data && <Skeleton variant="list" count={2} label={t("issue.findingWorkers")} />}
      {found.data &&
        (found.data.items.length === 0 ? (
          <p className="muted small">{t("issue.noWorkersForTrade", { trade: TRADES[trade].toLowerCase() })}</p>
        ) : (
          <ul className="worker-choices" aria-label={t("issue.workersLabel")}>
            {found.data.items.map((w) => (
              <li key={w.id}>
                <label className={`worker-choice${workerId === w.id ? " worker-choice--selected" : ""}`}>
                  <input type="radio" name="worker" checked={workerId === w.id} onChange={() => setWorkerId(w.id)} />
                  <span>
                    <strong>{w.name}</strong>
                    {w.worksForYou && <span className="badge badge--status-resolved">{t("issue.worksForYou")}</span>}
                    <br />
                    <span className="muted small">
                      {[w.area, t("issue.doneCount", { count: w.completedJobs }), t("issue.activeCount", { count: w.activeJobs })].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        ))}
      {workerId && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => api.offerJob(issue.id, workerId, message.trim() || undefined)).then((ok) => ok && setMessage(""));
          }}
        >
          <label className="field">
            <span className="small">{t("issue.messageToWorker")}</span>
            <textarea rows={2} maxLength={2000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={t("issue.messagePlaceholder")} />
          </label>
          <div>
            <button type="submit" disabled={busy}>
              {busy ? t("issue.sending") : t("issue.sendOffer")}
            </button>
          </div>
        </form>
      )}
      <ActionError error={error} title={t("issue.couldntSendOffer")} onReload={onReload} />
    </div>
  );
}

function CommentForm({ issue, role, onAdded }) {
  const [body, setBody] = useState("");
  const [photos, setPhotos] = useState([]);
  const [visibility, setVisibility] = useState("shared");
  const { busy, error, run } = useAction((result) => {
    onAdded(result);
    setBody("");
    setPhotos([]);
  });
  // The private thread exists once there's a worker on the job.
  const canPost = role !== "tenant" && Boolean(issue.assignee);

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => api.comment(issue.id, body.trim(), photos, visibility));
      }}
    >
      {canPost && (
        <fieldset className="visibility-toggle">
          <legend className="visually-hidden">{t("issue.whoCanSee")}</legend>
          <label>
            <input type="radio" name="visibility" value="shared" checked={visibility === "shared"} onChange={() => setVisibility("shared")} /> {t("issue.everyone")}
          </label>
          <label>
            <input type="radio" name="visibility" value="internal" checked={visibility === "internal"} onChange={() => setVisibility("internal")} /> {t("issue.privateOption")}
          </label>
        </fieldset>
      )}
      <label htmlFor="comment" className="visually-hidden">
        {t("issue.addComment")}
      </label>
      <textarea
        id="comment"
        rows={3}
        maxLength={5000}
        placeholder={visibility === "internal" ? t("issue.privatePlaceholder") : t("issue.commentPlaceholder")}
        className={visibility === "internal" ? "textarea--private" : ""}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      <ErrorMessage error={error} title={t("issue.couldntPost")} />
      <div className="comment-actions">
        <PhotoPicker files={photos} onChange={setPhotos} disabled={busy} compact />
        <button type="submit" disabled={busy || (!body.trim() && !photos.length)}>
          {busy ? t("issue.posting") : visibility === "internal" ? t("issue.postPrivate") : t("issue.comment")}
        </button>
      </div>
    </form>
  );
}

/** The "please confirm" banner for whoever has to confirm a resolved issue. */
const banner = (role) => (["tenant", "landlord"].includes(role) ? t(`issue.banner_${role}`) : null);

export default function IssueDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const { user } = useAuth();
  const { data: issue, error, setData, reload } = useApi((signal) => api.getIssue(id, { signal }), [id], { live: true });

  if (error) {
    // A malformed id ("/issues/abc") is a 400 for path.issueId, and someone else's issue
    // is a 404 (the API never says which): to the user, both mean "no such issue".
    const missing = [400, 404].includes(error.status);
    return (
      <>
        <ErrorMessage error={error} title={missing ? t("issue.notFound") : t("issue.couldntLoad")} onRetry={missing ? undefined : reload} />
        <Link to="/issues">{t("issue.allIssues")}</Link>
      </>
    );
  }
  if (!issue) {
    return (
      <div className="detail">
        <Skeleton variant="block" height={220} label={t("issue.loading")} />
        <Skeleton variant="list" count={3} label="" />
      </div>
    );
  }

  const unacknowledged = ["open", "in_progress"].includes(issue.status) && !issue.acknowledgedAt;
  const property = issue.property.label ? `${issue.property.label} (${issue.property.address})` : issue.property.address;

  return (
    <>
      <p>
        <Link to="/issues">{t("issue.allIssues")}</Link>
      </p>

      {location.state?.justReported &&
        (location.state.replayed ? (
          // Idempotent-Replayed: true. The first attempt had reached the server (only its
          // response was lost), so no second issue was created.
          <div className="banner banner--info" role="status">
            {t("issue.replayed")}
          </div>
        ) : (
          <div className="banner banner--success" role="status">
            {t("issue.justReported")}
          </div>
        ))}
      {location.state?.justAccepted && (
        <div className="banner banner--success" role="status">
          {t("issue.justAccepted")}
        </div>
      )}
      {issue.canConfirm && banner(user.role) && (
        <div className="banner banner--info" role="status">
          {banner(user.role)}
        </div>
      )}

      <div className="page-header">
        <div className="badge-row">
          <StatusBadge status={issue.status} />
          <UrgencyBadge urgency={issue.urgency} />
          <span className="badge">{CATEGORY_LABELS[issue.category]}</span>
        </div>
        <h1>{issue.title}</h1>
        <p className={unacknowledged ? "text-warning" : "muted"}>{waitingText(issue)}</p>
      </div>

      <div className="detail">
        <div>
          <div className="panel">
            <p className="pre-wrap">{issue.description}</p>
            <PhotoGallery photos={issue.events.find((e) => e.type === "reported")?.photos} />
            <dl className="meta-list small">
              <div>
                <dt>{t("issue.metaProperty")}</dt>
                <dd>
                  <Link to={`/properties/${issue.property.id}`}>{property}</Link>
                </dd>
              </div>
              <div>
                <dt>{t("issue.metaReportedBy")}</dt>
                <dd>
                  {issue.reporter.id === user.id ? t("common.you") : issue.reporter.name}, {formatDate(issue.createdAt)}
                </dd>
              </div>
              <div>
                <dt>{t("issue.metaStatus")}</dt>
                <dd>{STATUS_LABELS[issue.status]}</dd>
              </div>
              <div>
                <dt>{t("issue.metaWorker")}</dt>
                <dd>
                  {issue.assignee ? (issue.assignee.id === user.id ? t("common.you") : workerLabel(issue.assignee)) : <span className="muted">{t("issue.notAssigned")}</span>}
                  {issue.assignee && issue.assignedAt && <span className="muted"> · {t("issue.since", { ago: ago(issue.assignedAt) })}</span>}
                </dd>
              </div>
              <div>
                <dt>{t("issue.metaLastUpdate")}</dt>
                <dd>
                  <time dateTime={issue.updatedAt} title={formatDate(issue.updatedAt)}>
                    {ago(issue.updatedAt)}
                  </time>
                </dd>
              </div>
            </dl>
          </div>
          <IssuePeople people={issue.people} viewerId={user.id} closed={issue.status === "closed"} />
          <ConfirmationPanel issue={issue} role={user.role} onChanged={setData} onReload={reload} />
          {user.role === "landlord" && <WorkerPanel key={issue.id} issue={issue} onChanged={setData} onReload={reload} />}
          <StatusActions issue={issue} role={user.role} onChanged={setData} onReload={reload} />
        </div>

        <section>
          <h2>{t("issue.history")}</h2>
          <Timeline events={issue.events} viewerId={user.id} people={issue.people} />
          {issue.status !== "closed" ? (
            <CommentForm issue={issue} role={user.role} onAdded={setData} />
          ) : (
            <p className="muted small">{t("issue.closedText")}</p>
          )}
        </section>
      </div>
    </>
  );
}
