import {
  BlockNoteSchema,
  defaultBlockSpecs,
  defaultStyleSpecs,
  filterSuggestionItems,
  insertOrUpdateBlockForSlashMenu,
  type PartialBlock,
} from "@blocknote/core";
import { BlockNoteView } from "@blocknote/mantine";
import {
  SuggestionMenuController,
  useCreateBlockNote,
  type DefaultReactSuggestionItem,
} from "@blocknote/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readSchema, starterValue, type SchemaInfo } from "../core/schema";
import { DEFAULT_LINE_WIDTH, parseYmDocument, serializeYmDocument, type EditorBlock, type EditorDoc } from "../core/yamlDoc";
import { availableAt, complete } from "../core/vars";
import { baseName } from "../core/paths";
import { focusMain, focusMainSoon, focusFirst, setLeaveEditor } from "./blockui/focus";
import { BlockInspector } from "./blockui/Inspector";
import { BLOCK_UIS, setBlockUi, setEnv as setEnvStore, useEnv as useEnvStore, type BlockUi } from "./store";
import type { Host, RenderResult, VarReport } from "../host/host";
import { getEnv, setEnv, useEnv } from "./store";
import { Inspector } from "./vars/Inspector";
import { VarHover } from "./vars/VarHover";
import { VarsEditor } from "./vars/VarsEditor";
import { classifyPaste, type PasteChoice } from "../core/paste";
import { PasteToast, readClipboard, type PasteState } from "./paste/smartPaste";
import { blockDiff, yamlProblems, type Problem } from "../core/sync";
import { YamlPane } from "./yaml/YamlPane";
import type { VarsMessage } from "./vars/VarsWindow";
import { ymBlock } from "./YmBlock";

/** Only what a ymprint document can hold: no tables, media, colours or underline. */
const schema = BlockNoteSchema.create({
  blockSpecs: {
    paragraph: defaultBlockSpecs.paragraph,
    heading: defaultBlockSpecs.heading,
    bulletListItem: defaultBlockSpecs.bulletListItem,
    numberedListItem: defaultBlockSpecs.numberedListItem,
    ym: ymBlock(),
  },
  styleSpecs: { bold: defaultStyleSpecs.bold, italic: defaultStyleSpecs.italic, code: defaultStyleSpecs.code },
});
type Editor = typeof schema.BlockNoteEditor;

// --- editor blocks <-> the document model ------------------------------------------

function toEditor(blocks: EditorBlock[]): PartialBlock<any, any, any>[] {
  return blocks.map((b) =>
    (b.type === "bulletListItem" || b.type === "numberedListItem" ? { ...b, children: toEditor(b.children) } : b) as any,
  );
}

function fromEditor(blocks: any[]): EditorBlock[] {
  const out: EditorBlock[] = [];
  for (const b of blocks) {
    const content = (b.content ?? []).map((c: any) =>
      c.type === "link" ? { type: "link", href: c.href, content: c.content.map(styled) } : styled(c),
    );
    switch (b.type) {
      case "heading":
        out.push({ type: "heading", props: { level: b.props.level }, content });
        break;
      case "paragraph":
        out.push({ type: "paragraph", content });
        break;
      case "bulletListItem":
      case "numberedListItem":
        out.push({ type: b.type, content, children: fromEditor(b.children ?? []) });
        continue;
      case "ym":
        out.push({ type: "ym", props: { key: b.props.key, value: b.props.value } });
        break;
    }
    // Children of a non-list block (an indented paragraph) are kept, flattened after it.
    if (b.children?.length) out.push(...fromEditor(b.children));
  }
  return out;
}

function styled(c: any) {
  const styles: any = {};
  for (const k of ["bold", "italic", "code"]) if (c.styles?.[k]) styles[k] = true;
  return { type: "text" as const, text: c.text, styles };
}

// --- slash menu: one item per block in the schema --------------------------------------

