/**
 * Turns the saved answers into the tables in README.md, so no number is typed by hand.
 *   bun evals/report.ts          exit 1 if the README does not match the saved answers
 *   bun evals/report.ts --write  update it
 */
import { placeCited } from "../src/evidence.ts";
import { judge, type Outcome } from "../src/judge.ts";
import type { Version } from "../src/library.ts";
import { candidates, chooseEvidence, hitAt, K, SEATS, type Seats, WORDS_ONLY } from "../src/retrieve.ts";
import { type Judged, judged, QUESTIONS, readRows, VERSIONS } from "./results.ts";
import { citesWithCrop, counts, pairedChance, percentile } from "./score.ts";
import type { Answered, Kind } from "./types.ts";

const KINDS: [Kind, string][] = [
  ["picture", "Only in a picture"], ["text", "In the text of a manual"], ["photo", "In a photo"], ["call", "In a call"], ["nothing", "Nowhere, so it must refuse"],
];
const OUTCOMES: Outcome[] = ["right", "wrong", "cannot tell"];
const START = "<!-- results -->", END = "<!-- /results -->";

const all = Object.fromEntries(await Promise.all(VERSIONS.map(async (v) => [v, await judged("eval", v)]))) as Record<Version, Judged[]>;
const again = Object.fromEntries(await Promise.all(VERSIONS.map(async (v) => [v, await judged("eval", v, 2)]))) as Record<Version, Judged[]>;
const textOnly = await readRows<{ id: string; outcome: Outcome; costUsd: number }>("results/text-only.jsonl");
const captions = await readRows<{ usage: { costUsd: number } }>("../corpus/captions.jsonl");
// Added after the review.
const sameRule = await readRows<Answered>("results/eval-pictures-same-rule.jsonl");
type Size = { version: Version; id: string; pieces: number; characters: number; images: number };
const evidenceSize = await Bun.file(new URL("results/evidence-size.json", import.meta.url)).json() as Size[];
const transcripts = await Bun.file(new URL("../corpus/transcripts.json", import.meta.url)).json() as { source: string }[];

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
  const citing = ours.filter(({ row }) => row.answer.canTell), cropped = citing.filter(({ row }) => citesWithCrop(row)).length;
  const slow = percentile(ours.map(({ row }) => row.ms.total), 95), { wrong } = tally("pictures");
  return [
    { gate: "S1. The test is fair", mark: "40 questions, 15 that text cannot answer", result: `${ours.length} questions, ${textFails} that text cannot answer`, pass: ours.length === 40 && textFails >= 15 },
    { gate: "S2. Pictures beat captions", mark: "at least 5 more right, of 15", result: `${Math.abs(lead)} ${lead < 0 ? "fewer" : "more"} right`, pass: lead >= 5 },
    // Applied as written after the review: "every answer" includes the ones that say "I cannot tell", and they cite nothing.
    {
      gate: "S3. Every answer can be checked", mark: "every answer cites evidence that was shown, with a crop",
      result: `${cropped} of ${citing.length} citing answers; ${ours.length - citing.length} cite nothing`, pass: cropped === ours.length,
    },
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

**Answers.** "Pictures" is this project. "Captions" is the same code with every picture turned into words, and one
rule that differs: there the cross-encoder fills all six places, because everything is words. The picture version gives
it three, two to the page search and one to the photo search. The review below shows what that rule cost.

${markdown(answerTable.head, answerTable.rows)}

On the picture questions, ${onlyOurs} were right with pictures alone and ${onlyTheirs} with captions alone. If the two versions were
equally good, a split at least that uneven would come up by luck ${Math.ceil(100 * pairedChance(onlyOurs, onlyTheirs))}% of the time (sign test).

${findingAndReading()}

A second run, with nothing changed, gave a different outcome for ${moved("pictures")} of ${all.pictures.length} questions with pictures and ${moved("captions")} with captions. The gates use the first run.

**Finding the page.** How often a right page, photo or call was near the top.

${finding()}

**Time.** By the wall clock, one question at a time, including the start-up of the Claude CLI.

${speed()}

These ${all.pictures.length + all.captions.length} answers cost $${dollars(VERSIONS.flatMap((v) => all[v].map(({ row }) => row.costUsd)))}, and the second run $${dollars(VERSIONS.flatMap((v) => again[v].map(({ row }) => row.costUsd)))}. Writing the ${captions.length.toLocaleString("en-US")} captions cost $${dollars(captions.map(({ usage }) => usage.costUsd))}.

${afterReview()}`;
}

const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10 < 4 ? n % 10 : 0]}`;

/** Checks and one run added after an outside review. They sit beside the recorded results and change no gate but S3. */
function afterReview() {
  const drawn = ofKind("pictures", "picture"), ids = (list: Judged[]) => list.map(({ question }) => question.id);
  const shownBy = (seats: Seats) => drawn.filter(({ question, row }) => hitAt(chooseEvidence(row.lanes, row.read, seats), question.places, Infinity));
  const own = ids(shownBy(SEATS)), theirs = ids(shownBy(WORDS_ONLY)), gained = theirs.filter((id) => !own.includes(id));
  const rerun = counts(sameRule.map((row) => judge(QUESTIONS.find(({ id }) => id === row.id)!, row.answer, placeCited(row.answer, row.pieces))));
  const recorded = tally("captions", "picture");
  const size = (version: Version, key: "pieces" | "characters" | "images") =>
    percentile(evidenceSize.filter((row) => row.version === version).map((row) => row[key]), 50).toLocaleString("en-US");
  const corrected = QUESTIONS.filter((q) => q.corrected).map((q) => `${q.id}, ${q.corrected}`);
  const callCites = ofKind("pictures", "call").flatMap(({ row }) => row.pieces.filter(({ label, place }) => label === row.answer.cite && place.startsWith("call-")));
  const stretches = Object.values(Object.groupBy(transcripts, ({ source }) => source)).map((parts) => parts!.length);
  const missed = drawn.filter(({ question, row }) => !hitAt(row.evidence, question.places, Infinity)).map(({ question, row }) => {
    const rank = (list: string[] = []) => list.findIndex((place) => hitAt([place], question.places, 1)) + 1;
    const read = rank(row.read), merged = rank(candidates(row.lanes, Infinity));
    const name = { text: "text", picture: "page", photo: "photo", call: "call", caption: "caption" } as Record<string, string>;
    const lanes = Object.entries(row.lanes).filter(([, list]) => rank(list) > 0).map(([lane, list]) => `the ${name[lane]} search put it ${ordinal(rank(list))}`);
    if (read > 0) return `${question.id}: the cross-encoder put it ${ordinal(read)}, but it had only ${SEATS.read} places to fill`;
    return `${question.id}: ${lanes.length ? `${lanes.join(" and ")}, and merging put it ${ordinal(merged)}, past the ${K} kept` : "no search found it"}`;
  });
  return `**Added after the review.** An outside review came after the results above were published. What it found is below,
beside the recorded results. No gate verdict changed except S3.

- **S3, applied as written.** It was first published as a pass, 40 of 40. The check behind it let every "I cannot tell"
  pass and never looked at the crop. The written rule says every answer names a place that was shown, with a crop. An
  answer that says "I cannot tell" names none, so S3 fails.
- **Why the picture version missed pages.** The README first blamed the page search. The saved searches say otherwise.
  For each picture question whose right page it never showed: ${missed.join("; ")}.
- **The evidence rule.** Replayed on the saved searches, with no model, the caption version's rule would have shown the
  right page for ${theirs.length} of ${drawn.length} picture questions with pictures, against ${own.length} with the picture version's own rule. It adds ${gained.join(" and ")} and loses none.
- **Run again with that rule.** The picture version, on the ${rerun.right + rerun.wrong + rerun["cannot tell"]} picture questions only, with the pinned model: ${rerun.right} right,
  ${rerun.wrong} wrong, ${rerun["cannot tell"]} cannot tell. The recorded caption version got ${recorded.right} right, ${recorded.wrong} wrong and ${recorded["cannot tell"]} cannot tell on the same questions. S2 stays as recorded.
- **The amount of evidence.** In the middle question, the caption version read ${size("captions", "pieces")} pieces with ${size("captions", "characters")} characters
  of text. The picture version read ${size("pictures", "pieces")} pieces with ${size("pictures", "characters")} characters and ${size("pictures", "images")} images, and shows at most three figures a page.
- **Corrected after the fact:** ${corrected.join("; ")}.
- **The judge** now needs the cited place to be a right place, the words of an answer to agree with its value, and a
  word not to be denied. No saved test answer changed outcome under the stricter judge, once the correction above was made.
- **What the model said, and which model.** Rows saved from now on keep the model's own answer from before the citation
  check, and the model's name. The run with the caption rule has both: ${[...new Set(sameRule.map(({ model }) => model))].join(", ")}. The other runs have neither.
  Their "I cannot tell" answers, including those of the text-only test behind S1, were saved as the same stock sentence,
  so they cannot be audited for what the model said. Their model is not recorded either: they asked for the CLI alias
  "haiku", which named claude-haiku-5-5 when it was checked the same afternoon, after the last of them. That is an
  inference, not a record.
- **A call is cited by a stretch, not a second.** Each call is cut into ${Math.max(...stretches)} stretches. Of the ${callCites.length} call answers
  with pictures that cite a call, ${callCites.filter(({ from }) => from === 0).length} cite the first, from 0:00.`;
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
