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

/**
 * Renders the document with `ym convert` and returns the PDF's path, plus PNGs of
 * its pages when PyMuPDF is at hand (for a preview that needs no PDF viewer).
 */
export async function renderPdf(docPath: string, pagesDir?: string) {
  const [cmd, ...args] = ymCommand();
  const dest = join(dirname(resolve(docPath)), basename(docPath, extname(docPath)) + ".pdf");
  const started = Date.now();
  let log = "";
  try {
    const r = await run(cmd, [...args, "convert", resolve(docPath), "--dest", dest], {
      cwd: dirname(resolve(docPath)),
      maxBuffer: 16 << 20,
      env: toolEnv(),
    });
    log = (r.stdout + r.stderr).trim();
    toolOutput(`ym convert ${basename(docPath)}`, `${r.stderr}\nrendered in ${Date.now() - started} ms`);
  } catch (e: any) {
    const log = e?.code === "ENOENT" ? `ymprint's \`ym\` command wasn't found (tried: ${cmd}).\n\n${INSTALL_HINT}` : String(e.stderr || e.stdout || e.message).trim();
    toolOutput(`ym convert ${basename(docPath)}`, `failed (${[cmd, ...args].join(" ")}):\n${e?.stderr || e?.stdout || e?.message || e}`);
    return { ok: false as const, log, ms: Date.now() - started };
  }
  let pages: string[] = [];
  if (pagesDir) {
    await mkdir(pagesDir, { recursive: true });
    const script =
      "import sys,fitz\nd=fitz.open(sys.argv[1])\nfor i,p in enumerate(d):\n" +
      " p.get_pixmap(dpi=110).save(f'{sys.argv[2]}/page-{i+1}.png')\nprint(len(d))";
    try {
      const py = pythonCommand();
      const r = await run(py[0], [...py.slice(1), "-c", script, dest, pagesDir], { env: toolEnv() });
      const n = Number(r.stdout.trim());
      pages = Array.from({ length: n }, (_, i) => join(pagesDir, `page-${i + 1}.png`));
    } catch (e: any) {
      /* no PyMuPDF: the PDF itself is still there */
      toolOutput("page previews", `none: ${String(e?.stderr || e?.message || e).trim().split("\n").pop()}`);
    }
  }
  return { ok: true as const, pdf: dest, pages, log, ms: Date.now() - started, size: (await stat(dest)).size };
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
