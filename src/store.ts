import { DATA } from "./corpus.ts";
import type { PatchTable } from "./search.ts";

/** Saves one lane of the index: the ids in JSON, the numbers as raw 32-bit floats. */
export async function saveTable(lane: string, ids: string[], size: number, rows: Float32Array[]) {
  const starts = [0], data = new Float32Array(rows.reduce((sum, row) => sum + row.length, 0));
  for (const row of rows) {
    const at = starts.at(-1)!;
    data.set(row, at * size);
    starts.push(at + row.length / size);
  }
  await Bun.write(`${DATA}vectors/${lane}.json`, JSON.stringify({ ids, size, starts }));
  await Bun.write(`${DATA}vectors/${lane}.bin`, data);
}

export async function loadTable(lane: string): Promise<PatchTable> {
  const [head, bytes] = await Promise.all([Bun.file(`${DATA}vectors/${lane}.json`).json(), Bun.file(`${DATA}vectors/${lane}.bin`).arrayBuffer()]);
  return { ...head, data: new Float32Array(bytes) };
}
