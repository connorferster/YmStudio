/**
 * Where ymprint is: the `ym` command and its Python. Empty fields mean "find
 * it": on PATH, then where uv, pipx, pip --user and Homebrew install commands.
 */
import { useEffect, useState } from "react";
import type { SettingsState } from "../host/electronHost";

export function SettingsWindow() {
  const bridge = window.ymBridge;
  const [state, setState] = useState<SettingsState | null>(null);
  const [form, setForm] = useState({ ymCommand: "", ymPython: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    document.title = "YmStudio settings";
    bridge?.settingsGet().then((s) => {
      setState(s);
      setForm({ ymCommand: s.settings.ymCommand ?? "", ymPython: s.settings.ymPython ?? "" });
    });
  }, [bridge]);
  if (!bridge) return <p className="hint">Settings are part of the desktop app.</p>;
  const save = async () => {
    setBusy(true);
    try {
      setState(await bridge.settingsSet({ ymCommand: form.ymCommand.trim() || undefined, ymPython: form.ymPython.trim() || undefined }));
    } finally {
      setBusy(false);
    }
  };
  const d = state?.detected;
  return (
    <div className="settings-window">
      <h1>Settings</h1>
      <p className="hint">YmStudio renders with ymprint, installed separately. Leave a field empty to find it automatically.</p>
      <label>
        <span>ym command</span>
        <input value={form.ymCommand} placeholder="Found automatically" spellCheck={false}
          onChange={(e) => setForm({ ...form, ymCommand: e.target.value })} />
        <small>A path such as <code>~/.local/bin/ym</code>, or a command line such as <code>uv run --project ~/ymprint ym</code>.</small>
      </label>
      <label>
        <span>ymprint's Python</span>
        <input value={form.ymPython} placeholder="Found from the ym command" spellCheck={false}
          onChange={(e) => setForm({ ...form, ymPython: e.target.value })} />
        <small>Used to read the document's variables. Usually found from the <code>ym</code> command.</small>
      </label>
      <div className="settings-actions">
        <button className="primary" onClick={save} disabled={busy}>{busy ? "Checking…" : "Save and check"}</button>
      </div>
      {d && (
        <div className={d.version ? "detected ok" : "detected bad"}>
          <div><b>ym:</b> <code>{d.ym}</code></div>
          <div><b>Python:</b> <code>{d.python}</code></div>
          <div>{d.version ? <>Working: <code>{d.version}</code></> : <>Not working. {d.error}{/not found/.test(d.error ?? "") && <> Install ymprint with <code>uv tool install "ymprint[hc]"</code>.</>}</>}</div>
        </div>
      )}
    </div>
  );
}
