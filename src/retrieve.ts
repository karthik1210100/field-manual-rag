import { fuse } from "./search.ts";
import type { Modality } from "./types.ts";

/** For each kind of evidence, the places its own search found, best first. */
export type Lanes = Partial<Record<Modality, string[]>>;

export const K = 20;

/** How many places each judge may put in front of the model. */
export type Seats = { read: number; seen: number; photo: number };
// Chosen before tuning. Five splits tied on the tuning questions (docs/DESIGN.md), so it stayed.
export const SEATS: Seats = { read: 3, seen: 2, photo: 1 };
/** The caption version's rule: the cross-encoder fills all six places. Used on the picture version only after the review. */
export const WORDS_ONLY: Seats = { read: 6, seen: 0, photo: 0 };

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

/** `read` is the order the cross-encoder gave. Captions are words, so there it fills every seat and gets as many places. */
export function chooseEvidence(lanes: Lanes, read: string[], seats = SEATS): string[] {
  if (!lanes.picture) return read.slice(0, seats.read + seats.seen + seats.photo);
  const merged = new Set(candidates(lanes)), inPlay = (ranking: string[] = []) => ranking.filter((place) => merged.has(place));
  return seat([[read, seats.read], [inPlay(lanes.picture), seats.seen], [inPlay(lanes.photo), seats.photo]]);
}
