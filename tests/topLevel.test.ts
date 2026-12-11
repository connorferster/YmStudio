import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { readSchema } from "../src/core/schema";
import { parseYmDocument, serializeYmDocument } from "../src/core/yamlDoc";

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
