import { expect, spyOn, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resume } from "../src/batch.ts";

test("a second run does only what the first one could not", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "batch-")), "out.jsonl"), items = ["a", "b", "c"].map((id) => ({ id })), asked: string[] = [];
  const complaints = spyOn(console, "error").mockImplementation(() => {});
  const work = (broken: string) => async ({ id }: { id: string }) => {
    asked.push(id);
    if (id === broken) throw new Error("no answer");
    return { said: id.toUpperCase() };
  };
  await resume(file, items, work("b"), { workers: 2 });
  expect(complaints).toHaveBeenCalledWith("1 of 3 are still missing. Run this again.");
  const rows = await resume(file, items, work("none"), { workers: 2 });
  complaints.mockRestore();
  expect(asked.sort()).toEqual(["a", "b", "b", "c"]);
  expect(rows.map(({ said }) => said).sort()).toEqual(["A", "B", "C"]);
});
