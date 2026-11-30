// The tests of scripts/lib/test/gsb-translation/test.scm in jamesaorson/ursinia,
// carried over one for one: each translation-file rule fires on a small
// broken verse and stays quiet on a good one.

import { describe, expect, it } from "vitest";
import { type Datum, readAll, Sym } from "./sexp.js";
import {
  checkAvoid,
  checkChapter,
  checkGlosses,
  checkGlossFiles,
  chapterFileNumber,
  type Glosses,
  parseAvoid,
  parseGlosses,
  stripSupplied,
  type TableVerse,
  verseUses,
  type WordRow,
} from "./translation.js";

/** Scheme data from text, as Guile's quote would give it. */
const q = (text: string): Datum[] => readAll(text);
const q1 = (text: string): Datum => q(text)[0];

const row = (
  n: number,
  text: string,
  post: string,
  lemma: string,
  flags: string[] = []
): WordRow => ({
  n,
  pre: "",
  text,
  post,
  lemma,
  strong: "",
  morph: "",
  flags,
});

// John 1:2-ish: Οὗτος ἦν ἐν ἀρχῇ πρὸς τὸν θεόν.
const verses: TableVerse[] = [
  [
    "john.1.2",
    [
      row(1, "Οὗτος", "", "οὗτος"),
      row(2, "ἦν", "", "εἰμί"),
      row(3, "ἐν", "", "ἐν"),
      row(4, "ἀρχῇ", "", "ἀρχή"),
      row(5, "πρὸς", "", "πρός"),
      row(6, "τὸν", "", "ὁ"),
      row(7, "θεόν", ".", "θεός", ["tr"]),
    ],
  ],
];

const glossForms = q(`
  (lemma "οὗτος" (sense this (gloss "this") (why "w")))
  (lemma "εἰμί" (sense be (gloss "be" "was") (why "w")))
  (lemma "ἐν" (sense in (gloss "in") (why "w")))
  (lemma "ἀρχή" (sense beginning (gloss "beginning") (why "w")))
  (lemma "πρός" (sense with (gloss "with") (why "w")))
  (lemma "ὁ" (sense the (gloss "the") (why "w")) (sense unrendered (gloss "") (why "w")))
  (lemma "θεός" (sense god (gloss "God") (readable "God") (why "w")))
  (lemma "Ἀδάμ" (sense name (gloss "Adam") (why "w")))
  (lemma "ὄνομα" (sense name (gloss "name") (why "w")))`);

const glosses = parseGlosses(glossForms);
const avoidForms = q(`(avoid "borne" (use "moving") (why "not natural English"))`);
const avoid = parseAvoid(avoidForms);

const goodLiteral = `(literal ("This" 1) ("[one]") ("was" 2) ("in" 3) ("[the]") ("beginning" 4) ("with" 5)
                              ("God." (6 unrendered) 7))`;

const lit = (body: string) => `(literal ${body})`;

/** A (verse 2 ...) form from the items' text. */
const verse = (...items: string[]): Datum => q1(`(verse 2 ${items.join(" ")})`);

function check(items: string[], g: Glosses = glosses): { errors: string[]; warnings: string[] } {
  const warnings: string[] = [];
  const errors = checkChapter("t.scm", "john", 1, [verse(...items)], verses, g, {
    avoid,
    warn: (w) => warnings.push(w),
  });
  return { errors, warnings };
}

const errors = (...items: string[]): string[] => check(items).errors;
const expectOk = (...items: string[]) => expect(errors(...items)).toEqual([]);
const expectProblem = (needle: string, ...items: string[]) =>
  expect(
    errors(...items).some((m) => m.includes(needle)),
    JSON.stringify(errors(...items))
  ).toBe(true);

