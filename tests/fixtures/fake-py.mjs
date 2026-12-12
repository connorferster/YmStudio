// A stand-in for ymprint's Python in tests: answers the page-image script's
// requests with two pages. Every start is appended to FAKE_YM_LOG.
import { appendFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

process.env.FAKE_YM_LOG && appendFileSync(process.env.FAKE_YM_LOG, "python start\n");
process.stdout.write(JSON.stringify({ event: "ready", fitz: true }) + "\n");
createInterface({ input: process.stdin }).on("line", (line) => {
  const r = JSON.parse(line);
  for (const n of [1, 2]) writeFileSync(`${r.dir}/page-${n}.png`, "png");
  process.stdout.write(JSON.stringify({ id: r.id, pages: 2 }) + "\n");
});
