// Live preview, an error marked on its block, and the project sidebar with Build.
import { chromium } from "@playwright/test";
const out = process.argv[2] ?? "/tmp";
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1500, height: 950 } });
p.on("pageerror", (e) => console.log("pageerror:", e.message));
await p.goto("http://127.0.0.1:5173/?ui=palette"); await p.waitForSelector(".ym-card", { timeout: 30000 });
const status = () => p.textContent(".bar .status");
await p.waitForFunction(() => /Rendered|Previewed|failed/.test(document.querySelector(".bar .status")?.textContent ?? ""), null, { timeout: 30000 });
console.log("on open:", await status(), "| pages:", await p.locator(".pages img").count());
console.log("project:", (await p.textContent(".project header b")), "|", (await p.locator(".pj-item").allTextContents()).join(" · "));

// Type in the first _hc block's code: a live preview follows, without saving.
const code = p.locator(".ym-card .cm-content").first();
await code.click(); await p.keyboard.press("Control+End"); await p.keyboard.press("Enter"); await p.keyboard.type("V = w * L / 2");
await p.waitForFunction(() => /Previewed/.test(document.querySelector(".bar .status")?.textContent ?? ""), null, { timeout: 15000 });
console.log("after typing:", await status(), "| unsaved dot:", await p.locator(".dot.on").count());

// Break the second _hc block: the error lands on that card, the old pages stay (dimmed).
const code2 = p.locator(".ym-card .cm-content").nth(1);
await code2.click(); await p.keyboard.press("Control+End"); await p.keyboard.press("Enter"); await p.keyboard.type("x = undefined_name + 1");
await p.waitForSelector(".ym-card.ym-failed", { timeout: 15000 });
const failedKey = await p.locator(".ym-card.ym-failed .ym-render-error").textContent();
console.log("failed card is the 2nd _hc:", await p.locator(".ym-card").nth(1).evaluate((e) => e.classList.contains("ym-failed")), "|", failedKey.split("\n").slice(0, 2).join(" / "));
console.log("pages kept, stale:", await p.locator(".pages.stale img").count());
await p.screenshot({ path: `${out}/live-error.png` });

// Fix it: the mark goes away.
for (let i = 0; i < "undefined_name + 1".length; i++) await p.keyboard.press("Backspace");
await p.keyboard.type("phi * 2");
await p.waitForFunction(() => !document.querySelector(".ym-card.ym-failed") && /Previewed/.test(document.querySelector(".bar .status")?.textContent ?? ""), null, { timeout: 15000 });
console.log("fixed:", await status());

// Save (Ctrl S) with Live on renders the file; then build the project.
await p.keyboard.press("Control+s");
await p.waitForFunction(() => /Rendered/.test(document.querySelector(".bar .status")?.textContent ?? ""), null, { timeout: 15000 });
console.log("after save:", await status(), "| unsaved dot:", await p.locator(".dot.on").count());
await p.locator(".pj-actions button", { hasText: "Build" }).click();
await p.waitForSelector(".pj-build.ok, .pj-build.bad", { timeout: 60000 });
console.log("build:", await p.textContent(".pj-build"), "|", (await p.locator(".pj-item").allTextContents()).join(" · "));

// Add a document through the sidebar: it opens.
await p.locator(".pj-actions button", { hasText: "+ New" }).click();
await p.fill(".pj-add input", "2-design/slab");
await p.keyboard.press("Enter");
await p.waitForFunction(() => document.querySelector(".bar .name")?.textContent?.includes("slab"), null, { timeout: 20000 });
console.log("added and opened:", await p.textContent(".bar .name"), "|", (await p.locator(".pj-item").allTextContents()).join(" · "));
await p.screenshot({ path: `${out}/project.png` });
await b.close();
