import { fuse } from "./search.ts";
import type { Modality } from "./types.ts";

/** For each kind of evidence, the places its own search found, best first. */
export type Lanes = Partial<Record<Modality, string[]>>;

export const K = 20;

/** Merges the parallel searches into the k places that are worth a closer look. */
export const candidates = (lanes: Lanes, k = K) => fuse(Object.values(lanes), k);

/**
 * Chooses the evidence. Each judge ranks what it can judge and fills its own seats, taking turns. The cross-encoder reads
 * words, so it has no opinion on a photograph and sees only the labels of a chart. Mixing its scores with those of a
 * picture model would compare numbers that mean different things.
 */
export function seat(judges: [ranking: string[], seats: number][]): string[] {
  const seated = new Set<string>(), used = judges.map(() => 0), next = judges.map(() => 0);
  for (let moved = true; moved;) {
    moved = false;
    judges.forEach(([ranking, seats], j) => {
      while (seated.has(ranking[next[j]!]!)) next[j]!++;
      const place = ranking[next[j]!];
      if (used[j]! >= seats || place === undefined) return;
      seated.add(place);
      used[j]!++;
      moved = true;
    });
  }
  return [...seated];
}

/** Whether a right place is among the first k. "call-02" stands for every moment of that call. */
export const hitAt = (ranked: string[], right: string[], k: number) =>
  ranked.slice(0, k).some((place) => right.some((r) => place === r || (r.startsWith("call-") && place.startsWith(`${r}/`))));
