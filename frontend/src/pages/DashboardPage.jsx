import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useApi } from "../useApi.js";
import IssueList from "../components/IssueList.jsx";
import OfferList from "../components/OfferList.jsx";
import PropertyMap from "../components/PropertyMap.jsx";
import ActivityFeed from "../components/ActivityFeed.jsx";
import { CategoryBars, WeeklyTrend } from "../components/Charts.jsx";
import { EmptyState, ErrorMessage, Skeleton } from "../components/Status.jsx";
import { formatHours, PIN_LABELS, pinState, propertyName } from "../labels.js";
import { rich, t } from "../i18n/index.js";

function prefersReducedMotion() {
  return typeof window === "undefined" || !window.matchMedia || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Animate a number from 0 up to `target` once (ease-out, ~0.8 s). With reduced motion,
 * or where animation isn't available (tests), it shows the final number at once.
 */
function useCountUp(target, duration = 800) {
  const [value, setValue] = useState(() => (prefersReducedMotion() ? target : 0));
  useEffect(() => {
    if (prefersReducedMotion() || typeof requestAnimationFrame !== "function") {
      setValue(target);
      return;
    }
    let frame;
    const start = performance.now();
    const step = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      setValue(Math.round(target * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return value;
}

function Tile({ value = 0, label, tone, to }) {
  const shown = useCountUp(value);
  const className = `tile${tone && value ? ` tile--${tone}` : ""}`;
  const body = (
    <>
      {/* Screen readers get the final number, not every step of the animation. */}
      <span className="tile__value" aria-hidden="true">
        {shown}
      </span>
      <span className="visually-hidden">{value} </span>
      <span className="tile__label">{label}</span>
    </>
  );
  return to ? (
    <Link to={to} className={className}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

/** The properties beside the map. Hovering or focusing a card highlights its pin, and clicking a pin highlights the card. */
function PropertyCards({ homes, role, selectedId, onSelect, cardRefs }) {
  return (
    <ul className="dash-cards" aria-label={t(role === "landlord" ? "dashboard.yourProperties" : "dashboard.properties")}>
      {homes.map((p) => {
        const state = pinState(p);
        return (
          <li
            key={p.id}
            ref={(el) => (el ? cardRefs.current.set(p.id, el) : cardRefs.current.delete(p.id))}
            className={`dash-card${selectedId === p.id ? " dash-card--selected" : ""}`}
            onMouseEnter={() => onSelect(p.id)}
          >
            <Link to={`/properties/${p.id}`} className="dash-card__link" onFocus={() => onSelect(p.id)}>
              <span className={`pin-dot pin-dot--${state}`} title={PIN_LABELS[state]} aria-hidden="true" />
              <span className="dash-card__text">
                <strong className="dash-card__title">{propertyName(p)}</strong>
                <span className="muted small">
                  {t("dashboard.openCount", { count: p.openIssueCount })}
                  {p.urgentIssueCount ? <strong className="text-danger"> · {t("dashboard.urgentCount", { count: p.urgentIssueCount })}</strong> : null}
                  {role === "landlord" ? ` · ${t("dashboard.tenantCount", { count: p.tenantCount })}` : ` · ${p.landlord.name}`}
                  {p.latitude === null && ` · ${t("dashboard.notOnMap")}`}
                </span>
                <span className="visually-hidden">{PIN_LABELS[state]}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function MapLegend() {
  return (
    <ul className="map-legend" aria-label={t("dashboard.mapKey")}>
      {Object.entries(PIN_LABELS).map(([state, label]) => (
        <li key={state}>
          <span className={`pin-dot pin-dot--${state}`} aria-hidden="true" /> {label}
        </li>
      ))}
    </ul>
  );
}

/** Map of properties with pins coloured by state, and the matching cards beside it. */
function PropertiesPanel({ homes, more, role }) {
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState(null);
  const cardRefs = useRef(new Map());
  const mapped = homes.filter((p) => p.latitude !== null && p.longitude !== null);

  function onPin(id) {
    setSelectedId(id);
    const card = cardRefs.current.get(id);
    card?.scrollIntoView?.({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }

  const title = t({ landlord: "dashboard.yourProperties", tenant: "dashboard.yourHome", worker: "dashboard.whereJobsAre" }[role]);
  return (
    <section className="panel dash-map" aria-labelledby="dash-map-title">
      <div className="section__head">
        <h2 id="dash-map-title" className="panel__title">
          {title}
        </h2>
        {role !== "worker" && <Link to="/properties">{t(role === "landlord" ? "dashboard.manage" : "dashboard.details")}</Link>}
      </div>
      {homes.length === 0 ? (
        role === "landlord" ? (
          <EmptyState
            title={t("dashboard.noPropertiesTitle")}
            action={
              <Link to="/properties/new" className="button">
                {t("dashboard.addFirstProperty")}
              </Link>
            }
          >
            {t("dashboard.noPropertiesText")}
          </EmptyState>
        ) : (
          <EmptyState title={t("dashboard.noJobLocationsTitle")}>{t("dashboard.noJobLocationsText")}</EmptyState>
        )
      ) : (
        <div className="dash-map__body">
          {mapped.length > 0 ? (
            <div>
              <PropertyMap
                properties={mapped}
                height={300}
                colourByState
                selectedId={selectedId}
                // A first click highlights the card; clicking the same pin again opens the property.
                onSelect={(id) => (id === selectedId ? navigate(`/properties/${id}`) : onPin(id))}
              />
              <MapLegend />
            </div>
          ) : (
            <p className="muted small">{t("dashboard.noneMapped")}</p>
          )}
          <div>
            <PropertyCards homes={homes} role={role} selectedId={selectedId} onSelect={setSelectedId} cardRefs={cardRefs} />
            {more && (
              <p className="muted small">
                {t("dashboard.showingFirst", { count: homes.length })} <Link to="/properties">{t("dashboard.seeAll")}</Link>
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/** Median time to first response and to close, with how many issues each is based on. */
function ResponseTimes({ rt, role }) {
  const metrics = [
    {
      key: "first",
      label: t(role === "tenant" ? "dashboard.landlordFirstResponse" : "dashboard.firstResponse"),
      hours: rt.medianHoursToFirstResponse,
      count: rt.respondedCount,
    },
    { key: "close", label: t(role === "tenant" ? "dashboard.fixedAndClosed" : "dashboard.timeToClose"), hours: rt.medianHoursToClose, count: rt.closedCount },
  ];
  return (
    <div className="metrics">
      {metrics.map((m) => (
        <div key={m.key} className="metric">
          <span className="metric__label">{m.label}</span>
          {m.hours === null ? (
            <>
              <span className="metric__value metric__value--none">{t("dashboard.notEnoughData")}</span>
              <span className="muted small">{t("dashboard.shownOnce")}</span>
            </>
          ) : (
            <>
              <span className="metric__value">{formatHours(m.hours)}</span>
              <span className="muted small">{t("dashboard.medianOf", { count: m.count })}</span>
            </>
          )}
        </div>
      ))}
      <p className="muted small metrics__note">{t("dashboard.windowNote", { count: rt.windowDays })}</p>
    </div>
  );
}

/** Response times, issues by category and the 12-week trend, from GET /dashboard/stats. */
function StatsPanels({ stats, role }) {
  if (stats.error) {
    return (
      <div className="dash-charts">
        <ErrorMessage error={stats.error} title={t("dashboard.couldntLoadStats")} onRetry={stats.reload} />
      </div>
    );
  }
  if (!stats.data) {
    return (
      <div className="dash-charts">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} variant="block" height={220} label={i === 1 ? t("dashboard.loadingStats") : ""} />
        ))}
      </div>
    );
  }
  const s = stats.data;
  return (
    <div className="dash-charts">
      <section className="panel" aria-labelledby="rt-title">
        <h2 id="rt-title" className="panel__title">
          {t("dashboard.responseTimes")}
        </h2>
        <ResponseTimes rt={s.responseTimes} role={role} />
      </section>
      <section className="panel" aria-labelledby="cat-title">
        <h2 id="cat-title" className="panel__title">
          {t("charts.byCategory")}
        </h2>
        <CategoryBars byCategory={s.byCategory} />
      </section>
      <section className="panel" aria-labelledby="trend-title">
        <h2 id="trend-title" className="panel__title">
          {t("dashboard.last12Weeks")}
        </h2>
        <WeeklyTrend weekly={s.weekly} />
      </section>
    </div>
  );
}

// What each role needs to see first. A function, so the texts are read in the current language.
function copyFor(role) {
  const copy = {
    landlord: {
      section: "dashboard.needsAttention",
      empty: "dashboard.landlordEmpty",
      tiles: (s) => [
        { key: "active", value: s.active, label: t("dashboard.activeIssues"), to: "/issues" },
        { key: "urgent", value: s.urgent, label: t("dashboard.urgent"), tone: "danger", to: "/issues?urgency=urgent" },
        { key: "unack", value: s.unacknowledged, label: t("dashboard.awaitingYourResponse"), tone: "warning" },
        { key: "unassigned", value: s.unassigned, label: t("dashboard.noWorkerAssigned"), tone: "warning", to: "/issues?assignment=unassigned" },
        { key: "confirm", value: s.needsYourConfirmation, label: t("dashboard.approveWork"), tone: "warning", to: "/issues?status=resolved" },
      ],
    },
    tenant: {
      section: "dashboard.yourOpenIssues",
      empty: "dashboard.tenantEmpty",
      tiles: (s) => [
        { key: "active", value: s.active, label: t("dashboard.activeIssues"), to: "/issues" },
        { key: "urgent", value: s.urgent, label: t("dashboard.urgent"), tone: "danger", to: "/issues?urgency=urgent" },
        { key: "unack", value: s.unacknowledged, label: t("dashboard.notYetAcknowledged"), tone: "warning" },
        { key: "confirm", value: s.needsYourConfirmation, label: t("dashboard.pleaseConfirm"), tone: "warning", to: "/issues?status=resolved" },
      ],
    },
    worker: {
      section: "dashboard.yourJobs",
      empty: "dashboard.workerEmpty",
      tiles: (s) => [
        { key: "offers", value: s.pendingOffers, label: t("dashboard.offersWaiting"), tone: "warning" },
        { key: "active", value: s.active, label: t("dashboard.activeJobs"), to: "/issues" },
        { key: "urgent", value: s.urgent, label: t("dashboard.urgent"), tone: "danger", to: "/issues?urgency=urgent" },
        { key: "awaiting", value: s.awaitingConfirmation, label: t("dashboard.awaitingConfirmation"), to: "/issues?status=resolved" },
      ],
    },
  }[role];
  return { ...copy, section: t(copy.section), empty: t(copy.empty) };
}

function subtitle(role, s, homes) {
  if (role === "landlord") {
    if (s.unacknowledged) return t("dashboard.subtitleUnacknowledged", { count: s.unacknowledged });
    if (s.unassigned) return t("dashboard.subtitleUnassigned", { count: s.unassigned });
    return t("dashboard.subtitleUpToDate");
  }
  if (role === "worker") {
    if (s.pendingOffers) return t("dashboard.subtitleOffers", { count: s.pendingOffers });
    return t(s.active ? "dashboard.subtitleWorking" : "dashboard.subtitleNoJobs");
  }
  return t(homes.length ? "dashboard.subtitleTenant" : "dashboard.subtitleLinkHome");
}

export default function DashboardPage() {
  const { user } = useAuth();
  const role = user.role;

  const summary = useApi((signal) => api.issueSummary({ signal }), [], { live: true });
  // The first 100 (the API's largest page) is plenty for a dashboard map; the
  // Properties page has "Load more" for the rest.
  const properties = useApi((signal) => api.listProperties({ limit: 100 }, { signal }), [], { live: true });
  const stats = useApi((signal) => api.dashboardStats({ signal }), [], { live: true });
  // The top of the inbox: the server's default `priority` sort puts what needs attention first.
  const issues = useApi((signal) => api.listIssues({ status: "active", limit: 5 }, { signal }), [], { live: true });
  const offers = useApi((signal) => (role === "worker" ? api.offers({ signal }) : Promise.resolve(null)), [role], { live: true });

  const header = (homes, s) => (
    <div className="page-header page-header--row">
      <div>
        <h1>{t("dashboard.greeting", { name: user.name.split(" ")[0] })}</h1>
        {s && <p className="muted">{subtitle(role, s, homes)}</p>}
      </div>
      {role === "landlord" && (
        <Link to="/properties/new" className="button">
          {t("dashboard.addProperty")}
        </Link>
      )}
      {role === "tenant" && homes.length > 0 && (
        <Link to="/issues/new" className="button">
          {t("dashboard.reportIssue")}
        </Link>
      )}
    </div>
  );

  const error = summary.error || properties.error;
  if (error) {
    return (
      <>
        {header([], null)}
        <ErrorMessage
          error={error}
          title={t("dashboard.couldntLoad")}
          onRetry={() => {
            summary.reload();
            properties.reload();
          }}
        />
      </>
    );
  }
  if (!summary.data || !properties.data) {
    return (
      <>
        {header([], null)}
        <Skeleton variant="tiles" count={4} label={t("dashboard.loading")} />
        <Skeleton variant="block" height={300} label="" />
      </>
    );
  }

  const s = summary.data;
  const homes = properties.data.items;
  const copy = copyFor(role);

  if (role === "tenant" && homes.length === 0) {
    return (
      <>
        {header(homes, s)}
        <EmptyState
          icon="🏠"
          title={t("dashboard.notLinkedTitle")}
          action={
            <Link to="/join" className="button">
              {t("dashboard.enterJoinCode")}
            </Link>
          }
        >
          {t("dashboard.notLinkedText")}
        </EmptyState>
      </>
    );
  }

  return (
    <>
      {header(homes, s)}

      {role === "worker" && !user.trade && (
        <div className="banner banner--info" role="status">
          {rich("dashboard.setTradeBanner", { link: (text) => <Link to="/team">{text}</Link> })}
        </div>
      )}
      {role === "worker" && (
        <section className="section section--first">
          <h2>{t("dashboard.jobOffers")}</h2>
          {offers.error ? (
            <ErrorMessage error={offers.error} title={t("dashboard.couldntLoadOffers")} onRetry={offers.reload} />
          ) : !offers.data ? (
            <Skeleton variant="list" count={1} label={t("dashboard.loadingOffers")} />
          ) : (
            <OfferList
              offers={offers.data.items}
              onAnswered={() => {
                offers.reload();
                summary.reload();
                stats.reload();
              }}
            />
          )}
        </section>
      )}

      <div className="tiles">
        {copy.tiles(s).map(({ key, ...tile }) => (
          <Tile key={key} {...tile} />
        ))}
      </div>

      <div className="dash-grid">
        <div className="dash-grid__main">
          {(role !== "worker" || homes.length > 0) && <PropertiesPanel homes={homes} more={properties.data.page.hasMore} role={role} />}
          <section className="section">
            <div className="section__head">
              <h2>{copy.section}</h2>
              <Link to="/issues">{t(role === "worker" ? "dashboard.allJobs" : "dashboard.allIssues")}</Link>
            </div>
            {issues.error ? (
              <ErrorMessage error={issues.error} title={t("dashboard.couldntLoadIssues")} onRetry={issues.reload} />
            ) : !issues.data ? (
              <Skeleton variant="list" count={3} label={t("dashboard.loadingIssues")} />
            ) : issues.data.items.length === 0 ? (
              <EmptyState
                icon="✓"
                title={copy.empty}
                action={
                  role === "tenant" && (
                    <Link to="/issues/new" className="button button--small">
                      {t("dashboard.reportIssue")}
                    </Link>
                  )
                }
              />
            ) : (
              <IssueList issues={issues.data.items} showReporter={role !== "tenant"} />
            )}
          </section>
        </div>
        <aside className="dash-grid__side">
          <ActivityFeed viewerId={user.id} />
        </aside>
      </div>

      <StatsPanels stats={stats} role={role} />
    </>
  );
}
