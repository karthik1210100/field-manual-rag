import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import photos from "../corpus/photos.json";
import { MANUALS, mayCopyPage } from "../src/corpus.ts";

// Added after the review: the two DOE sourcebooks were made with trade bodies and carry material credited to companies.
test("the pages of the two sourcebooks are linked, not copied", () => {
  expect(MANUALS.filter(({ copyPages }) => !copyPages).map(({ id }) => id)).toEqual(["fans", "pumps"]);
  expect(mayCopyPage("fans/47")).toBe(false);
  expect(mayCopyPage("hvac-controls/89")).toBe(true);
});

test("every image kept for the demo is a listed photo or a page that may be copied", () => {
  const kept = readdirSync(new URL("../web/pages", import.meta.url)).map((file) => file.replace(/\.jpg$/, ""));
  const allowed = (name: string) => photos.some(({ id }) => id === name) || mayCopyPage(name.replace(/-(\d+)$/, "/$1"));
  expect(kept.filter((name) => !allowed(name))).toEqual([]);
});
