import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import Biome6 from "./Biome6";

// The Vitest setup does not enable globals, so RTL cannot auto-clean.
afterEach(cleanup);

describe("home Products link", () => {
  it("links to /products with no nested button", () => {
    render(
      <MemoryRouter>
        <Biome6 />
      </MemoryRouter>,
    );

    const link = screen.getByRole("link", { name: "Products" });
    expect(link).toHaveAttribute("href", "/products");
    expect(link).toHaveClass("button", "button--products");
    expect(within(link).queryByRole("button")).not.toBeInTheDocument();
    expect(link.querySelector("button")).toBeNull();
  });
});
