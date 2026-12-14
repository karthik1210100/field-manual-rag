import { expect, test } from "bun:test";
import { gather, passageBox, pin, placeOf, rankPlaces } from "../src/evidence.ts";
import type { Chunk, Word } from "../src/types.ts";

const word = (text: string, left: number, top: number): Word => ({ text, box: [left, top, left + 0.1, top + 0.02] });
const passage = (page: number, n: number, text = "oil"): Chunk => ({ id: `fans/${page}/t${n}`, modality: "text", source: "fans", page, text, box: [0, 0, 1, 0.1] });
const picture = (page: number): Chunk => ({
  id: `fans/${page}/p`, modality: "picture", source: "fans", page, text: "", figures: [{ box: [0, 0.5, 1, 1], label: "Figure 2" }, { box: [0, 0, 0.5, 0.2], label: "" }],
});
const photo: Chunk = { id: "photo-01", modality: "photo", source: "photo-01", text: "" };
const moment: Chunk = { id: "call-01/2", modality: "call", source: "call-01", text: "It trips at noon.", from: 12, to: 20 };

test("a passage gets the box around its own words, wherever the spaces fall", () => {
  const words = [word("Check the", 0.1, 0.1), word("belt.", 0.3, 0.1), word("Check the", 0.1, 0.5), word("drain pan.", 0.3, 0.52)];
  expect(passageBox("Check the drain pan.", words)).toEqual([0.1, 0.5, 0.4, 0.54]);
});

test("a passage that cannot be found gets the whole page, not a wrong crop", () => {
  expect(passageBox("Grease the bearing.", [word("Check the belt.", 0.1, 0.1)])).toEqual([0, 0, 1, 1]);
});

test("a passage and the picture of its page are one place, a photo and a moment of a call are their own", () => {
  expect([passage(5, 1), picture(5), photo, moment].map(placeOf)).toEqual(["fans/5", "fans/5", "photo-01", "call-01/2"]);
});

test("every part of a photo's caption belongs to the photo, so a long caption does not take several seats", () => {
  const part = (n: number): Chunk => ({ id: `photo-01/${n}`, modality: "caption", source: "photo-01", text: "A burned contactor." });
  expect([part(1), part(3)].map(placeOf)).toEqual(["photo-01", "photo-01"]);
});

test("a place is as good as its best passage", () => {
  const found = [passage(1, 1), passage(2, 1), passage(1, 2)];
  expect(rankPlaces(found, [0.1, 0.5, 0.9])).toEqual(["fans/1", "fans/2"]);
});

test("every passage, figure, photo and moment gets its own label, under the place it belongs to", () => {
  const all = [passage(5, 1), passage(5, 2), picture(5), passage(6, 1), photo, moment];
  expect(gather(["call-01/2", "fans/5", "photo-01"], all).map(({ label, place, figure }) => [label, place, figure])).toEqual([
    ["E1.1", "call-01/2", undefined], ["E2.1", "fans/5", undefined], ["E2.2", "fans/5", undefined], ["E2.3", "fans/5", 0], ["E2.4", "fans/5", 1], ["E3.1", "photo-01", undefined],
  ]);
});

test("a page with many drawings shows the largest ones only", () => {
  const busy: Chunk = { ...picture(7), figures: [0.1, 0.3, 0.2, 0.4].map((height) => ({ box: [0, 0, 1, height], label: "" })) };
  expect(gather(["fans/7"], [busy], 3).map((piece) => piece.figure)).toEqual([1, 2, 3]);
});

test("a citation says exactly where to look: a box on a page, a whole photo, or seconds of a call", () => {
  const pins = gather(["fans/5", "photo-01", "call-01/2"], [passage(5, 1), picture(5), photo, moment]).map(pin);
  expect(pins).toEqual([
    { label: "E1.1", place: "fans/5", box: [0, 0, 1, 0.1] },
    { label: "E1.2", place: "fans/5", box: [0, 0.5, 1, 1], name: "Figure 2" },
    { label: "E1.3", place: "fans/5", box: [0, 0, 0.5, 0.2] },
    { label: "E2.1", place: "photo-01" },
    { label: "E3.1", place: "call-01/2", from: 12, to: 20 },
  ]);
});
