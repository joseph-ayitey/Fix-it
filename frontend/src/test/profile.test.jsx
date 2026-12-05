import { beforeEach, describe, expect, it } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../auth.jsx";
import App from "../App.jsx";
import { tokenStore } from "../api.js";
import { initials } from "../components/Avatar.jsx";
import { fakeFetch, landlordUser, page, problem, sampleIssue, tenantUser, workerUser } from "./fakeFetch.js";

// Profiles (roadmap phase 5): the account menu, the profile page, photos, and the people
// on an issue with the contact details the API lets each viewer see.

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
const worker = { ...workerUser, phone: null, photoUrl: null, bio: null, available: true };
const landlord = { ...landlordUser, phone: null, photoUrl: null, company: null };

function signedInAs(user, routes = {}) {
  return fakeFetch({
    "GET /health": () => ({ body: { status: "ok", database: "up" } }),
    "GET /auth/me": () => ({ body: { user } }),
    "GET /issues": () => page([]),
    ...routes,
  });
}

beforeEach(() => tokenStore.set("token"));

describe("the account menu", () => {
  it("shows who you're signed in as, opens your profile, and signs you out", async () => {
    signedInAs(tenant);
    const user = userEvent.setup();
    renderApp("/issues");

    const button = await screen.findByRole("button", { name: /Anna Soler/ });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(within(button).getByText("AS")).toBeInTheDocument(); // initials until there's a photo

    await user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Signed in as")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Profile" }));
    expect(await screen.findByRole("heading", { name: "Your profile" })).toBeInTheDocument();
    expect(button).toHaveAttribute("aria-expanded", "false"); // closes after navigating

    await user.click(button);
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("link", { name: "Sign in" })).toBeInTheDocument();
  });

  it("closes with Escape", async () => {
    signedInAs(tenant);
    const user = userEvent.setup();
    renderApp("/issues");
    await user.click(await screen.findByRole("button", { name: /Anna Soler/ }));
    expect(screen.getByRole("link", { name: "Profile" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("link", { name: "Profile" })).not.toBeInTheDocument();
  });
});

