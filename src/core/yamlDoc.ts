/**
 * A ymprint document <-> BlockNote blocks.
 *
 * ymprint's grammar: a key that is not a block is a heading and its value is the
 * section's content; a string is a paragraph; a list is a sequence; `_ul`/`_ol`
 * are lists; any other `_key` is a block whose value the block reads.
 *
 * The editor shows the document flat, the way a word processor does: a section's
 * nesting depth becomes its heading level. Saving rebuilds the nesting from the
 * levels. Front matter (`_doc`, `_vars`, ...) is kept as YAML text beside the
 * blocks, and anything the editor cannot show natively stays a raw YAML block, so
 * a document always saves back to an equivalent one.
 */
import { Document, isMap, isScalar, isSeq, parse, parseDocument, Scalar, stringify, visit, type Node as YNode } from "yaml";
import { fromMarkdown, plainText, toMarkdown, type Inline } from "./inline";
import type { SchemaInfo } from "./schema";

export const FRONT_MATTER = ["_vars", "_doc", "_style", "_tablestyle", "_data", "_export"];
const LIST_KEY = /^_(ul|ol)(_.+)?$/;

export type EditorBlock =
  | { type: "heading"; props: { level: number }; content: Inline[] }
  | { type: "paragraph"; content: Inline[] }
  | { type: "bulletListItem" | "numberedListItem"; content: Inline[]; children: EditorBlock[] }
  | { type: "ym"; props: { key: string; value: string } };

export interface EditorDoc {
  /** Lines before the YAML, e.g. the `# yaml-language-server: $schema=...` modeline */
  preamble: string;
  /** Front matter as YAML text ("" if none) */
  front: string;
  blocks: EditorBlock[];
}

const MAX_LEVEL = 6;

function scalarText(v: unknown): string {
  return v == null ? "" : String(v).replace(/\s+$/, "");
}

function paragraphs(v: unknown): EditorBlock[] {
  const text = scalarText(v);
  if (!text) return [];
  return text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean)
    .map((p) => ({ type: "paragraph", content: fromMarkdown(p) }));
}

function ymBlock(key: string, value: unknown): EditorBlock {
  return { type: "ym", props: { key, value: JSON.stringify(value ?? null) } };
}

function listItems(node: YNode | null, ordered: boolean, schema: SchemaInfo): EditorBlock[] {
  const type = ordered ? "numberedListItem" : "bulletListItem";
  const out: EditorBlock[] = [];
  if (!isSeq(node)) return [ymBlock(ordered ? "_ol" : "_ul", (node as any)?.toJSON?.() ?? null)];
  for (const item of node.items as YNode[]) {
    if (isScalar(item)) {
      out.push({ type, content: fromMarkdown(scalarText(item.value)), children: [] });
      continue;
    }
    // A nested list belongs to the item before it.
    if (isMap(item) && item.items.length === 1 && LIST_KEY.test(String((item.items[0].key as any)?.value))) {
      const key = String((item.items[0].key as any).value);
      const nested = listItems(item.items[0].value as YNode, key.startsWith("_ol"), schema);
      const prev = out[out.length - 1];
      if (prev && prev.type !== "ym" && "children" in prev) prev.children.push(...nested);
      else out.push({ type, content: [], children: nested });
      continue;
    }
    out.push(...nodeToBlocks(item, 1, schema));
  }
  return out;
}

function nodeToBlocks(node: YNode | null | undefined, depth: number, schema: SchemaInfo, front?: Record<string, unknown>): EditorBlock[] {
  if (node == null) return [];
  if (isScalar(node)) return paragraphs(node.value);
  if (isSeq(node)) return (node.items as YNode[]).flatMap((n) => nodeToBlocks(n, depth, schema));
  if (!isMap(node)) return [];
  const out: EditorBlock[] = [];
  for (const pair of node.items) {
    const key = String(isScalar(pair.key) ? pair.key.value : pair.key);
    const value = pair.value as YNode | null;
    if (front && FRONT_MATTER.includes(key)) {
      front[key] = value ? (value as any).toJSON() : null;
      continue;
    }
    const list = LIST_KEY.exec(key);
    if (list) {
      out.push(...listItems(value, list[1] === "ol", schema));
      continue;
    }
    if (key.startsWith("_")) {
      // A known block, or a structural key (_include, _textstyle...) kept as raw YAML.
      out.push(ymBlock(key, value ? (value as any).toJSON() : null));
      continue;
    }
    out.push({ type: "heading", props: { level: Math.min(depth, MAX_LEVEL) }, content: fromMarkdown(key) });
    out.push(...nodeToBlocks(value, depth + 1, schema));
  }
  return out;
}

