import { describe, expect, it } from "vitest";
import { formationLines } from "./formation";

const xi = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

describe("formationLines", () => {
  it("reads the lines from the keeper forward", () => {
    expect(formationLines(xi, "4-3-3")).toEqual([[1], [2, 3, 4, 5], [6, 7, 8], [9, 10, 11]]);
    expect(formationLines(xi, "4-2-3-1").map((l) => l.length)).toEqual([1, 4, 2, 3, 1]);
  });
  it("falls back to 4-4-2 and copes with an empty side", () => {
    expect(formationLines(xi, "").map((l) => l.length)).toEqual([1, 4, 4, 2]);
    expect(formationLines([], "4-4-2")).toEqual([]);
  });
});
