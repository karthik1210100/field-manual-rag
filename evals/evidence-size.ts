/**
 * Added after the review: how much evidence each version put in front of the model for each test question. It needs the
 * built library (data/), so it saves its counts for the report, which runs in CI without it.
 *   bun evals/evidence-size.ts
 */
import { loadCaptions, loadChunks } from "../src/corpus.ts";
import { gather } from "../src/evidence.ts";
import { judged, VERSIONS } from "./results.ts";

const all = await loadChunks(), captions = await loadCaptions();
const chunksFor = { pictures: all, captions: [...all.filter(({ modality }) => modality === "text" || modality === "call"), ...captions] };
const rows = [];
for (const version of VERSIONS) for (const { row } of await judged("eval", version)) {
  const pieces = gather(row.evidence, chunksFor[version]);
  if (pieces.map(({ label }) => label).join() !== row.pieces.map(({ label }) => label).join()) throw new Error(`${version} ${row.id}: the pieces differ from the saved ones`);
  const isImage = ({ chunk, figure }: (typeof pieces)[number]) => figure !== undefined || chunk.modality === "photo";
  rows.push({
    version, id: row.id, pieces: pieces.length, images: pieces.filter(isImage).length,
    characters: pieces.filter((piece) => !isImage(piece)).reduce((sum, { chunk }) => sum + chunk.text.length, 0),
  });
}
await Bun.write("evals/results/evidence-size.json", `[\n${rows.map((row) => `  ${JSON.stringify(row)}`).join(",\n")}\n]\n`);
console.log(`${rows.length} rows`);
