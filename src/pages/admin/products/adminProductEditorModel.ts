import type { FieldErrors } from "../../../lib/api";
import type { Grind, RoastLevel } from "../../../lib/catalogApi";
import type {
  AdminProduct,
  AdminProductCreatePayload,
  AdminProductUpdatePayload,
} from "../../../lib/productAdminApi";
import { STOCK_MAX } from "./adminProductFormat";

// --- Limits from the shared API contract (§3) --------------------------------

export const NAME_MAX = 255;
export const SHORT_TEXT_MAX = 255;
export const SLUG_MAX = 200;
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SKU_MAX = 64;
export const DESCRIPTION_MAX = 5000;
export const PRICE_MIN_CENTS = 1;
export const PRICE_MAX_CENTS = 10000000;
export const WEIGHT_MIN = 1;
export const WEIGHT_MAX = 65535;
export const ALTITUDE_MAX = 65535;
export const SORT_ORDER_MAX = 65535;
export const TASTING_NOTES_MAX = 10;
export const TASTING_NOTE_MAX = 60;
export const TASTING_SUMMARY_MAX = 2000;

const MESSAGES = {
  category: "Choose a category.",
  nameRequired: "Name is required.",
  nameMax: `Name must be ${NAME_MAX} characters or fewer.`,
  subtitleMax: `Subtitle must be ${SHORT_TEXT_MAX} characters or fewer.`,
  slugFormat: "Slug must use lowercase letters, numbers and single hyphens.",
  slugMax: `Slug must be ${SLUG_MAX} characters or fewer.`,
  skuRequired: "SKU is required.",
  skuMax: `SKU must be ${SKU_MAX} characters or fewer.`,
  taglineMax: `Tagline must be ${SHORT_TEXT_MAX} characters or fewer.`,
  descriptionRequired: "Description is required.",
  descriptionMax: `Description must be ${DESCRIPTION_MAX} characters or fewer.`,
  priceFormat: "Enter a price in dollars with at most two decimals.",
  priceRange: "Enter a price between $0.01 and $100,000.00.",
  stock: `Enter a whole number between 0 and ${STOCK_MAX}.`,
  weight: `Enter a whole number between ${WEIGHT_MIN} and ${WEIGHT_MAX}.`,
  roast: "Choose a roast level.",
  grind: "Choose a grind.",
  processMax: `Process must be ${SHORT_TEXT_MAX} characters or fewer.`,
  varietalMax: `Varietal must be ${SHORT_TEXT_MAX} characters or fewer.`,
  originMax: `Origin must be ${SHORT_TEXT_MAX} characters or fewer.`,
  altitude: `Enter a whole number between 0 and ${ALTITUDE_MAX}, or leave it empty.`,
  tastingNotesCount: `Add at most ${TASTING_NOTES_MAX} tasting notes.`,
  tastingNotesLength: `Each tasting note must be ${TASTING_NOTE_MAX} characters or fewer.`,
  tastingSummaryMax: `Tasting summary must be ${TASTING_SUMMARY_MAX} characters or fewer.`,
  sortOrder: `Enter a whole number between 0 and ${SORT_ORDER_MAX}.`,
} as const;

// --- Form model --------------------------------------------------------------

export interface ProductFormState {
  categoryId: string;
  name: string;
  subtitle: string;
  slug: string;
  sku: string;
  tagline: string;
  description: string;
  /** Dollars as typed, e.g. "18.99". Converted to cents from the string. */
  price: string;
  stock: string;
  weightGrams: string;
  roastLevel: RoastLevel | "";
  grind: Grind | "";
  process: string;
  varietal: string;
  origin: string;
  altitudeFt: string;
  /** One tasting note per line. */
  tastingNotes: string;
  tastingSummary: string;
  isActive: boolean;
  isFeatured: boolean;
  sortOrder: string;
}

