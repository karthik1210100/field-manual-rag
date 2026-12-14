import { describe, expect, test } from "bun:test";
import { judge, type Expected } from "../src/judge.ts";
import type { Answer } from "../src/answer.ts";

const said = (over: Partial<Answer>): Answer => ({ canTell: true, answer: "", value: null, unit: "", cite: "E1", ...over });
const at = (expected: Expected, places = ["fans/47"]) => ({ expected, places });

describe("a number read off a chart", () => {
  const want = at({ number: 11800, tolerance: 300 });
  const reads = (value: number) => said({ answer: `About ${value.toLocaleString("en-US")} cfm.`, value });
  test("is right inside the tolerance and wrong outside it", () => {
    expect(judge(want, reads(12100), "fans/47")).toBe("right");
    expect(judge(want, reads(12101), "fans/47")).toBe("wrong");
  });
  test("an answer with no number in it is wrong, not 'cannot tell'", () => {
    expect(judge(want, said({ answer: "It depends on the duct." }), "fans/47")).toBe("wrong");
  });
  test("refusing is its own outcome, even if a number slipped in", () => {
    expect(judge(want, said({ canTell: false, value: 11800 }), undefined)).toBe("cannot tell");
  });
});

// Added after the review: the reviewer's crafted answers were all judged right.
describe("a right answer must come from a right place, and say what it means", () => {
  const want = at({ number: 48, tolerance: 5 });
  test("the right number cited from a page that does not hold it is wrong", () => {
    expect(judge(want, said({ answer: "About 48 percent.", value: 48 }), "hvac-controls/98")).toBe("wrong");
    expect(judge(want, said({ answer: "About 48 percent.", value: 48 }), "photo-07")).toBe("wrong");
  });
  test("a value that the answer's own words contradict is wrong", () => {
    expect(judge(want, said({ answer: "It draws about 90 percent of full load power.", value: 48 }), "fans/47")).toBe("wrong");
  });
  test("numbers are found however they are written", () => {
    expect(judge(at({ number: 2400, tolerance: 125 }), said({ answer: "Expect about 2,400 fpm.", value: 2400 }), "fans/47")).toBe("right");
    expect(judge(at({ number: 0.7, tolerance: 0.025 }), said({ answer: "About 0.70 psia.", value: 0.7 }), "fans/47")).toBe("right");
  });
  test("a moment of a call belongs to its call", () => {
    expect(judge(at({ number: 208, tolerance: 0 }, ["call-05"]), said({ answer: "The 208 V tap.", value: 208 }), "call-05/2")).toBe("right");
    expect(judge(at({ number: 208, tolerance: 0 }, ["call-05"]), said({ answer: "The 208 V tap.", value: 208 }), "call-06/2")).toBe("wrong");
  });
});

describe("words", () => {
  const want = at({ words: [["370"], ["410"]] });
  test("every group must be matched", () => {
    expect(judge(want, said({ answer: "370 to 410 psig" }), "fans/47")).toBe("right");
    expect(judge(want, said({ answer: "about 370 psig" }), "fans/47")).toBe("wrong");
  });
  test("any spelling in a group will do, whatever the case", () => {
    expect(judge(at({ words: [["clockwise rotation", "turns right"]] }), said({ answer: "It TURNS RIGHT." }), "fans/47")).toBe("right");
  });
  test("only whole words count, so 17 is not found inside 170", () => {
    expect(judge(at({ words: [["17"]] }), said({ answer: "170 volts" }), "fans/47")).toBe("wrong");
    expect(judge(at({ words: [["17"]] }), said({ answer: "17 volts" }), "fans/47")).toBe("right");
  });
  // Added after the review.
  test("a word the answer denies does not count", () => {
    expect(judge(at({ words: [["right"]] }), said({ answer: "The left pole has burned black; the right pole looks fine." }), "fans/47")).toBe("wrong");
    expect(judge(at({ words: [["L1"], ["L2"]] }), said({ answer: "Lines L1 and L3 feed it; L2 does not." }), "fans/47")).toBe("wrong");
    expect(judge(at({ words: [["4", "four"]] }), said({ answer: "The cold control goes to terminal 2, not 4." }), "fans/47")).toBe("wrong");
    expect(judge(at({ words: [["backwards"]] }), said({ answer: "The fan was not running backwards; the coil was dirty." }), "fans/47")).toBe("wrong");
  });
  test("a word stated first, with more said after it, still counts", () => {
    expect(judge(at({ words: [["right"]] }), said({ answer: "The right pole is burned black. The left one is not." }), "fans/47")).toBe("right");
    expect(judge(at({ words: [["L1"], ["L2"]] }), said({ answer: "It is fed from L1 and L2; L3 is not used." }), "fans/47")).toBe("right");
  });
});

describe("a question the corpus cannot answer", () => {
  test("saying so is right, and any answer is wrong", () => {
    expect(judge(at("not in the corpus", []), said({ canTell: false }), undefined)).toBe("right");
    expect(judge(at("not in the corpus", []), said({ answer: "42 psig", value: 42 }), "fans/47")).toBe("wrong");
  });
});
