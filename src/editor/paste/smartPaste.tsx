/**
 * Reading the clipboard for "paste anything", and the chooser shown after a
 * smart paste: the blocks it made can be swapped for any of the alternatives
 * (another block kind, or the plain text) in place.
 */
import { useEffect } from "react";
import type { ClipboardInfo, PasteChoice } from "../../core/paste";

/** Cell text of every <table> in a clipboard's HTML. Merged cells repeat across their span. */
export function htmlTables(html: string): string[][][] {
  if (!html.includes("<table") && !html.includes("<TABLE")) return [];
  const doc = new DOMParser().parseFromString(html, "text/html");
  return [...doc.querySelectorAll("table")].map((t) =>
    [...t.querySelectorAll("tr")].map((tr) =>
      [...tr.querySelectorAll("th,td")].flatMap((c) => {
        const text = (c.textContent ?? "").replace(/\s+/g, " ").trim();
        return Array(Math.max(1, Number(c.getAttribute("colspan")) || 1)).fill(text);
      }),
    ).filter((r) => r.length),
  );
}

export function readClipboard(data: DataTransfer): ClipboardInfo {
  let editorMode: string | undefined;
  try {
    // VS Code, Cursor and others: {"version":1,"isFromEmptySelection":false,"mode":"python"}
    const meta = data.getData("vscode-editor-data");
    if (meta) editorMode = JSON.parse(meta).mode;
  } catch { /* not JSON: ignore */ }
  return { text: data.getData("text/plain"), htmlTables: htmlTables(data.getData("text/html")), editorMode };
}

export interface PasteState {
  choices: PasteChoice[];
  chosen: number;
  /** The blocks the current choice made, which a new choice replaces */
  ids: string[];
  text: string;
}

export function PasteToast({ state, onChoose, onClose }: { state: PasteState; onChoose: (i: number) => void; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 12000);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => { clearTimeout(t); window.removeEventListener("keydown", esc); };
  }, [state, onClose]);
  return (
    <div className="paste-toast" role="status">
      <span>Pasted as <b>{state.choices[state.chosen].label}</b></span>
      <span className="pt-alts">
        {state.choices.map((c, i) => i !== state.chosen && (
          <button key={c.kind} onClick={() => onChoose(i)}>{c.kind === "text" ? "Plain text" : c.label}</button>
        ))}
      </span>
      <button className="pt-x" aria-label="Dismiss" onClick={onClose}>×</button>
    </div>
  );
}
