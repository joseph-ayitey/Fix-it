import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../auth.jsx";
import App from "../App.jsx";
import { tokenStore } from "../api.js";
import { fakeFetch } from "./fakeFetch.js";

const health = { "GET /health": () => ({ body: { status: "ok", database: "up" } }) };

function renderApp() {
  fakeFetch(health);
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  tokenStore.set(null);
  localStorage.clear();
  document.documentElement.dataset.theme = "light";
});

describe("light / dark switch", () => {
  it("switches the whole page to dark and back, and remembers the choice", async () => {
    const user = userEvent.setup();
    renderApp();

    const toggle = await screen.findByRole("switch", { name: "Dark mode" });
    expect(toggle).toHaveAttribute("aria-checked", "false");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem("fixit-theme")).toBe("dark");

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem("fixit-theme")).toBe("light");
  });

  it("starts in the theme the page was loaded with", async () => {
    document.documentElement.dataset.theme = "dark"; // what index.html sets from a saved choice
    renderApp();
    expect(await screen.findByRole("switch", { name: "Dark mode" })).toHaveAttribute("aria-checked", "true");
  });

  it("works from the keyboard", async () => {
    const user = userEvent.setup();
    renderApp();
    const toggle = await screen.findByRole("switch", { name: "Dark mode" });
    toggle.focus();
    await user.keyboard(" ");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});
