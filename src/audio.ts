const PHONE_RATE = 8000;

/** Makes a clean voice sound like a phone call: 300 to 3,400 Hz, eight thousand samples a second, and some hiss. */
export function phoneLine(wave: Float32Array, rate: number, hiss: number, seed = 1): Float32Array {
  const band = lowPass(lowPass(highPass(highPass(wave, rate, 250), rate, 250), rate, 3400), rate, 3400);
  const noise = random(seed);
  return resample(band, rate, PHONE_RATE).map((x) => Math.max(-1, Math.min(1, x + hiss * (noise() + noise() - 1))));
}

export function resample(wave: Float32Array, from: number, to: number): Float32Array {
  return Float32Array.from({ length: Math.round((wave.length * to) / from) }, (_, i) => {
    const at = (i * from) / to, left = Math.floor(at), right = Math.min(left + 1, wave.length - 1);
    return wave[left]! + (wave[right]! - wave[left]!) * (at - left);
  });
}

function lowPass(wave: Float32Array, rate: number, cutoff: number): Float32Array {
  const pull = 1 - Math.exp((-2 * Math.PI * cutoff) / rate);
  let level = 0;
  return wave.map((x) => (level += pull * (x - level)));
}

function highPass(wave: Float32Array, rate: number, cutoff: number): Float32Array {
  const slow = lowPass(wave, rate, cutoff);
  return wave.map((x, i) => x - slow[i]!);
}

/** A small seeded generator (mulberry32), so the same calls can be built again. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const HEADER = 44, MU = 255;

/** 8-bit mu-law, the coding real phone systems use. Half the size of plain WAV, and browsers play it. */
export function encodeWav(wave: Float32Array, rate: number): Uint8Array {
  const bytes = new Uint8Array(HEADER + wave.length), view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => bytes.set(new TextEncoder().encode(value), at);
  text(0, "RIFF"); view.setUint32(4, bytes.length - 8, true); text(8, "WAVEfmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 7, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  text(36, "data"); view.setUint32(40, wave.length, true);
  wave.forEach((x, i) => { bytes[HEADER + i] = toMuLaw(x); });
  return bytes;
}

export function decodeWav(bytes: Uint8Array): { wave: Float32Array; rate: number } {
  return {
    rate: new DataView(bytes.buffer, bytes.byteOffset).getUint32(24, true),
    wave: Float32Array.from(bytes.subarray(HEADER), fromMuLaw),
  };
}

/** The G.711 coding: sign, three bits of exponent, four of mantissa, all inverted. */
function toMuLaw(x: number): number {
  const sign = x < 0 ? 0x80 : 0, size = Math.min(32635, Math.round(Math.abs(x) * 32767)) + 132;
  const exponent = Math.floor(Math.log2(size)) - 7, mantissa = (size >> (exponent + 3)) & 15;
  return ~(sign | (exponent << 4) | mantissa) & MU;
}

function fromMuLaw(code: number): number {
  const bits = ~code & MU, exponent = (bits >> 4) & 7, size = (((bits & 15) << 3) + 132 << exponent) - 132;
  return (bits & 0x80 ? -size : size) / 32767;
}
