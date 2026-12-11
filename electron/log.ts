/**
 * The log file: while it's on, everything written to stderr (the app's own
 * errors, the editor window's warnings and errors, and the output of ym and
 * the variable inspector) is also written to a file, one per launch, each line
 * with a timestamp. Settings turns it on and off; it's on by default.
 */
import { closeSync, mkdirSync, openSync, readdirSync, rmSync, writeSync } from "node:fs";
import { join } from "node:path";

// Written synchronously, so the lines just before a crash or an exit are kept.
let fd: number | null = null;
let file = "";
let partial = "";

const stamp = (d = new Date()) => {
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
};

/** Each complete line of 'text' with a timestamp; an unfinished line waits for the rest. */
export function timestamped(text: string, now = new Date()): string {
  const lines = (partial + text).split("\n");
  partial = lines.pop()!;
  return lines.map((l) => `${stamp(now)}  ${l}\n`).join("");
}

function write(text: string) {
  if (fd !== null) writeSync(fd, timestamped(text));
}

let teed = false;
/** Copy process.stderr into the log (once; writing to the terminal goes on as before). */
function tee() {
  if (teed) return;
  teed = true;
  const original = process.stderr.write.bind(process.stderr);
  process.stderr.write = ((chunk: any, ...rest: any[]) => {
    try {
      write(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"));
    } catch {
      /* the log must never break the app */
    }
    return original(chunk, ...rest);
  }) as typeof process.stderr.write;
}

/** Start a new log file in 'dir' named for this launch, keeping the newest 'keep' files. */
export function startLog(dir: string, header: string[], keep = 20): string {
  if (fd !== null) return file;
  mkdirSync(dir, { recursive: true });
  const name = `ymstudio-${stamp().replace(/[: ]/g, "-").replace(/\.\d+$/, "")}.log`;
  file = join(dir, name);
  fd = openSync(file, "a");
  partial = "";
  tee();
  const old = readdirSync(dir).filter((f) => /^ymstudio-.*\.log$/.test(f) && f !== name).sort().reverse().slice(keep - 1);
  for (const f of old) rmSync(join(dir, f), { force: true });
  for (const line of header) write(line + "\n");
  return file;
}

export function stopLog() {
  if (fd === null) return;
  if (partial) writeSync(fd, `${stamp()}  ${partial}\n`);
  closeSync(fd);
  fd = null;
  file = "";
  partial = "";
}

/** The current log file, or "" when logging is off. */
export const logFile = () => file;
