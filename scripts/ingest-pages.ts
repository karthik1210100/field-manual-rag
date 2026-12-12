/** Reads each manual: the text of every page, a picture of every page, and where its charts and drawings are. */
import { existsSync } from "node:fs";
import { type Canvas, createCanvas } from "@napi-rs/canvas";
import { splitPage } from "../src/chunks.ts";
import { DATA, MANUALS, PAGE_PIXELS, pageImage, type Manual } from "../src/corpus.ts";
import { passageBox } from "../src/evidence.ts";
import { findFigures } from "../src/figures.ts";
import { drawPage, openPdf, readPages } from "../src/pdf.ts";
import type { Chunk } from "../src/types.ts";

async function ingest(manual: Manual): Promise<Chunk[]> {
  const path = `${DATA}manuals/${manual.id}.pdf`, doc = await openPdf(path), chunks: Chunk[] = [];
  const [first, last] = manual.pages, texts = await readPages(path, first, last);
  for (let n = first; n <= last; n++) {
    const { text, words } = texts[n - first]!;
    const large = await drawPage(await doc.getPage(n), PAGE_PIXELS), small = shrink(large, 1100);
    await Bun.write(pageImage(manual.id, n), large.toBuffer("image/jpeg", 80));
    const figures = findFigures(greyPixels(small), small.width, small.height, words);
    // The collector does not see the pixels of a canvas or of a decoded scan. Without this, memory grows by 50 MB a page.
    large.width = small.width = 0;
    await doc.cleanup();
    Bun.gc(true);
    const at = { source: manual.id, page: n };
    chunks.push(...splitPage(text).map((passage, i): Chunk => ({ id: `${manual.id}/${n}/t${i + 1}`, modality: "text", ...at, text: passage, box: passageBox(passage, words) })));
    if (figures.length) chunks.push({ id: `${manual.id}/${n}/p`, modality: "picture", ...at, text: text.replace(/\s+/g, " "), figures });
  }
  return chunks;
}

function shrink(from: Canvas, longest: number): Canvas {
  const scale = longest / Math.max(from.width, from.height), to = createCanvas(Math.round(from.width * scale), Math.round(from.height * scale));
  to.getContext("2d").drawImage(from, 0, 0, to.width, to.height);
  return to;
}

function greyPixels(canvas: Canvas): Uint8Array {
  const { data } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  return Uint8Array.from({ length: canvas.width * canvas.height }, (_, i) => 0.3 * data[4 * i]! + 0.59 * data[4 * i + 1]! + 0.11 * data[4 * i + 2]!);
}

for (const manual of MANUALS) {
  const out = `${DATA}chunks/${manual.id}.json`;
  if (existsSync(out)) continue;
  const chunks = await ingest(manual);
  await Bun.write(out, JSON.stringify(chunks));
  console.log(manual.id, chunks.filter((c) => c.modality === "text").length, "passages,", chunks.filter((c) => c.modality === "picture").length, "pages with figures");
}