function slashItems(editor: Editor, info: SchemaInfo | null): DefaultReactSuggestionItem[] {
  const text: DefaultReactSuggestionItem[] = [
    ...[1, 2, 3, 4].map((level) => ({
      title: `Heading ${level}`,
      subtext: level === 1 ? "A top-level section" : `A section ${level} levels deep`,
      aliases: ["h" + level, "section", "heading"],
      group: "Text",
      onItemClick: () => insertOrUpdateBlockForSlashMenu(editor, { type: "heading", props: { level: level as any } }),
    })),
    { title: "Paragraph", subtext: "Plain text", aliases: ["p", "text"], group: "Text",
      onItemClick: () => insertOrUpdateBlockForSlashMenu(editor, { type: "paragraph" }) },
    { title: "Bullet list", subtext: "_ul", aliases: ["ul", "_ul", "list"], group: "Text",
      onItemClick: () => insertOrUpdateBlockForSlashMenu(editor, { type: "bulletListItem" }) },
    { title: "Numbered list", subtext: "_ol", aliases: ["ol", "_ol", "list"], group: "Text",
      onItemClick: () => insertOrUpdateBlockForSlashMenu(editor, { type: "numberedListItem" }) },
  ];
  const blocks = (info?.blocks ?? []).map<DefaultReactSuggestionItem>((spec) => ({
    title: spec.title,
    subtext: spec.description,
    badge: spec.code,
    aliases: [spec.code, spec.code.slice(1)],
    group: `${info!.appName} blocks`,
    onItemClick: () => {
      const block = insertOrUpdateBlockForSlashMenu(editor, {
        type: "ym",
        props: { key: spec.code, value: JSON.stringify(starterValue(spec)) },
      });
      // Straight into the new block's main field (its source): no mouse needed.
      focusMainSoon(block.id);
    },
  }));
  return [...text, ...blocks];
}

// --- images from the clipboard or dropped files --------------------------------------

async function insertImages(editor: Editor, host: Host, docPath: string, files: File[], afterId?: string) {
  const ref = afterId ?? editor.getTextCursorPosition().block.id;
  let last = ref;
  for (const file of files) {
    const { source } = await host.saveImage(docPath, file, file.name && file.name !== "image.png" ? file.name : undefined);
    const [inserted] = editor.insertBlocks(
      [{ type: "ym", props: { key: "_img", value: JSON.stringify({ source }) } }],
      last,
      "after",
    );
    last = inserted.id;
  }
  setEnv({ assetsVersion: getEnv().assetsVersion + 1 });
  // An empty paragraph the image was pasted into is not kept.
  const at = editor.getBlock(ref);
  if (at?.type === "paragraph" && !(at.content as any[])?.length) editor.removeBlocks([ref]);
}

function imageFiles(list: DataTransfer | null): File[] {
  return Array.from(list?.files ?? []).filter((f) => f.type.startsWith("image/"));
}

// --- the app ----------------------------------------------------------------------------

/** The YAML wrap width: a setting for now, remembered in this browser or app. */
function storedLineWidth(): number {
  try {
    const n = Number(localStorage.getItem("ym.lineWidth"));
    return n >= 20 && n <= 400 ? n : DEFAULT_LINE_WIDTH;
  } catch {
    return DEFAULT_LINE_WIDTH;
  }
}

