import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../auth.jsx";
import App from "../App.jsx";
import { tokenStore } from "../api.js";
import { fakeFetch, landlordUser, page, problem, sampleProperty } from "./fakeFetch.js";

// Edit and delete a property (decision record 0006).

function renderApp(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

const NOT_ON_MAP = {
  ...sampleProperty,
  id: 20,
  label: "Gràcia studio",
  addressInput: "Carer de Verdi 12, Barcelna",
  streetAddress: null,
  city: null,
  postcode: null,
  country: null,
  countryCode: null,
  latitude: null,
  longitude: null,
  displayName: null,
  geocodeStatus: "no_match",
  tenantCount: 0,
  openIssueCount: 0,
  urgentIssueCount: 0,
  joinCode: "ABCD2345",
  tenants: [],
};

const base = {
  "GET /health": () => ({ body: { status: "ok", database: "up" } }),
  "GET /auth/me": () => ({ body: { user: landlordUser } }),
  "GET /issues": () => page([]),
};

beforeEach(() => tokenStore.set("token"));
afterEach(() => vi.restoreAllMocks());

describe("editing a property", () => {
  it("a landlord corrects an address the map couldn't find, and it's looked up again", async () => {
    let current = NOT_ON_MAP;
    const patches = [];
    fakeFetch({
      ...base,
      "GET /properties/20": () => ({ body: current }),
      "PATCH /properties/20": (_u, init) => {
        patches.push(JSON.parse(init.body));
        current = { ...NOT_ON_MAP, addressInput: "Carrer de Verdi 12, Barcelona", latitude: 41.40, longitude: 2.15, geocodeStatus: "ok", displayName: "12, Carrer de Verdi, Barcelona" };
        return { body: current };
      },
    });
    const user = userEvent.setup();
    renderApp("/properties/20");

    expect(await screen.findByText(/couldn't find this address/)).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Edit the address" }));

    const address = await screen.findByLabelText("Address");
    expect(address).toHaveValue("Carer de Verdi 12, Barcelna");
    expect(screen.getByLabelText("Nickname (optional)")).toHaveValue("Gràcia studio");
    await user.clear(address);
    await user.type(address, "Carrer de Verdi 12, Barcelona");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Saved. The new address is on the map.")).toBeInTheDocument();
    expect(patches).toEqual([{ label: "Gràcia studio", address: "Carrer de Verdi 12, Barcelona" }]);
  });

  it("only the nickname changed: the address isn't sent, so it isn't looked up again", async () => {
    const patches = [];
    fakeFetch({
      ...base,
      "GET /properties/20": () => ({ body: NOT_ON_MAP }),
      "PATCH /properties/20": (_u, init) => {
        patches.push(JSON.parse(init.body));
        return { body: { ...NOT_ON_MAP, label: null } };
      },
    });
    const user = userEvent.setup();
    renderApp("/properties/20/edit");

    await user.clear(await screen.findByLabelText("Nickname (optional)"));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
    expect(patches).toEqual([{ label: null }]);
  });

  it("an address the map still can't find says so after saving", async () => {
    fakeFetch({
      ...base,
      "GET /properties/20": () => ({ body: NOT_ON_MAP }),
      "PATCH /properties/20": () => ({ body: { ...NOT_ON_MAP, addressInput: "Still wrong 1" } }),
    });
    const user = userEvent.setup();
    renderApp("/properties/20/edit");

    const address = await screen.findByLabelText("Address");
    await user.clear(address);
    await user.type(address, "Still wrong 1");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText(/still couldn't find this address/)).toBeInTheDocument();
  });
});

describe("deleting a property", () => {
  it("from the list: after confirming, it's deleted and the list reloads", async () => {
    let items = [sampleProperty, NOT_ON_MAP];
    const deleted = [];
    fakeFetch({
      ...base,
      "GET /properties": () => page(items),
      "DELETE /properties/20": () => {
        deleted.push(20);
        items = [sampleProperty];
        return { status: 204 };
      },
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    renderApp("/properties");

    const card = (await screen.findByRole("heading", { name: "Gràcia studio" })).closest("li");
    expect(within(card).getByText(/not on map/)).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "Edit Gràcia studio" })).toHaveAttribute("href", "/properties/20/edit");
    await user.click(within(card).getByRole("button", { name: "Delete Gràcia studio" }));

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("Gràcia studio"));
    expect(await screen.findByText('"Gràcia studio" was deleted.')).toBeInTheDocument();
    expect(deleted).toEqual([20]);
    expect(screen.queryByRole("heading", { name: "Gràcia studio" })).not.toBeInTheDocument();
  });

  it("cancelling the confirmation deletes nothing", async () => {
    const mock = fakeFetch({ ...base, "GET /properties": () => page([NOT_ON_MAP]) });
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    renderApp("/properties");

    await user.click(await screen.findByRole("button", { name: "Delete Gràcia studio" }));
    expect(mock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false);
  });

  it("from the property page: a property with tenants or issues can't be deleted, and the reason is shown", async () => {
    fakeFetch({
      ...base,
      "GET /properties/20": () => ({ body: NOT_ON_MAP }),
      "DELETE /properties/20": () => problem(409, "remove the 1 tenant linked to this property first"),
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    renderApp("/properties/20");

    await user.click(await screen.findByRole("button", { name: "Delete Gràcia studio" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Can't delete: remove the 1 tenant linked to this property first.");
    expect(screen.getByRole("heading", { name: "Gràcia studio", level: 1 })).toBeInTheDocument();
  });

  it("from the property page: deleting goes back to the list with a message", async () => {
    fakeFetch({
      ...base,
      "GET /properties/20": () => ({ body: NOT_ON_MAP }),
      "DELETE /properties/20": () => ({ status: 204 }),
      "GET /properties": () => page([]),
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    renderApp("/properties/20");

    await user.click(await screen.findByRole("button", { name: "Delete Gràcia studio" }));
    expect(await screen.findByText('"Gràcia studio" was deleted.')).toBeInTheDocument();
    expect(screen.getByText("No properties yet.")).toBeInTheDocument();
  });
});
