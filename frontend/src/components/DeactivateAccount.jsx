import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useApi } from "../useApi.js";
import { t } from "../i18n/index.js";
import { ErrorMessage, Field, Loading } from "./Status.jsx";
import { markDeactivated } from "./DeactivatedNotice.jsx";

// "Deactivate account" (roadmap phase 6, decision record 0012), at the bottom of the
// profile page. Instant and final, so it explains first exactly what will happen (from
// GET /auth/me/deactivation), and only then asks for the password.

/** What will happen for this role, as a list of plain sentences. */
function consequences(plan) {
  const e = plan.effects;
  const common = [t("profile.deactivate_signedOut"), t(`profile.deactivate_erased_${plan.role}`), t("profile.deactivate_emailFree")];
  if (plan.role === "tenant") {
    return [
      ...common,
      e.homes ? t("profile.deactivate_tenantHomes", { count: e.homes }) : null,
      e.activeIssues ? t("profile.deactivate_tenantIssues", { count: e.activeIssues }) : null,
      t("profile.deactivate_history_tenant"),
    ].filter(Boolean);
  }
  if (plan.role === "worker") {
    return [
      ...common,
      e.activeJobs ? t("profile.deactivate_workerJobs", { count: e.activeJobs }) : null,
      e.pendingOffers ? t("profile.deactivate_workerOffers", { count: e.pendingOffers }) : null,
      e.landlords ? t("profile.deactivate_workerTeams", { count: e.landlords }) : null,
      t("profile.deactivate_history_worker"),
    ].filter(Boolean);
  }
  return [
    ...common,
    e.workers ? t("profile.deactivate_landlordWorkers", { count: e.workers }) : null,
    e.properties ? t("profile.deactivate_landlordHomes") : null,
    t("profile.deactivate_history_landlord"),
  ].filter(Boolean);
}

/** For landlords: the homes to sort out first. */
function Blockers({ blockers }) {
  return (
    <div className="banner banner--info" role="note">
      <p>
        <strong>{t("profile.deactivate_blockedTitle")}</strong> {t("profile.deactivate_blockedLead")}
      </p>
      <ul className="deactivate__blockers">
        {blockers.map((b) => (
          <li key={b.propertyId}>
            <Link to={`/properties/${b.propertyId}`}>{b.label || b.address}</Link>
            {": "}
            {[
              b.tenants ? t("profile.deactivate_blockerTenants", { count: b.tenants }) : null,
              b.openIssues ? t("profile.deactivate_blockerIssues", { count: b.openIssues }) : null,
            ]
              .filter(Boolean)
              .join(", ")}
          </li>
        ))}
      </ul>
      <p className="small">{t("profile.deactivate_blockedHow")}</p>
    </div>
  );
}

export default function DeactivateAccount() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const { data: plan, error: planError, loading } = useApi((signal) => api.deactivationPlan({ signal }), []);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [state, setState] = useState({ busy: false, error: null });
  const fieldError = state.error?.fieldErrors?.currentPassword;

  async function onSubmit(e) {
    e.preventDefault();
    setState({ busy: true, error: null });
    try {
      await api.deactivate(password);
    } catch (err) {
      setState({ busy: false, error: err });
      return;
    }
    // Gone: signed out, back to the landing page, with a goodbye (DeactivatedNotice).
    markDeactivated();
    signOut();
    navigate("/", { replace: true });
  }

  return (
    <section className="panel stack deactivate" aria-labelledby="deactivate-title">
      <h2 id="deactivate-title" className="panel__title">
        {t("profile.deactivate_title")}
      </h2>
      <p>{t("profile.deactivate_lead")}</p>
      {loading && <Loading />}
      <ErrorMessage error={planError} title={t("profile.deactivate_planFailed")} />
      {plan && (
        <>
          <ul className="deactivate__list">
            {consequences(plan).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {!plan.canDeactivate && <Blockers blockers={plan.blockers} />}
          {plan.canDeactivate && !open && (
            <div className="form__actions">
              <button type="button" className="button--danger" onClick={() => setOpen(true)}>
                {t("profile.deactivate_start")}
              </button>
            </div>
          )}
          {plan.canDeactivate && open && (
            <form className="stack" onSubmit={onSubmit} aria-label={t("profile.deactivate_title")}>
              <p className="deactivate__final">
                <strong>{t("profile.deactivate_final")}</strong>
              </p>
              <Field label={t("profile.deactivate_password")} id="deactivate-password" error={fieldError}>
                <input
                  id="deactivate-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
              <ErrorMessage error={state.error && !fieldError ? state.error : null} title={t("profile.deactivate_failed")} />
              <div className="form__actions">
                <button type="submit" className="button--danger" disabled={state.busy || !password}>
                  {state.busy ? t("profile.deactivate_busy") : t("profile.deactivate_confirm")}
                </button>
                <button type="button" className="button--ghost" onClick={() => setOpen(false)} disabled={state.busy}>
                  {t("profile.deactivate_cancel")}
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </section>
  );
}
