import manuals from "../corpus/manuals.json";
import photos from "../corpus/photos.json";
import { splitPage } from "./chunks.ts";
import type { Chunk, Figure } from "./types.ts";

export type Manual = Omit<(typeof manuals)[number], "pages"> & { pages: [first: number, last: number] };

export const MANUALS = manuals as Manual[];
export const DATA = new URL("../data/", import.meta.url).pathname;
export const CAPTIONS = new URL("../corpus/captions.jsonl", import.meta.url).pathname;
export const TRANSCRIPTS = new URL("../corpus/transcripts.json", import.meta.url).pathname;

export const PAGE_MODEL = `${DATA}models/Qdrant/colmodernvbert/model_v2.onnx`;

/** The longer side of a stored page image, in pixels. It is also the size the page encoder wants. */
export const PAGE_PIXELS = 2048;

export const pageImage = (manual: string, page: number) => `${DATA}pages/${manual}/${page}.jpg`;
export const photoImage = (id: string) => `${DATA}photos/${id}.jpg`;
export const manualTitle = (id: string) => MANUALS.find((m) => m.id === id)?.title ?? id;
/** Whether a page such as "fans/47" may be copied into the repository and the demo. See `status` in corpus/manuals.json. */
export const mayCopyPage = (place: string) => MANUALS.find(({ id }) => id === place.split("/")[0])?.copyPages ?? false;

/** Every passage, page picture, photo and call moment that can be found. The ingest scripts write one file per source. */
export async function loadChunks(): Promise<Chunk[]> {
  const files = [...MANUALS.map(({ id }) => `${DATA}chunks/${id}.json`), TRANSCRIPTS];
  const read = await Promise.all(files.map((file) => Bun.file(file).json() as Promise<Chunk[]>));
  // A photo has no text on purpose. Its title would answer the question for the model, and no contractor titles their photos.
  return [...read.flat(), ...photos.map(({ id }): Chunk => ({ id, modality: "photo", source: id, text: "" }))];
}

type Caption = { id: string; source: string; page?: number; figure?: Figure; text: string };

/** One description per figure and photo, written by the vision model for the caption-only version, cut up like any other text. */
export async function loadCaptions(): Promise<Chunk[]> {
  const captions = Bun.JSONL.parse(await Bun.file(CAPTIONS).text()) as Caption[];
  return captions.flatMap(({ id, source, page, figure, text }) =>
    splitPage(text).map((passage, i): Chunk => ({ id: `${id}/${i + 1}`, modality: "caption", source, page, text: passage, figures: figure && [figure] })));
}
