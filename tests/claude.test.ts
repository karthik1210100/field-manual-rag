import { expect, test } from "bun:test";
import { z } from "zod";
import { readReply } from "../src/claude.ts";

// Added after the review: the saved rows did not say which model answered.
test("the reply names the model that wrote it, and keeps only the checked value and the usage", () => {
  const output = [
    { type: "system", subtype: "init", model: "claude-haiku-5-5" },
    { type: "assistant", message: { model: "claude-haiku-5-5", content: [{ type: "text", text: "anything at all" }] } },
    { type: "result", subtype: "success", structured_output: { n: 4 }, total_cost_usd: 0.001, duration_api_ms: 900, usage: { input_tokens: 10, cache_read_input_tokens: 5, output_tokens: 7 } },
  ].map((event) => JSON.stringify(event)).join("\n");
  expect(readReply(output, 0, z.object({ n: z.number() }))).toEqual({
    value: { n: 4 }, model: "claude-haiku-5-5", usage: { costUsd: 0.001, apiMs: 900, inputTokens: 15, outputTokens: 7 },
  });
});

test("no structured answer is an error, not an empty reply", () => {
  expect(() => readReply(JSON.stringify({ type: "result", subtype: "error_max_turns" }), 0, z.object({}))).toThrow("no answer");
});
