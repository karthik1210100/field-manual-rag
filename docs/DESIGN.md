# Field Manual RAG: design

- **Author:** Karthikeyan (karthik1210100)
- **Status:** Draft. The ship gates below were written before any evaluation was run.
- **Date:** 2026-12-12

## The problem

A technician asks why a unit keeps tripping on high pressure. The answer is a number on a chart, in a manual
nobody has read in full. Search over text finds the page that talks about the chart, not the number on it.

The usual shortcut is to ask a vision model to describe every picture once, store the descriptions, and search
those. It works until the question needs something the description left out. A chart with four curves holds
hundreds of readings. A caption keeps a handful.

So this project keeps the pictures as pictures until the moment of the question, and measures what that buys
against the shortcut, done as well as I can do it.

## Goals

- **G1.** One question searches manuals, photos and calls at once. Each kind of evidence has its own encoder.
- **G2.** A chart reaches the answering model as a picture, never as a description of one.
- **G3.** Every answer names the exact place it was read from, and code checks that the place was really shown.
- **G4.** "I cannot tell" is a good answer. A wrong number is a bad one, and the two are counted apart.
- **G5.** The comparison with captions is fair: same code, same model, same number of places.
- **G6.** Everything that needs no model is repeated in CI from saved results.

**Not goals:** a chat, user accounts, uploading your own manuals, or advice you can act on without reading the
page. The answer is a pointer to a page, not a replacement for it.

## Ship gates (written first)

| Gate | Pass mark |
|---|---|
| **S1. The test is fair** | 40 questions. At least 15 have an answer that is only in a chart or diagram. For each of those, the model is given the full text of the right page and must fail to answer |
| **S2. Pictures beat captions** | On those 15, at least 5 more right answers than the caption-only version |
| **S3. Every answer can be checked** | Every answer names a page (or a photo, or a second in a call) that was in the evidence, and shows a crop of it. 100% |
| **S4. Fast enough** | 95% of the 40 questions answered in under 6 seconds at k = 20, by the wall clock, including the start-up of the Claude CLI |
| **S5. Safe to act on** | At most 4 wrong answers out of 40. "I cannot tell" is not a wrong answer. A made-up answer to a question the corpus cannot answer is |

S1 to S4 come from the project brief. S5 is mine, because a wrong number on a roof is worse than no number.

## How it works

```mermaid
flowchart LR
  subgraph Once
    M[Manuals] --> T[Passages] --> B[BGE] --> TI[(text)]
    M --> F[Pages with figures] --> C[ColModernVBERT] --> PI[(picture)]
    P[Photos] --> S[SigLIP 2] --> PH[(photo)]
    A[Calls] --> W[Whisper] --> B2[BGE] --> CI[(call)]
  end
  Q[Question] --> TI & PI & PH & CI
  TI & PI & PH & CI --> R[Merge by rank, keep 20 places]
  R --> X[Cross-encoder reads the words]
  R --> V[Picture searches keep their own order]
  X & V --> E[Evidence: 6 places]
  E -- text as text, figures as pictures --> H[Claude Haiku]
  H --> K{Was the cited piece shown?}
  K -- yes --> OK[Answer, page and crop]
  K -- no --> NO[I cannot tell]
```

### Ingest

- **Text.** poppler's `pdftotext` gives the words of a page and the box of each word. Pages are cut into passages
  of about 250 tokens, and each passage remembers its box.
- **Figures.** A scan is one big picture, so a PDF's own list of pictures says nothing. `src/figures.ts` rubs out the
  words and looks at what ink is left. Marks that lie close together are one figure. It then takes in the axis
  numbers around it and the printed name under it. This works the same on scans and on clean PDFs.
- **Photos** are indexed by how they look and nothing else. Their titles stay out of the index, because a title such
  as "Burned contactor" would answer the question for the model, and nobody on a roof writes titles.
- **Calls** go through Whisper. The index holds what it heard, mistakes included, with the second each part starts.

### Search

A **place** is what a technician would open to check an answer: a page, a photo, or a moment of a call. All four
searches run side by side and return places. Their scores mean different things, so the lists are merged by
position (reciprocal rank fusion) and the best 20 places go on.

### Can a text-only cross-encoder rank pictures?

No, and pretending that it can is an easy mistake. A cross-encoder reads the question and a passage together. Given a
chart page, it sees the words printed around the chart. Given a photo, it sees nothing at all. If it had the last
word, every photo would lose to any paragraph that shares a word with the question.

So each kind of evidence has a judge that can see it, and each judge fills its own **seats** among the six places that go to the
model. The cross-encoder fills the seats for things made of words. The page search, which looks at the pixels, fills
the seats for charts. SigLIP fills the seat for a photo. Scores of different judges are never compared.

In the caption-only version everything is words, so there the cross-encoder fills all six seats.

### Answer

The model gets each page as labelled pieces: every passage as text, every figure as a picture cut from the page.
It must cite the one piece that holds the answer. Code then checks that the label exists. An answer with no
real label is replaced by "I cannot tell". Because every piece has a box, every citation can be shown as a crop.
