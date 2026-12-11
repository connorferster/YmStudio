// Keyboard-only: add an _hc block, type code (Tab, auto-indent), set a field with Ctrl ., Esc out, keep typing.
import { chromium } from "@playwright/test";
const ui = process.argv[2] ?? "drawer";
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1400, height: 950 } });
p.on("console", (m) => m.type() === "error" && console.log("console:", m.text()));
p.on("pageerror", (e) => console.log("pageerror:", e.message));
await p.goto(`http://127.0.0.1:5173/?ui=${ui}`); await p.waitForSelector(".ym-card", { timeout: 20000 });
const last = p.locator(".bn-block-content[data-content-type=paragraph]").last();
await last.click(); await p.keyboard.press("End"); await p.keyboard.press("Enter");
await p.keyboard.type("/hc"); await p.waitForTimeout(400); await p.keyboard.press("Enter");
await p.waitForTimeout(400);
const active = () => p.evaluate(() => { const a = document.activeElement; return `${a?.tagName}.${a?.className} ${a?.getAttribute("aria-label") ?? ""}`; });
console.log("after insert, focus:", await active());
await p.keyboard.type("def area(b, h):"); await p.keyboard.press("Enter"); await p.keyboard.type("return b * h");
await p.keyboard.press("Enter"); await p.keyboard.press("Shift+Tab"); await p.keyboard.type("A = area(2, 3)");
await p.keyboard.press("Control+.");
await p.waitForTimeout(300);
console.log("after Ctrl ., focus:", await active());
if (ui === "drawer") { await p.keyboard.press("Tab"); await p.keyboard.type("calc"); }      // path? namespace is first? fill whichever
if (ui === "palette") { await p.keyboard.type("names"); await p.keyboard.press("Enter"); await p.keyboard.type("calc"); await p.keyboard.press("Enter"); }
if (ui === "inspector") { await p.keyboard.type("calc"); }
await p.waitForTimeout(300);
console.log("set field, focus:", await active());
// The palette closes itself on Enter; the drawer and the inspector need Esc to go back to the code.
if (ui !== "palette") { await p.keyboard.press("Escape"); await p.waitForTimeout(200); console.log("after Esc, focus:", await active()); }
await p.keyboard.press("Escape"); await p.waitForTimeout(300);
console.log("after Esc out of the block, focus:", await active());
await p.keyboard.type("The area is {{ A }}.");
await p.waitForTimeout(500);
await p.screenshot({ path: `/tmp/claude-1001/s/584873563834/scratchpad/blockui-${ui}.png` });
await p.locator("nav.tabs button", { hasText: "YAML" }).click();
const y = await p.textContent("[data-testid=yaml]");
const at = y.indexOf("_hc"); console.log(y.slice(y.lastIndexOf("\n", y.lastIndexOf("_hc")) , y.lastIndexOf("_hc") + 260));
await b.close();
