import { Link } from "react-router-dom";
import Icon from "../components/Icons.jsx";

// The public front page: what FixIt is, how a repair flows from report to "fixed", and
// how each kind of user gets started. Every "Join as ..." button opens sign-up with that
// role already chosen, because the role is the one choice you can't change later.
//
// Each role has its own colour (tenant teal, landlord blue, worker amber), used the same
// way in every section, so "who does what" can be read at a glance.

const FLOW = [
  {
    who: "Tenant",
    tone: "tenant",
    title: "Report what's broken",
    text: "Describe it, choose how urgent it is, add photos. Your landlord sees it straight away.",
  },
  {
    who: "Landlord",
    tone: "landlord",
    title: "Send it to the right worker",
    text: "Find a worker by trade (plumber, electrician, locksmith…) and send them a job offer.",
  },
  {
    who: "Worker",
    tone: "worker",
    title: "Accept, fix, mark as fixed",
    text: "Accept the offer to get the address, do the job, and mark it fixed, with an \"after\" photo.",
  },
  {
    who: "Tenant + landlord",
    tone: "done",
    title: "Both confirm, it's closed",
    text: "The tenant confirms it works, the landlord approves the work. Either can send it back with a reason.",
  },
];

const ROLES = [
  {
    role: "landlord",
    icon: "building",
    title: "Landlords",
    pitch: "Every repair across your properties in one inbox, urgent and longest-waiting first.",
    steps: [
      "Create a landlord account.",
      "Add your properties. Each gets a join code.",
      "Share each property's join code with its tenants.",
      "When an issue comes in, find a worker by trade and send a job offer.",
      "Approve the work once it's fixed, or send it back.",
    ],
  },
  {
    role: "tenant",
    icon: "home",
    title: "Tenants",
    pitch: "Report a problem once, and see exactly where it stands until it's fixed.",
    steps: [
      "Ask your landlord for your home's join code.",
      "Create a tenant account and enter the code.",
      "Report issues with photos and urgency.",
      "See who's coming (\"Marc R. · Plumber\") and follow every update.",
      "Confirm when it's fixed, or reopen it if it isn't.",
    ],
  },
  {
    role: "worker",
    icon: "wrench",
    title: "Workers",
    pitch: "Get repair jobs from landlords who need your trade. You choose which ones to take.",
    steps: [
      "Create a worker account with your trade and area.",
      "Landlords find you by trade and send you job offers.",
      "See the job before deciding. Accept or decline.",
      "Accepted jobs show the address, and a private thread with the landlord.",
      "Mark the job as fixed when you're done.",
    ],
  },
];

const WHY = [
  ["list", "One shared record", "Every report, message, photo and status change is on one timeline with who and when. No more \"I told you weeks ago\"."],
  ["clock", "Nothing waits unseen", "Everyone sees how long an issue has gone without a response. Urgent issues are flagged and sorted first."],
  ["lock", "Privacy by default", "Workers see an address only after accepting a job. Prices and instructions go in a private landlord-worker thread."],
  ["checkCircle", "Fixed means fixed", "An issue closes only when the tenant confirms it works and the landlord approves the work."],
];

const HERO_POINTS = ["Photos and urgency on every report", "One timeline everyone can see", "Closed only when both sides confirm"];

// An example issue, drawn as the app shows one: a picture of the product, not real data.
const PREVIEW = [
  { tone: "tenant", what: "Reported as urgent, with 2 photos", who: "Tenant" },
  { tone: "landlord", what: "Job offer sent to a plumber", who: "Landlord" },
  { tone: "worker", what: "Accepted, fixed, \"after\" photo added", who: "Worker" },
  { tone: "done", what: "Confirmed and approved", who: "Tenant + landlord" },
];

function HeroPreview() {
  return (
    <div
      className="preview"
      role="img"
      aria-label="Example: a leaking kitchen tap goes from reported to closed on one shared timeline"
    >
      <span className="preview__stamp">
        <Icon name="check" size={14} /> Closed
      </span>
      <div className="preview__head">
        <span className="preview__title">Kitchen tap leaking</span>
        <span className="preview__urgent">Urgent</span>
      </div>
      <p className="preview__meta">Example issue · plumbing</p>
      <ol className="preview__timeline">
        {PREVIEW.map((e) => (
          <li key={e.what} className={`preview__event tone--${e.tone}`}>
            <span className="preview__dot" />
            <span className="preview__what">{e.what}</span>
            <span className="preview__who">{e.who}</span>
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
          <p className="eyebrow">For landlords, tenants and repair workers</p>
          <h1 id="hero-title" className="hero__title">
            Home repairs, <span className="hero__highlight">sorted.</span>
          </h1>
          <p className="hero__lead">
            FixIt connects <strong>tenants</strong> who report what's broken, <strong>landlords</strong> who organise the
            repair, and <strong>workers</strong> who fix it, on one shared timeline from "it's leaking" to "it's fixed".
          </p>
          <div className="button-row hero__actions">
            <a href="#join" className="button button--large">
              Get started <Icon name="arrow" size={18} />
            </a>
            <Link to="/login" className="button button--ghost button--large">
              Sign in
            </Link>
          </div>
          <ul className="hero__points">
            {HERO_POINTS.map((p) => (
              <li key={p}>
                <Icon name="check" size={16} /> {p}
              </li>
            ))}
          </ul>
        </div>
        <HeroPreview />
      </section>

      <section className="landing__section" aria-labelledby="how">
        <div className="section-head">
          <p className="eyebrow">Four steps</p>
          <h2 id="how">How a repair works</h2>
          <p className="muted">From "it's leaking" to "it's fixed", with everyone on the same page.</p>
        </div>
        <ol className="flow">
          {FLOW.map((step, i) => (
            <li key={step.title} className={`flow__step tone--${step.tone}`}>
              <span className="flow__number" aria-hidden="true">
                {i + 1}
              </span>
              <span className="flow__who">{step.who}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="landing__section" aria-labelledby="join">
        <div className="section-head">
          <p className="eyebrow">Get started</p>
          <h2 id="join">Who are you?</h2>
          <p className="muted">Pick your role carefully: it decides what you can do and can't be changed later.</p>
        </div>
        <div className="role-cards">
          {ROLES.map((r) => (
            <article key={r.role} className={`role-card tone--${r.role}`}>
              <span className="role-card__icon">
                <Icon name={r.icon} size={24} />
              </span>
              <h3>{r.title}</h3>
              <p className="role-card__pitch">{r.pitch}</p>
              <ol className="role-card__steps">
                {r.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              <Link to={`/signup?role=${r.role}`} className="button role-card__cta">
                Join as a {r.role}
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section className="landing__section" aria-labelledby="why">
        <div className="section-head">
          <p className="eyebrow">Built for trust</p>
          <h2 id="why">Why it works</h2>
        </div>
        <div className="why">
          {WHY.map(([icon, title, text]) => (
            <div key={title} className="why__item">
              <span className="why__icon">
                <Icon name={icon} size={22} />
              </span>
              <div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="landing__cta" aria-labelledby="ready">
        <h2 id="ready">Ready?</h2>
        <p>Create your account and put your next repair on one shared timeline.</p>
        <div className="button-row">
          <Link to="/signup" className="button button--large">
            Create an account
          </Link>
          <Link to="/login" className="button button--ghost button--large">
            I already have one
          </Link>
        </div>
      </section>
    </div>
  );
}
