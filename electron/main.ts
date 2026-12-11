/**
 * The desktop app: one window per document, the editor UI from dist/ (or the
 * Vite dev server), and the host functions over IPC.
 *
 *   npm run electron -- path/to/report.yml
 */
import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, shell } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as fsHost from "../host-node/fsHost";

// Images and PDFs of the open document, without opening file:// to the page.
protocol.registerSchemesAsPrivileged([
  { scheme: "ymasset", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

const recentFile = () => join(app.getPath("userData"), "recent.json");
function recent(): string[] {
  try {
    return JSON.parse(readFileSync(recentFile(), "utf8"));
  } catch {
    return [];
  }
}
function remember(path: string) {
  const list = [path, ...recent().filter((p) => p !== path)].slice(0, 10);
  writeFileSync(recentFile(), JSON.stringify(list));
  app.addRecentDocument(path);
}

const docArg = process.argv.slice(app.isPackaged ? 1 : 2).find((a) => /\.ya?ml$/i.test(a));

function createWindow(doc?: string) {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    title: "ymprint editor",
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      plugins: true, // Chromium's PDF viewer
      additionalArguments: doc ? [`--ym-doc=${resolve(doc)}`] : [],
    },
  });
  // Links in documents open in the browser, not in the editor window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    // The editor's own views (the variables window) open as app windows.
    const own = url.startsWith("file://") || (process.env.YM_DEV_URL && url.startsWith(process.env.YM_DEV_URL));
    if (own) return { action: "allow", overrideBrowserWindowOptions: { width: 640, height: 760, title: "Variables" } };
    shell.openExternal(url);
    return { action: "deny" };
  });
  if (process.env.YM_DEV_URL) win.loadURL(process.env.YM_DEV_URL);
  else win.loadFile(join(__dirname, "../dist/index.html"));
  return win;
}

function handle<A extends unknown[], R>(name: string, fn: (...args: A) => Promise<R> | R) {
  ipcMain.handle(`ym:${name}`, (_e, ...args) => fn(...(args as A)));
}

handle("initial", (fromArg?: string) => {
  const last = recent().find((p) => existsSync(p));
  return fromArg ?? last ?? null;
});
handle("pick", async () => {
  const r = await dialog.showOpenDialog({
    properties: ["openFile"],
    filters: [{ name: "ymprint documents", extensions: ["yml", "yaml"] }],
  });
  return r.canceled ? null : r.filePaths[0];
});
handle("open", async (path: string) => {
  const doc = await fsHost.openDocument(path);
  remember(doc.path);
  return doc;
});
handle("save", (path: string, text: string) => fsHost.saveDocument(path, text));
handle("schema", (doc: string) => fsHost.loadSchema(doc));
handle("image", (doc: string, bytes: Uint8Array, mime: string, name?: string) =>
  fsHost.saveImage(doc, bytes, mime, name),
);
handle("image-url", (doc: string, url: string) => fsHost.saveImageFromUrl(doc, url));
handle("vars", (doc: string, text: string) => fsHost.inspectVars(doc, text));
handle("render", async (doc: string) => {
  const pagesDir = join(app.getPath("temp"), "ymprint-editor-pages", String(Date.now()));
  const r = await fsHost.renderPdf(doc, pagesDir);
  if (!r.ok) return r;
  const url = (p: string) => `ymasset://file/?path=${encodeURIComponent(p)}`;
  return { ok: true, log: r.log, ms: r.ms, pdfUrl: url(r.pdf), pageUrls: r.pages.map(url) };
});

app.whenReady().then(() => {
  protocol.handle("ymasset", (req) => {
    const u = new URL(req.url);
    const path = u.searchParams.get("path") ?? fsHost.assetPath(u.searchParams.get("doc")!, u.searchParams.get("source")!);
    return net.fetch(pathToFileURL(path).toString());
  });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === "darwin" ? [{ role: "appMenu" as const }] : []),
      {
        label: "File",
        submenu: [
          { label: "Open…", accelerator: "CmdOrCtrl+O", click: () => BrowserWindow.getFocusedWindow()?.webContents.send("ym:menu", "open") },
          { label: "New window", accelerator: "CmdOrCtrl+Shift+N", click: () => createWindow() },
          { type: "separator" },
          { role: process.platform === "darwin" ? "close" : "quit" },
        ],
      },
      { role: "editMenu" },
      { role: "viewMenu" },
      { role: "windowMenu" },
    ]),
  );
  createWindow(docArg);
  app.on("activate", () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});

app.on("window-all-closed", () => process.platform !== "darwin" && app.quit());
