import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useApi } from "../useApi.js";
import { EmptyState, ErrorMessage, Skeleton } from "../components/Status.jsx";
import Avatar from "../components/Avatar.jsx";
import TradeSelect from "../components/TradeSelect.jsx";
import { TRADES } from "../labels.js";

/** Landlord: browse the directory. Offering a job happens from an issue ("Find a worker"). */
function Directory() {
  const [trade, setTrade] = useState("");
  const found = useApi((signal) => api.findWorkers({ trade }, { signal }), [trade]);
  return (
    <section className="section">
      <div className="section__head">
        <h2>Find workers</h2>
        <label className="inline-field">
          <span>Trade</span>
          <TradeSelect id="directory-trade" value={trade} onChange={setTrade} allowAll />
        </label>
      </div>
      <p className="muted small">
        To hire someone, open an issue and use <strong>Find a worker</strong>: they get a job offer they can accept or
        decline. Contact details are shared once they accept.
      </p>
      {found.error ? (
        <ErrorMessage error={found.error} title="Couldn't search" onRetry={found.reload} />
      ) : !found.data ? (
        <Skeleton variant="list" count={3} label="Searching…" />
      ) : found.data.items.length === 0 ? (
        <EmptyState title={trade ? `No ${TRADES[trade].toLowerCase()} has signed up yet.` : "No workers have signed up yet."}>
          {trade ? "Try another trade, or choose All trades." : "Workers appear here once they create an account with a trade."}
        </EmptyState>
      ) : (
          <ul className="issue-list">
            {found.data.items.map((w) => (
              <li key={w.id} className="issue-row">
                <div className="issue-row__link person-row">
                  <Avatar name={w.name} photoUrl={w.photoUrl} />
                  <div>
                    <div className="issue-row__title">
                      {w.name} <span className="badge">{w.tradeLabel}</span>
                      {w.worksForYou && <span className="badge badge--status-resolved">Works for you</span>}
                      {!w.available && <span className="badge">Fully booked</span>}
                    </div>
                    <div className="issue-row__meta">
                      {[w.area, `${w.completedJobs} job${w.completedJobs === 1 ? "" : "s"} completed`, `${w.activeJobs} active`]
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
    const jobs = worker.activeJobs ? ` Their ${worker.activeJobs} active job(s) will become unassigned.` : "";
    if (!window.confirm(`Stop working with ${worker.name}?${jobs}`)) return;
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
        <h1>Workers</h1>
        <p className="muted">Workers join your list when they accept one of your job offers.</p>
      </div>
      <section>
        <h2>Your workers</h2>
        {removed && (
          <div className="banner banner--success" role="status">
            You no longer work with {removed.name}.
            {removed.unassignedIssues > 0 &&
              ` ${removed.unassignedIssues} active issue${removed.unassignedIssues === 1 ? " is" : "s are"} unassigned again: find someone else from the issue.`}
          </div>
        )}
        <ErrorMessage error={error} title="Couldn't remove the worker" />
        {team.error ? (
          <ErrorMessage error={team.error} title="Couldn't load your workers" onRetry={team.reload} />
        ) : !team.data ? (
          <Skeleton variant="list" count={2} label="Loading your workers…" />
        ) : team.data.items.length === 0 ? (
          <EmptyState title="No workers yet.">Open an issue and use "Find a worker" to send your first job offer.</EmptyState>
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
                      <a href={`mailto:${w.email}`}>{w.email}</a> · {w.activeJobs} active job{w.activeJobs === 1 ? "" : "s"}
                    </div>
                  </div>
                  <button type="button" className="button--ghost button--small" onClick={() => remove(w)}>
                    Remove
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
        <h1>Your landlords</h1>
        <p className="muted">Landlords find you by trade and area, and send you job offers. They don't see your email until you accept.</p>
      </div>
      <div className="detail">
        <section className="panel stack">
          <h2 className="panel__title">Your work profile</h2>
          {user.trade ? (
            <p className="small">
              <strong>{TRADES[user.trade]}</strong>
              {user.area ? ` in ${user.area}` : ""} · {user.available === false ? "Fully booked" : "Taking new jobs"}
            </p>
          ) : (
            <div className="banner banner--info" role="status">
              Choose your trade so landlords can find you.
            </div>
          )}
          <p className="small">
            <Link to="/profile">Edit your trade, area, bio and availability on your profile</Link>
          </p>
        </section>
        <section>
          <h2>Landlords you work for</h2>
          {landlords.error ? (
            <ErrorMessage error={landlords.error} title="Couldn't load your landlords" onRetry={landlords.reload} />
          ) : !landlords.data ? (
            <Skeleton variant="list" count={2} label="Loading your landlords…" />
          ) : landlords.data.items.length === 0 ? (
              <EmptyState title="No landlords yet.">Accept a job offer from your dashboard and the landlord appears here.</EmptyState>
            ) : (
              <ul className="issue-list">
                {landlords.data.items.map((l) => (
                  <li key={l.id} className="issue-row">
                    <div className="issue-row__link person-row">
                      <Avatar name={l.name} photoUrl={l.photoUrl} />
                      <div>
                        <div className="issue-row__title">{l.name}</div>
                        <div className="issue-row__meta">
                          {[l.company, `since ${new Date(l.addedAt).toLocaleDateString()}`].filter(Boolean).join(" · ")}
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
