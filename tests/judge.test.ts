import { describe, expect, test } from "bun:test";
import { judge, type Expected } from "../src/judge.ts";
import type { Answer } from "../src/answer.ts";

const said = (over: Partial<Answer>): Answer => ({ canTell: true, answer: "", value: null, unit: "", cite: "E1", ...over });

describe("a number read off a chart", () => {
  const want: Expected = { number: 11800, tolerance: 300 };
  test("is right inside the tolerance and wrong outside it", () => {
    expect(judge(want, said({ value: 12100 }))).toBe("right");
    expect(judge(want, said({ value: 12101 }))).toBe("wrong");
  });
  test("an answer with no number in it is wrong, not 'cannot tell'", () => {
    expect(judge(want, said({ answer: "It depends on the duct." }))).toBe("wrong");
  });
  test("refusing is its own outcome, even if a number slipped in", () => {
    expect(judge(want, said({ canTell: false, value: 11800 }))).toBe("cannot tell");
  });
});

describe("words", () => {
  const want: Expected = { words: [["370"], ["410"]] };
  test("every group must be matched", () => {
    expect(judge(want, said({ answer: "370 to 410 psig" }))).toBe("right");
    expect(judge(want, said({ answer: "about 370 psig" }))).toBe("wrong");
  });
  test("any spelling in a group will do, whatever the case", () => {
    expect(judge({ words: [["clockwise rotation", "turns right"]] }, said({ answer: "It TURNS RIGHT." }))).toBe("right");
  });
  test("only whole words count, so 17 is not found inside 170", () => {
    expect(judge({ words: [["17"]] }, said({ answer: "170 volts" }))).toBe("wrong");
    expect(judge({ words: [["17"]] }, said({ answer: "17 volts" }))).toBe("right");
  });
});

describe("a question the corpus cannot answer", () => {
  test("saying so is right, and any answer is wrong", () => {
    expect(judge("not in the corpus", said({ canTell: false }))).toBe("right");
    expect(judge("not in the corpus", said({ answer: "42 psig", value: 42 }))).toBe("wrong");
  });
});
