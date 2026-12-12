/** The shape of demo.json, shared by the script that writes it and the page that reads it. */
import type { Kind } from "../evals/types.ts";
import type { Pin } from "../src/evidence.ts";
import type { Outcome } from "../src/judge.ts";

export type Said = { outcome: Outcome; answer: string; seconds: number; cite?: Pin };

type Image = { image: string; width: number; height: number; title: string; author: string; url: string };
export type Page = Image & { kind: "page"; page: number };
export type Photo = Image & { kind: "photo"; licence: string; licenceUrl: string };
export type Call = { kind: "call"; title: string; audio: string; lines: { id: string; text: string; from: number }[] };
export type Place = Page | Photo | Call;

export type Demo = {
  questions: { id: string; kind: Kind; question: string; expected: string; places: string[]; pictures: Said; captions: Said; caption?: string }[];
  places: Record<string, Place>;
};
