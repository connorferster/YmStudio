import { chromium } from "@playwright/test";
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = [];
p.on("pageerror", (e) => errs.push(String(e)));
p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
await p.goto("http://127.0.0.1:5173/");
await p.waitForSelector(".ym-card", { timeout: 20000 });
// a paragraph before the _py/_hc blocks, and one after everything
const early = p.locator(".bn-block-content", { hasText: "The governing load" }).first().locator(".bn-inline-content");
await early.click(); await p.keyboard.press("End");
await p.keyboard.type(" Moment {{ M_f }}.");
const last = p.locator(".bn-block-content[data-content-type=numberedListItem]").last();
await last.click(); await p.keyboard.press("End"); await p.keyboard.press("Enter"); await p.keyboard.press("Enter");
await p.keyboard.type("Design moment {{ M_f }}, or {{ M_f | round(1) }}, for {{ span * 2 }} m and {{ nope }}. {{ bridge | upper }}");
await p.getByRole("button", { name: "Variables" }).click();
await p.waitForSelector(".tree li", { timeout: 60000 });
await p.waitForTimeout(9000); // the inspection after typing
async function hover(block, needle, shot) {
  await block.scrollIntoViewIfNeeded(); await p.waitForTimeout(200);
  const inline = block.locator(".bn-inline-content");
  const box = await p.evaluate(([el, needle]) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const i = n.textContent.indexOf(needle);
      if (i >= 0) { const r = document.createRange(); r.setStart(n, i + 1); r.setEnd(n, i + 2); const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }
    }
  }, [await inline.elementHandle(), needle]);
  await p.mouse.move(box.x - 30, box.y); await p.mouse.move(box.x, box.y, { steps: 5 });
  await p.waitForTimeout(500);
  const t = await p.locator(".var-hover").textContent().catch(() => "no tooltip");
  console.log(needle, "->", t.replace(/\s+/g, " "));
  if (shot) await p.screenshot({ path: shot, clip: { x: Math.max(0, box.x - 200), y: box.y - 60, width: 560, height: 200 } });
}
const first = p.locator(".bn-block-content").filter({ hasText: "was inspected on" }).first();
await hover(first, "{{ bridge", "demos/out/hover-bridge.png");
await hover(first, "{{ inspected");
await hover(p.locator(".bn-block-content", { hasText: "Moment {{ M_f }}" }).first(), "{{ M_f", "demos/out/hover-later.png");
const lastp = p.locator(".bn-block-content", { hasText: "Design moment" }).first();
await hover(lastp, "{{ M_f }}", "demos/out/hover-result.png");
await hover(lastp, "{{ M_f |", "demos/out/hover-filter.png");
await hover(lastp, "{{ bridge");
await hover(lastp, "{{ span *", "demos/out/hover-expr.png");
await hover(lastp, "{{ nope");
await p.mouse.move(5, 400); await p.waitForTimeout(300);
console.log("hidden after leaving:", await p.locator(".var-hover").count() === 0);
console.log("errors:", errs.slice(0, 5));
await b.close();
