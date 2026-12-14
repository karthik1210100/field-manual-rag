import { expect, test } from "bun:test";
import { judged } from "../evals/results.ts";
import { chooseEvidence, hitAt, SEATS, WORDS_ONLY, type Seats } from "../src/retrieve.ts";

// Added after the review. The picture version gave the cross-encoder 3 of its 6 places and always kept one for a photo.
// The caption version gave it all 6. This replays both rules on the picture version's saved searches, with no model.
test("on the saved searches, the caption version's rule shows two more right pages for picture questions and loses none", async () => {
  const drawn = (await judged("eval", "pictures")).filter(({ question }) => question.kind === "picture");
  const shown = (seats: Seats) => drawn.filter(({ question, row }) => hitAt(chooseEvidence(row.lanes, row.read, seats), question.places, Infinity)).map(({ question }) => question.id);
  const before = shown(SEATS), after = shown(WORDS_ONLY);
  expect(before.length).toBe(10);
  expect(after.filter((id) => !before.includes(id))).toEqual(["pic-01", "pic-08"]);
  expect(before.filter((id) => !after.includes(id))).toEqual([]);
});
