/**
 * The free check that CI runs. It repeats everything that needs no model, from the saved search results: merging, choosing
 * the evidence, checking the citation and judging the answer. It fails if the code now does something else than it did
 * when the answers were written, or if the results are worse than FLOOR.
 */
import { chooseEvidence } from "../src/retrieve.ts";
import { gates } from "./report.ts";
import { judged, QUESTIONS, VERSIONS } from "./results.ts";
import { citesWithCrop, counts } from "./score.ts";

/** What was published. Lower it only together with the README, and say why in the commit. */
const FLOOR = { pictures: { right: 31, wrong: 1 }, captions: { right: 34, wrong: 1 } };

const problems: string[] = [];
for (const version of VERSIONS) {
  const rows = await judged("eval", version), { right, wrong } = counts(rows.map(({ outcome }) => outcome));
  if (right < FLOOR[version].right) problems.push(`${version}: ${right} right, was ${FLOOR[version].right}`);
  if (wrong > FLOOR[version].wrong) problems.push(`${version}: ${wrong} wrong, was ${FLOOR[version].wrong}`);
  for (const { row } of rows) {
    if (row.answer.canTell && !citesWithCrop(row)) problems.push(`${version} ${row.id}: cites ${row.answer.cite}, which was not shown or has no crop`);
    const evidence = chooseEvidence(row.lanes, row.read);
    if (evidence.join() !== row.evidence.join()) problems.push(`${version} ${row.id}: the code now shows ${evidence}, the answer was written from ${row.evidence}`);
  }
}

const pages = { dev: new Set<string>(), eval: new Set<string>(), spare: new Set<string>() };
for (const { split, kind, places } of QUESTIONS) for (const place of places) if (kind !== "call") pages[split].add(place);
for (const place of pages.eval) if (pages.dev.has(place)) problems.push(`${place} is used for tuning and for the evaluation`);

console.log(gates.map(({ gate, result, pass }) => `${pass ? "pass" : "FAIL"}  ${gate}: ${result}`).join("\n"));
if (problems.length) throw new Error(problems.join("\n"));
console.log("The saved answers still follow from the code, and the results are no worse than published");
