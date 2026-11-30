import { createElement, type ReactNode } from "react";
import { vi } from "vitest";
import type { Cart, CartLine, CartLineStatus } from "../lib/cartApi";
import type { Money, Product } from "../lib/catalogApi";
import { CartContext, type CartContextValue } from "./cartContext";

/** USD money in cents with a server-like label. */
export function money(amount: number): Money {
  return {
    amount,
    currency: "USD",
    formatted: `$${(amount / 100).toFixed(2)}`,
  };
}

/** A product in the ProductResource list shape. */
export function makeProduct(
  id: number,
  overrides: Partial<Product> = {},
): Product {
  const slug = `coffee-${id}`;
  return {
    id,
    slug,
    name: `Coffee ${id}`,
    subtitle: `Subtitle ${id}`,
    tagline: null,
    description: "A test coffee.",
    price: money(2000 + id * 100),
    stock_status: "in_stock",
    weight_grams: 340,
    roast_level: "medium",
    grind: "whole_bean",
    process: null,
    varietal: null,
    origin: null,
    altitude_ft: null,
    tasting_notes: null,
    tasting_summary: null,
    is_featured: false,
    category: { slug: "coffee", name: "Coffee" },
    image: {
      side: "front",
      alt: `Coffee ${id} bag, front`,
      urls: {
        sm: `http://api.test/storage/products/${slug}/front-400.webp`,
        md: `http://api.test/storage/products/${slug}/front-800.webp`,
        lg: `http://api.test/storage/products/${slug}/front-1600.webp`,
        png: `http://api.test/storage/products/${slug}/front-1600.png`,
      },
    },
    ...overrides,
  };
}

/**
 * One cart line as the API computes it. `quantity` is the clamped quantity;
 * `requested` defaults to it. Unavailable and out-of-stock lines get the
 * API's zero quantity and null prices.
 */
export function makeLine(
  productId: number,
  quantity: number,
  status: CartLineStatus = "available",
  requested: number = quantity,
): CartLine {
  if (status === "unavailable") {
    return {
      product_id: productId,
      product: null,
      quantity: 0,
      requested_quantity: requested,
      status,
      unit_price: null,
      line_total: null,
    };
  }
  const product = makeProduct(productId);
  const clamped = status === "out_of_stock" ? 0 : quantity;
  return {
    product_id: productId,
    product,
    quantity: clamped,
    requested_quantity: requested,
    status,
    unit_price: product.price,
    line_total: money(product.price.amount * clamped),
  };
}

/** A cart whose summary counts only available and adjusted lines. */
export function makeCart(lines: CartLine[]): Cart {
  const counted = lines.filter(
    (line) =>
      line.status === "available" || line.status === "quantity_adjusted",
  );
  return {
    items: lines,
    summary: {
      lines: counted.length,
      units: counted.reduce((sum, line) => sum + line.quantity, 0),
      subtotal: money(
        counted.reduce((sum, line) => sum + (line.line_total?.amount ?? 0), 0),
      ),
    },
  };
}

/** Builds a cart context value for tests; every action is a mock. */
export function makeCartValue(
  overrides: Partial<CartContextValue> = {},
): CartContextValue {
  const cart = overrides.cart === undefined ? makeCart([]) : overrides.cart;
  return {
    cart,
    status: "success",
    error: null,
    units: cart?.summary.units ?? 0,
    add: vi.fn(),
    setQuantity: vi.fn(),
    remove: vi.fn(),
    clear: vi.fn(),
    reload: vi.fn(),
    ...overrides,
  };
}

/** Wraps `children` in a CartContext provider holding `value`. */
export function withCart(value: CartContextValue, children: ReactNode) {
  return createElement(CartContext.Provider, { value }, children);
}
