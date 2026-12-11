import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { fromMarkdown, toMarkdown } from "../src/core/inline";
import { readSchema, starterValue } from "../src/core/schema";
import { parseYmDocument, serializeYmDocument } from "../src/core/yamlDoc";

const schema = readSchema(JSON.parse(readFileSync(join(__dirname, "fixtures/ym.schema.json"), "utf8")));

describe("schema", () => {
  it("lists every block, with forms for mapping values", () => {
    const codes = schema.blocks.map((b) => b.code);
    expect(codes).toContain("_img");
    expect(codes).toContain("_hc");
    const img = schema.byCode.get("_img")!;
    expect(img.valueKind).toBe("object");
    expect(img.fields.map((f) => f.name)).toEqual(["source", "caption", "width_ratio", "link"]);
    expect(img.fields.find((f) => f.name === "width_ratio")!.kind).toBe("number");
    expect(schema.byCode.get("_info")!.valueKind).toBe("text");
    expect(schema.byCode.get("_spacer")!.valueKind).toBe("number");
    expect(schema.byCode.get("_hrule")!.valueKind).toBe("empty");
  });
  it("reads enum fields", () => {
    const cap = schema.byCode.get("_code")!.fields.find((f) => f.name === "theme");
    expect(cap?.kind).toBe("enum");
  });
  it("matches keys with suffixes, longest code first", () => {
    expect(schema.match("_hrule_red")).toEqual({ code: "_hrule", suffix: "_red" });
    expect(schema.match("_pagebreak")).toEqual({ code: "_pagebreak", suffix: "" });
    expect(schema.match("_p")).toEqual({ code: "_p", suffix: "" });
    expect(schema.match("_nope")).toBeNull();
  });
  it("gives each block a starting value", () => {
    expect(starterValue(schema.byCode.get("_img")!)).toEqual({ source: "" });
    expect(starterValue(schema.byCode.get("_spacer")!)).toBe(12);
    expect(starterValue(schema.byCode.get("_hrule")!)).toBeNull();
  });
});

describe("inline markdown", () => {
  for (const src of [
    "plain",
    "a **bold** word",
    "an *italic* word",
    "some `code` here",
    "**bold with *italic* inside**",
    "see [the docs](https://example.com) now",
  ]) {
    it(`round-trips ${JSON.stringify(src)}`, () => expect(toMarkdown(fromMarkdown(src))).toBe(src));
  }
  it("parses styles", () => {
    expect(fromMarkdown("a **b**")).toEqual([
      { type: "text", text: "a ", styles: {} },
      { type: "text", text: "b", styles: { bold: true } },
    ]);
  });
});

describe("documents", () => {
  const src = `# yaml-language-server: $schema=ym.schema.json
_doc:
  body:
    font: NotoSans
Site inspection report:
  - >
    First paragraph, folded
    over two lines.
  - Findings:
    - _ul:
      - The handrail is **loose**.
      - Two ceiling tiles.
    - _img:
        source: _graphics/stair.png
        width_ratio: 0.5
    - _hrule_red:
        color: "#bb3322"
  - 2024 follow-up:
    - _info: Check again in spring.
`;
  const doc = parseYmDocument(src, schema);

  it("flattens sections into heading levels", () => {
    expect(doc.blocks.map((b) => b.type + ("props" in b && "level" in b.props ? b.props.level : ""))).toEqual([
      "heading1",
      "paragraph",
      "heading2",
      "bulletListItem",
      "bulletListItem",
      "ym",
      "ym",
      "heading2",
      "ym",
    ]);
  });
  it("keeps the modeline and front matter", () => {
    expect(doc.preamble).toBe("# yaml-language-server: $schema=ym.schema.json");
    expect(parse(doc.front)).toEqual({ _doc: { body: { font: "NotoSans" } } });
  });
  it("saves an equivalent document", () => {
    const out = serializeYmDocument(doc);
    expect(out.startsWith("# yaml-language-server")).toBe(true);
    expect(parse(out)).toEqual({
      _doc: { body: { font: "NotoSans" } },
      "Site inspection report": [
        "First paragraph, folded over two lines.",
        {
          Findings: [
            { _ul: ["The handrail is **loose**.", "Two ceiling tiles."] },
            { _img: { source: "_graphics/stair.png", width_ratio: 0.5 } },
            { _hrule_red: { color: "#bb3322" } },
          ],
        },
        { "2024 follow-up": [{ _info: "Check again in spring." }] },
      ],
    });
  });
  it("is stable: saving what it saved changes nothing", () => {
    const once = serializeYmDocument(doc);
    expect(serializeYmDocument(parseYmDocument(once, schema))).toBe(once);
  });
});

// Every example document in ymprint survives a parse and a save, and a second
// round trip changes nothing.
const examples = join(__dirname, "../../ymprint/Examples");
const ymls: string[] = [];
try {
  for (const dir of readdirSync(examples)) {
    const d = join(examples, dir);
    if (!statSync(d).isDirectory()) continue;
    for (const f of readdirSync(d)) if (/\.ya?ml$/.test(f) && !f.includes(".ymprint.")) ymls.push(join(d, f));
  }
} catch {
  /* ymprint not checked out beside this repo */
}
describe.runIf(ymls.length)("ymprint examples", () => {
  for (const path of ymls) {
    it(path.split("/Examples/")[1], () => {
      const once = serializeYmDocument(parseYmDocument(readFileSync(path, "utf8"), schema));
      expect(serializeYmDocument(parseYmDocument(once, schema))).toBe(once);
    });
  }
});
