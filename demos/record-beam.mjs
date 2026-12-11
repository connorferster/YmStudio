/**
 * Records schema-aware completion in a _beam block's YAML, keyboard only:
 *
 *   node demos/record-beam.mjs <schema.json> [--check]   (dev servers running;
 *   the schema from `ym schema` with beamz9000 installed)
 */
import { chromium } from "@playwright/test";
import { cpSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { overlay } from "./overlay.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "out");
const work = join(out, "work-beam");
const doc = join(work, "report.yml");
const SIZE = { width: 1280, height: 800 };
const check = process.argv.includes("--check");

rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
cpSync(resolve(here, "../examples/demo"), work, { recursive: true });
// The demo's own schema has no _beam: use one made with beamz9000 installed (`ym schema > file`).
const schemaArg = process.argv.find((a) => a.endsWith(".json"));
if (!schemaArg) throw new Error("Give a schema made with beamz9000: node demos/record-beam.mjs full.schema.json");
cpSync(schemaArg, join(work, "ym.schema.json"));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: SIZE, ...(check ? {} : { recordVideo: { dir: out, size: SIZE } }) });
await ctx.addInitScript(overlay);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`http://127.0.0.1:5173/?doc=${encodeURIComponent(doc)}&ui=palette`);
await page.waitForSelector(".ym-card");
await page.mouse.move(-10, -10);
const caption = (t, ms) => page.evaluate(([t, ms]) => window.__caption?.(t, ms), [t, ms]);
const type = (t, delay = 90) => page.keyboard.type(t, { delay });
const key = async (k, wait = 450) => { await page.keyboard.press(k); await page.waitForTimeout(wait); };
const pause = (ms) => page.waitForTimeout(ms);
const shown = () => page.evaluate(() => [...document.querySelectorAll(".cm-tooltip-autocomplete li")].map((l) => l.textContent));

await page.evaluate(() => document.querySelector(".bn-editor")?.focus());
await key("Control+End");
await key("Enter");
await key("Enter");
await page.evaluate(() => document.querySelector(".bn-editor .bn-block-group > .bn-block-outer:last-child")?.scrollIntoView({ block: "center" }));
await caption("/beam adds a beam; its YAML is a code field", 2000);
await pause(500);
await type("/beam", 160);
await pause(700);
await key("Enter", 900);
// Room below the block for its completion list.
await page.evaluate(() => {
  const card = [...document.querySelectorAll(".ym-card")].at(-1);
  const scroller = card?.closest(".editor-pane, .bn-container")?.parentElement;
  card?.scrollIntoView({ block: "start", behavior: "smooth" });
});
await pause(700);
const log = [];
log.push(["start", await shown()]);
await caption("Keys from the beam schema, with what each one means", 2400);
await pause(900);
await type("sp", 200);
await pause(500);
await key("Enter", 500);
await type("[4 m, 6 m]");
await key("Enter", 500);
await caption("Type a few letters, Enter takes it", 1800);
await type("su", 200);
await pause(400);
await key("Enter", 700);
log.push(["support-values", await shown()]);
await caption("A list item offers the support types", 1800);
await type("pi", 200);
await key("Enter", 400);
await key("Enter", 300);
await type("- ro", 200);
await key("Enter", 400);
await key("Enter", 300);
await type("- ro", 200);
await key("Enter", 400);
await key("Enter", 300);
await key("Shift+Tab", 500);
await caption("Nested lists: loads, then the kind of load", 2200);
await type("loads", 160);
await pause(400);
await key("Enter", 800);
log.push(["load-kinds", await shown()]);
await type("po", 200);
await key("Enter", 800);
log.push(["point-fields", await shown()]);
await caption("then that load's own fields", 1800);
await type("p", 200);
await pause(300);
await key("Enter", 400);
await type("12 kN");
await key("Enter", 400);
await type("loc", 200);
await key("Enter", 400);
await type("3 m");
await key("Enter", 400);
await key("Shift+Tab", 300);
await key("Shift+Tab", 300);
await key("Shift+Tab", 500);
await caption("Choices: Tab or Enter takes one", 1800);
await type("canti", 200);
await key("Enter", 700);
log.push(["cantilever", await shown()]);
await type("ri", 200);
await key("Tab", 700);
await caption("Esc closes a list; Esc again leaves the block", 2000);
await key("Escape", 700);
await key("Escape", 900);
await type("The beam is drawn above.");
await pause(800);
const yaml = await page.evaluate(() => document.querySelector(".yaml-wrap .cm-content")?.textContent ?? "");
await caption("The YAML it writes", 2400);
await page.evaluate(() => { const s = document.querySelector(".yaml-wrap .cm-scroller"); if (s) s.scrollTo({ top: s.scrollHeight, behavior: "smooth" }); });
await pause(3500);
const text = await page.evaluate(() => [...document.querySelectorAll(".cm-content[data-ym-main]")].at(-1)?.innerText);
await browser.close().catch(() => {});
for (const [k, v] of log) console.log(k, JSON.stringify(v));
console.log("FIELD:\n" + text);
console.log(errors.length ? `errors: ${errors.join(" | ")}` : "no page errors");
if (!check) {
  const dest = join(out, "beam-complete.webm");
  renameSync(await page.video().path(), dest);
  console.log(dest);
}
