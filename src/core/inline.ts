/**
 * ymprint text is inline Markdown: *italic*, **bold**, `code` and [label](url).
 * These convert it to and from BlockNote's styled inline content.
 */

export interface Styles {
  bold?: true;
  italic?: true;
  code?: true;
}
export interface StyledText {
  type: "text";
  text: string;
  styles: Styles;
}
export interface LinkContent {
  type: "link";
  href: string;
  content: StyledText[];
}
export type Inline = StyledText | LinkContent;

function push(out: StyledText[], text: string, styles: Styles) {
  if (!text) return;
  const last = out[out.length - 1];
  if (last && JSON.stringify(last.styles) === JSON.stringify(styles)) last.text += text;
  else out.push({ type: "text", text, styles: { ...styles } });
}

function parseStyled(src: string, styles: Styles, out: StyledText[]) {
  let i = 0;
  let buf = "";
  const flush = () => {
    push(out, buf, styles);
    buf = "";
  };
  while (i < src.length) {
    const c = src[i];
    if (c === "\\" && i + 1 < src.length) {
      buf += src[i + 1];
      i += 2;
      continue;
    }
    if (c === "`") {
      const end = src.indexOf("`", i + 1);
      if (end > i) {
        flush();
        push(out, src.slice(i + 1, end), { ...styles, code: true });
        i = end + 1;
        continue;
      }
    }
    if (src.startsWith("**", i)) {
      const end = src.indexOf("**", i + 2);
      if (end > i + 2) {
        flush();
        parseStyled(src.slice(i + 2, end), { ...styles, bold: true }, out);
        i = end + 2;
        continue;
      }
    }
    if (c === "*" && src[i + 1] !== " ") {
      const end = findSingleStar(src, i + 1);
      if (end > i + 1) {
        flush();
        parseStyled(src.slice(i + 1, end), { ...styles, italic: true }, out);
        i = end + 1;
        continue;
      }
    }
    buf += c;
    i++;
  }
  flush();
}

function findSingleStar(src: string, from: number): number {
  for (let j = from; j < src.length; j++) {
    if (src.startsWith("**", j)) {
      const close = src.indexOf("**", j + 2);
      if (close < 0) return -1;
      j = close + 1;
      continue;
    }
    if (src[j] === "*" && src[j - 1] !== " ") return j;
  }
  return -1;
}

const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;

export function fromMarkdown(src: string): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  for (const m of src.matchAll(LINK)) {
    const texts: StyledText[] = [];
    parseStyled(src.slice(last, m.index), {}, texts);
    out.push(...texts);
    const label: StyledText[] = [];
    parseStyled(m[1], {}, label);
    out.push({ type: "link", href: m[2], content: label });
    last = m.index! + m[0].length;
  }
  const tail: StyledText[] = [];
  parseStyled(src.slice(last), {}, tail);
  out.push(...tail);
  return out;
}

function escape(text: string): string {
  return text.replace(/([*`\\[\]])/g, "\\$1");
}


const MARK = { bold: "**", italic: "*" } as const;
type Mark = keyof typeof MARK;

/**
 * Styled runs as Markdown, keeping a style open across runs, so bold text with
 * an italic word inside is `**a *b* c**`, not `**a** ***b*** **c**`. Markers go
 * inside surrounding spaces: `** a**` would not be bold.
 */
function runsToMarkdown(runs: StyledText[]): string {
  let out = "";
  const open: Mark[] = [];
  const closeTo = (keep: number) => {
    const trail = /\s*$/.exec(out)![0];
    out = out.slice(0, out.length - trail.length);
    while (open.length > keep) out += MARK[open.pop()!];
    out += trail;
  };
  for (const r of runs) {
    if (r.styles.code) {
      closeTo(0);
      out += "`" + r.text + "`";
      continue;
    }
    const want = (Object.keys(MARK) as Mark[]).filter((m) => r.styles[m]);
    let keep = 0;
    while (keep < open.length && want.includes(open[keep])) keep++;
    closeTo(keep);
    const lead = /^\s*/.exec(r.text)![0];
    out += lead;
    for (const m of want) if (!open.includes(m) && r.text.trim()) {
      open.push(m);
      out += MARK[m];
    }
    out += escape(r.text.slice(lead.length));
  }
  closeTo(0);
  return out;
}

export function toMarkdown(content: Inline[] | string | undefined): string {
  if (!content) return "";
  if (typeof content === "string") return content;
  let out = "";
  let runs: StyledText[] = [];
  for (const c of content) {
    if (c.type === "link") {
      out += runsToMarkdown(runs) + `[${runsToMarkdown(c.content)}](${c.href})`;
      runs = [];
    } else runs.push(c);
  }
  return out + runsToMarkdown(runs);
}

export function plainText(content: Inline[] | string | undefined): string {
  if (!content) return "";
  if (typeof content === "string") return content;
  return content.map((c) => (c.type === "link" ? c.content.map((t) => t.text).join("") : c.text)).join("");
}
