import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeAuth, testUser, withAuth } from "@/auth/testAuth";
import type { AuthContextValue } from "@/auth/authContext";
import {
  makeCart,
  makeCartValue,
  makeLine,
  withCart,
} from "@/cart/testCart";
import type { CartContextValue } from "@/cart/cartContext";
import { ApiError } from "@/lib/api";
import type { Cart as CartData } from "@/lib/cartApi";
import Cart from "./Cart";

// The Vitest setup does not enable globals, so RTL cannot auto-clean.
afterEach(cleanup);

const STOCK_MESSAGE = "Not enough stock for this product.";

function renderCart(
  value: CartContextValue,
  auth: AuthContextValue = makeAuth(),
) {
  return render(
    <MemoryRouter initialEntries={["/cart"]}>
      {withAuth(
        auth,
        withCart(
          value,
          <Routes>
            <Route path="/cart" element={<Cart />} />
            <Route path="/products" element={<h1>Catalog</h1>} />
            <Route path="/products/:slug" element={<h1>Detail</h1>} />
            <Route path="/login" element={<h1>Login</h1>} />
          </Routes>,
        ),
      )}
    </MemoryRouter>,
  );
}

function lineItem(name: RegExp | string) {
  const item = screen
    .getAllByRole("listitem")
    .find((li) => within(li).queryByText(name));
  if (!item) throw new Error(`No cart line for ${String(name)}`);
  return item;
}

function resolved(cart: CartData) {
  return vi.fn(() => Promise.resolve(cart));
}

