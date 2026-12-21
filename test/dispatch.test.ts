import { describe, expect, it } from "vitest";
import { nextDispatchDate } from "../src/lib/dispatch";

const XMAS = [
  "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28",
  "2026-12-31", "2027-01-01", "2027-01-02",
];

describe("nextDispatchDate (Part 2)", () => {
  it("same day when approved on a weekday morning (winter, GMT)", () => {
    expect(nextDispatchDate(new Date("2027-01-11T09:00:00Z"))).toBe("2027-01-11");
  });
  it("next day when approved in the afternoon", () => {
    expect(nextDispatchDate(new Date("2027-01-11T12:30:00Z"))).toBe("2027-01-12");
  });
  it("Friday afternoon goes out on Monday", () => {
    expect(nextDispatchDate(new Date("2027-01-15T13:00:00Z"))).toBe("2027-01-18");
  });
  it("weekend approvals go out on Monday", () => {
    expect(nextDispatchDate(new Date("2027-01-16T09:00:00Z"))).toBe("2027-01-18");
  });
  it("skips closure dates", () => {
    expect(nextDispatchDate(new Date("2026-12-22T13:00:00Z"), XMAS)).toBe("2026-12-29");
  });
  // Add your own tests below (summer time, exactly 12:00, ...).

  // Cutoff edges (winter, UK time = UTC)
  it("exactly 12:00 UK time goes out the next day", () => {
    expect(nextDispatchDate(new Date("2027-01-11T12:00:00Z"))).toBe("2027-01-12");
  });
  it("11:59:59 UK time still goes out the same day", () => {
    expect(nextDispatchDate(new Date("2027-01-11T11:59:59Z"))).toBe("2027-01-11");
  });

  // Summer time (BST = UTC+1)
  it("summer: 11:00 UTC is 12:00 BST, so next day", () => {
    expect(nextDispatchDate(new Date("2027-07-12T11:00:00Z"))).toBe("2027-07-13");
  });
  it("summer: 10:59 UTC is 11:59 BST, so same day", () => {
    expect(nextDispatchDate(new Date("2027-07-12T10:59:00Z"))).toBe("2027-07-12");
  });
  it("summer: 23:30 UTC on Sunday is already Monday 00:30 in the UK", () => {
    expect(nextDispatchDate(new Date("2027-07-11T23:30:00Z"))).toBe("2027-07-12");
  });
  it("Monday after the clocks go forward (28 Mar 2027) uses BST", () => {
    expect(nextDispatchDate(new Date("2027-03-29T11:30:00Z"))).toBe("2027-03-30");
  });
  it("Monday after the clocks go back (31 Oct 2027) uses GMT", () => {
    expect(nextDispatchDate(new Date("2027-11-01T11:30:00Z"))).toBe("2027-11-01");
  });

  // Closures
  it("a morning approval on a closed weekday waits for the next open day", () => {
    expect(nextDispatchDate(new Date("2026-12-24T09:00:00Z"), XMAS)).toBe("2026-12-29");
  });
  it("a closure followed by a weekend skips both", () => {
    expect(nextDispatchDate(new Date("2026-12-30T13:00:00Z"), XMAS)).toBe("2027-01-04");
  });
  it("a closure on Monday pushes a Friday-afternoon order to Tuesday", () => {
    expect(nextDispatchDate(new Date("2027-05-28T13:00:00Z"), ["2027-05-31"])).toBe("2027-06-01");
  });
  it("month and year rollover", () => {
    expect(nextDispatchDate(new Date("2027-12-31T13:00:00Z"))).toBe("2028-01-03");
  });
  it("throws on an invalid date", () => {
    expect(() => nextDispatchDate(new Date("nonsense"))).toThrow();
  });
});
