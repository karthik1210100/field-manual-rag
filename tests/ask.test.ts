import { expect, mock, test } from "bun:test";

// Added after the review: a withheld answer was saved as stock text, so what the model said could not be audited.
const said = { canTell: true, answer: "About 48 percent.", value: 48, unit: "%", cite: "E9.9" };
// Bun's module mock lasts for the whole test run, so everything else in the module is kept as it is.
const real = await import("../src/claude.ts");
mock.module("../src/claude.ts", () => ({
  ...real,
  askClaude: async () => ({ value: said, model: "claude-haiku-5-5", usage: { costUsd: 0.001, apiMs: 900, inputTokens: 1, outputTokens: 1 } }),
}));
const { ask } = await import("../src/ask.ts");

test("a saved answer keeps what the model said, and which model said it", async () => {
  const library = {
    chunks: [],
    search: async () => ({ lanes: {}, passages: [] }),
    find: async () => ({ lanes: {}, read: [], evidence: [], ms: { search: 1, rerank: 1 } }),
  };
  const row = await ask(library, "How much power?");
  expect(row.answer.canTell).toBe(false);
  expect(row.said).toEqual(said);
  expect(row.model).toBe("claude-haiku-5-5");
});
