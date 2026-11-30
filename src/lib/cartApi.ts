/**
 * Cart data layer: types and fetchers for the cart API (module 3).
 * Built on the shared `apiRequest` client (base URL, headers, ApiError).
 *
 * Every endpoint answers with the same cart shape, so callers replace their
 * state with each response. Prices are computed by the server on every read;
 * the cart never stores one.
 */
import { ApiError, apiRequest } from "./api";
import type { Money, Product } from "./catalogApi";

// --- Types -------------------------------------------------------------------

/**
 * - `available`: visible and the requested quantity fits in stock.
 * - `quantity_adjusted`: visible, `quantity` clamped to stock.
 * - `out_of_stock`: visible with no stock, `quantity` is 0.
 * - `unavailable`: missing or hidden product; `product` and prices are null.
 */
export type CartLineStatus =
  | "available"
  | "quantity_adjusted"
  | "out_of_stock"
  | "unavailable";

export interface CartItemInput {
  product_id: number;
  quantity: number;
}

export interface CartLine {
  product_id: number;
  /** ProductResource list shape; `null` when the product is not visible. */
  product: Product | null;
  /** The quantity that counts (clamped to stock, 0 when not purchasable). */
  quantity: number;
  /** What was asked for. */
  requested_quantity: number;
  status: CartLineStatus;
  unit_price: Money | null;
  line_total: Money | null;
}

export interface CartSummary {
  /** Lines that count towards the total (available and adjusted). */
  lines: number;
  units: number;
  subtotal: Money;
}

export interface Cart {
  /** In the order lines were first added (request order for a quote). */
  items: CartLine[];
  summary: CartSummary;
}

export const EMPTY_CART: Cart = Object.freeze({
  items: [],
  summary: {
    lines: 0,
    units: 0,
    subtotal: { amount: 0, currency: "USD", formatted: "$0.00" },
  },
}) as Cart;

// --- Errors ------------------------------------------------------------------

export function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

/** Always an ApiError; network failures use status 0. */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  return new ApiError(0, "Could not reach the server.");
}

// --- Fetchers ----------------------------------------------------------------

function isCart(value: unknown): value is Cart {
  if (!value || typeof value !== "object") return false;
  const { items, summary } = value as { items?: unknown; summary?: unknown };
  return Array.isArray(items) && !!summary && typeof summary === "object";
}

async function cartRequest(
  path: string,
  options: Parameters<typeof apiRequest>[1],
): Promise<Cart> {
  const body = await apiRequest<{ data?: unknown }>(path, options);
  const data = body && typeof body === "object" ? body.data : undefined;
  if (!isCart(data)) {
    throw new ApiError(0, "The server sent an unexpected cart.");
  }
  return data;
}

/** Prices a guest cart (public, stateless). */
export function quoteCart(
  items: CartItemInput[],
  signal?: AbortSignal,
): Promise<Cart> {
  return cartRequest("/cart/quote", {
    method: "POST",
    body: { items },
    signal,
  });
}

/** The authenticated user's cart. */
export function getCart(signal?: AbortSignal): Promise<Cart> {
  return cartRequest("/cart", { signal });
}

/** Adds `quantity` to the product's line (creating it if missing). */
export function addCartItem(
  productId: number,
  quantity = 1,
  signal?: AbortSignal,
): Promise<Cart> {
  return cartRequest("/cart/items", {
    method: "POST",
    body: { product_id: productId, quantity },
    signal,
  });
}

/** Sets the line quantity; 0 removes the line. */
export function setCartItemQuantity(
  productId: number,
  quantity: number,
  signal?: AbortSignal,
): Promise<Cart> {
  return cartRequest(`/cart/items/${productId}`, {
    method: "PATCH",
    body: { quantity },
    signal,
  });
}

/** Removes the line; removing a missing line is not an error. */
export function removeCartItem(
  productId: number,
  signal?: AbortSignal,
): Promise<Cart> {
  return cartRequest(`/cart/items/${productId}`, { method: "DELETE", signal });
}

export function clearCart(signal?: AbortSignal): Promise<Cart> {
  return cartRequest("/cart", { method: "DELETE", signal });
}

/** Merges a guest cart: per product the larger quantity, clamped to stock. */
export function mergeCart(
  items: CartItemInput[],
  signal?: AbortSignal,
): Promise<Cart> {
  return cartRequest("/cart/merge", {
    method: "POST",
    body: { items },
    signal,
  });
}
