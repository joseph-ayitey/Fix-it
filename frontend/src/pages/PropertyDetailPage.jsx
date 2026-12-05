import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useApi, usePagedApi } from "../useApi.js";
import PropertyMap from "../components/PropertyMap.jsx";
import IssueList from "../components/IssueList.jsx";
import PropertyActions from "../components/PropertyActions.jsx";
import { EmptyState, ErrorMessage, LoadMore, Skeleton } from "../components/Status.jsx";
import { formatDate, propertyName } from "../labels.js";
import { locale, t } from "../i18n/index.js";

const GEOCODE_KEYS = {
  no_match: "property.geocodeNoMatch",
  failed: "property.geocodeFailed",
  pending: "property.geocodePending",
};

function formatCode(code) {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

function JoinCodePanel({ property, onChange }) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(property.joinCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the code is on screen anyway */
    }
  }

  async function rotate() {
    if (!window.confirm(t("property.confirmNewCode"))) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await api.rotateJoinCode(property.id));
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel">
      <h2 className="panel__title">{t("property.inviteTenants")}</h2>
      <p className="muted small">{t("property.inviteText")}</p>
      <div className="join-code">
        <code className="join-code__value" aria-label={t("property.joinCode")}>
          {formatCode(property.joinCode)}
        </code>
        <button type="button" className="button--ghost" onClick={copy}>
          {t(copied ? "property.copied" : "property.copy")}
        </button>
        <button type="button" className="button--ghost" onClick={rotate} disabled={busy}>
          {t("property.newCode")}
        </button>
      </div>
      <ErrorMessage error={error} title={t("property.couldntChangeCode")} />
    </div>
  );
}

function TenantsPanel({ property, onChange }) {
  const [error, setError] = useState(null);

  async function remove(tenant) {
    if (!window.confirm(t("property.confirmRemoveTenant", { name: tenant.name }))) return;
    setError(null);
    try {
      await api.removeTenant(property.id, tenant.id);
      onChange(await api.getProperty(property.id));
    } catch (err) {
      setError(err);
    }
  }

  return (
    <div className="panel">
      <h2 className="panel__title">{t("property.tenants")}</h2>
      {property.tenants.length === 0 ? (
        <p className="muted small">{t("property.noTenants")}</p>
      ) : (
        <ul className="plain-list">
          {property.tenants.map((tenant) => (
            <li key={tenant.id} className="plain-list__row">
              <span>
                <strong>{tenant.name}</strong>
                <br />
                <a href={`mailto:${tenant.email}`} className="small">
                  {tenant.email}
                </a>
                <span className="muted small"> · {t("property.since", { date: new Date(tenant.joinedAt).toLocaleDateString(locale()) })}</span>
              </span>
              <button type="button" className="button--ghost button--small" onClick={() => remove(tenant)}>
                {t("property.remove")}
              </button>
            </li>
          ))}
        </ul>
      )}
      <ErrorMessage error={error} title={t("property.couldntRemoveTenant")} />
    </div>
  );
}

