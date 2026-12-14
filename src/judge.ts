import type { Answer } from "./answer.ts";
import { hitAt } from "./retrieve.ts";

/** A number with a tolerance taken from the chart's grid, words that must all appear, or nothing to find. */
export type Expected = { number: number; tolerance: number } | { words: string[][] } | "not in the corpus";
export type Outcome = "right" | "wrong" | "cannot tell";

/**
 * A wrong number on a roof is worse than no number, so refusing is kept apart from being wrong. A right answer cites one
 * of the right places, its words agree with its value, and it does not deny the words it is judged on.
 */
export function judge({ expected, places }: { expected: Expected; places: string[] }, said: Answer, cited: string | undefined): Outcome {
  if (expected === "not in the corpus") return said.canTell ? "wrong" : "right";
  if (!said.canTell) return "cannot tell";
  const fromRightPlace = cited !== undefined && hitAt([cited], places, 1);
  const right = "number" in expected
    ? said.value !== null && Math.abs(said.value - expected.number) <= expected.tolerance + 1e-9 && numbersIn(said.answer).includes(said.value)
    : expected.words.every((group) => group.some((word) => states(said.answer, word)));
  return right && fromRightPlace ? "right" : "wrong";
}

const numbersIn = (text: string) => [...text.replaceAll(/(\d),(?=\d{3})/g, "$1").matchAll(/\d+(?:\.\d+)?/g)].map(([n]) => Number(n));

/** The word is in the first clause, and no "not" or "no" stands just before it. */
function states(text: string, word: string): boolean {
  const first = text.split(/;|[.!?](?!\d)/)[0]!;
  const literal = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\w.])${literal}(?![\\w]|\\.\\d)`, "i").test(first)
    && !new RegExp(`\\b(not|no|never|isn't|wasn't)\\s+(\\w+\\s+){0,2}${literal}(?![\\w])`, "i").test(first);
}
