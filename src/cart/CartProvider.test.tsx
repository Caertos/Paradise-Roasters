import { act, cleanup, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContextValue } from "../auth/authContext";
import { makeAuth, testUser, withAuth } from "../auth/testAuth";
import { FakeBroadcastChannel } from "../auth/testBroadcastChannel";
import { clearAccessToken } from "../lib/api";
import type { Cart } from "../lib/cartApi";
import type { CartContextValue } from "./cartContext";
import { CartProvider } from "./CartProvider";
import { clearGuestCart, GUEST_CART_KEY } from "./guestCartStorage";
import { makeCart, makeLine, makeProduct } from "./testCart";
import { useCart } from "./useCart";

const BASE = "http://api.test/api";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function cartResponse(cart: Cart): Response {
  return json(200, { data: cart });
}

interface Deferred {
  promise: Promise<Response>;
  resolve: (response: Response) => void;
}

function deferred(): Deferred {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

interface Call {
  method: string;
  path: string;
  body: unknown;
  signal?: AbortSignal | null;
}

type Reply = Response | Deferred;

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
let calls: Call[];
let routes: Map<string, Reply[]>;

/** Queues replies for `METHOD /path`; an unqueued request rejects. */
function on(route: string, ...replies: Reply[]) {
  routes.set(route, [...(routes.get(route) ?? []), ...replies]);
}

function callsTo(route: string): Call[] {
  return calls.filter((call) => `${call.method} ${call.path}` === route);
}

function storedItems() {
  const raw = localStorage.getItem(GUEST_CART_KEY);
  return raw === null ? null : JSON.parse(raw).items;
}

function storeItems(items: { product_id: number; quantity: number }[]) {
  localStorage.setItem(GUEST_CART_KEY, JSON.stringify({ version: 1, items }));
}

/** The latest context value, published after each commit. */
const probe: { cart?: CartContextValue } = {};

function CartProbe() {
  const value = useCart();
  useEffect(() => {
    probe.cart = value;
  });
  const lines = value.cart
    ? value.cart.items
        .map((line) => `${line.product_id}x${line.quantity}:${line.status}`)
        .join(",")
    : "none";
  return (
    <div>
      <p data-testid="status">{value.status}</p>
      <p data-testid="units">{value.units}</p>
      <p data-testid="lines">{lines}</p>
      <p data-testid="error">{value.error?.message ?? ""}</p>
    </div>
  );
}

const guest = () => makeAuth({ status: "guest" });
const loading = () => makeAuth({ status: "loading" });
const authenticated = () =>
  makeAuth({ status: "authenticated", user: testUser });

function ui(auth: AuthContextValue) {
  return withAuth(
    auth,
    <CartProvider>
      <CartProbe />
    </CartProvider>,
  );
}

function renderCart(auth: AuthContextValue) {
  return render(ui(auth));
}

const text = (id: string) => screen.getByTestId(id).textContent;

async function expectLines(lines: string) {
  await vi.waitFor(() => expect(text("lines")).toBe(lines));
}

/** Lets pending promises and timers settle. */
async function settle() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
}

