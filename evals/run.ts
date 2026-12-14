/**
 * Asks every question of one split, one at a time so that the times are honest, and saves what happened.
 *   bun evals/run.ts <pictures|captions> <dev|eval> [run]
 * The ship gates are judged on run 1. Later runs only show how much the model's answers move by themselves.
 *   bun evals/run.ts pictures eval same-rule
 * Added after the review: the picture questions only, with the caption version's rule for choosing the six places.
 */
import { ask } from "../src/ask.ts";
import { resume } from "../src/batch.ts";
import { placeCited } from "../src/evidence.ts";
import { judge } from "../src/judge.ts";
import { openLibrary, type Version } from "../src/library.ts";
import { SEATS, WORDS_ONLY } from "../src/retrieve.ts";
import questions from "./questions.json";
import { counts } from "./score.ts";
import type { Question, Split } from "./types.ts";

const [version, split, run = "1"] = process.argv.slice(2) as [Version, Split, string?];
const sameRule = run === "same-rule";
const asked = (questions as Question[]).filter((q) => q.split === split && (!sameRule || q.kind === "picture"));
const library = await openLibrary(version, sameRule ? WORDS_ONLY : SEATS);
await library.find("Warm up the encoders, so that the first question is not slower than the rest.");

const rows = await resume(`evals/results/${split}-${version}-${run}.jsonl`, asked, ({ question }) => ask(library, question), { workers: 1 });
const outcomes = asked.flatMap((q) => rows.filter(({ id }) => id === q.id).map((row) => judge(q, row.answer, placeCited(row.answer, row.pieces))));
console.log(version, split, run, counts(outcomes), `$${rows.reduce((sum, { costUsd }) => sum + costUsd, 0).toFixed(3)}`);
process.exit(0);
