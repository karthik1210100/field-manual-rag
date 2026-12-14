import type { Box, Chunk, Word } from "./types.ts";

/** One thing the model may cite. `figure` says which drawing of a page; a passage, photo or call moment has none. */
export type Piece = { label: string; place: string; chunk: Chunk; figure?: number };

/** Where to look to check one piece: a box on a page, a whole photo, or some seconds of a call. `name` is the printed one. */
export type Pin = { label: string; place: string; box?: Box; name?: string; from?: number; to?: number };

const WHOLE_PAGE: Box = [0, 0, 1, 1];

/** The place of the shown piece that an answer cites, or nothing if it cites none. */
export const placeCited = ({ cite }: { cite: string }, pieces: Pin[]) => pieces.find(({ label }) => label === cite)?.place;

/** Where a technician would look to check an answer: a page, a photo or a moment of a call. */
export const placeOf = (chunk: Chunk) => (chunk.page ? `${chunk.source}/${chunk.page}` : chunk.modality === "caption" ? chunk.source : chunk.id);

/** Best place first. `scores` has one number per chunk, and a place takes the best of its own. */
export function rankPlaces(found: Chunk[], scores: number[]): string[] {
  const top = new Map<string, number>();
  found.forEach((chunk, i) => top.set(placeOf(chunk), Math.max(top.get(placeOf(chunk)) ?? -Infinity, scores[i]!)));
  return [...top].sort(([, a], [, b]) => b - a).map(([place]) => place);
}

/** Lays out everything known about the chosen places, each piece under its own label: E2.3 is the third piece of place 2. */
export function gather(places: string[], chunks: Chunk[], figuresPerPage = 3): Piece[] {
  return places.flatMap((place, p) => {
    const here = chunks.filter((chunk) => placeOf(chunk) === place);
    const pieces = [
      ...here.filter((chunk) => chunk.modality !== "picture").map((chunk) => ({ chunk })),
      ...here.filter((chunk) => chunk.modality === "picture").flatMap((chunk) => largest(chunk, figuresPerPage).map((figure) => ({ chunk, figure }))),
    ];
    return pieces.map((piece, i) => ({ label: `E${p + 1}.${i + 1}`, place, ...piece }));
  });
}

export function pin({ label, place, chunk, figure = 0 }: Piece): Pin {
  const drawn = chunk.figures?.[figure], box = drawn?.box ?? chunk.box;
  return {
    label, place, ...(box && { box }), ...(drawn?.label && { name: drawn.label }),
    ...(chunk.modality === "call" && { from: chunk.from, to: chunk.to }),
  };
}

function largest({ figures = [] }: Chunk, count: number): number[] {
  const area = ({ box: [left, top, right, bottom] }: { box: Box }) => (right - left) * (bottom - top);
  return figures.map((_, i) => i).sort((a, b) => area(figures[b]!) - area(figures[a]!)).slice(0, count).sort((a, b) => a - b);
}

/** Finds where a passage is printed, so that a citation can show it. Spaces are ignored, because PDFs place them freely. */
export function passageBox(passage: string, words: Word[]): Box {
  const bare = (text: string) => text.replace(/\s+/g, "");
  const wanted = bare(passage), from = words.map(({ text }) => bare(text)).join("").indexOf(wanted);
  if (from < 0) return WHOLE_PAGE;
  let at = 0;
  const boxes = words.filter(({ text }) => {
    const start = at;
    at += bare(text).length;
    return at > from && start < from + wanted.length;
  }).map(({ box }) => box);
  return boxes.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
}