describe("the concordance", () => {
  it("takes a good one", () => {
    expect(checkGlosses(glossForms)).toEqual([]);
  });

  it("reports a missing why and a lemma listed twice", () => {
    const errs = checkGlosses(
      q(`(lemma "x" (sense a (gloss "a"))) (lemma "x" (sense b (gloss "b") (why "w")))`)
    );
    expect(errs.some((e) => e.includes("why"))).toBe(true);
    expect(errs.some((e) => e.includes("twice"))).toBe(true);
  });

  it("names both files of a lemma listed twice, compared as NFC", () => {
    const nfd = "κατοικέω".normalize("NFD");
    const errs = checkGlossFiles([
      ["a.scm", q(`(lemma "κατοικέω" (sense dwell (gloss "dwell") (why "w")))`)],
      ["b.scm", q(`(lemma "${nfd}" (sense live (gloss "live") (why "w")))`)],
    ]);
    expect(errs).toEqual([
      `lemma ${nfd} is listed twice: a.scm and b.scm; merge its senses into the first entry`,
    ]);
  });

  it("reports a bad (readable ...)", () => {
    const errs = checkGlosses(q(`(lemma "x" (sense a (gloss "a") (readable 3) (why "w")))`));
    expect(errs.some((e) => e.includes("(readable ...)"))).toBe(true);
  });
});

describe("the readable-avoid list", () => {
  it("takes a good one and reports bad ones", () => {
    expect(checkAvoid(avoidForms)).toEqual([]);
    expect(checkAvoid(q(`(avoid "x" (use "y")) (avoid-word "x")`)).length).toBe(2);
  });
});

