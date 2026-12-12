# Rendering through `ym daemon`

**Problem.** Every preview ran `ym convert`, a new Python process that imports
ymprint, reportlab, handcalcs and the app (des) before rendering, then a second
Python for the page images. On the demo note (Linux) the import alone was
~1.2–1.5 s and the render ~30 ms. On Windows, with slower process start and
Defender scanning each library file, a preview took 3–4 s. `ym live` + Okular
felt twice as fast because live mode loads everything once.

**Fix.** ymprint 0.21 split live mode into `LiveSession` (rendering), the
terminal panel, and the viewer launch, and added `ym daemon`: JSON lines on
stdin/stdout, one session per document (StructuralPython/ymprint#106).
YmStudio now keeps two long-lived helpers (`host-node/workers.ts`):

- `<ym command> daemon --no-watch`, started in the document's folder (so a
  `_py` block's relative paths work as with `ym convert`);
- the ym command's Python running a small PyMuPDF loop for the page images.

Demo note: 1.1 s for the first preview, then ~70 ms with page images.

**Things that bit or could bite:**

- *Older ymprint.* `ym daemon` exits with Typer's "No such command 'daemon'".
  That command is remembered as having no daemon and uses `ym convert` until
  Settings change (`stopWorkers()` clears it), so an old install doesn't pay a
  failed start on every render.
- *A daemon that dies mid-render* (a segfault, a killed process): that render
  falls back to `ym convert`; the next one starts a new daemon.
- *Stale modules.* The daemon imports a document's own `.py` modules once, as
  `ym live` does. It is restarted when a `.py` file in the document's folder
  is newer than the daemon, or when the document's folder changes.
- *Pipes and encodings.* The daemon writes ASCII-only JSON and reads its
  requests as UTF-8, so non-ASCII paths survive a cp1252 pipe on Windows.
  Prints during a render go to its stderr, which lands in the app's log.
- *Shutdown.* Both helpers exit when their stdin closes, so they can't outlive
  the app even if it crashes; `will-quit` also closes them.
- `PROGRESS` events (`rendering`) carry the request's id; the reply is the
  next message with that id that isn't progress.

Tests: `tests/daemon.test.ts` drives fake ym/Python scripts
(`tests/fixtures/fake-ym.mjs`, `fake-py.mjs`); CI's `find-ymprint` job renders
three times through a real `uv tool install ymprint` and requires the daemon.
