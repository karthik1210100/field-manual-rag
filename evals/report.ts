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
const again = Object.fromEntries(await Promise.all(VERSIONS.map(async (v) => [v, await judged("eval", v, 2)]))) as Record<Version, Judged[]>;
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

/** Finding and reading apart: how often the right page reached the model, and how each version read the pages both saw. */
function findingAndReading() {
  const shown = (version: Version) =>
    new Set(ofKind(version, "picture").filter(({ row, question }) => hitAt(row.evidence, question.places, Infinity)).map(({ question }) => question.id));
  const ours = shown("pictures"), theirs = shown("captions"), both = [...ours].filter((id) => theirs.has(id));
  const right = (version: Version) => ofKind(version, "picture").filter(({ question, outcome }) => both.includes(question.id) && outcome === "right").length;
  return `Finding and reading apart: the right page reached the model for ${ours.size} of ${ofKind("pictures", "picture").length} picture questions with pictures, and ${theirs.size} with captions. On the ${both.length} where both versions saw it, pictures got ${right("pictures")} right and captions ${right("captions")}.`;
}

/** How many questions a second run of the same version judged differently. */
const moved = (version: Version) => all[version].filter(({ outcome }, i) => again[version][i]!.outcome !== outcome).length;

function results() {
  const right = (version: Version) => ofKind(version, "picture").filter(({ outcome }) => outcome === "right").map(({ question }) => question.id);
  const ours = right("pictures"), theirs = right("captions");
  const onlyOurs = ours.filter((id) => !theirs.includes(id)).length, onlyTheirs = theirs.filter((id) => !ours.includes(id)).length;
  return `${markdown(["Ship gate", "Pass mark", "Result", ""], gates.map(({ gate, mark, result, pass }) => [gate, mark, result, pass ? "pass" : "**fail**"]))}

**Answers.** "Pictures" is this project. "Captions" is the same code with every picture turned into words.

${markdown(answerTable.head, answerTable.rows)}

On the picture questions, ${onlyOurs} were right with pictures alone and ${onlyTheirs} with captions alone. If the two versions were
equally good, a split at least that uneven would come up by luck ${Math.ceil(100 * pairedChance(onlyOurs, onlyTheirs))}% of the time (sign test).

${findingAndReading()}

A second run, with nothing changed, gave a different outcome for ${moved("pictures")} of ${all.pictures.length} questions with pictures and ${moved("captions")} with captions. The gates use the first run.

**Finding the page.** How often a right page, photo or call was near the top.

${finding()}

**Time.** By the wall clock, one question at a time, including the start-up of the Claude CLI.

${speed()}

These ${all.pictures.length + all.captions.length} answers cost $${dollars(VERSIONS.flatMap((v) => all[v].map(({ row }) => row.costUsd)))}, and the second run $${dollars(VERSIONS.flatMap((v) => again[v].map(({ row }) => row.costUsd)))}. Writing the ${captions.length.toLocaleString("en-US")} captions cost $${dollars(captions.map(({ usage }) => usage.costUsd))}.`;
}

/** The tables behind the measured choices in docs/DESIGN.md. Only the tuning questions were used. */
async function tuning() {
  const read = (name: string) => Bun.file(new URL(`results/tuning-${name}.json`, import.meta.url)).json() as Promise<Record<string, number | null>[]>;
  const [searches, rerankers, seats] = await Promise.all(["searches", "rerankers", "seats"].map(read));
  const within = (ranks: (number | null)[], k: number) => ranks.filter((rank) => rank !== null && rank <= k).length;
  const options = (rows: Record<string, unknown>[]) => Object.keys(rows[0]!).filter((key) => !["id", "places"].includes(key) && !key.endsWith(", ms"));
  const ranks = (rows: Record<string, number | null>[], option: string) => rows.map((row) => row[option] ?? null);
  return `**Which search finds a chart.** Where each search ranks the right page for the ${searches!.length} picture tuning questions, out of every page.

${markdown(["Search", "Right page first", "In the top 5", "In the top 20"], options(searches!).map((o) => [o, ...[1, 5, 20].map((k) => within(ranks(searches!, o), k))]))}

**Which cross-encoder.** The same 20 candidate places for each of the ${rerankers!.length} tuning questions that have words to read.

${markdown(["Cross-encoder", "Right place first", "In the top 3", "Seconds, middle", "Seconds, slowest"], options(rerankers!).map((o) => {
    const ms = rerankers!.map((row) => row[`${o}, ms`]!);
    return [o, within(ranks(rerankers!, o), 1), within(ranks(rerankers!, o), 3), seconds(percentile(ms, 50)), seconds(Math.max(...ms))];
  }))}

**How many seats each judge gets.** Tuning questions whose right place was among the places shown to the model, of ${seats![0]!.of}.

${markdown(["Words", "Page search", "Photo search", "Picture", "Text", "Photo", "Call", "All"], seats!.map((row) =>
    [row.read!, row.seen!, row.photo!, row.picture!, row.text!, row.photoFound!, row.call!, row.all!]))}`;
}

/** Puts `body` between the two markers in a file. Without --write it only checks that the file already says so. */
async function between(file: string, start: string, end: string, body: string) {
  const path = new URL(file, import.meta.url), text = await Bun.file(path).text();
  const from = text.indexOf(start) + start.length, to = text.indexOf(end);
  if (to < from) throw new Error(`${file} has no ${start} and ${end}`);
  const updated = `${text.slice(0, from)}\n${body}\n${text.slice(to)}`;
  if (process.argv.includes("--write")) await Bun.write(path, updated);
  else if (updated !== text) throw new Error(`${file} does not match the saved results. Run: bun evals/report.ts --write`);
}

if (import.meta.main) {
  await between("../README.md", START, END, results());
  await between("../docs/DESIGN.md", "<!-- tuning -->", "<!-- /tuning -->", await tuning());
  console.log("README.md and docs/DESIGN.md match the saved results");
}