describe("the profile page", () => {
  it("a tenant saves access notes and a phone; empty optional fields are sent as cleared", async () => {
    const sent = [];
    signedInAs(tenant, {
      "PATCH /auth/me": (_u, init) => {
        const body = JSON.parse(init.body);
        sent.push(body);
        return { body: { user: { ...tenant, ...body } } };
      },
    });
    const user = userEvent.setup();
    renderApp("/profile");

    await user.type(await screen.findByLabelText("Phone (optional)"), "+34 600 111 222");
    await user.type(screen.getByLabelText("Notes for workers (optional)"), "Ring bell 2");
    expect(screen.queryByLabelText(/Company name/)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save details" }));

    expect(await screen.findByText("Your details are saved.")).toBeInTheDocument();
    expect(sent[0]).toEqual({ name: "Anna Soler", phone: "+34 600 111 222", accessNotes: "Ring bell 2", visitTimes: null });
  });

  it("a worker sets a bio and marks themselves fully booked", async () => {
    let sent;
    signedInAs(worker, {
      "GET /offers": () => page([], { limit: 50 }),
      "PATCH /auth/me": (_u, init) => {
        sent = JSON.parse(init.body);
        return { body: { user: { ...worker, ...sent } } };
      },
    });
    const user = userEvent.setup();
    renderApp("/profile");

    await user.type(await screen.findByLabelText("About your work (optional)"), "Boilers, 10 years");
    await user.click(screen.getByLabelText(/Fully booked/));
    await user.click(screen.getByRole("button", { name: "Save details" }));
    await screen.findByText("Your details are saved.");
    expect(sent).toMatchObject({ trade: "plumber", bio: "Boilers, 10 years", available: false });
  });

  it("shows the API's field errors next to the field", async () => {
    signedInAs(landlord, {
      "PATCH /auth/me": () => problem(400, "phone: must match pattern", { errors: [{ field: "phone", message: "must match pattern" }] }),
    });
    const user = userEvent.setup();
    renderApp("/profile");
    await user.type(await screen.findByLabelText("Phone (optional)"), "call me");
    await user.click(screen.getByRole("button", { name: "Save details" }));
    expect(await screen.findByText("must match pattern", { selector: ".field__error" })).toBeInTheDocument();
    expect(screen.getByLabelText("Phone (optional)")).toHaveAttribute("aria-invalid", "true");
  });

  it("uploads a photo, and the menu shows it", async () => {
    let uploaded;
    const withPhoto = { ...tenant, photoUrl: "/api/users/2/photo?v=1" };
    signedInAs(tenant, {
      "PUT /auth/me/photo": (_u, init) => {
        uploaded = init.body.get("photo");
        return { body: { user: withPhoto } };
      },
      "GET /users/2/photo": () => ({ body: "fake image bytes" }),
    });
    const user = userEvent.setup();
    renderApp("/profile");

    const file = new File(["png"], "me.png", { type: "image/png" });
    await user.click(await screen.findByRole("button", { name: "Add a photo" }));
    await user.upload(document.getElementById("profile-photo"), file);

    expect(await screen.findByRole("button", { name: "Remove photo" })).toBeInTheDocument();
    expect(uploaded.name).toBe("me.png");
    const menu = screen.getByRole("button", { name: /Anna Soler/ });
    // Decorative (alt="", the name is next to it), so it has no "img" role to query by.
    await waitFor(() => expect(menu.querySelector("img")).not.toBeNull());
  });

  it("changing the password needs the new one twice, and shows a wrong current password", async () => {
    signedInAs(tenant, {
      "POST /auth/me/password": () => problem(400, "your current password is incorrect", { errors: [{ field: "currentPassword", message: "is incorrect" }] }),
    });
    const user = userEvent.setup();
    renderApp("/profile");

    await user.type(await screen.findByLabelText("Current password"), "wrong-one");
    await user.type(screen.getByLabelText("New password"), "brand-new-pass");
    await user.type(screen.getByLabelText("New password again"), "brand-new-pas");
    expect(screen.getByText("doesn't match the new password")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change password" })).toBeDisabled();

    await user.type(screen.getByLabelText("New password again"), "s");
    await user.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText("is incorrect", { selector: ".field__error" })).toBeInTheDocument();
  });
});

describe("people on an issue", () => {
  it("a worker sees the landlord's phone and the tenant's access notes, not the tenant's phone", async () => {
    const issue = sampleIssue({
      assignee: { id: 3, name: "Marc Ribas", trade: "plumber", tradeLabel: "Plumber" },
      people: [
        { id: 1, role: "landlord", name: "Maria Garcia", photoUrl: null, phone: "+34 600 000 001", company: "Garcia Lets", tradeLabel: null, accessNotes: null, visitTimes: null },
        { id: 2, role: "tenant", name: "Anna S.", photoUrl: null, phone: null, company: null, tradeLabel: null, accessNotes: "Ring bell 2", visitTimes: "After 17:00" },
        { id: 3, role: "worker", name: "Marc Ribas", photoUrl: null, phone: null, company: null, tradeLabel: "Plumber", accessNotes: null, visitTimes: null },
      ],
    });
    signedInAs(worker, { "GET /issues/100": () => ({ body: issue }), "GET /offers": () => page([], { limit: 50 }) });
    renderApp("/issues/100");

    const panel = (await screen.findByRole("heading", { name: "People on this issue" })).closest("section");
    expect(within(panel).getByRole("link", { name: "+34 600 000 001" })).toHaveAttribute("href", "tel:+34600000001");
    expect(within(panel).getByText("Getting in: Ring bell 2")).toBeInTheDocument();
    expect(within(panel).getByText("Best times: After 17:00")).toBeInTheDocument();
    expect(within(panel).getByText("You")).toBeInTheDocument();
    expect(within(panel).getAllByRole("link")).toHaveLength(1); // no phone for the tenant
  });
});

it("initials: first and last name", () => {
  expect(initials("Anna Soler")).toBe("AS");
  expect(initials("Marc R.")).toBe("MR");
  expect(initials("Pau")).toBe("P");
  expect(initials("")).toBe("?");
});
