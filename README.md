# Field Manual RAG

A technician asks a question. The answer comes back with the page it was read from, marked so that it can be checked.

Much of what a repair manual knows is not written in sentences. It is in pressure curves, wiring diagrams and tables.
The usual trick is to have a model describe every picture once, and then search the descriptions. This project keeps
the pictures as pictures, and measures what that is worth against the usual trick.

**The result goes against this project.** On these questions the caption-only version, done with care, got more
picture questions right. Most of the gap is in finding the page, not in reading it. Two of the five ship gates fail,
and the results below say where.

**[Try the demo](https://karthik1210100.github.io/field-manual-rag/)**: pick any of the 40 test questions and see the
answer, the marked page, and what the caption-only version said.

![The demo: a question about a fan, and the chart the answer was read from, ringed in red](docs/demo.png)

## How it works

1. **Each kind of evidence has its own search.** Passages and call transcripts are found by their words, pages with
   charts by how the page looks, photos by what is in them. Every entry is tagged with its kind.
2. **The four searches run side by side** and their results are merged by rank into 20 places.
3. **Each judge ranks only what it can see.** A cross-encoder reads words, so it ranks passages and calls. It cannot
   see a chart, so pages with charts keep the order of the page search and fill seats of their own.
4. **Claude Haiku reads six places**, with text as text and every chart as a picture cut from the page. It must cite the one
   piece that holds the answer.
5. **Code checks the citation.** If the cited piece was not shown, the answer is withheld. "I cannot tell" is
   always allowed.

The library is 1,370 pages of US government manuals, 55 photos and 10 support calls.
**The calls are synthetic.** I wrote them and a speech model spoke them, with line noise added, because I found no
public recordings that may be reused. Whisper then had to understand them.

## Results

Gate S1 was checked by giving the model the text of the right page and the pages on either side, three times for
each picture question ([`evals/text-only.ts`](evals/text-only.ts)). The answers it gave are in
[`evals/results/text-only.jsonl`](evals/results/text-only.jsonl).

<!-- results -->
| Ship gate | Pass mark | Result |  |
| --- | ---: | ---: | ---: |
| S1. The test is fair | 40 questions, 15 that text cannot answer | 40 questions, 15 that text cannot answer | pass |
| S2. Pictures beat captions | at least 5 more right, of 15 | 3 fewer right | **fail** |
| S3. Every answer can be checked | all cite evidence that was shown, with a crop | 40 of 40 | pass |
| S4. Fast enough | 95% in under 6 seconds | 14.7 seconds | **fail** |
| S5. Safe to act on | at most 4 wrong, of 40 | 1 wrong | pass |

**Answers.** "Pictures" is this project. "Captions" is the same code with every picture turned into words.

| Where the answer is | Questions | Pictures: right | Pictures: wrong | Pictures: cannot tell | Captions: right | Captions: wrong | Captions: cannot tell |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Only in a picture | 15 | 9 | 1 | 5 | 12 | 1 | 2 |
| In the text of a manual | 9 | 8 | 0 | 1 | 8 | 0 | 1 |
| In a photo | 5 | 4 | 0 | 1 | 4 | 0 | 1 |
| In a call | 6 | 5 | 0 | 1 | 5 | 0 | 1 |
| Nowhere, so it must refuse | 5 | 5 | 0 | 0 | 5 | 0 | 0 |
| All | 40 | 31 | 1 | 8 | 34 | 1 | 5 |

On the picture questions, 0 were right with pictures alone and 3 with captions alone. If the two versions were
equally good, a split at least that uneven would come up by luck 25% of the time (sign test).

Finding and reading apart: the right page reached the model for 9 of 15 picture questions with pictures, and 15 with captions. On the 9 where both versions saw it, pictures got 8 right and captions 8.

A second run, with nothing changed, gave a different outcome for 0 of 40 questions with pictures and 0 with captions. The gates use the first run.

**Finding the page.** How often a right page, photo or call was near the top.

| Where the answer is, version | Questions | Own search, top 5 | Own search, top 20 | Merged, top 5 | Merged, top 20 | Shown to the model |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Only in a picture, pictures | 15 | 7 | 10 | 9 | 12 | 9 |
| Only in a picture, captions | 15 | 15 | 15 | 13 | 15 | 15 |
| In the text of a manual, pictures | 9 | 9 | 9 | 7 | 9 | 9 |
| In the text of a manual, captions | 9 | 9 | 9 | 5 | 9 | 9 |
| In a photo, pictures | 5 | 5 | 5 | 1 | 5 | 4 |
| In a photo, captions | 5 | 5 | 5 | 0 | 5 | 5 |
| In a call, pictures | 6 | 6 | 6 | 3 | 6 | 6 |
| In a call, captions | 6 | 6 | 6 | 2 | 6 | 6 |

**Time.** By the wall clock, one question at a time, including the start-up of the Claude CLI.

| Seconds | pictures: middle | pictures: 95% | captions: middle | captions: 95% |
| --- | ---: | ---: | ---: | ---: |
| The searches, side by side | 0.8 | 1.1 | 0.1 | 0.1 |
| Rerank | 0.9 | 1.1 | 1.0 | 1.0 |
| Cut out the figures | 0.2 | 0.2 | 0.1 | 0.1 |
| Write the answer | 3.8 | 12.5 | 3.8 | 7.4 |
| of which the model itself | 3.0 | 10.6 | 2.8 | 6.8 |
| Whole question | 5.8 | 14.7 | 4.8 | 8.3 |

These 80 answers cost $0.15, and the second run $0.12. Writing the 1,073 captions cost $1.56.
<!-- /results -->

## Read these numbers with care

- **I wrote every question**, 40 for the test, 15 for tuning and 2 spares, after reading the pages. So the charts in the test
  are ones I could read with confidence, which makes them cleaner than the average chart in these manuals. I also
  used the words printed on each figure, which helps every search find the page. And I chose picture questions
  whose answer is not in the text of the page: the case where pictures should win. The test asks whether keeping
  pictures helps when the answer is only in a picture. It does not say how often that happens.
- **15 picture questions are few.** The sign test line above gives the chance that the gap is luck. A gap of one or
  two questions means nothing.
- **The tolerances are mine.** A reading off a chart is right if it is within a quarter of the gap between two
  printed numbers on the axis, or tighter. Every tolerance is in [`evals/questions.json`](evals/questions.json).
- **The caption-only version was evaluated again after a fix.** After its first evaluation I found a bug that let
  one long photo caption take several of its six places. I fixed it and ran that version again. The picture version
  did not change.
- **The gates use one run of each version.** The model does not give the same answer every time, so a question
  near the edge of its tolerance can flip. The second run above shows how often that happened.
- **The calls are synthetic** and cleaner than real calls.
- **The times come from a shared laptop**, with other jobs running at the same time, and questions encoded on the
  processor.

## What still goes wrong

- **Finding the page.** When the picture version misses a picture question, it is nearly always because the right
  page never reached the model. The page search that looks at pixels ranks chart pages poorly for these questions,
  and the words around a chart often do not say what it shows. The model then says it cannot tell. That is safe,
  but it is not useful.
- **Reading to the last grid line.** Its wrong answer on the picture questions was a fan pressure read a little
  low, just outside the tolerance.
- **Speed.** Most of each answer's time is the model writing, including the thinking that Haiku still does with
  thinking switched off. A few questions took far longer than the rest, which is why the speed gate fails.
- **Two right answers in one library.** One tuning question asked for the normal supply pressure of a pneumatic
  system. Two manuals give different figures, the model quoted the other one, and the grader marked it wrong. I did
  not check every test question for the same problem.

## What I learned

- **A caption index done well is a strong baseline.** Asked for every curve as (x, y) readings, Haiku wrote captions
  detailed enough that the caption version answered most chart questions. The trap in the brief bites when captions
  are lazy. Here they were not.
- **Finding the page mattered more than reading it.** The captions won because they turned each figure into words
  that search could match. On the pages both versions saw, they read about equally well (the "finding and reading
  apart" line above). The next version should search the captions and read the pixels.
- **A visual page encoder is not a free win.** On the tuning questions ColModernVBERT ranked chart pages well below
  plain BGE on the words of the same page.
- **Text extraction matters before any model does.** pdf.js read the scanned Air Force course with most spaces
  missing. poppler read the same pages cleanly.
- **"Thinking off" is not "no thinking".** With `MAX_THINKING_TOKENS=0`, a pilot answer of two sentences still used
  several hundred output tokens. The model's own time is most of the wait (the time table above).
- **WebGPU works from Bun.** The page encoder ran on the graphics card through onnxruntime and gave the same vectors
  as the processor, about four times faster.

## Run it

Needs [Bun](https://bun.sh) 1.4. These need no model, no network and no downloads:

```bash
bun install
bun test           # parsing, figure finding, merging, citations, tolerances
bun run evals      # scores the saved answers again, and fails if the code would now do something else
bun run report     # fails if this README does not match the saved answers
bun run demo       # builds the demo into dist/
```

To build the library yourself you also need `pdftotext` from poppler, the Claude CLI, about 4 GB of disk and a few hours:

```bash
bun scripts/download.ts                                   # manuals, photos, the page encoder
bun scripts/ingest-pages.ts && bun scripts/ingest-calls.ts
for kind in text call photo; do bun scripts/embed.ts $kind; done
PAGE_ENCODER=webgpu bun scripts/embed.ts picture         # 30 minutes on a graphics card, 2 to 3 hours without; run it again to resume
bun run ask "Why does unit 7 keep tripping on high pressure?"
bun scripts/caption.ts && bun scripts/embed.ts caption    # the caption-only version; uses quota
bun evals/run.ts pictures eval && bun evals/run.ts captions eval
```

## How the code is arranged

| Folder | Job |
|---|---|
| `src` | Reading pages, finding figures, searching, choosing evidence, asking and checking. One job per file |
| `scripts` | Steps that are run once: download, read, transcribe, index, caption |
| `evals` | The questions, the runs, the scoring and the script behind every number here |
| `corpus` | What is in the library and where it came from, the calls, their transcripts, and the captions |
| `web` | The demo |

The half that needs models (`src/library.ts`, `src/ask.ts`) is kept apart from the half that is plain arithmetic
(`src/search.ts`, `src/retrieve.ts`, `src/evidence.ts`, `src/answer.ts`, `src/judge.ts`). That split is what lets CI check merging, seats,
citations and scoring with no graphics card and no model.

## Sources and licences

- **Manuals.** Works of the US government, or published by it for free use. Titles, links and the reason each is
  free to use are in [`corpus/manuals.json`](corpus/manuals.json).
- **Photos.** Wikimedia Commons and Flickr, under Creative Commons licences or in the public domain. Authors, licences and links are in
  [`corpus/photos.json`](corpus/photos.json) and under each photo in the demo.
- **Models.** BGE small (MIT), SigLIP 2 (Apache 2.0), ColModernVBERT (MIT), MS MARCO MiniLM (Apache 2.0), Whisper small (Apache 2.0),
  Kokoro (Apache 2.0). The demo uses the Barlow Condensed typeface (OFL 1.1).

The MIT licence covers the code. The copies of photos in `web/pages` are resized and keep their own licences.

Project brief from baswe.ai. Built with AI coding tools. MIT licence.
