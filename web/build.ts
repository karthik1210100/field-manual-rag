/** Builds the demo into dist/ from the saved answers: bun web/build.ts */
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { loadImage } from "@napi-rs/canvas";
import { calls } from "../corpus/calls.json";
import photos from "../corpus/photos.json";
import { answerTable, gates } from "../evals/report.ts";
import { judged, readRows, VERSIONS } from "../evals/results.ts";
import type { Question } from "../evals/types.ts";
import { MANUALS, mayCopyPage, TRANSCRIPTS } from "../src/corpus.ts";
import type { Pin } from "../src/evidence.ts";
import type { Chunk } from "../src/types.ts";
import type { Demo, Place, Said } from "./demo.ts";

const at = (path: string) => new URL(path, import.meta.url).pathname;
const dist = at("../dist/");
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

type Caption = { id: string; source: string; page?: number; figure?: { label: string }; text: string };
const captions = await readRows<Caption>("../corpus/captions.jsonl"), transcript = await Bun.file(TRANSCRIPTS).json() as Chunk[];

/** A page is named like "fans/47", a photo like "photo-17", and a moment of a call like "call-01/3". */
const callOf = (place: string) => place.split("/")[0]!;
const imageName = (place: string) => `pages/${place.replace("/", "-")}.jpg`;

async function describe(place: string): Promise<Place> {
  if (place.startsWith("call-")) {
    const id = callOf(place);
    return { kind: "call", title: calls.find((call) => call.id === id)!.title, audio: `calls/${id}.wav`, lines: transcript.filter(({ source }) => source === id).map(({ id, text, from = 0 }) => ({ id, text, from })) };
  }
  const [id, page] = place.split("/"), manual = MANUALS.find((m) => m.id === id);
  if (manual && !mayCopyPage(place)) return { kind: "link", title: manual.title, author: manual.author, url: manual.url, page: Number(page), status: manual.status };
  const { width, height } = await loadImage(at(imageName(place))), image = { image: imageName(place), width, height };
  const photo = photos.find(({ id }) => id === place);
  if (photo) return { kind: "photo", ...image, title: photo.title, author: photo.author, licence: photo.licence, licenceUrl: photo.licenceUrl, url: photo.page };
  const { title, author, url } = manual!;
  return { kind: "page", ...image, title, author, url, page: Number(page) };
}

function expectedText({ expected }: Question): string {
  if (typeof expected === "string") return "Nothing in the corpus answers this, so the right reply is to say so.";
  if ("words" in expected) return expected.words.map(([first]) => first).join(" and ");
  return expected.tolerance ? `${expected.number}, give or take ${expected.tolerance}` : String(expected.number);
}

/** What the caption-only version could read about the figure that holds the answer. */
function captionFor({ places, figure }: Question): string | undefined {
  const here = captions.filter(({ source, page }) => places.includes(page ? `${source}/${page}` : source));
  return (here.find((caption) => caption.figure?.label && figure?.startsWith(caption.figure.label)) ?? here[0])?.text;
}

const [ours, theirs] = await Promise.all(VERSIONS.map((version) => judged("eval", version)));
const said = ({ row, outcome }: (typeof ours & {})[number]): Said => {
  const cite = row.pieces.find(({ label }: Pin) => label === row.answer.cite);
  return { outcome, answer: row.answer.answer, seconds: row.ms.total / 1000, ...(cite && { cite }) };
};
const questions = ours!.map((item, i): Demo["questions"][number] => {
  const { id, kind, question, places } = item.question;
  return { id, kind, question, expected: expectedText(item.question), places, pictures: said(item), captions: said(theirs![i]!), caption: kind === "picture" || kind === "photo" ? captionFor(item.question) : undefined };
});

const shown = new Set(questions.flatMap((q) => [...q.places.map((place) => (place.startsWith("call-") ? `${place}/1` : place)), ...[q.pictures, q.captions].flatMap(({ cite }) => (cite ? [cite.place] : []))]));
const places = Object.fromEntries(await Promise.all([...shown].map(async (place) => [place, await describe(place)] as const)));
await Bun.write(`${dist}demo.json`, JSON.stringify({ questions, places } satisfies Demo));

for (const place of Object.values(places)) {
  if (place.kind === "call") cpSync(at(`../corpus/${place.audio}`), `${dist}${place.audio}`);
  else if (place.kind !== "link") cpSync(at(place.image), `${dist}${place.image}`);
}
await Bun.build({ entrypoints: [at("app.ts")], outdir: dist, target: "browser", minify: true });
for (const file of ["style.css", "barlow-condensed.woff2"]) cpSync(at(file), `${dist}${file}`);

const cells = (row: (string | number)[], tag: string) => row.map((cell, i) => (i ? `<${tag}>${cell}</${tag}>` : `<th scope="${tag === "th" ? "col" : "row"}">${cell}</th>`)).join("");
// A narrow screen cuts the table off, so a line above it says that it scrolls.
const table = (name: string, head: string[], rows: (string | number)[][]) => `<p class="hint">Scroll the table sideways to see all of it.</p>
<div class="scroll" tabindex="0" role="region" aria-label="${name}"><table><thead><tr>${cells(head, "th")}</tr></thead><tbody>${rows.map((row) => `<tr>${cells(row, "td")}</tr>`).join("")}</tbody></table></div>`;
const results = `${table("Answers by where the answer is", answerTable.head, answerTable.rows)}
<h3>The pass marks, written before the test</h3>
${table("Ship gates", ["Gate", "Pass mark", "Result", "Verdict"], gates.map(({ gate, mark, result, pass }) => [gate, mark, result, pass ? "Pass" : "Fail"]))}`;
await Bun.write(`${dist}index.html`, (await Bun.file(at("index.html")).text()).replace("<!-- results -->", results));
console.log(`Built ${dist} with ${questions.length} questions and ${shown.size} places`);
