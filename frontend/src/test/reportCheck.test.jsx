import { describe, expect, it, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../auth.jsx";
import App from "../App.jsx";
import { tokenStore } from "../api.js";
import { loadLanguage, setLanguage } from "../i18n/index.js";
import { ReportCheckReview } from "../components/ReportCheck.jsx";
import { fakeFetch, page, problem, sampleIssue, sampleProperty, tenantUser } from "./fakeFetch.js";

// The report check (decision record 0005): runs when Send is pressed, shows suggestions,
// and never stops a report from being sent.

function renderApp(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

const STEPS = [
  { action: "check_danger_signs", summary: "Found: water leaking" },
  { action: "find_my_open_issues", summary: "2 open issues at this home, 1 looking similar" },
  { action: "verdict", summary: "Suggests marking it Urgent" },
];
const URGENT = {
  kind: "urgency",
  message: "It mentions water leaking. Urgent issues go to the top of your landlord's inbox: mark it as Urgent?",
  urgency: "urgent",
  issue: null,
  signs: ["water"],
};
const DUPLICATE = {
  kind: "duplicate",
  message: 'This looks like "Ceiling leak" (#55), which you reported 3 days ago and is still open.',
  urgency: null,
  issue: { id: 55, title: "Ceiling leak", status: "open", createdAt: "2026-11-29T10:00:00.000Z" },
  signs: [],
};

/** Signed in as a tenant with one home; `check` answers the report check. Returns what was sent. */
function setUp(check) {
  tokenStore.set("token");
  const sent = { checks: [], reports: [] };
  fakeFetch({
    "GET /health": () => ({ body: { status: "ok", database: "up" } }),
    "GET /auth/me": () => ({ body: { user: tenantUser } }),
    "GET /properties": () => page([sampleProperty]),
    "POST /assistant/report-check": (_u, init) => {
      sent.checks.push(JSON.parse(init.body));
      return check(init);
    },
    "POST /issues": (_u, init) => {
      sent.reports.push(JSON.parse(init.body));
      return { status: 201, body: sampleIssue({ id: 101 }) };
    },
    "GET /issues/101": () => ({ body: sampleIssue({ id: 101 }) }),
  });
  return sent;
}

async function fillIn(user, { urgency = "Low" } = {}) {
  await user.type(await screen.findByLabelText("What's wrong?"), "Water through the ceiling");
  await user.selectOptions(screen.getByLabelText("Category"), "plumbing");
  await user.click(screen.getByRole("radio", { name: new RegExp(`^${urgency}`) }));
  await user.type(screen.getByLabelText("Details"), "Dripping from the bathroom light.");
}

beforeEach(() => tokenStore.set(null));

describe("report check", () => {
  it("a report that looks fine is checked, then sent straight away", async () => {
    const sent = setUp(() => ({ body: { checkedBy: "ai", suggestions: [], steps: STEPS } }));
    const user = userEvent.setup();
    renderApp("/issues/new");
    await fillIn(user);
    await user.click(screen.getByRole("button", { name: "Send to landlord" }));

    await screen.findByText(/Sent. Your landlord can see it now/);
    expect(sent.checks).toHaveLength(1);
    expect(sent.checks[0]).toMatchObject({ title: "Water through the ceiling", urgency: "low", propertyId: 10 });
    expect(sent.reports).toHaveLength(1);
  });

  it("shows suggestions; 'Mark as Urgent' changes the urgency, and the report is sent without a second check", async () => {
    const sent = setUp(() => ({ body: { checkedBy: "ai", suggestions: [URGENT, DUPLICATE], steps: STEPS } }));
    const user = userEvent.setup();
    renderApp("/issues/new");
    await fillIn(user);
    await user.click(screen.getByRole("button", { name: "Send to landlord" }));

    const panel = (await screen.findByRole("heading", { name: "Before you send" })).closest("section");
    expect(screen.getByRole("heading", { name: "Before you send" })).toHaveFocus();
    expect(sent.reports).toHaveLength(0); // nothing sent yet: the tenant decides
    expect(within(panel).getByRole("link", { name: "Open #55: Ceiling leak" })).toHaveAttribute("href", "/issues/55");
    await user.click(within(panel).getByText("How was this checked?"));
    expect(within(panel).getByText(/An AI model running on this computer/)).toBeVisible();
    expect(within(panel).getByText("Suggests marking it Urgent")).toBeVisible();

    await user.click(within(panel).getByRole("button", { name: "Mark as Urgent" }));
    expect(within(panel).queryByRole("button", { name: "Mark as Urgent" })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^Urgent/ })).toBeChecked();

    await user.click(within(panel).getByRole("button", { name: "Send report" }));
    await screen.findByText(/Sent. Your landlord can see it now/);
    expect(sent.checks).toHaveLength(1);
    expect(sent.reports[0].urgency).toBe("urgent");
  });

  it("'Edit report' goes back to the form; sending the same report again doesn't re-check it", async () => {
    const sent = setUp(() => ({ body: { checkedBy: "rules", suggestions: [DUPLICATE], steps: STEPS.slice(0, 2) } }));
    const user = userEvent.setup();
    renderApp("/issues/new");
    await fillIn(user, { urgency: "Urgent" });
    await user.click(screen.getByRole("button", { name: "Send to landlord" }));

    const panel = (await screen.findByRole("heading", { name: "Before you send" })).closest("section");
    expect(screen.getByLabelText("What's wrong?")).toBeDisabled(); // decide first
    await user.click(within(panel).getByText("How was this checked?"));
    expect(within(panel).getByText("FixIt's built-in rules checked it.")).toBeVisible();
    await user.click(within(panel).getByRole("button", { name: "Edit report" }));

    expect(screen.queryByRole("heading", { name: "Before you send" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("What's wrong?")).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Send to landlord" }));
    await screen.findByText(/Sent. Your landlord can see it now/);
    expect(sent.checks).toHaveLength(1);
  });

  it("'Skip and send now' stops a slow check and sends the report", async () => {
    let checkAborted = false;
    const sent = setUp(
      (init) =>
        new Promise((_, reject) =>
          init.signal.addEventListener("abort", () => {
            checkAborted = true;
            reject(new DOMException("The user aborted a request.", "AbortError"));
          }),
        ),
    );
    const user = userEvent.setup();
    renderApp("/issues/new");
    await fillIn(user);
    await user.click(screen.getByRole("button", { name: "Send to landlord" }));

    expect(await screen.findByText("Checking your report before it's sent…")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Skip and send now" }));
    await screen.findByText(/Sent. Your landlord can see it now/);
    expect(checkAborted).toBe(true);
    expect(sent.reports).toHaveLength(1);
  });

  it("if the check fails, the report is sent anyway", async () => {
    const sent = setUp(() => problem(500, "something broke"));
    const user = userEvent.setup();
    renderApp("/issues/new");
    await fillIn(user);
    await user.click(screen.getByRole("button", { name: "Send to landlord" }));

    await screen.findByText(/Sent. Your landlord can see it now/);
    expect(sent.reports).toHaveLength(1);
  });
});

describe("the report check in Spanish and French", () => {
  const result = {
    checkedBy: "rules",
    suggestions: [
      { kind: "safety", message: "If you smell gas: ... call 112.", urgency: null, issue: null, signs: ["gas"] },
      { ...URGENT, signs: ["gas", "water"] },
      { ...DUPLICATE, issue: { ...DUPLICATE.issue, createdAt: new Date().toISOString() } },
    ],
    steps: [
      { action: "check_danger_signs", summary: "Found: a smell of gas, water leaking", signs: ["gas", "water"] },
      { action: "find_my_open_issues", summary: "2 open issues at this home, 1 looking similar", openIssues: 2, similar: 1 },
      { action: "ai_unavailable", summary: "The AI took longer than 90 s, so the built-in rules checked it", timeoutSeconds: 90 },
    ],
  };
  const show = () =>
    render(
      <MemoryRouter>
        <ReportCheckReview result={result} onApplyUrgency={() => {}} onSend={() => {}} onEdit={() => {}} />
      </MemoryRouter>,
    );

  it("writes the safety advice, the urgency reason and the repeat in Spanish", async () => {
    await loadLanguage("es");
    setLanguage("es");
    try {
      show();
      expect(screen.getByText(/Si huele a gas: .* llama al 112\./)).toBeInTheDocument();
      expect(screen.getByText(/^Menciona olor a gas\. .*¿la marcas como urgente\?$/)).toBeInTheDocument();
      expect(screen.getByText(/«Ceiling leak» \(#55\), que comunicaste hoy y que sigue abierta/)).toBeInTheDocument();
      expect(screen.getByText("Encontrado: olor a gas y una fuga de agua")).toBeInTheDocument();
      expect(screen.getByText("2 incidencias abiertas en esta vivienda, 1 parecida")).toBeInTheDocument();
      expect(screen.getByText(/La IA ha tardado más de 90 s/)).toBeInTheDocument();
      expect(screen.queryByText(/smell|leaking|Urgent issues/)).not.toBeInTheDocument();
    } finally {
      setLanguage("en");
    }
  });

  it("writes them in French too", async () => {
    await loadLanguage("fr");
    setLanguage("fr");
    try {
      show();
      expect(screen.getByText(/Si vous sentez une odeur de gaz : .* appelez le 112\./)).toBeInTheDocument();
      expect(screen.getByText(/^Le signalement mentionne une odeur de gaz\./)).toBeInTheDocument();
      expect(screen.getByText(/« Ceiling leak » \(n° 55\), que vous avez signalé aujourd'hui/)).toBeInTheDocument();
    } finally {
      setLanguage("en");
    }
  });

  it("keeps the server's English (which may hold the AI's own reason) in English", () => {
    show();
    expect(screen.getByText("If you smell gas: ... call 112.")).toBeInTheDocument();
    expect(screen.getByText(URGENT.message)).toBeInTheDocument();
  });
});
