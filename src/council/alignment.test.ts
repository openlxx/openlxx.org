import { describe, expect, it } from "vitest";
import {
  alignedSegments,
  alignmentProblem,
  applyAlign,
  carryOver,
  coverage,
  formKey,
  leftToAlign,
  literalAlignment,
  onWords,
  storedGroups,
} from "./alignment.js";

// ἐν ἀρχῇ ἐποίησεν ὁ θεὸς τὸν οὐρανὸν: "In the beginning God made the heaven"
const NS = [1, 2, 3, 4, 5, 6, 7];

describe("alignment coverage", () => {
  it("passes a complete word-by-word alignment, with a supplied word and a discontiguous group", () => {
    const groups = [
      { greek: [1, 2], readable: [1, 3] }, // ἐν ἀρχῇ: In ... beginning
      { greek: [], readable: [2] }, // the: supplied
      { greek: [4, 5], readable: [4] }, // ὁ θεὸς: God
      { greek: [3], readable: [5] },
      { greek: [6, 7], readable: [6, 7] },
    ];
    expect(alignmentProblem(NS, 7, groups)).toBeNull();
    expect(coverage(NS, 7, groups)).toEqual({ greek: [], readable: [], complete: true });
  });

  it("passes a whole-verse group", () => {
    expect(coverage(NS, 7, [{ greek: NS, readable: NS }]).complete).toBe(true);
  });

  it("says what is left on both sides", () => {
    const c = coverage(NS, 7, [{ greek: [1, 2], readable: [1, 2, 3] }]);
    expect(c).toEqual({ greek: [3, 4, 5, 6, 7], readable: [4, 5, 6, 7], complete: false });
    expect(leftToAlign(c)).toBe("5 Greek words and 4 English words are left");
    expect(leftToAlign(coverage([1], 1, []))).toBe("1 Greek word and 1 English word are left");
    expect(leftToAlign(coverage([], 1, []))).toBe("1 English word is left");
    expect(leftToAlign(coverage([1], 1, [{ greek: [1], readable: [1] }]))).toBeNull();
  });

  it("refuses a word in two groups, a word not in the verse, and a group with no English", () => {
    expect(
      alignmentProblem(NS, 7, [
        { greek: [1], readable: [1] },
        { greek: [1], readable: [2] },
      ])
    ).toMatch(/only belong to one group/);
    expect(alignmentProblem(NS, 7, [{ greek: [9], readable: [1] }])).toMatch(/not in this verse/);
    expect(alignmentProblem(NS, 7, [{ greek: [1], readable: [8] }])).toMatch(/not in this verse/);
    expect(alignmentProblem(NS, 7, [{ greek: [1], readable: [] }])).toMatch(/English word/);
  });
});

describe("the alignment as segments (#203)", () => {
  it("cuts the text into runs of one group, a group's later runs continuing its Greek", () => {
    expect(
      alignedSegments({
        text: "In the beginning God made",
        groups: [
          { greek: [1, 2], readable: [1, 3] },
          { greek: [], readable: [2] },
          { greek: [4, 5], readable: [4] },
          { greek: [3], readable: [5] },
        ],
      })
    ).toEqual([
      { text: "In", ns: [1, 2], cont: false },
      { text: "the", ns: [], cont: false },
      { text: "beginning", ns: [1, 2], cont: true },
      { text: "God", ns: [4, 5], cont: false },
      { text: "made", ns: [3], cont: false },
    ]);
    expect(
      alignedSegments({ text: "God spoke", groups: [{ greek: [1, 2, 3], readable: [1, 2] }] })
    ).toEqual([{ text: "God spoke", ns: [1, 2, 3], cont: false }]);
  });
});

