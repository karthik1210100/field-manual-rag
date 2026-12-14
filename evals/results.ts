/** Reads the saved answers and scores them. No model and no index is needed, so this also runs in CI. */
import { placeCited } from "../src/evidence.ts";
import { judge, type Outcome } from "../src/judge.ts";
import type { Version } from "../src/library.ts";
import raw from "./questions.json";
import type { Answered, Question, Split } from "./types.ts";

export const QUESTIONS = raw as Question[];
export const VERSIONS: Version[] = ["pictures", "captions"];
export type Judged = { question: Question; row: Answered; outcome: Outcome };

export const readRows = async <T>(path: string) => Bun.JSONL.parse(await Bun.file(new URL(path, import.meta.url)).text()) as T[];

export async function judged(split: Split, version: Version, run = 1): Promise<Judged[]> {
  const rows = new Map((await readRows<Answered>(`results/${split}-${version}-${run}.jsonl`)).map((row) => [row.id, row]));
  return QUESTIONS.filter((q) => q.split === split).map((question) => {
    const row = rows.get(question.id);
    if (!row) throw new Error(`${version} has no saved answer for ${question.id}`);
    return { question, row, outcome: judge(question, row.answer, placeCited(row.answer, row.pieces)) };
  });
}
