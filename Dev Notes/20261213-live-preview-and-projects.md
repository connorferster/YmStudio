# Live preview, errors on the block, and projects (the host side)

Built on `ym daemon` (see 20261212-render-daemon.md), extended in ymprint 0.22
(StructuralPython/ymprint#107). Everything below goes through the one daemon
process YmStudio already keeps per ym command and folder.

## Rendering what isn't saved

**Problem.** Live preview means rendering a second after typing stops, but the
document on disk is the last *saved* text. Saving on every pause would change
the file without being asked; writing the text to a scratch file breaks things:
in another folder, relative paths (`_data`, images, partials) and config
discovery (`*.ymprint.yml` above the document) resolve wrongly; in the same
folder, it litters the user's (often synced) project folder.

**Solution.** ymprint renders the text *as if it were the file*:
`app.render(source, ..., text=)` parses the given text with the same YAML
loader (`load_yaml_text`) but keeps `source` for everything else (base dir,
config discovery, error file names, hooks' `event.source`). The daemon's
`render` takes `"text"`. YmStudio writes that render's PDF to a temp copy
(`previewPdf()`: `<tmp>/ymstudio-preview/<hash of path>/<name>.pdf`), so the
document's own PDF always matches the saved file; Ctrl S / Render PDF write it.

The daemon announces `features` in `ready`; without `"text"` (ymprint 0.21)
a text render answers `unsupported` and Live falls back to rendering on save.

## Pointing at the failing block

**Problem.** ymprint knew only the block's key (`_hc`), and a document has
many blocks with the same key. YmStudio also rewrites keys at the top level
(`_hc`, `_hc_2`, `_p_3`) and turns loose paragraphs into `_p` entries.

**Solution.** ymprint counts each key as it renders (per document; partials
count separately via the include stack) and puts `block_occurrence` on the
authoring error; the daemon reports `block`, `occurrence` and, for a partial,
`include_chain`. YmStudio's serializer (`blocksToValue`) can now report the
key it wrote for each editor block in ymprint's order (`blockKeyOrder`), so
`locateBlock(doc, key, n)` finds the editor block. Errors in partials and in
keys YmStudio made up itself aren't marked; they show in the PDF tab.

## One render at a time

Live renders may be slower than typing. `runRender` lets one render run and
remembers only the latest request (a save beats a preview), so renders never
pile up and the last one shown is the newest. A failed render keeps the last
good pages on screen, dimmed, with the error above them.

## Page images piling up

Every render writes page PNGs to a new folder (new names, so nothing shows a
cached page). With live preview that's one folder a second; `freshPagesDir()`
deletes all but the newest previous one (still on screen).

## Projects

`project`, `add` and `build` are daemon requests too, so they use the
application's own add hooks and `_add` rules (`des` names documents
`DN07-…`), and need no second CLI (`ymproj` vs `des`). `build` streams a
`step` event per finished step: LineWorker treats `step`, like `rendering`, as
progress for the request with that id. In Electron the steps go to the page as
`ym:build-step` events tagged with a per-build token; the dev host answers at
the end.
