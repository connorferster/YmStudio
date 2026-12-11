import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { configureTools, pythonCommand, pythonsInLauncher, which, ymCommand } from "../host-node/tools";

const saved = { PATH: process.env.PATH, YM_CMD: process.env.YM_CMD, YM_PYTHON: process.env.YM_PYTHON, HOME: process.env.HOME };
afterEach(() => {
  Object.assign(process.env, saved);
  for (const k of ["YM_CMD", "YM_PYTHON"] as const) if (saved[k] === undefined) delete process.env[k];
  configureTools({});
});

describe.skipIf(process.platform === "win32")("finding ymprint", () => {
  const setup = () => {
    const root = mkdtempSync(join(tmpdir(), "ymtools-"));
    const venv = join(root, "venv", "bin");
    mkdirSync(venv, { recursive: true });
    const py = join(venv, "python");
    writeFileSync(py, "");
    const bin = join(root, "bin");
    mkdirSync(bin);
    const ym = join(bin, "ym");
    writeFileSync(ym, `#!${py}\nimport sys\n`);
    chmodSync(ym, 0o755);
    delete process.env.YM_CMD;
    delete process.env.YM_PYTHON;
    return { root, bin, ym, py };
  };
  it("finds ym on PATH and its Python from the shebang", () => {
    const t = setup();
    process.env.PATH = t.bin;
    expect(which("ym")).toBe(t.ym);
    expect(ymCommand()).toEqual([t.ym]);
    expect(pythonCommand()).toEqual([t.py]);
  });
  it("finds ym in ~/.local/bin when PATH doesn't have it (an app opened from a launcher)", () => {
    const t = setup();
    process.env.HOME = t.root;
    mkdirSync(join(t.root, ".local", "bin"), { recursive: true });
    writeFileSync(join(t.root, ".local", "bin", "ym"), `#!${t.py}\n`);
    process.env.PATH = "/nonexistent";
    expect(ymCommand()).toEqual([join(t.root, ".local", "bin", "ym")]);
  });
  it("lets settings and the environment win, keeping a path with spaces whole", () => {
    const t = setup();
    const spaced = join(t.root, "My Tools");
    mkdirSync(spaced);
    writeFileSync(join(spaced, "ym"), "");
    configureTools({ ymCommand: join(spaced, "ym") });
    expect(ymCommand()).toEqual([join(spaced, "ym")]);
    configureTools({ ymCommand: "uv run --project ~/ymprint ym" });
    expect(ymCommand().slice(0, 3)).toEqual(["uv", "run", "--project"]);
    expect(pythonCommand().at(-1)).toBe("python");
    process.env.YM_CMD = "custom ym";
    expect(ymCommand()).toEqual(["custom", "ym"]);
  });
  it("finds an application named in settings (des) and the Python it runs on", () => {
    const t = setup();
    // des lives in its own tool environment, not ymprint's.
    const appVenv = join(t.root, "aspect-ymp", "bin");
    mkdirSync(appVenv, { recursive: true });
    const appPy = join(appVenv, "python");
    writeFileSync(appPy, "");
    const des = join(t.bin, "des");
    writeFileSync(des, `#!${appPy}\nimport sys\n`);
    chmodSync(des, 0o755);
    process.env.PATH = t.bin;
    configureTools({ ymCommand: "des" });
    expect(ymCommand()).toEqual([des]);
    expect(pythonCommand()).toEqual([appPy]);
  });
});

describe("the Python inside a Windows launcher exe", () => {
  const PY = "C:\\Users\\connor\\AppData\\Roaming\\uv\\data\\tools\\ymprint\\Scripts\\python.exe";
  const junk = (n: number) => Buffer.from(Array.from({ length: n }, (_, i) => (i * 37 + 11) % 256));

  it("reads uv's UV_PYTHON_PATH resource (UTF-8)", () => {
    const exe = Buffer.concat([Buffer.from("MZ"), junk(4000), Buffer.from("UV_PYTHON_PATH", "utf16le"), junk(64), Buffer.from(PY, "utf8"), junk(200)]);
    expect(pythonsInLauncher(exe)[0]).toBe(PY);
  });

  it("reads a pip launcher's #! line", () => {
    const exe = Buffer.concat([Buffer.from("MZ"), junk(3000), Buffer.from("#!C:\\Python312\\python.exe\r\n", "utf8"), Buffer.from("PK\x03\x04"), junk(100)]);
    expect(pythonsInLauncher(exe)).toContain("C:\\Python312\\python.exe");
  });

  it("reads a UTF-16 path, and a user name with accents", () => {
    const p = "C:\\Users\\Zoë\\venv\\Scripts\\python.exe";
    expect(pythonsInLauncher(Buffer.concat([junk(501), Buffer.from(p, "utf16le"), junk(10)]))).toContain(p);
    expect(pythonsInLauncher(Buffer.concat([junk(500), Buffer.from(p, "utf8"), junk(10)]))).toContain(p);
  });

  it("skips junk that looks like a drive letter", () => {
    const exe = Buffer.concat([Buffer.from("x Q:\\ab"), Buffer.from(PY, "utf8")]);
    expect(pythonsInLauncher(exe)).toContain(PY);
  });
});
