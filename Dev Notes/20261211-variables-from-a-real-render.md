# Variables from a real render

## Problem

A `$var` or `{{ }}` can name things the YAML alone doesn't show:

- `_vars` entries;
- lazily loaded `_data` sources;
- names a `_py` or `_hc` block creates while the document renders.

So completion and values must come from ymprint itself, not from parsing the file.

## Choice

`host-node/inspect_vars.py` renders the document once in ymprint's own environment and prints a JSON report. It runs on the editor's unsaved text.

Rejected alternatives:

- **Static analysis of `_py` source**: it misses anything computed, and the values too.
- **A long-running Python kernel**: there's state to manage, and it's more than an exploration needs.

## Key steps

- **Capture the context.** An `on_context` hook keeps the render context, because `context["vars"]` is the live `DocumentVars`.
- **Record what each block defines.**
  - Override `app.render_blocks()` to return a copy of the registry with every converter wrapped.
  - Each wrapper records the var names before and after its block.
  - A plugin block is a `LazyBlock`, so call `.load()` first; the wrapper must wrap the real converter.
- **Render the unsaved text.** It arrives on stdin and is rendered as a dict with `base_dir=` the document's folder, so `_data` paths and images still resolve. The PDF goes to a temp directory.
- **Don't trust the source label blindly.** `_data` names come from the catalog; read each one through `vars_[name]`, so it loads even if no block used it. A name defined by `_py` and *also* listed in `_vars` counts as `_vars`. `__builtins__`, which `exec` adds, is dropped.
- **A render error isn't fatal.** The report still lists what was defined before the error, plus the error, and the panel says later names may be missing.
- **Per-block availability.** Report entries are matched to editor blocks by key and occurrence: the 2nd `_hc` in the report is the 2nd `_hc` block in the document. This is the order ymprint runs them in.
  - `_vars`, `_data` and `ym` are available everywhere, because data loads on first use.
  - A paragraph uses the set that exists after the last ym block above it.
- **Stale replies are dropped.** Inspection is debounced 1.5 s after typing. Each run gets a sequence number, and a reply that isn't the latest is ignored, because renders take 1 to 3 s and can overlap.

## Two windows

The `_vars` editor runs docked in the Variables tab, or popped out with `window.open("?view=vars")`.

- The two windows exchange `postMessage`. The main window owns the state; the pop-out sends new front matter back.
- `e.source` is checked on both sides.
- In Electron, `setWindowOpenHandler` allows the app's own URLs as a child window and still sends every other URL to the browser.

`postMessage` was chosen over BroadcastChannel for two reasons:

- the opener relationship already pairs the windows;
- it scopes the exchange to one document's windows.

## Caught

- **ymprint uses ruamel, not PyYAML.** `import yaml` fails in its environment.
- **`_vars` values are YAML.** `6` stays an int and `"42"` stays a string. Each row is validated alone, and nothing is written while any row fails.
- **Playwright.** React keeps a controlled input's `value` attribute in sync, so an `input[value="$members"]` locator stops matching once you type. Hold the element handle instead.

## Values on hover in prose

`{{ … }}` in paragraphs is plain text to BlockNote, so the hover reads the rendered DOM instead of adding a ProseMirror plugin:

- `caretPositionFromPoint` gives the caret under the pointer. A Range from the block's `.bn-inline-content` to that caret gives its character offset, which is correct across styled runs: `**{{ inspected }}**` is a separate `<strong>`.
- `templateAt` finds the `{{ }}` around the offset. `pathsIn` lists the paths the expression reads, skipping filters (`| round(1)`), function names (`max(`), strings and Jinja words. So `{{ span * 2 }}` shows `span`.
- Availability is checked at the hovered block: a name that exists only after a later `_py` or `_hc` gets a warning. That matches the order ymprint runs in.
- The tooltip appears after a 250 ms rest and is keyed by template, so sweeping across text doesn't flicker it. It hides on scroll, on any key, and when the pointer leaves.

## Evaluating `{{ }}` for the hover

The hover shows what ymprint itself printed, not a re-implementation of Jinja in the editor.

- **Capture.** During the inspection render, `content_converters.render_template` is wrapped, along with `table_block`'s copy, which imported the name itself. Each `{{ }}` in the text is evaluated *at that call*, against the same live variables, so a name reassigned later still shows its value at that point.
- **Output and undefined.** The output comes from ymprint's own `jinja_env`, which uses `DebugUndefined`, so it is the exact PDF text. An undefined name prints as written (`{{ nope }}`), which is indistinguishable from a literal. A `StrictUndefined` overlay of the same environment, with the same filters, flags it.
- **Errors.** A bad filter is reported. ymprint fails the whole render on one, so the report's `error` is set too.
- **Matching the right occurrence.** Results are keyed by normalized expression (`{{- x -}}` → `x`). Each one also carries the plain text of its line and its position among that line's templates.
  - The line text is ymprint's input with the tags from inline Markdown stripped and entities unescaped, so `Plain **bold {{ M_f }}** & …` matches the editor's `Plain bold {{ M_f }} & …`.
  - The editor matches on (text, position) and tells identical lines apart by order. The same `{{ M_f }}` is undefined above the `_hc` and 18.000 kN·m below it.
- **Block-owned text is excluded.** Each wrapped block converter pushes its key while it runs, so templates rendered inside a block are tagged with that block (`_p`, `_table` cells), even through `convert_paragraph`.
  - *Caught:* the first version tagged by caller name alone. `_p` renders through `convert_paragraph`, so its `{{ M_f }}` counted as prose and shifted every later `{{ M_f }}` by one.
  - Counting the n-th prose occurrence is only the fallback, for reports without line text.
- **`_include` partials need their own tag.** A partial's text and blocks are rendered as if they were the document's, but the editor never shows them. Anything rendered while `ymprint.includes.build_include` is on the call stack, nested partials included, is tagged `_include`, and the partial's block runs get `include: true`.
  - *Caught by testing:* the document had "Line {{ M_f }} here." twice (values 1 and 3), and the partial had the same line (value 2). Matching by text alone gave the second line 2. The partial's `_py` also shifted the per-block availability index by one.
- **`_textstyle` needs nothing.** It's a switch, not a container. The text after it is ordinary editor prose, and the switch renders no text.
- **Regression check:** `examples/hover-check/` covers identical lines, `_textstyle` switches, a partial with a duplicate line, a namespaced include and a nested include. `node demos/check-hover-all.mjs <doc>` hovers every `{{ }}` and prints the tooltips; the expected values are in its README, taken from the PDF.
- **Text typed since the last run** finds no entry. The tooltip says it hasn't been evaluated yet, and still lists the variables.
