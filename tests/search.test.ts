import { describe, expect, test } from "bun:test";
import { fuse, lateInteraction, nearest } from "../src/search.ts";

const v = (...numbers: number[]) => Float32Array.from(numbers);

test("nearest returns the closest rows first, and no more than asked", () => {
  const table = { ids: ["a", "b", "c"], size: 2, data: v(1, 0, 0, 1, 0.8, 0.6) };
  expect(nearest(v(1, 0), table, 2)).toEqual(["a", "c"]);
});

describe("lateInteraction", () => {
  // Page p has two patches, page q has one. Each question word looks for its own best patch.
  const pages = { ids: ["p", "q"], size: 2, data: v(1, 0, 0, 1, 0.7, 0.7), starts: [0, 2, 3] };
  test("a page wins when each word finds a patch, even if no patch fits them all", () => {
    expect(lateInteraction(v(1, 0, 0, 1), pages, 2)).toEqual(["p", "q"]);
  });
  test("a page of any length is read to its own end and no further", () => {
    expect(lateInteraction(v(0.7, 0.7), pages, 1)).toEqual(["q"]);
  });
});

describe("fuse", () => {
  test("a result that two searches agree on beats one that only one found", () => {
    expect(fuse([["a", "b"], ["b", "c"]], 3)).toEqual(["b", "a", "c"]);
  });
  test("no search is shut out: each one's best result survives the cut", () => {
    const merged = fuse([["t1", "t2", "t3"], ["p1", "p2"], ["photo1"]], 3);
    expect(new Set(merged)).toEqual(new Set(["t1", "p1", "photo1"]));
  });
});
