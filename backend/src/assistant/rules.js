// The report check's built-in rules (decision record 0005): no AI, instant, always
// available. They run on every check:
//   - as the agent's tools (the model reads their results and decides),
//   - as the safety net: safety advice comes ONLY from here, never from the model,
//   - and as the whole answer when the model is off, unreachable or too slow.

/**
 * Words in a report that mean "this is probably urgent", in English, Spanish and French
 * (the interface languages, decision record 0011). Reports are matched without accents
 * and without case (see plain()), so the Spanish and French patterns are written without
 * accents too: "calefacción" and "calefaccion" both match "calefaccion".
 * `advice` = something to do right now, shown before anything else. It's in English here
 * (for the API's `message`); the web app shows its own translation, chosen by the sign's id.
 */
export const DANGER_SIGNS = [
  {
    id: "gas",
    what: "a smell of gas",
    patterns: [
      /\bgas\b.{0,25}\b(smell|smells|smelling|leak|leaks|leaking)\b|\b(smell|smells|smelling)\b.{0,15}\bgas\b/,
      /\b(olor|huele|oler|fuga|escape)\b.{0,25}\bgas\b|\bgas\b.{0,25}\b(huele|olor|fuga|escape|se escapa)\b/,
      /\b(odeur|sent|sens|fuite)\b.{0,25}\bgaz\b|\bgaz\b.{0,25}\b(odeur|sent|fuite|fuit)\b/,
    ],
    advice: "If you smell gas: don't use light switches or flames, open the windows, leave the home and call 112.",
  },
  {
    id: "fire",
    what: "sparks, smoke or a burning smell",
    patterns: [
      /\b(sparks?|sparking|on fire|burning smell|smells? (of )?burning|smoke (is )?coming|smoking)\b/,
      /\b(chispas?|chispea\w*|incendio|en llamas|fuego|humo|olor a quemado|huele a quemado)\b/,
      /\b(etincelles?|fumee|incendie|en feu|flammes?|odeur de brule|sent le brule)\b/,
    ],
    advice: "If there's smoke, fire or sparks: switch the power off at the fuse box if it's safe, leave and call 112.",
  },
  {
    id: "water",
    what: "water leaking",
    patterns: [
      /\b(flood(s|ed|ing)?|burst|pouring|gushing|leak(s|ed|ing)?|dripping (from|through)|water (is )?coming (in|through|from))\b/,
      /\b(inunda\w*|fugas? de agua|gotera\w*|gotea\w*|reventad[oa]s?|sale agua|entra agua|cae agua|cayendo agua)\b/,
      /\b(inond\w*|fuite d'eau|fuites? d'eau|fuite|fuit|degats? des eaux|l'eau coule|eau qui coule|tuyau (casse|eclate|perce))\b/,
    ],
  },
  {
    id: "heat",
    what: "no heating or hot water",
    patterns: [
      /\bno (heat|heating|hot water)\b|\b(boiler|heating|radiators?)\b.{0,25}\b(broken|not working|doesn'?t work|stopped working|won'?t (start|turn on))\b/,
      /\b(sin|no hay|no tengo|no tenemos) (calefaccion|agua caliente|calor)\b|\b(caldera|calefaccion|radiador(es)?)\b.{0,25}\b(rot[oa]|no funciona|averiad[oa]|no enciende|no arranca|estropead[oa])\b/,
      /\b(pas de|plus de|sans|pas d'|plus d') ?(chauffage|eau chaude)\b|\b(chaudiere|chauffage|radiateurs?)\b.{0,25}\b(en panne|ne marche (plus|pas)|ne fonctionne (plus|pas)|cassee?|ne s'allume pas|ne demarre pas)\b/,
    ],
  },
  {
    id: "lock",
    what: "a door that won't lock",
    patterns: [
      /\b(lock|door)\b.{0,25}\b(broken|won'?t (lock|close)|doesn'?t (lock|close)|can'?t be (locked|closed))\b|\b(broken|can'?t|cannot|won'?t)\b.{0,6}\block\b|\bbreak[- ]?in\b/,
      /\b(cerradura|puerta)\b.{0,25}\b(rot[oa]|no cierra|no se cierra|no se puede cerrar|forzad[oa])\b|\bno (puedo|podemos|se puede) cerrar\b|\bnos han robado\b|\bme han robado\b|\ballanamiento\b/,
      /\b(serrure|porte)\b.{0,25}\b(cassee?|ne (se )?ferme (plus|pas)|ne se verrouille (plus|pas)|forcee?)\b|\bcambriol\w*|\beffraction\b|\bimpossible de (fermer|verrouiller)\b/,
    ],
  },
  {
    id: "electric",
    what: "an electrical danger or no power",
    patterns: [
      /\b(exposed|bare|live|loose)\b.{0,10}\bwir(e|es|ing)\b|\belectric(al)? shock\b|\bno (power|electricity)\b/,
      /\bcables?\b.{0,15}\b(pelados?|sueltos?|al aire|expuestos?)\b|\bdescarga electrica\b|\bcalambrazo\b|\b(sin|no hay|no tengo|no tenemos) (luz|electricidad|corriente)\b/,
      /\bfils?\b.{0,15}\b(denudes?|apparents?|a nu)\b|\b(decharge|choc) electrique\b|\b(pas de|plus de|sans) courant\b|\b(pas d'|plus d'|sans )electricite\b|\bcoupure de courant\b/,
    ],
  },
  {
    id: "sewage",
    what: "sewage or an overflowing toilet",
    patterns: [
      /\bsewage\b|\btoilet\b.{0,20}\boverflow(s|ed|ing)?\b/,
      /\baguas (residuales|negras|fecales)\b|\b(inodoro|vater|water|retrete|wc)\b.{0,20}\b(desborda\w*|rebosa\w*)\b/,
      /\beaux usees\b|\begouts?\b.{0,20}\b(remonte\w*|debord\w*)\b|\b(toilettes?|wc|cuvette)\b.{0,20}\bdebord\w*/,
    ],
  },
];

/** Lower case, accents removed, and curly apostrophes made straight: "Calefacción" -> "calefaccion". */
export const plain = (text) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[\u2018\u2019]/g, "'")
    .toLowerCase();

/** The urgency guide the web app shows next to the urgency picker (frontend/src/labels.js). */
export const URGENCY_GUIDE =
  "urgent = a safety risk or a home that isn't livable: active leak, no heat or hot water, a broken lock, exposed wiring. " +
  "normal = needs fixing soon but you can live with it. low = cosmetic or minor.";

const reportText = (r) => `${r.title}\n${r.description}`;

/** Danger signs found in the report's title and description. */
export function dangerSigns(report) {
  const text = plain(reportText(report));
  return DANGER_SIGNS.filter((s) => s.patterns.some((p) => p.test(text)));
}

// --- "Is this the same problem?" by word overlap -------------------------------------

// Words too common to tell two reports apart, in the three interface languages (written
// without accents, like the text they're compared with).
const STOPWORDS = new Set(
  `the and for with from that this there they them have has had was were been are not but its it's into
   our out you your yours can't cant won't wont don't dont doesn't since when what where which who will
   just still very also again some any all about after before over under more most than then too only
   one two room home flat house apartment please help fix fixed issue problem working work
   que los las del por con para una uno unos unas como pero mas esta este esto estos estas estan hay muy sin
   sobre desde hasta cuando donde porque todo toda todos todas tambien otra otro otros sigue siguen tengo tiene
   casa piso habitacion favor ayuda arreglar arreglado problema funciona otra vez
   les des une est pas que qui dans pour sur avec sont mais plus tout tous toute toutes cette ces etre avoir
   fait encore aussi tres depuis quand chez nous vous ils elles leur maison appartement logement chambre piece
   aide reparer repare probleme marche fonctionne toujours`.split(/\s+/),
);

function words(text) {
  return new Set(
    plain(text)
      .replace(/[^a-z0-9\s]/g, " ")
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

/**
 * One suggestion. `message` is the English text; `signs` (danger sign ids) and `issue`
 * carry what was found, so the web app can write the message in the tenant's language.
 */
export const suggestion = (kind, message, { urgency = null, issue = null, signs = [] } = {}) => ({
  kind,
  message,
  urgency,
  issue: issue && { id: issue.id, title: issue.title, status: issue.status, createdAt: issue.createdAt },
  signs,
});

/** The check_danger_signs step, with the ids of the signs found (for translations). */
export const dangerSignsStep = (signs) => ({
  action: "check_danger_signs",
  summary: signs.length ? `Found: ${signs.map((s) => s.what).join(", ")}` : "No danger signs found",
  signs: signs.map((s) => s.id),
});

/** The find_my_open_issues step, with its counts (for translations). */
export const openIssuesStep = (openIssues, similar) => ({
  action: "find_my_open_issues",
  summary: similarIssuesSummary(openIssues, similar),
  openIssues: openIssues.length,
  similar: similar.filter((x) => x.score >= DUPLICATE_THRESHOLD).length,
});

/** The whole check, with rules only. */
export function rulesCheck(report, openIssues) {
  const signs = dangerSigns(report);
  const similar = rankSimilar(report, openIssues);
  const suggestions = [];

  const withAdvice = signs.filter((s) => s.advice);
  if (withAdvice.length) {
    suggestions.push(suggestion("safety", withAdvice.map((s) => s.advice).join(" "), { signs: withAdvice.map((s) => s.id) }));
  }

  if (signs.length && report.urgency !== "urgent") {
    suggestions.push(suggestion("urgency", urgencyMessage(`It mentions ${signs[0].what}.`), { urgency: "urgent", signs: signs.map((s) => s.id) }));
  }

  const best = similar[0];
  if (best && best.score >= DUPLICATE_THRESHOLD) suggestions.push(suggestion("duplicate", duplicateMessage(best.issue), { issue: best.issue }));

  return {
    checkedBy: "rules",
    suggestions,
    steps: [dangerSignsStep(signs), openIssuesStep(openIssues, similar)],
  };
}

export function similarIssuesSummary(openIssues, similar) {
  if (!openIssues.length) return "You have no other open issues at this home";
  const strong = similar.filter((x) => x.score >= DUPLICATE_THRESHOLD).length;
  return `${openIssues.length} open issue${openIssues.length === 1 ? "" : "s"} at this home, ${strong || "none"} looking similar`;
}
