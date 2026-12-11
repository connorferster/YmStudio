# Editable YAML, back to the blocks

## Problem

Edits in the YAML pane have to update the blocks, and edits in the blocks have to update the YAML, without:

- a loop between the two;
- reformatting text under the cursor;
- losing the block editor's state.

## Choices

- **The blocks stay the source of truth.** The YAML pane is an input to them. What's saved is always the editor's normalized YAML, so hand edits are reformatted (wrap, `>`/`|`, indentation) when they're saved.
- **No reformatting while typing.** The pane ignores new text from the blocks while it has focus. On blur it applies any pending edit, then shows the normalized form. The pane has to re-sync itself on blur, because the normalized text often equals the current React state, so no effect re-runs.
- **Debounced parse.** Typing is parsed 350 ms after it stops.
  - Invalid YAML leaves the blocks as they were. Errors show as lint markers and a one-line note ("Line 42: …").
  - The note drops the parser's own "at line …, column …" tail, which repeated the position.
- **Smallest patch.** `blockDiff` compares top-level blocks as JSON, keeps the common head and tail, and replaces only the middle. Ids, the cursor, open cards and the variable availability index all survive an edit elsewhere: one prose edit kept 15 of 16 block ids. The replaced blocks flash briefly.
- **Front matter edits apply too.** `_vars` changed in YAML updates the Variables tab and triggers a new inspection: `span: 6 → 8` turned `M_f` into 32 kN·m in the inspector.

## Caught

- **Long YAML lines widened the window.** The `.shell` grid had an implicit `auto` column. Fixed with `minmax(0, 1fr)` and `min-width: 0` down to the pane.
- **App shortcuts.** Ctrl+S and Ctrl+Enter must reach the app, so the pane's keymap returns `false` for them.
- **A top-level item after a section.** `- _info:` placed after `Recommendations:` is moved inside that section when normalized. In the heading model, a block after a heading belongs to it. ymprint renders both versions the same way.
- **Testing CodeMirror with Playwright.**
  - CodeMirror closes brackets, so typing `[` makes valid YAML (a nested list).
  - `Shift+Home` stops at the indentation.
  - `Shift+Tab` leaves the editor, because Tab isn't bound by default.
