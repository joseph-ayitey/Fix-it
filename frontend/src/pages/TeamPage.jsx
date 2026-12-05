import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useApi } from "../useApi.js";
import { EmptyState, ErrorMessage, Skeleton } from "../components/Status.jsx";
import Avatar from "../components/Avatar.jsx";
import TradeSelect from "../components/TradeSelect.jsx";
import { TRADES } from "../labels.js";
import { locale, rich, t } from "../i18n/index.js";

/** Landlord: browse the directory. Offering a job happens from an issue ("Find a worker"). */
function Directory() {
  const [trade, setTrade] = useState("");
  const found = useApi((signal) => api.findWorkers({ trade }, { signal }), [trade]);
  return (
    <section className="section">
      <div className="section__head">
        <h2>{t("team.findWorkers")}</h2>
        <label className="inline-field">
          <span>{t("team.trade")}</span>
          <TradeSelect id="directory-trade" value={trade} onChange={setTrade} allowAll />
        </label>
      </div>
      <p className="muted small">{rich("team.howToHire", { b: (text) => <strong>{text}</strong> })}</p>
      {found.error ? (
        <ErrorMessage error={found.error} title={t("team.couldntSearch")} onRetry={found.reload} />
      ) : !found.data ? (
        <Skeleton variant="list" count={3} label={t("team.searching")} />
      ) : found.data.items.length === 0 ? (
        <EmptyState title={trade ? t("team.noneForTrade", { trade: TRADES[trade].toLowerCase() }) : t("team.noneYet")}>
          {trade ? t("team.noneForTradeHint") : t("team.noneYetHint")}
        </EmptyState>
      ) : (
          <ul className="issue-list">
            {found.data.items.map((w) => (
              <li key={w.id} className="issue-row">
                <div className="issue-row__link person-row">
                  <Avatar name={w.name} photoUrl={w.photoUrl} />
                  <div>
                    <div className="issue-row__title">
                      {w.name} <span className="badge">{TRADES[w.trade]}</span>
                      {w.worksForYou && <span className="badge badge--status-resolved">{t("team.worksForYou")}</span>}
                      {!w.available && <span className="badge">{t("team.fullyBooked")}</span>}
                    </div>
                    <div className="issue-row__meta">
                      {[w.area, t("team.jobsCompleted", { count: w.completedJobs }), t("team.activeCount", { count: w.activeJobs })]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                    {w.bio && <p className="small person-row__bio">{w.bio}</p>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
      )}
    </section>
  );
}

function LandlordTeam() {
  const team = useApi((signal) => api.myWorkers({ signal }), [], { live: true });
  const [error, setError] = useState(null);
  const [removed, setRemoved] = useState(null);

  async function remove(worker) {
    const jobs = worker.activeJobs ? t("team.removeConfirmJobs", { count: worker.activeJobs }) : "";
    if (!window.confirm(t("team.removeConfirm", { name: worker.name, jobs }))) return;
    setError(null);
    setRemoved(null);
    try {
      const { unassignedIssues } = await api.removeWorker(worker.id);
      setRemoved({ name: worker.name, unassignedIssues });
      team.reload();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <>
      <div className="page-header">
        <h1>{t("team.title")}</h1>
        <p className="muted">{t("team.intro")}</p>
      </div>
      <section>
        <h2>{t("team.yourWorkers")}</h2>
        {removed && (
          <div className="banner banner--success" role="status">
            {t("team.removed", { name: removed.name })}
            {removed.unassignedIssues > 0 && t("team.removedUnassigned", { count: removed.unassignedIssues })}
          </div>
        )}
        <ErrorMessage error={error} title={t("team.couldntRemove")} />
        {team.error ? (
          <ErrorMessage error={team.error} title={t("team.couldntLoadWorkers")} onRetry={team.reload} />
        ) : !team.data ? (
          <Skeleton variant="list" count={2} label={t("team.loadingWorkers")} />
        ) : team.data.items.length === 0 ? (
          <EmptyState title={t("team.noWorkers")}>{t("team.noWorkersHint")}</EmptyState>
        ) : (
          <ul className="issue-list">
            {team.data.items.map((w) => (
              <li key={w.id} className="issue-row">
                <div className="issue-row__link team-row">
                  <Avatar name={w.name} photoUrl={w.photoUrl} />
                  <div className="team-row__main">
                    <div className="issue-row__title">
                      {w.name} {w.trade && <span className="badge">{TRADES[w.trade]}</span>}
                    </div>
                    <div className="issue-row__meta">
                      <a href={`mailto:${w.email}`}>{w.email}</a> · {t("team.activeJobs", { count: w.activeJobs })}
                    </div>
                  </div>
                  <button type="button" className="button--ghost button--small" onClick={() => remove(w)}>
                    {t("team.remove")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Directory />
    </>
  );
}

function WorkerProfile() {
  const { user } = useAuth();
  const landlords = useApi((signal) => api.myLandlords({ signal }), [], { live: true });

  return (
    <>
      <div className="page-header">
        <h1>{t("team.landlordsTitle")}</h1>
        <p className="muted">{t("team.landlordsIntro")}</p>
      </div>
      <div className="detail">
        <section className="panel stack">
          <h2 className="panel__title">{t("team.workProfile")}</h2>
          {user.trade ? (
            <p className="small">
              <strong>{TRADES[user.trade]}</strong>
              {user.area ? t("team.inArea", { area: user.area }) : ""} · {user.available === false ? t("team.fullyBooked") : t("team.takingJobs")}
            </p>
          ) : (
            <div className="banner banner--info" role="status">
              {t("team.chooseTrade")}
            </div>
          )}
          <p className="small">
            <Link to="/profile">{t("team.editProfile")}</Link>
          </p>
        </section>
        <section>
          <h2>{t("team.landlordsYouWorkFor")}</h2>
          {landlords.error ? (
            <ErrorMessage error={landlords.error} title={t("team.couldntLoadLandlords")} onRetry={landlords.reload} />
          ) : !landlords.data ? (
            <Skeleton variant="list" count={2} label={t("team.loadingLandlords")} />
          ) : landlords.data.items.length === 0 ? (
              <EmptyState title={t("team.noLandlords")}>{t("team.noLandlordsHint")}</EmptyState>
            ) : (
              <ul className="issue-list">
                {landlords.data.items.map((l) => (
                  <li key={l.id} className="issue-row">
                    <div className="issue-row__link person-row">
                      <Avatar name={l.name} photoUrl={l.photoUrl} />
                      <div>
                        <div className="issue-row__title">{l.name}</div>
                        <div className="issue-row__meta">
                          {[l.company, t("team.since", { date: new Date(l.addedAt).toLocaleDateString(locale()) })].filter(Boolean).join(" · ")}
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
        </section>
      </div>
    </>
  );
}

export default function TeamPage() {
  const { user } = useAuth();
  if (user.role === "tenant") return <Navigate to="/" replace />;
  return user.role === "landlord" ? <LandlordTeam /> : <WorkerProfile />;
}
