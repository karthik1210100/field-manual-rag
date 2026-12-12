import { z } from "zod";

export const Answer = z.object({
  canTell: z.boolean().describe("false if the evidence does not hold the answer"),
  answer: z.string().describe("one or two short sentences a technician can act on"),
  value: z.number().nullable().describe("the number asked for, in plain units, or null if the answer is not one number"),
  unit: z.string().describe("unit of the value, or an empty string"),
  cite: z.string().describe("the label of the one piece of evidence the answer came from, such as E3 or E3.2"),
});
export type Answer = z.infer<typeof Answer>;

export const NO_ANSWER: Answer = { canTell: false, answer: "I cannot tell from the manuals, photos and calls I have.", value: null, unit: "", cite: "" };

/** An answer that names no real piece of evidence cannot be checked, so it is withheld. */
export function withCheckedCitation(answer: Answer, labels: string[]): Answer {
  const cite = answer.cite.replace(/[[\]\s]/g, "");
  return answer.canTell && labels.includes(cite) ? { ...answer, cite } : { ...NO_ANSWER };
}
