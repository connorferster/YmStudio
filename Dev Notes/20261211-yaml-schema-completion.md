# Schema-aware completion in YAML code fields

`_beam`'s `beam` is a YAML code field. `src/core/yamlComplete.ts` offers the
keys and values its JSON schema allows at the cursor; `CodeField` wires it
into CodeMirror's autocompletion.

## Things that weren't obvious

- **Read the path from indentation, not a parse.** Half-typed YAML (`loads:`
  with nothing under it, `su` on a line) usually fails to parse. `parentPath`
  walks up from the cursor's column. On each earlier line the key (after any
  `- `) is the innermost container, then the dashes from right to left. A
  dash adds list index 0: every item has the same schema, so the real index
  doesn't matter.
- **Pool every branch.** ymprint wraps nearly everything as
  `if $var then true else …`. On top of that come `if {type: array} then … else …`
  (list or single value), `if {type: object}` short forms, and anyOf.
  `branches()` drops the `$var` side and keeps both sides of every other `if`,
  so `supports` offers both its list items (`pin`, `roller`) and its spring
  mappings.
- **How a key is written depends on its value.** A scalar or choice gives
  `key: `. A list that can hold mappings (`loads`, `supports`) gives
  `key:\n    - `. A plain mapping gives `key:\n    `. A list of numbers
  (`spans`) stays on the line for `[4 m, 6 m]`. After a key the list reopens
  for what goes next.
- **Keymap order.** The field's Tab and Enter bindings are `Prec.highest`. The
  completion keymap goes first in that same keymap, with `defaultKeymap: false`,
  so an open list takes Enter, Tab and Esc. When no list is open,
  `acceptCompletion` returns false and Tab indents as before.
- **The demo document has its own `ym.schema.json`**, written without
  beamz9000, so `/beam` isn't in its slash menu. `demos/record-beam.mjs` takes a
  schema written with beamz9000 installed.
- Aliases ("Another name for …") are hidden. Field aliases with no such note,
  such as `p`, `mag` and `magnitude`, are still all offered.
