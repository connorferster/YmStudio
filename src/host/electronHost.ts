import type { Host } from "./host";

/** What electron/preload.ts exposes: plain data only. */
export interface YmBridge {
  initial(): Promise<string | null>;
  pick(): Promise<string | null>;
  open(path: string): Promise<{ path: string; text: string }>;
  save(path: string, text: string): Promise<{ path: string; savedAt: string }>;
  schema(doc: string): Promise<{ schema: any; from: string }>;
  image(doc: string, bytes: Uint8Array, mime: string, name?: string): Promise<{ source: string }>;
  render(doc: string): Promise<any>;
  vars(doc: string, text: string): Promise<any>;
  imageUrl(doc: string, url: string): Promise<{ source: string }>;
  settingsGet(): Promise<SettingsState>;
  settingsSet(s: { ymCommand?: string; ymPython?: string }): Promise<SettingsState>;
  logSet(enabled: boolean): Promise<LogState>;
  logOpen(): Promise<string>;
  onMenu(fn: (action: string) => void): void;
}

export interface SettingsState {
  settings: { ymCommand?: string; ymPython?: string };
  detected: { ym: string; python: string; version: string | null; error: string | null };
  log: LogState;
}

/** The log file: on or off, this launch's file ("" when off) and the folder of them. */
export interface LogState {
  enabled: boolean;
  file: string;
  dir: string;
}

declare global {
  interface Window {
    ymBridge?: YmBridge;
  }
}

export function electronHost(b: YmBridge): Host {
  return {
    kind: "electron",
    initialDocument: () => b.initial(),
    pickDocument: () => b.pick(),
    openDocument: (p) => b.open(p),
    saveDocument: (p, t) => b.save(p, t),
    loadSchema: (d) => b.schema(d),
    // A Blob can't cross the context bridge; its bytes can.
    saveImage: async (d, blob, name) => b.image(d, new Uint8Array(await blob.arrayBuffer()), blob.type, name),
    assetUrl: (d, source) => `ymasset://file/?${new URLSearchParams({ doc: d, source })}`,
    renderPdf: (d) => b.render(d),
    inspectVars: (d, t) => b.vars(d, t),
    saveImageFromUrl: (d, url) => b.imageUrl(d, url),
  };
}
