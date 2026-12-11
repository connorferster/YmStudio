import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { configureTools, pythonCommand, which, ymCommand } from "../host-node/tools";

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
});
