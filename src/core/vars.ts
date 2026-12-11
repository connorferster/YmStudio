/**
 * `$var` paths and `{{ }}` names against the inspector's report of a render.
 *
 * Paths follow ymprint (src/ymprint/variables.py): `$beam`, `$beam.span`,
 * `$beam['span']`, `$loads[0]`, `$loads.0`. A dot or brackets reach a child,
 * whichever kind it is (key, index or attribute), as Jinja's lookups do.
 */
import type { TemplateEval, VarInfo, VarReport } from "../host/host";

export type Step = string;

/** The steps of a path without its `$`: "beam.supports[0]" -> ["beam", "supports", "0"] */
export function parsePath(path: string): Step[] | null {
  const body = path.replace(/^\$+/, "");
  const name = /^[^\W\d]\w*/u.exec(body);
  if (!name) return body === "" ? [] : null;
  const steps: Step[] = [name[0]];
  let rest = body.slice(name[0].length);
  const STEP = /^(?:\.(\w*)|\[\s*(-?\d+|'[^']*'|"[^"]*")\s*\])/;
  while (rest) {
    const m = STEP.exec(rest);
    if (!m) return null;
    steps.push(m[1] ?? m[2].replace(/^['"]|['"]$/g, ""));
    rest = rest.slice(m[0].length);
  }
  return steps;
}

function child(v: VarInfo, step: Step): VarInfo | undefined {
  const kids = v.children ?? [];
  if (/^-\d+$/.test(step) && kids.length && kids[0].step === "index") return kids[kids.length + Number(step)];
  return kids.find((k) => k.name === step);
}

/** The variable a full path leads to, if the report has it. */
export function resolvePath(vars: VarInfo[], path: string): VarInfo | undefined {
  const steps = parsePath(path);
  if (!steps?.length) return undefined;
  let v = vars.find((x) => x.name === steps[0]);
  for (const s of steps.slice(1)) v = v && child(v, s);
  return v;
}

export interface Completion {
  /** What replaces the partial path, e.g. "$beam.span" */
  insert: string;
  label: string;
  detail: string;
  info: VarInfo;
}

function joinStep(prefix: string, v: VarInfo): string {
  if (v.step === "index") return `${prefix}[${v.name}]`;
  return /^[^\W\d]\w*$/u.test(v.name) ? `${prefix}.${v.name}` : `${prefix}['${v.name}']`;
}

function detailOf(v: VarInfo): string {
  const value = v.length !== undefined ? `${v.type} (${v.length})` : v.repr;
  return v.source && v.source !== "_vars" ? `${value} · ${v.source}` : value;
}

/**
 * Completions for a partial path: "$" lists the variables, "$be" those starting
 * with "be", "$beam." the children of beam. 'available' limits the top level
 * to the names that exist at that point in the document.
 */
export function complete(vars: VarInfo[], partial: string, available?: Set<string>, sigil = "$"): Completion[] {
  const body = partial.replace(/^\$+/, "");
  const lastDot = Math.max(body.lastIndexOf("."), body.lastIndexOf("["));
  if (lastDot < 0) {
    const q = body.toLowerCase();
    return vars
      .filter((v) => v.type !== "module" && (!available || available.has(v.name)))
      .filter((v) => v.name.toLowerCase().startsWith(q))
      .map((v) => ({ insert: sigil + v.name, label: v.name, detail: detailOf(v), info: v }));
  }
  const parentPath = body.slice(0, lastDot);
  const q = body.slice(lastDot + 1).replace(/^['"]/, "").toLowerCase();
  const parent = resolvePath(vars, parentPath);
  return (parent?.children ?? [])
    .filter((c) => c.name.toLowerCase().startsWith(q))
    .map((c) => ({ insert: sigil + joinStep(parentPath, c), label: c.step === "index" ? `[${c.name}]` : c.name, detail: detailOf(c), info: c }));
}

/** The partial `$path` just before the caret in 'text', if there is one. */
export function partialAt(text: string, caret: number): { start: number; partial: string } | null {
  const m = /\$+[^\W\d]?[\w.[\]'"-]*$/u.exec(text.slice(0, caret));
  if (!m) return null;
  return { start: m.index, partial: m[0] };
}

/**
 * The names a block can use: those that existed when the n-th block with this
 * key ran. Blocks are matched by key and order of appearance, which is the order
 * ymprint runs them in. Undefined when the report has no such block.
 */
export function availableAt(report: VarReport | null, key: string, nth: number): Set<string> | undefined {
  if (!report) return undefined;
  const runs = report.blocks.filter((b) => b.key === key && !b.include);
  const run = runs[nth];
  if (!run) return undefined;
  // Data sources load on first use, so they are always available.
  const always = report.vars.filter((v) => v.source === "_data" || v.source === "_vars" || v.source === "ym").map((v) => v.name);
  return new Set([...run.available, ...always]);
}

/** The `{{ … }}` around 'offset' in 'text', with its inner expression. */
export function templateAt(text: string, offset: number): { start: number; end: number; expr: string } | null {
  const RE = /\{\{([\s\S]*?)\}\}/g;
  for (let m; (m = RE.exec(text)); ) {
    if (offset >= m.index && offset <= m.index + m[0].length) return { start: m.index, end: m.index + m[0].length, expr: m[1].trim() };
  }
  return null;
}

const JINJA_WORDS = new Set(["and", "or", "not", "in", "is", "if", "else", "true", "false", "none", "True", "False", "None", "loop"]);

/**
 * The variable paths an expression reads: `M_f`, `beam.span`, `loads[0]`.
 * Filters (after `|`), their arguments, strings and Jinja words are skipped.
 */
export function pathsIn(expr: string): string[] {
  const head = expr.replace(/'[^']*'|"[^"]*"/g, " ").split("|")[0];
  const out: string[] = [];
  const RE = /(?<![\w.\]])[^\W\d]\w*(?:\.\w+|\[\s*(?:-?\d+|'[^']*'|"[^"]*")\s*\])*/gu;
  for (const m of head.matchAll(RE)) {
    if (/^\s*\(/.test(head.slice(m.index! + m[0].length))) continue; // a function: max(a, b)
    const name = m[0].split(/[.[]/)[0];
    if (!JINJA_WORDS.has(name) && !out.includes(m[0])) out.push(m[0]);
  }
  return out;
}

/** An expression as the inspector keys it: no whitespace control (`{{- x -}}`), single spaces. */
export function normExpr(expr: string): string {
  return expr.trim().replace(/^-+|-+$/g, "").trim().split(/\s+/).join(" ");
}

/** Where a `{{ }}` sits in the editor, to find its evaluation. */
export interface TemplateSite {
  /** The plain text of its line (heading, paragraph or list item) */
  text: string;
  /** Its position among the `{{ }}` of that line */
  pos: number;
  /** How many earlier lines in the document have exactly the same text */
  dup: number;
  /** How many earlier `{{ }}` of the same expression the document's prose has */
  nth: number;
}

export const lineText = (t: string) => t.split(/\s+/).filter(Boolean).join(" ");

/**
 * How ymprint evaluated this `{{ expr }}`. Matched by its line's text and its
 * position in the line, so templates elsewhere (a _p block's content, a
 * _textstyle section, an included file) can't throw the match off; identical
 * lines are told apart by order. Without text in the report it falls back to
 * the n-th prose occurrence. Undefined when the last inspection didn't reach
 * it, such as text typed since, or prose after a render error.
 */
export function evaluationFor(report: VarReport | null, expr: string, site: TemplateSite): TemplateEval | undefined {
  const all = report?.templates?.[normExpr(expr)];
  if (!all) return undefined;
  const prose = all.filter((e) => e.where === "prose");
  if (prose.some((e) => e.text !== undefined)) {
    const text = lineText(site.text);
    return prose.filter((e) => e.text === text && e.pos === site.pos)[site.dup];
  }
  return prose[site.nth];
}
