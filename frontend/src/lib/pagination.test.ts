import { describe, expect, it } from "vitest";
import { pageWindow } from "./pagination";

describe("pageWindow", () => {
  it("shows every page when there are few", () => {
    expect(pageWindow(2, 3)).toEqual([1, 2, 3]);
  });
  it("collapses distant pages into gaps", () => {
    expect(pageWindow(10, 20)).toEqual([1, "gap", 9, 10, 11, "gap", 20]);
  });
  it("does not add a gap between neighbours", () => {
    expect(pageWindow(2, 20)).toEqual([1, 2, 3, "gap", 20]);
  });
});
