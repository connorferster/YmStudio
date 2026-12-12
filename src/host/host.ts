/**
 * What the editor needs from the machine. The desktop app provides it over
 * Electron IPC; the dev server provides it over HTTP, for working in a browser.
 */
export interface RenderResult {
  ok: boolean;
  log: string;
  ms: number;
  /** What rendered it: the ym command's daemon, or a `ym convert` run. */
  via?: "daemon" | "convert";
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
  /** Downloads an image URL into _graphics/ (done by the host: no CORS, and the bytes never pass the page). */
  saveImageFromUrl(docPath: string, url: string): Promise<{ source: string }>;
  /** Renders the unsaved text once and reports its variables. */
  inspectVars(docPath: string, text: string): Promise<VarReport>;
}

export interface VarInfo {
  name: string;
  type: string;
  repr: string;
  /** "_vars", "_data", "ym", "import", or the block that created it ("_py") */
  source?: string;
  json?: string | number | boolean | null;
  children?: VarInfo[];
  length?: number;
  /** For a child: how it's reached, "item" ($x['k'] or $x.k), "index" ($x[0]) or "attr" */
  step?: "item" | "index" | "attr";
}

export interface VarReport {
  vars: VarInfo[];
  /** Each block as it ran: the variables it could use, and those it created */
  /** Each block as it ran; `include` marks a block from an `_include` partial, which the editor doesn't show */
  blocks: { key: string; available: string[]; defined: string[]; include?: boolean }[];
  /** Each `{{ }}` ymprint rendered, by normalized expression, in render order */
  templates?: Record<string, TemplateEval[]>;
  error: string | null;
}

export interface TemplateEval {
  /** The text the PDF shows for it (an undefined name prints as written) */
  output?: string;
  /** Set when a name in it is undefined at that point */
  undefined?: string;
  /** Set when it can't be evaluated (a bad filter, a syntax error) */
  error?: string;
  /** "prose" (headings, paragraphs, list items), else the block that rendered it ("_p") or ymprint's function */
  where: string;
  /** The plain text of the line it's in, as the editor shows it */
  text?: string;
  /** Its position among the `{{ }}` of that line, from 0 */
  pos?: number;
}

