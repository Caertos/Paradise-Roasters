import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { makeAuth, withAuth } from "@/auth/testAuth";
import { makeCart, makeCartValue, makeLine, withCart } from "@/cart/testCart";
import type { Cart } from "@/lib/cartApi";
import Navbar from "./Navbar";

// The Vitest setup does not enable globals, so RTL cannot auto-clean.
afterEach(cleanup);

function renderNavbar(cart: Cart | null) {
  return render(
    <MemoryRouter>
      {withAuth(makeAuth(), withCart(makeCartValue({ cart }), <Navbar />))}
    </MemoryRouter>,
  );
}

describe("Navbar cart badge", () => {
  it("shows the cart's units on the cart link", () => {
    renderNavbar(makeCart([makeLine(1, 2), makeLine(2, 1)]));

    const link = screen.getByRole("link", { name: "Cart, 3 items" });
    expect(link).toHaveAttribute("href", "/cart");
    expect(link).toHaveTextContent("3");
  });

  it("uses the singular for one item", () => {
    renderNavbar(makeCart([makeLine(1, 1)]));

    expect(
      screen.getByRole("link", { name: "Cart, 1 item" }),
    ).toHaveTextContent("1");
  });

  it("hides the badge when the cart is empty", () => {
    renderNavbar(makeCart([]));

    const link = screen.getByRole("link", { name: "Cart" });
    expect(link).toHaveAttribute("href", "/cart");
    expect(link).not.toHaveTextContent(/\d/);
  });

  it("hides the badge while the cart is still loading", () => {
    renderNavbar(null);

    expect(screen.getByRole("link", { name: "Cart" })).not.toHaveTextContent(
      /\d/,
    );
  });
});
