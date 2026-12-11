/**
 * Launches the packaged app (release/*-unpacked or the .app) on the example
 * document with --smoke: it must open the window, load the editor and show the
 * document's blocks, then quit with 0. On Linux run it under xvfb-run.
 */
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const release = resolve("release");
const candidates = {
  linux: [join(release, "linux-unpacked", "ymstudio")],
  win32: [join(release, "win-unpacked", "YmStudio.exe")],
  // The build for this machine's own chip first: the Intel build runs under
  // Rosetta on Apple Silicon, whose first launch can take minutes.
  darwin: (process.arch === "arm64" ? ["mac-arm64", "mac"] : ["mac", "mac-arm64"])
    .filter((d) => existsSync(join(release, d)))
    .map((d) => join(release, d, "YmStudio.app", "Contents", "MacOS", "YmStudio")),
}[process.platform] ?? [];
const exe = candidates.find((p) => existsSync(p));
if (!exe) {
  console.error("No packaged app found in", release, "tried:", candidates);
  process.exit(1);
}
// Windows ships an installer and a portable exe: both must have been built.
if (process.platform === "win32") {
  const files = readdirSync(release);
  for (const want of [/-win-x64\.exe$/, /-win-x64-portable\.exe$/]) {
    if (!files.some((f) => want.test(f))) {
      console.error("Missing", want, "in", files);
      process.exit(1);
    }
  }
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
  let ok = code === 0 && out.includes("SMOKE OK");
  // The log file: a header naming the app, and the smoke test's own line, timestamped.
  const logPath = out.match(/SMOKE LOG: (.+)/)?.[1]?.trim();
  if (ok) {
    const log = logPath && existsSync(logPath) ? readFileSync(logPath, "utf8") : "";
    const logOk = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3}  YmStudio /.test(log) && /\.\d{3}  Smoke test: /.test(log);
    console.log(logOk ? `Log file OK: ${logPath}` : `Log file missing or incomplete: ${logPath}\n${log}`);
    ok = logOk;
  }
  console.log(ok ? "Smoke test passed" : `Smoke test failed (exit ${code})`);
  process.exit(ok ? 0 : 1);
});
