import type { Box } from "../src/types.ts";
import type { Kind } from "../evals/types.ts";
import type { Call, Demo, Link, Page, Photo, Place, Said } from "./demo.ts";

const GROUPS: [Kind, string][] = [
  ["picture", "Only in a picture"], ["text", "In the text of a manual"], ["photo", "In a photo"], ["call", "In a support call"], ["nothing", "Not in the books at all"],
];
const VERDICT = { right: "was right", wrong: "was wrong", "cannot tell": "could not tell" } as const;
const WHOLE: Box = [0, 0, 1, 1];

const demo = await (await fetch("demo.json")).json() as Demo;
const view = document.getElementById("view")!, nav = document.getElementById("questions")!, index = document.querySelector<HTMLDetailsElement>(".index")!;
const narrow = matchMedia("(max-width: 60rem)");

type Child = Node | string | false | undefined;
function el(tag: string, props: Record<string, string> = {}, ...children: Child[]): HTMLElement {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) node.setAttribute(name, value);
  node.append(...children.filter((child): child is Node | string => !!child));
  return node;
}

const mark = ({ outcome }: Said, who: string) => el("i", { class: `mark ${outcome === "cannot tell" ? "refused" : outcome}`, role: "img", "aria-label": `${who} ${VERDICT[outcome]}.` });

nav.append(...GROUPS.flatMap(([kind, name]) => [
  el("h2", {}, name),
  el("ol", {}, ...demo.questions.filter((q) => q.kind === kind).map((q) =>
    el("li", {}, el("a", { href: `#${q.id}` }, el("span", { class: "marks" }, mark(q.pictures, "This project"), mark(q.captions, "Captions only")), q.question)))),
]));

