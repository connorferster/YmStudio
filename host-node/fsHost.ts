/**
 * The editor's access to the machine: files, the schema, pasted images and
 * rendering. Electron's main process and the dev server both use these, so the
 * browser build and the desktop app behave the same.
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);

export { configureTools, pythonCommand, toolEnv, which, ymCommand, type ToolSettings } from "./tools";
import { explainSpawnError, INSTALL_HINT, pythonCommand, toolEnv, ymCommand } from "./tools";
import { LineWorker, PAGES_SCRIPT, pythonChangedSince } from "./workers";

const here = typeof __dirname !== "undefined" ? __dirname : dirname(fileURLToPath(import.meta.url));

export const GRAPHICS_DIR = "_graphics";

export async function openDocument(path: string) {
  return { path: resolve(path), text: await readFile(path, "utf8") };
}

export async function saveDocument(path: string, text: string) {
  await writeFile(path, text, "utf8");
  return { path: resolve(path), savedAt: new Date().toISOString() };
}

const MODELINE = /^#\s*yaml-language-server:\s*\$schema=(\S+)/m;

/**
 * The document's schema: the file its modeline names (what `ymproj add` sets up),
 * else `<app>.schema.json` in a folder above it, else a fresh `ym schema`.
 */
export async function loadSchema(docPath: string): Promise<{ schema: unknown; from: string }> {
  const text = existsSync(docPath) ? await readFile(docPath, "utf8") : "";
  const m = MODELINE.exec(text.split("\n").slice(0, 5).join("\n"));
  if (m && !/^https?:/.test(m[1])) {
    const file = resolve(dirname(docPath), m[1]);
    if (existsSync(file)) return { schema: JSON.parse(await readFile(file, "utf8")), from: file };
  }
  for (let dir = dirname(resolve(docPath)); ; dir = dirname(dir)) {
    const found = (await readdir(dir).catch(() => [])).find((f) => f.endsWith(".schema.json"));
    if (found) return { schema: JSON.parse(await readFile(join(dir, found), "utf8")), from: join(dir, found) };
    if (dirname(dir) === dir) break;
  }
  const [cmd, ...args] = ymCommand();
  const { stdout } = await run(cmd, [...args, "schema"], { maxBuffer: 32 << 20, cwd: dirname(resolve(docPath)), env: toolEnv() }).catch((e) => {
    toolOutput("ym schema", `failed (${[cmd, ...args].join(" ")}):\n${e?.stderr || e?.message || e}`);
    throw explainSpawnError(e, "ymprint's `ym` command, needed to read the block schema,");
  });
  return { schema: JSON.parse(stdout), from: `${ymCommand().join(" ")} schema` };
}

const EXT: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
};

/**
 * Saves a pasted or dropped image next to the document, in `_graphics/`, and
 * returns its path relative to the document: the `source` of an `_img` block.
 * Names are the document's name and a counter: `report-01.png`, `report-02.png`.
 * A file that was dropped keeps its own name, made unique.
 */
export async function saveImage(docPath: string, bytes: Uint8Array, mime: string, name?: string) {
  const dir = join(dirname(resolve(docPath)), GRAPHICS_DIR);
  await mkdir(dir, { recursive: true });
  const ext = (name && extname(name).toLowerCase()) || EXT[mime] || ".png";
  const stem = name
    ? basename(name, extname(name)).replace(/[^\w.-]+/g, "-")
    : basename(docPath, extname(docPath));
  const taken = new Set(await readdir(dir));
  let file = "";
  for (let n = name ? 0 : 1; ; n++) {
    file = n === 0 ? `${stem}${ext}` : `${stem}-${String(n).padStart(2, "0")}${ext}`;
    if (!taken.has(file)) break;
  }
  await writeFile(join(dir, file), bytes);
  return { source: `${GRAPHICS_DIR}/${file}`, bytes: bytes.length };
}

const MAX_DOWNLOAD = 25 * 1024 * 1024;

/**
 * Downloads an image from an http(s) URL into _graphics/, named after the URL's
 * file. Anything that isn't an image (by Content-Type), or is over 25 MB, or
 * takes more than 20 s, is refused.
 */
export async function saveImageFromUrl(docPath: string, url: string) {
  const u = new URL(url);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Only http and https images can be downloaded.");
  const res = await fetch(u, { signal: AbortSignal.timeout(20_000), redirect: "follow" });
  if (!res.ok) throw new Error(`The image could not be downloaded (HTTP ${res.status}).`);
  const mime = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!mime.startsWith("image/")) throw new Error(`That URL is not an image (${mime || "no type"}).`);
  if (Number(res.headers.get("content-length") ?? 0) > MAX_DOWNLOAD) throw new Error("The image is over 25 MB.");
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > MAX_DOWNLOAD) throw new Error("The image is over 25 MB.");
  const name = decodeURIComponent(u.pathname.split("/").pop() || "") || undefined;
  return saveImage(docPath, bytes, mime, name && /\.\w+$/.test(name) ? name : undefined);
}

