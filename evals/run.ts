/**
 * Asks every question of one split, one at a time so that the times are honest, and saves what happened.
 *   bun evals/run.ts <pictures|captions> <dev|eval> [model]
 */
import { ask } from "../src/ask.ts";
import { resume } from "../src/batch.ts";
import { judge } from "../src/judge.ts";
import { openLibrary, type Version } from "../src/library.ts";
import questions from "./questions.json";
import { counts } from "./score.ts";
import type { Question, Split } from "./types.ts";

const [version, split, model = "haiku"] = process.argv.slice(2) as [Version, Split, string?];
const asked = (questions as Question[]).filter((q) => q.split === split);
const library = await openLibrary(version);
await library.find("Warm up the encoders, so that the first question is not slower than the rest.");

const rows = await resume(`evals/results/${split}-${version}-${model}.jsonl`, asked, ({ question }) => ask(library, question, model), { workers: 1 });
const outcomes = asked.flatMap((q) => rows.filter(({ id }) => id === q.id).map((row) => judge(q.expected, row.answer)));
console.log(version, split, model, counts(outcomes), `$${rows.reduce((sum, { costUsd }) => sum + costUsd, 0).toFixed(3)}`);
process.exit(0);
