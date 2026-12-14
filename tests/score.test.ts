import { describe, expect, test } from "bun:test";
import { citesWithCrop, counts, pairedChance, percentile } from "../evals/score.ts";
import type { Answered } from "../evals/types.ts";
import type { Pin } from "../src/evidence.ts";

const row = (cite: string, pieces: Pin[], canTell = true): Answered => ({
  id: "q", lanes: {}, read: [], evidence: [], pieces, answer: { canTell, answer: "", value: 1, unit: "", cite }, ms: { search: 0, rerank: 0, crops: 0, answer: 0, api: 0, total: 0 }, costUsd: 0,
});

describe("percentile", () => {
  test("95% of 40 is the 38th slowest, so two slow questions are allowed and a third is not", () => {
    const fast = Array.from({ length: 38 }, () => 1);
    expect(percentile([...fast, 9, 9], 95)).toBe(1);
    expect(percentile([...fast.slice(1), 9, 9, 9], 95)).toBe(9);
  });
});

describe("counts", () => {
  test("keeps the three outcomes apart", () => {
    expect(counts(["right", "wrong", "cannot tell", "right"])).toEqual({ right: 2, wrong: 1, "cannot tell": 1 });
  });
});

// Changed after the review: gate S3 says every answer names a place that was shown and shows a crop of it. The old
// check passed "I cannot tell" and never looked at the crop, so it could not fail.
describe("citesWithCrop", () => {
  const pieces: Pin[] = [
    { label: "E1.1", place: "fans/47", box: [0.1, 0.2, 0.9, 0.6] }, { label: "E1.2", place: "fans/47" }, { label: "E1.3", place: "fans/47", box: [0.5, 0.5, 0.5, 0.9] },
    { label: "E2.1", place: "photo-07" }, { label: "E3.1", place: "call-05/2", from: 35, to: 50 },
  ];
  test("a shown piece of a page needs a box to crop", () => {
    expect(citesWithCrop(row("E1.1", pieces))).toBe(true);
    expect(citesWithCrop(row("E1.2", pieces))).toBe(false);
    expect(citesWithCrop(row("E1.3", pieces))).toBe(false);
  });
  test("a photo is shown whole, and a call by its stretch", () => {
    expect(citesWithCrop(row("E2.1", pieces))).toBe(true);
    expect(citesWithCrop(row("E3.1", pieces))).toBe(true);
  });
  test("a piece that was not shown, or no citation at all, fails", () => {
    expect(citesWithCrop(row("E9.1", pieces))).toBe(false);
    expect(citesWithCrop(row("", pieces, false))).toBe(false);
  });
});

describe("pairedChance", () => {
  test("is the exact chance that coin flips would split the questions at least this unevenly", () => {
    expect(pairedChance(5, 0)).toBeCloseTo(2 / 32);
    expect(pairedChance(8, 1)).toBeCloseTo(20 / 512);
    expect(pairedChance(3, 3)).toBe(1);
    expect(pairedChance(0, 0)).toBe(1);
  });
});
