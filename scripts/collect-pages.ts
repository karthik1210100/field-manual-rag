/**
 * Copies the pages and photos that the demo shows into web/pages, small enough to commit. Run it after the evaluation.
 * Pages of a manual whose pages may not be copied are left out, and the demo links to its PDF instead.
 */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { judged, VERSIONS } from "../evals/results.ts";
import { mayCopyPage, pageImage, photoImage } from "../src/corpus.ts";

const LONGEST = 1500;

const items = (await Promise.all(VERSIONS.map((version) => judged("eval", version)))).flat();
const places = new Set(items.flatMap(({ question, row }) => [...question.places, ...row.pieces.filter(({ label }) => label === row.answer.cite).map(({ place }) => place)]));
let bytes = 0;
for (const place of places) {
  if (place.startsWith("call-") || (!place.startsWith("photo-") && !mayCopyPage(place))) continue;
  const [source, page] = place.split("/") as [string, string?];
  const image = await loadImage(page ? pageImage(source, Number(page)) : photoImage(source)), scale = Math.min(1, LONGEST / Math.max(image.width, image.height));
  const canvas = createCanvas(Math.round(image.width * scale), Math.round(image.height * scale));
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  bytes += await Bun.write(`web/pages/${place.replace("/", "-")}.jpg`, canvas.toBuffer("image/jpeg", 68));
}
console.log(`${places.size} places, ${(bytes / 1e6).toFixed(1)} MB`);