export function createBlankProductForm(): ProductFormState {
  return {
    categoryId: "",
    name: "",
    subtitle: "",
    slug: "",
    sku: "",
    tagline: "",
    description: "",
    price: "",
    stock: "0",
    weightGrams: "",
    roastLevel: "",
    grind: "",
    process: "",
    varietal: "",
    origin: "",
    altitudeFt: "",
    tastingNotes: "",
    tastingSummary: "",
    isActive: false,
    isFeatured: false,
    sortOrder: "0",
  };
}

/** Formats integer cents as a dollar input using integer arithmetic only. */
export function formatPriceInput(cents: number): string {
  if (!Number.isFinite(cents)) return "";
  const rounded = Math.trunc(cents);
  const negative = rounded < 0;
  const absolute = Math.abs(rounded);
  const dollars = Math.trunc(absolute / 100);
  const remainder = absolute % 100;
  return `${negative ? "-" : ""}${dollars}.${String(remainder).padStart(2, "0")}`;
}

export type PriceParseResult =
  | { ok: true; cents: number }
  | { ok: false; error: "format" | "range" };

/**
 * Parses a typed dollar amount to integer cents from the string, never with
 * float arithmetic. Rejects more than two decimals and anything that is not
 * a plain non-negative decimal number; the range is 1..10000000 cents.
 */
export function parsePriceInput(raw: string): PriceParseResult {
  const trimmed = raw.trim();
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) return { ok: false, error: "format" };
  const whole = match[1];
  const fraction = (match[2] ?? "").padEnd(2, "0");
  const cents = Number(whole) * 100 + Number(fraction);
  if (!Number.isSafeInteger(cents)) return { ok: false, error: "range" };
  if (cents < PRICE_MIN_CENTS || cents > PRICE_MAX_CENTS) {
    return { ok: false, error: "range" };
  }
  return { ok: true, cents };
}

/** Parses a whole number within [min, max], or null when invalid. */
export function parseWholeNumber(
  raw: string,
  min: number,
  max: number,
): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < min || value > max) return null;
  return value;
}

/** Splits one-note-per-line text, trimming lines and dropping blank ones. */
export function parseTastingNotesInput(raw: string): string[] | null {
  const notes = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
  return notes.length === 0 ? null : notes;
}

export function formatTastingNotesInput(notes: string[] | null): string {
  if (!notes || notes.length === 0) return "";
  return notes.join("\n");
}

export function formFromProduct(product: AdminProduct): ProductFormState {
  return {
    categoryId: String(product.category_id),
    name: product.name,
    subtitle: product.subtitle ?? "",
    slug: product.slug,
    sku: product.sku,
    tagline: product.tagline ?? "",
    description: product.description,
    price: formatPriceInput(product.price_cents),
    stock: String(product.stock),
    weightGrams: String(product.weight_grams),
    roastLevel: product.roast_level,
    grind: product.grind,
    process: product.process ?? "",
    varietal: product.varietal ?? "",
    origin: product.origin ?? "",
    altitudeFt:
      product.altitude_ft === null ? "" : String(product.altitude_ft),
    tastingNotes: formatTastingNotesInput(product.tasting_notes),
    tastingSummary: product.tasting_summary ?? "",
    isActive: product.is_active,
    isFeatured: product.is_featured,
    sortOrder: String(product.sort_order),
  };
}

// --- Validation --------------------------------------------------------------

export type EditorMode = "create" | "edit";

