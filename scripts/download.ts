/** Fetches the manuals and photos listed in corpus/, and the largest model. Slow on purpose: the photo hosts are free and limit fast callers. */
import { existsSync } from "node:fs";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import photos from "../corpus/photos.json";
import { DATA, MANUALS, PAGE_MODEL } from "../src/corpus.ts";

const PHOTO_PIXELS = 1280;
const HEADERS = { "User-Agent": "public-domain-manual-fetcher/1.0" };

async function politely(url: string): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { headers: HEADERS }).catch(() => undefined);
    if (response?.ok) return response;
    const worthRetrying = !response || response.status === 429 || response.status >= 500;
    if (!worthRetrying || attempt === 5) throw new Error(`${response?.status ?? "No reply"} for ${url}`);
    await Bun.sleep(1000 * Math.max(20 * attempt, Number(response?.headers.get("retry-after")) || 0));
  }
}

/** Keeps a file that is already there, and refuses one that is not the file this project was measured on. */
async function fetchOnce(path: string, url: string, sha256: string) {
  if (!existsSync(path)) await Bun.write(path, await politely(url));
  const hash = new Bun.CryptoHasher("sha256");
  for await (const part of Bun.file(path).stream()) hash.update(part);
  const found = hash.digest("hex");
  if (found !== sha256) throw new Error(`${path} is not the file this project was measured on (sha256 ${found}). Delete it and try again, or look for a moved ${url}`);
}

for (const { id, url, sha256 } of MANUALS) await fetchOnce(`${DATA}manuals/${id}.pdf`, url, sha256);
// The page encoder, 1 GB. transformers.js fetches the other models by itself the first time each is used.
await fetchOnce(PAGE_MODEL, "https://huggingface.co/Qdrant/colmodernvbert/resolve/main/model_v2.onnx", "c944f19c42189b490994229811a26a4f9f4a9e8b1cf6c143311055e76a311a4d");

const missing: string[] = [];
async function savePhoto({ id, url }: (typeof photos)[number]) {
  const path = `${DATA}photos/${id}.jpg`;
  if (existsSync(path)) return;
  const image = await loadImage(await (await politely(url)).bytes()), scale = Math.min(1, PHOTO_PIXELS / Math.max(image.width, image.height));
  const canvas = createCanvas(Math.round(image.width * scale), Math.round(image.height * scale));
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  await Bun.write(path, canvas.toBuffer("image/jpeg", 85));
  await Bun.sleep(10_000);
}
// The hosts are asked side by side, but each gets one request at a time.
await Promise.all([...Map.groupBy(photos, ({ url }) => new URL(url).host).values()].map(async (group) => {
  for (const photo of group) await savePhoto(photo).catch((error: Error) => missing.push(`${photo.id}: ${error.message}`));
}));
console.log(`${MANUALS.length} manuals and ${photos.length - missing.length} of ${photos.length} photos are in place`);
if (missing.length) throw new Error(`Run this again later for:\n${missing.join("\n")}`);