beforeEach(() => {
  clearAccessToken();
  localStorage.clear();
  clearGuestCart();
  calls = [];
  routes = new Map();
  fetchMock = vi.fn<typeof fetch>((url, init) => {
    const method = init?.method ?? "GET";
    const path = String(url).replace(BASE, "");
    calls.push({
      method,
      path,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      signal: init?.signal,
    });
    const reply = routes.get(`${method} ${path}`)?.shift();
    if (!reply) {
      return Promise.reject(new Error(`Unexpected ${method} ${path}`));
    }
    const response =
      reply instanceof Response ? Promise.resolve(reply) : reply.promise;
    return new Promise<Response>((resolve, reject) => {
      init?.signal?.addEventListener("abort", () =>
        reject(new DOMException("The operation was aborted.", "AbortError")),
      );
      response.then(resolve, reject);
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel);
});

afterEach(() => {
  cleanup();
  FakeBroadcastChannel.reset();
  vi.unstubAllGlobals();
  localStorage.clear();
  clearGuestCart();
  delete probe.cart;
});

describe("useCart", () => {
  it("throws outside <CartProvider>", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(withAuth(guest(), <CartProbe />))).toThrow(
      "useCart must be used inside <CartProvider>.",
    );
    vi.mocked(console.error).mockRestore();
  });
});

describe("CartProvider in guest mode", () => {
  it("shows an empty cart without any request when storage is empty", async () => {
    renderCart(guest());

    await vi.waitFor(() => expect(text("status")).toBe("success"));
    expect(text("lines")).toBe("");
    expect(text("units")).toBe("0");
    await settle();
    expect(calls).toHaveLength(0);
  });

  it("writes an added product to storage and renders the quote", async () => {
    on("POST /cart/quote", cartResponse(makeCart([makeLine(2, 1)])));
    renderCart(guest());
    await vi.waitFor(() => expect(text("status")).toBe("success"));

    await act(() => probe.cart!.add(makeProduct(2)));

    expect(storedItems()).toEqual([{ product_id: 2, quantity: 1 }]);
    expect(callsTo("POST /cart/quote")[0].body).toEqual({
      items: [{ product_id: 2, quantity: 1 }],
    });
    await expectLines("2x1:available");
    expect(text("units")).toBe("1");
    expect(text("status")).toBe("success");
    await settle();
    expect(calls).toHaveLength(1);
  });

  it("quotes the stored cart on load", async () => {
    storeItems([{ product_id: 2, quantity: 3 }]);
    on("POST /cart/quote", cartResponse(makeCart([makeLine(2, 3)])));

    renderCart(guest());

    await expectLines("2x3:available");
    expect(text("units")).toBe("3");
    expect(callsTo("POST /cart/quote")[0].body).toEqual({
      items: [{ product_id: 2, quantity: 3 }],
    });
  });

  it("writes clamped quantities back to storage without quoting again", async () => {
    storeItems([{ product_id: 2, quantity: 5 }]);
    on(
      "POST /cart/quote",
      cartResponse(makeCart([makeLine(2, 2, "quantity_adjusted", 5)])),
    );

    renderCart(guest());

    await expectLines("2x2:quantity_adjusted");
    expect(storedItems()).toEqual([{ product_id: 2, quantity: 2 }]);
    await settle();
    expect(callsTo("POST /cart/quote")).toHaveLength(1);
    expect(text("lines")).toBe("2x2:quantity_adjusted");
  });

  it("keeps out-of-stock and unavailable lines until the user removes them", async () => {
    storeItems([
      { product_id: 4, quantity: 2 },
      { product_id: 5, quantity: 1 },
    ]);
    on(
      "POST /cart/quote",
      cartResponse(
        makeCart([
          makeLine(4, 0, "out_of_stock", 2),
          makeLine(5, 0, "unavailable", 1),
        ]),
      ),
      cartResponse(makeCart([makeLine(4, 0, "out_of_stock", 2)])),
    );
    renderCart(guest());
    await expectLines("4x0:out_of_stock,5x0:unavailable");
    expect(storedItems()).toEqual([
      { product_id: 4, quantity: 2 },
      { product_id: 5, quantity: 1 },
    ]);

    await act(() => probe.cart!.remove(5));

    expect(storedItems()).toEqual([{ product_id: 4, quantity: 2 }]);
    await expectLines("4x0:out_of_stock");
  });

  it("removes the last line and clears without a request", async () => {
    storeItems([{ product_id: 2, quantity: 1 }]);
    on("POST /cart/quote", cartResponse(makeCart([makeLine(2, 1)])));
    renderCart(guest());
    await expectLines("2x1:available");

    await act(() => probe.cart!.clear());

    expect(storedItems()).toBeNull();
    expect(text("lines")).toBe("");
    expect(text("units")).toBe("0");
    expect(calls).toHaveLength(1);
  });

  it("rejects an add above stock with the stock message and changes nothing", async () => {
    storeItems([{ product_id: 2, quantity: 2 }]);
    on(
      "POST /cart/quote",
      cartResponse(makeCart([makeLine(2, 2)])),
      cartResponse(makeCart([makeLine(2, 2, "quantity_adjusted", 3)])),
      cartResponse(makeCart([makeLine(2, 2)])),
    );
    renderCart(guest());
    await expectLines("2x2:available");

    let rejection: unknown;
    await act(() =>
      probe.cart!.add(makeProduct(2)).catch((error: unknown) => {
        rejection = error;
      }),
    );

    expect(rejection).toMatchObject({
      status: 422,
      message: "Not enough stock for this product.",
    });
    expect(storedItems()).toEqual([{ product_id: 2, quantity: 2 }]);
    await expectLines("2x2:available");
    expect(text("error")).toBe("Not enough stock for this product.");
  });

  it("rejects a 51st product with the limit message", async () => {
    storeItems(
      Array.from({ length: 50 }, (_, i) => ({
        product_id: i + 1,
        quantity: 1,
      })),
    );
    on(
      "POST /cart/quote",
      cartResponse(
        makeCart(Array.from({ length: 50 }, (_, i) => makeLine(i + 1, 1))),
      ),
    );
    renderCart(guest());
    await vi.waitFor(() => expect(text("units")).toBe("50"));

    await expect(
      act(() => probe.cart!.add(makeProduct(51))),
    ).rejects.toMatchObject({
      status: 422,
      message: "Your cart can hold up to 50 different products.",
    });
    expect(storedItems()).toHaveLength(50);
    expect(callsTo("POST /cart/quote")).toHaveLength(1);
  });

  it("shows an error with retry when the quote fails", async () => {
    storeItems([{ product_id: 2, quantity: 1 }]);
    on(
      "POST /cart/quote",
      json(500, { message: "Server Error" }),
      cartResponse(makeCart([makeLine(2, 1)])),
    );
    renderCart(guest());
    await vi.waitFor(() => expect(text("status")).toBe("error"));
    expect(text("error")).toBe("Server Error");

    act(() => probe.cart!.reload());

    await expectLines("2x1:available");
    expect(text("status")).toBe("success");
    expect(text("error")).toBe("");
  });

  it("follows another tab's guest cart through the storage event", async () => {
    on("POST /cart/quote", cartResponse(makeCart([makeLine(7, 2)])));
    renderCart(guest());
    await vi.waitFor(() => expect(text("status")).toBe("success"));

    storeItems([{ product_id: 7, quantity: 2 }]);
    act(() => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: GUEST_CART_KEY,
          newValue: localStorage.getItem(GUEST_CART_KEY),
        }),
      );
    });

    await expectLines("7x2:available");
    expect(callsTo("POST /cart/quote")[0].body).toEqual({
      items: [{ product_id: 7, quantity: 2 }],
    });
  });

  it("aborts the in-flight quote on unmount", async () => {
    storeItems([{ product_id: 2, quantity: 1 }]);
    const pending = deferred();
    on("POST /cart/quote", pending);
    const { unmount } = renderCart(guest());
    await vi.waitFor(() => expect(calls).toHaveLength(1));

    unmount();

    expect(calls[0].signal?.aborted).toBe(true);
    pending.resolve(cartResponse(makeCart([makeLine(2, 1)])));
    await settle();
  });
});

