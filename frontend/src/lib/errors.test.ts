import { describe, expect, it } from "vitest";
import { fieldErrorsFromBody, messageFromBody } from "./errors";

describe("messageFromBody", () => {
  it("prefers DRF's detail", () => {
    expect(messageFromBody({ detail: "Not found." }, "x")).toBe("Not found.");
  });
  it("flattens field errors", () => {
    expect(messageFromBody({ phone: ["Enter a valid number."], items: [{ quantity: ["Too many."] }] }, "x")).toBe("Enter a valid number. Too many.");
  });
  it("falls back when the body is empty or unknown", () => {
    expect(messageFromBody(null, "Something went wrong.")).toBe("Something went wrong.");
  });
});

describe("fieldErrorsFromBody", () => {
  it("keys messages by field and skips detail", () => {
    expect(fieldErrorsFromBody({ detail: "x", sku: ["Already used."], price: ["A", "B"] })).toEqual({ sku: "Already used.", price: "A B" });
  });
  it("returns nothing for non-objects", () => {
    expect(fieldErrorsFromBody(["a"])).toEqual({});
    expect(fieldErrorsFromBody(undefined)).toEqual({});
  });
});
