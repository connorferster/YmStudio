import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { readSchema } from "../src/core/schema";
import { blockKeyOrder, locateBlock, parseYmDocument, serializeYmDocument } from "../src/core/yamlDoc";

const schema = readSchema(JSON.parse(readFileSync(join(__dirname, "fixtures/ym.schema.json"), "utf8")));
const roundTrip = (text: string) => serializeYmDocument(parseYmDocument(text, schema));

describe("the document's top level is always a mapping (ymprint reads no other)", () => {
  it("keeps a block beside the sections at the top level (a design note's _py_preamble)", () => {
    const text = "_doc:\n  page-size: letter\n_vars:\n  engineer: CF\n_py_preamble:\n  echo: false\n  source: |\n    import math\nBackground:\nDesign:\n  - _hc:\n      source: |-\n        a = 3\n        b = 4\n";
    const out = roundTrip(text);
    expect(Array.isArray(parse(out))).toBe(false);
    expect(Object.keys(parse(out))).toEqual(["_doc", "_vars", "_py_preamble", "Background", "Design"]);
    expect(roundTrip(out)).toBe(out);
  });

  it("repairs a top-level list written by YmStudio 0.1.6 and earlier", () => {
    const text = "- _doc:\n    page-size: letter\n- _vars:\n    date: 2026-12-11\n- _py_preamble:\n    source: import math\n- Background: null\n- Design:\n    - _hc: a = 3\n";
    const doc = parseYmDocument(text, schema);
    expect(doc.front).toContain("page-size");
    expect(doc.blocks.some((b) => b.type === "ym" && b.props.key === "_doc")).toBe(false);
    const out = serializeYmDocument(doc);
    expect(out.startsWith("_doc:\n")).toBe(true);
    expect(Object.keys(parse(out))).toEqual(["_doc", "_vars", "_py_preamble", "Background", "Design"]);
  });

  it("gives repeated keys an id, and loose paragraphs _p keys that read back as paragraphs", () => {
    const out = roundTrip("- Opening words.\n- _hc: x = 1\n- _hc: y = 2\n- Intro:\n    - Text\n- Intro:\n    - More\n");
    expect(Object.keys(parse(out))).toEqual(["_p", "_hc", "_hc_2", "Intro", "Intro (2)"]);
    const doc = parseYmDocument(out, schema);
    expect(doc.blocks[0].type).toBe("paragraph");
    expect(roundTrip(out)).toBe(out);
  });
});

describe("finding the block ymprint reports as failed (the Nth block with a key)", () => {
  const withIds = <T extends { blocks: any[] }>(d: T): T => (d.blocks.forEach((b, i) => b.type === "ym" && (b.id = `b${i}`)), d);
  const doc = () => withIds(parseYmDocument(
    "_doc:\n  page-size: letter\n_hc: a = 1\n_hc_2: b = 2\n_p: Loose words.\nDesign:\n  - Some text\n  - _hc: c = 3\n  - Sub:\n      - _hc: d = 4\n  - _hc: e = 5\nMore:\n  - _p: {content: x}\n",
    schema,
  ));
  const sourceOf = (d: ReturnType<typeof doc>, id: string | null) => {
    const b = d.blocks.find((x) => x.type === "ym" && x.id === id);
    return b && b.type === "ym" ? b.props.value : null;
  };
  it("lists the keys in ymprint's order, each with its editor block", () => {
    const d = doc();
    const keys = blockKeyOrder(d.blocks).map((k) => k.key);
    expect(keys).toEqual(["_hc", "_hc_2", "_p", "_hc", "_hc", "_hc", "_p"]);
  });
  it("counts within sections as ymprint does, past the top level's own ids", () => {
    const d = doc();
    expect(sourceOf(d, locateBlock(d, "_hc", 1))).toContain("a = 1");
    expect(sourceOf(d, locateBlock(d, "_hc_2", 1))).toContain("b = 2");
    expect(sourceOf(d, locateBlock(d, "_hc", 2))).toContain("c = 3");
    expect(sourceOf(d, locateBlock(d, "_hc", 3))).toContain("d = 4");
    expect(sourceOf(d, locateBlock(d, "_hc", 4))).toContain("e = 5");
    expect(locateBlock(d, "_hc", 5)).toBeNull();
    // The loose paragraph's _p is YmStudio's own: no block to mark.
    expect(locateBlock(d, "_p", 1)).toBeNull();
    expect(sourceOf(d, locateBlock(d, "_p", 2))).toContain("x");
  });
});
