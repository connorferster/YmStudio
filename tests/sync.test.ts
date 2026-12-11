import { describe, expect, it } from "vitest";
import { blockDiff, yamlProblems } from "../src/core/sync";

const p = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t, styles: {} }] }) as any;

describe("raw YAML back to blocks", () => {
  it("replaces only the blocks that changed", () => {
    expect(blockDiff([p("a"), p("b"), p("c")], [p("a"), p("B"), p("c")])).toEqual({ start: 1, remove: 1, insert: [p("B")] });
  });
  it("handles insertions, deletions and no change", () => {
    expect(blockDiff([p("a"), p("c")], [p("a"), p("b"), p("c")])).toEqual({ start: 1, remove: 0, insert: [p("b")] });
    expect(blockDiff([p("a"), p("b"), p("c")], [p("a"), p("c")])).toEqual({ start: 1, remove: 1, insert: [] });
    expect(blockDiff([p("a")], [p("a")])).toBeNull();
    expect(blockDiff([p("x"), p("x")], [p("x"), p("x"), p("x")])).toEqual({ start: 2, remove: 0, insert: [p("x")] });
  });
  it("locates YAML errors", () => {
    expect(yamlProblems("a: 1\nb: [1, 2\n")).toHaveLength(1);
    expect(yamlProblems("a: 1\nb: [1, 2\n")[0].line).toBeGreaterThanOrEqual(2);
    expect(yamlProblems("a: 1\n")).toEqual([]);
  });
});
