import { describe, expect, it } from "vitest";
import type { AdminProduct } from "../../../lib/productAdminApi";
import {
  buildCreatePayload,
  buildUpdatePayload,
  createBlankProductForm,
  formFromProduct,
  formatPriceInput,
  isFeaturedButHidden,
  parsePriceInput,
  parseTastingNotesInput,
  partitionProductServerErrors,
  validateProductForm,
  type ProductFormState,
} from "./adminProductEditorModel";

const product: AdminProduct = {
  id: 5,
  category_id: 2,
  name: "Ethiopia Yirgacheffe",
  subtitle: "Bright and floral",
  slug: "ethiopia-yirgacheffe",
  sku: "ETH-YIR",
  tagline: "A morning favorite",
  description: "A bright washed coffee.",
  price_cents: 1899,
  currency: "USD",
  stock: 12,
  weight_grams: 340,
  roast_level: "light",
  grind: "whole_bean",
  process: "Washed",
  varietal: "Heirloom",
  origin: "Ethiopia",
  altitude_ft: 1900,
  tasting_notes: ["Jasmine", "Blueberry"],
  tasting_summary: "Floral and juicy.",
  is_active: true,
  is_featured: true,
  sort_order: 3,
  is_visible: true,
  images: [],
  updated_at: "2026-12-01T10:00:00Z",
};

function filledCreateForm(): ProductFormState {
  return {
    ...createBlankProductForm(),
    categoryId: "1",
    name: "Kenya AA",
    sku: "KEN-AA",
    description: "A bright coffee.",
    price: "18.99",
    weightGrams: "340",
    roastLevel: "medium",
    grind: "ground",
  };
}

describe("formatPriceInput", () => {
  it("formats integer cents as a dollar input using integer arithmetic", () => {
    expect(formatPriceInput(1899)).toBe("18.99");
    expect(formatPriceInput(2000)).toBe("20.00");
    expect(formatPriceInput(125)).toBe("1.25");
    expect(formatPriceInput(1)).toBe("0.01");
    expect(formatPriceInput(10000000)).toBe("100000.00");
  });
});

describe("parsePriceInput", () => {
  it("converts dollar strings to cents from the string, not floats", () => {
    expect(parsePriceInput("18.99")).toEqual({ ok: true, cents: 1899 });
    expect(parsePriceInput("20")).toEqual({ ok: true, cents: 2000 });
    expect(parsePriceInput("20.5")).toEqual({ ok: true, cents: 2050 });
    expect(parsePriceInput(" 7.05 ")).toEqual({ ok: true, cents: 705 });
    expect(parsePriceInput("0.01")).toEqual({ ok: true, cents: 1 });
    expect(parsePriceInput("100000")).toEqual({ ok: true, cents: 10000000 });
    expect(parsePriceInput("100000.00")).toEqual({ ok: true, cents: 10000000 });
  });

  it("rejects more than two decimals and non-decimal formats", () => {
    for (const raw of [
      "18.999",
      "",
      " ",
      "abc",
      "-1",
      "+5",
      "1e3",
      ".5",
      "20.",
      "1,000",
      "$18.99",
    ]) {
      expect(parsePriceInput(raw)).toEqual({ ok: false, error: "format" });
    }
  });

  it("rejects zero and values outside 1..10000000 cents", () => {
    expect(parsePriceInput("0")).toEqual({ ok: false, error: "range" });
    expect(parsePriceInput("0.00")).toEqual({ ok: false, error: "range" });
    expect(parsePriceInput("100000.01")).toEqual({ ok: false, error: "range" });
    expect(parsePriceInput("99999999999999999999")).toEqual({
      ok: false,
      error: "range",
    });
  });
});

describe("parseTastingNotesInput", () => {
  it("splits lines, trims them and drops blank lines", () => {
    expect(parseTastingNotesInput("Jasmine\n\n Blueberry \n")).toEqual([
      "Jasmine",
      "Blueberry",
    ]);
    expect(parseTastingNotesInput("  Cocoa  ")).toEqual(["Cocoa"]);
  });

  it("returns null when no non-empty line is present", () => {
    expect(parseTastingNotesInput("")).toBeNull();
    expect(parseTastingNotesInput(" \n \r\n ")).toBeNull();
  });
});

