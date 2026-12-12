/**
 * What the editor needs from the machine. The desktop app provides it over
 * Electron IPC; the dev server provides it over HTTP, for working in a browser.
 */
import type { BuildResult, BuildStep, ProjectInfo, RenderErrorAt } from "../../host-node/fsHost";
export type { BuildResult, BuildStep, ProjectInfo, ProjectStep, RenderErrorAt } from "../../host-node/fsHost";

export interface RenderResult {
  ok: boolean;
  log: string;
  ms: number;
  /** Where a failed render went wrong: the block (and which one with that key), or the YAML line */
  error?: RenderErrorAt;
  /** A render of unsaved text that this ymprint can't do (older than 0.22) */
  unsupported?: boolean;
  /** This ymprint can render unsaved text: the editor can preview as you type */
  canRenderText?: boolean;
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
  /** Renders the saved document, or with 'text' the unsaved text (to a preview copy). */
  renderPdf(docPath: string, opts?: { text?: string }): Promise<RenderResult>;
  /** Asks for a folder (a project to open). */
  pickFolder(): Promise<string | null>;
  /** The project around a document or folder; root null outside one. */
  project(path: string): Promise<ProjectInfo>;
  /** Creates and registers a document in its project, as `ymproj add`; returns its path. */
  addToProject(path: string): Promise<{ path: string; registered: string[]; notes: string[] }>;
  /** Runs `ym build` on the project around 'path'; 'onStep' hears each finished step. */
  buildProject(path: string, onStep: (s: BuildStep) => void, all?: boolean): Promise<BuildResult>;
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

