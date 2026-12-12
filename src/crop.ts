import { createCanvas, loadImage } from "@napi-rs/canvas";
import type { Box } from "./types.ts";

const MARGIN = 0.008;

/** Cuts a box out of a stored picture. A small drawing is enlarged, because the model reads a 10-pixel digit badly. */
export async function crop(path: string, [left, top, right, bottom]: Box = [0, 0, 1, 1], longest = 1200): Promise<Uint8Array> {
  const image = await loadImage(path);
  const x = Math.max(0, left - MARGIN) * image.width, y = Math.max(0, top - MARGIN) * image.height;
  const width = Math.min(1, right + MARGIN) * image.width - x, height = Math.min(1, bottom + MARGIN) * image.height - y;
  const scale = Math.min(2, longest / Math.max(width, height)), canvas = createCanvas(Math.round(width * scale), Math.round(height * scale));
  canvas.getContext("2d").drawImage(image, x, y, width, height, 0, 0, canvas.width, canvas.height);
  const bytes = canvas.toBuffer("image/jpeg", 85);
  canvas.width = 0;
  return bytes;
}
