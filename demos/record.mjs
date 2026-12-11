/**
 * Records the demo clips: the real app, in Chromium, driven like a person would.
 *
 *   node demos/record.mjs            (dev servers running: npm run dev)
 *
 * Each clip works on demos/out/work/report.yml, continuing from the last clip's
 * save, so the clips tell one story. Videos land in demos/out/*.webm.
 */
import { chromium } from "@playwright/test";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "out");
const work = join(out, "work");
const doc = join(work, "report.yml");
const only = process.argv.slice(2);
const SIZE = { width: 1280, height: 800 };

if (!only.length || only.includes("slash")) {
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
        const pre = document.querySelector("[data-testid=yaml]");
        const i = pre.textContent.indexOf(t);
        if (i < 0) return;
        const line = pre.textContent.slice(0, i).split("\n").length;
        pre.scrollTo({ top: Math.max(0, line * 20 - 200), behavior: "smooth" });
      }, text);
    },
  };
}

// 1. Slash commands come from the schema: every ymprint block is one.
await clip("slash", async (page, h) => {
  const last = page.locator(".bn-block-content[data-content-type=numberedListItem]").last();
  await last.scrollIntoViewIfNeeded();
  await h.clickEnd(last);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await h.caption("Type /");
  await h.type("/", 0);
  await page.waitForSelector(".bn-suggestion-menu");
  await page.waitForTimeout(900);
  await page.locator(".bn-suggestion-menu").evaluate((m) => m.scrollBy({ top: 360, behavior: "smooth" }));
  await page.waitForTimeout(1300);
  await page.locator(".bn-suggestion-menu").evaluate((m) => m.scrollTo({ top: 0, behavior: "smooth" }));
  await page.waitForTimeout(500);
  await h.type("tip", 160);
  await page.waitForTimeout(700);
  await page.keyboard.press("Enter");
  const tip = page.locator(".ym-tip textarea").last();
  await tip.waitFor();
  await h.moveTo(tip);
  await tip.click();
  await h.type("Photograph each post before and after the repair.", 30);
  await h.scrollYamlTo("_tip");
  await page.waitForTimeout(900);
  await h.caption("Ctrl S saves the YAML");
  await page.keyboard.press("Control+s");
  await page.waitForTimeout(600);
});

// 2. Paste an image: saved to _graphics/, an _img block points at it.
await clip("paste", async (page, h) => {
  const bullet = page.locator(".bn-block-content[data-content-type=bulletListItem]").last();
  await h.clickEnd(bullet);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  // A screenshot or sketch on the system clipboard, as if copied from another app.
  const png = readFileSync(join(here, "assets/handrail-sketch.png")).toString("base64");
  await page.evaluate(async (b64) => {
    const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
  }, png);
  await h.caption("Ctrl V: an image from the clipboard");
  await page.waitForTimeout(500);
  await page.keyboard.press("Control+v");
  const card = page.locator(".ym-img").first();
  await card.waitFor({ timeout: 10000 });
  await page.waitForTimeout(600);
  await h.scrollYamlTo("_img");
  await page.waitForTimeout(900);
  const caption = page.locator(".ym-card.ym-img input").first();
  const capField = page.locator(".ym-card:has(.ym-img) .ym-row:has-text('Caption') input");
  await h.moveTo(capField);
  await capField.click();
  await h.type("Figure 1: Loose posts on the north handrail", 30);
  const ratio = page.locator(".ym-card:has(.ym-img) .ym-row:has-text('Width Ratio') input");
  await h.moveTo(ratio);
  await ratio.click();
  await ratio.fill("");
  await h.type("0.8", 120);
  await page.waitForTimeout(500);
  await page.keyboard.press("Control+s");
  await h.caption("Saved: _graphics/report-01.png");
  await page.waitForTimeout(800);
});

// 3. Render: the YAML goes through ym convert, pages show beside the editor.
await clip("render", async (page, h) => {
  await h.moveTo(page.locator("button.primary"));
  await h.caption("Ctrl ↵ renders with ym convert");
  await page.keyboard.press("Control+Enter");
  await page.waitForSelector(".pages img", { timeout: 60000 });
  await page.waitForTimeout(800);
  await page.locator(".pages").evaluate((p) => p.scrollTo({ top: 260, behavior: "smooth" }));
  await page.waitForTimeout(1800);
});

console.log(readdirSync(out).filter((f) => f.endsWith(".webm")));
console.log(existsSync(join(work, "_graphics")) ? readdirSync(join(work, "_graphics")) : "no _graphics");
