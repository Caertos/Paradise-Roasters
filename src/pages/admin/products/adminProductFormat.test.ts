import { describe, expect, it } from "vitest";
import {
  formatPriceCents,
  parseStockInput,
  stockMarkerLabel,
} from "./adminProductFormat";

describe("formatPriceCents", () => {
  it("formats integer cents as USD without float arithmetic", () => {
    expect(formatPriceCents(1899)).toBe("$18.99");
    expect(formatPriceCents(125)).toBe("$1.25");
    expect(formatPriceCents(1)).toBe("$0.01");
    expect(formatPriceCents(100)).toBe("$1.00");
    expect(formatPriceCents(1000)).toBe("$10.00");
    expect(formatPriceCents(10000000)).toBe("$100,000.00");
  });
});

describe("parseStockInput", () => {
  it("accepts integers from 0 to 1000000", () => {
    expect(parseStockInput("0")).toBe(0);
    expect(parseStockInput(" 25 ")).toBe(25);
    expect(parseStockInput("1000000")).toBe(1000000);
  });

  it("rejects blanks, fractions, negatives and out-of-range values", () => {
    for (const raw of ["", " ", "-1", "1.5", "1e3", "abc", "1000001", "+5"]) {
      expect(parseStockInput(raw)).toBeNull();
    }
  });
});

describe("stockMarkerLabel", () => {
  it("marks out of stock at 0 and low stock from 1 to 5", () => {
    expect(stockMarkerLabel(0)).toBe("Out of stock");
    expect(stockMarkerLabel(1)).toBe("Low stock");
    expect(stockMarkerLabel(5)).toBe("Low stock");
    expect(stockMarkerLabel(6)).toBeNull();
    expect(stockMarkerLabel(12)).toBeNull();
  });
});
