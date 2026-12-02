// The report check's built-in rules (decision record 0005): no AI, instant, always
// available. They run on every check:
//   - as the agent's tools (the model reads their results and decides),
//   - as the safety net: safety advice comes ONLY from here, never from the model,
//   - and as the whole answer when the model is off, unreachable or too slow.

/**
 * Words in a report that mean "this is probably urgent". `advice` = something to do
 * right now, shown before anything else.
 */
export const DANGER_SIGNS = [
  {
    id: "gas",
    what: "a smell of gas",
    pattern: /\bgas\b.{0,25}\b(smell|smells|smelling|leak|leaks|leaking)\b|\b(smell|smells|smelling)\b.{0,15}\bgas\b/i,
    advice: "If you smell gas: don't use light switches or flames, open the windows, leave the home and call 112.",
  },
  {
    id: "fire",
    what: "sparks, smoke or a burning smell",
    pattern: /\b(sparks?|sparking|on fire|burning smell|smells? (of )?burning|smoke (is )?coming|smoking)\b/i,
    advice: "If there's smoke, fire or sparks: switch the power off at the fuse box if it's safe, leave and call 112.",
  },
  {
    id: "water",
    what: "water leaking",
    pattern: /\b(flood(s|ed|ing)?|burst|pouring|gushing|leak(s|ed|ing)?|dripping (from|through)|water (is )?coming (in|through|from))\b/i,
  },
  {
    id: "heat",
    what: "no heating or hot water",
    pattern: /\bno (heat|heating|hot water)\b|\b(boiler|heating|radiators?)\b.{0,25}\b(broken|not working|doesn'?t work|stopped working|won'?t (start|turn on))\b/i,
  },
  {
    id: "lock",
    what: "a door that won't lock",
    pattern: /\b(lock|door)\b.{0,25}\b(broken|won'?t (lock|close)|doesn'?t (lock|close)|can'?t be (locked|closed))\b|\b(broken|can'?t|cannot|won'?t)\b.{0,6}\block\b|\bbreak[- ]?in\b/i,
  },
  {
    id: "electric",
    what: "an electrical danger or no power",
    pattern: /\b(exposed|bare|live|loose)\b.{0,10}\bwir(e|es|ing)\b|\belectric(al)? shock\b|\bno (power|electricity)\b/i,
  },
  {
    id: "sewage",
    what: "sewage or an overflowing toilet",
    pattern: /\bsewage\b|\btoilet\b.{0,20}\boverflow(s|ed|ing)?\b/i,
  },
];

/** The urgency guide the web app shows next to the urgency picker (frontend/src/labels.js). */
export const URGENCY_GUIDE =
  "urgent = a safety risk or a home that isn't livable: active leak, no heat or hot water, a broken lock, exposed wiring. " +
  "normal = needs fixing soon but you can live with it. low = cosmetic or minor.";

const reportText = (r) => `${r.title}\n${r.description}`;

/** Danger signs found in the report's title and description. */
export function dangerSigns(report) {
  const text = reportText(report);
  return DANGER_SIGNS.filter((s) => s.pattern.test(text));
}

// --- "Is this the same problem?" by word overlap -------------------------------------

const STOPWORDS = new Set(
  `the and for with from that this there they them have has had was were been are not but its it's into
   our out you your yours can't cant won't wont don't dont doesn't since when what where which who will
   just still very also again some any all about after before over under more most than then too only
   one two room home flat house apartment please help fix fixed issue problem working work`.split(/\s+/),
);

function words(text) {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9áéíóúñçàèòïü\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
      .map(stem),
  );
}

/** leaking, leaked, leaks -> leak; pipes -> pipe; glass stays glass. Short words stay whole. */
function stem(w) {
  const base = w.replace(/(ing|ed)$/, "").replace(/([^s])s$/, "$1");
  return base.length >= 3 ? base : w;
}

/** 0..1: how much two reports share their words (title words count double), plus 0.15 for the same category. */
export function similarity(a, b) {
  const wa = words(`${a.title} ${a.title} ${a.description}`);
  const wb = words(`${b.title} ${b.title} ${b.description}`);
  if (!wa.size || !wb.size) return 0;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  const overlap = shared / Math.min(wa.size, wb.size); // "overlap coefficient": fair to a short report
  return Math.min(1, overlap + (a.category && a.category === b.category ? 0.15 : 0));
}

/** The open issues most like the report, best first, with their score. */
export function rankSimilar(report, openIssues, { min = 0.2, max = 5 } = {}) {
  return openIssues
    .map((issue) => ({ issue, score: similarity(report, issue) }))
    .filter((x) => x.score >= min)
    .sort((x, y) => y.score - x.score)
    .slice(0, max);
}

/** Above this score, the rules alone call it a likely duplicate. */
export const DUPLICATE_THRESHOLD = 0.5;

// --- Messages (also used for the AI's verdict, so wording stays consistent) ------------

export const daysAgo = (iso, now = Date.now()) => Math.max(0, Math.floor((now - Date.parse(iso)) / 86_400_000));

const whenText = (days) => (days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`);

export function urgencyMessage(reason) {
  return `${reason} Urgent issues go to the top of your landlord's inbox: mark it as Urgent?`;
}

export function duplicateMessage(issue, reason) {
  const base =
    `This looks like "${issue.title}" (#${issue.id}), which you reported ${whenText(daysAgo(issue.createdAt))} ` +
    `and is still ${issue.status === "open" ? "open" : "in progress"}. Adding a comment there shows your landlord it's still a problem, ` +
    `without a second report.`;
  return reason ? `${base} ${reason}` : base;
}

export const suggestion = (kind, message, { urgency = null, issue = null } = {}) => ({
  kind,
  message,
  urgency,
  issue: issue && { id: issue.id, title: issue.title, status: issue.status, createdAt: issue.createdAt },
});

/** The whole check, with rules only. */
export function rulesCheck(report, openIssues) {
  const signs = dangerSigns(report);
  const similar = rankSimilar(report, openIssues);
  const suggestions = [];

  const advice = signs.filter((s) => s.advice).map((s) => s.advice);
  if (advice.length) suggestions.push(suggestion("safety", advice.join(" ")));

  if (signs.length && report.urgency !== "urgent") {
    suggestions.push(suggestion("urgency", urgencyMessage(`It mentions ${signs[0].what}.`), { urgency: "urgent" }));
  }

  const best = similar[0];
  if (best && best.score >= DUPLICATE_THRESHOLD) suggestions.push(suggestion("duplicate", duplicateMessage(best.issue), { issue: best.issue }));

  return {
    checkedBy: "rules",
    suggestions,
    steps: [
      { action: "check_danger_signs", summary: signs.length ? `Found: ${signs.map((s) => s.what).join(", ")}` : "No danger signs found" },
      { action: "find_my_open_issues", summary: similarIssuesSummary(openIssues, similar) },
    ],
  };
}

export function similarIssuesSummary(openIssues, similar) {
  if (!openIssues.length) return "You have no other open issues at this home";
  const strong = similar.filter((x) => x.score >= DUPLICATE_THRESHOLD).length;
  return `${openIssues.length} open issue${openIssues.length === 1 ? "" : "s"} at this home, ${strong || "none"} looking similar`;
}
