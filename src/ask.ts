import { Answer, withCheckedCitation } from "./answer.ts";
import { askClaude, MODEL, type Part } from "./claude.ts";
import { manualTitle, pageImage, photoImage } from "./corpus.ts";
import { crop } from "./crop.ts";
import { gather, pin, type Piece, type Pin } from "./evidence.ts";
import type { Found, Library } from "./library.ts";
import type { Chunk } from "./types.ts";

export const SYSTEM = `You help a technician on a job. Answer the question only from the numbered pieces of evidence: pages of manuals, figures,
photographs and transcripts of support calls. Never use outside knowledge.
- Each piece has a label such as E2.1. Cite the one piece that holds the answer.
- To read a chart, find the right curve by its label, find the given value on its axis, follow the grid to the curve,
  then to the other axis. Work out the position between two printed numbers. Say "about" when you read off a curve.
- Give the number in "value" in the unit the question asks for.
- A wrong number can break a machine or hurt someone. If no piece holds the answer, or it is about different equipment
  or conditions than the question, set canTell to false and say what is missing.`;

/** Everything that happened to one question. The evaluation saves this, and the numbers in the README come from it. */
export type Asked = Omit<Found, "ms"> & {
  pieces: Pin[];
  /** The answer after its citation was checked. An answer that cites nothing shown becomes "I cannot tell". */
  answer: Answer;
  /** What the model said, before that check, and which model said it. Runs saved before the review do not have these. */
  said?: Answer;
  model?: string;
  /** Milliseconds by the wall clock. `api` is the part of `answer` that the model itself took. */
  ms: { search: number; rerank: number; crops: number; answer: number; api: number; total: number };
  costUsd: number;
};

export async function ask({ find, chunks }: Library, question: string, model = MODEL): Promise<Asked> {
  const started = performance.now(), since = (from: number) => Math.round(performance.now() - from);
  const searching = find(question);
  const showing = searching.then(async ({ evidence }) => {
    const from = performance.now(), pieces = gather(evidence, chunks), parts = await show(pieces);
    return { pieces, parts: [...parts, { text: `Question: ${question}` }], crops: since(from), ready: performance.now() };
  });
  // The model's program starts while the search runs, so its start-up costs less time.
  const reply = await askClaude(model, SYSTEM, showing.then(({ parts }) => parts), Answer), { value, usage } = reply;
  const total = since(started), { ms, ...found } = await searching, { pieces, crops, ready } = await showing;
  return {
    ...found,
    pieces: pieces.map(pin),
    answer: withCheckedCitation(value, pieces.map(({ label }) => label)),
    said: value,
    model: reply.model,
    ms: { ...ms, crops, answer: since(ready), api: usage.apiMs, total },
    costUsd: usage.costUsd,
  };
}

/** Text goes in as text and a picture goes in as a picture. A chart is never turned into words on the way. */
export async function show(pieces: Piece[]): Promise<Part[]> {
  const parts = await Promise.all(pieces.map(async ({ label, place, chunk, figure }, i): Promise<Part[]> => {
    const heading = place === pieces[i - 1]?.place ? "" : `\n## ${describe(chunk)}\n`;
    if (chunk.modality === "photo") return [{ text: `${heading}[${label}] photograph:` }, { image: await crop(photoImage(chunk.id)), mediaType: "image/jpeg" }];
    if (figure === undefined) return [{ text: `${heading}[${label}] ${kind(chunk)}: ${chunk.text}` }];
    const { box, label: name } = chunk.figures![figure]!;
    return [{ text: `${heading}[${label}] ${name || "figure"}:` }, { image: await crop(pageImage(chunk.source, chunk.page!), box), mediaType: "image/jpeg" }];
  }));
  return parts.flat();
}

function describe({ source, page, modality, from = 0 }: Chunk): string {
  if (page) return `${manualTitle(source)}, page ${page}`;
  return modality === "call" ? `Support ${source}, from ${clock(from)}` : `Photograph ${source}`;
}

const kind = ({ modality, figures }: Chunk) => modality === "caption" ? `description of ${figures?.[0]?.label || "the picture"}` : modality === "call" ? "transcript" : "text";
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
