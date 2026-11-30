import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  makeCart,
  makeCartValue,
  makeLine,
  makeProduct,
  withCart,
} from "@/cart/testCart";
import type { CartContextValue } from "@/cart/cartContext";
import { ApiError } from "@/lib/api";
import type { Cart } from "@/lib/cartApi";
import AddToCartButton from "./AddToCartButton";

// The Vitest setup does not enable globals, so RTL cannot auto-clean.
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderButton(
  value: CartContextValue,
  product = makeProduct(2),
) {
  return render(withCart(value, <AddToCartButton product={product} />));
}

/** A promise plus the functions that settle it. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("AddToCartButton", () => {
  it("adds the product to the cart", async () => {
    const product = makeProduct(2);
    const add = vi.fn(() => Promise.resolve(makeCart([makeLine(2, 1)])));
    renderButton(makeCartValue({ add }), product);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Add to cart" }));

    expect(add).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith(product);
  });

  it("shows a pending state and blocks double clicks while adding", async () => {
    const pending = deferred<Cart>();
    const add = vi.fn(() => pending.promise);
    renderButton(makeCartValue({ add }));
    const user = userEvent.setup();

    await user.dblClick(screen.getByRole("button", { name: "Add to cart" }));

    const button = screen.getByRole("button", { name: "Adding…" });
    expect(button).toBeDisabled();
    expect(add).toHaveBeenCalledTimes(1);

    await act(async () => pending.resolve(makeCart([makeLine(2, 1)])));
    expect(screen.getByRole("button", { name: "Add to cart" })).toBeEnabled();
  });

  it("announces a short confirmation on success", async () => {
    const add = vi.fn(() => Promise.resolve(makeCart([makeLine(2, 1)])));
    renderButton(makeCartValue({ add }));
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Add to cart" }));

    const status = await screen.findByText("Added to cart");
    expect(status).toHaveAttribute("aria-live", "polite");
  });

  it("hides the confirmation after a few seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const add = vi.fn(() => Promise.resolve(makeCart([makeLine(2, 1)])));
    renderButton(makeCartValue({ add }));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    await user.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(await screen.findByText("Added to cart")).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByText("Added to cart")).not.toBeInTheDocument();
  });

  it("announces the API message when adding fails", async () => {
    const message = "Not enough stock for this product.";
    const add = vi.fn(() =>
      Promise.reject(new ApiError(422, message, { quantity: [message] })),
    );
    renderButton(makeCartValue({ add }));
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Add to cart" }));

    const status = await screen.findByText(message);
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(screen.queryByText("Added to cart")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to cart" })).toBeEnabled();
  });

  it("stays disabled and never adds when the product is out of stock", async () => {
    const add = vi.fn();
    renderButton(
      makeCartValue({ add }),
      makeProduct(2, { stock_status: "out_of_stock" }),
    );
    const user = userEvent.setup();

    const button = screen.getByRole("button", { name: "Add to cart" });
    expect(button).toBeDisabled();
    await user.click(button);
    expect(add).not.toHaveBeenCalled();
  });
});