/** An image's file, for `source` relative to the document or absolute. */
/**
 * A tool's stderr, on the app's stderr with a label so the log says which run
 * it came from: "[ym convert report.yml] …".
 */
export function toolOutput(label: string, text: string) {
  const t = text.replace(/\s+$/, "");
  if (!t) return;
  process.stderr.write(t.split("\n").map((l) => `[${label}] ${l}`).join("\n") + "\n");
}

export function assetPath(docPath: string, source: string) {
  return isAbsolute(source) ? source : resolve(dirname(resolve(docPath)), source);
}

// ---- Rendering --------------------------------------------------------------

/** The ym command's daemon, when it has one (ymprint 0.21+), for the document's folder. */
let daemon: { key: string; worker: LineWorker } | null = null;
/** ym commands found to have no `daemon` (older ymprint): they use `ym convert`. */
const noDaemon = new Set<string>();
/** The Python that makes page images, and whether it has PyMuPDF. */
let pagesWorker: { key: string; worker: LineWorker } | null = null;

const DAEMON_START_MS = 120_000;
const RENDER_MS = 300_000;

/**
 * Stops the helper processes (they also stop by themselves when the app exits)
 * and forgets which commands had no daemon: the next render looks again, e.g.
 * after Settings change or ymprint is upgraded.
 */
export function stopWorkers() {
  daemon?.worker.close();
  pagesWorker?.worker.close();
  daemon = pagesWorker = null;
  noDaemon.clear();
}

async function ymDaemon(dir: string): Promise<LineWorker | null> {
  const [cmd, ...args] = ymCommand();
  const command = JSON.stringify([cmd, ...args]);
  if (noDaemon.has(command)) return null;
  const key = JSON.stringify([cmd, ...args, dir]);
  if (daemon && (daemon.key !== key || daemon.worker.closed || pythonChangedSince(dir, daemon.worker.started))) {
    daemon.worker.close();
    daemon = null;
  }
  if (!daemon) {
    const label = `${basename(cmd)} daemon`;
    const worker = new LineWorker(cmd, [...args, "daemon", "--no-watch"], {
      cwd: dir,
      env: toolEnv(),
      readyTimeoutMs: DAEMON_START_MS,
      log: (t) => toolOutput(label, t),
    });
    daemon = { key, worker };
  }
  const { worker } = daemon;
  try {
    const ready = await worker.ready;
    if (ready.protocol !== 1) throw new Error(`speaks protocol ${ready.protocol}, not 1`);
    return worker;
  } catch (e: any) {
    const why = String(e?.message ?? e);
    // An older ymprint: Typer says "No such command 'daemon'".
    if (/no such command|ENOENT/i.test(why)) noDaemon.add(command);
    toolOutput("render", `no daemon (${why.split("\n").pop()}); using convert`);
    if (daemon?.worker === worker) daemon = null;
    worker.close(true);
    return null;
  }
}

type Rendered = { ok: true; pdf: string; log: string; via: "daemon" | "convert" } | { ok: false; log: string };

async function renderWithDaemon(docPath: string, dest: string): Promise<Rendered | null> {
  const worker = await ymDaemon(dirname(resolve(docPath)));
  if (!worker) return null;
  let m;
  try {
    m = await worker.request({ cmd: "render", source: resolve(docPath), dest }, RENDER_MS);
  } catch (e: any) {
    // The daemon stopped mid-render: start afresh next time, and use convert now.
    toolOutput("render", `the daemon stopped (${String(e?.message ?? e).split("\n").pop()}); using convert`);
    if (daemon?.worker === worker) daemon = null;
    worker.close(true);
    return null;
  }
  if (m.event === "error") return { ok: false, log: String(m.message) };
  if (!m.ok) return { ok: false, log: String(m.error?.text || m.error?.message || "Render failed") };
  const warnings: string[] = m.warnings ?? [];
  const locked = m.locked ? [`${basename(dest)} is open in another program; showing a copy: ${m.pdf}`] : [];
  return { ok: true, pdf: String(m.pdf), log: [...warnings, ...locked].join("\n"), via: "daemon" };
}

