import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../lib/api";
import {
  addGuestItem,
  clearGuestCart,
  correctGuestItems,
  GUEST_CART_KEY,
  parseGuestCart,
  readGuestCart,
  removeGuestItem,
  setGuestItemQuantity,
  writeGuestCart,
  type GuestCartResult,
} from "./guestCartStorage";
import { makeCart, makeLine } from "./testCart";

function stored(value: unknown) {
  localStorage.setItem(GUEST_CART_KEY, JSON.stringify(value));
}

function itemsOf(result: GuestCartResult) {
  if (!result.ok) throw new Error(`expected ok, got ${result.error.message}`);
  return result.items;
}

function errorOf(result: GuestCartResult): ApiError {
  if (result.ok) throw new Error("expected an error");
  return result.error;
}

function many(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    product_id: i + 1,
    quantity: 1,
  }));
}

beforeEach(() => {
  localStorage.clear();
  clearGuestCart();
});

afterEach(() => {
  vi.restoreAllMocks();
  clearGuestCart();
  localStorage.clear();
});

describe("reading the guest cart", () => {
  it("is empty when nothing is stored", () => {
    expect(readGuestCart()).toEqual([]);
  });

  it("reads a valid version 1 value", () => {
    stored({
      version: 1,
      items: [
        { product_id: 2, quantity: 3 },
        { product_id: 7, quantity: 1 },
      ],
    });

    expect(readGuestCart()).toEqual([
      { product_id: 2, quantity: 3 },
      { product_id: 7, quantity: 1 },
    ]);
  });

  it.each([
    ["corrupt JSON", "{not json"],
    ["a non-object", JSON.stringify("items")],
    ["a wrong version", JSON.stringify({ version: 2, items: [] })],
    [
      "a missing version",
      JSON.stringify({ items: [{ product_id: 1, quantity: 1 }] }),
    ],
    ["items that are not an array", JSON.stringify({ version: 1, items: {} })],
    [
      "a non-integer quantity",
      JSON.stringify({ version: 1, items: [{ product_id: 1, quantity: 1.5 }] }),
    ],
    [
      "a zero quantity",
      JSON.stringify({ version: 1, items: [{ product_id: 1, quantity: 0 }] }),
    ],
    [
      "a quantity above 999",
      JSON.stringify({
        version: 1,
        items: [{ product_id: 1, quantity: 1000 }],
      }),
    ],
    [
      "a string product id",
      JSON.stringify({ version: 1, items: [{ product_id: "1", quantity: 1 }] }),
    ],
    [
      "a zero product id",
      JSON.stringify({ version: 1, items: [{ product_id: 0, quantity: 1 }] }),
    ],
    [
      "duplicate product ids",
      JSON.stringify({
        version: 1,
        items: [
          { product_id: 1, quantity: 1 },
          { product_id: 1, quantity: 2 },
        ],
      }),
    ],
    ["more than 50 lines", JSON.stringify({ version: 1, items: many(51) })],
  ])("treats %s as an empty cart without throwing", (_label, raw) => {
    localStorage.setItem(GUEST_CART_KEY, raw);

    expect(readGuestCart()).toEqual([]);
    expect(parseGuestCart(raw)).toEqual([]);
  });

  it("parses null as an empty cart", () => {
    expect(parseGuestCart(null)).toEqual([]);
  });
});

describe("writing the guest cart", () => {
  it("stores only ids and quantities under paradise-cart-v1", () => {
    writeGuestCart([{ product_id: 2, quantity: 3 }]);

    expect(JSON.parse(localStorage.getItem(GUEST_CART_KEY)!)).toEqual({
      version: 1,
      items: [{ product_id: 2, quantity: 3 }],
    });
  });

  it("removes the key when the cart is empty", () => {
    writeGuestCart([{ product_id: 2, quantity: 3 }]);

    writeGuestCart([]);

    expect(localStorage.getItem(GUEST_CART_KEY)).toBeNull();
  });

  it("enforces the limits: 50 lines, quantities 1–999, distinct ids", () => {
    const result = writeGuestCart([
      { product_id: 1, quantity: 5000 },
      { product_id: 1, quantity: 2 },
      { product_id: 2, quantity: 0 },
      ...many(60).map((item) => ({ ...item, product_id: item.product_id + 2 })),
    ]);

    expect(result).toHaveLength(50);
    expect(result[0]).toEqual({ product_id: 1, quantity: 999 });
    expect(result.some((item) => item.product_id === 2)).toBe(false);
    expect(readGuestCart()).toEqual(result);
  });

  it("clearGuestCart empties it", () => {
    writeGuestCart([{ product_id: 2, quantity: 3 }]);

    clearGuestCart();

    expect(readGuestCart()).toEqual([]);
    expect(localStorage.getItem(GUEST_CART_KEY)).toBeNull();
  });
});