export function App({ host }: { host: Host }) {
  const [docPath, setDocPath] = useState<string | null>(null);
  const [info, setInfo] = useState<SchemaInfo | null>(null);
  const [schemaFrom, setSchemaFrom] = useState("");
  const [doc, setDoc] = useState<Omit<EditorDoc, "blocks"> | null>(null);
  const [yaml, setYaml] = useState("");
  const [savedYaml, setSavedYaml] = useState("");
  const [status, setStatus] = useState("Opening…");
  const [panel, setPanel] = useState<"yaml" | "pdf" | "vars" | "block" | "settings">("yaml");
  const { blockUi } = useEnvStore();
  const { vars } = useEnv();
  const [varsBusy, setVarsBusy] = useState(false);
  const [varsError, setVarsError] = useState<string | null>(null);
  const [cursorId, setCursorId] = useState<string | null>(null);
  const afterBlock = useRef(new Map<string, Set<string>>());
  const [lineWidth, setLineWidth] = useState(storedLineWidth);
  const widthRef = useRef(lineWidth);
  widthRef.current = lineWidth;
  const [render, setRender] = useState<RenderResult | null>(null);
  const [rendering, setRendering] = useState(false);
  const editor = useCreateBlockNote({
    schema,
    pasteHandler: ({ event, defaultPasteHandler }) => {
      const files = imageFiles(event.clipboardData);
      const { host: h, docPath: d } = getEnv();
      if (files.length && h && d) {
        event.preventDefault();
        insertImages(editor, h, d, files).catch((e) => setStatus(String(e.message)));
        return true;
      }
      // Paste anything: tables, code, ymprint YAML and image URLs become blocks.
      const { schema: si } = getEnv();
      const clip = event.clipboardData && readClipboard(event.clipboardData);
      const guess = clip && si ? classifyPaste(clip, si) : null;
      if (!guess) return defaultPasteHandler();
      event.preventDefault();
      smartPasteRef.current(guess, clip!.text);
      return true;
    },
  });

  // --- paste anything ---------------------------------------------------------------
  const [pasted, setPasted] = useState<PasteState | null>(null);
  /** Blocks for a choice; plain text is its lines as paragraphs, as ymprint reads them. */
  const blocksFor = (c: PasteChoice, text: string): any[] =>
    c.kind === "text"
      ? text.replace(/\r\n?/g, "\n").split("\n").filter((l) => l.trim()).map((l) => ({ type: "paragraph", content: l }))
      : toEditor(c.blocks);
  /** Puts blocks after the cursor's block, or in place of it when it is an empty paragraph. */
  const place = (blocks: any[], replace?: string[]) => {
    if (replace?.length) return editor.replaceBlocks(replace, blocks).insertedBlocks.map((b) => b.id);
    const at = editor.getTextCursorPosition().block;
    const empty = at.type === "paragraph" && !(at.content as any[])?.length;
    const ids = empty ? editor.replaceBlocks([at.id], blocks).insertedBlocks.map((b) => b.id)
      : editor.insertBlocks(blocks, at.id, "after").map((b) => b.id);
    return ids;
  };
  const smartPasteRef = useRef<(g: ReturnType<typeof classifyPaste> & {}, text: string) => void>(() => {});
  smartPasteRef.current = async (guess, text) => {
    const { host: h, docPath: d } = getEnv();
    if (guess.url) {
      if (!h || !d) return;
      setStatus("Downloading the image…");
      try {
        const { source } = await h.saveImageFromUrl(d, guess.url);
        guess.choices[0].blocks = [{ type: "ym", props: { key: "_img", value: JSON.stringify({ source }) } } as any];
        setEnv({ assetsVersion: getEnv().assetsVersion + 1 });
        setStatus(`Saved ${source}`);
      } catch (e: any) {
        setStatus(String(e.message));
        guess.choices.shift(); // only plain text is left
      }
    }
    const ids = place(blocksFor(guess.choices[0], text));
    setPasted({ choices: guess.choices, chosen: 0, ids, text });
  };
  const choosePaste = (i: number) => {
    if (!pasted) return;
    const ids = place(blocksFor(pasted.choices[i], pasted.text), pasted.ids);
    setPasted({ ...pasted, chosen: i, ids });
  };

  const load = useCallback(
    async (path: string) => {
      setStatus("Opening…");
      const [{ text, path: abs }, sch] = await Promise.all([host.openDocument(path), host.loadSchema(path)]);
      const si = readSchema(sch.schema);
      const parsed = parseYmDocument(text, si);
      setInfo(si);
      setSchemaFrom(sch.from);
      setDocPath(abs);
      setEnv({ schema: si, host, docPath: abs });
      setDoc({ preamble: parsed.preamble, front: parsed.front });
      editor.replaceBlocks(editor.document, toEditor(parsed.blocks.length ? parsed.blocks : [{ type: "paragraph", content: [] }]) as any);
      const normalized = serializeYmDocument(parsed, { lineWidth: widthRef.current });
      setYaml(normalized);
      setSavedYaml(text === normalized ? text : "\u0000"); // a reformatted file counts as unsaved
      setStatus(`${si.blocks.length} blocks from ${baseName(sch.from)}`);
      setEnv({ vars: null });
      scheduleInspect(0);
    },
    [editor, host], // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    window.ymBridge?.onMenu(async (action) => {
      if (action === "open") {
        const p = await host.pickDocument();
        if (p) load(p);
      }
    });
  }, [host, load]);

  useEffect(() => {
    setEnv({ host });
    host.initialDocument().then((p) => (p ? load(p) : setStatus("Open a document to start"))).catch((e) => setStatus(String(e.message)));
  }, [host, load]);

  const current = useCallback(() => {
    if (!doc) return "";
    return serializeYmDocument({ ...doc, blocks: fromEditor(editor.document) }, { lineWidth });
  }, [doc, editor, lineWidth]);

  // --- variables ------------------------------------------------------------------

  /** Which names each ym block can use, and which exist after it, from a report. */
  const indexAvailability = useCallback((report: VarReport | null) => {
    const before = new Map<string, Set<string>>();
    const after = new Map<string, Set<string>>();
    if (report) {
      const seen: Record<string, number> = {};
      const walk = (blocks: any[]) => {
        for (const b of blocks) {
          if (b.type === "ym") {
            const key = b.props.key;
            const nth = (seen[key] = (seen[key] ?? -1) + 1);
            const avail = availableAt(report, key, nth);
            if (avail) {
              before.set(b.id, avail);
              const run = report.blocks.filter((r) => r.key === key && !r.include)[nth];
              after.set(b.id, new Set([...avail, ...(run?.defined ?? [])]));
            }
          }
          walk(b.children ?? []);
        }
      };
      walk(editor.document);
    }
    afterBlock.current = after;
    setEnv({ availableByBlock: before });
  }, [editor]);

  // Inspection renders the unsaved text, so it runs a moment after typing stops.
  const inspectSeq = useRef(0);
  const inspectTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inspect = useCallback(async () => {
    const { host: h, docPath: d } = getEnv();
    if (!h || !d) return;
    const seq = ++inspectSeq.current;
    setVarsBusy(true);
    try {
      const report = await h.inspectVars(d, currentRef.current());
      if (seq !== inspectSeq.current) return;
      setEnv({ vars: report });
      indexAvailability(report);
      setVarsError(report.error);
    } catch (e: any) {
      if (seq === inspectSeq.current) setVarsError(String(e.message));
    } finally {
      if (seq === inspectSeq.current) setVarsBusy(false);
    }
  }, [indexAvailability]);
  const scheduleInspect = (ms = 1500) => {
    clearTimeout(inspectTimer.current);
    inspectTimer.current = setTimeout(() => inspect(), ms);
  };
  const currentRef = useRef(current);
  currentRef.current = current;

  // The names a `{{ }}` or `$var` at the cursor can use.
  /** The names that exist at a block: those after the last ym block above it. */
  const namesAt = useCallback((blockId: string | null): Set<string> | null => {
    const report = getEnv().vars;
    if (!report) return null;
    const base = new Set(report.vars.filter((v) => ["_vars", "_data", "ym"].includes(v.source ?? "")).map((v) => v.name));
    if (!blockId) return base;
    const own = getEnv().availableByBlock.get(blockId);
    if (own) return own;
    let last: Set<string> | null = null;
    const walk = (blocks: any[]): boolean => {
      for (const b of blocks) {
        if (b.id === blockId) return true;
        if (b.type === "ym" && afterBlock.current.has(b.id)) last = afterBlock.current.get(b.id)!;
        if (walk(b.children ?? [])) return true;
      }
      return false;
    };
    walk(editor.document);
    return last ?? base;
  }, [editor]);
  const atCursor = useMemo(() => (vars ? namesAt(cursorId) : null), [vars, cursorId, namesAt]);

  const insertVar = (path: string) => {
    editor.focus();
    editor.insertInlineContent(`{{ ${path} }}`);
  };

  const applyFront = (front: string) => {
    if (!doc) return;
    const next = { ...doc, front };
    setDoc(next);
    setYaml(serializeYmDocument({ ...next, blocks: fromEditor(editor.document) }, { lineWidth }));
    scheduleInspect();
  };

  // The `_vars` editor in its own window, talking to this one with postMessage.
  const popup = useRef<Window | null>(null);
  const sendState = () => {
    if (!popup.current || popup.current.closed || !doc || !docPath) return;
    popup.current.postMessage({ type: "vars:state", front: doc.front, vars: getEnv().vars, doc: docPath } satisfies VarsMessage, "*");
  };
  const popOut = () => {
    popup.current = window.open("?view=vars", "ym-vars", "width=640,height=760");
  };
  useEffect(() => {
    const onMessage = (e: MessageEvent<VarsMessage>) => {
      if (!popup.current || e.source !== popup.current) return;
      if (e.data?.type === "vars:hello") sendState();
      if (e.data?.type === "vars:front") applyFront(e.data.front);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  });
  useEffect(sendState, [doc?.front, vars, docPath]); // eslint-disable-line react-hooks/exhaustive-deps

  const varItems = useMemo(
    () => (q: string) => {
      const report = getEnv().vars;
      if (!report) return Promise.resolve([] as DefaultReactSuggestionItem[]);
      return Promise.resolve(
        complete(report.vars, q.trim(), atCursor ?? undefined, "").slice(0, 30).map((c) => ({
          title: c.label,
          subtext: c.detail,
          group: "Variables",
          onItemClick: () => editor.insertInlineContent(`{{ ${c.insert} }}`),
        })),
      );
    },
    [editor, atCursor],
  );

  // --- raw YAML, back to the blocks ------------------------------------------------
  const [problems, setProblems] = useState<Problem[]>([]);
  const [yamlNote, setYamlNote] = useState<string | null>(null);
  const yamlTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flash = (ids: string[]) =>
    requestAnimationFrame(() => ids.forEach((id) => {
      const el = document.querySelector(`.page [data-id="${id}"]`);
      if (!el) return;
      el.classList.remove("flash");
      void (el as HTMLElement).offsetWidth; // restart the animation
      el.classList.add("flash");
    }));
  const applyYaml = (text: string) => {
    const si = getEnv().schema;
    if (!si || !doc) return;
    const found = yamlProblems(text);
    setProblems(found);
    if (found.length) {
      setYamlNote(`Line ${found[0].line}: ${found[0].message}. The blocks keep the last YAML that parsed.`);
      return;
    }
    let parsed: EditorDoc;
    try {
      parsed = parseYmDocument(text, si);
    } catch (e: any) {
      setYamlNote(String(e.message).split("\n")[0]);
      return;
    }
    setYamlNote(null);
    if (parsed.front !== doc.front || parsed.preamble !== doc.preamble) {
      setDoc({ preamble: parsed.preamble, front: parsed.front });
      scheduleInspect(); // `_vars` and `_data` changed: the values must be recomputed
    }
    const next = parsed.blocks.length ? parsed.blocks : [{ type: "paragraph", content: [] } as EditorBlock];
    const patch = blockDiff(fromEditor(editor.document), next);
    if (!patch) return;
    const ids = editor.document.map((b) => b.id);
    const insert = toEditor(patch.insert);
    let made: string[] = [];
    if (patch.remove) {
      made = editor.replaceBlocks(ids.slice(patch.start, patch.start + patch.remove), insert as any).insertedBlocks.map((b) => b.id);
    } else if (insert.length) {
      made = (patch.start < ids.length
        ? editor.insertBlocks(insert as any, ids[patch.start], "before")
        : editor.insertBlocks(insert as any, ids[ids.length - 1], "after")).map((b) => b.id);
    }
    flash(made);
    scheduleInspect();
  };
  const pendingYaml = useRef<string | null>(null);
  const onYamlEdit = (text: string) => {
    pendingYaml.current = text;
    clearTimeout(yamlTimer.current);
    yamlTimer.current = setTimeout(() => { pendingYaml.current = null; applyYaml(text); }, 350);
  };
  const onYamlBlur = () => {
    // Apply what's pending, then (once React has the new state) show the YAML as it will be saved.
    clearTimeout(yamlTimer.current);
    const text = pendingYaml.current;
    pendingYaml.current = null;
    if (text !== null) applyYaml(text);
    setTimeout(() => { if (!yamlProblems(text ?? "").length) setYaml(currentRef.current()); }, 40);
  };

  // A new width rewraps the YAML view at once; the file changes on the next save.
  useEffect(() => {
    if (doc) setYaml(current());
  }, [lineWidth]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useCallback(async () => {
    if (!docPath) return "";
    const text = current();
    await host.saveDocument(docPath, text);
    setSavedYaml(text);
    setYaml(text);
    setStatus(`Saved ${new Date().toLocaleTimeString()}`);
    return text;
  }, [current, docPath, host]);

  const renderPdf = useCallback(async () => {
    if (!docPath) return;
    setRendering(true);
    setPanel("pdf");
    try {
      await save();
      const r = await host.renderPdf(docPath);
      setRender(r);
      setStatus(r.ok ? `Rendered in ${r.ms < 1000 ? `${r.ms} ms` : `${(r.ms / 1000).toFixed(1)} s`}` : "Render failed");
    } finally {
      setRendering(false);
    }
  }, [docPath, host, save]);

  // Concept C: Ctrl . in a block opens the Block panel and moves there.
  const inspectorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onInspect = () => {
      setPanel("block");
      const tryFocus = (n: number) => { if (!focusFirst(inspectorRef.current) && n > 0) requestAnimationFrame(() => tryFocus(n - 1)); };
      requestAnimationFrame(() => tryFocus(10));
    };
    window.addEventListener("ym:inspect", onInspect);
    return () => window.removeEventListener("ym:inspect", onInspect);
  }, []);
  useEffect(() => {
    if (blockUi !== "inspector" && panel === "block") setPanel("yaml");
  }, [blockUi, panel]);

  // Enter on a block selected in the document (arrowed onto) goes into its main field.
  useEffect(() => {
    setLeaveEditor(editor as any);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const target = e.target as HTMLElement;
      if (!target.closest?.(".bn-editor") || target.closest(".ym-card")) return;
      const sel = (editor as any).prosemirrorView?.state.selection;
      const node = sel?.node;
      if (!node) return;
      const id = node.attrs?.id ?? editor.getTextCursorPosition().block.id;
      const block = editor.getBlock(id);
      if (block?.type !== "ym") return;
      e.preventDefault();
      e.stopPropagation();
      focusMain(block.id);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [editor]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        save();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        renderPdf();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save, renderPdf]);

  // Dropped image files: saved to _graphics/ and placed after the block under the pointer.
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const over = (e: DragEvent) => {
      if (Array.from(e.dataTransfer?.items ?? []).some((i) => i.kind === "file")) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      const files = imageFiles(e.dataTransfer);
      const { host: h, docPath: d } = getEnv();
      if (!files.length || !h || !d) return;
      e.preventDefault();
      e.stopPropagation();
      const target = (e.target as HTMLElement).closest("[data-id]")?.getAttribute("data-id") ?? undefined;
      insertImages(editor, h, d, files, target).catch((err) => setStatus(String(err.message)));
    };
    el.addEventListener("dragover", over, true);
    el.addEventListener("drop", drop, true);
    return () => {
      el.removeEventListener("dragover", over, true);
      el.removeEventListener("drop", drop, true);
    };
  }, [editor]);

  const dirty = yaml !== savedYaml;
  const items = useMemo(() => (q: string) => Promise.resolve(filterSuggestionItems(slashItems(editor, info), q)), [editor, info]);
  const name = (docPath ? baseName(docPath) : "No document");

  return (
    <div className="shell">
      <header className="bar">
        <div className="doc">
          <span className="name">{name}</span>
          <span className={dirty ? "dot on" : "dot"} title={dirty ? "Unsaved changes" : "Saved"} />
          <span className="status">{status}</span>
        </div>
        <div className="actions">
          <label className="concept" title="Block UI concepts under review: how a block's less-used fields are reached (Ctrl .)">
            Block UI
            <select value={blockUi} onChange={(e) => setBlockUi(e.target.value as BlockUi)}>
              {BLOCK_UIS.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <button onClick={async () => { const p = await host.pickDocument(); if (p) load(p); }}>Open</button>
          <button onClick={save} disabled={!docPath}>Save <kbd>Ctrl S</kbd></button>
          <button className="primary" onClick={renderPdf} disabled={!docPath || rendering}>
            {rendering ? "Rendering…" : "Render PDF"} <kbd>Ctrl ↵</kbd>
          </button>
        </div>
      </header>
      <main className="split">
        <section className="page" ref={wrap}>
          {pasted && <PasteToast state={pasted} onChoose={choosePaste} onClose={() => setPasted(null)} />}
          <VarHover container={wrap} namesAt={namesAt} />
          <BlockNoteView editor={editor} slashMenu={false} theme="light"
            onChange={() => { setYaml(current()); indexAvailability(getEnv().vars); scheduleInspect(); }}
            onSelectionChange={() => {
              const b = editor.getTextCursorPosition().block;
              setCursorId(b.id);
              if (b.type === "ym") setEnvStore({ activeBlock: b.id });
            }}>
            <SuggestionMenuController triggerCharacter="/" getItems={items} />
            <SuggestionMenuController triggerCharacter="{{" getItems={varItems} />
          </BlockNoteView>
        </section>
        <aside className="side">
          <nav className="tabs">
            {(["yaml", "pdf", "vars", ...(blockUi === "inspector" ? ["block" as const] : []), "settings"] as const).map((p) => (
              <button key={p} className={panel === p ? "on" : ""} onClick={() => setPanel(p)}>
                {{ yaml: "YAML", pdf: "PDF", vars: "Variables", block: "Block", settings: "Front matter" }[p]}
              </button>
            ))}
            {panel === "yaml" && (
              <label className="wrapat" title="The column YAML lines wrap at. Long prose is folded with > to fit.">
                Wrap at
                <input type="number" min={20} max={400} step={4} value={lineWidth}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    if (n >= 20 && n <= 400) {
                      setLineWidth(n);
                      try { localStorage.setItem("ym.lineWidth", String(n)); } catch { /* not kept */ }
                    }
                  }} />
              </label>
            )}
          </nav>
          {panel === "yaml" && (
            <div className="yaml-wrap">
              <YamlPane value={yaml} onEdit={onYamlEdit} onBlur={onYamlBlur} problems={problems} />
              {yamlNote && <p className="yaml-note" role="alert">{yamlNote}</p>}
              <pre className="yaml-text" data-testid="yaml" aria-hidden>{yaml}</pre>
            </div>
          )}
          {panel === "pdf" && <PdfPanel render={render} rendering={rendering} />}
          {panel === "block" && (
            <div className="block-panel" ref={inspectorRef}>
              <BlockInspector
                getBlock={(id) => editor.getBlock(id) as any}
                update={(id, v) => { const b = editor.getBlock(id); if (b) editor.updateBlock(b, { props: { value: JSON.stringify(v ?? null) } as any }); }} />
            </div>
          )}
          {panel === "vars" && doc && (
            <div className="vars-panel">
              <div className="vp-status">
                <span className={varsBusy ? "busy" : ""}>
                  {varsBusy ? "Running the document…" : vars ? `${vars.vars.filter((v) => v.type !== "module").length} variables` : "Not inspected yet"}
                </span>
                <button onClick={() => inspect()} disabled={varsBusy}>Refresh</button>
              </div>
              {varsError && <p className="ym-error vp-error">Stopped at an error, so later variables may be missing: {varsError}</p>}
              <VarsEditor front={doc.front} vars={vars} onChange={applyFront} onPopOut={popOut} />
              <h3 className="vp-h">All variables</h3>
              <Inspector atCursor={atCursor} onInsert={insertVar} />
            </div>
          )}
          {panel === "settings" && doc && (
            <div className="front">
              <p>Front matter (<code>_doc</code>, <code>_vars</code>, <code>_style</code>…) is kept as YAML. Schema: <code>{schemaFrom}</code></p>
              <textarea className="mono" value={doc.front} rows={18}
                onChange={(e) => applyFront(e.target.value)} />
            </div>
          )}
        </aside>
      </main>
    </div>
  );
}

function PdfPanel({ render, rendering }: { render: RenderResult | null; rendering: boolean }) {
  if (!render) return <p className="hint">{rendering ? "Rendering…" : "Render the PDF to preview it here."}</p>;
  if (!render.ok) return <pre className="log">{render.log}</pre>;
  return (
    <div className={rendering ? "pages busy" : "pages"}>
      {render.pageUrls?.length
        ? render.pageUrls.map((u) => <img key={u} src={u} alt="PDF page" />)
        : <iframe title="PDF" src={render.pdfUrl} />}
    </div>
  );
}
