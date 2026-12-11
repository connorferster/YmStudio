/**
 * Launches the packaged app (release/*-unpacked or the .app) on the example
 * document with --smoke: it must open the window, load the editor and show the
 * document's blocks, then quit with 0. On Linux run it under xvfb-run.
 */
import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

const release = resolve("release");
const candidates = {
  linux: [join(release, "linux-unpacked", "ymstudio")],
  win32: [join(release, "win-unpacked", "YmStudio.exe")],
  darwin: readdirSync(release).filter((d) => d.startsWith("mac")).map((d) => join(release, d, "YmStudio.app", "Contents", "MacOS", "YmStudio")),
}[process.platform] ?? [];
const exe = candidates.find((p) => existsSync(p));
if (!exe) {
  console.error("No packaged app found in", release, "tried:", candidates);
  process.exit(1);
}
const doc = resolve("examples/demo/report.yml");
const args = ["--smoke", doc, ...(process.platform === "linux" ? ["--no-sandbox"] : [])];
console.log("Launching", exe, args.join(" "));
const child = spawn(exe, args, { stdio: ["ignore", "pipe", "pipe"] });
let out = "";
child.stdout.on("data", (d) => { out += d; process.stdout.write(d); });
child.stderr.on("data", (d) => process.stderr.write(d));
const timer = setTimeout(() => { console.error("Smoke test timed out"); child.kill(); process.exit(1); }, 150_000);
child.on("exit", (code) => {
  clearTimeout(timer);
  const ok = code === 0 && out.includes("SMOKE OK");
  console.log(ok ? "Smoke test passed" : `Smoke test failed (exit ${code})`);
  process.exit(ok ? 0 : 1);
});
