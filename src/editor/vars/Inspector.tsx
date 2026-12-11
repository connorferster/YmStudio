/**
 * Every variable of the last inspection: its value, type and where it came
 * from, with children to unfold. "At cursor" keeps the names that exist where
 * the cursor is, which is what a `$var` or `{{ }}` there can use.
 */
import { useState } from "react";
import type { VarInfo } from "../../host/host";
import { useEnv } from "../store";

interface Props {
  atCursor: Set<string> | null;
  onInsert: (path: string) => void;
}

const SOURCE: Record<string, string> = { _vars: "_vars", _data: "data", ym: "ym", import: "import", runtime: "runtime" };

export function Inspector({ atCursor, onInsert }: Props) {
  const { vars } = useEnv();
  const [filter, setFilter] = useState("");
  const [onlyHere, setOnlyHere] = useState(false);
  if (!vars) return <p className="hint">Variables appear once the document has been inspected.</p>;
  const shown = vars.vars.filter(
    (v) => v.type !== "module" &&
      (!filter || v.name.toLowerCase().includes(filter.toLowerCase())) &&
      (!onlyHere || !atCursor || atCursor.has(v.name)),
  );
  return (
    <div className="inspector">
      <div className="insp-tools">
        <input placeholder="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <label><input type="checkbox" checked={onlyHere} onChange={(e) => setOnlyHere(e.target.checked)} disabled={!atCursor} /> At cursor</label>
      </div>
      <ul className="tree">
        {shown.map((v) => <Node key={v.name} v={v} path={v.name} onInsert={onInsert} here={!atCursor || atCursor.has(v.name)} />)}
      </ul>
      {!shown.length && <p className="hint">No variables match.</p>}
    </div>
  );
}

function Node({ v, path, onInsert, here }: { v: VarInfo; path: string; onInsert: (p: string) => void; here: boolean }) {
  const [open, setOpen] = useState(false);
  const kids = v.children ?? [];
  return (
    <li className={here ? "" : "later"}>
      <div className="row">
        {kids.length ? (
          <button className="twist" onClick={() => setOpen(!open)} aria-label={open ? "Collapse" : "Expand"}>{open ? "▾" : "▸"}</button>
        ) : <span className="twist" />}
        <button className="name" title={`Insert ${path}`} onClick={() => onInsert(path)}>{v.step === "index" ? `[${v.name}]` : v.name}</button>
        <span className="val" title={v.repr}>{v.length !== undefined && !v.json ? `${v.type} · ${v.length}` : v.repr}</span>
        {v.source && <span className={`src s-${v.source.replace(/\W/g, "")}`}>{SOURCE[v.source] ?? v.source}</span>}
      </div>
      {open && (
        <ul>
          {kids.map((k) => {
            const p = k.step === "index" ? `${path}[${k.name}]` : /^[^\W\d]\w*$/u.test(k.name) ? `${path}.${k.name}` : `${path}['${k.name}']`;
            return <Node key={k.name} v={k} path={p} onInsert={onInsert} here />;
          })}
        </ul>
      )}
    </li>
  );
}
