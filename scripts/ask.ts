/** Answers one question from the terminal: bun run ask "Why does unit 7 keep tripping?" */
import { ask } from "../src/ask.ts";
import { openLibrary } from "../src/library.ts";

const question = process.argv.slice(2).join(" ").trim();
if (!question) throw new Error('Give a question, for example: bun run ask "Why does unit 7 keep tripping?"');
const { answer, pieces, ms } = await ask(await openLibrary("pictures"), question);
const cited = pieces.find(({ label }) => label === answer.cite);
console.log(answer.answer);
if (cited) console.log(`Read from ${cited.place}${cited.name ? `, ${cited.name}` : ""}${cited.from === undefined ? "" : `, at ${Math.floor(cited.from)} seconds`}`);
console.log(`${(ms.total / 1000).toFixed(1)} seconds`);
process.exit(0);