describe("the draft alignment", () => {
  const literal = [
    { text: "In", ns: [1] },
    { text: "[the]", ns: [] },
    { text: "beginning", ns: [2] },
    { text: "made", ns: [3] },
    { text: "the God", ns: [4, 5] },
    { text: "the heaven", ns: [6, 7] },
    { text: "and", ns: [8] },
    { text: "the earth", ns: [9, 10] },
  ];

  it("reads the literal segments as groups, joining a {cont: N} piece to its word's group", () => {
    expect(literalAlignment(literal).groups).toEqual([
      { greek: [1], readable: [1] },
      { greek: [], readable: [2] },
      { greek: [2], readable: [3] },
      { greek: [3], readable: [4] },
      { greek: [4, 5], readable: [5, 6] },
      { greek: [6, 7], readable: [7, 8] },
      { greek: [8], readable: [9] },
      { greek: [9, 10], readable: [10, 11] },
    ]);
    const cont = literalAlignment([
      { text: "did", ns: [1] },
      { text: "he", ns: [2] },
      { text: "go", ns: [1] },
    ]);
    expect(cont.groups).toEqual([
      { greek: [1], readable: [1, 3] },
      { greek: [2], readable: [2] },
    ]);
  });

  it("keeps the groups of the words kept and leaves changed words unassigned", () => {
    const from = literalAlignment(literal);
    const text = "In the beginning God made the heavens and the earth.";
    const groups = carryOver(from, text);
    expect(groups).toEqual([
      { greek: [1], readable: [1] },
      { greek: [], readable: [2] }, // "[the]" kept as "the"
      { greek: [2], readable: [3] },
      { greek: [4, 5], readable: [4] }, // "made" moved: the diff keeps "God"
      { greek: [6, 7], readable: [6] }, // "heaven" changed to "heavens"
      { greek: [8], readable: [8] },
      { greek: [9, 10], readable: [9, 10] },
    ]);
    expect(coverage([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 10, groups)).toEqual({
      greek: [3],
      readable: [5, 7],
      complete: false,
    });
  });

  it("drops a group whose words are all gone, leaving its Greek", () => {
    const groups = carryOver(
      {
        text: "and he went",
        groups: [
          { greek: [1], readable: [1] },
          { greek: [2, 3], readable: [2, 3] },
        ],
      },
      "Then"
    );
    expect(groups).toEqual([]);
  });

  it("stores each group's lemmas, forms and English", () => {
    const words = [
      { n: 1, word: "Ἐν", lemma: "ἐν" },
      { n: 2, word: "ἀρχῇ", lemma: "ἀρχή" },
      { n: 3, word: "Ξυζ" },
    ];
    expect(
      storedGroups(words, "In the beginning", [
        { greek: [2, 1], readable: [3, 1] },
        { greek: [], readable: [2] },
        { greek: [3], readable: [] },
      ])
    ).toEqual([
      {
        greek: [1, 2],
        readable: [1, 3],
        lemmas: "ἐν ἀρχή",
        forms: "ἐν ἀρχῇ",
        english: "In beginning",
      },
      { greek: [], readable: [2], lemmas: null, forms: null, english: "the" },
    ]);
    expect(storedGroups(words, "X", [{ greek: [3], readable: [1] }])[0]!.lemmas).toBe("=ξυζ");
    expect(formKey({ word: "Θεὸς" })).toBe(formKey({ word: "θεός" }));
  });
});

describe("the alignment editor", () => {
  const all = { greek: [1, 2, 3], readable: [1, 2, 3, 4] };
  const start = [{ greek: [1, 2], readable: [1, 2] }];
  it("pairs the selected words, moving them out of their groups", () => {
    expect(applyAlign(start, "pair", { greek: [2, 3], readable: [3] }, all)).toEqual([
      { greek: [1], readable: [1, 2] },
      { greek: [2, 3], readable: [3] },
    ]);
    // A group left with no English is dropped, its Greek unassigned.
    expect(applyAlign(start, "pair", { greek: [3], readable: [1, 2] }, all)).toEqual([
      { greek: [3], readable: [1, 2] },
    ]);
  });

  it("marks supplied English, pairs the whole verse and unpairs", () => {
    expect(applyAlign(start, "supplied", { greek: [], readable: [4] }, all)).toEqual([
      ...start,
      { greek: [], readable: [4] },
    ]);
    expect(applyAlign(start, "whole", { greek: [], readable: [] }, all)).toEqual([all]);
    expect(applyAlign(start, "unpair", { greek: [], readable: [] }, all, 0)).toEqual([]);
  });

  it("says what to select when a pair can't be made", () => {
    expect(applyAlign(start, "pair", { greek: [3], readable: [] }, all)).toMatch(/English words/);
    expect(applyAlign(start, "pair", { greek: [], readable: [3] }, all)).toMatch(/Greek words too/);
    expect(applyAlign(start, "supplied", { greek: [3], readable: [3] }, all)).toMatch(
      /no Greek behind it/
    );
  });
});

describe("onWords", () => {
  it("takes words the verse no longer has out of their groups (#452)", () => {
    const groups = [
      { greek: [1, 2], readable: [1] },
      { greek: [3], readable: [2, 3] },
      { greek: [], readable: [4] },
    ];
    expect(onWords(groups, [1, 4])).toEqual([
      { greek: [1], readable: [1] },
      { greek: [], readable: [4] },
    ]);
    expect(onWords(groups, [1, 2, 3])).toEqual(groups);
  });
});
