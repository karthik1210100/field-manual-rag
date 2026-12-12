/** About 250 tokens: small enough for the text encoder's window, large enough to hold a whole instruction. */
const PASSAGE = 1000;
const SCRAP = 20;

/** Cuts the text of a page into passages at line ends. */
export function splitPage(text: string, limit = PASSAGE): string[] {
  const lines = text.split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean).flatMap((line) => cutLine(line, limit));
  return pack(lines, limit, (line) => line.length).map((group) => group.join(" ")).filter((passage) => passage.length >= SCRAP);
}

export type Segment = { text: string; from: number; to: number };

/** Joins the short segments a transcriber returns, so that a question and its answer land in the same passage. */
export function splitCall(segments: Segment[], limit = 500): Segment[] {
  return pack(segments.map((s) => ({ ...s, text: s.text.trim() })), limit, (s) => s.text.length)
    .map((group) => ({ text: group.map((s) => s.text).join(" "), from: group[0]!.from, to: group.at(-1)!.to }));
}

function pack<T>(items: T[], limit: number, size: (item: T) => number): T[][] {
  const groups: T[][] = [];
  let used = Infinity;
  for (const item of items) {
    if (used + 1 + size(item) > limit) { groups.push([]); used = -1; }
    groups.at(-1)!.push(item);
    used += 1 + size(item);
  }
  return groups;
}

function cutLine(line: string, limit: number): string[] {
  return line.length <= limit ? [line] : pack(line.split(" "), limit, (word) => word.length).map((words) => words.join(" "));
}