export default function PropertyDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isLandlord = user.role === "landlord";

  const property = useApi((signal) => api.getProperty(id, { signal }), [id], { live: true });
  const issues = usePagedApi((cursor, signal, size) => api.listIssues({ propertyId: id, limit: size ?? 20, cursor }, { signal }), [id], { live: true });
  const [geocode, setGeocode] = useState({ busy: false, error: null });

  if (property.error) {
    // A malformed id is a 400 (path.propertyId) and someone else's property a 404:
    // to the user, both mean there's no such property for them.
    const missing = [400, 404].includes(property.error.status);
    return (
      <>
        <ErrorMessage
          error={property.error}
          title={t(missing ? "property.notFound" : "property.couldntLoad")}
          onRetry={missing ? undefined : property.reload}
        />
        <Link to="/properties">{t("property.back")}</Link>
      </>
    );
  }
  if (!property.data) {
    return (
      <div className="detail">
        <Skeleton variant="block" height={280} label={t("property.loading")} />
        <Skeleton variant="list" count={3} label="" />
      </div>
    );
  }
  const p = property.data;

  async function retryGeocode() {
    setGeocode({ busy: true, error: null });
    try {
      property.setData(await api.retryGeocode(p.id));
      setGeocode({ busy: false, error: null });
    } catch (err) {
      setGeocode({ busy: false, error: err });
    }
  }

  return (
    <>
      <p>
        <Link to={user.role === "worker" ? "/issues" : "/properties"}>{t({ landlord: "property.backAll", tenant: "property.backHomes", worker: "property.backJobs" }[user.role])}</Link>
      </p>

      {location.state?.justAdded && (
        <div className="banner banner--success" role="status">
          {t("property.justAdded")}
        </div>
      )}
      {location.state?.justEdited &&
        (location.state.addressChanged && !location.state.onMap ? (
          <div className="banner banner--error" role="status">
            {t("property.savedNotFound")}
          </div>
        ) : (
          <div className="banner banner--success" role="status">
            {t(location.state.addressChanged ? "property.savedOnMap" : "property.saved")}
          </div>
        ))}
      {location.state?.justJoined && (
        <div className="banner banner--success" role="status">
          {t("property.justJoined", { name: p.landlord.name })}
        </div>
      )}

      <div className="page-header page-header--row">
        <div>
          <h1>{propertyName(p)}</h1>
          <p className="muted">{p.displayName ?? p.addressInput}</p>
        </div>
        {user.role === "tenant" && (
          <Link to={`/issues/new?propertyId=${p.id}`} className="button">
            {t("property.reportIssue")}
          </Link>
        )}
        {isLandlord && <PropertyActions property={p} onDeleted={(gone) => navigate("/properties", { state: { deleted: propertyName(gone) } })} />}
      </div>

      <div className="detail">
        <div>
          {p.latitude !== null ? (
            <PropertyMap properties={[p]} height={280} />
          ) : (
            <div className="panel">
              <p className="muted small">{GEOCODE_KEYS[p.geocodeStatus] && t(GEOCODE_KEYS[p.geocodeStatus])}</p>
              {isLandlord && (
                <div className="button-row">
                  <Link to={`/properties/${p.id}/edit`} className="button button--small">
                    {t("property.editAddress")}
                  </Link>
                  {p.geocodeStatus !== "pending" && (
                    <button type="button" className="button--ghost button--small" onClick={retryGeocode} disabled={geocode.busy}>
                      {t(geocode.busy ? "property.lookingUp" : "property.retryLookup")}
                    </button>
                  )}
                </div>
              )}
              <ErrorMessage error={geocode.error} title={t("property.lookupFailed")} />
            </div>
          )}
          {isLandlord ? (
            <>
              <JoinCodePanel property={p} onChange={property.setData} />
              <TenantsPanel property={p} onChange={property.setData} />
            </>
          ) : (
            <div className="panel">
              <h2 className="panel__title">{t("property.landlord")}</h2>
              <p>
                <strong>{p.landlord.name}</strong>
                <br />
                <a href={`mailto:${p.landlord.email}`}>{p.landlord.email}</a>
              </p>
            </div>
          )}
          <p className="muted small">{t("property.added", { date: formatDate(p.createdAt) })}</p>
        </div>

        <section>
          <h2>{t({ landlord: "property.issuesHere", tenant: "property.yourIssuesHere", worker: "property.yourJobsHere" }[user.role])}</h2>
          {issues.error ? (
            <ErrorMessage error={issues.error} title={t("property.couldntLoadIssues")} onRetry={issues.reload} />
          ) : !issues.items ? (
            <Skeleton variant="list" count={2} label={t("property.loadingIssues")} />
          ) : issues.items.length === 0 ? (
            <EmptyState
              title={t("property.noIssues")}
              action={
                user.role === "tenant" && (
                  <Link to={`/issues/new?propertyId=${p.id}`} className="button">
                    {t("property.reportIssue")}
                  </Link>
                )
              }
            >
              {isLandlord ? t("property.noIssuesLandlord") : null}
            </EmptyState>
          ) : (
            <>
              <IssueList issues={issues.items} showProperty={false} showReporter={user.role !== "tenant"} />
              <LoadMore list={issues} label={t("property.loadMoreIssues")} noun={t("property.issuesNoun")} />
            </>
          )}
        </section>
      </div>
    </>
  );
}
