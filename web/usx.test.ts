import { describe, expect, it } from "vitest";
import { inline, usjBook, usxBook } from "./usx.js";

const verse = (chapter: number, v: string, text: string, lead: string | null = null) => ({
  chapter,
  verse: v,
  swete_ref: null,
  english_ref: null,
  lead,
  text,
});

describe("USX and USJ", () => {
  it("reads a verse's USFM back as USJ: \\add, \\w and a footnote", () => {
    expect(
      inline(
        'In \\add the\\add* \\w ἀρχῇ|lemma="ἀρχή" strong="G0746"\\w*,\\f + \\fr 1:1 \\ft Or: \\add x\\add*\\f* end'
      )
    ).toEqual([
      "In ",
      { type: "char", marker: "add", content: ["the"] },
      " ",
      { type: "char", marker: "w", content: ["ἀρχῇ"], lemma: "ἀρχή", strong: "G0746" },
      ",",
      {
        type: "note",
        marker: "f",
        caller: "+",
        content: [
          { type: "char", marker: "fr", content: ["1:1"] },
          {
            type: "char",
            marker: "ft",
            content: ["Or: ", { type: "char", marker: "add", content: ["x"] }],
          },
        ],
      },
      " end",
    ]);
  });

  const usj = usjBook({ code: "ESG", name: "Esther", about: "test" }, [
    { ...verse(1, "1a", "A one"), swete_ref: "A:1", english_ref: "esther.11.2" },
    verse(1, "1", "One & <two>"),
    verse(1, "2", "Two"),
    verse(1, "3", "Three\n\\q2 more", "\\q1"),
  ]);

  it("writes a book as USJ: chapters, paragraphs and verse milestones with their numbers", () => {
    expect(usj.content!.slice(9)).toEqual([
      { type: "chapter", marker: "c", number: "11", sid: "ESG 11", pubnumber: "A" },
      {
        type: "para",
        marker: "p",
        content: [
          { type: "verse", marker: "v", number: "1", altnumber: "2", sid: "ESG 11:1" },
          "A one",
        ],
      },
      { type: "chapter", marker: "c", number: "1", sid: "ESG 1" },
      {
        type: "para",
        marker: "p",
        content: [
          { type: "verse", marker: "v", number: "1", sid: "ESG 1:1" },
          "One & <two>",
          " ",
          { type: "verse", marker: "v", number: "2", sid: "ESG 1:2" },
          "Two",
        ],
      },
      {
        type: "para",
        marker: "q1",
        content: [{ type: "verse", marker: "v", number: "3", sid: "ESG 1:3" }, "Three"],
      },
      { type: "para", marker: "q2", vid: "ESG 1:3", content: ["more"] },
    ]);
  });

  it("writes the same as USX, each verse and chapter closed where it ends", () => {
    expect(usxBook(usj).split("\n").slice(11)).toEqual([
      '<chapter number="11" style="c" sid="ESG 11" pubnumber="A"/>',
      '<para style="p"><verse number="1" style="v" altnumber="2" sid="ESG 11:1"/>A one<verse eid="ESG 11:1"/></para>',
      '<chapter eid="ESG 11"/>',
      '<chapter number="1" style="c" sid="ESG 1"/>',
      '<para style="p"><verse number="1" style="v" sid="ESG 1:1"/>One &amp; &lt;two&gt; <verse eid="ESG 1:1"/><verse number="2" style="v" sid="ESG 1:2"/>Two<verse eid="ESG 1:2"/></para>',
      '<para style="q1"><verse number="3" style="v" sid="ESG 1:3"/>Three</para>',
      '<para style="q2" vid="ESG 1:3">more<verse eid="ESG 1:3"/></para>',
      '<chapter eid="ESG 1"/>',
      "</usx>",
      "",
    ]);
  });
});
