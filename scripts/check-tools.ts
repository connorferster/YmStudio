/**
 * CI: after `uv tool install ymprint`, finds ym and its Python the way the
 * packaged app does when opened from the Start menu or a launcher, with the
 * shell's additions to PATH gone. Then checks that Python imports ymprint.
 *
 *   npx tsx scripts/check-tools.ts
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter } from "node:path";
import { configureTools, pythonCommand, pythonsInLauncher, ymCommand } from "../host-node/tools";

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