describe("createBlankProductForm", () => {
  it("uses the server defaults for stock, sort order and flags", () => {
    expect(createBlankProductForm()).toEqual({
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
    });
  });
});

describe("formFromProduct", () => {
  it("fills every field, formatting cents and notes for the inputs", () => {
    expect(formFromProduct(product)).toEqual({
      categoryId: "2",
      name: "Ethiopia Yirgacheffe",
      subtitle: "Bright and floral",
      slug: "ethiopia-yirgacheffe",
      sku: "ETH-YIR",
      tagline: "A morning favorite",
      description: "A bright washed coffee.",
      price: "18.99",
      stock: "12",
      weightGrams: "340",
      roastLevel: "light",
      grind: "whole_bean",
      process: "Washed",
      varietal: "Heirloom",
      origin: "Ethiopia",
      altitudeFt: "1900",
      tastingNotes: "Jasmine\nBlueberry",
      tastingSummary: "Floral and juicy.",
      isActive: true,
      isFeatured: true,
      sortOrder: "3",
    });
  });

  it("maps nullable fields to empty strings", () => {
    const form = formFromProduct({
      ...product,
      subtitle: null,
      tagline: null,
      process: null,
      varietal: null,
      origin: null,
      altitude_ft: null,
      tasting_notes: null,
      tasting_summary: null,
      stock: 0,
      sort_order: 0,
      is_active: false,
      is_featured: false,
    });
    expect(form.subtitle).toBe("");
    expect(form.tagline).toBe("");
    expect(form.process).toBe("");
    expect(form.varietal).toBe("");
    expect(form.origin).toBe("");
    expect(form.altitudeFt).toBe("");
    expect(form.tastingNotes).toBe("");
    expect(form.tastingSummary).toBe("");
    expect(form.stock).toBe("0");
    expect(form.sortOrder).toBe("0");
    expect(form.isActive).toBe(false);
    expect(form.isFeatured).toBe(false);
  });
});

describe("buildCreatePayload", () => {
  it("builds the full write payload from every form field", () => {
    const payload = buildCreatePayload(formFromProduct(product));
    expect(payload).toEqual({
      category_id: 2,
      name: "Ethiopia Yirgacheffe",
      subtitle: "Bright and floral",
      slug: "ethiopia-yirgacheffe",
      sku: "ETH-YIR",
      tagline: "A morning favorite",
      description: "A bright washed coffee.",
      price_cents: 1899,
      stock: 12,
      weight_grams: 340,
      roast_level: "light",
      grind: "whole_bean",
      process: "Washed",
      varietal: "Heirloom",
      origin: "Ethiopia",
      altitude_ft: 1900,
      tasting_notes: ["Jasmine", "Blueberry"],
      tasting_summary: "Floral and juicy.",
      is_active: true,
      is_featured: true,
      sort_order: 3,
    });
    expect(payload).not.toHaveProperty("id");
    expect(payload).not.toHaveProperty("currency");
    expect(payload).not.toHaveProperty("is_visible");
    expect(payload).not.toHaveProperty("images");
    expect(payload).not.toHaveProperty("updated_at");
  });

  it("trims strings, turns blank optionals into null and omits a blank create slug", () => {
    const payload = buildCreatePayload({
      ...createBlankProductForm(),
      categoryId: "1",
      name: "  Kenya AA ",
      sku: " KEN-AA ",
      description: "  A coffee.  ",
      price: "20.5",
      weightGrams: "340",
      roastLevel: "medium",
      grind: "ground",
      subtitle: "   ",
      slug: "  ",
      process: " ",
      tastingNotes: " \n ",
    });
    expect(payload).toEqual({
      category_id: 1,
      name: "Kenya AA",
      subtitle: null,
      sku: "KEN-AA",
      tagline: null,
      description: "A coffee.",
      price_cents: 2050,
      stock: 0,
      weight_grams: 340,
      roast_level: "medium",
      grind: "ground",
      process: null,
      varietal: null,
      origin: null,
      altitude_ft: null,
      tasting_notes: null,
      tasting_summary: null,
      is_active: false,
      is_featured: false,
      sort_order: 0,
    });
    expect(payload).not.toHaveProperty("slug");
  });
});

