/** Formatting, parsing and stock-marker helpers for the products admin list. */

/** Highest stock value accepted by the shared API contract. */
export const STOCK_MAX = 1000000;

/**
 * Formats integer cents as a USD label ("$18.99") using integer arithmetic,
 * so no binary float rounding can change the amount.
 */
export function formatPriceCents(cents: number): string {
  if (!Number.isFinite(cents)) return "—";
  const rounded = Math.trunc(cents);
  const negative = rounded < 0;
  const absolute = Math.abs(rounded);
  const dollars = Math.trunc(absolute / 100);
  const remainder = absolute % 100;
  const grouped = String(dollars).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}$${grouped}.${String(remainder).padStart(2, "0")}`;
}

/**
 * Parses a stock input to an integer from 0 to STOCK_MAX, or null when the
 * text is not a whole number in range. Whitespace around the number is
 * ignored; decimals, signs, exponents and blanks are rejected.
 */
export function parseStockInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value > STOCK_MAX) return null;
  return value;
}

/** "Out of stock" at 0, "Low stock" from 1 to 5, otherwise null. */
export function stockMarkerLabel(
  stock: number,
): "Out of stock" | "Low stock" | null {
  if (stock <= 0) return "Out of stock";
  if (stock <= 5) return "Low stock";
  return null;
}