async function renderWithConvert(docPath: string, dest: string): Promise<Rendered> {
  const [cmd, ...args] = ymCommand();
  try {
    const r = await run(cmd, [...args, "convert", resolve(docPath), "--dest", dest], {
      cwd: dirname(resolve(docPath)),
      maxBuffer: 16 << 20,
      env: toolEnv(),
    });
    toolOutput(`ym convert ${basename(docPath)}`, r.stderr);
    return { ok: true, pdf: dest, log: (r.stdout + r.stderr).trim(), via: "convert" };
  } catch (e: any) {
    toolOutput(`ym convert ${basename(docPath)}`, `failed (${[cmd, ...args].join(" ")}):\n${e?.stderr || e?.stdout || e?.message || e}`);
    const log = e?.code === "ENOENT" ? `ymprint's \`ym\` command wasn't found (tried: ${cmd}).\n\n${INSTALL_HINT}` : String(e.stderr || e.stdout || e.message).trim();
    return { ok: false, log };
  }
}

async function pageImages(pdf: string, pagesDir: string): Promise<string[]> {
  const py = pythonCommand();
  const key = JSON.stringify(py);
  if (!pagesWorker || pagesWorker.key !== key || pagesWorker.worker.closed) {
    pagesWorker?.worker.close();
    pagesWorker = {
      key,
      worker: new LineWorker(py[0], [...py.slice(1), "-c", PAGES_SCRIPT], {
        env: toolEnv(),
        readyTimeoutMs: 60_000,
        log: (t) => toolOutput("page previews", t),
      }),
    };
  }
  const { worker } = pagesWorker;
  try {
    const ready = await worker.ready;
    if (!ready.fitz) {
      toolOutput("page previews", `none: ${ready.why ?? "no PyMuPDF"}`);
      return [];
    }
    await mkdir(pagesDir, { recursive: true });
    const m = await worker.request({ pdf, dir: pagesDir, dpi: 110 }, 120_000);
    if (m.error) throw new Error(m.error);
    return Array.from({ length: Number(m.pages) }, (_, i) => join(pagesDir, `page-${i + 1}.png`));
  } catch (e: any) {
    /* no page images: the PDF itself is still there */
    toolOutput("page previews", `none: ${String(e?.message || e).trim().split("\n").pop()}`);
    if (pagesWorker?.worker === worker) pagesWorker = null;
    worker.close(true);
    return [];
  }
}

/**
 * Renders the document and returns the PDF's path, plus PNGs of its pages when
 * PyMuPDF is at hand (for a preview that needs no PDF viewer). Uses the ym
 * command's daemon when it has one, which stays loaded between renders, and
 * `ym convert` otherwise.
 */
export async function renderPdf(docPath: string, pagesDir?: string) {
  const dest = join(dirname(resolve(docPath)), basename(docPath, extname(docPath)) + ".pdf");
  const started = Date.now();
  const r = (await renderWithDaemon(docPath, dest)) ?? (await renderWithConvert(docPath, dest));
  const rendered = Date.now() - started;
  if (!r.ok) return { ok: false as const, log: r.log, ms: rendered };
  const pages = pagesDir ? await pageImages(r.pdf, pagesDir) : [];
  const ms = Date.now() - started;
  toolOutput(`render ${basename(docPath)}`, `rendered in ${rendered} ms by ${r.via}, ${ms} ms with page images`);
  return { ok: true as const, pdf: r.pdf, pages, log: r.log, ms, via: r.via, size: (await stat(r.pdf)).size };
}

export function relativeTo(docPath: string, file: string) {
  return relative(dirname(resolve(docPath)), file).split("\\").join("/");
}

/**
 * Renders the document's current text once and reports its variables: values,
 * types, where each came from, and which exist before each block. See
 * inspect_vars.py.
 */
export function inspectVars(docPath: string, text: string): Promise<unknown> {
  // In a packaged app the script is unpacked beside app.asar, where Python can read it.
  const script = [
    join(here.replace(/app\.asar(?=[\\/]|$)/, "app.asar.unpacked"), "inspect_vars.py"),
    join(here, "inspect_vars.py"),
    join(here, "../host-node/inspect_vars.py"),
  ].find((p) => existsSync(p))!;
  const [cmd, ...args] = pythonCommand();
  return new Promise((resolvePromise, reject) => {
    const child = spawn(cmd, [...args, script, resolve(docPath), "--stdin"], { cwd: dirname(resolve(docPath)), env: toolEnv() });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", (e) => {
      toolOutput("variables", `couldn't start ${cmd}: ${e.message}`);
      reject(explainSpawnError(e, `ymprint's Python (${cmd})`));
    });
    child.on("close", (code) => {
      toolOutput(`variables ${basename(docPath)}`, err);
      try {
        resolvePromise(JSON.parse(out));
      } catch {
        toolOutput(`variables ${basename(docPath)}`, `no report (exit ${code})`);
        reject(new Error(`Variables could not be read (exit ${code}): ${err.trim().split("\n").slice(-3).join(" ")}`));
      }
    });
    child.stdin.end(text);
  });
}
