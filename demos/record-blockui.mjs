/**
 * Records the three block UI concepts, keyboard only:
 *
 *   node demos/record-blockui.mjs [drawer|palette|inspector]   (dev servers running)
 *
 * Each clip adds an _hc block with /hc, types an indented calculation, sets
 * its namespace and a layout field the concept's way, leaves with Esc and
 * goes on writing. Keys pressed are shown on screen.
 */
import { chromium } from "@playwright/test";
import { cpSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { overlay } from "./overlay.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "out");
const work = join(out, "work-blockui");
const doc = join(work, "report.yml");
const only = process.argv.slice(2);
const SIZE = { width: 1280, height: 800 };

function freshCopy() {
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  cpSync(resolve(here, "../examples/demo"), work, { recursive: true });
}

const CODE_1 = "w = 4.0 * kN / m\nL = span * m\nM_f = w * L**2 / 8\nif M_f > 15 * kN * m:\n";
const CODE_2 = "remark = 1  # check the deck\n";

async function clip(ui, setFields) {
  if (only.length && !only.includes(ui)) return;
  freshCopy();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: SIZE, recordVideo: { dir: out, size: SIZE }, deviceScaleFactor: 1 });
  await ctx.addInitScript(overlay);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:5173/?doc=${encodeURIComponent(doc)}&ui=${ui}`);
  await page.waitForSelector(".ym-card");
  await page.mouse.move(-10, -10);
  const caption = (t, ms) => page.evaluate(([t, ms]) => window.__caption?.(t, ms), [t, ms]);
  const type = (t, delay = 55) => page.keyboard.type(t, { delay });
  const key = async (k, wait = 380) => { await page.keyboard.press(k); await page.waitForTimeout(wait); };
  const pause = (ms) => page.waitForTimeout(ms);

  // Start at the end of the document, from the keyboard.
  await page.evaluate(() => document.querySelector(".bn-editor")?.focus());
  await key("Control+End");
  await key("Enter");
  await key("Enter");
  await page.evaluate(() => document.querySelector(".bn-editor .bn-block-group > .bn-block-outer:last-child")?.scrollIntoView({ block: "center" }));
  await caption("Keyboard only: / adds a block", 1800);
  await pause(600);
  await type("/hc", 160);
  await pause(700);
  await key("Enter", 700);
  await caption("The cursor starts in the source", 1800);
  await pause(500);
  await type(CODE_1);
  await caption("Enter keeps the indent; after a colon it indents", 2200);
  await type(CODE_2);
  await key("Shift+Tab");
  await caption("Shift Tab outdents", 1400);
  await type("M_r = 30 * kN * m");
  await pause(700);
  await setFields({ page, caption, type, key, pause });
  await pause(300);
  await type("Deck boards are checked next.");
  await pause(900);
  if (ui !== "inspector") {
    await caption("The YAML it writes", 2400);
    await page.evaluate(() => {
      const s = document.querySelector(".yaml-wrap .cm-scroller");
      if (s) s.scrollTo({ top: s.scrollHeight, behavior: "smooth" });
    });
  } else {
    await page.evaluate(() => document.querySelectorAll("nav.tabs button")[0]?.click());
    await page.evaluate(() => { const s = document.querySelector(".yaml-wrap .cm-scroller"); if (s) s.scrollTo({ top: s.scrollHeight }); });
    await caption("The YAML it writes", 2400);
  }
  await pause(2600);
  await browser.close().catch(() => {});
  const video = await page.video().path();
  const dest = join(out, `blockui-${ui}.webm`);
  renameSync(video, dest);
  console.log(ui, errors.length ? `errors: ${errors.join(" | ")}` : "ok", dest);
}

// A: the drawer under the main fields.
await clip("drawer", async ({ caption, type, key, pause }) => {
  await caption("Ctrl . opens the drawer: Details and Layout", 2000);
  await key("Control+.", 900);
  await key("Tab"); // Path → Namespace
  await type("midspan");
  await key("Tab"); // → Theme Color
  await caption("Tab moves through the drawer's fields", 1800);
  await type("#1f4e79");
  await pause(500);
  await caption("Esc closes the drawer, back in the code", 1800);
  await key("Escape", 900);
  await caption("Esc again leaves the block", 1600);
  await key("Escape", 700);
});

// B: the field palette, and chips for what's set.
await clip("palette", async ({ caption, type, key, pause }) => {
  await caption("Ctrl . opens the field palette: type to find a field", 2200);
  await key("Control+.", 700);
  await type("name", 110);
  await pause(400);
  await key("Enter", 500);
  await type("midspan");
  await key("Enter", 700);
  await caption("Set fields show as chips; back in the code", 1800);
  await pause(600);
  await key("Control+.", 600);
  await type("frac", 110);
  await key("Enter", 600);
  await caption("A choice field lists its options", 1600);
  await key("ArrowDown");
  await key("ArrowDown");
  await key("Enter", 900);
  await caption("Esc leaves the block", 1600);
  await key("Escape", 700);
});

// C: the Block panel beside the document.
await clip("inspector", async ({ caption, type, key, pause }) => {
  await caption("Ctrl . moves to the Block panel beside the document", 2200);
  await key("Control+.", 900);
  await key("Tab"); // Path → Namespace
  await type("midspan");
  await key("Tab"); // → Theme Color
  await type("#1f4e79");
  await pause(500);
  await caption("Esc goes back to the block's code", 1800);
  await key("Escape", 900);
  await caption("Esc again leaves the block", 1600);
  await key("Escape", 700);
});
