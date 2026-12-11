/**
 * One editor block type for every ymprint block. Its props are the YAML key
 * (`_img`, `_hrule_red`) and the value as JSON; the schema says how to edit it.
 */
import { createReactBlockSpec } from "@blocknote/react";
import { useState, type ReactNode } from "react";
import { parse, stringify } from "yaml";
import type { BlockSpec, FieldSpec } from "../core/schema";
import { TABLE_KEY } from "../core/yamlDoc";
import { useEnv } from "./store";
import { VarInput } from "./vars/VarInput";

export const ymBlock = createReactBlockSpec(
  {
    type: "ym",
    propSchema: { key: { default: "_info" }, value: { default: "null" } },
    content: "none",
  },
  {
    render: ({ block, editor }) => {
      const value = safeParse(block.props.value);
      const set = (v: unknown) => editor.updateBlock(block, { props: { value: JSON.stringify(v ?? null) } });
      return <YmCard blockKey={block.props.key} blockId={block.id} value={value} onChange={set} />;
    },
  },
);

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// Keys typed in a block's fields must not reach the editor (Enter would split
// the block, Backspace would delete it).
// App shortcuts (Ctrl S, Ctrl Enter) still pass.
const stop = {
  onKeyDown: (e: React.KeyboardEvent) => {
    if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
  },
  onPaste: (e: React.ClipboardEvent) => e.stopPropagation(),
};

function YmCard({ blockKey, blockId, value, onChange }: { blockKey: string; blockId: string; value: unknown; onChange: (v: unknown) => void }) {
  const { schema, availableByBlock } = useEnv();
  const available = availableByBlock.get(blockId);
  if (blockKey === TABLE_KEY) return <RecordsCard rows={value} onChange={onChange} />;
  const hit = schema?.match(blockKey);
  const spec = hit ? schema!.byCode.get(hit.code) : undefined;
  return (
    <div className={`ym-card ym-${hit?.code.slice(1) ?? "raw"}`} contentEditable={false} data-ym-key={blockKey}>
      <div className="ym-head">
        <code className="ym-key">{blockKey}</code>
        <span className="ym-title">{spec?.title ?? "YAML"}</span>
        {spec?.description && <span className="ym-desc">{spec.description}</span>}
      </div>
      {spec ? <SpecBody spec={spec} value={value} onChange={onChange} available={available} /> : <YamlField value={value} onChange={onChange} />}
    </div>
  );
}

function SpecBody({ spec, value, onChange, available }: { spec: BlockSpec; value: unknown; onChange: (v: unknown) => void; available?: Set<string> }) {
  if (typeof value === "string" && value.startsWith("$") && spec.valueKind !== "text") {
    return <Row label="Value"><VarInput value={value} available={available} onChange={(v) => onChange(v)} /></Row>;
  }
  switch (spec.valueKind) {
    case "object": {
      const obj = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
      const setField = (name: string, v: unknown) => {
        const next = { ...obj };
        if (v === undefined || v === "") delete next[name];
        else next[name] = v;
        onChange(next);
      };
      return (
        <>
          {spec.code === "_img" && <ImagePreview source={String(obj.source ?? obj.src ?? "")} ratio={Number(obj.width_ratio ?? 1)} />}
          <div className="ym-fields">
            {spec.fields.map((f) => (
              <Field key={f.name} field={f} value={obj[f.name]} available={available} onChange={(v) => setField(f.name, v)} />
            ))}
          </div>
        </>
      );
    }
    case "text":
      return (
        <VarInput
          multiline
          available={available}
          className={spec.multiline ? "mono" : ""}
          rows={spec.multiline ? Math.max(3, String(value ?? "").split("\n").length) : 2}
          value={value == null ? "" : String(value)}
          placeholder={spec.description}
          onChange={(v) => onChange(v)}
        />
      );
    case "number":
      return (
        <Row label="Value">
          <input {...stop} type="number" value={value == null ? "" : String(value)} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />
        </Row>
      );
    case "empty":
      return value == null ? <p className="ym-empty">No value needed.</p> : <YamlField value={value} onChange={onChange} />;
    default:
      return <YamlField value={value} onChange={onChange} />;
  }
}

