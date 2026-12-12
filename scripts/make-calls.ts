/** Speaks the invented support calls with a local text-to-speech model and puts them on a noisy phone line. */
import { KokoroTTS } from "kokoro-js";
import { calls } from "../corpus/calls.json";
import { encodeWav, phoneLine } from "../src/audio.ts";

const PAUSE = 0.35, HISS = 0.012;

const voice = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "cpu" });
for (const [i, call] of calls.entries()) {
  const pieces: Float32Array[] = [];
  for (const [n, line] of call.lines.entries()) {
    const { audio, sampling_rate } = await voice.generate(line, { voice: call.voices[n % 2] as "af_heart" });
    pieces.push(phoneLine(new Float32Array([...audio, ...new Float32Array(sampling_rate * PAUSE)]), sampling_rate, HISS, 100 * i + n));
  }
  const whole = new Float32Array(pieces.reduce((sum, p) => sum + p.length, 0));
  pieces.reduce((at, p) => { whole.set(p, at); return at + p.length; }, 0);
  await Bun.write(`corpus/calls/${call.id}.wav`, encodeWav(whole, 8000));
  console.log(call.id, Math.round(whole.length / 8000), "seconds");
}
