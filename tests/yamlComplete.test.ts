import { describe, expect, it } from "vitest";
import beamSchema from "./fixtures/beam.schema.json";
import { complete, parentPath } from "../src/core/yamlComplete";
import { readSchema } from "../src/core/schema";

const spec = readSchema(beamSchema as any).byCode.get("_beam")!;
const beam = spec.fields.find((f) => f.name === "beam")!;
const { root, defs } = beam.codeSchema!;

/** Completes at the `|` in `text`. */
function at(text: string) {
  const i = text.indexOf("|");
  return complete(text.replace("|", ""), i, root, defs);
}
const labels = (text: string) => at(text)?.options.map((o) => o.label) ?? [];

describe("YAML schema completion", () => {
  it("gives the beam field a schema", () => {
    expect(beam.code).toBe("yaml");
    expect(beam.codeSchema).toBeTruthy();
  });

  it("offers the beam's keys at the top", () => {
    const keys = labels("|");
    expect(keys).toEqual(expect.arrayContaining(["spans", "supports", "loads", "e", "i", "results"]));
    expect(keys).not.toContain("_environment");
  });

  it("filters by the typed word and leaves out keys already written", () => {
    expect(labels("spans: [4, 6]\nsu|")).toEqual(["supports"]);
    expect(labels("spans: [4, 6]\n|")).not.toContain("spans");
  });

  it("describes a key", () => {
    const e = at("|")!.options.find((o) => o.label === "e")!;
    expect(e.description).toMatch(/elasticity/);
    expect(e.apply).toBe("e: ");
  });

  it("opens a list of mappings on the next line", () => {
    const loads = at("|")!.options.find((o) => o.label === "loads")!;
    expect(loads.apply).toBe("loads:\n    - ");
  });

  it("keeps a list of numbers on the line, and opens supports as a list", () => {
    const opts = at("|")!.options;
    expect(opts.find((o) => o.label === "spans")!.apply).toBe("spans: ");
    expect(opts.find((o) => o.label === "supports")!.apply).toBe("supports:\n    - ");
    expect(labels("supports:\n    - |")).toEqual(expect.arrayContaining(["pin", "roller", "fixed"]));
  });

  it("leaves out aliases", () => {
    expect(labels("|")).not.toContain("labels");
  });

  it("offers the load kinds in a list item", () => {
    expect(labels("loads:\n    - |")).toEqual(expect.arrayContaining(["point", "moment", "dist", "pressure"]));
  });

  it("offers a load's own fields below it", () => {
    const keys = labels("loads:\n    - point:\n          |");
    expect(keys).toEqual(expect.arrayContaining(["p", "loc"]));
    expect(keys).not.toContain("spans");
  });

  it("offers a choice's values", () => {
    expect(labels("cantilever: |")).toEqual(["left", "right", "both"]);
    expect(labels("cantilever: r|")).toEqual(["right"]);
    expect(labels("supports:\n    0: |")).toEqual(expect.arrayContaining(["pin", "roller", "fixed"]));
  });

  it("offers list values (results)", () => {
    expect(labels("results:\n    - sh|")).toEqual(["shear"]);
  });

  it("offers nested mapping keys", () => {
    expect(labels("display:\n    |")).toEqual(["legend"]);
    expect(labels("display:\n    legend: |")).toEqual(expect.arrayContaining(["auto", "right", "true"]));
  });

  it("gives nothing in a comment", () => {
    expect(at("# su|")).toBeNull();
  });

  it("reads the path from indentation", () => {
    const lines = ["loads:", "    - point:", "          p: 5", "          "];
    expect(parentPath(lines, 3, 10)).toEqual(["loads", 0, "point"]);
    expect(parentPath(lines, 3, 6)).toEqual(["loads", 0]);
    expect(parentPath(lines, 3, 0)).toEqual([]);
  });
});
