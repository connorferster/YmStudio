/**
 * A code editor for a block's `source` (by ymprint convention, always code):
 * Tab indents and Shift Tab outdents instead of moving focus, Enter keeps the
 * indentation (and indents after a Python `:`), brackets close themselves.
 * Esc leaves the field: the block UI decides where to (see onEscape).
 * Ctrl S and Ctrl Enter are left to the app.
 */
import { useEffect, useRef, useState } from "react";
import { EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap, drawSelection, highlightActiveLine, placeholder as cmPlaceholder } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentLess, indentMore, insertNewlineAndIndent } from "@codemirror/commands";
import { bracketMatching, indentOnInput, indentUnit, syntaxHighlighting, defaultHighlightStyle } from "@codemirror/language";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { python } from "@codemirror/lang-python";
import { yaml as yamlLang } from "@codemirror/lang-yaml";
import { parse, stringify } from "yaml";
import type { CodeLanguage } from "../../core/schema";

/** The app's own shortcuts, which CodeMirror's default keymap would otherwise take. */
const APP_KEYS = new Set(["Mod-Enter", "Mod-s", "Mod-."]);

function asText(value: unknown, language: CodeLanguage): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  return language === "yaml" ? stringify(value).trimEnd() : String(value);
}

export function CodeField({ value, language, onChange, onEscape, placeholder, label }: {
  value: unknown;
  language: CodeLanguage;
  onChange: (v: unknown) => void;
  /** Esc pressed in the editor. */
  onEscape?: () => void;
  placeholder?: string;
  label?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const latest = useRef({ onChange, onEscape, language });
  latest.current = { onChange, onEscape, language };
  const [error, setError] = useState("");

  useEffect(() => {
    const commit = (text: string) => {
      const { language: lang, onChange: change } = latest.current;
      if (lang !== "yaml") return change(text);
      try {
        change(text.trim() ? parse(text) : null);
        setError("");
      } catch (e: any) {
        setError(String(e.message).split("\n")[0]);
      }
    };
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: asText(value, language),
        extensions: [
          history(),
          drawSelection(),
          highlightActiveLine(),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          indentUnit.of("    "),
          EditorState.tabSize.of(4),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          language === "python" ? python() : yamlLang(),
          EditorView.lineWrapping,
          cmPlaceholder(placeholder ?? ""),
          EditorView.contentAttributes.of({ "aria-label": label ?? "Source", "data-ym-main": "code" }),
          Prec.highest(
            keymap.of([
              { key: "Tab", run: indentMore, shift: indentLess },
              { key: "Enter", run: insertNewlineAndIndent },
              {
                key: "Escape",
                run: () => {
                  latest.current.onEscape?.();
                  return Boolean(latest.current.onEscape);
                },
              },
            ]),
          ),
          keymap.of([...closeBracketsKeymap, ...defaultKeymap.filter((b) => !APP_KEYS.has(b.key ?? "")), ...historyKeymap]),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) commit(u.state.doc.toString());
          }),
        ],
      }),
    });
    view.current = v;
    return () => v.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  // A change from elsewhere (the YAML pane, undo in the document) while not typing here.
  useEffect(() => {
    const v = view.current;
    if (!v || v.hasFocus) return;
    const text = asText(value, language);
    if (text !== v.state.doc.toString()) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text } });
  }, [value, language]);

  return (
    <div className="ym-code-wrap">
      <div
        className={`ym-code lang-${language}`}
        ref={host}
        // Keys typed here are the editor's, not the document's; Ctrl shortcuts pass.
        onKeyDown={(e) => { if (!e.ctrlKey && !e.metaKey && e.key !== "Escape") e.stopPropagation(); }}
        onPaste={(e) => e.stopPropagation()}
      />
      {error && <p className="ym-error">{error}</p>}
    </div>
  );
}
