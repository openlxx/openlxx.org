import { describe, expect, it } from "vitest";
import { anchor, locate } from "./anchors.js";

const verse = {
  words: [
    { n: 1, word: "ἐν" },
    { n: 2, word: "ἀρχῇ" },
    { n: 3, word: "ἐποίησεν" },
    { n: 4, word: "ὁ" },
    { n: 5, word: "θεὸς" },
  ],
  // English order: "in beginning God made", with a supplied "the" and the
  // article ὁ translated with θεὸς.
  segments: [
    { text: "in", ns: [1] },
    { text: "the", ns: [] },
    { text: "beginning", ns: [2] },
    { text: "God", ns: [4, 5] },
    { text: "made", ns: [3] },
  ],
};

describe("anchor", () => {
  it("anchors the whole verse without words", () => {
    expect(anchor("verse", verse, 0, 0)).toEqual({ first: null, last: null, quote: "" });
  });

  it("anchors one Greek word and a range by word number", () => {
    expect(anchor("greek", verse, 2, 2)).toEqual({ first: 2, last: 2, quote: "ἀρχῇ" });
    expect(anchor("greek", verse, 1, 3)).toEqual({ first: 1, last: 3, quote: "ἐν ἀρχῇ ἐποίησεν" });
  });

  it("anchors literal segments by the Greek words they translate", () => {
    // From "in" to "God": the supplied "the" is inside, the range ends on θεὸς.
    expect(anchor("literal", verse, 1, 5)).toEqual({
      first: 1,
      last: 5,
      quote: "in the beginning God",
    });
    // English order: "God made" ends on an earlier Greek word than it starts.
    expect(anchor("literal", verse, 4, 3)).toEqual({ first: 4, last: 3, quote: "God made" });
    // Any Greek word of a segment picks it out, and is stored as its first and last.
    expect(anchor("literal", verse, 5, 4)).toEqual({ first: 4, last: 5, quote: "God" });
  });

  it("anchors a word our text puts in by its number between two of Swete's (#452)", () => {
    const added = {
      words: [...verse.words.slice(0, 3), { n: 3.001, word: "Κύριος" }, ...verse.words.slice(3)],
      segments: [...verse.segments, { text: "lord", ns: [3.001] }],
    };
    expect(anchor("greek", added, 3, 3.001)).toEqual({
      first: 3,
      last: 3.001,
      quote: "ἐποίησεν Κύριος",
    });
    expect(anchor("literal", added, 3.001, 3.001)).toEqual({
      first: 3.001,
      last: 3.001,
      quote: "lord",
    });
    expect(anchor("greek", added, 3.002, 3.002)).toMatch(/Choose/);
  });

  it("anchors readable words by position in the version", () => {
    expect(anchor("readable", verse, 2, 3, "In  the\nbeginning God")).toEqual({
      first: 2,
      last: 3,
      quote: "the beginning",
    });
  });

  it("counts readable words with footnote markup stripped, so a footnote shifts nothing (#259)", () => {
    const plain = anchor("readable", verse, 2, 3, "In the beginning God");
    expect(anchor("readable", verse, 2, 3, "In [the beginning](a note, two words) God")).toEqual(
      plain
    );
    expect(locate("readable", verse, 4, 4, "In the [beginning](note) God")?.quote).toBe("God");
  });

  it("refuses words that are not there or a range that runs backward", () => {
    expect(anchor("greek", verse, 0, 2)).toMatch(/Choose/);
    expect(anchor("greek", verse, 4, 6)).toMatch(/Choose/);
    expect(anchor("greek", verse, 3, 1)).toMatch(/Choose/);
    expect(anchor("literal", verse, 3, 1)).toMatch(/Choose/);
    expect(anchor("readable", verse, 1, 5, "In the beginning")).toMatch(/Choose/);
    expect(anchor("readable", verse, 1, 1)).toMatch(/Choose/);
  });
});

describe("locate", () => {
  it("finds a range in the current text, or null once it is gone", () => {
    expect(locate("greek", verse, 2, 3)).toEqual({ start: 1, end: 2, quote: "ἀρχῇ ἐποίησεν" });
    expect(locate("greek", { ...verse, words: verse.words.slice(0, 2) }, 2, 3)).toBeNull();
    expect(locate("literal", verse, 1, 2)).toEqual({ start: 0, end: 2, quote: "in the beginning" });
  });
});
