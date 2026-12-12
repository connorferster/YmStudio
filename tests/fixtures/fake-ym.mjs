// A stand-in for the ym command in tests. FAKE_YM_MODE: "daemon" (ymprint 0.21+),
// "old" (no daemon command), "crash" (the daemon dies on its first render).
// Every start and every render is appended to FAKE_YM_LOG.
import { appendFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const mode = process.env.FAKE_YM_MODE ?? "daemon";
const log = (line) => process.env.FAKE_YM_LOG && appendFileSync(process.env.FAKE_YM_LOG, line + "\n");
const [cmd, ...rest] = process.argv.slice(2);
const pdf = (dest) => writeFileSync(dest, "%PDF-1.4 fake\n");

if (cmd === "convert") {
  log("convert");
  const dest = rest[rest.indexOf("--dest") + 1];
  pdf(dest);
  process.exit(0);
}
if (cmd === "daemon") {
  if (mode === "old") {
    process.stderr.write("Usage: ym [OPTIONS] COMMAND [ARGS]...\nError: No such command 'daemon'.\n");
    process.exit(2);
  }
  log(`daemon start ${process.cwd()}`);
  const send = (m) => process.stdout.write(JSON.stringify(m) + "\n");
  send({ event: "ready", protocol: 1, app: "ym", ymprint: "0.21.0", watch: false });
  createInterface({ input: process.stdin }).on("line", (line) => {
    const r = JSON.parse(line);
    if (r.cmd !== "render") return send({ event: "error", id: r.id, message: "unknown" });
    log("daemon render");
    if (mode === "crash") process.exit(1);
    console.error("a warning on stderr");
    send({ event: "rendering", id: r.id, source: r.source, trigger: null });
    if (r.source.endsWith("bad.yml")) {
      return send({ event: "rendered", id: r.id, ok: false, error: { kind: "authoring", type: "BlockError", message: "m", text: "Block '_p' is wrong" } });
    }
    pdf(r.dest);
    send({ event: "rendered", id: r.id, ok: true, source: r.source, pdf: r.dest, destination: r.dest, ms: 5, locked: false, inputs: [], warnings: [] });
  });
}
