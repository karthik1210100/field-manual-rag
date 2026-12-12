import { expect, test } from "bun:test";
import { candidates, hitAt, seat } from "../src/retrieve.ts";

test("a page found by its words and by its picture goes to the front", () => {
  expect(candidates({ text: ["fans/1", "fans/2"], picture: ["pumps/9", "fans/2"], call: ["call-03/1"] }, 3)).toEqual(["fans/2", "fans/1", "pumps/9"]);
});

test("each judge fills its own seats, and a place already seated does not use up a second one", () => {
  const read = ["fans/1", "fans/2", "fans/3"], seen = ["fans/1", "pumps/9", "pumps/8"], photos = ["photo-04", "photo-05"];
  expect(seat([[read, 2], [seen, 2], [photos, 1]])).toEqual(["fans/1", "pumps/9", "photo-04", "fans/2", "pumps/8"]);
});

test("a judge with too few places leaves its seats empty", () => {
  expect(seat([[["fans/1"], 3], [[], 2]])).toEqual(["fans/1"]);
});

test("a question is found when any of its source places is high enough", () => {
  const ranked = ["fans/1", "call-02/4", "fans/3"];
  expect(hitAt(ranked, ["fans/3"], 2)).toBe(false);
  expect(hitAt(ranked, ["fans/3", "fans/1"], 2)).toBe(true);
  // A call is cited by the moment, but any moment of the right call counts as finding it.
  expect(hitAt(ranked, ["call-02"], 2)).toBe(true);
  expect(hitAt(["fans/13"], ["fans/1"], 5)).toBe(false);
});
