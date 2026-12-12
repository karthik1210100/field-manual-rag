import type { Answer } from "./answer.ts";

/** A number with a tolerance taken from the chart's grid, words that must all appear, or nothing to find. */
export type Expected = { number: number; tolerance: number } | { words: string[][] } | "not in the corpus";
export type Outcome = "right" | "wrong" | "cannot tell";

/** A wrong number on a roof is worse than no number, so refusing is kept apart from being wrong. */
export function judge(expected: Expected, said: Answer): Outcome {
  if (expected === "not in the corpus") return said.canTell ? "wrong" : "right";
  if (!said.canTell) return "cannot tell";
  const right = "number" in expected
    ? said.value !== null && Math.abs(said.value - expected.number) <= expected.tolerance + 1e-9
    : expected.words.every((group) => group.some((word) => hasWord(said.answer, word)));
  return right ? "right" : "wrong";
}

function hasWord(text: string, word: string): boolean {
  const literal = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\w.])${literal}(?![\\w]|\\.\\d)`, "i").test(text);
}
