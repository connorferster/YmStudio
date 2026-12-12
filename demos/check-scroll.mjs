// The palette (Ctrl .) and the / menu keep the highlighted item in view while arrowing.
import { chromium } from "@playwright/test";
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 950 } });
p.on("pageerror", (e) => console.log("pageerror:", e.message));
await p.goto("http://127.0.0.1:5173/?ui=palette"); await p.waitForSelector(".ym-card", { timeout: 20000 });
const inView = (sel, item) => p.evaluate(([sel, item]) => {
  const ul = document.querySelector(sel); const li = ul?.querySelector(item);
  if (!ul || !li) return "missing";
  const a = ul.getBoundingClientRect(), c = li.getBoundingClientRect();
  return { scrollTop: Math.round(ul.scrollTop), visible: c.top >= a.top - 1 && c.bottom <= a.bottom + 1, text: li.textContent.slice(0, 30), count: ul.querySelectorAll("li").length };
}, [sel, item]);
const last = p.locator(".bn-block-content[data-content-type=paragraph]").last();
await last.click(); await p.keyboard.press("End"); await p.keyboard.press("Enter");
await p.keyboard.type("/"); await p.waitForTimeout(400);
for (let i = 0; i < 14; i++) await p.keyboard.press("ArrowDown");
await p.waitForTimeout(200);
console.log("/ menu:", await inView(".bn-suggestion-menu", "[aria-selected=true]"));
await p.keyboard.type("img"); await p.waitForTimeout(300); await p.keyboard.press("Enter"); await p.waitForTimeout(400);
await p.keyboard.press("Control+."); await p.waitForTimeout(300);
// The demo's blocks have few fields: make the list short so they overflow it.
await p.addStyleTag({ content: ".ym-palette ul { max-height: 60px !important; }" });
for (let i = 0; i < 2; i++) await p.keyboard.press("ArrowDown");
await p.waitForTimeout(200);
console.log("palette after 2 down:", await inView(".ym-palette ul", "li.on"));
await p.keyboard.press("PageDown"); await p.waitForTimeout(150);
console.log("palette after PageDown:", await inView(".ym-palette ul", "li.on"));
for (let i = 0; i < 2; i++) await p.keyboard.press("ArrowUp");
await p.waitForTimeout(200);
console.log("palette after 2 up:", await inView(".ym-palette ul", "li.on"));
await b.close();
