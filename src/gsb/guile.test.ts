import { describe, expect, it } from "vitest";
import {
  charDowncase,
  hashTableOrder,
  stringHashRaw,
  stringListHash,
  charUpcase,
  display,
  EqualMap,
  isCharAlphabetic,
  isCharUpperCase,
  isCharWhitespace,
  isNonspacingMark,
  stringDowncase,
  stringLess,
  stringTokenize,
  stringTrimBoth,
} from "./guile.js";

// Expected values are what Guile 3.0.9 gives.
describe("Guile character semantics", () => {
  it("case maps one character at a time, by the simple mappings", () => {
    expect(stringDowncase("ΘΕΟΣ ΣΑΣ")).toBe("θεοσ σασ");
    expect(charDowncase("İ")).toBe("i");
    expect(charDowncase("K")).toBe("k"); // Kelvin sign
    expect(["ᾳ", "ᾀ", "ῃ", "ῳ", "ß", "ΐ", "ὐ", "ᾈ", "α", "ς"].map(charUpcase)).toEqual([
      "ᾼ",
      "ᾈ",
      "ῌ",
      "ῼ",
      "ß",
      "ΐ",
      "ὐ",
      "ᾈ",
      "Α",
      "Σ",
    ]);
  });

  it("classifies letters, capitals, marks and whitespace as Guile's tables do", () => {
    expect(["α", "Ω", "ʹ", "\u0301", "·", "1"].map(isCharAlphabetic)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(["Α", "ᾼ", "ᾈ", "α", "ϒ", "ǅ", "Ω"].map(isCharUpperCase)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
      true,
    ]);
    expect(["\u0301", "\u0342", "\u0345", "ʹ", "᾽"].map(isNonspacingMark)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
    expect([" ", "\u00a0", "\u2009", "\u0085", "\ufeff"].map(isCharWhitespace)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  it("tokenizes on runs of graphic characters; trims C whitespace only", () => {
    expect(stringTokenize(" ἐν\u00a0ἀρχῇ\u200b. ")).toEqual(["ἐν", "ἀρχῇ", "."]);
    expect(stringTrimBoth("\ufeff 1 \u00a0")).toBe("\ufeff 1 \u00a0");
    expect(stringTrimBoth(" \t1\r\n")).toBe("1");
  });

  it("orders strings by code point", () => {
    expect(stringLess("\uffff", "𝔊")).toBe(true);
    expect("\uffff" < "𝔊").toBe(false);
    expect(stringLess("α", "αβ")).toBe(true);
    expect(stringLess("β", "α")).toBe(false);
  });

  it("displays values as ~a does and keys tables by equal?", () => {
    expect([display("θεός"), display(2316), display(null), display(["θεός", 2316])]).toEqual([
      "θεός",
      "2316",
      "#f",
      "(θεός . 2316)",
    ]);
    const t = new EqualMap<readonly [string, number | null], number>();
    t.set(["a", 1], 1).set(["a", 1], 2).set(["a", null], 3).set(["1", 1], 4);
    expect(t.size).toBe(3);
    expect(t.get(["a", 1])).toBe(2);
    expect(new EqualMap<string | number, number>().set("1", 1).set(1, 2).size).toBe(2);
  });

  it("hashes string lists and orders a table's entries as Guile 3 does", () => {
    // (hash (list "Σμύρνα" "N-ASF") (- (expt 2 64) 1)) and (hash "a" ...) in Guile 3.0.9
    expect(stringListHash(["Σμύρνα", "N-ASF"])).toBe(93700146692394579n);
    expect(stringListHash(["σμύρνα", "N-ASF"])).toBe(425652251317947786n);
    expect(stringListHash([])).toBe(4296540848927063597n);
    expect(stringHashRaw("a")).toBe(1500627027394928394n);
    // hash-map->list of a (make-hash-table) filled either way: bucket 21 before 18
    const keys = [
      ["σμύρνα", "N-ASF"],
      ["Σμύρνα", "N-ASF"],
    ];
    for (const ks of [keys, [...keys].reverse()]) {
      expect(hashTableOrder(ks, stringListHash).map((k) => k[0])).toEqual(["Σμύρνα", "σμύρνα"]);
    }
  });
});