describe("checkChapter", () => {
  it("passes good verses", () => {
    expectOk("(status draft)", goodLiteral, '(readable "This one was in the beginning with God.")');
    expectOk(
      "(status reviewed)",
      goodLiteral,
      '(readable ("This one was" 1 2) ("in the beginning with God." 3 4 5 6 7))',
      '(note "v")',
      '(note 7 "w")'
    );
  });

  it("checks status and layers", () => {
    expectProblem("missing (status draft)", goodLiteral, '(readable "x")');
    expectProblem("status must be", "(status done)", goodLiteral, '(readable "x")');
    expectProblem("missing (readable", "(status draft)", goodLiteral);
    expectProblem("missing (literal", "(status draft)", '(readable "x")');
    expectProblem("unknown item", "(status draft)", goodLiteral, '(readable "x")', '(gloss "x")');
  });

  const shortLiteral = `(literal ("This" 1) ("[one]") ("was" 2) ("in" 3) ("[the]") ("beginning" 4) ("with" 5) ("the" (6 the)))`;

  it("checks coverage: word 7 dropped, then listed as untranslated", () => {
    expectProblem(
      "Greek word 7 (θεόν) is not translated",
      "(status draft)",
      shortLiteral,
      '(readable "x")'
    );
    expectOk("(status draft)", shortLiteral, '(readable "x")', '(untranslated (7 "test"))');
    expectProblem(
      "needs a reason",
      "(status draft)",
      shortLiteral,
      '(readable "x")',
      '(untranslated (7 ""))'
    );
  });

  it("checks brackets: wholly supplied, partly supplied, punctuation outside them", () => {
    expectProblem(
      "has Greek words",
      "(status draft)",
      lit(
        `("[This]" 1) ("was" 2) ("in" 3) ("[the]") ("beginning" 4) ("with" 5) ("God." (6 unrendered) 7)`
      ),
      '(readable "x")'
    );
    expectProblem(
      "has Greek words",
      "(status draft)",
      lit(
        `("[This]." 1) ("was" 2) ("in" 3) ("[the]") ("beginning" 4) ("with" 5) ("God." (6 unrendered) 7)`
      ),
      '(readable "x")'
    );
    expectProblem(
      "has no Greek words",
      "(status draft)",
      lit(
        `("This" 1) ("one") ("was" 2) ("in" 3) ("[the]") ("beginning" 4) ("with" 5) ("God." (6 unrendered) 7)`
      ),
      '(readable "x")'
    );
    expectOk(
      "(status draft)",
      lit(
        `("This [one]" 1) ("was" 2) ("in [the] beginning" 3 4) ("with" 5) ("God" (6 unrendered) 7) ("[indeed].")`
      ),
      '(readable "x")'
    );
    expectProblem(
      "unbalanced or nested",
      "(status draft)",
      lit(
        `("This [one" 1) ("was" 2) ("in" 3) ("[the]") ("beginning" 4) ("with" 5) ("God." (6 unrendered) 7)`
      ),
      '(readable "x")'
    );
    expectProblem(
      "unbalanced or nested",
      "(status draft)",
      lit(
        `("This" 1) ("[[one]]") ("was" 2) ("in" 3) ("[the]") ("beginning" 4) ("with" 5) ("God." (6 unrendered) 7)`
      ),
      '(readable "x")'
    );
  });

  it("checks articles: unbracketed the/a need Greek behind them; bracketed ones do not", () => {
    expectProblem(
      "no Greek article",
      "(status draft)",
      lit(
        `("This" 1) ("[one]") ("was" 2) ("in" 3) ("the beginning" 4) ("with" 5) ("God." (6 unrendered) 7)`
      ),
      '(readable "x")'
    );
    expectProblem(
      "indefinite article",
      "(status draft)",
      lit(
        `("This" 1) ("[one]") ("was" 2) ("in" 3) ("a beginning" 4) ("with" 5) ("God." (6 unrendered) 7)`
      ),
      '(readable "x")'
    );
    expectOk(
      "(status draft)",
      lit(
        `("This" 1) ("[one]") ("was" 2) ("in" 3) ("[a] beginning" 4) ("with" 5) ("God." (6 unrendered) 7)`
      ),
      '(readable "x")'
    );
  });

  it("checks senses and glosses; a bare number means the first sense listed", () => {
    const bare = lit(
      `("This" 1) ("[one]") ("was" 2) ("in" 3) ("[the]") ("beginning" 4) ("with" 5) ("God." 6 7)`
    );
    expectProblem("(the default: first listed)", "(status draft)", bare, '(readable "x")');
    const unrenderedFirst = parseGlosses(
      glossForms.map((f) =>
        (f as Datum[])[1] === "ὁ"
          ? q1(
              `(lemma "ὁ" (sense unrendered (gloss "") (why "w")) (sense the (gloss "the") (why "w")))`
            )
          : f
      )
    );
    expect(check(["(status draft)", bare, '(readable "x")'], unrenderedFirst).errors).toEqual([]);
    expectProblem(
      "has no sense",
      "(status draft)",
      lit(
        `("This" 1) ("[one]") ("was" 2) ("in" 3) ("[the]") ("beginning" 4) ("with" 5) ("God." (6 nope) 7)`
      ),
      '(readable "x")'
    );
    expectProblem(
      "holds none of its glosses",
      "(status draft)",
      lit(
        `("This" 1) ("[one]") ("was" 2) ("in" 3) ("[the]") ("start" 4) ("with" 5) ("God." (6 unrendered) 7)`
      ),
      '(readable "x")'
    );
  });

  const splitLiteral = lit(
    `("This" 1) ("[one]") ("was" 2) ("along" 5) ("in" 3) ("[the]") ("beginning" 4) ("with" (cont 5)) ("God." (6 unrendered) 7)`
  );

  it("checks continuations: (cont N) carries word N's English on in a later segment", () => {
    expectOk(
      "(status draft)",
      splitLiteral,
      '(readable ("This one was" 1 2) ("along" 5) ("in the beginning" 3 4) ("with" (cont 5)) ("God." 6 7))'
    );
    expectProblem(
      "holds none of its glosses",
      "(status draft)",
      lit(
        `("This" 1) ("[one]") ("was" 2) ("along" 5) ("in" 3) ("[the]") ("beginning" 4) ("God." (6 unrendered) 7)`
      ),
      '(readable "x")'
    );
    expectProblem(
      "no earlier segment aligns word 5",
      "(status draft)",
      lit(
        `("This" 1) ("[one]") ("was" 2) ("with" (cont 5)) ("in" 3) ("[the]") ("beginning" 4) ("along" 5) ("God." (6 unrendered) 7)`
      ),
      '(readable "x")'
    );
    expectProblem(
      "both aligns and continues",
      "(status draft)",
      lit(
        `("This" 1) ("[one]") ("was" 2) ("with" 5 (cont 5)) ("in" 3) ("[the]") ("beginning" 4) ("God." (6 unrendered) 7)`
      ),
      '(readable "x")'
    );
    expectProblem(
      "which this verse does not have",
      "(status draft)",
      lit(
        `("This" 1) ("[one]") ("was" 2) ("with" 5) ("in" 3) ("[the]") ("beginning" 4) ("God." (6 unrendered) 7) ("too" (cont 9))`
      ),
      '(readable "x")'
    );
    expectProblem(
      "Greek word 5 (πρὸς) is not translated",
      "(status draft)",
      lit(
        `("This" 1) ("[one]") ("was" 2) ("in" 3) ("[the]") ("beginning" 4) ("with" (cont 2)) ("God." (6 unrendered) 7)`
      ),
      '(readable "x")'
    );
  });

  it("lists a verse's uses with their senses and English", () => {
    const uses = verseUses(verse("(status draft)", splitLiteral) as Datum[], verses[0][1], glosses);
    expect(uses.find((u) => u.n === 5)).toEqual({
      n: 5,
      lemma: "πρός",
      sense: new Sym("with"),
      isDefault: true,
      english: "along … with",
    });
    expect(uses.find((u) => u.n === 6)).toEqual({
      n: 6,
      lemma: "ὁ",
      sense: new Sym("unrendered"),
      isDefault: false,
      english: "God.",
    });
  });

  it("checks word numbers and refs", () => {
    expectProblem(
      "aligned twice",
      "(status draft)",
      lit(
        `("This" 1) ("[one]") ("was" 2) ("in" 3) ("[the]") ("beginning" 4) ("with" 5) ("God." (6 unrendered) 7 7)`
      ),
      '(readable "x")'
    );
    expectProblem("does not have", "(status draft)", goodLiteral, '(readable "x")', '(note 9 "w")');
    const e = checkChapter("t.scm", "john", 1, q("(verse 99 (status draft))"), verses, glosses);
    expect(e.some((m) => m.includes("no such verse"))).toBe(true);
  });

  describe("keeps the source's ambiguity", () => {
    it("1. reports a demonstrative as a personal pronoun or name, in either aligned layer", () => {
      expectProblem(
        "renders the demonstrative οὗτος (word 1, Οὗτος)",
        "(status draft)",
        lit(
          `("He" 1) ("was" 2) ("in" 3) ("[the]") ("beginning" 4) ("with" 5) ("God." (6 unrendered) 7)`
        ),
        '(readable "x")'
      );
      expectProblem(
        'readable segment "He was" renders the demonstrative',
        "(status draft)",
        goodLiteral,
        '(readable ("He was" 1 2) ("in the beginning with God." 3 4 5 6 7))'
      );
      expectOk(
        "(status draft)",
        lit(
          `("This" 1) ("[one]") ("he" (cont 1)) ("was" 2) ("in" 3) ("[the]") ("beginning" 4) ("with" 5) ("God." (6 unrendered) 7)`
        ),
        '(readable "x")'
      );
    });

    it("2. reports a name with no word for it behind the segment", () => {
      expectProblem(
        'says "God", but its Greek (ἦν) has no θεός',
        "(status draft)",
        lit(
          `("This" 1) ("[one]") ("God was" 2) ("in" 3) ("[the]") ("beginning" 4) ("with" 5) ("him." (6 unrendered) 7)`
        ),
        '(readable "x")'
      );
      expectProblem(
        'says "Adam", but its Greek (none: the segment is supplied)',
        "(status draft)",
        lit(
          `("This" 1) ("[Adam]") ("was" 2) ("in" 3) ("[the]") ("beginning" 4) ("with" 5) ("God." (6 unrendered) 7)`
        ),
        '(readable "x")'
      );
      expectProblem(
        'readable segment "Adam was" says "Adam"',
        "(status draft)",
        goodLiteral,
        '(readable ("Adam was" 1 2) ("in the beginning with God." 3 4 5 6 7))'
      );
      expectOk(
        "(status draft)",
        goodLiteral,
        '(readable "This name was in the beginning with God.")'
      );
    });

    it("2a. takes a name spelled like an ordinary gloss word for that word when it opens the segment", () => {
      const g = parseGlosses([
        ...glossForms,
        ...q(`(lemma "Ὤν" (sense name (gloss "On") (why "w")))
              (lemma "ἐπί" (sense on (gloss "on") (why "w")))`),
      ]);
      const at = (seg: string) =>
        check(
          [
            "(status draft)",
            lit(
              `("This" 1) ("[one]") ("was" 2) ("in" 3) (${seg} 4) ("with" 5) ("God." (6 unrendered) 7)`
            ),
            '(readable "x")',
          ],
          g
        ).errors;
      expect(at('"On beginning"')).toEqual([]);
      expect(at('"beginning On"').some((m) => m.includes('says "On"'))).toBe(true);
    });

    it("2b. takes a name from a lemma's second sense as that lemma's, and not \"I\" for a name", () => {
      const g = parseGlosses(
        q(`(lemma "Θαμνά" (sense name (gloss "Timna") (why "w")) (sense timnah (gloss "Timnah") (why "w")))
           (lemma "Θαμνᾶθα" (sense name (gloss "Timnah") (why "w")))
           (lemma "ἐγώ" (sense i (gloss "I") (why "w")))
           (lemma "λαλέω" (sense speak (gloss "speak") (why "w")))`)
      );
      const vs: TableVerse[] = [
        ["gen.38.12", [row(1, "Θαμνά", "", "Θαμνά"), row(2, "λαλήσω", "", "λαλέω")]],
      ];
      const e = checkChapter(
        "t.scm",
        "gen",
        38,
        q(
          `(verse 12 (status draft) (literal ("Timnah" (1 timnah)) ("I will speak" 2)) (readable "x"))`
        ),
        vs,
        g,
        { avoid }
      );
      expect(e).toEqual([]);
    });

    it("3. compares a plain readable layer with the literal: more names, a lost demonstrative", () => {
      expectProblem(
        'readable layer says "God" 2 times, the literal layer 1',
        "(status draft)",
        goodLiteral,
        '(readable "This one was in the beginning with God, God.")'
      );
      const { errors, warnings } = check([
        "(status draft)",
        goodLiteral,
        '(readable "He was in the beginning with God.")',
      ]);
      expect(errors).toEqual([]);
      expect(
        warnings.some((m) =>
          m.includes('warning: the literal layer points with "This" (Οὗτος, word 1)')
        )
      ).toBe(true);
    });
  });

  it("checks the words the readable layer avoids, plain and aligned", () => {
    expectProblem(
      'readable layer uses "borne"; write "moving"',
      "(status draft)",
      goodLiteral,
      '(readable "This one was borne in the beginning.")'
    );
    expectProblem(
      'readable layer uses "borne"',
      "(status draft)",
      goodLiteral,
      '(readable ("This one was Borne" 1 2) ("in the beginning with God." 3 4 5 6 7))'
    );
    expectOk(
      "(status draft)",
      goodLiteral,
      '(readable "This one was stubborne in the beginning with God.")'
    );
  });
});

