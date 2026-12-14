import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

export type Part = { text: string } | { image: Uint8Array; mediaType: "image/png" | "image/jpeg" };
export type Usage = { costUsd: number; apiMs: number; inputTokens: number; outputTokens: number };
/** `model` is the model that wrote the reply, as the CLI names it. */
export type Reply<T> = { value: T; usage: Usage; model: string };

/** Pinned, so that an alias moving to a newer model cannot change the results unseen. The runs before the review used "haiku". */
export const MODEL = "claude-haiku-5-5";

const EMPTY_FOLDER = mkdtempSync(join(tmpdir(), "fieldmanual-"));

/**
 * One question to a Claude model through the Claude Code CLI, which uses the machine's login. The CLI gets no tools,
 * no settings and an empty folder. It still adds a short note of its own, so only the checked reply and the usage
 * numbers leave this function, never the raw output. `parts` may still be on its way: the CLI starts up meanwhile.
 */
export async function askClaude<T>(model: string, system: string, parts: Part[] | Promise<Part[]>, schema: z.ZodType<T>): Promise<Reply<T>> {
  const { $schema: _, ...jsonSchema } = z.toJSONSchema(schema);
  const child = Bun.spawn([
    "claude", "-p", "--model", model, "--system-prompt", system, "--json-schema", JSON.stringify(jsonSchema),
    "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--tools", "", "--setting-sources", "",
    "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence",
  ], {
    cwd: EMPTY_FOLDER,
    env: { ...process.env, MAX_THINKING_TOKENS: "0" },
    stdin: "pipe", stdout: "pipe", stderr: "pipe", timeout: 120_000,
  });
  const content = (await parts).map((part) => "text" in part
    ? { type: "text", text: part.text }
    : { type: "image", source: { type: "base64", media_type: part.mediaType, data: Buffer.from(part.image).toString("base64") } });
  child.stdin.write(`${JSON.stringify({ type: "user", message: { role: "user", content } })}\n`);
  child.stdin.end();
  const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
  return readReply(output, code, schema);
}

/** Takes the checked answer, the usage and the model's name out of the CLI's events, and nothing else. */
export function readReply<T>(output: string, code: number, schema: z.ZodType<T>): Reply<T> {
  const events = output.trim().split("\n").map((line) => JSON.parse(line));
  const result = events.find((event) => event.type === "result");
  if (code !== 0 || !result?.structured_output) throw new Error(`The model gave no answer (exit ${code}, ${result?.subtype ?? "no result"})`);
  const { input_tokens = 0, cache_read_input_tokens = 0, cache_creation_input_tokens = 0, output_tokens = 0 } = result.usage;
  return {
    value: schema.parse(result.structured_output),
    model: events.find((event) => event.type === "assistant")?.message?.model ?? "unknown",
    usage: {
      costUsd: result.total_cost_usd, apiMs: result.duration_api_ms,
      inputTokens: input_tokens + cache_read_input_tokens + cache_creation_input_tokens, outputTokens: output_tokens,
    },
  };
}
