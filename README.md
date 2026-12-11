# ymprint editor (exploration)

A desktop block editor for [ymprint](https://github.com/StructuralPython/ymprint) documents,
built on [BlockNote](https://www.blocknotejs.org/). The YAML document stays the save format;
the editor is another way to write it.

- **Slash commands are ymprint blocks.** The menu is built from the document's JSON Schema
  (`ym schema`, or the file the document's `yaml-language-server` line names), so built-ins,
  plugins such as `_hc` and a custom application's blocks all appear without code changes.
- **Each block gets a form** generated from its schema: types, enums, required fields,
  descriptions. Values with no form are edited as YAML.
- **Paste or drop an image**: it is saved next to the document in `_graphics/` and an
  `_img` block pointing at it is inserted.
- **Render** runs `ym convert` and shows the pages beside the editor.

## Layout

| Path | What |
| --- | --- |
| `src/core/` | Pure TypeScript, no UI: schema reading, YAML <-> editor blocks, inline Markdown |
| `src/editor/` | React + BlockNote UI |
| `src/host/` | The `Host` interface the UI talks to (files, schema, images, rendering) |
| `host-node/` | The Node implementation of the host, shared by Electron and the dev server |
| `server/dev-host.ts` | The host over HTTP, for running in a browser |
| `electron/` | The desktop shell |
| `demos/` | Playwright scripts that record the demo videos |

## Running

```bash
npm install
# ymprint from a checkout beside this repo; forallpeople for the demo's _hc block
export YM_CMD="uv run --project ../ymprint --with forallpeople ym"
export YM_PYTHON="uv run --project ../ymprint python"   # PyMuPDF, for page previews
YM_DOC=examples/demo/report.yml npm run dev               # http://127.0.0.1:5173
npm test
```

## Desktop app

```bash
npm run electron -- examples/demo/report.yml
```

The window's File menu opens documents (Ctrl O) and remembers recent ones. Images and the
PDF are served to the page over a `ymasset://` scheme rather than `file://`.
