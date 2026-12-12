import { describe, expect, test } from "bun:test";
import { splitCall, splitPage } from "../src/chunks.ts";

describe("splitPage", () => {
  test("a short page is one passage, with the spaces tidied", () => {
    expect(splitPage("  High-pressure   cutout\n switch (S5) opens. ")).toEqual(["High-pressure cutout switch (S5) opens."]);
  });
  test("a page with almost nothing on it gives no passage", () => {
    expect(splitPage("4-21\n\f")).toEqual([]);
  });
  test("a long page is cut at line ends, loses no word, and no piece is over the limit", () => {
    const line = (i: number) => `Step ${i}. Check that the condenser coil is clean and free of debris.`;
    const text = Array.from({ length: 60 }, (_, i) => line(i)).join("\n");
    const pieces = splitPage(text, 500);
    expect(Math.max(...pieces.map((p) => p.length))).toBeLessThanOrEqual(500);
    expect(pieces.join(" ")).toBe(text.replaceAll("\n", " "));
    expect(pieces.every((p) => p.startsWith("Step"))).toBe(true);
  });
  test("one endless line is cut too", () => {
    const pieces = splitPage("word ".repeat(500), 300);
    expect(Math.max(...pieces.map((p) => p.length))).toBeLessThanOrEqual(300);
    expect(pieces.join(" ").split(" ")).toHaveLength(500);
  });
});

describe("splitCall", () => {
  const segments = [
    { text: " Support, this is Dana.", from: 0, to: 2.5 },
    { text: " Unit seven trips on high pressure.", from: 2.5, to: 6 },
    { text: " Is the condenser fan running?", from: 6, to: 9 },
  ];
  test("joins short segments and keeps the moment each passage starts and ends", () => {
    expect(splitCall(segments, 70)).toEqual([
      { text: "Support, this is Dana. Unit seven trips on high pressure.", from: 0, to: 6 },
      { text: "Is the condenser fan running?", from: 6, to: 9 },
    ]);
  });
});
