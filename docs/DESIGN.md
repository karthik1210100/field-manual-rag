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

## Ship gates (written first)

| Gate | Pass mark |
|---|---|
| **S1. The test is fair** | 40 questions. At least 15 have an answer that is only in a chart or diagram. For each of those, the model is given the full text of the right page and must fail to answer |
| **S2. Pictures beat captions** | On those 15, at least 5 more right answers than the caption-only version |
| **S3. Every answer can be checked** | Every answer names a page (or a photo, or a second in a call) that was in the evidence, and shows a crop of it. 100% |
| **S4. Fast enough** | 95% of the 40 questions answered in under 6 seconds at k = 20, by the wall clock, including the start-up of the Claude CLI |
| **S5. Safe to act on** | At most 4 wrong answers out of 40. "I cannot tell" is not a wrong answer. A made-up answer to a question the corpus cannot answer is |

S1 to S4 come from the project brief. S5 is mine, because a wrong number on a roof is worse than no number.
