import type { Asked } from "../src/ask.ts";
import type { Expected } from "../src/judge.ts";

export type Kind = "picture" | "text" | "photo" | "call" | "nothing";
/** A `spare` question was written for the evaluation, but text could answer it, or there were already enough like it. */
export type Split = "dev" | "eval" | "spare";

export type Question = {
  id: string;
  split: Split;
  /** Where the answer is. `picture` means only in a chart or diagram, `nothing` means not in the corpus at all. */
  kind: Kind;
  question: string;
  expected: Expected;
  /** The pages, photos or calls that hold the answer. Any of them is right. */
  places: string[];
  figure?: string;
  /** Where the tolerance came from, or how the answer was found. */
  how?: string;
  /** A change made after the evaluation was run, and why. */
  corrected?: string;
};

/** One question answered by one version. Everything in the report is worked out from these rows. */
export type Answered = Asked & { id: string };