/** The grease pencil ring. It is drawn as a shape that stretches to the box, with a line that does not. */
function ring([left, top, right, bottom]: Box): HTMLElement {
  const percent = (n: number) => `${(100 * n).toFixed(2)}%`, pad = 0.012;
  const x = Math.max(0.002, left - pad), y = Math.max(0.002, top - pad), width = Math.min(0.998, right + pad) - x, height = Math.min(0.998, bottom + pad) - y;
  const span = el("span", { class: "ring", style: `left:${percent(x)};top:${percent(y)};width:${percent(width)};height:${percent(height)}` });
  span.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path vector-effect="non-scaling-stroke" d="M6 3 C35 0 70 1.5 96 2.5 C99.5 30 98 70 98.5 96 C65 99 30 97.5 3 98.5 C.8 68 2.5 30 1.5 5 C12 2 24 2.5 34 1.2"/></svg>`;
  return span;
}

const isWhole = (box: Box) => box.every((edge, i) => edge === WHOLE[i]);
const caption = (place: Page | Photo) => place.kind === "page"
  ? el("figcaption", {}, el("a", { href: `${place.url}#page=${place.page}` }, place.title), `, page ${place.page} of the PDF`)
  : el("figcaption", {}, "Photo: ", el("a", { href: place.url }, place.title), ` by ${place.author}, `, el("a", { href: place.licenceUrl }, place.licence), ", resized for this page.");

/** A page that may not be copied here. The link opens it in the source PDF. */
const showLink = (place: Link, name = "the answer") => el("figure", { class: "sheet link" },
  el("p", {}, `This page is not copied here. To check ${name}, open `, el("a", { href: `${place.url}#page=${place.page}` }, `page ${place.page} of ${place.title}`), " (PDF)."),
  el("figcaption", {}, place.status));

/** The whole page with the ring, and the ringed part enlarged beside it. */
function showImage(place: Page | Photo, box: Box = WHOLE, name = "the marked part"): HTMLElement {
  const [left, top, right, bottom] = box, wide = right - left, high = bottom - top;
  const page = el("a", { class: "page", href: place.image, "aria-label": "Open the whole picture" },
    el("img", { src: place.image, width: `${place.width}`, height: `${place.height}`, alt: place.kind === "page" ? `Page ${place.page} of ${place.title}` : place.title }), !isWhole(box) && ring(box));
  if (isWhole(box)) return el("figure", { class: "sheet" }, page, caption(place));
  const crop = el("div", { class: "crop", role: "img", "aria-label": `${name}, enlarged`, style: `aspect-ratio:${(wide * place.width).toFixed(1)} / ${(high * place.height).toFixed(1)}` },
    el("img", { src: place.image, alt: "", style: `width:${(100 / wide).toFixed(3)}%;left:${(-100 * left / wide).toFixed(3)}%;top:${(-100 * top / high).toFixed(3)}%` }));
  return el("figure", { class: "sheet two" }, crop, page, caption(place));
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

function showCall(place: Call, from: number, cited?: string): HTMLElement {
  const audio = el("audio", { controls: "", preload: "none", src: `${place.audio}#t=${Math.floor(from)}` }) as HTMLAudioElement;
  return el("figure", { class: "sheet call" },
    el("h3", {}, place.title), audio,
    el("ol", {}, ...place.lines.map((line) => el("li", line.id === cited ? { class: "cited" } : {}, el("b", {}, clock(line.from)), line.text))),
    el("figcaption", {}, "Synthetic call. The words are what the speech recogniser heard, mistakes included."));
}

function showPlace(id: string, said?: Said): HTMLElement {
  const place: Place = demo.places[id]!, cite = said?.cite;
  if (place.kind === "call") return showCall(place, cite?.from ?? 0, cite && id);
  return place.kind === "link" ? showLink(place, cite?.name) : showImage(place, cite?.box, cite?.name);
}

/** Army manuals put a heavy frame around a warning. A wrong answer deserves one. */
const ticket = (who: string, said: Said, ...more: Child[]) => el("section", { class: `ticket ${said.outcome === "cannot tell" ? "refused" : said.outcome}` },
  el("h3", {}, `${who} ${VERDICT[said.outcome]}`), el("p", { class: "answer" }, said.answer), ...more);

function show() {
  const q = demo.questions.find(({ id }) => `#${id}` === location.hash) ?? demo.questions[0]!;
  for (const link of nav.querySelectorAll("a")) link.toggleAttribute("aria-current", link.hash === `#${q.id}`);
  const { pictures, captions } = q, answerPlace = (place: string) => (place.startsWith("call-") ? `${place}/1` : place);
  const citedWrongPlace = pictures.cite && q.places.length > 0 && !q.places.some((place) => pictures.cite!.place === place || pictures.cite!.place.startsWith(`${place}/`));
  view.replaceChildren(
    el("h1", {}, q.question),
    el("div", { class: "tickets" },
      ticket("This project", pictures, el("p", { class: "fine" }, `${pictures.seconds.toFixed(1)} seconds`)),
      ticket("Captions only", captions, el("p", { class: "fine" }, `${captions.seconds.toFixed(1)} seconds`))),
    el("p", { class: "expected" }, el("b", {}, "The right answer: "), q.expected),
    ...(pictures.cite ? [el("h2", {}, "Where this project read it"), showPlace(pictures.cite.place, pictures)] : []),
    ...((!pictures.cite || citedWrongPlace) && q.places[0] ? [el("h2", {}, "Where the answer is"), showPlace(answerPlace(q.places[0]))] : []),
    ...(q.caption ? [el("details", { class: "caption" }, el("summary", {}, "What the caption said about this picture"), el("p", {}, q.caption))] : []),
  );
  document.title = `${q.question} | Field Manual RAG`;
}

addEventListener("hashchange", () => {
  if (!demo.questions.some(({ id }) => `#${id}` === location.hash)) return;
  show();
  if (narrow.matches) index.open = false;
  view.focus({ preventScroll: true });
  view.scrollIntoView({ block: "start" });
});
index.open = !narrow.matches;
show();
