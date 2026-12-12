/** The parts of search that are plain arithmetic. The encoders live elsewhere, so this file runs in CI with no model. */

/** One vector per row. */
export type Table = { ids: string[]; size: number; data: Float32Array };
/** Many vectors per row: row i owns the vectors from starts[i] up to starts[i + 1]. */
export type PatchTable = Table & { starts: number[] };

export function nearest(question: Float32Array, { ids, size, data }: Table, k: number): string[] {
  return best(ids, ids.map((_, row) => dot(question, 0, data, row * size, size)), k);
}

/**
 * Each word of the question finds its own best patch on the page, and the page scores the sum. One average vector per
 * page would blur a single axis label away.
 */
export function lateInteraction(question: Float32Array, { ids, size, data, starts }: PatchTable, k: number): string[] {
  const scores = ids.map((_, row) => {
    let total = 0;
    for (let word = 0; word < question.length; word += size) {
      let top = -Infinity;
      for (let patch = starts[row]!; patch < starts[row + 1]!; patch++) top = Math.max(top, dot(question, word, data, patch * size, size));
      total += top;
    }
    return total;
  });
  return best(ids, scores, k);
}

/** The usual constant for reciprocal rank fusion. It stops a single first place from outvoting two second places. */
const RANK_OFFSET = 60;

/**
 * Merges ranked lists by position, because the scores of different encoders cannot be compared. On a tie the better
 * single place wins, then the earlier list.
 */
export function fuse(lists: string[][], k: number): string[] {
  const merged = new Map<string, { score: number; place: number }>();
  for (const list of lists) {
    list.forEach((id, place) => {
      const seen = merged.get(id) ?? { score: 0, place };
      merged.set(id, { score: seen.score + 1 / (RANK_OFFSET + place + 1), place: Math.min(seen.place, place) });
    });
  }
  return [...merged].sort(([, a], [, b]) => b.score - a.score || a.place - b.place).slice(0, k).map(([id]) => id);
}

export function best(ids: string[], scores: number[], k: number): string[] {
  return ids.map((id, i) => ({ id, score: scores[i]! })).sort((a, b) => b.score - a.score).slice(0, k).map(({ id }) => id);
}

/** Four sums at once: about three times faster than one, because the processor need not wait for each addition. */
function dot(a: Float32Array, from: number, b: Float32Array, at: number, size: number): number {
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0, i = 0;
  for (; i + 3 < size; i += 4) {
    s0 += a[from + i]! * b[at + i]!; s1 += a[from + i + 1]! * b[at + i + 1]!;
    s2 += a[from + i + 2]! * b[at + i + 2]!; s3 += a[from + i + 3]! * b[at + i + 3]!;
  }
  for (; i < size; i++) s0 += a[from + i]! * b[at + i]!;
  return s0 + s1 + s2 + s3;
}
