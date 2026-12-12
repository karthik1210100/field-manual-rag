import manuals from "../corpus/manuals.json";
import type { Chunk } from "./types.ts";

export type Manual = Omit<(typeof manuals)[number], "pages"> & { pages: [first: number, last: number] };

export const MANUALS = manuals as Manual[];
export const DATA = new URL("../data/", import.meta.url).pathname;

/** The longer side of a stored page image, in pixels. It is also the size the page encoder wants. */
export const PAGE_PIXELS = 2048;

export const pageImage = (manual: string, page: number) => `${DATA}pages/${manual}/${page}.jpg`;
export const manualTitle = (id: string) => MANUALS.find((m) => m.id === id)?.title ?? id;

/** Every passage, page picture, photo and call moment that can be found. The ingest scripts write one file per source. */
export async function loadChunks(): Promise<Chunk[]> {
  const files = [...new Bun.Glob("*.json").scanSync(`${DATA}chunks`)].sort();
  return (await Promise.all(files.map((file) => Bun.file(`${DATA}chunks/${file}`).json() as Promise<Chunk[]>))).flat();
}
