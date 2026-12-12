import { describe, expect, test } from "bun:test";
import { decodeWav, encodeWav, phoneLine } from "../src/audio.ts";

const tone = (hz: number, rate: number, seconds = 0.5) =>
  Float32Array.from({ length: rate * seconds }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / rate));
const loudness = (wave: Float32Array) => Math.sqrt(wave.reduce((sum, x) => sum + x * x, 0) / wave.length);

describe("the phone line", () => {
  test("keeps the voice band and drops what a phone drops", () => {
    const passed = (hz: number) => loudness(phoneLine(tone(hz, 24000), 24000, 0)) / loudness(tone(hz, 24000));
    expect(passed(1000)).toBeGreaterThan(0.7);
    expect(passed(60)).toBeLessThan(0.3);
    expect(phoneLine(tone(1000, 24000), 24000, 0)).toHaveLength(4000);
  });
  test("the same seed gives the same noise, so the files can be rebuilt", () => {
    const wave = tone(440, 24000);
    expect(phoneLine(wave, 24000, 0.01, 7)).toEqual(phoneLine(wave, 24000, 0.01, 7));
    expect(phoneLine(wave, 24000, 0.01, 7)).not.toEqual(phoneLine(wave, 24000, 0.01, 8));
  });
});

test("a WAV file survives a round trip within the error of 8-bit mu-law", () => {
  const wave = tone(500, 8000);
  const back = decodeWav(encodeWav(wave, 8000));
  expect(back.rate).toBe(8000);
  expect(back.wave).toHaveLength(wave.length);
  expect(Math.max(...wave.map((x, i) => Math.abs(x - back.wave[i]!)))).toBeLessThan(0.02);
});
