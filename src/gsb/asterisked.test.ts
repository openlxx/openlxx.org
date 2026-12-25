// The asterisked spans (#222 rule 2): which of our words the print puts under
// a Greek manuscript's asterisk, whatever the row's kind, and how sure it is.

import { describe, expect, it } from "vitest";
import { ASTERISKED_HEADER, asteriskedSpans, bookText, reach, type Source } from "./asterisked.js";
import { ROWS_HEADER } from "./swete-apparatus.js";
import type { ApparatusRow } from "./witnesses.js";

// book|ref|leaf|line|note|lemma|common|words|matched|witness|kind|op|reading|marks|status
const row = (line: string): ApparatusRow =>
  Object.fromEntries(ROWS_HEADER.split("\t").map((c, i) => [c, line.split("|")[i] ?? ""]));

const verse = (cv: string, words: string) =>
  words.split(" ").map((word, i) => ({ cv, n: i + 1, word }));
const text = bookText([
  ...verse("1:1", "καὶ ἦλθεν εἰς τὸν οἶκον αὐτοῦ"),
  ...verse("1:2", "καὶ εἶπεν ὁ λαὸς πρὸς αὐτόν"),
]);

/** The report's `ref#words class` of LINES, notes of SOURCE. */
const report = (source: Source, ...lines: readonly string[]) =>
  asteriskedSpans("job", text, {
    swete: [],
    "holmes-parsons": [],
    [source]: lines.map(row),
  }).map(({ row: r }) => Object.fromEntries(ASTERISKED_HEADER.map((c, i) => [c, r[i]])));
const spans = (source: Source, ...lines: readonly string[]) =>
  report(source, ...lines).map((r) => `${r.ref}#${r.words} ${r.class}`);

describe("reach", () => {
  it.each([
    ["habet sub ※", "whole", ""],
    ["sub ※; printed cum ※ signat IV", "whole", ""],
    ["habet αυτου sub ※ 88", "part", "αυτου"],
    ["printed ※ την: Γαβαων IV", "part", "την"],
    ["sub ※; αυτω alone under the sign", "part", "αυτω"],
    ["printed (88. cum ※ ante εκει)", "from", "εκει"],
    ["sub ※; ※ præmittit V.", "from", ""],
    ["cum omn. nisi τῆς γῆς sub ※", "but", "τῆς γῆς"],
  ] as const)("%s", (marks, kind, words) => {
    expect(reach(marks, "※")).toEqual([{ kind, words }]);
  });

  it("finds no sign where the witness lacks it, or has the other one", () => {
    expect(reach("+ eadem, sine asterisco", "※")).toEqual([]);
    expect(reach("(om ※)", "※")).toEqual([]);
    expect(reach("sub ÷", "※")).toEqual([]);
    expect(reach("sub ∸", "÷")).toHaveLength(1);
  });
});

