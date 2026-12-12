import { describe, expect, test } from "bun:test";
import { findFigures } from "../src/figures.ts";
import type { Box, Word } from "../src/types.ts";

const W = 850, H = 1100;

/** A white page to draw on. 0 is black, 255 is white. */
function page() {
  const grey = new Uint8Array(W * H).fill(255);
  const rect = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y < y1; y++) grey.fill(0, y * W + x0, y * W + x1);
  };
  const frame = (x0: number, y0: number, x1: number, y1: number) => {
    rect(x0, y0, x1, y0 + 2); rect(x0, y1 - 2, x1, y1); rect(x0, y0, x0 + 2, y1); rect(x1 - 2, y0, x1, y1);
  };
  return { grey, rect, frame, find: (words: Word[] = []) => findFigures(grey, W, H, words) };
}
const word = (text: string, x0: number, y0: number, x1: number, y1: number): Word =>
  ({ text, box: [x0 / W, y0 / H, x1 / W, y1 / H] });
const covers = (outer: Box, x0: number, y0: number, x1: number, y1: number) =>
  outer[0] <= x0 / W && outer[1] <= y0 / H && outer[2] >= x1 / W && outer[3] >= y1 / H;

describe("findFigures", () => {
  test("a page of text has no figures", () => {
    const p = page();
    const words = Array.from({ length: 40 }, (_, i) => {
      for (let x = 100; x < 740; x += 12) p.rect(x, 100 + i * 20, x + 8, 110 + i * 20);
      return word("a line of text", 100, 100 + i * 20, 750, 110 + i * 20);
    });
    expect(p.find(words)).toEqual([]);
  });

  test("a chart is found, with its axis labels and its printed name", () => {
    const p = page();
    p.frame(200, 300, 600, 600);
    const figures = p.find([word("26", 180, 300, 196, 312), word("Figure 1-2. System effect", 200, 615, 420, 630), word("Body text far below", 200, 900, 600, 915)]);
    expect(figures).toHaveLength(1);
    expect(figures[0]!.label).toBe("Figure 1-2");
    expect(covers(figures[0]!.box, 180, 300, 600, 630)).toBe(true);
    expect(figures[0]!.box[3]).toBeLessThan(700 / H);
  });

  test("two charts far apart stay two figures, each with its own name", () => {
    const p = page();
    p.frame(200, 150, 600, 350);
    p.frame(200, 650, 600, 850);
    const figures = p.find([word("Figure 2-7. Upper", 200, 360, 400, 375), word("Figure 2-8. Lower", 200, 860, 400, 875)]);
    expect(figures.map((f) => f.label)).toEqual(["Figure 2-7", "Figure 2-8"]);
  });

  test("scan shadows at the paper's edge, coloured banners and dust are not figures", () => {
    const p = page();
    p.rect(0, 0, 60, H);
    p.rect(100, 70, 800, 130);
    for (let i = 0; i < 300; i++) p.rect(100 + (i * 37) % 600, 200 + (i * 53) % 800, 102 + (i * 37) % 600, 202 + (i * 53) % 800);
    expect(p.find()).toEqual([]);
  });

  test("a table counts, because its columns are as hard to read from text as a chart", () => {
    const p = page();
    p.frame(150, 200, 700, 420);
    const figures = p.find([word("Table 5-2. Normal Operating Pressures", 250, 175, 600, 190), word("370-410", 600, 300, 680, 312)]);
    expect(figures.map((f) => f.label)).toEqual(["Table 5-2"]);
  });

  test("bad OCR laid over a chart does not rub the chart out", () => {
    const p = page();
    for (let i = 0; i <= 20; i++) { p.rect(200, 300 + i * 15, 600, 302 + i * 15); p.rect(200 + i * 20, 300, 202 + i * 20, 600); }
    const garbage = Array.from({ length: 20 }, (_, i) => word("11111;;1", 200, 298 + i * 15, 600, 314 + i * 15));
    expect(p.find(garbage)).toHaveLength(1);
  });

  test("a printed name is read even when the PDF stores it in pieces", () => {
    const p = page();
    p.frame(200, 300, 600, 600);
    const pieces = [word("Figure", 250, 615, 300, 630), word("4-23.", 305, 615, 345, 630), word("CBR Cover", 350, 615, 430, 630)];
    expect(p.find(pieces).map((f) => f.label)).toEqual(["Figure 4-23"]);
  });

  test("the word Figure without a number is not a name", () => {
    const p = page();
    p.frame(200, 300, 600, 600);
    expect(p.find([word("Figures are shown overleaf", 200, 615, 400, 630)])[0]!.label).toBe("");
  });
});