// Beyond the Guile tests: details the port must keep exactly.
describe("details", () => {
  it("prints a message word for word as the Guile does", () => {
    expect(
      errors(
        "(status draft)",
        `(literal ("This" 1) ("[one]") ("was" 2) ("along" 5) ("in" 3) ("[the]") ("start" 4) ("with" (cont 5)) ("God." 6 7))`,
        '(readable "x")'
      )
    ).toEqual([
      't.scm: john.1.2: segment "start" renders ἀρχή (word 4) but holds none of its glosses for sense beginning (the default: first listed) ("beginning"); use the concordance gloss, name another sense (4 <sense>), or add a form/sense in data/lexicon/glosses.scm',
      't.scm: john.1.2: segment "God." renders ὁ (word 6) but holds none of its glosses for sense the (the default: first listed) ("the"); use the concordance gloss, name another sense (6 <sense>), or add a form/sense in data/lexicon/glosses.scm',
    ]);
  });

  it("treats only #f as false: an empty lemma in a ref is a lemma, and reported", () => {
    expectProblem(
      'has no lemma in the table; write (4 <sense> "<lemma>")',
      "(status draft)",
      lit(
        `("This" 1) ("[one]") ("was" 2) ("in" 3) ("[the]") ("beginning" (4 beginning "")) ("with" 5) ("God." (6 unrendered) 7)`
      ),
      '(readable "x")'
    );
  });

  it("strips supplied words and numbers chapter files", () => {
    expect(stripSupplied("of [the] field")).toBe("of  field");
    expect([
      chapterFileNumber("001.scm"),
      chapterFileNumber("book.scm"),
      chapterFileNumber("1.scm"),
    ]).toEqual([1, false, false]);
  });
});
