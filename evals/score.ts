import type { Outcome } from "../src/judge.ts";
import type { Answered } from "./types.ts";

/** The value that p percent of the list do not exceed (nearest rank, so it is always a time that was really measured). */
export const percentile = (values: number[], p: number) =>
  values.toSorted((a, b) => a - b)[Math.max(0, Math.ceil((p / 100) * values.length) - 1)]!;

export const counts = (outcomes: Outcome[]): Record<Outcome, number> => ({
  right: outcomes.filter((o) => o === "right").length,
  wrong: outcomes.filter((o) => o === "wrong").length,
  "cannot tell": outcomes.filter((o) => o === "cannot tell").length,
});

/** Gate S3 as written: the answer names a piece that was shown, and that piece can be shown to a person as a crop. */
export function citesWithCrop({ answer, pieces }: Answered): boolean {
  const pin = answer.canTell ? pieces.find(({ label }) => label === answer.cite) : undefined;
  if (!pin) return false;
  if (pin.place.startsWith("photo-")) return true;
  if (pin.place.startsWith("call-")) return pin.from !== undefined && pin.to !== undefined && pin.to > pin.from;
  const [left, top, right, bottom] = pin.box ?? [0, 0, 0, 0];
  return left >= 0 && top >= 0 && right <= 1 && bottom <= 1 && right > left && bottom > top;
}

/**
 * Exact two-sided sign test. `onlyA` questions were right in A alone, `onlyB` in B alone. It gives the chance of a split
 * at least this uneven if both versions were equally good.
 */
export function pairedChance(onlyA: number, onlyB: number): number {
  const n = onlyA + onlyB;
  let choose = 1, tail = 0;
  for (let i = 0; i <= Math.min(onlyA, onlyB); i++) {
    tail += choose;
    choose = (choose * (n - i)) / (i + 1);
  }
  return Math.min(1, (2 * tail) / 2 ** n);
}
