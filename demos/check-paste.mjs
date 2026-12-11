import { chromium } from "@playwright/test";
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
p.on("pageerror", (e) => errs.push(String(e)));
p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
await p.goto("http://127.0.0.1:5173/");
await p.waitForSelector(".ym-card", { timeout: 20000 });
// a synthetic paste with any clipboard types, into a fresh empty paragraph at the end
async function paste(types) {
  const last = p.locator(".bn-block-content[data-content-type=paragraph]").last();
  await last.click(); await p.keyboard.press("End"); await p.keyboard.press("Enter");
  await p.evaluate((types) => {
    const dt = new DataTransfer();
    for (const [k, v] of Object.entries(types)) dt.setData(k, v);
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, types);
  await p.waitForTimeout(500);
  return (await p.locator(".paste-toast").textContent().catch(() => "no toast")).replace(/\s+/g, " ");
}
const tail = async () => { const y = await p.textContent("[data-testid=yaml]"); return y.slice(y.indexOf("m span."), y.indexOf("      - _py:")); };
console.log("TSV:", await paste({ "text/plain": "mark\tload (kN)\nB1\t12.5\nB2\t1,200\n" }));
await p.screenshot({ path: "demos/out/paste-table.png" });
console.log("VS Code:", await paste({ "text/plain": "w = 4.0 * kN / m\nL = 6 * m\nM_f = w * L**2 / 8\n", "vscode-editor-data": JSON.stringify({ version: 1, mode: "python" }) }));
await p.locator(".paste-toast button", { hasText: "Python (_py)" }).click(); await p.waitForTimeout(300);
console.log("after choosing _py:", (await p.locator(".paste-toast").textContent()).replace(/\s+/g, " "));
await p.locator(".paste-toast button", { hasText: "Plain text" }).click(); await p.waitForTimeout(300);
console.log("Word table:", await paste({ "text/plain": "Mark Size", "text/html": "<table><tr><td><p>Mark</p></td><td>Size</td></tr><tr><td>B1</td><td>W310x39</td></tr></table>" }));
console.log("YAML:", await paste({ "text/plain": "- _tip: Bring a torque wrench.\n- _hrule:\n" }));
console.log("prose:", await paste({ "text/plain": "Just a sentence: nothing special." }));
console.log("image URL:", await paste({ "text/plain": "http://127.0.0.1:5173/demos/assets/handrail-sketch.png" }));
await p.waitForTimeout(800);
console.log("status:", await p.textContent(".status"));
console.log(await tail());
console.log("errors:", errs.slice(0, 5));
await b.close();
