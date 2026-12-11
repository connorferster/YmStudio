/**
 * The document's `_vars`, as rows to edit, read from and written back to the
 * front matter YAML without disturbing its other keys.
 */
import { isMap, parse, parseDocument, stringify } from "yaml";

export interface VarRow {
  name: string;
  /** The value as YAML: `6`, `Mill Creek`, `[pin, roller]`, or a block of lines */
  text: string;
}

function valueText(v: unknown): string {
  if (typeof v === "string") {
    const plain = stringify(v, { lineWidth: 0 }).trimEnd();
    return plain.startsWith('"') || plain.startsWith("'") || plain.includes("\n") ? plain : v;
  }
  if (v !== null && typeof v === "object") {
    const flow = stringify(v, { collectionStyle: "flow", flowCollectionPadding: false, lineWidth: 0 }).trimEnd();
    return flow.length <= 60 ? flow : stringify(v).trimEnd();
  }
  return stringify(v).trimEnd();
}

export function readVars(front: string): VarRow[] {
  if (!front.trim()) return [];
  const data = parse(front) ?? {};
  const vars = data._vars;
  if (!vars || typeof vars !== "object" || Array.isArray(vars)) return [];
  return Object.entries(vars).map(([name, v]) => ({ name, text: valueText(v) }));
}

/** Parses one row's value; throws with the YAML error if it doesn't parse. */
export function parseValue(text: string): unknown {
  const doc = parseDocument(text);
  if (doc.errors.length) throw new Error(doc.errors[0].message.split("\n")[0]);
  return doc.toJSON();
}

/** The front matter with `_vars` replaced by 'rows' (rows with no name are skipped). */
export function writeVars(front: string, rows: VarRow[]): string {
  const doc = parseDocument(front.trim() ? front : "{}");
  if (!isMap(doc.contents)) throw new Error("The front matter isn't a mapping.");
  const entries = rows.filter((r) => r.name.trim()).map((r) => [r.name.trim(), parseValue(r.text)] as const);
  if (entries.length) doc.set("_vars", doc.createNode(Object.fromEntries(entries)));
  else doc.delete("_vars");
  const out = doc.toString({ lineWidth: 80 });
  return out.trim() === "{}" ? "" : out;
}