describe("asteriskedRows", () => {
  it("compares the signed words with ours, whatever the row's kind", () => {
    // The lemma's own words; the same words in a `substitution`; a whole verse.
    expect(
      spans(
        "holmes-parsons",
        "job|1:1|9|1|1|εἰς τὸν οἶκον|1:1|3-5|εἰς τὸν οἶκον|248|agrees|||habet sub ※|ok",
        "job|1:1|9|1|2|ἦλθεν|1:1|2|ἦλθεν|137|substitution||ηλθε|sub ※|ok",
        "job|1:2|9|2|1|Tot. com.|1:2|1-6||248|substitution||Tot. com.|habet sub ※|ok"
      )
    ).toEqual(["1:1#2 clear", "1:1#3-5 clear", "1:2#1-6 clear"]);
    // Another word; words we do not have.
    expect(
      spans(
        "holmes-parsons",
        "job|1:1|9|1|1|οἶκον|1:1|5|οἶκον|248|substitution||αγρον|sub ※|ok",
        "job|1:1|9|1|1|οἶκον|1:1|5|οἶκον|248|addition|+|τον μεγαν|sub ※|ok"
      )
    ).toEqual([]);
  });

  it("finds an addition to the Sixtine that our text has at that place", () => {
    const addition = (reading: string) =>
      `job|1:1|9|1|1|οἶκον|1:1|5|οἶκον|IV|addition|+|${reading}|sub ※; printed + idem|ok`;
    expect(spans("holmes-parsons", addition("αυτου"))).toEqual(["1:1#6 clear"]);
    expect(spans("holmes-parsons", addition("ηλθεν"))).toEqual([]);
  });

  it("covers only the words the print puts under the sign", () => {
    const part = "job|1:1|9|1|1|εἰς τὸν οἶκον|1:1|3-5||88|agrees|||habet τον sub ※ 88|ok";
    expect(spans("holmes-parsons", part)).toEqual(["1:1#4 clear"]);
  });

  it("takes a passage to the end it names", () => {
    const passage = (lemma: string) =>
      `job|1:1|9|1|1|${lemma}|1:1|3|εἰς|248|agrees|||habet sub ※|ok`;
    expect(spans("holmes-parsons", passage("εἰς &c. ad fin. com."))).toEqual(["1:1#3-6 clear"]);
    expect(spans("holmes-parsons", passage("εἰς — ὁ λαὸς in com. seq."))).toEqual([
      "1:1#3-1:2#4 clear",
    ]);
  });

  it("covers a verse inside a passage whole, though its first or last words differ", () => {
    const verse = (marks: string) =>
      `job|1:2|9|1|1|Εἶτα — αὐτοῖς|1:2|||248|substitution||Εἶτα — αὐτοῖς|habet sub ※; ${marks}|ok`;
    expect(
      spans("holmes-parsons", verse("printed καὶ &c. ad fin. 3. at 1:1: split at the verse"))
    ).toEqual(["1:2#1-6 clear"]);
    expect(
      spans("holmes-parsons", verse("printed Εἶτα &c. ad fin. 3.: split at the verse"))
    ).toEqual(["1:2#1-6 unclear"]);
  });

  it("is unclear where the end, the place or the words are not sure", () => {
    const [start, differs] = report(
      "holmes-parsons",
      "job|1:1|9|1|1|εἰς τὸν|1:1|3-4||V|agrees|||※ præmittit V.|ok",
      "job|1:2|9|1|1|ὁ λαὸς|1:2|3-4||88|substitution||πας ο λαος|sub ※|ok"
    );
    expect(start).toMatchObject({ words: "3-4", exact: "no", class: "unclear" });
    expect(start.reason).toMatch(/begins, not where it ends/);
    expect(differs).toMatchObject({ words: "3-4", exact: "no", class: "unclear" });
  });

  it("takes the margin's words where the text lacks them", () => {
    const [margin] = report(
      "swete",
      "job|1:1|9|1|1|{αὐτοῦ}|1:1|6|αὐτοῦ|Qᵐᵍ|omission|om|αυτου|hab sub ※|ok"
    );
    expect(margin).toMatchObject({ words: "6", class: "clear" });
    expect(margin.reason).toMatch(/margin/);
  });

  it("gives a sign in brackets to the reading before it, not to our word", () => {
    // `αὐτοῦ] + μονου Q (sub ※ Q?)`; `αὐτοῦ] om Q* (hab sub ※ Qᵐᵍ)`
    const sign = "job|1:1|9|1|1|αυτου|1:1|6|αὐτοῦ|Q?|agrees|||sub ※|ok";
    const base = (rest: string) => `job|1:1|9|1|1|αυτου|1:1|6|αὐτοῦ|${rest}||ok`;
    expect(spans("swete", base("Q|addition|+|μονου"), sign)).toEqual([]);
    expect(spans("swete", base("A|addition|+|μονου"), sign)).toEqual(["1:1#6 clear"]);
    expect(spans("swete", base("Q*|omission|om|αυτου"), sign)).toEqual(["1:1#6 clear"]);
  });

  it("is unclear for a corrector's sign in ℵ, A or B, though the words are exact", () => {
    expect(
      report("swete", "job|1:1|9|1|1|{αὐτοῦ}|1:1|6|αὐτοῦ|ℵᶜ·ᵃ|agrees|||※|ok")[0]
    ).toMatchObject({ exact: "yes", class: "unclear" });
  });

  it("leaves out a reading credited to the Three (rule 21)", () => {
    const line = (marks: string) => `job|1:1|9|1|1|αὐτοῦ|1:1|6|αὐτοῦ|86|agrees|||${marks}|ok`;
    expect(spans("holmes-parsons", line("sub ※; printed Α. Σ. Θ. Ο. ※ αυτου 86."))).toEqual([]);
  });

  it("puts the witnesses of a span in one row, with those that mark it with an obelus", () => {
    const line = (witness: string, marks: string) =>
      `job|1:1|9|1|1|αὐτοῦ|1:1|6|αὐτοῦ|${witness}|agrees|||${marks}|ok`;
    expect(
      report("holmes-parsons", line("88", "sub ※"), line("22", "sub ※"), line("IV", "sub ÷"))
    ).toMatchObject([{ witnesses: "88, 22", obelus: "IV", class: "clear" }]);
  });

  it("takes a verse numbered elsewhere from the places read by hand (1 Esdras 8:40)", () => {
    const esdras = bookText([
      ...Array.from({ length: 32 }, (_, i) => ({ cv: "8:42", n: i + 1, word: "λόγος" })),
    ]);
    const r = row(
      "1esd|8:40|34|11|1|Ἐκ — ἑβδομήκοντα||||64|substitution||Ἐκ — ἑβδομήκοντα|habet totum comma sub ※|unmatched"
    );
    const [span] = asteriskedSpans("1esd", esdras, { swete: [], "holmes-parsons": [r] });
    expect(span.row.slice(1, 3)).toEqual(["8:42", "22-32"]);
    expect(span.clear).toBe(true);
  });
});