/** Client-side validation mirroring the write-field rules of §3. */
export function validateProductForm(
  form: ProductFormState,
  mode: EditorMode,
): FieldErrors {
  const errors: FieldErrors = {};

  if (parseWholeNumber(form.categoryId, 1, Number.MAX_SAFE_INTEGER) === null) {
    errors.category_id = [MESSAGES.category];
  }

  const name = form.name.trim();
  if (name === "") errors.name = [MESSAGES.nameRequired];
  else if (name.length > NAME_MAX) errors.name = [MESSAGES.nameMax];

  if (form.subtitle.trim().length > SHORT_TEXT_MAX) {
    errors.subtitle = [MESSAGES.subtitleMax];
  }

  const slug = form.slug.trim();
  if (slug === "") {
    if (mode === "edit") errors.slug = [MESSAGES.slugFormat];
  } else if (slug.length > SLUG_MAX) {
    errors.slug = [MESSAGES.slugMax];
  } else if (!SLUG_PATTERN.test(slug)) {
    errors.slug = [MESSAGES.slugFormat];
  }

  const sku = form.sku.trim();
  if (sku === "") errors.sku = [MESSAGES.skuRequired];
  else if (sku.length > SKU_MAX) errors.sku = [MESSAGES.skuMax];

  if (form.tagline.trim().length > SHORT_TEXT_MAX) {
    errors.tagline = [MESSAGES.taglineMax];
  }

  const description = form.description.trim();
  if (description === "") {
    errors.description = [MESSAGES.descriptionRequired];
  } else if (description.length > DESCRIPTION_MAX) {
    errors.description = [MESSAGES.descriptionMax];
  }

  const price = parsePriceInput(form.price);
  if (!price.ok) {
    errors.price_cents = [
      price.error === "format" ? MESSAGES.priceFormat : MESSAGES.priceRange,
    ];
  }

  if (parseWholeNumber(form.stock, 0, STOCK_MAX) === null) {
    errors.stock = [MESSAGES.stock];
  }

  if (parseWholeNumber(form.weightGrams, WEIGHT_MIN, WEIGHT_MAX) === null) {
    errors.weight_grams = [MESSAGES.weight];
  }

  if (
    form.roastLevel !== "light" &&
    form.roastLevel !== "medium" &&
    form.roastLevel !== "dark"
  ) {
    errors.roast_level = [MESSAGES.roast];
  }

  if (form.grind !== "ground" && form.grind !== "whole_bean") {
    errors.grind = [MESSAGES.grind];
  }

  if (form.process.trim().length > SHORT_TEXT_MAX) {
    errors.process = [MESSAGES.processMax];
  }
  if (form.varietal.trim().length > SHORT_TEXT_MAX) {
    errors.varietal = [MESSAGES.varietalMax];
  }
  if (form.origin.trim().length > SHORT_TEXT_MAX) {
    errors.origin = [MESSAGES.originMax];
  }

  if (
    form.altitudeFt.trim() !== "" &&
    parseWholeNumber(form.altitudeFt, 0, ALTITUDE_MAX) === null
  ) {
    errors.altitude_ft = [MESSAGES.altitude];
  }

  const notes = parseTastingNotesInput(form.tastingNotes);
  if (notes !== null) {
    const noteErrors: string[] = [];
    if (notes.length > TASTING_NOTES_MAX) {
      noteErrors.push(MESSAGES.tastingNotesCount);
    }
    if (notes.some((note) => note.length > TASTING_NOTE_MAX)) {
      noteErrors.push(MESSAGES.tastingNotesLength);
    }
    if (noteErrors.length > 0) errors.tasting_notes = noteErrors;
  }

  if (form.tastingSummary.trim().length > TASTING_SUMMARY_MAX) {
    errors.tasting_summary = [MESSAGES.tastingSummaryMax];
  }

  if (parseWholeNumber(form.sortOrder, 0, SORT_ORDER_MAX) === null) {
    errors.sort_order = [MESSAGES.sortOrder];
  }

  return errors;
}

// --- Payload builders --------------------------------------------------------

function trimmedOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * Builds the full create payload. Read-only fields (currency, is_visible,
 * images, updated_at, id) are never included. A blank slug is omitted so the
 * server generates it from the name.
 */
