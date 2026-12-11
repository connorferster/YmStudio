import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { classifyPaste, pythonShape } from "../src/core/paste";
import { readSchema } from "../src/core/schema";

const schema = readSchema(JSON.parse(readFileSync("examples/demo/ym.schema.json", "utf8")));
const kinds = (text: string, extra = {}) => classifyPaste({ text, ...extra }, schema)?.choices.map((c) => c.kind) ?? null;
const value = (text: string, extra = {}) => JSON.parse((classifyPaste({ text, ...extra }, schema)!.choices[0].blocks[0] as any).props.value);

describe("paste anything", () => {
  it("leaves prose alone", () => {
    expect(kinds("The deck was inspected.")).toBeNull();
    expect(kinds("Note: the deck = fine.\nSecond line of a note.")).toBeNull();
    expect(kinds("Span = 6 m, load = 4 kN/m\nand that is all.")).toBeNull();
  });
  it("makes a table from spreadsheet cells", () => {
    expect(kinds("mark\tlength\nB1\t6.0\nB2\t4,500\n")).toEqual(["table", "records", "text"]);
    expect(value("mark\tlength\nB1\t6.0\nB2\t4,500\n")).toEqual({ data: [{ mark: "B1", length: 6 }, { mark: "B2", length: 4500 }] });
  });
  it("prefers an HTML table's cells (Word, web pages)", () => {
    expect(value("garbled", { htmlTables: [[["a", "b"], ["1", "x"]]] })).toEqual({ data: [{ a: 1, b: "x" }] });
  });
  it("turns Python into _py, and a plain calculation into _hc", () => {
    expect(kinds("import forallpeople as si\nw = 4 * si.kN")).toEqual(["py", "hc", "code", "text"]);
    expect(kinds("w = 4.0 * kN / m\nL = 6 * m\nM_f = w * L**2 / 8\n")).toEqual(["hc", "py", "code", "text"]);
    expect(value("w = 4\nL = 6\n")).toBe("w = 4\nL = 6\n");
    expect(kinds("for x in range(3):\n    total = x")).toEqual(["py", "hc", "code", "text"]);
  });
  it("trusts the editor's language when it says", () => {
    expect(kinds("x", { editorMode: "python" })![0]).toBe("py");
    expect(kinds("SELECT 1;\nSELECT 2;", { editorMode: "sql" })![0]).toBe("code");
    expect(kinds("hello", { editorMode: "plaintext" })).toBeNull();
  });
  it("reads ymprint YAML copied from another document as blocks", () => {
    const g = classifyPaste({ text: "- _warning: Close the north approach.\n- A paragraph after it.\n" }, schema)!;
    expect(g.choices[0].kind).toBe("blocks");
    expect(g.choices[0].blocks.map((b) => b.type)).toEqual(["ym", "paragraph"]);
    expect(kinds("_unknownblock: 3")).toBeNull();
  });
  it("downloads image URLs", () => {
    const g = classifyPaste({ text: " https://example.com/a/sketch.png?x=1 " }, schema)!;
    expect(g.url).toBe("https://example.com/a/sketch.png?x=1");
    expect(g.choices[0].kind).toBe("image-url");
  });
  it("shapes", () => {
    expect(pythonShape("x = 1")).toBeNull(); // one line: too little to tell
    expect(pythonShape("def f():\n  pass")).toBe("py");
  });
});
