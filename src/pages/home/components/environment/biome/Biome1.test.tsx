import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import type { AuthContextValue } from "@/auth/authContext";
import { makeAuth, testUser, withAuth } from "@/auth/testAuth";
import Biome1 from "./Biome1";

// The Vitest setup does not enable globals, so RTL cannot auto-clean.
afterEach(cleanup);

function renderBiome1(auth: AuthContextValue) {
  return render(
    withAuth(
      auth,
      <MemoryRouter>
        <Biome1 />
      </MemoryRouter>,
    ),
  );
}

describe("home Join link", () => {
  it("links guests to /register with no nested button", () => {
    renderBiome1(makeAuth({ status: "guest" }));

    const link = screen.getByRole("link", { name: "Join" });
    expect(link).toHaveAttribute("href", "/register");
    expect(link).toHaveClass("button", "button--join");
    expect(within(link).queryByRole("button")).not.toBeInTheDocument();
    expect(link.querySelector("button")).toBeNull();
  });

  it("links to /register while the session is loading", () => {
    renderBiome1(makeAuth({ status: "loading" }));

    const link = screen.getByRole("link", { name: "Join" });
    expect(link).toHaveAttribute("href", "/register");
    expect(within(link).queryByRole("button")).not.toBeInTheDocument();
    expect(link.querySelector("button")).toBeNull();
  });

  it("links signed-in users to /user with no nested button", () => {
    renderBiome1(makeAuth({ status: "authenticated", user: testUser }));

    const link = screen.getByRole("link", { name: "Join" });
    expect(link).toHaveAttribute("href", "/user");
    expect(within(link).queryByRole("button")).not.toBeInTheDocument();
    expect(link.querySelector("button")).toBeNull();
  });
});
