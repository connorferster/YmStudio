import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { logFile, startLog, stopLog, timestamped } from "../electron/log";

const settle = () => new Promise((r) => setTimeout(r, 50));

describe("the log file", () => {
  it("timestamps whole lines and holds an unfinished one for the rest", () => {
    const at = new Date(2026, 11, 11, 9, 5, 7, 42);
    expect(timestamped("first\nsec", at)).toBe("2026-12-11 09:05:07.042  first\n");
    expect(timestamped("ond\n", at)).toBe("2026-12-11 09:05:07.042  second\n");
  });

  it("copies stderr into a file named for the launch, after a header, and stops when turned off", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ymlog-"));
    for (let i = 0; i < 22; i++) writeFileSync(join(dir, `ymstudio-2020-01-${String(i + 1).padStart(2, "0")}-00-00-00.log`), "");
    const file = startLog(dir, ["YmStudio 0.1.3"], 20);
    expect(logFile()).toBe(file);
    expect(file).toMatch(/ymstudio-\d{4}-\d\d-\d\d-\d\d-\d\d-\d\d\.log$/);
    process.stderr.write("[ym convert report.yml] Warning: font not found\n");
    stopLog();
    expect(logFile()).toBe("");
    process.stderr.write("after stopping\n");
    await settle();
    const text = readFileSync(file, "utf8");
    expect(text).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3}  YmStudio 0\.1\.3\n/);
    expect(text).toMatch(/\d\d\.\d{3}  \[ym convert report\.yml\] Warning: font not found\n/);
    expect(text).not.toContain("after stopping");
    expect(readdirSync(dir).length).toBe(20); // the newest 20, this launch's included
    expect(readdirSync(dir)).toContain(file.split(/[\\/]/).pop());
  });
});
