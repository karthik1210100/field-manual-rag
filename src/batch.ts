import { appendFileSync, existsSync } from "node:fs";

/**
 * Runs slow, paid work a few items at a time and saves each result as one line as soon as it is done. A run that stops
 * carries on from there, and nothing is paid for twice.
 */
export async function resume<T extends { id: string }, R extends object>(
  file: string, items: T[], work: (item: T) => Promise<R>, { workers = 4, minutes = 25 } = {},
): Promise<(R & { id: string })[]> {
  const read = async () => (existsSync(file) ? Bun.JSONL.parse(await Bun.file(file).text()) : []) as (R & { id: string })[];
  const done = new Set((await read()).map(({ id }) => id));
  const queue = items.filter(({ id }) => !done.has(id)), stopAt = Date.now() + minutes * 60_000;
  const worker = async () => {
    for (let item = queue.shift(); item && Date.now() < stopAt; item = queue.shift()) {
      try {
        const result = await work(item);
        appendFileSync(file, JSON.stringify({ id: item.id, ...result }) + "\n");
      } catch (error) {
        console.error(`${item.id}: ${(error as Error).message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: workers }, worker));
  const rows = await read(), found = new Set(rows.map(({ id }) => id)), missing = items.filter(({ id }) => !found.has(id));
  if (missing.length) console.error(`${missing.length} of ${items.length} are still missing. Run this again.`);
  return rows;
}
