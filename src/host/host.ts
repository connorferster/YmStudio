/**
 * What the editor needs from the machine. The desktop app provides it over
 * Electron IPC; the dev server provides it over HTTP, for working in a browser.
 */
export interface RenderResult {
  ok: boolean;
  log: string;
  ms: number;
  pdfUrl?: string;
  pageUrls?: string[];
}

export interface Host {
  kind: "electron" | "http";
  /** The document to open at start (from the command line, or the last one). */
  initialDocument(): Promise<string | null>;
  pickDocument(): Promise<string | null>;
  openDocument(path: string): Promise<{ path: string; text: string }>;
  saveDocument(path: string, text: string): Promise<{ path: string; savedAt: string }>;
  loadSchema(docPath: string): Promise<{ schema: any; from: string }>;
  saveImage(docPath: string, data: Blob, name?: string): Promise<{ source: string }>;
  /** A URL the editor can show for an image `source` of the document. */
  assetUrl(docPath: string, source: string): string;
  renderPdf(docPath: string): Promise<RenderResult>;
}

declare global {
  interface Window {
    ymHost?: Host;
  }
}
