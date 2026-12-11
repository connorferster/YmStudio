# Keyboard-first blocks, and the `_hc` with nothing to type in

## `if: {type: object}`: a mapping or a short string

Most of ymprint's main blocks accept two forms: `_hc: |` followed by code, or
`_hc: {source: …, namespace: …}`. The schema says so with

```
if: {type: object}  then: {properties: …}  else: {type: string}
```

The form reader only knew the other `if/then/else` ymprint writes, the
`$variable` wrapper (`if: $var pattern then: true else: <real schema>`), so
for `_hc` and `_p` it saw no properties and no type, and called the block
"takes no value". It never showed in the demo, whose `_py` has no short form.

Now the `then` branch gives the fields when `else` is a string. The string
stands for the field described the same way (`source` for `_hc`, `content`
for `_p`). A value in the short form stays short while only that field is
set (`withField`), so editing doesn't rewrite `_hc: |` as a mapping.
`_hrule`'s `else` is "nothing", not a string, and keeps its old reading.

## Field roles

`fieldRole` sorts fields by name: `source`, `src`, `data`, `content`… and
required fields are main; names with width, ratio, size, theme, colour, font…
are layout; the rest details. It's a guess. The proposal on the progress page
is to have the schema say it (and to make `source` always code).

## Keys

- The slash item focuses the new block's first main field (`focusMainSoon`,
  retried for a few frames since the card renders after the insert).
- CodeMirror's own keymap takes Tab and Enter. `Mod-Enter` (render) and
  `Mod-s` are filtered out of its default keymap so they reach the app.
- Text inputs stop keys from reaching ProseMirror (else Enter splits the
  block). They must let `Escape` through, or the card never sees it.
- Enter on a block arrowed onto is caught on `window` in the capture phase,
  when ProseMirror's selection is a NodeSelection of a `ym` block.
