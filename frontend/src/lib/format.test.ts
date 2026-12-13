import { describe, expect, it } from "vitest";
import { dateTime, fullName, kes } from "./format";

describe("format", () => {
  it("shows whole shillings without cents and keeps cents when present", () => {
    expect(kes("380")).toBe("KSh 380");
    expect(kes(1180175)).toBe("KSh 1,180,175");
    expect(kes("19.5")).toBe("KSh 19.50");
  });
  it("does not print NaN for missing amounts", () => {
    expect(kes(null)).toBe("KSh –");
    expect(kes("abc")).toBe("KSh –");
  });
  it("renders times in Nairobi, not the server's zone", () => {
    expect(dateTime("2026-12-11T06:11:00Z")).toContain("9:11");
  });
  it("falls back to the username when there is no name", () => {
    expect(fullName({ first_name: "", last_name: "", username: "owner" })).toBe("owner");
    expect(fullName({ first_name: "Amina", last_name: "Wanjiru", username: "a" })).toBe("Amina Wanjiru");
  });
});
