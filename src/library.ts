/** Loads the index and the question-side encoders, and finds evidence. This is the half of the program that needs models. */
import { loadCaptions, loadChunks } from "./corpus.ts";
import { crossEncoder, photoQuestionEncoder, textEncoder } from "./encoders.ts";
import { placeOf, rankPlaces } from "./evidence.ts";
import { pageEncoder } from "./page-encoder.ts";
import { candidates, chooseEvidence, SEATS, type Lanes } from "./retrieve.ts";
import { lateInteraction, nearest } from "./search.ts";
import { loadTable } from "./store.ts";
import type { Chunk } from "./types.ts";

/** `pictures` is this project. `captions` is the shortcut it is compared with: same code, but every picture is now words. */
export type Version = "pictures" | "captions";
export type Found = { lanes: Lanes; read: string[]; evidence: string[]; ms: { search: number; rerank: number } };

export type Library = {
  chunks: Chunk[];
  /** The parallel searches, and for each place that survived the merge, the passages that brought it there. */
  search(question: string): Promise<{ lanes: Lanes; passages: Chunk[] }>;
  find(question: string): Promise<Found>;
};

/** How deep each search looks before the results are merged. */
const DEPTH = 40;

export async function openLibrary(version: Version, seats = SEATS): Promise<Library> {
  const chunks = await chunksFor(version), byId = new Map(chunks.map((chunk) => [chunk.id, chunk]));
  const [words, crossRead] = await Promise.all([textEncoder(), crossEncoder()]);
  const textLanes = version === "pictures" ? ["text", "call"] as const : ["text", "call", "caption"] as const;
  const tables = await Promise.all(textLanes.map(async (lane) => ({ lane, table: await loadTable(lane) })));
  const pictures = version === "pictures" && {
    pages: await pageEncoder(), pageTable: await loadTable("picture"), photos: await photoQuestionEncoder(), photoTable: await loadTable("photo"),
  };

  async function search(question: string) {
    const found: Partial<Record<Chunk["modality"], string[]>> = {};
    await Promise.all([
      words.question(question).then((vector) => { for (const { lane, table } of tables) found[lane] = nearest(vector, table, 2 * DEPTH); }),
      pictures && pictures.pages.question(question).then((vectors) => { found.picture = lateInteraction(vectors, pictures.pageTable, DEPTH); }),
      pictures && pictures.photos(question).then((vector) => { found.photo = nearest(vector, pictures.photoTable, DEPTH); }),
    ]);
    const lanes: Lanes = {}, best: Chunk[] = [];
    for (const [lane, ids] of Object.entries(found) as [Chunk["modality"], string[]][]) {
      const first = new Map<string, Chunk>();
      for (const chunk of ids.map((id) => byId.get(id)!)) if (!first.has(placeOf(chunk))) first.set(placeOf(chunk), chunk);
      lanes[lane] = [...first.keys()].slice(0, DEPTH);
      best.push(...first.values());
    }
    const merged = new Set(candidates(lanes));
    return { lanes, passages: best.filter((chunk) => chunk.text && merged.has(placeOf(chunk))) };
  }

  return {
    chunks,
    search,
    async find(question) {
      const started = performance.now(), { lanes, passages } = await search(question), searched = performance.now();
      const read = rankPlaces(passages, await crossRead(question, passages.map(({ text }) => text)));
      return { lanes, read, evidence: chooseEvidence(lanes, read, seats), ms: { search: Math.round(searched - started), rerank: Math.round(performance.now() - searched) } };
    },
  };
}

async function chunksFor(version: Version): Promise<Chunk[]> {
  const all = await loadChunks();
  return version === "pictures" ? all : [...all.filter(({ modality }) => modality === "text" || modality === "call"), ...await loadCaptions()];
}
