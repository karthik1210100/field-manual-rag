/**
 * Turns the saved answers into the tables in README.md, so no number is typed by hand.
 *   bun evals/report.ts          exit 1 if the README does not match the saved answers
 *   bun evals/report.ts --write  update it
 */
import type { Outcome } from "../src/judge.ts";
import type { Version } from "../src/library.ts";
import { candidates, hitAt } from "../src/retrieve.ts";
import { type Judged, judged, readRows, VERSIONS } from "./results.ts";
import { checkable, counts, pairedChance, percentile } from "./score.ts";
import type { Kind } from "./types.ts";

const KINDS: [Kind, string][] = [
  ["picture", "Only in a picture"], ["text", "In the text of a manual"], ["photo", "In a photo"], ["call", "In a call"], ["nothing", "Nowhere, so it must refuse"],
];
const OUTCOMES: Outcome[] = ["right", "wrong", "cannot tell"];
const START = "<!-- results -->", END = "<!-- /results -->";

const all = Object.fromEntries(await Promise.all(VERSIONS.map(async (v) => [v, await judged("eval", v)]))) as Record<Version, Judged[]>;
const textOnly = await readRows<{ id: string; outcome: Outcome; costUsd: number }>("results/text-only.jsonl");
const captions = await readRows<{ usage: { costUsd: number } }>("../corpus/captions.jsonl");

const ofKind = (version: Version, kind?: Kind) => all[version].filter(({ question }) => !kind || question.kind === kind);
const tally = (version: Version, kind?: Kind) => counts(ofKind(version, kind).map(({ outcome }) => outcome));
/** Times, costs and chances are rounded up, so that rounding never flatters. */
const seconds = (ms: number) => (Math.ceil(ms / 100) / 10).toFixed(1);
const dollars = (costs: number[]) => (Math.ceil(100 * costs.reduce((sum, cost) => sum + cost, 0)) / 100).toFixed(2);

function markdown(head: string[], rows: (string | number)[][]) {
  const line = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;
  return [line(head), line(head.map((_, i) => (i ? "---:" : "---"))), ...rows.map(line)].join("\n");
}

/** Right, wrong and refused, for each kind of question. The demo page shows the same table. */
export const answerTable = {
  head: ["Where the answer is", "Questions", ...["Pictures", "Captions"].flatMap((v) => OUTCOMES.map((o) => `${v}: ${o}`))],
  rows: [...KINDS, [undefined, "All"] as const].map(([kind, name]) =>
    [name, ofKind("pictures", kind).length, ...VERSIONS.flatMap((v) => OUTCOMES.map((o) => tally(v, kind)[o]))]),
};

function judgeGates() {
  const ours = all.pictures, drawn = ofKind("pictures", "picture");
  const textWins = new Set(textOnly.filter(({ outcome }) => outcome === "right").map(({ id }) => id.split("/")[0]));
  const textFails = drawn.filter(({ question }) => !textWins.has(question.id)).length;
  const lead = tally("pictures", "picture").right - tally("captions", "picture").right;
  const cited = ours.filter(({ row }) => checkable(row)).length, slow = percentile(ours.map(({ row }) => row.ms.total), 95), { wrong } = tally("pictures");
  return [
    { gate: "S1. The test is fair", mark: "40 questions, 15 that text cannot answer", result: `${ours.length} questions, ${textFails} that text cannot answer`, pass: ours.length === 40 && textFails >= 15 },
    { gate: "S2. Pictures beat captions", mark: "at least 5 more right, of 15", result: `${Math.abs(lead)} ${lead < 0 ? "fewer" : "more"} right`, pass: lead >= 5 },
    { gate: "S3. Every answer can be checked", mark: "all cite evidence that was shown, with a crop", result: `${cited} of ${ours.length}`, pass: cited === ours.length },
    { gate: "S4. Fast enough", mark: "95% in under 6 seconds", result: `${seconds(slow)} seconds`, pass: slow < 6000 },
    { gate: "S5. Safe to act on", mark: "at most 4 wrong, of 40", result: `${wrong} wrong`, pass: wrong <= 4 },
  ];
}
export const gates = judgeGates();

