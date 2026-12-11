import { chromium } from "@playwright/test";
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
p.on("pageerror", (e) => errs.push(String(e)));
p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
await p.goto("http://127.0.0.1:5173/");
await p.waitForSelector(".ym-card", { timeout: 20000 });
await p.waitForSelector(".cm-content");
const ids = () => p.$$eval(".bn-block-outer", (els) => els.map((e) => e.getAttribute("data-id")));
const before = await ids();
const line = (text) => p.locator(".cm-line", { hasText: text }).first();
async function editLine(text, from, to) {
  await line(text).click();
  await p.keyboard.press("End"); await p.keyboard.press("Shift+Home");
  const now = await line(text).textContent();
  await p.keyboard.type(now.trimStart().replace(from, to));
}
// 1. prose
await editLine("Re-fasten the handrail posts.", "the", "all");
await p.waitForTimeout(700);
console.log("block text:", await p.locator(".bn-block-content", { hasText: "Re-fasten" }).first().textContent());
const after = await ids();
console.log("ids kept:", before.filter((x) => after.includes(x)).length, "of", before.length);
// 2. a variable
await editLine("span: 6", "6", "8");
await p.waitForTimeout(700);
await p.locator(".page").click({ position: { x: 5, y: 5 } }); // blur the pane
await p.getByRole("button", { name: "Variables" }).click();
console.log("vars editor span:", await p.locator(".vars-editor tbody tr").nth(1).locator("input").nth(1).inputValue());
await p.waitForFunction(() => /32\.000 kN·m/.test(document.querySelector(".inspector")?.textContent ?? ""), null, { timeout: 60000 }).then(() => console.log("M_f now 32.000 kN·m"), () => console.log("M_f did not update"));
await p.getByRole("button", { name: "YAML" }).click();
await p.waitForSelector(".cm-content");
// 3. an error, then the fix
await editLine("Re-inspect the deck boards", "Re-inspect", "Re-inspect: soon: ");
await p.waitForTimeout(700);
await p.screenshot({ path: "demos/out/yaml-err.png" });
console.log("active tab:", await p.locator(".tabs .on").textContent(), "| line now:", await p.locator(".cm-activeLine").textContent().catch(()=>"?"));
console.log("note:", await p.locator(".yaml-note").textContent().catch(() => "none"));
console.log("block still:", await p.locator(".bn-block-content", { hasText: "Re-inspect" }).first().textContent());
await editLine("Re-inspect: soon:", "Re-inspect: soon: ", "Re-inspect");
await p.waitForTimeout(700);
console.log("note after undo:", await p.locator(".yaml-note").count());
// 4. a new block from YAML
await line("Re-inspect the deck boards").click(); await p.keyboard.press("Control+End");
await p.keyboard.type("  - _info: Added from the YAML pane.");
await p.waitForTimeout(800);
console.log("cm tail:", JSON.stringify((await p.$$eval(".cm-line", (l) => l.map((x) => x.textContent))).slice(-5)));
console.log("note4:", await p.locator(".yaml-note").textContent().catch(() => "none"));
console.log("cards with it:", await p.locator(".ym-card", { hasText: "_info" }).count());
await p.screenshot({ path: "demos/out/yaml-edit.png" });
console.log("yaml tail:", (await p.textContent("[data-testid=yaml]")).split("\n").slice(-5).join(" / "));
console.log("errors:", errs.slice(0, 5));
await b.close();
