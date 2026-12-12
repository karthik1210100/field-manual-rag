/**
 * The choices that were made by measuring, on the tuning questions only. It prints where each option ranks the right
 * page, and saves the ranks, so that the tables in docs/DESIGN.md can be checked.
 *   bun evals/tune.ts <searches|rerankers|seats>
 */
import { existsSync } from "node:fs";
import { crop } from "../src/crop.ts";
import { DATA, loadChunks, pageImage } from "../src/corpus.ts";
import { crossEncoder, photoEncoder, photoQuestionEncoder, textEncoder } from "../src/encoders.ts";
import { placeOf, rankPlaces } from "../src/evidence.ts";
import { openLibrary } from "../src/library.ts";
import { pageEncoder } from "../src/page-encoder.ts";
import { chooseEvidence, hitAt, type Seats } from "../src/retrieve.ts";
import { lateInteraction, nearest } from "../src/search.ts";
import { loadTable, saveTable } from "../src/store.ts";
import { QUESTIONS } from "./results.ts";

const dev = QUESTIONS.filter(({ split, kind }) => split === "dev" && kind !== "nothing"), drawn = dev.filter(({ kind }) => kind === "picture");
/** Where the first right place stands, counted from 1. */
const rankOf = (ranked: string[], places: string[]) => ranked.findIndex((place) => hitAt([place], places, 1)) + 1 || null;
const unique = (places: string[]) => [...new Set(places)];

async function save(name: string, rows: Record<string, unknown>[]) {
  console.table(rows);
  await Bun.write(`evals/results/tuning-${name}.json`, `[\n${rows.map((row) => `  ${JSON.stringify(row)}`).join(",\n")}\n]\n`);
}

/** Which search finds a chart: one that sees the page, one that sees each figure, or one that reads the words around it? */
async function searches() {
  const pages = (await loadChunks()).filter(({ modality }) => modality === "picture"), ALL = 1e6;
  if (!existsSync(`${DATA}vectors/figure.json`)) {
    const encode = await photoEncoder(), ids: string[] = [], rows: Float32Array[] = [], file = `${DATA}figure.jpg`;
    for (const { source, page, figures = [] } of pages) for (const { box } of figures) {
      await Bun.write(file, await crop(pageImage(source, page!), box, 768));
      ids.push(`${source}/${page}`);
      rows.push(await encode(file));
    }
    await saveTable("figure", ids, 768, rows);
  }
  const [words, page, photo] = [await textEncoder(), await pageEncoder(), await photoQuestionEncoder()];
  const [text, picture, figure] = await Promise.all(["text", "picture", "figure"].map(loadTable));
  const bare = (ids: string[]) => unique(ids.map((id) => id.replace(/\/[tp]\d*$/, "")));
  await save("searches", await Promise.all(drawn.map(async ({ id, question, places }) => ({
    id,
    "ColModernVBERT on the page": rankOf(bare(lateInteraction(await page.question(question), picture!, ALL)), places),
    "SigLIP 2 on each figure": rankOf(unique(nearest(await photo(question), figure!, ALL)), places),
    "BGE on the words of the page": rankOf(bare(nearest(await words.question(question), text!, ALL)), places),
  }))));
}

/** Which cross-encoder puts the right page first, and how long does it take for the same 20 candidates? */
async function rerankers() {
  const library = await openLibrary("pictures"), jobs = [];
  for (const q of dev.filter(({ kind }) => kind !== "photo")) jobs.push({ ...q, passages: (await library.search(q.question)).passages });
  const options = [["Alibaba-NLP/gte-reranker-modernbert-base", "int8"], ["Alibaba-NLP/gte-reranker-modernbert-base", "fp32"], ["Xenova/ms-marco-MiniLM-L-6-v2", "fp32"]] as const;
  const rows: Record<string, unknown>[] = jobs.map(({ id, passages }) => ({ id, places: unique(passages.map(placeOf)).length }));
  for (const [name, dtype] of options) {
    const score = await crossEncoder(name, dtype);
    for (const [i, { question, places, passages }] of jobs.entries()) {
      const from = performance.now(), ranked = rankPlaces(passages, await score(question, passages.map(({ text }) => text)));
      rows[i]![`${name.split("/")[1]} ${dtype}`] = rankOf(ranked, places);
      rows[i]![`${name.split("/")[1]} ${dtype}, ms`] = Math.round(performance.now() - from);
    }
  }
  await save("rerankers", rows);
}

/** How many places may each judge fill? */
async function seats() {
  const library = await openLibrary("pictures"), options: Seats[] = [
    { read: 6, seen: 0, photo: 0 }, { read: 5, seen: 0, photo: 1 }, { read: 4, seen: 1, photo: 1 }, { read: 3, seen: 2, photo: 1 }, { read: 2, seen: 3, photo: 1 }, { read: 2, seen: 2, photo: 1 },
  ];
  const found = await Promise.all(dev.map(async (q) => ({ q, ...await library.find(q.question) })));
  await save("seats", options.map((option) => {
    const seen = (kind?: string) => found.filter(({ q, lanes, read }) => (!kind || q.kind === kind) && hitAt(chooseEvidence(lanes, read, option), q.places, Infinity)).length;
    return { ...option, picture: seen("picture"), text: seen("text"), photoFound: seen("photo"), call: seen("call"), all: seen(), of: dev.length };
  }));
}

await { searches, rerankers, seats }[process.argv[2] as "searches"]();
process.exit(0);
