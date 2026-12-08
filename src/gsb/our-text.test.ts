// Our text (#222): rule 2 leaves out 87's asterisked words, keeps obelized
// and held ones, and records each word's provenance.

import { describe, expect, it } from "vitest";
import { ROWS_HEADER } from "./swete-apparatus.js";
import { ourText } from "./our-text.js";
import type { ApparatusRow } from "./witnesses.js";

// book|ref|leaf|line|note|lemma|common|words|matched|witness|kind|op|reading|marks|status
const row = (line: string): ApparatusRow =>
  Object.fromEntries(ROWS_HEADER.split("\t").map((c, i) => [c, line.split("|")[i] ?? ""]));

const words = ["καὶ", "ἦλθεν", "εἰς", "οἶκον·", "καὶ", "εἶπεν."].map((w, i) => ({
  ref: i < 4 ? "dan.1.1" : "dan.1.2",
  n: i < 4 ? i + 1 : i - 3,
  pre: "",
  word: w.replace(/[·.]$/u, ""),
  post: /[·.]$/u.test(w) ? w.slice(-1) : "",
}));

describe("ourText", () => {
  const asterisk = row("dan|1:1|522|1|1|{εἰς οἶκον}|1:1|3-4|εἰς οἶκον·|87|agrees||εις οικον|※|ok");

  it("leaves out an asterisked span, its closing point passing to the word before", () => {
    const { verses, provenance } = ourText("dan", words, [asterisk], []);
    expect(verses).toBe("chapter\tverse\ttext\n1\t1\tκαὶ ἦλθεν·\n1\t2\tκαὶ εἶπεν.\n");
    expect(provenance.split("\n")[3]).toBe(
      "dan.1.1\t3\tεἰς\tomitted\tswete\t#222 rule 2\t87\t522:1:1"
    );
    expect(provenance.split("\n")[1]).toBe("dan.1.1\t1\tκαὶ\tkept\tswete\t\t\t");
  });

  it("keeps obeli, a sign 87 lacks, and held entries; a held entry must exist", () => {
    const obelus = { ...asterisk, marks: "÷" };
    const lacking = { ...asterisk, marks: "(om ※)" };
    const hold = { book: "dan", place: "522:1:1", decision: "hold" as const, why: "" };
    for (const [rows, decisions] of [
      [[obelus, lacking], []],
      [[asterisk], [hold]],
    ] as const)
      expect(ourText("dan", words, rows, decisions).verses).toContain("εἰς οἶκον·");
    expect(() => ourText("dan", words, [obelus], [hold])).toThrow(/no asterisk entry/);
  });

  it("spans verses", () => {
    const across = { ...asterisk, words: "4-1:2#1" };
    expect(ourText("dan", words, [across], []).verses).toContain("1\t2\tεἶπεν.");
  });
});
