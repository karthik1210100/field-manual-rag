/** One encoder per kind of evidence. Each loads only when asked for, because together they need about 3 GB of memory. */
import { AutoModelForSequenceClassification, AutoProcessor, AutoTokenizer, env, pipeline, RawImage, SiglipTextModel, SiglipVisionModel, type Tensor } from "@huggingface/transformers";
import { DATA } from "./corpus.ts";

env.localModelPath = env.cacheDir = `${DATA}models/`;

const BGE = "Xenova/bge-small-en-v1.5", SIGLIP = "onnx-community/siglip2-base-patch16-384-ONNX", WHISPER = "onnx-community/whisper-small.en";
/** The instruction the BGE authors trained short questions with. Passages get none. */
const QUESTION = "Represent this sentence for searching relevant passages: ";

const rows = ({ data, dims }: Tensor): Float32Array[] => {
  const size = dims.at(-1)!;
  return Array.from({ length: data.length / size }, (_, i) => unit((data as Float32Array).slice(i * size, (i + 1) * size)));
};

export function unit(vector: Float32Array): Float32Array {
  const length = Math.hypot(...vector) || 1;
  return vector.map((x) => x / length);
}

/** For passages, call transcripts and captions. */
export async function textEncoder() {
  const embed = await pipeline("feature-extraction", BGE, { dtype: "fp32" });
  const run = async (texts: string[]) => rows(await embed(texts, { pooling: "cls", normalize: true }));
  return { passages: run, question: async (text: string) => (await run([QUESTION + text]))[0]! };
}

/** SigLIP 2, for photographs. It puts a photo and a sentence about it in the same space. */
export async function photoEncoder() {
  const [processor, model] = await Promise.all([AutoProcessor.from_pretrained(SIGLIP), SiglipVisionModel.from_pretrained(SIGLIP, { dtype: "fp32" })]);
  return async (path: string) => rows((await model(await processor(await RawImage.read(path)))).pooler_output)[0]!;
}

export async function photoQuestionEncoder() {
  const [tokenizer, model] = await Promise.all([AutoTokenizer.from_pretrained(SIGLIP), SiglipTextModel.from_pretrained(SIGLIP, { dtype: "q8" })]);
  // SigLIP was trained on lower-case text padded to exactly 64 tokens, and scores badly on anything else.
  return async (text: string) =>
    rows((await model(tokenizer([text.toLowerCase()], { padding: "max_length", max_length: 64, truncation: true }))).pooler_output)[0]!;
}

/** Reads a question and one passage together, and says how well they fit. Slower and more exact than comparing vectors. */
export async function crossEncoder(name = "Xenova/ms-marco-MiniLM-L-6-v2", dtype: "fp32" | "int8" = "int8") {
  const [tokenizer, model] = await Promise.all([AutoTokenizer.from_pretrained(name), AutoModelForSequenceClassification.from_pretrained(name, { dtype })]);
  const score = async (question: string, passages: string[]): Promise<number[]> => {
    if (!passages.length) return [];
    const inputs = tokenizer(passages.map(() => question), { text_pair: passages, padding: true, truncation: true, max_length: 384 });
    return [...((await model(inputs)).logits.data as Float32Array)];
  };
  return Object.assign(score, { release: () => model.dispose() });
}

export async function transcriber() {
  const listen = await pipeline("automatic-speech-recognition", WHISPER, { dtype: { encoder_model: "fp32", decoder_model_merged: "q8" } });
  return async (wave: Float32Array) => {
    const heard = await listen(wave, { return_timestamps: true, chunk_length_s: 30, stride_length_s: 5 });
    const { chunks = [] } = heard as { chunks?: { text: string; timestamp: [number, number | null] }[] };
    return chunks.map(({ text, timestamp: [from, to] }) => ({ text, from, to: to ?? wave.length / 16000 }));
  };
}