describe("CartProvider while auth is loading", () => {
  it("neither fetches nor shows the guest cart until auth settles", async () => {
    storeItems([{ product_id: 2, quantity: 3 }]);
    const { rerender } = renderCart(loading());
    await settle();

    expect(text("status")).toBe("idle");
    expect(text("lines")).toBe("none");
    expect(calls).toHaveLength(0);

    on(
      "POST /cart/merge",
      cartResponse(makeCart([makeLine(2, 3), makeLine(8, 1)])),
    );
    rerender(ui(authenticated()));

    await expectLines("2x3:available,8x1:available");
    expect(callsTo("POST /cart/quote")).toHaveLength(0);
  });

  it("rejects actions until auth settles", async () => {
    renderCart(loading());

    await expect(probe.cart!.add(makeProduct(2))).rejects.toMatchObject({
      message: "Your cart is still loading. Please try again.",
    });
    expect(calls).toHaveLength(0);
  });
});

describe("CartProvider guest → user", () => {
  it("merges once on login, clears storage and shows the merged cart", async () => {
    storeItems([{ product_id: 2, quantity: 3 }]);
    on("POST /cart/quote", cartResponse(makeCart([makeLine(2, 3)])));
    const { rerender } = renderCart(guest());
    await expectLines("2x3:available");

    on(
      "POST /cart/merge",
      cartResponse(makeCart([makeLine(2, 3), makeLine(7, 1)])),
    );
    rerender(ui(authenticated()));

    await expectLines("2x3:available,7x1:available");
    expect(storedItems()).toBeNull();
    expect(callsTo("POST /cart/merge")).toHaveLength(1);
    expect(callsTo("POST /cart/merge")[0].body).toEqual({
      items: [{ product_id: 2, quantity: 3 }],
    });

    rerender(ui(authenticated()));
    await settle();
    expect(callsTo("POST /cart/merge")).toHaveLength(1);
    expect(callsTo("GET /cart")).toHaveLength(0);
  });

  it("reads the server cart on login when the guest cart is empty", async () => {
    const { rerender } = renderCart(guest());
    await vi.waitFor(() => expect(text("status")).toBe("success"));

    on("GET /cart", cartResponse(makeCart([makeLine(3, 2)])));
    rerender(ui(authenticated()));

    await expectLines("3x2:available");
    expect(callsTo("POST /cart/merge")).toHaveLength(0);
  });

  it("keeps the guest items and shows an error when the merge fails, then retries", async () => {
    storeItems([{ product_id: 2, quantity: 3 }]);
    on("POST /cart/quote", cartResponse(makeCart([makeLine(2, 3)])));
    const { rerender } = renderCart(guest());
    await expectLines("2x3:available");

    on("POST /cart/merge", json(500, { message: "Server Error" }));
    rerender(ui(authenticated()));

    await vi.waitFor(() => expect(text("status")).toBe("error"));
    expect(text("error")).toBe("Server Error");
    expect(text("lines")).toBe("2x3:available");
    expect(storedItems()).toEqual([{ product_id: 2, quantity: 3 }]);

    on("POST /cart/merge", cartResponse(makeCart([makeLine(2, 3)])));
    act(() => probe.cart!.reload());

    await vi.waitFor(() => expect(text("status")).toBe("success"));
    expect(callsTo("POST /cart/merge")).toHaveLength(2);
    expect(storedItems()).toBeNull();
    expect(text("error")).toBe("");
  });
});

