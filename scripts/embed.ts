/** Builds one lane of the index: text, call, photo, picture or caption. One at a time, because the encoders do not fit in memory together. */
import { existsSync } from "node:fs";
import { DATA, loadCaptions, loadChunks, pageImage, photoImage } from "../src/corpus.ts";
import { photoEncoder, textEncoder } from "../src/encoders.ts";
import { PATCH_SIZE, pageEncoder } from "../src/page-encoder.ts";
import { saveTable } from "../src/store.ts";
import type { Chunk } from "../src/types.ts";

const BATCH = 4;

async function embedText(chunks: Chunk[]) {
  const { passages } = await textEncoder(), rows: Float32Array[] = [];
  // Texts of similar length go together, so that little time is lost on padding.
  const order = chunks.map((_, i) => i).sort((a, b) => chunks[a]!.text.length - chunks[b]!.text.length);
  for (let i = 0; i < order.length; i += BATCH) {
    const batch = order.slice(i, i + BATCH), vectors = await passages(batch.map((n) => chunks[n]!.text));
    batch.forEach((n, j) => { rows[n] = vectors[j]!; });
  }
  return { size: 384, rows };
}

async function embedPhotos(chunks: Chunk[]) {
  const encode = await photoEncoder(), rows: Float32Array[] = [];
  for (const { id } of chunks) rows.push(await encode(photoImage(id)));
  return { size: 768, rows };
}

/** About five seconds a page, so each page is saved as soon as it is done and a second run carries on from there. */
async function embedPages(chunks: Chunk[], minutes = 25) {
  const file = ({ source, page }: Chunk) => `${DATA}vectors/pages/${source}-${page}.bin`;
  const left = chunks.filter((chunk) => !existsSync(file(chunk))), stopAt = Date.now() + minutes * 60_000;
  const encoder = left.length ? await pageEncoder() : undefined;
  for (const chunk of left) {
    if (Date.now() > stopAt) break;
    await Bun.write(file(chunk), await encoder!.page(pageImage(chunk.source, chunk.page!)));
  }
  const waiting = chunks.filter((chunk) => !existsSync(file(chunk))).length;
  if (waiting) throw new Error(`${waiting} pages to go, run this again`);
  return { size: PATCH_SIZE, rows: await Promise.all(chunks.map(async (chunk) => new Float32Array(await Bun.file(file(chunk)).arrayBuffer()))) };
}

const lane = process.argv[2] as Chunk["modality"];
const chunks = lane === "caption" ? await loadCaptions() : (await loadChunks()).filter((chunk) => chunk.modality === lane);
const { size, rows } = await (lane === "picture" ? embedPages : lane === "photo" ? embedPhotos : embedText)(chunks);
await saveTable(lane, chunks.map((chunk) => chunk.id), size, rows);
console.log(`${lane}: ${chunks.length} chunks, ${rows.reduce((sum, row) => sum + row.length / size, 0)} vectors`);
