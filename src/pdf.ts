import { createCanvas } from "@napi-rs/canvas";
import { getDocument, type PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { Word } from "./types.ts";

const assets = new URL("../node_modules/pdfjs-dist/", import.meta.url).pathname;

export async function openPdf(path: string) {
  return getDocument({
    data: await Bun.file(path).bytes(),
    cMapUrl: `${assets}cmaps/`, cMapPacked: true, standardFontDataUrl: `${assets}standard_fonts/`, wasmUrl: `${assets}wasm/`, iccUrl: `${assets}iccs/`,
    verbosity: 0,
  }).promise;
}

/** Draws the page so that its longer side is `longest` pixels. */
export async function drawPage(page: PDFPageProxy, longest: number) {
  const plain = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: longest / Math.max(plain.width, plain.height) });
  const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
  await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport, background: "#fff" }).promise;
  return canvas;
}

export type PageText = { text: string; words: Word[] };

/**
 * Reads the text layer with poppler's pdftotext. pdf.js, which draws the pages, runs the words of the scanned course
 * together ("Referbacktofigure30"), and no search can find a word in that.
 */
export async function readPages(path: string, first: number, last: number): Promise<PageText[]> {
  const child = Bun.spawn(["pdftotext", "-bbox-layout", "-cropbox", "-f", `${first}`, "-l", `${last}`, path, "-"], { stdout: "pipe", stderr: "ignore" });
  const [html, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
  if (code !== 0) throw new Error(`pdftotext could not read ${path} (exit ${code})`);
  return parseLayout(html);
}

export function parseLayout(html: string): PageText[] {
  return [...html.matchAll(/<page width="([\d.]+)" height="([\d.]+)">(.*?)<\/page>/gs)].map(([, width, height, body]) => {
    const lines = [...body!.matchAll(/<line\b[^>]*>(.*?)<\/line>/gs)].map(([, line]) =>
      [...line!.matchAll(/<word xMin="([-\d.]+)" yMin="([-\d.]+)" xMax="([-\d.]+)" yMax="([-\d.]+)">(.*?)<\/word>/gs)].map(([, left, top, right, bottom, text]): Word => ({
        text: unescape(text!), box: [+left! / +width!, +top! / +height!, +right! / +width!, +bottom! / +height!],
      })));
    return { words: lines.flat(), text: lines.map((line) => line.map(({ text }) => text).join(" ")).join("\n") };
  });
}

const NAMED: Record<string, string> = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
const unescape = (text: string) => text.replace(/&(lt|gt|quot|apos|amp);/g, (_, name: string) => NAMED[name]!);
