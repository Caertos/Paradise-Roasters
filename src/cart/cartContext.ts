import { createContext } from "react";
import type { ApiError } from "../lib/api";
import type { Cart } from "../lib/cartApi";
import type { Product } from "../lib/catalogApi";

/**
 * - `idle`: auth is still settling; nothing was requested and `cart` is null.
 * - `loading`: a load is in flight. `cart` keeps the last cart of the same
 *   visitor (or the guest cart being merged), or is null on a first load.
 * - `success`: `cart` is current.
 * - `error`: the last load failed (`error` says why, `reload()` retries);
 *   `cart` keeps the last good cart, if any.
 */
export type CartStatus = "idle" | "loading" | "success" | "error";

export interface CartContextValue {
  cart: Cart | null;
  status: CartStatus;
  /**
   * Why the last load or write failed. A failed write keeps the previous cart
   * and `status`; its action also rejects with this same error.
   */
  error: ApiError | null;
  /** Total units in the cart (0 while there is no cart). */
  units: number;
  /** Adds to the product's line. Resolves with the new cart. */
  add: (product: Product, quantity?: number) => Promise<Cart>;
  /** Sets a line's quantity; 0 removes it. */
  setQuantity: (productId: number, quantity: number) => Promise<Cart>;
  remove: (productId: number) => Promise<Cart>;
  clear: () => Promise<Cart>;
  /** Reloads the cart (retrying a failed load or merge). */
  reload: () => void;
}

export const CartContext = createContext<CartContextValue | null>(null);
