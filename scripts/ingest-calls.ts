/** Listens to the recordings. Only what the transcriber heard goes into the index, mistakes included, never the script. */
import { calls } from "../corpus/calls.json";
import { decodeWav, resample } from "../src/audio.ts";
import { splitCall } from "../src/chunks.ts";
import { TRANSCRIPTS } from "../src/corpus.ts";
import { transcriber } from "../src/encoders.ts";
import type { Chunk } from "../src/types.ts";

const listen = await transcriber(), chunks: Chunk[] = [];
for (const { id } of calls) {
  const { wave, rate } = decodeWav(await Bun.file(`corpus/calls/${id}.wav`).bytes());
  const heard = splitCall(await listen(resample(wave, rate, 16000)));
  chunks.push(...heard.map((part, i): Chunk => ({ id: `${id}/${i + 1}`, modality: "call", source: id, ...part })));
  console.log(id, heard.length, "passages");
}
await Bun.write(TRANSCRIPTS, `[\n${chunks.map((chunk) => `  ${JSON.stringify(chunk)}`).join(",\n")}\n]\n`);