function Row({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={wide ? "ym-row wide" : "ym-row"} title={hint}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function Field({ field, value, onChange, available }: { field: FieldSpec; value: unknown; onChange: (v: unknown) => void; available?: Set<string> }) {
  const label = field.title + (field.required ? " *" : "");
  const placeholder = field.default != null ? String(field.default) : "";
  switch (field.kind) {
    case "boolean":
      return (
        <Row label={label} hint={field.description}>
          <input {...stop} type="checkbox" checked={Boolean(value ?? field.default)} onChange={(e) => onChange(e.target.checked)} />
        </Row>
      );
    case "enum":
      return (
        <Row label={label} hint={field.description}>
          <select {...stop} value={value == null ? "" : String(value)} onChange={(e) => onChange(e.target.value || undefined)}>
            <option value="">{placeholder ? `${placeholder} (default)` : "—"}</option>
            {field.options!.map((o) => <option key={o}>{o}</option>)}
          </select>
        </Row>
      );
    case "number":
      // A number, or a `$var` that holds one: typing `$` switches to the variable input.
      return (
        <Row label={label} hint={field.description}>
          <VarInput available={available} placeholder={placeholder} value={value == null ? "" : String(value)}
            onChange={(v) => onChange(v === "" ? undefined : v.startsWith("$") || isNaN(Number(v)) ? v : Number(v))} />
        </Row>
      );
    case "longtext":
    case "text":
      return (
        <Row label={label} hint={field.description} wide={field.kind === "longtext" && typeof value === "string" && value.includes("\n")}>
          {field.kind === "longtext" && typeof value === "string" && value.includes("\n") ? (
            <textarea {...stop} className="mono" rows={4} value={value} onChange={(e) => onChange(e.target.value)} />
          ) : (
            <VarInput available={available} placeholder={placeholder || field.description} value={value == null ? "" : String(value)} onChange={(v) => onChange(v)} />
          )}
        </Row>
      );
    default:
      // A `$var` where a structure could go: completed like any variable.
      if (typeof value === "string" && value.startsWith("$")) {
        return (
          <Row label={label} hint={field.description}>
            <VarInput available={available} value={value} onChange={(v) => onChange(v)} />
          </Row>
        );
      }
      return (
        <Row label={label} hint={field.description}>
          <YamlField value={value} onChange={onChange} />
        </Row>
      );
  }
}

/** A value with no form: edited as YAML, applied when it parses. */
function YamlField({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const [text, setText] = useState(() => (value == null ? "" : stringify(value).trimEnd()));
  const [error, setError] = useState("");
  return (
    <div className="ym-yaml">
      <textarea {...stop} className="mono" rows={Math.max(2, text.split("\n").length)} value={text}
        onChange={(e) => {
          setText(e.target.value);
          try {
            onChange(e.target.value.trim() ? parse(e.target.value) : null);
            setError("");
          } catch (err: any) {
            setError(String(err.message).split("\n")[0]);
          }
        }} />
      {error && <p className="ym-error">{error}</p>}
    </div>
  );
}

function ImagePreview({ source, ratio }: { source: string; ratio: number }) {
  const { host, docPath, assetsVersion } = useEnv();
  const [failed, setFailed] = useState("");
  if (!source || !host || !docPath) return null;
  const url = host.assetUrl(docPath, source) + `&v=${assetsVersion}`;
  return (
    <div className="ym-img">
      {failed === url ? (
        <p className="ym-error">Can't load {source}</p>
      ) : (
        <img src={url} alt={source} style={{ width: `${Math.min(1, Math.max(0.1, ratio || 1)) * 100}%` }} onError={() => setFailed(url)} />
      )}
    </div>
  );
}

/**
 * Records under a heading, which ymprint renders as a table: edited as a grid.
 * A cell that held a number stays a number while what's typed reads as one.
 */
function RecordsCard({ rows, onChange }: { rows: unknown; onChange: (v: unknown) => void }) {
  const list = Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
  const cols = Object.keys(list[0] ?? {});
  const setCell = (r: number, c: string, text: string) => {
    const old = list[r][c];
    const n = Number(text);
    const v = typeof old === "number" && text.trim() !== "" && Number.isFinite(n) ? n : text;
    onChange(list.map((row, i) => (i === r ? { ...row, [c]: v } : row)));
  };
  return (
    <div className="ym-card ym-records" contentEditable={false}>
      <div className="ym-head">
        <span className="ym-title">Table</span>
        <span className="ym-desc">Records with the same fields, which ymprint lays out as a table.</span>
      </div>
      <div className="ym-grid-wrap">
        <table className="ym-grid">
          <thead><tr>{cols.map((c) => <th key={c}>{c}</th>)}<th aria-label="Remove row" /></tr></thead>
          <tbody>
            {list.map((row, r) => (
              <tr key={r}>
                {cols.map((c) => (
                  <td key={c}><input {...stop} value={row[c] == null ? "" : String(row[c])} onChange={(e) => setCell(r, c, e.target.value)} /></td>
                ))}
                <td><button className="ym-x" title="Remove row" disabled={list.length <= 2}
                  onClick={() => onChange(list.filter((_, i) => i !== r))}>×</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="ym-add" onClick={() => onChange([...list, Object.fromEntries(cols.map((c) => [c, ""]))])}>Add row</button>
    </div>
  );
}
