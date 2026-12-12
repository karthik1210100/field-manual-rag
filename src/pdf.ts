import { createCanvas } from "@napi-rs/canvas";
import { getDocument, type PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { TextItem } from "pdfjs-dist/types/src/display/api.js";
import type { Box, Word } from "./types.ts";

const assets = new URL("../node_modules/pdfjs-dist/", import.meta.url).pathname;

export async function openPdf(path: string) {
  return getDocument({
    data: await Bun.file(path).bytes(),
    cMapUrl: `${assets}cmaps/`, cMapPacked: true, standardFontDataUrl: `${assets}standard_fonts/`, wasmUrl: `${assets}wasm/`, iccUrl: `${assets}iccs/`,
    verbosity: 0,
  }).promise;
}

export async function readWords(page: PDFPageProxy): Promise<Word[]> {
  const view = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  return (items as TextItem[]).filter((item) => item.str?.trim()).map((item) => ({ text: item.str, box: boxOf(item, view) }));
}

/** The text in reading order as the file lists it, with the line breaks the PDF marks. */
export async function readText(page: PDFPageProxy): Promise<string> {
  const { items } = await page.getTextContent();
  return (items as TextItem[]).map((item) => item.str + (item.hasEOL ? "\n" : "")).join("").trim();
}

/** Draws the page so that its longer side is `longest` pixels. */
export async function drawPage(page: PDFPageProxy, longest: number) {
  const plain = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: longest / Math.max(plain.width, plain.height) });
  const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
  await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport, background: "#fff" }).promise;
  return canvas;
}

/** pdf.js places text by its baseline in PDF units, with y going up and the page possibly turned. */
function boxOf(item: TextItem, view: { width: number; height: number; transform: number[] }): Box {
  const [a, b, , , x, y] = item.transform as [number, number, number, number, number, number];
  const length = Math.hypot(a, b) || 1, along = [a / length, b / length] as const, up = [-along[1], along[0]] as const;
  const corners = [[0, -0.2], [0, 0.8], [1, -0.2], [1, 0.8]].map(([far, high]) => {
    const px = x + along[0] * far! * item.width + up[0] * high! * item.height;
    const py = y + along[1] * far! * item.width + up[1] * high! * item.height;
    const [ta, tb, tc, td, te, tf] = view.transform as [number, number, number, number, number, number];
    return [(px * ta + py * tc + te) / view.width, (px * tb + py * td + tf) / view.height] as const;
  });
  const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