export function buildCreatePayload(
  form: ProductFormState,
): AdminProductCreatePayload {
  const price = parsePriceInput(form.price);
  const altitude =
    form.altitudeFt.trim() === ""
      ? null
      : parseWholeNumber(form.altitudeFt, 0, ALTITUDE_MAX);

  const payload: AdminProductCreatePayload = {
    category_id: parseWholeNumber(
      form.categoryId,
      1,
      Number.MAX_SAFE_INTEGER,
    ) ?? 0,
    name: form.name.trim(),
    subtitle: trimmedOrNull(form.subtitle),
    sku: form.sku.trim(),
    tagline: trimmedOrNull(form.tagline),
    description: form.description.trim(),
    price_cents: price.ok ? price.cents : 0,
    stock: parseWholeNumber(form.stock, 0, STOCK_MAX) ?? 0,
    weight_grams:
      parseWholeNumber(form.weightGrams, WEIGHT_MIN, WEIGHT_MAX) ?? 0,
    roast_level: form.roastLevel as RoastLevel,
    grind: form.grind as Grind,
    process: trimmedOrNull(form.process),
    varietal: trimmedOrNull(form.varietal),
    origin: trimmedOrNull(form.origin),
    altitude_ft: altitude,
    tasting_notes: parseTastingNotesInput(form.tastingNotes),
    tasting_summary: trimmedOrNull(form.tastingSummary),
    is_active: form.isActive,
    is_featured: form.isFeatured,
    sort_order: parseWholeNumber(form.sortOrder, 0, SORT_ORDER_MAX) ?? 0,
  };

  const slug = form.slug.trim();
  if (slug !== "") payload.slug = slug;
  return payload;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => item === b[index]);
  }
  return a === b;
}

/**
 * Builds the PATCH payload with only the fields whose normalized value differs
 * from the loaded product, so saving one field never overwrites another
 * changed elsewhere.
 */
export function buildUpdatePayload(
  form: ProductFormState,
  baseline: AdminProduct,
): AdminProductUpdatePayload {
  const next = buildCreatePayload(form);
  const current = buildCreatePayload(formFromProduct(baseline));
  const changed = {} as Record<string, unknown>;
  for (const key of Object.keys(next) as (keyof AdminProductCreatePayload)[]) {
    if (!sameValue(next[key], current[key])) {
      changed[key] = next[key];
    }
  }
  return changed as AdminProductUpdatePayload;
}

/**
 * A product is advertised on Home only when it is featured and publicly
 * visible. `isVisible` is the loaded/saved server value (null for a new
 * product); inactive products are never publicly visible.
 */
export function isFeaturedButHidden(
  isFeatured: boolean,
  isActive: boolean,
  isVisible: boolean | null,
): boolean {
  if (!isFeatured) return false;
  if (!isActive) return true;
  return isVisible === false;
}

// --- Server errors -----------------------------------------------------------

const WRITE_FIELDS = new Set<string>([
  "category_id",
  "name",
  "subtitle",
  "slug",
  "sku",
  "tagline",
  "description",
  "price_cents",
  "stock",
  "weight_grams",
  "roast_level",
  "grind",
  "process",
  "varietal",
  "origin",
  "altitude_ft",
  "tasting_notes",
  "tasting_summary",
  "is_active",
  "is_featured",
  "sort_order",
]);

/**
 * Splits a server `errors` object into inline field errors (known write
 * fields and nested `tasting_notes.<index>` keys) and general messages that
 * have no field to sit next to.
 */
export function partitionProductServerErrors(errors: FieldErrors): {
  fields: FieldErrors;
  general: string[];
} {
  const fields: FieldErrors = {};
  const general: string[] = [];
  for (const [key, messages] of Object.entries(errors)) {
    if (WRITE_FIELDS.has(key)) {
      fields[key] = [...(fields[key] ?? []), ...messages];
    } else if (/^tasting_notes\.\d+$/.test(key)) {
      fields.tasting_notes = [...(fields.tasting_notes ?? []), ...messages];
    } else {
      general.push(...messages);
    }
  }
  return { fields, general };
}
