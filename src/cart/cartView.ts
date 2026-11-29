/**
 * Pure helpers for the cart state: which visitor the cart belongs to, the
 * key of the request that loads it, and the view derived from the last
 * applied response.
 */
import type { AuthStatus } from "../auth/authContext";
import { ApiError } from "../lib/api";
import { EMPTY_CART, type Cart, type CartItemInput } from "../lib/cartApi";
import type { CartStatus } from "./cartContext";
import { guestItemsKey } from "./guestCartStorage";

/** Whose cart is shown: nobody yet (auth settling), the guest, or a user. */
export type Scope = "pending" | "guest" | `user:${string}`;

/** The outcome of the last applied load, tagged with the request it answers. */
export interface Settled {
  scope: Scope;
  key: string;
  cart: Cart | null;
  status: "success" | "error";
  error: ApiError | null;
}

/** A failed write, shown only while its scope is current. */
export interface WriteError {
  scope: Scope;
  error: ApiError;
}

export interface CartView {
  cart: Cart | null;
  status: CartStatus;
  error: ApiError | null;
}

const NOT_READY_MESSAGE = "Your cart is still loading. Please try again.";
const STOCK_MESSAGE = "Not enough stock for this product.";
const UNAVAILABLE_MESSAGE = "This product is no longer available.";

export function notReadyError(): ApiError {
  return new ApiError(409, NOT_READY_MESSAGE);
}

export function scopeOf(status: AuthStatus, email: string | undefined): Scope {
  if (status === "loading") return "pending";
  if (status === "authenticated") return `user:${email ?? ""}`;
  return "guest";
}

export function isUserScope(scope: Scope): boolean {
  return scope.startsWith("user:");
}

export function guestRequestKey(nonce: number, itemsKey: string): string {
  return `guest|${nonce}|${itemsKey}`;
}

export function userRequestKey(scope: Scope, nonce: number): string {
  return `${scope}|${nonce}`;
}

/**
 * The key of the load the current state needs, or `null` when nothing has
 * to be fetched (auth settling, or an empty guest cart).
 */
export function requestKeyOf(
  scope: Scope,
  guestItems: CartItemInput[],
  nonce: number,
): string | null {
  if (scope === "pending") return null;
  if (scope !== "guest") return userRequestKey(scope, nonce);
  if (guestItems.length === 0) return null;
  return guestRequestKey(nonce, guestItemsKey(guestItems));
}

/** The cart worth showing while `scope` loads: never another user's. */
export function keptCart(previous: Settled | null, scope: Scope): Cart | null {
  if (!previous) return null;
  return previous.scope === scope || previous.scope === "guest"
    ? previous.cart
    : null;
}

/**
 * The error a guest write gets when the quote shows the touched line could
 * not take the requested quantity, mirroring the API's 422 for users.
 */
export function guestRejection(cart: Cart, productId: number): ApiError | null {
  const line = cart.items.find((item) => item.product_id === productId);
  if (!line) return null;
  if (line.status === "unavailable") {
    return new ApiError(422, UNAVAILABLE_MESSAGE, {
      product_id: [UNAVAILABLE_MESSAGE],
    });
  }
  if (line.quantity < line.requested_quantity) {
    return new ApiError(422, STOCK_MESSAGE, { quantity: [STOCK_MESSAGE] });
  }
  return null;
}

function loadViewOf(
  scope: Scope,
  requestKey: string | null,
  settled: Settled | null,
): CartView {
  if (scope === "pending") return { cart: null, status: "idle", error: null };
  if (requestKey === null) {
    return { cart: EMPTY_CART, status: "success", error: null };
  }
  if (settled !== null && settled.key === requestKey) {
    return { cart: settled.cart, status: settled.status, error: settled.error };
  }
  return { cart: keptCart(settled, scope), status: "loading", error: null };
}

export function viewOf(
  scope: Scope,
  requestKey: string | null,
  settled: Settled | null,
  writeError: WriteError | null,
): CartView {
  const view = loadViewOf(scope, requestKey, settled);
  if (view.error || writeError === null || writeError.scope !== scope) {
    return view;
  }
  return { ...view, error: writeError.error };
}