export function parseYmDocument(text: string, schema: SchemaInfo): EditorDoc {
  const lines = text.split("\n");
  let i = 0;
  while (i < lines.length && /^\s*(#.*)?$/.test(lines[i])) i++;
  const preamble = lines.slice(0, i).filter((l) => l.trim()).join("\n");
  const doc = parseDocument(text);
  if (doc.errors.length) throw new Error(doc.errors[0].message);
  const front: Record<string, unknown> = {};
  const blocks = nodeToBlocks(doc.contents as YNode, 1, schema, front);
  return { preamble, front: Object.keys(front).length ? stringify(front) : "", blocks };
}

// --- saving -------------------------------------------------------------------

type Item = unknown;

/** Line width the YAML is wrapped at, unless the caller gives another. */
export const DEFAULT_LINE_WIDTH = 80;

// Paragraphs and list items, as opposed to strings inside a block's value.
const PROSE = new WeakSet<Scalar>();

function prose(text: string): Scalar {
  const s = new Scalar(text);
  PROSE.add(s);
  return s;
}

/** A `{key: value}` entry, not a YAML node such as a prose Scalar. */
function isEntry(it: unknown): it is Record<string, unknown> {
  return !!it && Object.getPrototypeOf(it) === Object.prototype;
}

function listToYaml(blocks: EditorBlock[]): Item[] {
  const out: Item[] = [];
  for (const b of blocks) {
    if (b.type === "ym") {
      out.push({ [b.props.key]: JSON.parse(b.props.value) });
      continue;
    }
    if (b.type !== "bulletListItem" && b.type !== "numberedListItem") continue;
    out.push(prose(toMarkdown(b.content)));
    if (b.children.length) out.push(...groupLists(b.children));
  }
  return out;
}

/** Runs of list items become `{_ul: [...]}` / `{_ol: [...]}`. */
function groupLists(blocks: EditorBlock[]): Item[] {
  const out: Item[] = [];
  let i = 0;
  while (i < blocks.length) {
    const b = blocks[i];
    if (b.type === "bulletListItem" || b.type === "numberedListItem") {
      const run: EditorBlock[] = [];
      while (i < blocks.length && blocks[i].type === b.type) run.push(blocks[i++]);
      out.push({ [b.type === "bulletListItem" ? "_ul" : "_ol"]: listToYaml(run) });
      continue;
    }
    if (b.type === "paragraph") {
      const text = toMarkdown(b.content);
      if (text.trim()) out.push(prose(text));
    } else if (b.type === "ym") out.push({ [b.props.key]: JSON.parse(b.props.value) });
    i++;
  }
  return out;
}

interface Section {
  level: number;
  items: Item[];
}

function sectionValue(items: Item[]): Item {
  return items.length ? items : null;
}

/** Builds the document's YAML value from flat blocks, nesting by heading level. */
export function blocksToValue(blocks: EditorBlock[], front: Record<string, unknown> = {}): Item {
  const root: Section = { level: 0, items: [] };
  const stack: Section[] = [root];
  let pending: EditorBlock[] = [];
  const flush = () => {
    stack[stack.length - 1].items.push(...groupLists(pending));
    pending = [];
  };
  for (const b of blocks) {
    if (b.type !== "heading") {
      pending.push(b);
      continue;
    }
    flush();
    while (stack.length > 1 && stack[stack.length - 1].level >= b.props.level) stack.pop();
    const section: Section = { level: b.props.level, items: [] };
    const title = plainText(b.content) ? toMarkdown(b.content) : "Untitled";
    stack[stack.length - 1].items.push({ [title]: section.items });
    stack.push(section);
  }
  flush();
  // Empty sections are null in YAML (`Heading:`), not [].
  const nullify = (items: Item[]): Item[] =>
    items.map((it) => {
      if (isEntry(it)) {
        const [[k, v]] = Object.entries(it);
        if (Array.isArray(v) && !k.startsWith("_")) return { [k]: sectionValue(nullify(v)) };
      }
      return it;
    });
  const items = nullify(root.items);

  // The usual shape: a mapping of front matter and top-level sections, when every
  // top-level item is a section and their titles are unique (YAML keys must be).
  const keys = items.map((it) => (isEntry(it) ? Object.keys(it)[0] : null));
  const allSections = keys.every((k) => k && !k.startsWith("_"));
  if (allSections && new Set(keys).size === keys.length) {
    // A Map keeps key order: a plain object moves integer-like keys ("2024") first.
    return new Map<string, unknown>([
      ...Object.entries(front),
      ...(items as object[]).map((it) => Object.entries(it)[0] as [string, unknown]),
    ]);
  }
  return Object.keys(front).length ? [front, ...items] : items;
}

/**
 * The column a scalar's text starts at, from its ancestors, as the YAML is laid
 * out here: a sequence under a key is indented 2 and adds "- ".
 */
function indentOf(path: readonly unknown[], key: unknown): number {
  let indent = 0;
  let parent: unknown = null;
  for (const node of path) {
    if (isSeq(node)) indent += (isMap(parent) ? 2 : 0) + 2;
    else if (isMap(node) && parent && !isSeq(parent)) indent += 2;
    if (isSeq(node) || isMap(node)) parent = node;
  }
  const pair = path[path.length - 1] as any;
  if (key === "value" && pair?.key != null) indent += String(isScalar(pair.key) ? pair.key.value : pair.key).length + 2;
  return indent;
}

/**
 * How each string is written, so a file stays easy to edit by hand:
 *   - code and other text with line breaks: `|`, exactly as typed
 *   - prose that would otherwise be quoted or run past the width: `>` (paragraphs
 *     and list items, whose trailing newline ymprint ignores) or `>-` (inside a
 *     block's value, where a trailing newline would become part of the value)
 *   - anything else: plain. Text that is quoted only because it reads as a
 *     number, boolean or null ("12.01", "yes") stays quoted: it isn't prose.
 */
function styleStrings(body: Document, lineWidth: number) {
  visit(body, {
    Scalar(key, node, path) {
      if (key === "key" || typeof node.value !== "string") return;
      const text = node.value;
      if (text.includes("\n")) {
        node.type = Scalar.BLOCK_LITERAL;
        return;
      }
      if (!text || text !== text.trim()) return;
      let readsAs: unknown = text;
      try {
        readsAs = parse(text);
      } catch {
        /* not valid as plain YAML: needs quoting, so it's folded below */
      }
      // "12.01", "yes", "null", a date: quoted for their type, not because of their text.
      if (readsAs === null || ["number", "boolean", "bigint"].includes(typeof readsAs) || readsAs instanceof Date) return;
      const quoted = /^["']/.test(stringify(text, { lineWidth: 0 }));
      const tooLong = indentOf(path, key) + text.length > lineWidth;
      if (!quoted && !tooLong) {
        node.type = Scalar.PLAIN;
        return;
      }
      node.type = Scalar.BLOCK_FOLDED;
      if (PROSE.has(node)) node.value = text + "\n";
    },
  });
}

export function serializeYmDocument(doc: EditorDoc, opts: { lineWidth?: number } = {}): string {
  const lineWidth = opts.lineWidth ?? DEFAULT_LINE_WIDTH;
  const front = doc.front.trim() ? (parseDocument(doc.front).toJSON() ?? {}) : {};
  const value = blocksToValue(doc.blocks, front);
  const body = new Document(value);
  styleStrings(body, lineWidth);
  const text = body.toString({ lineWidth, minContentWidth: 20 });
  return (doc.preamble ? doc.preamble + "\n" : "") + text;
}
