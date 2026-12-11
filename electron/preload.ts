/**
 * The bridge between the page and the main process. Only plain data crosses it
 * (strings, bytes); src/host/electronHost.ts turns it into the editor's Host.
 */
import { contextBridge, ipcRenderer } from "electron";

const docArg = process.argv.find((a) => a.startsWith("--ym-doc="))?.slice("--ym-doc=".length);
const invoke = (name: string, ...args: unknown[]) => ipcRenderer.invoke(`ym:${name}`, ...args);

contextBridge.exposeInMainWorld("ymBridge", {
  initial: () => invoke("initial", docArg),
  pick: () => invoke("pick"),
  open: (path: string) => invoke("open", path),
  save: (path: string, text: string) => invoke("save", path, text),
  schema: (doc: string) => invoke("schema", doc),
  image: (doc: string, bytes: Uint8Array, mime: string, name?: string) => invoke("image", doc, bytes, mime, name),
  render: (doc: string) => invoke("render", doc),
  vars: (doc: string, text: string) => invoke("vars", doc, text),
  imageUrl: (doc: string, url: string) => invoke("image-url", doc, url),
  settingsGet: () => invoke("settings-get"),
  settingsSet: (s: { ymCommand?: string; ymPython?: string }) => invoke("settings-set", s),
  logSet: (enabled: boolean) => invoke("log-set", enabled),
  logOpen: () => invoke("log-open"),
  onMenu: (fn: (action: string) => void) => ipcRenderer.on("ym:menu", (_e, action) => fn(action)),
});
