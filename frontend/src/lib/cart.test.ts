import { describe, expect, it } from "vitest";
import { addLine, cartCount, cartTotalCents, normalizeLines, setLineQty, type CartLine } from "./cart";

const soap = { id: 1, sku: "SOP", name: "Bar Soap", price: "150.00", max: 5 };

describe("cart", () => {
  it("adds a new line and merges repeats", () => {
    const once = addLine([], soap);
    const twice = addLine(once, soap, 2);
    expect(twice).toHaveLength(1);
    expect(twice[0].qty).toBe(3);
  });

  it("never lets a line exceed what is in stock", () => {
    expect(addLine(addLine([], soap, 4), soap, 4)[0].qty).toBe(5);
    expect(setLineQty(addLine([], soap), 1, 99)[0].qty).toBe(5);
  });

  it("ignores sold-out products", () => {
    expect(addLine([], { ...soap, max: 0 })).toEqual([]);
  });

  it("removes a line when the quantity drops to zero", () => {
    expect(setLineQty(addLine([], soap), 1, 0)).toEqual([]);
  });

  it("counts units and totals in cents without float noise", () => {
    const lines: CartLine[] = [
      { ...soap, qty: 3 },
      { id: 2, sku: "PEN", name: "Pen", price: "19.99", max: 50, qty: 3 },
    ];
    expect(cartCount(lines)).toBe(6);
    expect(cartTotalCents(lines)).toBe(45000 + 5997);
  });

  it("drops corrupted saved carts instead of crashing", () => {
    expect(normalizeLines("nope")).toEqual([]);
    expect(normalizeLines([null, 5, { id: "x" }, { id: 1, sku: "A", name: "A", price: "1", max: 3, qty: 9 }])).toEqual([
      { id: 1, sku: "A", name: "A", price: "1", max: 3, qty: 3 },
    ]);
  });
});
