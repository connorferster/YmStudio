/**
 * CI: after `uv tool install ymprint`, finds ym and its Python the way the
 * packaged app does when opened from the Start menu or a launcher, with the
 * shell's additions to PATH gone. Then checks that Python imports ymprint.
 *
 *   npx tsx scripts/check-tools.ts
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { homedir } from "node:os";
import { delimiter } from "node:path";
import { configureTools, pythonCommand, pythonsInLauncher, toolEnv, ymCommand } from "../host-node/tools";

delete process.env.YM_CMD;
delete process.env.YM_PYTHON;
// No ~/.local/bin and no uv on PATH, as for an app started outside a shell.
process.env.PATH = (process.env.PATH ?? "")
  .split(delimiter)
  .filter((d) => !d.startsWith(homedir()) && !/[\\/](uv|\.cargo)[\\/]?/i.test(d) && !/astral|setup-uv/i.test(d))
  .join(delimiter);

const ym = ymCommand();
const py = pythonCommand();
console.log("ym:", ym.join(" "));
console.log("Python:", py.join(" "));
if (process.platform === "win32") {
  console.log("Pythons named inside ym.exe:", pythonsInLauncher(readFileSync(ym[0])).slice(0, 3));
}
const fail = (m: string) => {
  console.error("FAIL:", m);
  process.exit(1);
};
if (!/[\\/]/.test(ym[0])) fail("ym wasn't found in the usual install folders");
if (!/[\\/]/.test(py[0])) fail("its Python wasn't found");
const out = execFileSync(py[0], [...py.slice(1), "-c", "import importlib.metadata as m, ymprint; print(m.version('ymprint'))"], { encoding: "utf8" });
console.log("ymprint", out.trim(), "imports: OK");

// The command named in Settings as a bare word (`ym` here; `des` for an application):
// found like the default, and its Python read from it.
configureTools({ ymCommand: "ym" });
const named = ymCommand();
const namedPy = pythonCommand();
console.log("Settings `ym`:", named.join(" "), "| Python:", namedPy.join(" "));
if (named[0] !== ym[0] || namedPy[0] !== py[0]) fail("a command named in Settings wasn't found like the default");

// A real render with the output piped, as the app runs it. On Windows a pipe
// is cp1252 unless toolEnv() asks for UTF-8, and ymprint's "✍️ … PDF created"
// line then fails after the PDF is written.
const dir = mkdtempSync(join(tmpdir(), "ymcheck-"));
const doc = join(dir, "note.yml");
writeFileSync(doc, "Check:\n  - Rendered through a pipe.\n");
// For the record: the same render without UTF-8 (what YmStudio 0.1.8 did).
try {
  execFileSync(ym[0], [...ym.slice(1), "convert", doc], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, PYTHONUTF8: "", PYTHONIOENCODING: "" } });
  console.log("Without UTF-8 mode: OK");
} catch (e: any) {
  console.log("Without UTF-8 mode: failed:", String(e.stderr ?? e.message).trim().split("\n").pop());
}
try {
  const out = execFileSync(ym[0], [...ym.slice(1), "convert", doc], { encoding: "utf8", env: toolEnv(), stdio: ["ignore", "pipe", "pipe"] });
  console.log("ym convert through a pipe:", out.trim().split("\n").pop());
} catch (e: any) {
  fail(`ym convert through a pipe failed: ${String(e.stderr ?? e.message).trim().split("\n").slice(-2).join(" ")}`);
}
if (!existsSync(join(dir, "note.pdf"))) fail("no PDF was written");

// The preview as the app makes it: through ym's daemon (ymprint 0.21+), which
// stays loaded, so the second render skips Python's start-up.
void (async () => {
  const { renderPdf, stopWorkers } = await import("../host-node/fsHost");
  const times: number[] = [];
  for (let i = 0; i < 3; i++) {
    const r = await renderPdf(doc);
    if (!r.ok) fail(`render ${i + 1} failed: ${r.log}`);
    if (r.ok && r.via !== "daemon") fail(`render ${i + 1} used ${r.via}, not the daemon`);
    times.push(r.ms);
  }
  console.log("Daemon renders (ms):", times.join(", "));
  if (Math.min(...times.slice(1)) >= times[0]) fail("warm renders were no faster than the first");

  // Live preview: the unsaved text, rendered to a preview copy (ymprint 0.22+).
  const draft = await renderPdf(doc, undefined, { text: "Draft:\n  - Not saved yet. Ünïcode ✓\n" });
  if (!draft.ok) fail(`a render of unsaved text failed: ${draft.log}`);
  console.log("Unsaved text rendered in", draft.ms, "ms to", draft.ok && draft.pdf);
  const broken = await renderPdf(doc, undefined, { text: "Draft:\n  - _p: {}\n" });
  if (broken.ok || broken.error?.block !== "_p" || broken.error?.occurrence !== 1) fail(`a broken block wasn't located: ${JSON.stringify(broken.error)}`);
  console.log("Broken block located:", JSON.stringify(broken.error));

  // Projects: none around a temp folder, and the daemon can say so.
  const { projectInfo } = await import("../host-node/fsHost");
  const none = await projectInfo(doc);
  if (none.root !== null || ("unsupported" in none && none.unsupported)) fail(`project lookup: ${JSON.stringify(none)}`);
  console.log("Project lookup outside a project: OK");
  stopWorkers();
})();