describe("CartProvider in user mode", () => {
  async function renderUserCart(cart: Cart) {
    on("GET /cart", cartResponse(cart));
    const view = renderCart(authenticated());
    await vi.waitFor(() => expect(text("status")).toBe("success"));
    return view;
  }

  it("calls the matching endpoint for each action and replaces the state", async () => {
    await renderUserCart(makeCart([]));

    on("POST /cart/items", cartResponse(makeCart([makeLine(2, 2)])));
    await act(() => probe.cart!.add(makeProduct(2), 2));
    expect(callsTo("POST /cart/items")[0].body).toEqual({
      product_id: 2,
      quantity: 2,
    });
    await expectLines("2x2:available");

    on("PATCH /cart/items/2", cartResponse(makeCart([makeLine(2, 4)])));
    await act(() => probe.cart!.setQuantity(2, 4));
    expect(callsTo("PATCH /cart/items/2")[0].body).toEqual({ quantity: 4 });
    await expectLines("2x4:available");

    on("DELETE /cart/items/2", cartResponse(makeCart([])));
    await act(() => probe.cart!.remove(2));
    await expectLines("");

    on("POST /cart/items", cartResponse(makeCart([makeLine(3, 1)])));
    await act(() => probe.cart!.add(makeProduct(3)));
    on("DELETE /cart", cartResponse(makeCart([])));
    await act(() => probe.cart!.clear());
    await expectLines("");
    expect(callsTo("DELETE /cart")).toHaveLength(1);
    expect(storedItems()).toBeNull();
  });

  it("keeps the previous cart and surfaces the message of a 422", async () => {
    await renderUserCart(makeCart([makeLine(2, 2)]));
    on(
      "POST /cart/items",
      json(422, {
        message: "Not enough stock for this product.",
        errors: { quantity: ["Not enough stock for this product."] },
      }),
    );

    let rejection: unknown;
    await act(() =>
      probe.cart!.add(makeProduct(2)).catch((error: unknown) => {
        rejection = error;
      }),
    );

    expect(rejection).toMatchObject({
      status: 422,
      message: "Not enough stock for this product.",
    });

    expect(text("lines")).toBe("2x2:available");
    expect(text("status")).toBe("success");
    expect(text("error")).toBe("Not enough stock for this product.");
  });

  it("ignores responses that arrive out of order", async () => {
    await renderUserCart(makeCart([makeLine(2, 1)]));
    const first = deferred();
    const second = deferred();
    on("PATCH /cart/items/2", first, second);

    let one!: Promise<Cart>;
    let two!: Promise<Cart>;
    act(() => {
      one = probe.cart!.setQuantity(2, 2);
      two = probe.cart!.setQuantity(2, 3);
    });
    second.resolve(cartResponse(makeCart([makeLine(2, 3)])));
    await act(() => two);
    first.resolve(cartResponse(makeCart([makeLine(2, 2)])));
    await act(() => one);
    await settle();

    expect(text("lines")).toBe("2x3:available");
  });

  it("drops the server cart and shows the empty guest cart on logout", async () => {
    const { rerender } = await renderUserCart(makeCart([makeLine(2, 3)]));
    await expectLines("2x3:available");

    rerender(ui(guest()));

    await vi.waitFor(() => expect(text("lines")).toBe(""));
    expect(text("units")).toBe("0");
    expect(text("status")).toBe("success");
    expect(storedItems()).toBeNull();
    await settle();
    expect(calls).toHaveLength(1);
  });

  it("aborts the in-flight request when the mode changes", async () => {
    const pending = deferred();
    on("GET /cart", pending);
    const { rerender } = renderCart(authenticated());
    await vi.waitFor(() => expect(calls).toHaveLength(1));

    rerender(ui(guest()));

    expect(calls[0].signal?.aborted).toBe(true);
    pending.resolve(cartResponse(makeCart([makeLine(2, 3)])));
    await settle();
    expect(text("lines")).toBe("");
    expect(text("error")).toBe("");
  });

  it("refetches when another tab changes the cart", async () => {
    await renderUserCart(makeCart([makeLine(2, 1)]));
    on("GET /cart", cartResponse(makeCart([makeLine(2, 1), makeLine(9, 2)])));

    act(() =>
      new FakeBroadcastChannel("paradise-cart").postMessage({
        type: "changed",
      }),
    );

    await expectLines("2x1:available,9x2:available");
    expect(callsTo("GET /cart")).toHaveLength(2);
  });

  it("tells other tabs after a successful write", async () => {
    await renderUserCart(makeCart([]));
    const other = new FakeBroadcastChannel("paradise-cart");
    const received = vi.fn();
    other.onmessage = (event) => received(event.data);
    on("POST /cart/items", cartResponse(makeCart([makeLine(2, 1)])));

    await act(() => probe.cart!.add(makeProduct(2)));

    await vi.waitFor(() =>
      expect(received).toHaveBeenCalledWith({ type: "changed" }),
    );
  });
});
