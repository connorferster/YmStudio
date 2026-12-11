/**
 * What a paste is, read from the clipboard's text, HTML tables and editor
 * metadata, so it can become the right ymprint block. Every guess comes with
 * alternatives, offered after the paste in case the guess was wrong.
 */
import { isRecords, looksTabular, parseTsv, recordsFromMatrix, type Row } from "./grid";
import type { SchemaInfo } from "./schema";
import { parseYmDocument, type EditorBlock } from "./yamlDoc";

export interface ClipboardInfo {
  text: string;
  /** Tables found in text/html, as cell text (the editor parses the HTML) */
  htmlTables?: string[][][];
  /** The language VS Code (and editors like it) put in `vscode-editor-data` */
  editorMode?: string;
}

export type PasteKind = "table" | "records" | "py" | "hc" | "code" | "blocks" | "image-url" | "text";

export interface PasteChoice {
  kind: PasteKind;
  label: string;
  blocks: EditorBlock[];
}

export interface PasteGuess {
  /** The best guess first, then the alternatives (plain text is always last) */
  choices: PasteChoice[];
  /** For "image-url": the URL to download before the _img block exists */
  url?: string;
}

const ym = (key: string, value: unknown): EditorBlock => ({ type: "ym", props: { key, value: JSON.stringify(value) } } as EditorBlock);

const IMAGE_URL = /^https?:\/\/\S+\.(png|jpe?g|gif|webp|svg)(\?\S*)?$/i;
const PY_START = /^(?:import \w|from [\w.]+ import |def \w|class \w|async def |@\w|#!.*python|if __name__)/m;
const ASSIGNMENT = /^[A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*\s*=(?!=)\s*\S/;
const PY_LINE = /^(?:\s+\S|for |while |if |elif |else:|with |try:|except|return |print\(|[A-Za-z_][\w.]*\(.*\)\s*$)/;

/** Code-shaped text: Python statements, not prose that happens to contain "=". */
export function pythonShape(text: string): "py" | "hc" | null {
  const lines = text.split("\n").filter((l) => l.trim() && !l.trim().startsWith("#"));
  if (!lines.length) return null;
  if (PY_START.test(text)) return "py";
  const assigns = lines.filter((l) => ASSIGNMENT.test(l)).length;
  if (lines.length >= 2 && assigns === lines.length) return "hc"; // a calculation: each line a result
  const pyish = lines.filter((l) => ASSIGNMENT.test(l) || PY_LINE.test(l)).length;
  const anyAssign = lines.some((l) => ASSIGNMENT.test(l.trim()));
  if (lines.length >= 2 && pyish === lines.length && anyAssign) return "py";
  return null;
}

function tableChoices(rows: Row[], schema: SchemaInfo): PasteChoice[] {
  const out: PasteChoice[] = [];
  if (schema.byCode.has("_table")) out.push({ kind: "table", label: "Table block", blocks: [ym("_table", { data: rows })] });
  if (rows.length >= 2) out.push({ kind: "records", label: "Records (plain data)", blocks: [ym("#table", rows)] });
  return out;
}

function codeChoices(source: string, first: "py" | "hc" | "code", schema: SchemaInfo): PasteChoice[] {
  const src = source.replace(/\s+$/, "") + "\n";
  const all: PasteChoice[] = [
    { kind: "py" as const, label: "Python (_py)", blocks: [ym("_py", { source: src })] },
    { kind: "hc" as const, label: "Hand calculation (_hc)", blocks: [ym("_hc", src)] },
    { kind: "code" as const, label: "Code listing (_code)", blocks: [ym("_code", { source: src })] },
  ].filter((c) => schema.byCode.has(`_${c.kind}`));
  return [...all.filter((c) => c.kind === first), ...all.filter((c) => c.kind !== first)];
}

/** Blocks from ymprint YAML copied out of another document, if it is that. */
function yamlBlocks(text: string, schema: SchemaInfo): EditorBlock[] | null {
  // Only text that names a known block: prose with a colon in it isn't YAML to us.
  const codes = [...text.matchAll(/^\s*(?:-\s+)?(_[A-Za-z]\w*)\s*:/gm)].map((m) => m[1]);
  if (!codes.some((c) => schema.match(c))) return null;
  try {
    const doc = parseYmDocument(text, schema);
    if (!doc.blocks.some((b) => b.type === "ym")) return null;
    return doc.blocks;
  } catch {
    return null;
  }
}

/** The kinds of block a paste could become, best first; null for an ordinary paste. */
export function classifyPaste(clip: ClipboardInfo, schema: SchemaInfo): PasteGuess | null {
  const text = clip.text.replace(/\r\n?/g, "\n");
  const trimmed = text.trim();
  const plain: PasteChoice = { kind: "text", label: "Plain text", blocks: [] };

  if (IMAGE_URL.test(trimmed) && schema.byCode.has("_img")) {
    return { url: trimmed, choices: [{ kind: "image-url", label: "Image", blocks: [] }, plain] };
  }

  // An HTML table (Word, web pages) keeps its cells even when the text doesn't.
  const html = clip.htmlTables?.find((t) => t.length >= 2 && t[0].length >= 2);
  if (html) {
    const rows = recordsFromMatrix(html);
    if (isRecords(rows)) return { choices: [...tableChoices(rows, schema), plain] };
  }
  if (looksTabular(text) && parseTsv(text).length >= 2) {
    const rows = recordsFromMatrix(parseTsv(text));
    if (isRecords(rows)) return { choices: [...tableChoices(rows, schema), plain] };
  }

  const blocks = yamlBlocks(text, schema);
  if (blocks) return { choices: [{ kind: "blocks", label: "ymprint blocks", blocks }, plain] };

  const mode = clip.editorMode?.toLowerCase();
  if (mode && mode !== "plaintext" && mode !== "markdown" && mode !== "yaml") {
    const shape = mode === "python" ? pythonShape(text) ?? "py" : "code";
    return { choices: [...codeChoices(text, shape, schema), plain] };
  }
  const shape = text.includes("\n") ? pythonShape(text) : null;
  if (shape) return { choices: [...codeChoices(text, shape, schema), plain] };
  return null;
}
