# Field Manual RAG

A technician asks a question. The answer comes back with the page it was read from, marked so that it can be checked.

Much of what a repair manual knows is not written in sentences. It is in pressure curves, wiring diagrams and tables.
The usual trick is to have a model describe every picture once, and then search the descriptions. This project keeps
the pictures as pictures, and measures what that is worth against the usual trick.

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
**The calls are synthetic.** I wrote them and a speech model spoke them, with line noise added, because no public
recordings exist. Whisper then had to understand them.

## Results

<!-- results -->
<!-- /results -->

## Run it

Needs [Bun](https://bun.sh) 1.4. These need no model, no network and no downloads:

```bash
bun install
bun test           # parsing, figure finding, merging, citations, tolerances
bun run evals      # scores the saved answers again, and fails if the code would now do something else
bun run report     # fails if this README does not match the saved answers
bun run demo       # builds the demo into dist/
```

To build the library yourself you also need `pdftotext` from poppler, the Claude CLI, about 4 GB of disk and an hour or two:

```bash
bun scripts/download.ts                                   # manuals, photos, the page encoder
bun scripts/ingest-pages.ts && bun scripts/ingest-calls.ts
for kind in text call photo picture; do bun scripts/embed.ts $kind; done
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
