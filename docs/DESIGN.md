# Field Manual RAG: design

- **Author:** Karthikeyan (karthik1210100)
- **Status:** Evaluated. The ship gates below were written before any evaluation was run. Results, failed gates included, are in the README.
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

Not fairly. A cross-encoder reads the question and a passage together. Given a chart page, it sees the words printed
around the chart: the figure's name, the paragraph that points to it, and whatever axis labels the text layer caught.
That is often enough to find the page. On the tuning questions MiniLM put the right chart page first for 4 of 6, and second for one more
(tables below). But it cannot tell whether the chart holds the reading, so two pages with the same words rank the
same. Given a photo, it sees nothing at all. If it had the last word, every photo would lose to any paragraph that
shares a word with the question.

So each kind of evidence has a judge that can see it, and each judge fills its own **seats** among the six places that go to the
model. The cross-encoder fills the seats for things made of words. The page search, which looks at the pixels, fills
the seats for charts. SigLIP fills the seat for a photo. Scores of different judges are never compared.

In the caption-only version everything is words, so there the cross-encoder fills all six seats.

### Answer

The model gets each page as labelled pieces: every passage as text, every figure as a picture cut from the page.
It must cite the one piece that holds the answer. Code then checks that the label exists. An answer with no
real label is replaced by "I cannot tell". Because every piece has a box, every citation can be shown as a crop.

## Choices made by measuring

All of these were measured on the 15 tuning questions only. The 40 evaluation questions were not run until the
choices were fixed. `evals/tune.ts` repeats each measurement and saves it in `evals/results/`.

**Page encoder on the graphics card.** ColModernVBERT took 9 to 12 seconds a page on the processor, and about 2.4
seconds on the 6 GB card through WebGPU, model loading included. The 765 pages took two runs of about 15 minutes.
Four pages encoded both ways gave the same 272 vectors each (cosine 1.0000), so the faster index is the same index.
Questions are still encoded on the processor. All four searches together take about a second (see the README).

<!-- tuning -->
**Which search finds a chart.** Where each search ranks the right page for the 6 picture tuning questions, out of every page.

| Search | Right page first | In the top 5 | In the top 20 |
| --- | ---: | ---: | ---: |
| ColModernVBERT on the page | 0 | 2 | 3 |
| BGE on the words of the page | 5 | 5 | 5 |

**Which cross-encoder.** The same 20 candidate places for each of the 12 tuning questions that have words to read.

| Cross-encoder | Right place first | In the top 3 | Seconds, middle | Seconds, slowest |
| --- | ---: | ---: | ---: | ---: |
| gte-reranker-modernbert-base int8 | 5 | 9 | 3.5 | 4.5 |
| ms-marco-MiniLM-L-6-v2 fp32 | 9 | 10 | 0.8 | 1.0 |
| ms-marco-MiniLM-L-6-v2 int8 | 9 | 10 | 0.4 | 0.6 |

**How many seats each judge gets.** Tuning questions whose right place was among the places shown to the model, of 14.

| Words | Page search | Photo search | Picture | Text | Photo | Call | All |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 6 | 0 | 0 | 5 | 3 | 0 | 2 | 10 |
| 5 | 0 | 1 | 5 | 3 | 2 | 2 | 12 |
| 4 | 1 | 1 | 5 | 3 | 2 | 2 | 12 |
| 3 | 2 | 1 | 5 | 3 | 2 | 2 | 12 |
| 2 | 3 | 1 | 5 | 3 | 2 | 2 | 12 |
| 2 | 2 | 1 | 5 | 3 | 2 | 2 | 12 |
<!-- /tuning -->

**What the tables decided.** MiniLM int8 reranks: it put the right place first more often than the ModernBERT
reranker, in an eighth of the time. The seats tied, so the split chosen before tuning stayed. The first table is the
warning I did not act on: the page search found chart pages far less often than plain text search. Giving it seats
neither helped nor hurt on the tuning questions, so it stayed in. On the test it is the main reason the picture
version misses pages that the caption version finds.

**Haiku, not Sonnet.** The brief allowed Sonnet for the picture questions if reading charts was what failed. It was
not: on the pages both versions saw, Haiku read nearly all of them right (the "finding and reading apart" line in
the README). Finding the page failed, and a larger reader cannot fix that.

## Alternatives turned down

| Option | Why not |
|---|---|
| **Python, PyMuPDF and Qdrant**, as the brief suggested | The machine's Python had no package installer, and I could not bring one in. Every model here has an ONNX build that runs in Bun, so the project is TypeScript. PyMuPDF is also AGPL |
| **Qdrant** in any form | Its local mode exists only in the Python client, and a server is one more program to run. 2,926 passages, 765 pages and 55 photos fit in memory, and a search over all of them is plain arithmetic in `src/search.ts` |
| **pdf.js for the text** | In the scanned Air Force course it glued words together: 4% of characters were spaces, against 15 to 17% in the other manuals. poppler's `pdftotext` reads the same pages with normal spacing and gives each word a box |
| **One score for all kinds** | A cross-encoder score, a page-search score and a photo score measure different things. Sorting them together would rank by whichever model happens to give bigger numbers |
| **SigLIP 2 on each cut-out figure** | Not measured. Encoding 1,018 figures on the processor was more machine time than the shared laptop had to spare, and the page search above already shows how a picture search does against words |
| **Captions for photos in this version too** | That is the trap the brief warns about. Photos are found by SigLIP 2 and shown to the answering model as photos |
| **A larger cross-encoder** (`gte-reranker-modernbert-base`) | On the tuning questions it took about eight times as long as MiniLM and put the right place first less often. See the table above |

## Known gaps

- **I wrote the questions.** I looked at the pages and chose charts I could read, so the charts in the test are
  cleaner than the average chart in these manuals. Hard scans with faint curves are under-represented.
- **The splits share no page, but they share a style.** `evals/check.ts` fails if a page is used both for tuning and
  for the test. The questions are still of the same kinds in both, such as reading a pump curve at a given flow, so
  the tuning set was not blind to the style of the test.
- **The figure finder is a heuristic.** A page whose drawing it misses never reaches the page search, and a page
  whose figures it merges shows the model one large crop instead of two. I looked at a few dozen pages, not all 765.
- **A call is cited by a stretch, not a second.** Whisper's pieces are joined into passages of about 30 seconds, so
  that a question and its answer stay together. The citation points at the start of that stretch.
- **The calls are clean.** They are synthetic, read by a speech model with added line noise. Real calls have people
  talking over each other, accents and wind on a roof.
- **Each answer is one call to the Claude CLI**, which adds its own start-up time and about 600 tokens of its own
  context. An API client would be faster.
- **Tolerances are mine.** A numeric answer is right within a quarter of the gap between two printed numbers on the
  axis, or tighter. A stricter reader would mark some answers wrong.

## What reviews changed

Nothing yet. This section is filled in after the review round.
