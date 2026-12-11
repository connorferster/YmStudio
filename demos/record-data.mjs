/**
 * Records the data clips (variables, grids, paste anything, editable YAML):
 *
 *   node demos/record-data.mjs [vars|grid|smartpaste|yaml]   (dev servers running)
 *
 * Each clip starts from a fresh copy of examples/demo in demos/out/work-data/.
 */
import { chromium } from "@playwright/test";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "out");
const work = join(out, "work-data");
const doc = join(work, "report.yml");
const only = process.argv.slice(2);
const SIZE = { width: 1280, height: 800 };

function freshCopy() {
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  cpSync(resolve(here, "../examples/demo"), work, { recursive: true });
  rmSync(join(work, "report.pdf"), { force: true });
}

// A pointer and key captions, since a headless recording shows neither.
const overlay = () => {
  addEventListener("DOMContentLoaded", () => {
    const dot = document.createElement("div");
    dot.style.cssText = "position:fixed;z-index:99999;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:rgba(0,168,98,.35);border:2px solid #00a862;pointer-events:none;transition:transform .12s;left:-50px;top:-50px";
    document.body.appendChild(dot);
    addEventListener("mousemove", (e) => { dot.style.left = e.clientX + "px"; dot.style.top = e.clientY + "px"; }, true);
    addEventListener("mousedown", () => (dot.style.transform = "scale(.6)"), true);
    addEventListener("mouseup", () => (dot.style.transform = ""), true);
    const cap = document.createElement("div");
    cap.style.cssText = "position:fixed;z-index:99999;left:50%;bottom:28px;transform:translateX(-50%);background:#16181d;color:#fff;font:600 18px Inter,system-ui,sans-serif;padding:8px 16px;border-radius:8px;opacity:0;transition:opacity .2s;pointer-events:none";
    document.body.appendChild(cap);
    window.__caption = (t, ms = 1400) => { cap.textContent = t; cap.style.opacity = "1"; clearTimeout(window.__capT); window.__capT = setTimeout(() => (cap.style.opacity = "0"), ms); };
  });
};