describe("when storage is unavailable", () => {
  it("keeps the cart in memory when writes fail (storage full)", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });

    expect(() =>
      writeGuestCart([{ product_id: 2, quantity: 3 }]),
    ).not.toThrow();
    expect(readGuestCart()).toEqual([{ product_id: 2, quantity: 3 }]);
  });

  it("keeps the cart in memory when every access throws", () => {
    for (const method of ["getItem", "setItem", "removeItem"] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new DOMException("Access denied", "SecurityError");
      });
    }

    expect(readGuestCart()).toEqual([]);
    expect(() =>
      writeGuestCart([{ product_id: 4, quantity: 1 }]),
    ).not.toThrow();
    expect(readGuestCart()).toEqual([{ product_id: 4, quantity: 1 }]);
    expect(() => clearGuestCart()).not.toThrow();
    expect(readGuestCart()).toEqual([]);
  });

  it("goes back to storage once a write succeeds again", () => {
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementationOnce(() => {
        throw new DOMException("Quota exceeded", "QuotaExceededError");
      });
    writeGuestCart([{ product_id: 2, quantity: 3 }]);
    setItem.mockRestore();

    writeGuestCart([{ product_id: 5, quantity: 1 }]);
    stored({ version: 1, items: [{ product_id: 6, quantity: 2 }] });

    expect(readGuestCart()).toEqual([{ product_id: 6, quantity: 2 }]);
  });
});

describe("guest cart updates", () => {
  it("adds a new line and increments an existing one", () => {
    const first = itemsOf(addGuestItem([], 2));
    const second = itemsOf(addGuestItem(first, 2, 3));
    const third = itemsOf(addGuestItem(second, 7, 2));

    expect(first).toEqual([{ product_id: 2, quantity: 1 }]);
    expect(third).toEqual([
      { product_id: 2, quantity: 4 },
      { product_id: 7, quantity: 2 },
    ]);
  });

  it("caps an added quantity at 999", () => {
    expect(
      itemsOf(addGuestItem([{ product_id: 2, quantity: 998 }], 2, 5)),
    ).toEqual([{ product_id: 2, quantity: 999 }]);
  });

  it.each([0, -1, 1000, 1.5, Number.NaN])(
    "rejects adding a quantity of %s",
    (quantity) => {
      const error = errorOf(addGuestItem([], 2, quantity));

      expect(error).toBeInstanceOf(ApiError);
      expect(error.status).toBe(422);
      expect(error.message).toBe(
        "Quantity must be a whole number between 1 and 999.",
      );
    },
  );

  it("rejects a 51st product but still increments an existing line", () => {
    const full = many(50);

    const error = errorOf(addGuestItem(full, 51));
    expect(error).toMatchObject({
      status: 422,
      message: "Your cart can hold up to 50 different products.",
    });
    expect(itemsOf(addGuestItem(full, 1))[0]).toEqual({
      product_id: 1,
      quantity: 2,
    });
  });

  it("sets a quantity, and 0 removes the line", () => {
    const items = [
      { product_id: 2, quantity: 1 },
      { product_id: 7, quantity: 1 },
    ];

    expect(itemsOf(setGuestItemQuantity(items, 2, 5))).toEqual([
      { product_id: 2, quantity: 5 },
      { product_id: 7, quantity: 1 },
    ]);
    expect(itemsOf(setGuestItemQuantity(items, 2, 0))).toEqual([
      { product_id: 7, quantity: 1 },
    ]);
  });

  it.each([-1, 1000, 2.5])("rejects setting a quantity of %s", (quantity) => {
    expect(errorOf(setGuestItemQuantity([], 2, quantity)).message).toBe(
      "Quantity must be a whole number between 0 and 999.",
    );
  });

  it("removes a line, and removing a missing line changes nothing", () => {
    const items = [{ product_id: 2, quantity: 1 }];

    expect(removeGuestItem(items, 2)).toEqual([]);
    expect(removeGuestItem(items, 9)).toEqual(items);
  });
});

describe("correctGuestItems", () => {
  it("lowers quantities the quote clamped and keeps out-of-stock and unavailable lines", () => {
    const items = [
      { product_id: 2, quantity: 5 },
      { product_id: 3, quantity: 1 },
      { product_id: 4, quantity: 2 },
      { product_id: 5, quantity: 3 },
    ];
    const cart = makeCart([
      makeLine(2, 2, "quantity_adjusted", 5),
      makeLine(3, 1),
      makeLine(4, 0, "out_of_stock", 2),
      makeLine(5, 0, "unavailable", 3),
    ]);

    expect(correctGuestItems(items, cart)).toEqual([
      { product_id: 2, quantity: 2 },
      { product_id: 3, quantity: 1 },
      { product_id: 4, quantity: 2 },
      { product_id: 5, quantity: 3 },
    ]);
  });

  it("returns the same array when nothing needs correcting", () => {
    const items = [{ product_id: 3, quantity: 1 }];

    expect(correctGuestItems(items, makeCart([makeLine(3, 1)]))).toBe(items);
  });
});