describe("buildUpdatePayload", () => {
  it("sends nothing when the form matches the loaded product", () => {
    expect(buildUpdatePayload(formFromProduct(product), product)).toEqual({});
  });

  it("ignores whitespace-only differences and sends only changed fields", () => {
    const form = formFromProduct(product);
    expect(
      buildUpdatePayload({ ...form, name: "  Ethiopia Yirgacheffe  " }, product),
    ).toEqual({});
    expect(
      buildUpdatePayload(
        {
          ...form,
          name: "New name",
          price: "18.99",
          tastingNotes: "Jasmine\n\nBlueberry\n",
        },
        product,
      ),
    ).toEqual({ name: "New name" });
  });

  it("normalizes changed values and compares price in cents", () => {
    const form = formFromProduct(product);
    expect(
      buildUpdatePayload(
        {
          ...form,
          subtitle: "   ",
          price: "20",
          stock: "30",
          isFeatured: false,
          altitudeFt: "",
          tastingNotes: "Jasmine\nBlueberry\nCocoa",
        },
        product,
      ),
    ).toEqual({
      subtitle: null,
      price_cents: 2000,
      stock: 30,
      altitude_ft: null,
      tasting_notes: ["Jasmine", "Blueberry", "Cocoa"],
      is_featured: false,
    });
  });
});

