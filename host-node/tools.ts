/**
 * Finding ymprint on the user's machine: the `ym` command, and the Python it
 * runs on (the variable inspector runs a script in it).
 *
 * An app opened from the Finder, Start menu or a desktop launcher doesn't get
 * the shell's PATH, so `ym` installed with `uv tool install` or pip is often
 * not on it. Order of preference:
 *
 *   1. YM_CMD / YM_PYTHON in the environment (development)
 *   2. the user's settings (the Settings window)
 *   3. `ym` on PATH, then in the usual install folders
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";

export interface ToolSettings {
  /** The ym command: a path to the executable, or a command line such as `uv run --project ~/ymprint ym` */
  ymCommand?: string;
  /** The Python ymprint is installed in */
  ymPython?: string;
}

let settings: ToolSettings = {};
export function configureTools(s: ToolSettings) {
  settings = { ...s };
}

const isWin = process.platform === "win32";

/** Where `uv tool install`, pip --user, Homebrew and pipx put commands. */
function extraDirs(): string[] {
  const home = homedir();
  const dirs = [join(home, ".local", "bin")];
  if (isWin) {
    const appdata = process.env.APPDATA ?? join(home, "AppData", "Roaming");
    dirs.push(join(appdata, "uv", "tools", "ymprint", "Scripts"), join(appdata, "Python", "Scripts"));
  } else {
    dirs.push("/opt/homebrew/bin", "/usr/local/bin", join(home, ".cargo", "bin"));
  }
  return dirs;
}

/** The full path of an executable, searching PATH and the usual install folders. */
export function which(name: string): string | null {
  const exts = isWin ? [".exe", ".cmd", ".bat", ""] : [""];
  const dirs = [...(process.env.PATH ?? "").split(delimiter).filter(Boolean), ...extraDirs()];
  for (const dir of dirs) {
    for (const ext of exts) {
      const p = join(dir, name + ext);
      if (existsSync(p)) return p;
    }
  }
  return null;
}

/** A command line as argv: a whole string naming a file stays one word (paths with spaces). */
function argv(command: string): string[] {
  const c = command.trim();
  if (existsSync(c)) return [c];
  return c.split(/\s+/).filter(Boolean).map((w) => w.replace(/^~(?=[/\\]|$)/, homedir()));
}

/** The command that runs ymprint, e.g. ["/home/me/.local/bin/ym"] or ["uv", "run", "--project", "…", "ym"]. */
export function ymCommand(): string[] {
  if (process.env.YM_CMD) return argv(process.env.YM_CMD);
  if (settings.ymCommand?.trim()) return argv(settings.ymCommand);
  const found = which("ym");
  return found ? [found] : ["ym"];
}

/**
 * The Python ymprint runs on. For a ym script, its shebang names it (uv tool,
 * pipx and venv installs all write one); on Windows, a venv's or uv tool's
 * Scripts folder has python.exe next to ym.exe. A `… ym` command line becomes
 * `… python`.
 */
export function pythonCommand(): string[] {
  if (process.env.YM_PYTHON) return argv(process.env.YM_PYTHON);
  if (settings.ymPython?.trim()) return argv(settings.ymPython);
  const ym = ymCommand();
  if (ym.length === 1 && existsSync(ym[0])) {
    const fromYm = pythonOf(ym[0]);
    if (fromYm) return [fromYm];
  }
  const tool = uvToolPython();
  if (tool) return [tool];
  if (ym.length > 1) return [...ym.slice(0, -1), "python"];
  return [isWin ? "python" : "python3"];
}

function pythonOf(ymPath: string): string | null {
  if (isWin) {
    const p = join(dirname(ymPath), "python.exe");
    return existsSync(p) ? p : null;
  }
  try {
    const first = readFileSync(ymPath, "utf8").slice(0, 400).split("\n")[0];
    const m = /^#!\s*(\S+python[\d.]*)\s*$/.exec(first);
    if (m && existsSync(m[1])) return m[1];
  } catch {
    /* a binary or unreadable: no shebang */
  }
  return null;
}

function uvToolPython(): string | null {
  const home = homedir();
  const roots = [
    process.env.UV_TOOL_DIR,
    isWin ? join(process.env.APPDATA ?? join(home, "AppData", "Roaming"), "uv", "tools") : join(process.env.XDG_DATA_HOME ?? join(home, ".local", "share"), "uv", "tools"),
  ].filter(Boolean) as string[];
  for (const r of roots) {
    const p = isWin ? join(r, "ymprint", "Scripts", "python.exe") : join(r, "ymprint", "bin", "python");
    if (existsSync(p)) return p;
  }
  return null;
}

export const INSTALL_HINT = 'Install ymprint with: uv tool install "ymprint[hc]"  (or set where it is in Settings).';

/** A friendlier error when ym (or its Python) can't be started. */
export function explainSpawnError(e: any, what: string): Error {
  if (e?.code === "ENOENT") return new Error(`${what} wasn't found. ${INSTALL_HINT}`);
  return e instanceof Error ? e : new Error(String(e));
}
