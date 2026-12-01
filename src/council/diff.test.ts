import { describe, expect, it } from "vitest";
import { diffWords } from "./diff.js";

describe("diffWords", () => {
  it("keeps the common words and marks what was removed and added", () => {
    expect(diffWords("In the beginning God made", "In the beginning God created")).toEqual([
      { kind: "same", text: "In the beginning God" },
      { kind: "del", text: "made" },
      { kind: "ins", text: "created" },
    ]);
    expect(diffWords("a b c", "a  c d")).toEqual([
      { kind: "same", text: "a" },
      { kind: "del", text: "b" },
      { kind: "same", text: "c" },
      { kind: "ins", text: "d" },
    ]);
    expect(diffWords("", "new")).toEqual([{ kind: "ins", text: "new" }]);
    expect(diffWords("same", "same")).toEqual([{ kind: "same", text: "same" }]);
  });
});
