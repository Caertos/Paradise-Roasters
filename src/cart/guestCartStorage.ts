/**
 * The guest cart in `localStorage` under `paradise-cart-v1`:
 * `{ "version": 1, "items": [{ "product_id": number, "quantity": number }] }`.
 *
 * Only ids and quantities are stored, never prices or names. Reads validate
 * the value (anything unexpected is an empty cart) and no function throws:
 * when storage is unavailable or full the cart lives in memory instead.
 * The limits match the API: at most 50 lines, quantities 1–999.
 */
import { ApiError } from "../lib/api";
import type { Cart, CartItemInput } from "../lib/cartApi";

export const GUEST_CART_KEY = "paradise-cart-v1";
export const GUEST_CART_VERSION = 1;
export const GUEST_CART_MAX_LINES = 50;
export const GUEST_CART_MAX_QUANTITY = 999;

// --- Validation --------------------------------------------------------------

function isProductId(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 1;
}

function isQuantity(value: unknown, min: number): value is number {
  return (
    Number.isInteger(value) &&
    (value as number) >= min &&
    (value as number) <= GUEST_CART_MAX_QUANTITY
  );
}

/** Parses a stored value; anything but a valid version 1 cart is empty. */
export function parseGuestCart(raw: string | null): CartItemInput[] {
  if (raw === null) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!value || typeof value !== "object") return [];
  const { version, items } = value as { version?: unknown; items?: unknown };
  if (version !== GUEST_CART_VERSION || !Array.isArray(items)) return [];
  if (items.length > GUEST_CART_MAX_LINES) return [];

  const seen = new Set<number>();
  const parsed: CartItemInput[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object") return [];
    const { product_id, quantity } = item as Record<string, unknown>;
    if (!isProductId(product_id) || !isQuantity(quantity, 1)) return [];
    if (seen.has(product_id)) return [];
    seen.add(product_id);
    parsed.push({ product_id, quantity });
  }
  return parsed;
}

/**
 * Drops invalid entries and duplicate ids (first wins), clamps quantities to
 * 1–999 and keeps at most 50 lines.
 */
function normalize(items: readonly CartItemInput[]): CartItemInput[] {
  const seen = new Set<number>();
  const result: CartItemInput[] = [];
  for (const { product_id, quantity } of items) {
    if (result.length >= GUEST_CART_MAX_LINES) break;
    if (!isProductId(product_id) || seen.has(product_id)) continue;
    if (!Number.isFinite(quantity) || quantity < 1) continue;
    seen.add(product_id);
    result.push({
      product_id,
      quantity: Math.min(Math.trunc(quantity), GUEST_CART_MAX_QUANTITY),
    });
  }
  return result;
}

// --- Storage -----------------------------------------------------------------

/** The in-memory copy used while storage is unavailable or full. */
let memory: CartItemInput[] = [];
/** True after a failed access, until a write succeeds again. */
let useMemory = false;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readGuestCart(): CartItemInput[] {
  if (useMemory) return memory.map((item) => ({ ...item }));
  const store = storage();
  if (!store) {
    useMemory = true;
    return memory.map((item) => ({ ...item }));
  }
  try {
    return parseGuestCart(store.getItem(GUEST_CART_KEY));
  } catch {
    useMemory = true;
    return memory.map((item) => ({ ...item }));
  }
}

/** Stores the (normalized) items and returns what was stored. */
export function writeGuestCart(
  items: readonly CartItemInput[],
): CartItemInput[] {
  const next = normalize(items);
  memory = next.map((item) => ({ ...item }));
  const store = storage();
  if (!store) {
    useMemory = true;
    return next;
  }
  try {
    if (next.length === 0) {
      store.removeItem(GUEST_CART_KEY);
    } else {
      store.setItem(
        GUEST_CART_KEY,
        JSON.stringify({ version: GUEST_CART_VERSION, items: next }),
      );
    }
    useMemory = false;
  } catch {
    useMemory = true;
  }
  return next;
}

export function clearGuestCart(): void {
  writeGuestCart([]);
}

/** A stable string for a list of items, to compare carts cheaply. */
export function guestItemsKey(items: readonly CartItemInput[]): string {
  return items.map((item) => `${item.product_id}x${item.quantity}`).join(",");
}

// --- Updates -----------------------------------------------------------------

export type GuestCartResult =
  | { ok: true; items: CartItemInput[] }
  | { ok: false; error: ApiError };

function invalid(field: string, message: string): GuestCartResult {
  return {
    ok: false,
    error: new ApiError(422, message, { [field]: [message] }),
  };
}

const ADD_QUANTITY_MESSAGE =
  "Quantity must be a whole number between 1 and 999.";
const SET_QUANTITY_MESSAGE =
  "Quantity must be a whole number between 0 and 999.";
const PRODUCT_MESSAGE = "This product is not valid.";
const LIMIT_MESSAGE = `Your cart can hold up to ${GUEST_CART_MAX_LINES} different products.`;

/** Adds `quantity` to a line (creating it); the total is capped at 999. */
export function addGuestItem(
  items: readonly CartItemInput[],
  productId: number,
  quantity = 1,
): GuestCartResult {
  if (!isProductId(productId)) return invalid("product_id", PRODUCT_MESSAGE);
  if (!isQuantity(quantity, 1))
    return invalid("quantity", ADD_QUANTITY_MESSAGE);

  const existing = items.find((item) => item.product_id === productId);
  if (!existing) {
    if (items.length >= GUEST_CART_MAX_LINES)
      return invalid("items", LIMIT_MESSAGE);
    return { ok: true, items: [...items, { product_id: productId, quantity }] };
  }
  const total = Math.min(existing.quantity + quantity, GUEST_CART_MAX_QUANTITY);
  return {
    ok: true,
    items: items.map((item) =>
      item.product_id === productId ? { ...item, quantity: total } : item,
    ),
  };
}

/** Sets a line's quantity (creating it when missing); 0 removes the line. */
export function setGuestItemQuantity(
  items: readonly CartItemInput[],
  productId: number,
  quantity: number,
): GuestCartResult {
  if (!isProductId(productId)) return invalid("product_id", PRODUCT_MESSAGE);
  if (!isQuantity(quantity, 0))
    return invalid("quantity", SET_QUANTITY_MESSAGE);
  if (quantity === 0)
    return { ok: true, items: removeGuestItem(items, productId) };

  if (!items.some((item) => item.product_id === productId)) {
    if (items.length >= GUEST_CART_MAX_LINES)
      return invalid("items", LIMIT_MESSAGE);
    return { ok: true, items: [...items, { product_id: productId, quantity }] };
  }
  return {
    ok: true,
    items: items.map((item) =>
      item.product_id === productId ? { ...item, quantity } : item,
    ),
  };
}

export function removeGuestItem(
  items: readonly CartItemInput[],
  productId: number,
): CartItemInput[] {
  return items.filter((item) => item.product_id !== productId);
}

/**
 * Applies a quote's clamped quantities to the stored items. Only
 * `quantity_adjusted` lines change; out-of-stock and unavailable lines keep
 * their quantity so they stay visible until the user removes them.
 * Returns `items` itself when nothing changes.
 */
export function correctGuestItems(
  items: CartItemInput[],
  cart: Cart,
): CartItemInput[] {
  let changed = false;
  const corrected = items.map((item) => {
    const line = cart.items.find((l) => l.product_id === item.product_id);
    if (
      line?.status === "quantity_adjusted" &&
      line.quantity >= 1 &&
      line.quantity < item.quantity
    ) {
      changed = true;
      return { ...item, quantity: line.quantity };
    }
    return item;
  });
  return changed ? corrected : items;
}
