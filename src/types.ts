/** Left, top, right, bottom, as fractions of the page. The same box works at any resolution. */
export type Box = [left: number, top: number, right: number, bottom: number];

export type Word = { text: string; box: Box };

/** A chart, table, drawing or photo found on a page. `label` is the printed name, such as "Figure 5-12". */
export type Figure = { box: Box; label: string };

/**
 * `text` is a passage of a manual, `picture` a page with figures, `photo` a photograph, `call` a moment of a recording.
 * `caption` is a model's description of a figure or photo. Only the version this project is compared with uses it.
 */
export type Modality = "text" | "picture" | "photo" | "call" | "caption";

export type Chunk = {
  id: string;
  modality: Modality;
  /** The manual, photo or call it came from. */
  source: string;
  /** Page of the PDF file, counted from 1. */
  page?: number;
  /** What was read or heard. A photo has none, and a picture has only the text printed on its page. */
  text: string;
  /** Where a passage is printed on its page. */
  box?: Box;
  figures?: Figure[];
  /** Seconds into the call. */
  from?: number;
  to?: number;
};
