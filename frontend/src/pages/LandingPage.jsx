import { Link } from "react-router-dom";
import Icon from "../components/Icons.jsx";
import { rich, t } from "../i18n/index.js";

// The public front page: what FixIt is, how a repair flows from report to "fixed", and
// how each kind of user gets started. Every "Join as ..." button opens sign-up with that
// role already chosen, because the role is the one choice you can't change later.
//
// Each role has its own colour (tenant teal, landlord blue, worker amber), used the same
// way in every section, so "who does what" can be read at a glance.

// The texts are in i18n/locales/<language>/landing.js; these lists only give their
// order, colour and icon.
const FLOW = [
  { key: "flow1", tone: "tenant" },
  { key: "flow2", tone: "landlord" },
  { key: "flow3", tone: "worker" },
  { key: "flow4", tone: "done" },
];

const ROLES = [
  { role: "landlord", icon: "building", steps: 5 },
  { role: "tenant", icon: "home", steps: 5 },
  { role: "worker", icon: "wrench", steps: 5 },
];

const WHY = [
  ["list", "why1"],
  ["clock", "why2"],
  ["lock", "why3"],
  ["checkCircle", "why4"],
];

const HERO_POINTS = ["heroPoint1", "heroPoint2", "heroPoint3"];

// An example issue, drawn as the app shows one: a picture of the product, not real data.
const PREVIEW = [
  { tone: "tenant", key: "preview1" },
  { tone: "landlord", key: "preview2" },
  { tone: "worker", key: "preview3" },
  { tone: "done", key: "preview4" },
];

function HeroPreview() {
  return (
    <div
      className="preview"
      role="img"
      aria-label={t("landing.previewLabel")}
    >
      <span className="preview__stamp">
        <Icon name="check" size={14} /> {t("landing.previewClosed")}
      </span>
      <div className="preview__head">
        <span className="preview__title">{t("landing.previewTitle")}</span>
        <span className="preview__urgent">{t("landing.previewUrgent")}</span>
      </div>
      <p className="preview__meta">{t("landing.previewMeta")}</p>
      <ol className="preview__timeline">
        {PREVIEW.map((e) => (
          <li key={e.key} className={`preview__event tone--${e.tone}`}>
            <span className="preview__dot" />
            <span className="preview__what">{t(`landing.${e.key}What`)}</span>
            <span className="preview__who">{t(`landing.${e.key}Who`)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="landing">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero__text">
          <p className="eyebrow">{t("landing.eyebrow")}</p>
          <h1 id="hero-title" className="hero__title">
            {rich("landing.heroTitle", { hl: (s) => <span className="hero__highlight">{s}</span> })}
          </h1>
          <p className="hero__lead">{rich("landing.heroLead", { b: (s) => <strong>{s}</strong> })}</p>
          <div className="button-row hero__actions">
            <a href="#join" className="button button--large">
              {t("landing.getStarted")} <Icon name="arrow" size={18} />
            </a>
            <Link to="/login" className="button button--ghost button--large">
              {t("landing.signIn")}
            </Link>
          </div>
          <ul className="hero__points">
            {HERO_POINTS.map((p) => (
              <li key={p}>
                <Icon name="check" size={16} /> {t(`landing.${p}`)}
              </li>
            ))}
          </ul>
        </div>
        <HeroPreview />
      </section>

      <section className="landing__section" aria-labelledby="how">
        <div className="section-head">
          <p className="eyebrow">{t("landing.howEyebrow")}</p>
          <h2 id="how">{t("landing.howTitle")}</h2>
          <p className="muted">{t("landing.howLead")}</p>
        </div>
        <ol className="flow">
          {FLOW.map((step, i) => (
            <li key={step.key} className={`flow__step tone--${step.tone}`}>
              <span className="flow__number" aria-hidden="true">
                {i + 1}
              </span>
              <span className="flow__who">{t(`landing.${step.key}Who`)}</span>
              <h3>{t(`landing.${step.key}Title`)}</h3>
              <p>{t(`landing.${step.key}Text`)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="landing__section" aria-labelledby="join">
        <div className="section-head">
          <p className="eyebrow">{t("landing.joinEyebrow")}</p>
          <h2 id="join">{t("landing.joinTitle")}</h2>
          <p className="muted">{t("landing.joinLead")}</p>
        </div>
        <div className="role-cards">
          {ROLES.map((r) => (
            <article key={r.role} className={`role-card tone--${r.role}`}>
              <span className="role-card__icon">
                <Icon name={r.icon} size={24} />
              </span>
              <h3>{t(`landing.${r.role}Title`)}</h3>
              <p className="role-card__pitch">{t(`landing.${r.role}Pitch`)}</p>
              <ol className="role-card__steps">
                {Array.from({ length: r.steps }, (_, i) => (
                  <li key={i}>{t(`landing.${r.role}Step${i + 1}`)}</li>
                ))}
              </ol>
              <Link to={`/signup?role=${r.role}`} className="button role-card__cta">
                {t(`landing.${r.role}Join`)}
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section className="landing__section" aria-labelledby="why">
        <div className="section-head">
          <p className="eyebrow">{t("landing.whyEyebrow")}</p>
          <h2 id="why">{t("landing.whyTitle")}</h2>
        </div>
        <div className="why">
          {WHY.map(([icon, key]) => (
            <div key={key} className="why__item">
              <span className="why__icon">
                <Icon name={icon} size={22} />
              </span>
              <div>
                <h3>{t(`landing.${key}Title`)}</h3>
                <p>{t(`landing.${key}Text`)}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="landing__cta" aria-labelledby="ready">
        <h2 id="ready">{t("landing.readyTitle")}</h2>
        <p>{t("landing.readyLead")}</p>
        <div className="button-row">
          <Link to="/signup" className="button button--large">
            {t("landing.createAccount")}
          </Link>
          <Link to="/login" className="button button--ghost button--large">
            {t("landing.haveAccount")}
          </Link>
        </div>
      </section>
    </div>
  );
}
