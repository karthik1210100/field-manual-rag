import { describe, expect, test } from "bun:test";
import { checkable, counts, pairedChance, percentile } from "../evals/score.ts";
import type { Answered } from "../evals/types.ts";

const row = (cite: string, pieces: { label: string; place: string }[], canTell = true): Answered => ({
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

describe("checkable", () => {
  const pieces = [{ label: "E1.1", place: "fans/47" }];
  test("an answer must cite a piece that was shown", () => {
    expect(checkable(row("E1.1", pieces))).toBe(true);
    expect(checkable(row("E2.1", pieces))).toBe(false);
  });
  test("saying 'I cannot tell' needs no citation", () => {
    expect(checkable(row("", pieces, false))).toBe(true);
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
