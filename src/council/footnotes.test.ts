import { describe, expect, it } from "vitest";
import { footnoteMark, parseFootnotes, plainText } from "./footnotes.js";

describe("parseFootnotes", () => {
  it("leaves plain text as it is", () => {
    expect(parseFootnotes("In the beginning God made")).toEqual({
      pieces: ["In the beginning God made"],
      plain: "In the beginning God made",
      footnotes: [],
      problem: null,
    });
    expect(parseFootnotes("")).toEqual({ pieces: [], plain: "", footnotes: [], problem: null });
  });

  it("reads one footnote: its words, its note and the words it covers", () => {
    expect(parseFootnotes("And [Moyses](Moses, in English Bibles) said,")).toEqual({
      pieces: ["And ", { words: "Moyses", note: "Moses, in English Bibles" }, " said,"],
      plain: "And Moyses said,",
      footnotes: [{ words: "Moyses", note: "Moses, in English Bibles", first: 2, last: 2 }],
      problem: null,
    });
  });

  it("reads several footnotes, over several words", () => {
    const parsed = parseFootnotes("[the sons of Israel](one note) went to [Aigyptos](another).");
    expect(parsed.plain).toBe("the sons of Israel went to Aigyptos.");
    expect(parsed.footnotes).toEqual([
      { words: "the sons of Israel", note: "one note", first: 1, last: 4 },
      { words: "Aigyptos", note: "another", first: 7, last: 7 },
    ]);
    expect(parsed.problem).toBeNull();
  });

  it("counts a word the footnote's words join as one word", () => {
    // "Moyses," is one word: the comma after the note joins it.
    const parsed = parseFootnotes('said "[Moyses](a note), come');
    expect(parsed.plain).toBe('said "Moyses, come');
    expect(parsed.footnotes[0]).toMatchObject({ first: 2, last: 2 });
  });

  it("leaves a bare [...] alone: supplied words are not footnotes", () => {
    expect(parseFootnotes("[one] flesh (and bone)")).toEqual({
      pieces: ["[one] flesh (and bone)"],
      plain: "[one] flesh (and bone)",
      footnotes: [],
      problem: null,
    });
    expect(parseFootnotes("[the] [lord](a note)").plain).toBe("[the] lord");
  });

  it("keeps supplied brackets and parentheses inside a footnote", () => {
    const parsed = parseFootnotes("[[the] lord](the name (κύριος) of God)");
    expect(parsed.footnotes).toEqual([
      { words: "[the] lord", note: "the name (κύριος) of God", first: 1, last: 2 },
    ]);
    expect(parsed.problem).toBeNull();
  });

  it("refuses malformed markup and says what to fix, keeping the text as it is", () => {
    const cases: [string, RegExp][] = [
      ["the [lord said", /"\[" has no "\]"/],
      ["the [lord](a note said", /no "\)" to end its note/],
      ["the [](a note) said", /no words/],
      ["the [ ](a note) said", /no words/],
      ["the [lord]() said", /no note/],
      ["the [lord]( ) said", /no note/],
      ["[the [lord](a) said](b)", /inside another/],
    ];
    for (const [text, problem] of cases) {
      const parsed = parseFootnotes(text);
      expect(parsed.problem, text).toMatch(problem);
      expect(parsed.footnotes, text).toEqual([]);
    }
    expect(parseFootnotes("the [lord said").plain).toBe("the [lord said");
  });
});

describe("plainText", () => {
  it("strips the markup, keeping the footnoted words", () => {
    expect(plainText("a [b c](d) e")).toBe("a b c e");
  });
});

describe("footnoteMark", () => {
  it("letters footnotes a to z, then aa", () => {
    expect([0, 1, 25, 26, 27].map(footnoteMark)).toEqual(["a", "b", "z", "aa", "ab"]);
  });
});
