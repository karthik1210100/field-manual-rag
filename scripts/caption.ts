/**
 * The shortcut this project is compared with: a vision model describes every figure and photo once, and later only the
 * description is searched and read. The prompt asks for everything a technician could want, so that the comparison is fair.
 *   bun scripts/caption.ts [start of an id, such as fans/47]
 */
import { z } from "zod";
import { resume } from "../src/batch.ts";
import { askClaude, MODEL } from "../src/claude.ts";
import { CAPTIONS, loadChunks, manualTitle, pageImage, photoImage } from "../src/corpus.ts";
import { crop } from "../src/crop.ts";

const Caption = z.object({
  summary: z.string().describe("what it shows and what a technician could look up in it, in at most 50 words"),
  details: z.string().describe("everything that can be read from it, in at most 500 words"),
});

const SYSTEM = `You describe figures and photographs for a maintenance library. The picture will be thrown away, and technicians
will have only your words, so write down every fact they may need.
- Chart: the title, each axis with its unit and range, and each curve by name with at least five points read off it as
  (x, y) pairs with units. Give the points where curves cross, peak or end, and the value of every marked point.
- Table: every row with every value.
- Diagram: each part with its label, and what is connected to what, in order.
- Photograph: what the part is, its condition, any damage, colours, and every word or number printed on it.
Copy labels and numbers exactly. Do not guess what you cannot see.`;

const chunks = await loadChunks();
const figures = chunks.filter((chunk) => chunk.modality === "picture").flatMap(({ source, page, figures = [] }) =>
  figures.map((figure, i) => ({ id: `${source}/${page}/c${i + 1}`, source, page, figure, from: manualTitle(source), path: pageImage(source, page!) })));
const photos = chunks.filter((chunk) => chunk.modality === "photo")
  .map(({ id }) => ({ id, source: id, page: undefined, figure: undefined, from: "a technician's photo", path: photoImage(id) }));

const wanted = [...photos, ...figures].filter(({ id }) => id.startsWith(process.argv[2] ?? ""));
const rows = await resume(CAPTIONS, wanted, async ({ source, page, figure, from, path }) => {
  const image = await crop(path, figure?.box);
  const { value, usage, model } = await askClaude(MODEL, SYSTEM, [{ image, mediaType: "image/jpeg" }, { text: `This is from ${from}. Describe it.` }], Caption);
  return { source, page, figure, text: `${value.summary}\n${value.details}`, model, usage };
});
console.log(`${rows.length} captions, $${rows.reduce((sum, { usage }) => sum + usage.costUsd, 0).toFixed(3)}`);
