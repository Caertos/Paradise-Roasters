import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeCart, makeLine } from "../cart/testCart";
import { ApiError } from "./api";
import {
  addCartItem,
  clearCart,
  EMPTY_CART,
  getCart,
  mergeCart,
  quoteCart,
  removeCartItem,
  setCartItemQuantity,
} from "./cartApi";

const BASE = "http://api.test/api";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const cart = makeCart([
  makeLine(2, 2, "quantity_adjusted", 3),
  makeLine(5, 0, "out_of_stock", 1),
  makeLine(9, 0, "unavailable", 4),
]);

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(() => {
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function call(index = 0) {
  const [url, init] = fetchMock.mock.calls[index];
  return {
    url: String(url),
    method: init?.method,
    body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
    signal: init?.signal,
  };
}

describe("cart fetchers", () => {
  it("quoteCart posts the items and unwraps the cart shape", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: cart }));
    const controller = new AbortController();
    const items = [
      { product_id: 2, quantity: 3 },
      { product_id: 5, quantity: 1 },
    ];

    await expect(quoteCart(items, controller.signal)).resolves.toEqual(cart);

    expect(call()).toEqual({
      url: `${BASE}/cart/quote`,
      method: "POST",
      body: { items },
      signal: controller.signal,
    });
  });

  it("keeps every line status and the null prices of unavailable lines", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: cart }));

    const parsed = await quoteCart([{ product_id: 2, quantity: 3 }]);

    expect(parsed.items.map((line) => line.status)).toEqual([
      "quantity_adjusted",
      "out_of_stock",
      "unavailable",
    ]);
    expect(parsed.items[2]).toMatchObject({
      product: null,
      unit_price: null,
      line_total: null,
      quantity: 0,
    });
    expect(parsed.summary).toEqual(cart.summary);
  });

  it("getCart reads the user's cart with an abort signal", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: cart }));
    const controller = new AbortController();

    await expect(getCart(controller.signal)).resolves.toEqual(cart);
    expect(call()).toMatchObject({
      url: `${BASE}/cart`,
      method: "GET",
      signal: controller.signal,
    });
  });

  it("addCartItem posts the product and quantity (default 1)", async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { data: cart }))
      .mockResolvedValueOnce(json(200, { data: cart }));

    await expect(addCartItem(2, 3)).resolves.toEqual(cart);
    await addCartItem(7);

    expect(call(0)).toMatchObject({
      url: `${BASE}/cart/items`,
      method: "POST",
      body: { product_id: 2, quantity: 3 },
    });
    expect(call(1).body).toEqual({ product_id: 7, quantity: 1 });
  });

  it("setCartItemQuantity patches the line", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: cart }));

    await expect(setCartItemQuantity(2, 0)).resolves.toEqual(cart);
    expect(call()).toMatchObject({
      url: `${BASE}/cart/items/2`,
      method: "PATCH",
      body: { quantity: 0 },
    });
  });

  it("removeCartItem deletes the line", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: cart }));

    await expect(removeCartItem(2)).resolves.toEqual(cart);
    expect(call()).toMatchObject({
      url: `${BASE}/cart/items/2`,
      method: "DELETE",
      body: undefined,
    });
  });

  it("clearCart deletes the cart", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: EMPTY_CART }));

    await expect(clearCart()).resolves.toEqual(EMPTY_CART);
    expect(call()).toMatchObject({ url: `${BASE}/cart`, method: "DELETE" });
  });

  it("mergeCart posts the guest items", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: cart }));
    const items = [{ product_id: 2, quantity: 3 }];

    await expect(mergeCart(items)).resolves.toEqual(cart);
    expect(call()).toMatchObject({
      url: `${BASE}/cart/merge`,
      method: "POST",
      body: { items },
    });
  });

  it("rejects with the message and field errors of a 422", async () => {
    fetchMock.mockResolvedValueOnce(
      json(422, {
        message: "Not enough stock for this product.",
        errors: { quantity: ["Not enough stock for this product."] },
      }),
    );

    const error = await addCartItem(2, 50).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      message: "Not enough stock for this product.",
      errors: { quantity: ["Not enough stock for this product."] },
    });
  });

  it("rejects a response that is not a cart", async () => {
    fetchMock.mockResolvedValueOnce(json(200, { data: { items: "nope" } }));

    const error = await getCart().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0 });
  });
});

describe("EMPTY_CART", () => {
  it("has no lines and a zero subtotal", () => {
    expect(EMPTY_CART).toEqual({
      items: [],
      summary: {
        lines: 0,
        units: 0,
        subtotal: { amount: 0, currency: "USD", formatted: "$0.00" },
      },
    });
  });
});