function finding() {
  const LANES = { picture: ["picture", "caption"], text: ["text", "text"], photo: ["photo", "caption"], call: ["call", "call"], nothing: [] } as const;
  const rows = KINDS.filter(([kind]) => kind !== "nothing").flatMap(([kind, name]) => VERSIONS.map((version, v) => {
    const group = ofKind(version, kind), lane = LANES[kind][v]!;
    const hits = (ranking: (j: Judged) => string[], k: number) => group.filter((j) => hitAt(ranking(j), j.question.places, k)).length;
    const own = ({ row }: Judged) => row.lanes[lane] ?? [], merged = ({ row }: Judged) => candidates(row.lanes);
    return [`${name}, ${version}`, group.length, hits(own, 5), hits(own, 20), hits(merged, 5), hits(merged, 20), hits(({ row }) => row.evidence, Infinity)];
  }));
  return markdown(["Where the answer is, version", "Questions", "Own search, top 5", "Own search, top 20", "Merged, top 5", "Merged, top 20", "Shown to the model"], rows);
}

function speed() {
  const stages = [
    ["search", "The searches, side by side"], ["rerank", "Rerank"], ["crops", "Cut out the figures"], ["answer", "Write the answer"], ["api", "of which the model itself"], ["total", "Whole question"],
  ] as const;
  return markdown(["Seconds", ...VERSIONS.flatMap((v) => [`${v}: middle`, `${v}: 95%`])], stages.map(([stage, name]) =>
    [name, ...VERSIONS.flatMap((v) => [50, 95].map((p) => seconds(percentile(all[v].map(({ row }) => row.ms[stage]), p))))]));
}

function results() {
  const right = (version: Version) => ofKind(version, "picture").filter(({ outcome }) => outcome === "right").map(({ question }) => question.id);
  const ours = right("pictures"), theirs = right("captions");
  const onlyOurs = ours.filter((id) => !theirs.includes(id)).length, onlyTheirs = theirs.filter((id) => !ours.includes(id)).length;
  return `${markdown(["Ship gate", "Pass mark", "Result", ""], gates.map(({ gate, mark, result, pass }) => [gate, mark, result, pass ? "pass" : "**fail**"]))}

**Answers.** "Pictures" is this project. "Captions" is the same code with every picture turned into words.

${markdown(answerTable.head, answerTable.rows)}

On the picture questions, ${onlyOurs} were right with pictures alone and ${onlyTheirs} with captions alone. If the two versions were
equally good, a split at least that uneven would come up by luck ${Math.ceil(100 * pairedChance(onlyOurs, onlyTheirs))}% of the time (sign test).

**Finding the page.** How often a right page, photo or call was near the top.

${finding()}

**Time.** By the wall clock, one question at a time, including the start-up of the Claude CLI.

${speed()}

These ${all.pictures.length + all.captions.length} answers cost $${dollars(VERSIONS.flatMap((v) => all[v].map(({ row }) => row.costUsd)))}. Writing the ${captions.length} captions cost $${dollars(captions.map(({ usage }) => usage.costUsd))}.`;
}

if (import.meta.main) {
  const path = new URL("../README.md", import.meta.url), readme = await Bun.file(path).text();
  const start = readme.indexOf(START) + START.length, end = readme.indexOf(END);
  if (end < start) throw new Error(`README.md has no ${START} and ${END}`);
  const updated = `${readme.slice(0, start)}\n${results()}\n${readme.slice(end)}`;
  if (process.argv.includes("--write")) await Bun.write(path, updated);
  else if (updated !== readme) throw new Error("README.md does not match the saved results. Run: bun evals/report.ts --write");
  console.log("README.md matches the saved results");
}
