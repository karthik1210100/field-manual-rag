/** Fetches the manuals and the photos listed in corpus/. Slow on purpose: the photo hosts are free and limit fast callers. */
import { existsSync } from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import photos from "../corpus/photos.json";
import { DATA, MANUALS } from "../src/corpus.ts";

const PHOTO_PIXELS = 1280;
const HEADERS = { "User-Agent": "public-domain-manual-fetcher/1.0" };

async function fetchBytes(url: string): Promise<Uint8Array> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { headers: HEADERS }).catch(() => undefined);
    if (response?.ok) return response.bytes();
    const worthRetrying = !response || response.status === 429 || response.status >= 500;
    if (!worthRetrying || attempt === 5) throw new Error(`${response?.status ?? "No reply"} for ${url}`);
    await Bun.sleep(1000 * Math.max(20 * attempt, Number(response?.headers.get("retry-after")) || 0));
  }
}

for (const manual of MANUALS) {
  const path = `${DATA}manuals/${manual.id}.pdf`;
  const bytes = existsSync(path) ? await Bun.file(path).bytes() : await fetchBytes(manual.url);
  const found = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
  if (found !== manual.sha256) throw new Error(`${manual.id} is not the file this project was measured on (sha256 ${found})`);
  await Bun.write(path, bytes);
}

const missing: string[] = [];
async function savePhoto({ id, url }: (typeof photos)[number]) {
  const path = `${DATA}photos/${id}.jpg`;
  if (existsSync(path)) return;
  const image = await loadImage(await fetchBytes(url)), scale = Math.min(1, PHOTO_PIXELS / Math.max(image.width, image.height));
  const canvas = createCanvas(Math.round(image.width * scale), Math.round(image.height * scale));
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  await Bun.write(path, canvas.toBuffer("image/jpeg", 85));
  await Bun.sleep(3000);
}
// The hosts are asked side by side, but each gets one request at a time.
await Promise.all([...Map.groupBy(photos, ({ url }) => new URL(url).host).values()].map(async (group) => {
  for (const photo of group) await savePhoto(photo).catch((error: Error) => missing.push(`${photo.id}: ${error.message}`));
}));
console.log(`${MANUALS.length} manuals and ${photos.length - missing.length} of ${photos.length} photos are in place`);
if (missing.length) throw new Error(`Run this again later for:\n${missing.join("\n")}`);
