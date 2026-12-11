# Packaging YmStudio for Windows, macOS and Linux

## Finding ymprint from a GUI app

An app started from a launcher (Start menu, Dock, desktop file) doesn't get the
shell's PATH, so `ym` installed by `uv tool install` into `~/.local/bin` is often
invisible. `host-node/tools.ts` looks, in order:

1. `YM_CMD` (development);
2. the command saved in **File → Settings**: a path (kept as one word even with
   spaces) or a command line (`uv run --project ~/ymprint ym`);
3. `which("ym")` over PATH plus `~/.local/bin`, `/opt/homebrew/bin`,
   `/usr/local/bin`, and on Windows uv's and Python's Scripts folders.

The variable inspector needs ymprint's own Python, not any Python. It's taken
from the `ym` script's shebang (or `python.exe` beside `ym.exe` on Windows), so
whatever environment `ym` lives in is the one inspected.

## Files Python has to read

`inspect_vars.py` is spawned with ymprint's Python, which can't read inside
`app.asar`. It's listed in `asarUnpack` and looked up under
`app.asar.unpacked/`. The example document goes in `extraResources` and is
copied to `Documents/YmStudio example/` before opening, since the install folder
may be read-only.

## Smoke test

`electron . --smoke <doc>` opens the window, waits until the status moves past
"Opening…", and passes only if block cards are shown and the status says
"N blocks from …". The first version passed on the empty starting paragraph
before the document had loaded; it now waits for the document.

`scripts/smoke.mjs` launches the packaged app (`xvfb-run` and `--no-sandbox` on
Linux). On macOS it picks the build for the runner's own chip: the x64 build
under Rosetta didn't start within 150 s on an arm64 runner.

## Releases

Each package job publishes its own files to the tag's release after its smoke
test, creating the release if it's first. macOS runners can take hours to be
assigned, so Linux and Windows don't wait for them. Releases aren't marked
pre-release, so `releases/latest` resolves.

Builds aren't signed: SmartScreen on Windows, Gatekeeper on macOS (`xattr -cr`).
