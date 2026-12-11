/**
 * The value of a `{{ … }}` in prose, shown when the pointer rests on it, from
 * the last inspection. It also says when a name only exists further down the
 * document (ymprint would fail on it here) or doesn't exist at all.
 */
import { useEffect, useState, type RefObject } from "react";
import { pathsIn, resolvePath, templateAt } from "../../core/vars";
import type { VarInfo } from "../../host/host";
import { getEnv } from "../store";

interface Item {
  path: string;
  info?: VarInfo;
  /** Defined somewhere, but not yet at this block */
  later?: boolean;
}

interface Shown {
  x: number;
  y: number;
  expr: string;
  items: Item[];
  /** The template's text range, so moving within it doesn't re-render */
  key: string;
}

/** The character offset of a point within 'root's text, or null. */
function offsetAt(root: Element, x: number, y: number): number | null {
  const doc = document as any;
  let node: Node | null = null;
  let off = 0;
  if (doc.caretPositionFromPoint) {
    const pos = doc.caretPositionFromPoint(x, y);
    if (pos) { node = pos.offsetNode; off = pos.offset; }
  } else if (doc.caretRangeFromPoint) {
    const r = doc.caretRangeFromPoint(x, y);
    if (r) { node = r.startContainer; off = r.startOffset; }
  }
  if (!node || !root.contains(node)) return null;
  const r = document.createRange();
  r.setStart(root, 0);
  r.setEnd(node, off);
  return r.toString().length;
}

/** The client rectangle of characters [start, end) of 'root's text. */
function rectOf(root: Element, start: number, end: number): DOMRect | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let pos = 0;
  let began = false;
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const len = n.textContent!.length;
    if (!began && start <= pos + len) { range.setStart(n, start - pos); began = true; }
    if (began && end <= pos + len) { range.setEnd(n, end - pos); return range.getBoundingClientRect(); }
    pos += len;
  }
  return null;
}

export function VarHover({ container, namesAt }: { container: RefObject<HTMLElement | null>; namesAt: (blockId: string | null) => Set<string> | null }) {
  const [shown, setShown] = useState<Shown | null>(null);

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastKey = "";
    const hide = () => { clearTimeout(timer); lastKey = ""; setShown(null); };
    const move = (e: MouseEvent) => {
      const report = getEnv().vars;
      const inline = (e.target as Element).closest?.(".bn-inline-content");
      if (!report || !inline) return hide();
      const off = offsetAt(inline, e.clientX, e.clientY);
      const text = inline.textContent ?? "";
      const t = off === null ? null : templateAt(text, off);
      if (!t) return hide();
      const blockId = inline.closest("[data-id]")?.getAttribute("data-id") ?? null;
      const key = `${blockId}:${t.start}:${text.length}`;
      if (key === lastKey) return;
      lastKey = key;
      clearTimeout(timer);
      // A short rest, so sweeping across a paragraph doesn't flicker tooltips.
      timer = setTimeout(() => {
        const rect = rectOf(inline, t.start, t.end);
        if (!rect) return;
        const here = namesAt(blockId);
        const items = pathsIn(t.expr).map((path): Item => {
          const info = resolvePath(report.vars, path);
          const name = path.split(/[.[]/)[0];
          return { path, info, later: !!info && !!here && !here.has(name) };
        });
        setShown({ x: rect.left, y: rect.bottom + 6, expr: t.expr, items, key });
      }, 250);
    };
    el.addEventListener("mousemove", move);
    el.addEventListener("mouseleave", hide);
    window.addEventListener("keydown", hide);
    window.addEventListener("scroll", hide, true);
    return () => {
      clearTimeout(timer);
      el.removeEventListener("mousemove", move);
      el.removeEventListener("mouseleave", hide);
      window.removeEventListener("keydown", hide);
      window.removeEventListener("scroll", hide, true);
    };
  }, [container, namesAt]);

  if (!shown) return null;
  const single = shown.items.length === 1 && shown.items[0].path === shown.expr;
  return (
    <div className="var-hover" role="tooltip" style={{ left: Math.min(shown.x, innerWidth - 380), top: shown.y }}>
      {!single && <div className="vh-expr"><code>{`{{ ${shown.expr} }}`}</code></div>}
      {shown.items.length === 0 && <div className="vh-note">No variables in this expression.</div>}
      {shown.items.map((it) => (
        <div key={it.path} className="vh-row">
          <code className="vh-name">{it.path}</code>
          {it.info ? (
            <>
              <span className="vh-val">{it.info.length !== undefined && it.info.json === undefined ? `${it.info.type} (${it.info.length})` : it.info.repr}</span>
              <span className="vh-meta">{it.info.type}{it.info.source && it.info.source !== "_vars" ? ` · ${it.info.source}` : ""}</span>
              {it.later && <div className="vh-warn">Not defined yet at this point: it's made further down by {it.info.source}.</div>}
            </>
          ) : (
            <span className="vh-warn">Not defined when the document last ran.</span>
          )}
        </div>
      ))}
    </div>
  );
}