async function clip(name, run) {
  if (only.length && !only.includes(name)) return;
  freshCopy();
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: SIZE, recordVideo: { dir: out, size: SIZE }, deviceScaleFactor: 1 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "http://127.0.0.1:5173" });
  await ctx.addInitScript(overlay);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:5173/?doc=${encodeURIComponent(doc)}`);
  await page.waitForSelector(".ym-card");
  await page.mouse.move(640, 400);
  await page.waitForTimeout(700);
  const h = helpers(page);
  await run(page, h);
  await page.waitForTimeout(1200);
  const video = page.video();
  await ctx.close();
  await browser.close();
  const file = join(out, `${name}.webm`);
  rmSync(file, { force: true });
  renameSync(await video.path(), file);
  console.log(name, "->", file, errors.length ? errors : "");
}

function helpers(page) {
  return {
    caption: (t, ms) => page.evaluate(([t, ms]) => window.__caption?.(t, ms), [t, ms]),
    async moveTo(locator, dx = 0.5, dy = 0.5) {
      const box = await locator.boundingBox();
      await page.mouse.move(box.x + box.width * dx, box.y + box.height * dy, { steps: 18 });
      await page.waitForTimeout(150);
    },
    async clickEnd(locator) {
      await this.moveTo(locator, 0.98, 0.5);
      await locator.click({ position: { x: (await locator.boundingBox()).width - 2, y: 8 } });
      await page.keyboard.press("End");
    },
    async type(text, delay = 45) {
      await page.keyboard.type(text, { delay });
    },
    async scrollYamlTo(text) {
      await page.evaluate((t) => {
        const all = document.querySelector("[data-testid=yaml]").textContent;
        const i = all.indexOf(t);
        if (i < 0) return;
        const line = all.slice(0, i).split("\n").length;
        document.querySelector(".cm-scroller")?.scrollTo({ top: Math.max(0, line * 20.15 - 220), behavior: "smooth" });
      }, text);
    },
    /** Replaces 'from' with 'to' on the YAML line holding 'text', typing it. */
    async editYamlLine(text, from, to) {
      const line = page.locator(".cm-line", { hasText: text }).first();
      await this.scrollYamlTo(text);
      await page.waitForTimeout(500);
      const now = await line.textContent();
      const i = now.indexOf(from);
      await this.moveTo(line, 0.2);
      await line.click();
      await page.keyboard.press("End");
      for (let k = 0; k < now.length - i - from.length; k++) await page.keyboard.press("ArrowLeft");
      for (let k = 0; k < from.length; k++) await page.keyboard.press("Shift+ArrowLeft", { delay: 30 });
      await this.type(to, 90);
    },
  };
}


// 1. Variables: {{ }} completion from a real render, the inspector, editing _vars.
await clip("vars", async (page, h) => {
  const last = page.locator(".bn-block-content[data-content-type=numberedListItem]").last();
  await last.scrollIntoViewIfNeeded();
  await h.clickEnd(last);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Variables" }).click();
  await page.waitForSelector(".tree li", { timeout: 60000 });
  await h.caption("Variables come from a real render of the unsaved document", 2200);
  await page.waitForTimeout(1600);
  await h.moveTo(page.locator(".tree .twist").last());
  await page.locator(".tree .twist").last().click();
  await page.waitForTimeout(900);
  await h.clickEnd(page.locator(".bn-block-content[data-content-type=paragraph]").last());
  await h.caption("{{ completes names, with their values");
  await h.type("Midspan moment for a {{ span }} m span: {{", 40);
  await page.waitForSelector(".bn-suggestion-menu-item");
  await page.waitForTimeout(900);
  await h.type("M", 200);
  await page.waitForTimeout(700);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  await h.caption("Edit _vars: the document re-runs and values follow", 2400);
  const span = page.locator(".vars-editor tbody tr").nth(1).locator("input").nth(1);
  await h.moveTo(span);
  await span.click();
  await span.press("End"); await span.press("Backspace");
  await h.type("8", 200);
  await page.waitForFunction(() => /32\.000 kN·m/.test(document.querySelector(".inspector")?.textContent ?? ""), null, { timeout: 60000 });
  await h.moveTo(page.locator(".tree .row", { hasText: "M_f" }));
  await h.caption("M_f = w L² / 8 is now 32 kN·m", 2000);
  await page.waitForTimeout(1800);
});

// 2. Tables as grids: a $var's rows previewed, copied in, extended from a spreadsheet.
await clip("grid", async (page, h) => {
  await page.getByRole("button", { name: "Variables" }).click();
  await page.waitForSelector(".tree li", { timeout: 60000 });
  await page.getByRole("button", { name: "YAML" }).click();
  const card = page.locator(".ym-card", { hasText: "_table" }).first();
  await card.evaluate((el) => el.scrollIntoView({ block: "start", behavior: "smooth" }));
  await page.waitForTimeout(900);
  await h.caption("data: $members, previewed from members.json", 2000);
  await page.waitForTimeout(1600);
  const copy = card.getByRole("button", { name: "Copy rows into the document" });
  await h.moveTo(copy);
  await copy.click();
  await h.scrollYamlTo("_table");
  await page.waitForTimeout(900);
  await page.evaluate(() => navigator.clipboard.writeText("P2\tHSS 89x89x6.4\t1.1\tGood\nP3\tHSS 89x89x6.4\t1.1\tBent at base\n"));
  const add = card.getByRole("button", { name: "Add row" });
  await h.moveTo(add);
  await add.click();
  const cell = card.locator('input[data-r="3"][data-c="0"]');
  await h.moveTo(cell);
  await cell.click();
  await h.caption("Ctrl V: two rows copied from Excel");
  await page.waitForTimeout(500);
  await page.keyboard.press("Control+v");
  await page.waitForTimeout(900);
  const head = card.locator(".ym-col input").nth(2);
  await h.moveTo(head);
  await head.click();
  await head.press("End");
  for (let k = 0; k < 2; k++) await head.press("Backspace");
  await h.type(" (m)", 120);
  await head.press("Enter");
  await h.caption("Columns rename, add, move; numbers stay numbers", 2000);
  await page.waitForTimeout(1800);
});

// 3. Paste anything: code, cells and YAML become blocks; the toast offers the alternatives.
await clip("smartpaste", async (page, h) => {
  const last = page.locator(".bn-block-content[data-content-type=numberedListItem]").last();
  await last.scrollIntoViewIfNeeded();
  await h.clickEnd(last);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  const put = (t) => page.evaluate((t) => navigator.clipboard.writeText(t), t);
  await put("V_f = w * L / 2\nphi_V_r = 0.9 * 0.66 * 4.2 * kN\n");
  await h.caption("Ctrl V: a calculation copied from an editor");
  await page.waitForTimeout(400);
  await page.keyboard.press("Control+v");
  await page.waitForSelector(".paste-toast");
  await page.waitForTimeout(1300);
  const py = page.locator(".paste-toast button", { hasText: "Python (_py)" });
  await h.moveTo(py);
  await h.caption("Wrong guess? Pick another kind", 1600);
  await py.click();
  await page.waitForTimeout(1300);
  const hc = page.locator(".paste-toast button", { hasText: "Hand calculation" });
  await h.moveTo(hc);
  await hc.click();
  await page.waitForTimeout(1000);
  await page.keyboard.press("Escape");
  await h.clickEnd(page.locator(".bn-block-content[data-content-type=numberedListItem]").last());
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await put("Item\tQty\tUnit cost\nPost anchors\t8\t42.50\nDeck boards\t12\t1,180\n");
  await h.caption("Ctrl V: cells from a spreadsheet");
  await page.waitForTimeout(400);
  await page.keyboard.press("Control+v");
  await page.waitForTimeout(1600);
  await page.keyboard.press("Escape");
  await h.clickEnd(page.locator(".bn-block-content[data-content-type=numberedListItem]").last());
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await put("- _tip: Torque the anchors to 95 N·m.\n");
  await h.caption("Ctrl V: ymprint YAML from another report");
  await page.waitForTimeout(400);
  await page.keyboard.press("Control+v");
  await page.waitForTimeout(800);
  await h.scrollYamlTo("V_f");
  await page.waitForTimeout(1800);
});

// 4. Editable YAML: typing in the YAML updates the blocks; errors don't break them.
await clip("yaml", async (page, h) => {
  await page.waitForSelector(".cm-content");
  await h.caption("Edit the YAML; the blocks follow", 1800);
  await h.editYamlLine("Re-fasten the handrail posts.", "the handrail", "all handrail");
  await page.waitForTimeout(500);
  await page.locator(".bn-block-content", { hasText: "Re-fasten" }).first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(1400);
  await h.editYamlLine("Close the north approach", "north approach", "north and south approaches");
  await page.locator(".ym-card", { hasText: "_warning" }).first().evaluate((el) => el.scrollIntoView({ block: "center", behavior: "smooth" }));
  await page.waitForTimeout(1600);
  await h.caption("A mistake leaves the blocks alone", 1800);
  await h.editYamlLine("Bearings are clean", "Bearings are clean", "Bearings: are: clean");
  await page.waitForTimeout(1800);
  await h.editYamlLine("Bearings: are: clean", "Bearings: are: clean", "Bearings are clean");
  await page.waitForTimeout(900);
  await h.caption("Front matter too: span 6 → 8", 1800);
  await h.editYamlLine("span: 6", "6", "8");
  await page.waitForTimeout(600);
  await page.locator(".bn-block-content", { hasText: "The governing load" }).first().click();
  await page.getByRole("button", { name: "Variables" }).click();
  await page.waitForFunction(() => /32\.000 kN·m/.test(document.querySelector(".inspector")?.textContent ?? ""), null, { timeout: 30000 }).catch(async (e) => {
    await page.screenshot({ path: join(out, "yaml-fail.png") });
    console.log("span row:", await page.locator(".vars-editor tbody tr").nth(1).locator("input").nth(1).inputValue(), "| note:", await page.locator(".vp-error").textContent().catch(() => "-"));
    throw e;
  });
  await h.moveTo(page.locator(".tree .row", { hasText: "M_f" }));
  await page.waitForTimeout(1600);
});

console.log(readdirSync(out).filter((f) => f.endsWith(".webm")));