describe("validateProductForm", () => {
  it("accepts a complete create form", () => {
    expect(validateProductForm(filledCreateForm(), "create")).toEqual({});
  });

  it("requires the required create fields", () => {
    const errors = validateProductForm(createBlankProductForm(), "create");
    expect(Object.keys(errors).sort()).toEqual(
      [
        "category_id",
        "name",
        "sku",
        "description",
        "price_cents",
        "weight_grams",
        "roast_level",
        "grind",
      ].sort(),
    );
    expect(errors.category_id).toEqual(["Choose a category."]);
    expect(errors.name).toEqual(["Name is required."]);
    expect(errors.sku).toEqual(["SKU is required."]);
    expect(errors.description).toEqual(["Description is required."]);
    expect(errors.price_cents).toEqual([
      "Enter a price in dollars with at most two decimals.",
    ]);
    expect(errors.weight_grams).toEqual([
      "Enter a whole number between 1 and 65535.",
    ]);
    expect(errors.roast_level).toEqual(["Choose a roast level."]);
    expect(errors.grind).toEqual(["Choose a grind."]);
  });

  it("rejects malformed and out-of-range write fields", () => {
    const base = filledCreateForm();
    const errors = validateProductForm(
      {
        ...base,
        name: "a".repeat(256),
        subtitle: "a".repeat(256),
        slug: "Bad Slug!",
        sku: "a".repeat(65),
        tagline: "a".repeat(256),
        description: "a".repeat(5001),
        price: "18.999",
        stock: "-1",
        weightGrams: "0",
        process: "a".repeat(256),
        varietal: "a".repeat(256),
        origin: "a".repeat(256),
        altitudeFt: "70000",
        tastingNotes: Array.from({ length: 11 }, (_, i) => `note ${i}`).join(
          "\n",
        ),
        tastingSummary: "a".repeat(2001),
        sortOrder: "70000",
      },
      "create",
    );
    expect(errors.name).toEqual(["Name must be 255 characters or fewer."]);
    expect(errors.subtitle).toEqual(["Subtitle must be 255 characters or fewer."]);
    expect(errors.slug).toEqual([
      "Slug must use lowercase letters, numbers and single hyphens.",
    ]);
    expect(errors.sku).toEqual(["SKU must be 64 characters or fewer."]);
    expect(errors.tagline).toEqual(["Tagline must be 255 characters or fewer."]);
    expect(errors.description).toEqual([
      "Description must be 5000 characters or fewer.",
    ]);
    expect(errors.price_cents).toEqual([
      "Enter a price in dollars with at most two decimals.",
    ]);
    expect(errors.stock).toEqual([
      "Enter a whole number between 0 and 1000000.",
    ]);
    expect(errors.weight_grams).toEqual([
      "Enter a whole number between 1 and 65535.",
    ]);
    expect(errors.process).toEqual(["Process must be 255 characters or fewer."]);
    expect(errors.varietal).toEqual(["Varietal must be 255 characters or fewer."]);
    expect(errors.origin).toEqual(["Origin must be 255 characters or fewer."]);
    expect(errors.altitude_ft).toEqual([
      "Enter a whole number between 0 and 65535, or leave it empty.",
    ]);
    expect(errors.tasting_notes).toEqual(["Add at most 10 tasting notes."]);
    expect(errors.tasting_summary).toEqual([
      "Tasting summary must be 2000 characters or fewer.",
    ]);
    expect(errors.sort_order).toEqual([
      "Enter a whole number between 0 and 65535.",
    ]);
  });

  it("validates the price range, slug length and tasting-note length", () => {
    const base = filledCreateForm();
    expect(
      validateProductForm({ ...base, price: "100000.01" }, "create")
        .price_cents,
    ).toEqual(["Enter a price between $0.01 and $100,000.00."]);
    expect(
      validateProductForm({ ...base, slug: "a".repeat(201) }, "create").slug,
    ).toEqual(["Slug must be 200 characters or fewer."]);
    expect(
      validateProductForm(
        { ...base, tastingNotes: "a".repeat(61) },
        "create",
      ).tasting_notes,
    ).toEqual(["Each tasting note must be 60 characters or fewer."]);
    expect(
      validateProductForm(
        { ...base, tastingNotes: "a".repeat(60) },
        "create",
      ).tasting_notes,
    ).toBeUndefined();
    expect(
      validateProductForm(
        { ...base, altitudeFt: "65535", sortOrder: "65535", stock: "1000000" },
        "create",
      ),
    ).toEqual({});
  });

  it("rejects a blank slug on edit", () => {
    const errors = validateProductForm(
      { ...formFromProduct(product), slug: "   " },
      "edit",
    );
    expect(errors.slug).toEqual([
      "Slug must use lowercase letters, numbers and single hyphens.",
    ]);
  });
});

describe("isFeaturedButHidden", () => {
  it("is false unless the product is featured", () => {
    expect(isFeaturedButHidden(false, true, false)).toBe(false);
    expect(isFeaturedButHidden(false, false, null)).toBe(false);
  });

  it("is true when a featured product is inactive, including a new product", () => {
    expect(isFeaturedButHidden(true, false, true)).toBe(true);
    expect(isFeaturedButHidden(true, false, null)).toBe(true);
  });

  it("is true only when a featured active product is known to be hidden", () => {
    expect(isFeaturedButHidden(true, true, false)).toBe(true);
    expect(isFeaturedButHidden(true, true, true)).toBe(false);
    expect(isFeaturedButHidden(true, true, null)).toBe(false);
  });
});

describe("partitionProductServerErrors", () => {
  it("keeps known write fields inline and groups unknown keys as general", () => {
    expect(
      partitionProductServerErrors({
        name: ["The name has already been taken."],
        tasting_notes: ["The tasting notes field is invalid."],
        "tasting_notes.2": ["The tasting note field is required."],
        images: ["Too many images."],
        currency: ["The currency field is read only."],
      }),
    ).toEqual({
      fields: {
        name: ["The name has already been taken."],
        tasting_notes: [
          "The tasting notes field is invalid.",
          "The tasting note field is required.",
        ],
      },
      general: ["Too many images.", "The currency field is read only."],
    });
  });
});
