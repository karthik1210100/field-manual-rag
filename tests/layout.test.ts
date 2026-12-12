import { expect, test } from "bun:test";
import { parseLayout } from "../src/pdf.ts";

const word = (text: string, x: number, y: number) => `<word xMin="${x}" yMin="${y}" xMax="${x + 10}" yMax="${y + 10}">${text}</word>`;
const page = (body: string) => `<page width="100.0" height="200.0">${body}</page>`;

test("each page gives its words with their boxes as fractions, and its text line by line", () => {
  const html = `<html><doc>${page(`<block><line>${word("Check", 10, 20)} ${word("fan.", 25, 20)}</line><line>${word("Stop.", 10, 40)}</line></block>`)}${page("")}</doc></html>`;
  expect(parseLayout(html)).toEqual([
    { text: "Check fan.\nStop.", words: [{ text: "Check", box: [0.1, 0.1, 0.2, 0.15] }, { text: "fan.", box: [0.25, 0.1, 0.35, 0.15] }, { text: "Stop.", box: [0.1, 0.2, 0.2, 0.25] }] },
    { text: "", words: [] },
  ]);
});

test("escaped characters come back as themselves", () => {
  expect(parseLayout(page(`<line>${word("5 &lt; 8 &amp;&quot;", 0, 0)}</line>`))[0]!.text).toBe('5 < 8 &"');
});
