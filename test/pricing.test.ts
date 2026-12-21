import { describe, expect, it } from "vitest";
import { db, resetDb } from "../src/db";
import { computeTotals, isPriceLockActive, lastSinglePenDispatch } from "../src/lib/pricing";
import type { Order } from "../src/types";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2027-01-20T10:00:00Z");

describe("isPriceLockActive", () => {
  it("is off when there was no previous single pen", () => {
    expect(isPriceLockActive(null, now)).toBe(false);
  });
  it("is on 24 days after dispatch", () => {
    expect(isPriceLockActive(new Date(now.getTime() - 24 * DAY), now)).toBe(true);
  });
  it("is off 25 days and 1 hour after dispatch", () => {
    const dispatched = new Date(now.getTime() - 25 * DAY - 60 * 60 * 1000);
    expect(isPriceLockActive(dispatched, now)).toBe(false);
  });
  // Bug 1: whole-day rounding kept the lock open until almost 26 days
  it("is still on 1 minute before 25 days", () => {
    expect(isPriceLockActive(new Date(now.getTime() - 25 * DAY + 60_000), now)).toBe(true);
  });
  it("is off at exactly 25 days", () => {
    expect(isPriceLockActive(new Date(now.getTime() - 25 * DAY), now)).toBe(false);
  });
  it("is off 25 days and 23 hours after dispatch", () => {
    expect(isPriceLockActive(new Date(now.getTime() - 25 * DAY - 23 * 60 * 60 * 1000), now)).toBe(false);
  });
});

describe("computeTotals", () => {
  resetDb();

  it("adds delivery to a zero-VAT order", () => {
    const t = computeTotals(
      [{ productId: 1, quantity: 1, unitPrice: "109.00" }],
      db.products,
      "4.99",
    );
    expect(t).toEqual({
      subtotal: "109.00",
      vat: "0.00",
      delivery: "4.99",
      total: "113.99",
    });
  });

  it("works out the VAT included in a 20% item", () => {
    const t = computeTotals(
      [{ productId: 3, quantity: 1, unitPrice: "12.00" }],
      db.products,
      "4.99",
    );
    expect(t.vat).toBe("2.00");
    expect(t.total).toBe("16.99");
  });
});

// Bug 2: returned the first (oldest) matching dispatch, not the latest
describe("lastSinglePenDispatch", () => {
  const order = (id: number, productId: number, dispatchedAt: Date | null): Order => ({
    id, userId: "u_alice", status: dispatchedAt ? "dispatched" : "paid",
    lines: [{ productId, quantity: 1, unitPrice: "149.00" }],
    subtotal: "149.00", vat: "0.00", delivery: "4.99", total: "153.99",
    createdAt: new Date(0), dispatchedAt, paymentId: "p",
  });

  it("returns the most recent single-pen dispatch", () => {
    resetDb();
    const older = new Date("2026-11-01T10:00:00Z");
    const newer = new Date("2027-01-10T10:00:00Z");
    expect(lastSinglePenDispatch([order(1, 1, older), order(2, 1, newer)], db.products)).toEqual(newer);
  });

  it("ignores non-pen orders and orders not yet dispatched", () => {
    resetDb();
    const penDate = new Date("2026-11-01T10:00:00Z");
    const orders = [
      order(1, 1, penDate),
      order(2, 3, new Date("2027-01-10T10:00:00Z")), // vitamin D, not a pen
      order(3, 1, null), // pen, but not dispatched yet
    ];
    expect(lastSinglePenDispatch(orders, db.products)).toEqual(penDate);
  });

  it("returns null when nothing has been dispatched", () => {
    resetDb();
    expect(lastSinglePenDispatch([order(1, 1, null)], db.products)).toBeNull();
  });
});

// Bug 3: VAT was worked out as if it were added on top of the price
describe("computeTotals VAT (prices include VAT)", () => {
  it("VAT inside two 20% items is 4.00, not 4.80", () => {
    resetDb();
    const t = computeTotals([{ productId: 3, quantity: 2, unitPrice: "12.00" }], db.products, "4.99");
    expect(t.vat).toBe("4.00");
  });
  it("mixed basket: only the 20% item has VAT", () => {
    resetDb();
    const t = computeTotals(
      [
        { productId: 1, quantity: 1, unitPrice: "149.00" }, // pen, 0% VAT
        { productId: 4, quantity: 1, unitPrice: "3.50" }, // sharps bin, 20% VAT
      ],
      db.products,
      "4.99",
    );
    expect(t.vat).toBe("0.58"); // 3.50 / 6 = 0.583...
  });
});

// Bug 4: total joined subtotal and delivery as text, and wasn't 2 decimals
describe("computeTotals total", () => {
  it("adds delivery as a number to a two-item order", () => {
    resetDb();
    const t = computeTotals([{ productId: 3, quantity: 2, unitPrice: "12.00" }], db.products, "4.99");
    expect(t.total).toBe("28.99");
  });
  it("always gives the total with 2 decimals", () => {
    resetDb();
    const t = computeTotals([{ productId: 4, quantity: 2, unitPrice: "3.50" }], db.products, "5.00");
    expect(t.total).toBe("12.00");
  });
});
