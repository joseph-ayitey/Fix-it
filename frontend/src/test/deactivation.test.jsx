import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../auth.jsx";
import App from "../App.jsx";
import { tokenStore, translateFormerNames } from "../api.js";
import { loadLanguage, setLanguage } from "../i18n/index.js";
import { describeActivity } from "../labels.js";
import { fakeFetch, landlordUser, page, problem, tenantUser, workerUser } from "./fakeFetch.js";

// Deactivating your account (roadmap phase 6): the card at the bottom of the profile
// page explains what will happen, asks for the password, and signs you out for good.

function renderApp(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

const tenant = { ...tenantUser, phone: null, photoUrl: null, accessNotes: null, visitTimes: null };
const landlord = { ...landlordUser, phone: null, photoUrl: null, company: null };
const worker = { ...workerUser, phone: null, photoUrl: null, bio: null, available: true };

function signedInAs(user, plan, routes = {}) {
  const sent = [];
  fakeFetch({
    "GET /health": () => ({ body: { status: "ok", database: "up" } }),
    "GET /auth/me": () => ({ body: { user } }),
    "GET /auth/me/deactivation": () => ({ body: plan }),
    "POST /auth/me/deactivate": (_u, init) => {
      sent.push(JSON.parse(init.body));
      return { status: 204 };
    },
    ...routes,
  });
  return sent;
}

const card = async () => within(await screen.findByRole("region", { name: "Deactivate account" }));

beforeEach(() => tokenStore.set("token"));

describe("deactivating your account", () => {
  it("tells a tenant what will happen, asks for the password, then signs out for good", async () => {
    const sent = signedInAs(tenant, { role: "tenant", canDeactivate: true, blockers: [], effects: { homes: 1, activeIssues: 2 } });
    const user = userEvent.setup();
    renderApp("/profile");

    const c = await card();
    expect(await c.findByText(/your name becomes "Former tenant"/)).toBeInTheDocument();
    expect(c.getByText("You'll leave your home, so it's free for a new tenant to join.")).toBeInTheDocument();
    expect(c.getByText(/Your 2 unfinished issues stay with your landlord/)).toBeInTheDocument();
    expect(c.queryByLabelText("Type your password to confirm")).not.toBeInTheDocument(); // not until asked

    await user.click(c.getByRole("button", { name: "Deactivate my account…" }));
    expect(c.getByText(/This is final/)).toBeInTheDocument();
    const confirm = c.getByRole("button", { name: "Deactivate my account now" });
    expect(confirm).toBeDisabled();
    await user.type(c.getByLabelText("Type your password to confirm"), "password123");
    await user.click(confirm);

    expect(sent).toEqual([{ currentPassword: "password123" }]);
    expect(await screen.findByText(/Your account has been deactivated/)).toBeInTheDocument();
    expect(tokenStore.get()).toBeNull();
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
  });

  it("shows a wrong password next to the field and keeps you signed in", async () => {
    signedInAs(tenant, { role: "tenant", canDeactivate: true, blockers: [], effects: { homes: 0, activeIssues: 0 } }, {
      "POST /auth/me/deactivate": () =>
        problem(400, "your current password is incorrect", { errors: [{ field: "currentPassword", message: "is incorrect" }] }),
    });
    const user = userEvent.setup();
    renderApp("/profile");

    const c = await card();
    await user.click(await c.findByRole("button", { name: "Deactivate my account…" }));
    await user.type(c.getByLabelText("Type your password to confirm"), "nope-nope");
    await user.click(c.getByRole("button", { name: "Deactivate my account now" }));

    expect(await c.findByText("is incorrect")).toBeInTheDocument();
    expect(tokenStore.get()).toBe("token");
  });

  it("lists a landlord's homes to sort out first, with no button until they're done", async () => {
    signedInAs(landlord, {
      role: "landlord",
      canDeactivate: false,
      blockers: [{ propertyId: 7, label: "Eixample flat", address: "Carrer de Mallorca 401", tenants: 2, openIssues: 1 }],
      effects: { properties: 1, workers: 0 },
    });
    renderApp("/profile");

    const c = await card();
    expect(await c.findByText("Not yet.")).toBeInTheDocument();
    expect(c.getByRole("link", { name: "Eixample flat" })).toHaveAttribute("href", "/properties/7");
    expect(c.getByText(/2 tenants, 1 unfinished issue/)).toBeInTheDocument();
    expect(c.queryByRole("button", { name: /Deactivate my account/ })).not.toBeInTheDocument();
  });

  it("tells a worker their jobs go back to the landlords", async () => {
    signedInAs(worker, { role: "worker", canDeactivate: true, blockers: [], effects: { activeJobs: 1, pendingOffers: 3, landlords: 2 } });
    renderApp("/profile");

    const c = await card();
    expect(await c.findByText("Your active job goes back to the landlord to give to someone else.")).toBeInTheDocument();
    expect(c.getByText("Your 3 job offers waiting for an answer are cancelled.")).toBeInTheDocument();
    expect(c.getByText("You leave 2 landlords' teams.")).toBeInTheDocument();
  });
});

describe("former accounts in other people's history", () => {
  afterEach(() => setLanguage("en"));

  it("translates 'Former tenant' and friends in names only, and leaves English alone", async () => {
    const data = { reporter: { name: "Former tenant" }, title: "Former tenant", events: [{ actor: { name: "Former worker" } }] };
    expect(translateFormerNames(data)).toEqual(data);

    await loadLanguage("es");
    setLanguage("es");
    expect(translateFormerNames(data)).toEqual({
      reporter: { name: "Ex inquilino/a" },
      title: "Former tenant", // not a name: someone's own words stay as written
      events: [{ actor: { name: "Ex profesional" } }],
    });
  });

  it("describes the deactivation in the activity feed", () => {
    expect(describeActivity({ type: "account_deactivated", actor: { role: "worker" } })).toBe("deactivated their account");
  });
});

it("the profile page still works when the plan can't be loaded", async () => {
  fakeFetch({
    "GET /health": () => ({ body: { status: "ok", database: "up" } }),
    "GET /auth/me": () => ({ body: { user: tenant } }),
    "GET /auth/me/deactivation": () => problem(500, "boom"),
    "GET /issues": () => page([]),
  });
  renderApp("/profile");
  const c = await card();
  expect(await c.findByText(/Couldn't load what deactivating would do/)).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Your profile" })).toBeInTheDocument();
});