describe("/cart", () => {
  it("renders each line from the cart", () => {
    const cart = makeCart([makeLine(2, 2), makeLine(3, 1)]);
    renderCart(makeCartValue({ cart }));

    expect(document.title).toBe("Your cart — Paradise Roasters");

    const line = lineItem("Coffee 2");
    const link = within(line).getByRole("link", { name: /^Coffee 2/ });
    expect(link).toHaveAttribute("href", "/products/coffee-2");
    expect(within(line).getByText("Subtitle 2")).toBeInTheDocument();
    expect(within(line).getByText("$22.00 each")).toBeInTheDocument();
    expect(within(line).getByText("$44.00")).toBeInTheDocument();
    expect(
      within(line).getByRole("group", { name: "Quantity of Coffee 2" }),
    ).toHaveTextContent("2");

    const img = within(line).getByAltText("Coffee 2 bag, front");
    expect(img.getAttribute("srcset")).toContain("front-400.webp 400w");
    expect(img).toHaveAttribute("width");
    expect(img).toHaveAttribute("height");
    expect(img).toHaveAttribute("sizes");

    expect(lineItem("Coffee 3")).toBeInTheDocument();
  });

  it("shows the summary with units, subtotal, shipping and a disabled checkout", () => {
    const cart = makeCart([makeLine(2, 2), makeLine(3, 1)]);
    renderCart(makeCartValue({ cart }));

    const summary = screen.getByRole("complementary", {
      name: "Order summary",
    });
    expect(within(summary).getByText("3 items")).toBeInTheDocument();
    expect(within(summary).getByText("$67.00")).toBeInTheDocument();
    expect(
      within(summary).getByText("Shipping: Calculated at checkout"),
    ).toBeInTheDocument();
    expect(
      within(summary).getByRole("button", { name: "Proceed to checkout" }),
    ).toBeDisabled();
    expect(
      within(summary).getByText("Checkout is coming soon"),
    ).toBeInTheDocument();
  });

  it("increases a line's quantity with +", async () => {
    const cart = makeCart([makeLine(2, 2)]);
    const setQuantity = resolved(makeCart([makeLine(2, 3)]));
    renderCart(makeCartValue({ cart, setQuantity }));
    const user = userEvent.setup();

    await user.click(
      screen.getByRole("button", { name: "Increase quantity of Coffee 2" }),
    );

    expect(setQuantity).toHaveBeenCalledWith(2, 3);
  });

  it("decreases a line's quantity with −", async () => {
    const cart = makeCart([makeLine(2, 2)]);
    const setQuantity = resolved(makeCart([makeLine(2, 1)]));
    renderCart(makeCartValue({ cart, setQuantity }));
    const user = userEvent.setup();

    await user.click(
      screen.getByRole("button", { name: "Decrease quantity of Coffee 2" }),
    );

    expect(setQuantity).toHaveBeenCalledWith(2, 1);
  });

  it("disables − at 1 so only Remove takes the line out", async () => {
    const cart = makeCart([makeLine(2, 1)]);
    const setQuantity = vi.fn();
    const remove = vi.fn();
    renderCart(makeCartValue({ cart, setQuantity, remove }));
    const user = userEvent.setup();

    const decrease = screen.getByRole("button", {
      name: "Decrease quantity of Coffee 2",
    });
    expect(decrease).toBeDisabled();
    await user.click(decrease);
    expect(setQuantity).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("removes a line", async () => {
    const cart = makeCart([makeLine(2, 2), makeLine(3, 1)]);
    const remove = resolved(makeCart([makeLine(3, 1)]));
    renderCart(makeCartValue({ cart, remove }));
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Remove Coffee 2" }));

    expect(remove).toHaveBeenCalledWith(2);
  });

  it("shows the stock error on the line when + exceeds stock", async () => {
    const cart = makeCart([makeLine(2, 2), makeLine(3, 1)]);
    const setQuantity = vi.fn(() =>
      Promise.reject(
        new ApiError(422, STOCK_MESSAGE, { quantity: [STOCK_MESSAGE] }),
      ),
    );
    renderCart(makeCartValue({ cart, setQuantity }));
    const user = userEvent.setup();

    await user.click(
      screen.getByRole("button", { name: "Increase quantity of Coffee 2" }),
    );

    expect(
      await within(lineItem("Coffee 2")).findByText(STOCK_MESSAGE),
    ).toBeInTheDocument();
    expect(
      within(lineItem("Coffee 3")).queryByText(STOCK_MESSAGE),
    ).not.toBeInTheDocument();
    // The cart itself did not change.
    expect(
      within(lineItem("Coffee 2")).getByRole("group", {
        name: "Quantity of Coffee 2",
      }),
    ).toHaveTextContent("2");
  });

  it("blocks the stepper while a change is in flight", async () => {
    const cart = makeCart([makeLine(2, 2)]);
    let finish!: (cart: CartData) => void;
    const setQuantity = vi.fn(
      () =>
        new Promise<CartData>((resolve) => {
          finish = resolve;
        }),
    );
    renderCart(makeCartValue({ cart, setQuantity }));
    const user = userEvent.setup();

    const increase = screen.getByRole("button", {
      name: "Increase quantity of Coffee 2",
    });
    await user.dblClick(increase);
    expect(setQuantity).toHaveBeenCalledTimes(1);
    expect(increase).toBeDisabled();

    await act(async () => finish(makeCart([makeLine(2, 3)])));
    expect(increase).toBeEnabled();
  });

  it("shows the adjusted notice for a clamped line", () => {
    const cart = makeCart([makeLine(2, 2, "quantity_adjusted", 5)]);
    renderCart(makeCartValue({ cart }));

    const line = lineItem("Coffee 2");
    expect(
      within(line).getByText("Only 2 available — we updated your cart."),
    ).toBeInTheDocument();
    expect(
      within(line).getByRole("group", { name: "Quantity of Coffee 2" }),
    ).toHaveTextContent("2");
  });

  it("shows an out-of-stock line without a stepper, still removable", async () => {
    const cart = makeCart([makeLine(2, 0, "out_of_stock", 2)]);
    const remove = resolved(makeCart([]));
    renderCart(makeCartValue({ cart, remove }));
    const user = userEvent.setup();

    const line = lineItem("Coffee 2");
    expect(within(line).getByText("Out of stock")).toBeInTheDocument();
    expect(within(line).queryByRole("group")).not.toBeInTheDocument();
    expect(
      within(line).queryByRole("button", { name: /quantity/ }),
    ).not.toBeInTheDocument();

    await user.click(
      within(line).getByRole("button", { name: "Remove Coffee 2" }),
    );
    expect(remove).toHaveBeenCalledWith(2);
  });

  it("shows an unavailable line without a photo link, still removable", async () => {
    const cart = makeCart([makeLine(9, 1, "unavailable"), makeLine(2, 1)]);
    const remove = resolved(makeCart([makeLine(2, 1)]));
    renderCart(makeCartValue({ cart, remove }));
    const user = userEvent.setup();

    const line = lineItem("This product is no longer available");
    expect(within(line).queryByRole("link")).not.toBeInTheDocument();
    expect(within(line).queryByRole("img")).not.toBeInTheDocument();
    expect(within(line).queryByRole("group")).not.toBeInTheDocument();

    await user.click(
      within(line).getByRole("button", { name: "Remove unavailable product" }),
    );
    expect(remove).toHaveBeenCalledWith(9);
  });

  it("shows the login note to guests only", () => {
    const cart = makeCart([makeLine(2, 1)]);
    renderCart(makeCartValue({ cart }));

    expect(
      screen.getByText(/Have an account\?/).textContent,
    ).toBe("Have an account? Log in to save your cart across devices.");
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute(
      "href",
      "/login?redirect=/cart",
    );
    expect(screen.queryByText(/loyalty/i)).not.toBeInTheDocument();
  });

  it("hides the login note for a logged-in user", () => {
    const cart = makeCart([makeLine(2, 1)]);
    renderCart(
      makeCartValue({ cart }),
      makeAuth({ status: "authenticated", user: testUser }),
    );

    expect(screen.queryByText(/Have an account\?/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Log in" }),
    ).not.toBeInTheDocument();
  });

  it("shows the empty state with a link to the products", async () => {
    renderCart(makeCartValue({ cart: makeCart([]) }));
    const user = userEvent.setup();

    expect(screen.getByText("Your cart is empty.")).toBeInTheDocument();
    expect(
      screen.queryByRole("complementary", { name: "Order summary" }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Browse our coffees" }));
    expect(
      screen.getByRole("heading", { name: "Catalog" }),
    ).toBeInTheDocument();
  });

  it("shows a loading skeleton until the first cart arrives", () => {
    renderCart(makeCartValue({ cart: null, status: "loading" }));

    expect(
      screen.getByRole("status", { name: "Loading your cart" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Your cart is empty.")).not.toBeInTheDocument();
  });

  it("keeps showing the cart while it reloads", () => {
    const cart = makeCart([makeLine(2, 1)]);
    renderCart(makeCartValue({ cart, status: "loading" }));

    expect(lineItem("Coffee 2")).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: "Loading your cart" }),
    ).not.toBeInTheDocument();
  });

  it("shows an error with Try again that reloads", async () => {
    const reload = vi.fn();
    renderCart(
      makeCartValue({
        cart: null,
        status: "error",
        error: new ApiError(500, "Server Error"),
        reload,
      }),
    );
    const user = userEvent.setup();

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("We couldn't load your cart.");
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
