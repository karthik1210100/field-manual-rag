import type { Box, Figure, Word } from "./types.ts";

const INK = 150;
/** Pixels closer than this belong to the same drawing. At 100 dpi this is about a sixth of an inch. */
const CELL = 9;
const MIN_WIDTH = 0.18, MIN_HEIGHT = 0.05;
/** A letter is never taller or wider than this. Anything bigger is part of a drawing, whatever the text layer claims. */
const MAX_LETTER = 0.06;
const NAME = /^\W{0,2}(figure|fig\.?|table)\s*([A-Z]?\d{1,3}(?:[-.]\d{1,3}){0,2})\b/i;

/**
 * Finds charts, tables and drawings the same way on clean PDFs and on scans: rub out the words, then see what ink is
 * left. A PDF's own list of pictures is no help, because in a scan the whole page is one picture.
 */
export function findFigures(grey: Uint8Array, width: number, height: number, words: Word[]): Figure[] {
  const ink = new Uint8Array(width * height);
  for (let i = 0; i < ink.length; i++) ink[i] = grey[i]! < INK ? 1 : 0;
  const isText = textMask(words, width, height);

  const drawn = components(ink, width, height).filter((c) => !isDirt(c, width, height) && !isLetter(c, isText, width, height));
  const groups = group(drawn, width, height)
    .filter((b) => (b.right - b.left) / width >= MIN_WIDTH && (b.bottom - b.top) / height >= MIN_HEIGHT);

  const boxes = groups.map((b): Box => [b.left / width, b.top / height, b.right / width, b.bottom / height]);
  return mergeOverlapping(boxes.map((box) => withLabels(box, words)))
    .map((box) => named(box, words))
    .sort((a, b) => a.box[1] - b.box[1] || a.box[0] - b.box[0]);
}

type Blob = { left: number; top: number; right: number; bottom: number; pixels: number };

function textMask(words: Word[], width: number, height: number): Uint8Array {
  const mask = new Uint8Array(width * height);
  for (const { box: [x0, y0, x1, y1] } of words) {
    const left = Math.max(0, Math.floor(x0 * width) - 2), right = Math.min(width, Math.ceil(x1 * width) + 2);
    for (let y = Math.max(0, Math.floor(y0 * height) - 2); y < Math.min(height, Math.ceil(y1 * height) + 2); y++) {
      if (right > left) mask.fill(1, y * width + left, y * width + right);
    }
  }
  return mask;
}

/** A letter is a small mark whose middle lies on a word. Bad OCR often lays words over a chart, but not over a small mark. */
function isLetter(blob: Blob, isText: Uint8Array, width: number, height: number): boolean {
  if (blob.right - blob.left > MAX_LETTER * width || blob.bottom - blob.top > MAX_LETTER * height) return false;
  return isText[Math.floor((blob.top + blob.bottom) / 2) * width + Math.floor((blob.left + blob.right) / 2)] === 1;
}

/** Connected marks, by flood fill over the eight neighbours. */
function components(mask: Uint8Array, width: number, height: number): Blob[] {
  const seen = new Uint8Array(mask.length), stack: number[] = [], found: Blob[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    const blob: Blob = { left: width, top: height, right: 0, bottom: 0, pixels: 0 };
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const at = stack.pop()!, x = at % width, y = (at - x) / width;
      blob.pixels++;
      blob.left = Math.min(blob.left, x); blob.right = Math.max(blob.right, x + 1);
      blob.top = Math.min(blob.top, y); blob.bottom = Math.max(blob.bottom, y + 1);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const next = ny * width + nx;
          if (mask[next] && !seen[next]) { seen[next] = 1; stack.push(next); }
        }
      }
    }
    found.push(blob);
  }
  return found;
}

/** Dust, the shadow a scanner leaves around the paper, punched holes, and solid page banners. */
function isDirt(blob: Blob, width: number, height: number): boolean {
  const w = blob.right - blob.left, h = blob.bottom - blob.top;
  if (w < 5 && h < 5) return true;
  if (blob.left < 3 || blob.top < 3 || blob.right > width - 3 || blob.bottom > height - 3) return true;
  return blob.pixels / (w * h) > 0.6 && w > 12 && h > 12 && (w > 0.3 * width || w < 0.06 * width);
}

/** Joins marks that lie close together, by marking the coarse cells they touch and linking neighbouring cells. */
function group(blobs: Blob[], width: number, height: number): Blob[] {
  const columns = Math.ceil(width / CELL), rows = Math.ceil(height / CELL), cells = new Uint8Array(columns * rows);
  for (const b of blobs) {
    for (let y = Math.floor(b.top / CELL); y <= Math.floor((b.bottom - 1) / CELL); y++) {
      for (let x = Math.floor(b.left / CELL); x <= Math.floor((b.right - 1) / CELL); x++) cells[y * columns + x] = 1;
    }
  }
  return components(cells, columns, rows).map((c) => ({
    left: c.left * CELL, top: c.top * CELL, right: Math.min(width, c.right * CELL), bottom: Math.min(height, c.bottom * CELL), pixels: c.pixels,
  }));
}

const union = (a: Box, b: Box): Box => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const touches = (a: Box, b: Box, gap = 0) => a[0] - gap < b[2] && b[0] - gap < a[2] && a[1] - gap < b[3] && b[1] - gap < a[3];

/** Axis numbers sit just outside the drawing, and a chart without them is useless. */
function withLabels(box: Box, words: Word[]): Box {
  return words.filter((w) => touches(box, w.box, 0.025) && w.box[2] - w.box[0] < 0.3).reduce((all, w) => union(all, w.box), box);
}

function mergeOverlapping(boxes: Box[]): Box[] {
  const merged: Box[] = [];
  for (let box of boxes) {
    for (let i = merged.length - 1; i >= 0; i--) if (touches(box, merged[i]!)) box = union(box, merged.splice(i, 1)[0]!);
    merged.push(box);
  }
  return merged;
}

/** Takes in the printed name ("Figure 5-12. Wiring diagram") if one stands just above or below. */
function named(box: Box, words: Word[]): Figure {
  const distance = (w: Word) => Math.max(0, w.box[1] - box[3], box[1] - w.box[3]);
  const [name] = joinLines(words)
    .filter((w) => NAME.test(w.text) && distance(w) < 0.07 && w.box[0] < box[2] && w.box[2] > box[0])
    .sort((a, b) => distance(a) - distance(b));
  if (!name) return { box, label: "" };
  const [, kind, number] = name.text.match(NAME)!;
  return { box: union(box, name.box), label: `${/^t/i.test(kind!) ? "Table" : "Figure"} ${number}` };
}

/** PDFs often store a line in pieces. Puts back together the pieces that stand side by side. */
function joinLines(words: Word[]): Word[] {
  const lines: Word[] = [];
  for (const word of [...words].sort((a, b) => a.box[0] - b.box[0])) {
    const line = lines.find((l) => sameLine(l.box, word.box) && word.box[0] - l.box[2] < 0.03 && word.box[0] >= l.box[0]);
    if (line) { line.text += ` ${word.text}`; line.box = union(line.box, word.box); }
    else lines.push({ ...word });
  }
  return lines;
}

const sameLine = (a: Box, b: Box) => Math.abs(a[1] + a[3] - b[1] - b[3]) / 2 < Math.min(a[3] - a[1], b[3] - b[1]) / 2;
