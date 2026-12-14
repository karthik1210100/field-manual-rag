/**
 * Proves that the picture questions need the picture. The model gets all the text of the right page, and of the pages
 * before and after it, but no image. It tries three times. A question that it gets right even once is not a picture question.
 */
import { Answer, withCheckedCitation } from "../src/answer.ts";
import { show, SYSTEM } from "../src/ask.ts";
import { resume } from "../src/batch.ts";
import { askClaude, MODEL } from "../src/claude.ts";
import { loadChunks } from "../src/corpus.ts";
import { gather } from "../src/evidence.ts";
import { judge } from "../src/judge.ts";
import questions from "./questions.json";
import type { Question } from "./types.ts";

const TRIES = 3;
const chunks = (await loadChunks()).filter(({ modality }) => modality === "text");
const withNeighbours = (place: string) => {
  const [manual, page] = place.split("/") as [string, string];
  return [0, -1, 1].map((step) => `${manual}/${Number(page) + step}`);
};

const tries = (questions as Question[]).filter(({ kind }) => kind === "picture")
  .flatMap((q) => Array.from({ length: TRIES }, (_, i) => ({ ...q, id: `${q.id}/${i + 1}` })));
const rows = await resume("evals/results/text-only.jsonl", tries, async ({ question, places, expected }) => {
  const pieces = gather([...new Set(places.flatMap(withNeighbours))], chunks);
  const { value, usage, model } = await askClaude(MODEL, SYSTEM, [...await show(pieces), { text: `Question: ${question}` }], Answer);
  const answer = withCheckedCitation(value, pieces.map(({ label }) => label));
  // Any page it was given counts: the test asks whether text can answer, not whether it cites the figure's page.
  const outcome = judge({ expected, places: pieces.map(({ place }) => place) }, answer, pieces.find(({ label }) => label === answer.cite)?.place);
  return { outcome, answer: answer.answer, said: value, model, costUsd: usage.costUsd };
});
for (const { id, outcome, answer } of rows.toSorted((a, b) => a.id.localeCompare(b.id))) console.log(id, outcome, outcome === "cannot tell" ? "" : answer);
console.log(`$${rows.reduce((sum, { costUsd }) => sum + costUsd, 0).toFixed(3)}`);
