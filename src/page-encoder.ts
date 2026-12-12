/**
 * ColModernVBERT looks at a whole page as a picture and gives one short vector per patch of it. A question gives one
 * vector per word. A page scores well when every word of the question finds a patch that answers to it, so a single
 * axis label can bring back a chart. transformers.js does not know this model, so its input is built here, following
 * the Idefics3 recipe: tiles of 512 pixels, plus the whole page shrunk to one tile.
 */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { AutoTokenizer } from "@huggingface/transformers";
import { InferenceSession, Tensor } from "onnxruntime-node";
import { DATA } from "./corpus.ts";
import { unit } from "./encoders.ts";

const MODEL = "Qdrant/colmodernvbert", FILE = `${DATA}models/${MODEL}/model_v2.onnx`;
const TILE = 512, GRID = 8, POOL = 2, LONGEST = 2048;
export const PATCH_SIZE = 128;
/** "webgpu" builds the page index on a graphics card. Questions are short, so they need none. */
const PROVIDER = process.env.PAGE_ENCODER ?? "cpu";
const PATCH = "<image>", EDGE = "<fake_token_around_image>", QUESTION_PADDING = "<end_of_utterance>".repeat(10);

export async function pageEncoder() {
  const [tokenizer, session] = await Promise.all([AutoTokenizer.from_pretrained(MODEL), InferenceSession.create(FILE, { executionProviders: [PROVIDER] })]);
  const patchToken = tokenizer.encode(PATCH, { add_special_tokens: false })[0]!;

  async function run(prompt: string, pixels: Tensor) {
    const ids = tokenizer.encode(prompt, { add_special_tokens: false });
    const { [session.outputNames[0]!]: out } = await session.run({
      input_ids: new Tensor("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]),
      attention_mask: new Tensor("int64", new BigInt64Array(ids.length).fill(1n), [1, ids.length]),
      pixel_values: pixels,
    });
    const vectors = out!.data as Float32Array;
    return ids.map((id, i) => ({ id, vector: vectors.slice(i * PATCH_SIZE, (i + 1) * PATCH_SIZE) }));
  }

  return {
    /** One vector per 2 by 2 block of patches, joined end to end. A quarter of the size, for a quarter of the search time. */
    async page(path: string): Promise<Float32Array> {
      const { pixels, rows, columns } = await tiles(path);
      const patches = (await run(pagePrompt(rows, columns), pixels)).filter(({ id }) => id === patchToken).map(({ vector }) => vector);
      return join(poolTiles(patches));
    },
    async question(text: string): Promise<Float32Array> {
      const blank = new Tensor("float32", new Float32Array(3 * TILE * TILE), [1, 1, 3, TILE, TILE]);
      return join((await run(text + QUESTION_PADDING, blank)).map(({ vector }) => unit(vector)));
    },
  };
}

function pagePrompt(rows: number, columns: number): string {
  const patches = PATCH.repeat(GRID * GRID);
  const grid = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: columns }, (_, c) => `${EDGE}<row_${r + 1}_col_${c + 1}>${patches}`).join("") + "\n").join("");
  return `<|begin_of_text|>User:${grid}\n${EDGE}<global-img>${patches}${EDGE}Describe the image.<end_of_utterance>\nAssistant:`;
}

async function tiles(path: string) {
  const image = await loadImage(path), scale = LONGEST / Math.max(image.width, image.height);
  const columns = Math.ceil((image.width * scale) / TILE), rows = Math.ceil((image.height * scale) / TILE);
  const large = createCanvas(columns * TILE, rows * TILE), small = createCanvas(TILE, TILE);
  large.getContext("2d").drawImage(image, 0, 0, large.width, large.height);
  small.getContext("2d").drawImage(image, 0, 0, TILE, TILE);
  const count = rows * columns + 1, size = 3 * TILE * TILE, pixels = new Float32Array(count * size);
  for (let i = 0; i < count; i++) {
    const from = i < count - 1 ? large : small, x = i < count - 1 ? (i % columns) * TILE : 0, y = i < count - 1 ? Math.floor(i / columns) * TILE : 0;
    const { data } = from.getContext("2d").getImageData(x, y, TILE, TILE);
    for (let p = 0; p < TILE * TILE; p++) for (let c = 0; c < 3; c++) pixels[i * size + c * TILE * TILE + p] = data[4 * p + c]! / 127.5 - 1;
  }
  large.width = small.width = 0;
  return { pixels: new Tensor("float32", pixels, [1, count, 3, TILE, TILE]), rows, columns };
}

export function poolTiles(patches: Float32Array[]): Float32Array[] {
  const pooled: Float32Array[] = [];
  for (let tile = 0; tile < patches.length; tile += GRID * GRID) {
    for (let y = 0; y < GRID; y += POOL) {
      for (let x = 0; x < GRID; x += POOL) {
        const sum = new Float32Array(PATCH_SIZE);
        for (let dy = 0; dy < POOL; dy++) for (let dx = 0; dx < POOL; dx++) patches[tile + (y + dy) * GRID + x + dx]!.forEach((v, d) => { sum[d]! += v; });
        pooled.push(unit(sum));
      }
    }
  }
  return pooled;
}

const join = (vectors: Float32Array[]) => {
  const all = new Float32Array(vectors.length * PATCH_SIZE);
  vectors.forEach((v, i) => all.set(v, i * PATCH_SIZE));
  return all;
};
