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
  *Not met as built, found in review:* the two versions used different rules for choosing those places, and read
  different amounts of evidence. See "What reviews changed".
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

S3 was first judged by a check that let every "I cannot tell" pass and never looked at a crop. After the review it is
judged as written: every answer, including one that says "I cannot tell", must name a place that was shown, with a
crop. G4 calls "I cannot tell" a good answer, but S3's words make no exception for it, so S3 now fails.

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

In the caption-only version everything is words, so there the cross-encoder fills all six seats. That made the two
versions' rules for choosing evidence different. The review found that the difference hid right pages from the
picture version on the test. On the tuning questions the cross-encoder-only rule had lost every photo instead (the
seats table below), which is why the seats existed. A rule that serves both still needs to be found.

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
neither helped nor hurt on the tuning questions, so it stayed in. I first wrote here that it is the main reason the
picture version misses pages on the test. The review showed otherwise: most of those misses came from the seats and
from merging the ranked lists, not from the page search alone ("Added after the review" in the README).

**Haiku, not Sonnet.** The brief allowed Sonnet for the picture questions if reading charts was what failed. It was
not: on the pages both versions saw, Haiku read nearly all of them right (the "finding and reading apart" line in
the README). Choosing the pages failed, and a larger reader cannot fix that.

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
- **A call is cited by half a call, not a second.** Whisper's pieces are joined into passages of about 30 seconds,
  so that a question and its answer stay together. These calls are about a minute long, so each is cut into two
  stretches, and most call answers cite the first, from 0:00. Cutting finer would mean re-running everything that
  depends on the calls, so the wording was changed instead.
- **The two versions read different amounts.** In the middle question the caption version read about twice as many
  pieces and several times the text of the picture version, and the picture version shows at most three figures of
  a page. No saved outcome is known to turn on it, but the comparison is not like for like.
- **Merging by position can drop a good page.** Reciprocal rank fusion rewards a place that several lists agree on.
  A page that only the page search ranks well can fall past the 20 kept, as one test question showed.
- **The calls are clean.** They are synthetic, read by a speech model with added line noise. Real calls have people
  talking over each other, accents and wind on a roof.
- **Each answer is one call to the Claude CLI**, which adds its own start-up time and about 600 tokens of its own
  context. An API client would be faster.
- **Tolerances are mine.** A numeric answer is right within a quarter of the gap between two printed numbers on the
  axis, or tighter. A stricter reader would mark some answers wrong.

## What reviews changed

One outside review, after the results were published. The reviewer recomputed every published number, and they held.
The findings were about the diagnosis, one gate check, licences and wording. New checks and runs sit beside the
recorded results and are labelled "added after the review". Code fixes started as tests that failed first.

| # | Finding | What changed | Published numbers that moved |
|---|---|---|---|
| 1 | The README blamed the page search for the picture version's misses. In fact it gave the cross-encoder 3 of 6 places and always one to a photo, while the caption version gave it all 6. Two misses (ranked 4th by the cross-encoder) came from that rule, one from rank merging, two from search | Diagnosis corrected in the README and above. "Same code" now names the different rule. A test replays both rules on the saved searches (`tests/after-review.test.ts`). The picture version was run again on the 15 picture questions with the caption rule, beside the recorded run | None of the recorded ones. New: the replay (12 of 15 pages shown against 10) and the re-run (10 right, against 12 for captions). S2 stays a fail as recorded |
| 2 | S3 could not fail: the citation check drops unshown citations before saving, the S3 check passed every "I cannot tell", and nothing checked the crop. The judge passed a right number cited from a wrong page, a value its own words contradicted, and denied words | S3 applied as written, with a crop check (`citesWithCrop`). The judge now needs a right cited place, words that agree with the value, and no denial (`tests/judge.test.ts`). pic-10's diagram is printed twice, so hvac-controls/89 was added as a right place, marked `corrected` | S3: pass, "40 of 40", became fail, "27 of 27 citing answers; 13 cite nothing". For the picture version's picture questions, "Merged, top 5" and "Shown to the model" in the "Finding the page" table went from 9 to 10, and the "finding and reading apart" line went from 9 shown, 8 and 8 right, to 10 shown, 9 and 9 right. No answer changed outcome under the new judge |
| 3 | Raw answers were not saved, so "I cannot tell" answers and S1's text-only runs cannot be audited | Rows now keep the model's own answer (`said`) and the model's name | None. The existing runs are marked as not auditable this way |
| 4 | The demo and README called every manual a US government work. The fan and pump sourcebooks were made with trade associations and hold company material. Most photos are CC BY-SA | The sourcebooks' pages were taken out of the repository, its history and the demo, which links to the PDFs instead (`tests/licences.test.ts`). The footer, the README and `corpus/manuals.json` say exactly what each manual is. Photo captions say the copies were resized. `LICENSE` stays plain MIT, and the exceptions are listed in the README | None |
| 5 | The versions read different amounts of evidence | Disclosed, from `evals/evidence-size.ts` | None |
| 6 | A call citation is half a call, and the demo promised "the second it came from" | Wording changed in the demo and here. The calls were not cut again | None |
| 7 | Demo: tables without names, `aria-live` on the answer, and no sign at 390 px that a table scrolls | Named regions, `aria-live` removed (focus already moves to the answer), a visible hint above each table on narrow screens. Checked in headless Chrome, failing first | None |
| 8 | The model was not pinned, and rows did not say which model answered | `claude-haiku-5-5` is pinned and recorded in every new row. The earlier runs asked for the alias "haiku", and which model that was is inferred, not recorded | None |
