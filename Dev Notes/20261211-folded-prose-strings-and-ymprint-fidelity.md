# Folded (`>`) prose strings, and reading YAML the way ymprint renders it

## Goal

Hand-editable YAML: prose written with `>` where needed, code with `|`, wrapping at a
configurable width (default 80), and consecutive paragraphs kept in one `>` block.

## Challenges

### 1. A string's YAML style is lost on parsing

The editor parses YAML into data and regenerates the file on save, so whether a string was
written with `>` doesn't survive. The `yaml` library then picks styles itself: plain, or
quoted when the text has YAML syntax in it. ymprint text is Markdown, so quoting is common:

```yaml
- "**3 December**: the deck was inspected"   # leading * is an alias, ": " is a key
```

**Choice:** set every string's style after building the document (`styleStrings` in
`src/core/yamlDoc.ts`, a `visit` over the scalars), never relying on the library's default.

### 2. "Only when needed"

A string is folded when plain style would quote it or run past the width. To decide:

- **Would plain style quote it?** `stringify(text)` starts with a quote.
- **Would it run past the width?** The visitor doesn't know the output column, so
  `indentOf()` estimates it from the ancestors: a sequence under a key adds 2 + `"- "`, and
  a map value adds the key's length + 2. An estimate is enough because it only moves the
  threshold.
- **Keep type-quoted values quoted.** `"12.01"`, `"yes"`, `"null"` and dates are quoted
  for their type, not their text, so they aren't prose. Detected by `parse(text)` returning
  a number, boolean, null or Date.
  - *Caught:* `"Note: x"` parses as a **mapping**. The first version skipped any non-string
    result and so left it quoted. Only scalar types may be skipped.
  - *Caught:* `parse()` prints warnings for text like `**Tables**: …`; it now runs with
    `logLevel: "silent"`.
- **Leading or trailing whitespace, or an empty string:** left to the library, since a
  folded scalar can't hold them reliably.

### 3. `>` adds a trailing newline; in block values it becomes data

`>` (clip) gives `"text\n"`. ymprint ignores it in paragraphs, but in a block field it
becomes part of the value. A long `_img: {source: ...}` would gain a newline and break.

**Choice:**
- Paragraphs and list items get `>`. They're marked at build time: wrapped in a `Scalar`
  held in a `WeakSet` (`PROSE`).
- Strings inside block values get `>-`, so the value is unchanged.
- *Caught:* once paragraphs became `Scalar` objects, `isEntry()` was needed. `Object.keys()`
  on a `Scalar` returns `"value"`, which misread it as a section heading.

### 4. Code vs prose with line breaks

Multi-line strings default to `|`. Prose in a block value (a two-paragraph `_info`) gets
`>-`, unless it's code: `_hc`, `_py`, `_code`, a `source` or `data` field, front matter,
or lines that start with indentation (`isProseValue()`).

### 5. ymprint's paragraph rule (this was a real bug)

ymprint's `convert_paragraph` does `value.split("\n")`: **every line break** in the value
starts a paragraph. In a `>` block a blank line is **one** `\n` in the value:

```yaml
- >
  First paragraph,
  wrapped.

  Second paragraph.        # value: "First paragraph, wrapped.\nSecond paragraph.\n"
```

The editor had split on `\n\s*\n`, so it merged these into one paragraph and changed the
PDF.

**Fix:**
- **Reading:** a prose string is one paragraph per line.
- **Saving:** consecutive paragraphs are joined with `\n` and written as one `>` block,
  which the library writes with blank lines between.
- **Merging separate items is accepted.** `- One.` / `- Two.` becomes one block. ymprint
  emits the same flowables either way (a Paragraph and a 5 pt Spacer per paragraph).

### 6. Lists: what ymprint actually reads (found by the render comparison)

From `convert_ul`/`convert_ol` and `_expand_list_items`, inside a list:

- a string is an item;
- a nested sequence is a sub-list, which follows the previous item;
- a mapping `{item: [sub-items]}` (or `{item: value}`) is an item and its sub-list;
- nothing is a block. `- _info: x` is the item "_info" with sub-item "x".

The editor had saved sub-lists as a nested `- _ul: [...]`, which ymprint prints as a bullet
reading "_ul".

**Fix:** sub-items are saved in the mapping form, and sub-lists take the parent's kind
(ymprint ignores the inner kind).
- *Caught:* `- Third:` with no value parses as a `Scalar` with value `null`, not as a
  missing node, so it was gaining an empty sub-item.

### 7. Records render as a table (found by the render comparison)

`check_for_tables`: a section value (or a list item) that is **two or more** mappings with
the **same keys in the same order**, none starting with `_`, renders as a table. The editor
had turned each record into headings.

**Fix:**
- It's an internal block key, `#table` (never written), shown as a grid card.
- A section holding only the records saves them as its value. Otherwise they're a nested
  list item, which ymprint also renders as a table.

## How it was verified

- **Unit tests** (`tests/core.test.ts`) cover each style rule, the configurable width, the
  list and table rules, and every ymprint example at widths 80 and 40. The values must match
  the editor's data, and a second save must change nothing.
- **Render comparison** (the strongest check): each ymprint example is saved through the
  editor, both versions are rendered with `ym convert`, and the PDF text is compared with
  PyMuPDF. All 7 examples that render give identical text. That comparison is what found
  challenges 6 and 7; the unit tests alone passed.
  - *Caught:* `uv run` inside a `while read` loop consumes the loop's input. Run it with
    `< /dev/null`, or most iterations are silently skipped.

## Assumptions

- ymprint ignores a trailing newline on paragraphs and list items (its own examples use `>`).
- Losing YAML comments and the original string styles on save is acceptable for now. The
  schema modeline is the exception: it's kept.
