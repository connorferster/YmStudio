# Paste anything

## Problem

What's on the clipboard should become the block it obviously is:

| Clipboard | Block |
|---|---|
| spreadsheet or Word cells | `_table` |
| Python from VS Code | `_py` or `_hc` |
| ymprint YAML from another document | its blocks |
| an image URL | `_img` |

A wrong guess must cost one click, and prose must never be hijacked.

## Choices

- **Classification is pure.** `src/core/paste.ts` decides; the editor only reads the clipboard and parses HTML tables with `DOMParser`. Every guess carries alternatives, and plain text is always one of them.
- **A toast instead of a menu before pasting.** The paste happens at once, as the best guess. The toast lists the alternatives, and a choice *replaces* the inserted blocks in place (`replaceBlocks` with the remembered ids). This is cheaper than a question each time.
- **Image URLs are downloaded by the host, not the page.** The page would hit CORS, and the host writes `_graphics/` anyway. The host accepts http(s) only, with an `image/*` Content-Type, at most 25 MB and a 20 s timeout.

## Order of checks

1. An image URL.
2. An HTML table, which keeps cells that plain text loses: Word and web pages.
3. TSV with two or more rows and the same width on every row.
4. ymprint YAML.
5. The editor's language (VS Code's `vscode-editor-data` JSON, `mode`).
6. Code-shaped text.

## Caught

- **Prose with `=` or `:` is not code or YAML.**
  - YAML must name a block code the schema knows (`- _tip: …`), and must parse into at least one ym block. `Note: the deck = fine.` is a paragraph.
  - Code needs two or more lines, all code-shaped: assignments, indented lines, `for`, `if` and so on. A Python start (`import`, `def`, `class`, `@`) is enough on its own.
  - `Span = 6 m, load = 4 kN/m` followed by a sentence stays prose.
- **`_hc` versus `_py`.** Every line an assignment means a calculation, so `_hc` comes first; anything else is `_py`. Indented assignments (a loop body) count as Python.
- **Plain text, chosen after the fact**, is its lines as paragraphs, which is how ymprint reads them. Literal `*` is escaped (`\*`) so it isn't read as emphasis.
- **Merged HTML cells** repeat their text across the `colspan`, so the rows still line up.
- **A paste into a grid cell or a form field** is handled there and stopped: the field's own `onPaste` calls `stopPropagation`. The smart paste runs only in the document.
- **Testing custom clipboard types.** Playwright's clipboard API can't write them. A synthetic `ClipboardEvent("paste", {clipboardData: new DataTransfer()})` dispatched on the focused editor reaches ProseMirror's handler.
