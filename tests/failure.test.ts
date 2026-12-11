import { describe, expect, it } from "vitest";
import { vi } from "vitest";
vi.mock("electron", () => ({ app: { whenReady: () => new Promise(() => {}), on: () => {}, isPackaged: false, getPath: () => "/tmp", setName: () => {} }, BrowserWindow: class {}, Menu: { buildFromTemplate: () => ({}), setApplicationMenu: () => {} }, dialog: {}, ipcMain: { handle: () => {} }, protocol: { registerSchemesAsPrivileged: () => {}, handle: () => {} }, net: {}, shell: {} }));
describe("Settings check messages", () => {
  it("drops rich panel borders and keeps the message", async () => {
    const { failure } = await import("../electron/main");
    const typer = "Usage: ym [OPTIONS] COMMAND [ARGS]...\nTry 'ym --help' for help.\n╭─ Error ─────╮\n│ No such option: --version │\n╰─────────────╯\n";
    expect(failure({ code: 2 }, typer)).toBe("No such option: --version");
    expect(failure({ code: "ENOENT" }, "")).toBe("not found.");
    expect(failure({ code: 1 }, "Traceback...\nModuleNotFoundError: No module named 'ymprint'\n")).toBe("ModuleNotFoundError: No module named 'ymprint'");
  });
});
