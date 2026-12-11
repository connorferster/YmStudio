// Hovers every {{ }} in the document's prose, in order, and prints what the tooltip says.
//   node demos/check-hover-all.mjs /abs/doc.yml
import { chromium } from "@playwright/test";
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
await p.goto("http://127.0.0.1:5173/?doc=" + encodeURIComponent(process.argv[2]));
await p.waitForSelector(".bn-block-content", { timeout: 20000 });
await p.getByRole("button", { name: "Variables" }).click();
await p.waitForSelector(".tree li", { timeout: 60000 });
const count = await p.locator(".page .bn-inline-content").count();
for (let i = 0; i < count; i++) {
  const el = p.locator(".page .bn-inline-content").nth(i);
  const text = (await el.textContent()) ?? "";
  if (!text.includes("{{")) continue;
  await el.scrollIntoViewIfNeeded();
  const boxes = await el.evaluate((root) => {
    const out = [];
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      for (let j = n.textContent.indexOf("{{"); j >= 0; j = n.textContent.indexOf("{{", j + 2)) {
        const r = document.createRange(); r.setStart(n, j + 1); r.setEnd(n, j + 2);
        const b = r.getBoundingClientRect(); out.push({ x: b.x, y: b.y + b.height / 2, expr: n.textContent.slice(j, n.textContent.indexOf("}}", j) + 2) });
      }
    }
    return out;
  });
  for (const box of boxes) {
    await p.mouse.move(5, 5); await p.waitForTimeout(100);
    await p.mouse.move(box.x, box.y, { steps: 3 });
    await p.waitForTimeout(450);
    const tip = await p.locator(".var-hover").first().textContent().catch(() => "no tooltip");
    console.log(`${text.slice(0, 34).padEnd(34)} ${box.expr.padEnd(14)} -> ${tip.replace(/^\{\{[^}]*\}\}/, "").replace(/\s+/g, " ").slice(0, 50)}`);
  }
}
console.log("errors:", errs);
await b.close();
