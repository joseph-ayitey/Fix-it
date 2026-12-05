import { useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { api, problemKind } from "../api.js";
import { useApi } from "../useApi.js";
import { ErrorMessage, ErrorSummary, Field, Skeleton, useFocusFirstInvalid } from "../components/Status.jsx";
import PhotoPicker from "../components/PhotoPicker.jsx";
import { ReportCheckProgress, ReportCheckReview } from "../components/ReportCheck.jsx";
import { CATEGORY_LABELS, propertyName, URGENCY_HINTS, URGENCY_LABELS } from "../labels.js";
import { t } from "../i18n/index.js";
import { translateMessage } from "../i18n/messages.js";

// API field names in the order the fields appear on the form (used to focus the first
// invalid one), and the labels the user sees (to link to fields from the error summary).
const FIELDS = ["propertyId", "title", "category", "urgency", "description", "photos"];
const fieldLabels = () => Object.fromEntries(FIELDS.map((f) => [f, t(`newIssue.field_${f}`)]));

/**
 * A new Idempotency-Key (decision record 0003). crypto.randomUUID() only exists in
 * "secure contexts" (https, or http://localhost), so opening the dev server from a
 * phone at http://192.168.x.x would lack it: fall back to 16 random bytes in hex.
 */
function newIdempotencyKey() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export default function NewIssuePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const homes = useApi((signal) => api.listProperties({ limit: 100 }, { signal }), []);

  const [form, setForm] = useState({
    propertyId: params.get("propertyId") ?? "",
    title: "",
    category: "",
    urgency: "normal",
    description: "",
  });
  const [photos, setPhotos] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  // One key per intended report, made when the form is first shown. It is sent with
  // every attempt at THIS report, so if a response is lost and the user presses Send
  // again, the server returns the issue it already created instead of a duplicate.
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  // The report check (decision record 0005) runs when Send is pressed, once per version of
  // the report: `checked` is the report it last looked at, `review` what it found.
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState(null);
  const [review, setReview] = useState(null);
  const stopCheck = useRef(null);
  useFocusFirstInvalid(error, FIELDS);

  if (homes.error) return <ErrorMessage error={homes.error} title={t("newIssue.loadFailed")} onRetry={homes.reload} />;
  if (!homes.data) return <Skeleton variant="block" height={420} label={t("newIssue.loading")} />;
  const myHomes = homes.data.items;
  if (myHomes.length === 0) return <Navigate to="/join" replace />;

  const propertyId = form.propertyId || (myHomes.length === 1 ? String(myHomes[0].id) : "");
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  const fieldErrors = error?.fieldErrors ?? {};

  // No validation in the browser (the form has noValidate): the API checks the report
  // against the contract and lists every problem, which we show next to each field.
  // Unchosen drop-downs are left out rather than sent as "", so the API reports them
  // as missing instead of "not one of the allowed values".
  function reportFields(changes = {}) {
    const f = { ...form, ...changes };
    const fields = { title: f.title.trim(), description: f.description.trim(), urgency: f.urgency };
    if (propertyId) fields.propertyId = Number(propertyId);
    if (f.category) fields.category = f.category;
    return fields;
  }
  const sameReport = (a, b) => b !== null && JSON.stringify(a) === JSON.stringify(b);

  async function onSubmit(e) {
    e.preventDefault();
    setError(null);
    const fields = reportFields();
    if (!sameReport(fields, checked)) {
      const result = await runCheck(fields);
      if (result?.suggestions.length) {
        setReview(result);
        return; // the tenant decides what to do with the suggestions
      }
    }
    await send(fields);
  }

  /** The check's result, or null if it was skipped or failed: it must never stop a report. */
  async function runCheck(fields) {
    const controller = new AbortController();
    stopCheck.current = controller;
    setChecking(true);
    try {
      const result = await api.checkReport(fields, { signal: controller.signal });
      setChecked(fields);
      return result;
    } catch {
      return null; // skipped, the server is unreachable, or the form is incomplete (Send will show why)
    } finally {
      stopCheck.current = null;
      setChecking(false);
    }
  }

  function applyUrgency(urgency) {
    setForm({ ...form, urgency });
    setChecked(reportFields({ urgency })); // the tenant has seen the check: no need to run it again
    setReview({ ...review, suggestions: review.suggestions.filter((s) => s.kind !== "urgency") });
  }

  async function send(fields) {
    setBusy(true);
    setError(null);
    try {
      const { issue, replayed } = await api.reportIssue(fields, photos, { idempotencyKey });
      setIdempotencyKey(newIdempotencyKey()); // done: a further report is a new action
      navigate(`/issues/${issue.id}`, { state: { justReported: true, replayed } });
    } catch (err) {
      setReview(null);
      setError(err);
      setBusy(false);
      // When to make a new key:
      // - unreachable server or 5xx: we can't know whether the issue was created, so KEEP
      //   the key; retrying with it is safe (the server replays the first result).
      // - 409 "request in progress": the first attempt is still running; retry with the
      //   same key to get its result.
      // - any other 4xx (e.g. a 400 the user is about to fix): nothing was stored for this
      //   key, and the corrected report is a different body, which would be a 422 with
      //   the old key. So the next attempt gets a fresh key.
      const keepKey = err.isRetryable || problemKind(err) === "idempotency-request-in-progress";
      if (!keepKey) setIdempotencyKey(newIdempotencyKey());
    }
  }

  return (
    <>
      <p>
        <Link to="/issues">{t("newIssue.back")}</Link>
      </p>
      <div className="page-header">
        <h1>{t("newIssue.title")}</h1>
        <p className="muted">{t("newIssue.lead")}</p>
      </div>

      <form className="form stack" onSubmit={onSubmit} noValidate>
        <fieldset disabled={busy || checking || Boolean(review)} className="stack">
          {myHomes.length > 1 && (
            <Field label={t("newIssue.field_propertyId")} id="propertyId" error={fieldErrors.propertyId}>
              <select id="propertyId" aria-required="true" value={propertyId} onChange={set("propertyId")}>
                <option value="">{t("newIssue.choose")}</option>
                {myHomes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {propertyName(p)}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <Field label={t("newIssue.field_title")} id="title" hint={t("newIssue.titleHint")} error={fieldErrors.title}>
            <input id="title" aria-required="true" maxLength={120} value={form.title} onChange={set("title")} />
          </Field>

          <Field label={t("newIssue.field_category")} id="category" error={fieldErrors.category}>
            <select id="category" aria-required="true" value={form.category} onChange={set("category")}>
              <option value="">{t("newIssue.choose")}</option>
              {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>

          <fieldset className="urgency-picker" aria-describedby={fieldErrors.urgency ? "urgency-error" : undefined}>
            <legend>{t("newIssue.field_urgency")}</legend>
            {Object.entries(URGENCY_LABELS).map(([value, label]) => (
              <label key={value} className={`urgency-option urgency-option--${value}${form.urgency === value ? " urgency-option--selected" : ""}`}>
                <input
                  type="radio"
                  name="urgency"
                  id={value === "low" ? "urgency" : undefined}
                  value={value}
                  checked={form.urgency === value}
                  onChange={set("urgency")}
                />
                <span className="urgency-option__title">{label}</span>
                <span className="urgency-option__text">{URGENCY_HINTS[value]}</span>
              </label>
            ))}
            {fieldErrors.urgency && (
              <small id="urgency-error" className="field__error">
                {translateMessage(fieldErrors.urgency)}
              </small>
            )}
          </fieldset>

          <Field
            label={t("newIssue.field_description")}
            id="description"
            hint={t("newIssue.descriptionHint")}
            error={fieldErrors.description}
          >
            <textarea id="description" aria-required="true" maxLength={5000} rows={6} value={form.description} onChange={set("description")} />
          </Field>

          <PhotoPicker files={photos} onChange={setPhotos} disabled={busy} />
          {fieldErrors.photos && <small className="field__error">{translateMessage(fieldErrors.photos)}</small>}
        </fieldset>

        <ErrorSummary error={error} labels={fieldLabels()} failTitle={t("newIssue.sendFailed")} />
        {error?.isRetryable && (
          <p className="small" role="status">
            {t("newIssue.maybeSent")}
          </p>
        )}
        {checking && <ReportCheckProgress onSkip={() => stopCheck.current?.abort()} />}
        {review && (
          <ReportCheckReview
            result={review}
            busy={busy}
            onApplyUrgency={applyUrgency}
            onSend={() => send(reportFields())}
            onEdit={() => setReview(null)}
          />
        )}
        {!checking && !review && (
          <div className="form__actions">
            <button type="submit" disabled={busy}>
              {busy ? (photos.length ? t("newIssue.uploading") : t("newIssue.sending")) : error?.isRetryable ? t("newIssue.sendAgain") : t("newIssue.send")}
            </button>
          </div>
        )}
      </form>
    </>
  );
}
