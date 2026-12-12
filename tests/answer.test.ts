import { describe, expect, test } from "bun:test";
import { withCheckedCitation, type Answer } from "../src/answer.ts";

const said = (cite: string): Answer => ({ canTell: true, answer: "11,800 cfm", value: 11800, unit: "cfm", cite });

describe("withCheckedCitation", () => {
  test("keeps an answer whose evidence was really shown, and tidies the label", () => {
    expect(withCheckedCitation(said("[E2.1]"), ["E1", "E2.1"])).toEqual(said("E2.1"));
  });
  test("withholds an answer that cites something never shown, or nothing", () => {
    for (const cite of ["E9", "", "page 13"]) expect(withCheckedCitation(said(cite), ["E1", "E2.1"]).canTell).toBe(false);
  });
});
