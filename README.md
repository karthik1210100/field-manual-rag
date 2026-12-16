# Field Manual RAG

A technician asks a question. The answer comes back with the page it was read from, marked so that it can be checked.

Much of what a repair manual knows is not written in sentences. It is in pressure curves, wiring diagrams and tables.
The usual trick is to have a model describe every picture once, and then search the descriptions. This project keeps
the pictures as pictures, and measures what that is worth against the usual trick.

**The result goes against this project.** On these questions the caption-only version, done with care, got more
picture questions right. Most of the gap is in which pages reached the model, not in reading them. Part of that is
the picture version's own rule for choosing its six places, which an outside review found after the results were
published. Three of the five ship gates fail, and the results below say where and what the review changed.

**[Try the demo](https://karthik1210100.github.io/field-manual-rag/)**: pick any of the 40 test questions and see the
answer, the marked page, and what the caption-only version said. Pages of the two sourcebooks are linked, not shown
(see "Sources and licences").

![The demo: a question about a fan starter circuit, and the diagram the answer was read from, ringed in red](docs/demo.png)

## How it works

1. **Each kind of evidence has its own search.** Passages and call transcripts are found by their words, pages with
   charts by how the page looks, photos by what is in them. Every entry is tagged with its kind.
2. **The four searches run side by side** and their results are merged by rank into 20 places.
3. **Each judge ranks only what it can see.** A cross-encoder reads words, so it ranks passages and calls. It cannot
   see a chart, so pages with charts keep the order of the page search and fill seats of their own: three places for
   the cross-encoder, two for the page search, one for the photo search. The caption-only version has only words, so
   there the cross-encoder fills all six. That difference is not small: see "Added after the review" below.
4. **Claude Haiku reads six places**, with text as text and every chart as a picture cut from the page. It must cite the one
   piece that holds the answer.
5. **Code checks the citation.** If the cited piece was not shown, the answer is withheld. "I cannot tell" is
   always allowed.

The library is 1,370 pages of manuals published by US government departments, 55 photos and 10 support calls.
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
| S3. Every answer can be checked | every answer cites evidence that was shown, with a crop | 27 of 27 citing answers; 13 cite nothing | **fail** |
| S4. Fast enough | 95% in under 6 seconds | 14.7 seconds | **fail** |
| S5. Safe to act on | at most 4 wrong, of 40 | 1 wrong | pass |

**Answers.** "Pictures" is this project. "Captions" is the same code with every picture turned into words, and one
rule that differs: there the cross-encoder fills all six places, because everything is words. The picture version gives
it three, two to the page search and one to the photo search. The review below shows what that rule cost.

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

Finding and reading apart: the right page reached the model for 10 of 15 picture questions with pictures, and 15 with captions. On the 10 where both versions saw it, pictures got 9 right and captions 9.

A second run, with nothing changed, gave a different outcome for 0 of 40 questions with pictures and 0 with captions. The gates use the first run.

**Finding the page.** How often a right page, photo or call was near the top.

| Where the answer is, version | Questions | Own search, top 5 | Own search, top 20 | Merged, top 5 | Merged, top 20 | Shown to the model |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Only in a picture, pictures | 15 | 7 | 10 | 10 | 12 | 10 |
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

**Added after the review.** An outside review came after the results above were published. What it found is below,
beside the recorded results. No gate verdict changed except S3.

- **S3, applied as written.** It was first published as a pass, 40 of 40. The check behind it let every "I cannot tell"
  pass and never looked at the crop. The written rule says every answer names a place that was shown, with a crop. An
  answer that says "I cannot tell" names none, so S3 fails.
- **Why the picture version missed pages.** The README first blamed the page search. The saved searches say otherwise.
  For each picture question whose right page it never showed: pic-01: the cross-encoder put it 4th, but it had only 3 places to fill; pic-08: the cross-encoder put it 4th, but it had only 3 places to fill; pic-09: no search found it; pic-11: the page search put it 6th, and merging put it 29th, past the 20 kept; pic-12: the text search put it 20th, and merging put it 76th, past the 20 kept.
- **The evidence rule.** Replayed on the saved searches, with no model, the caption version's rule would have shown the
  right page for 12 of 15 picture questions with pictures, against 10 with the picture version's own rule. It adds pic-01 and pic-08 and loses none.
- **Run again with that rule.** The picture version, on the 15 picture questions only, with the pinned model: 10 right,
  2 wrong, 3 cannot tell. The recorded caption version got 12 right, 1 wrong and 2 cannot tell on the same questions. S2 stays as recorded.
- **The amount of evidence.** In the middle question, the caption version read 35 pieces with 26,772 characters
  of text. The picture version read 16 pieces with 7,176 characters and 6 images, and shows at most three figures a page.
- **Corrected after the fact:** pic-10, after the review: hvac-controls/89 prints the same starter circuit as Figure 48, so it was added as a right place.
- **The judge** now needs the cited place to be a right place, the words of an answer to agree with its value, and a
  word not to be denied. No saved test answer changed outcome under the stricter judge, once the correction above was made.
- **What the model said, and which model.** Rows saved from now on keep the model's own answer from before the citation
  check, and the model's name. The run with the caption rule has both: claude-haiku-5-5. The other runs have neither.
  Their "I cannot tell" answers, including those of the text-only test behind S1, were saved as the same stock sentence,
  so they cannot be audited for what the model said. Their model is not recorded either: they asked for the CLI alias
  "haiku", which named claude-haiku-5-5 when it was checked the same afternoon, after the last of them. That is an
  inference, not a record.
- **A call is cited by a stretch, not a second.** Each call is cut into 2 stretches. Of the 5 call answers
  with pictures that cite a call, 4 cite the first, from 0:00.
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
- **The two versions did not get the same evidence.** They used different rules for choosing the six places, and the
  caption version read about twice as many pieces and several times as much text ("Added after the review"). I first
  called it "the same code". That was true of the code, not of the evidence.
- **Some checks came after the results.** The stricter judge, S3 applied as written, the replay of the caption rule
  and the run with it were all added after an outside review, and are labelled where they appear.
- **The calls are synthetic** and cleaner than real calls.
- **The times come from a shared laptop**, with other jobs running at the same time, and questions encoded on the
  processor.

## What still goes wrong

- **Choosing the pages.** When the picture version misses a picture question, it is nearly always because the right
  page never reached the model. I first blamed the page search. The review traced most misses to how the places were
  chosen instead: the cross-encoder had too few of them to fill, and merging the four ranked lists by position dropped
  a page that one search had near the top. Only some were pages no search found ("Added after the review"). The
  model then says it cannot tell. That is safe, but it is not useful.
- **Reading to the last grid line.** Its wrong answers on picture questions were curve readings a little off, just
  outside the tolerance.
- **Speed.** Most of each answer's time is the model writing, including the thinking that Haiku still does with
  thinking switched off. A few questions took far longer than the rest, which is why the speed gate fails.
- **Two right answers in one library.** One tuning question asked for the normal supply pressure of a pneumatic
  system. Two manuals give different figures, the model quoted the other one, and the grader marked it wrong. A test
  question had the same problem the other way round: its circuit is printed twice in one manual, both versions cited
  the second copy, and it was added as a right place after the review. I did not check every test question for this.

## What I learned

- **A caption index done well is a strong baseline.** Asked for every curve as (x, y) readings, Haiku wrote captions
  detailed enough that the caption version answered most chart questions. The trap in the brief bites when captions
  are lazy. Here they were not.
- **How evidence is chosen can decide a comparison.** I gave the two versions different rules for choosing the six
  places and called it the same code. That rule alone hid right pages from the picture version. With the same rule
  the captions still found more pages, because a caption turns a figure into words that search can match. On the
  pages both versions saw, they read about equally well. The next version should search the captions and read the
  pixels, with one rule for both.
- **A check that cannot fail is not a check.** S3 passed every "I cannot tell" and never looked at a crop, and the
  judge passed a right number cited from the wrong page. My own tests did not catch either. The review did.
- **A visual page encoder is not a free win.** On the tuning questions ColModernVBERT ranked chart pages well below
  plain BGE on the words of the same page.
- **Text extraction matters before any model does.** pdf.js read the scanned Air Force course with most spaces
  missing. poppler read the same pages cleanly.
- **"Thinking off" is not "no thinking".** With `MAX_THINKING_TOKENS=0`, a pilot answer of two sentences still used
  several hundred output tokens. The model's own time is most of the wait (the time table above).
- **WebGPU works from Bun.** The page encoder ran on the graphics card through onnxruntime and gave the same vectors
  as the processor, about four times faster.

## Run it

### Review the saved answers

Install dependencies with [Bun](https://bun.sh) 1.4 from the repository root. The first install
may download packages. You do not need the manuals, page encoder or Claude CLI for this path.

```bash
bun install
```

Once dependencies are installed, the following checks use the saved data offline. They score
existing answers, so a passing replay does not show that a new model run will return the same
answers. To inspect the text-only control, compare `evals/text-only.ts` with the recorded
responses in `evals/results/text-only.jsonl`.

```bash
bun test           # parsing, figure finding, merging, citations, tolerances
bun run evals      # scores the saved answers again, and fails if the code would now do something else
bun run report     # fails if this README does not match the saved answers
bun run demo       # builds the demo into dist/
```

### Rebuild the library and generate new answers

This path downloads the corpus and can use model quota. To build the library yourself you also need `pdftotext` from poppler, the Claude CLI, about 4 GB of disk and a few hours:

```bash
bun scripts/download.ts                                   # manuals, photos, the page encoder
bun scripts/ingest-pages.ts && bun scripts/ingest-calls.ts
for kind in text call photo; do bun scripts/embed.ts $kind; done
PAGE_ENCODER=webgpu bun scripts/embed.ts picture         # 30 minutes on a graphics card, 2 to 3 hours without; run it again to resume
bun run ask "Why does unit 7 keep tripping on high pressure?"
bun scripts/caption.ts && bun scripts/embed.ts caption    # the caption-only version; uses quota
bun evals/run.ts pictures eval && bun evals/run.ts captions eval
bun evals/run.ts pictures eval same-rule && bun evals/evidence-size.ts   # added after the review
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

The MIT licence in [`LICENSE`](LICENSE) covers the code and nothing else. These keep their own terms:

- **Manuals.** All six were published by US government departments, but not all were written by the government alone.
  - Four were: the Army air conditioner manual, the Army Corps of Engineers controls manual, the Department of
    Energy handbook, and the Air Force course. The Air Force course's foreword says that it used some copyrighted
    material with approval.
  - The fan and pump sourcebooks were developed by the Department of Energy with trade associations (AMCA
    International and the Hydraulic Institute) and prepared by national laboratories and a consultancy. They hold
    material credited to companies, such as a glossary used with permission and cover photos. They are read for the
    evaluation, but no page of them is copied here: the demo links to the PDFs on energy.gov.
  - The page images in `web/pages` come only from the other four. What each manual is, and where it came from, is in
    [`corpus/manuals.json`](corpus/manuals.json).
- **Photos.** From Wikimedia Commons and Flickr. Each keeps its own licence: most are CC BY or CC BY-SA, a few are in
  the public domain. The author, licence and link for each are in [`corpus/photos.json`](corpus/photos.json) and
  under each photo in the demo. The copies in `web/pages` are resized, and that is the only change made to them.
- **Support calls.** Synthetic. I wrote them and a speech model spoke them. They describe no real event or person.
- **Captions** in `corpus/captions.jsonl` were written by Claude Haiku about the figures and photos above.
- **Models.** BGE small (MIT), SigLIP 2 (Apache 2.0), ColModernVBERT (MIT), MS MARCO MiniLM (Apache 2.0), Whisper small (Apache 2.0),
  Kokoro (Apache 2.0). The demo uses the Barlow Condensed typeface (OFL 1.1).

Project brief from baswe.ai. Built with AI coding tools. The code is under the MIT licence; the rest keeps the terms above.
