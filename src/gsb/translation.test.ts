// The tests of scripts/lib/test/gsb-translation/test.scm in jamesaorson/ursinia,
// carried over one for one: each translation-file rule fires on a small
// broken verse and stays quiet on a good one. The verses and concordance
// entries are written as in the YAML files, read without the schema check so
// a test can break them, as ./data-yaml.js maps them.

import YAML from "yaml";
import { describe, expect, it } from "vitest";
import { fromYaml } from "./data-yaml.js";
import { type Datum, Sym } from "./datum.js";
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

const S = (name: string) => new Sym(name);

/** Concordance entries written as in data/lexicon/glosses/ (YAML). */
const glossesFrom = (text: string): Datum[] => fromYaml("glosses", YAML.parse(text));

/** A segment as in the YAML files: ["english", ref, ...]. */
type Seg = unknown[];

/** A verse's items as in data/translation/ (YAML keys: status, literal, readable, untranslated, notes). */
type Items = Record<string, unknown>;

/** The verse form of (verse N ITEMS), with EXTRA items the YAML could not hold appended. */
const verseForm = (n: number, items: Items, ...extra: Datum[]): Datum => [
  ...(fromYaml("translation", [{ verse: n, ...items }])[0] as Datum[]),
  ...extra,
];
const verse = (items: Items, ...extra: Datum[]): Datum => verseForm(2, items, ...extra);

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

const glossForms = glossesFrom(`
- {lemma: "οὗτος", senses: [{sense: this, gloss: ["this"], why: "w"}]}
- {lemma: "εἰμί", senses: [{sense: be, gloss: ["be", "was"], why: "w"}]}
- {lemma: "ἐν", senses: [{sense: in, gloss: ["in"], why: "w"}]}
- {lemma: "ἀρχή", senses: [{sense: beginning, gloss: ["beginning"], why: "w"}]}
- {lemma: "πρός", senses: [{sense: with, gloss: ["with"], why: "w"}]}
- {lemma: "ὁ", senses: [{sense: the, gloss: ["the"], why: "w"}, {sense: unrendered, gloss: [""], why: "w"}]}
- {lemma: "θεός", senses: [{sense: god, gloss: ["God"], readable: "God", why: "w"}]}
- {lemma: "Ἀδάμ", senses: [{sense: name, gloss: ["Adam"], why: "w"}]}
- {lemma: "ὄνομα", senses: [{sense: name, gloss: ["name"], why: "w"}]}`);

const glosses = parseGlosses(glossForms);
const avoidForms = fromYaml("readable-avoid", [
  { avoid: "borne", use: "moving", why: "not natural English" },
]);
const avoid = parseAvoid(avoidForms);

/** The literal layer of John 1:2 with segment I (0-based) replaced by SEGS, or as it is. */
const goodLiteral: Seg[] = [
  ["This", 1],
  ["[one]"],
  ["was", 2],
  ["in", 3],
  ["[the]"],
  ["beginning", 4],
  ["with", 5],
  ["God.", [6, "unrendered"], 7],
];

function check(form: Datum, g: Glosses = glosses): { errors: string[]; warnings: string[] } {
  const warnings: string[] = [];
  const errors = checkChapter("t.yaml", "john", 1, [form], verses, g, {
    avoid,
    warn: (w) => warnings.push(w),
  });
  return { errors, warnings };
}

const errors = (items: Items, ...extra: Datum[]): string[] => check(verse(items, ...extra)).errors;
const expectOk = (items: Items, ...extra: Datum[]) => expect(errors(items, ...extra)).toEqual([]);
const expectProblem = (needle: string, items: Items, ...extra: Datum[]) =>
  expect(
    errors(items, ...extra).some((m) => m.includes(needle)),
    JSON.stringify(errors(items, ...extra))
  ).toBe(true);
/** A draft verse with LITERAL and the readable layer "x". */
const draft = (literal: Seg[]): Items => ({ status: "draft", literal, readable: "x" });

describe("the concordance", () => {
  it("takes a good one", () => {
    expect(checkGlosses(glossForms)).toEqual([]);
  });

  it("reports a missing why and a lemma listed twice", () => {
    const errs = checkGlosses(
      glossesFrom(`
- {lemma: "x", senses: [{sense: a, gloss: ["a"]}]}
- {lemma: "x", senses: [{sense: b, gloss: ["b"], why: "w"}]}`)
    );
    expect(errs.some((e) => e.includes("why"))).toBe(true);
    expect(errs.some((e) => e.includes("twice"))).toBe(true);
  });

  it("names both files of a lemma listed twice, compared as NFC", () => {
    const nfd = "κατοικέω".normalize("NFD");
    const errs = checkGlossFiles([
      [
        "a.yaml",
        glossesFrom(`- {lemma: "κατοικέω", senses: [{sense: dwell, gloss: ["dwell"], why: "w"}]}`),
      ],
      [
        "b.yaml",
        glossesFrom(`- {lemma: "${nfd}", senses: [{sense: live, gloss: ["live"], why: "w"}]}`),
      ],
    ]);
    expect(errs).toEqual([
      `lemma ${nfd} is listed twice: a.yaml and b.yaml; merge its senses into the first entry`,
    ]);
  });

  it("reports a bad (readable ...)", () => {
    const errs = checkGlosses(
      glossesFrom(`- {lemma: "x", senses: [{sense: a, gloss: ["a"], readable: 3, why: "w"}]}`)
    );
    expect(errs.some((e) => e.includes("(readable ...)"))).toBe(true);
  });
});

describe("the readable-avoid list", () => {
  it("takes a good one and reports bad ones", () => {
    expect(checkAvoid(avoidForms)).toEqual([]);
    expect(
      checkAvoid([
        ...fromYaml("readable-avoid", [{ avoid: "x", use: "y" }]),
        [S("avoid-word"), "x"],
      ]).length
    ).toBe(2);
  });
});

/** goodLiteral with segment I replaced by SEGS. */
const swap = (i: number, ...segs: Seg[]): Seg[] => [
  ...goodLiteral.slice(0, i),
  ...segs,
  ...goodLiteral.slice(i + 1),
];

describe("checkChapter", () => {
  it("passes good verses", () => {
    expectOk({
      status: "draft",
      literal: goodLiteral,
      readable: "This one was in the beginning with God.",
    });
    expectOk({
      status: "reviewed",
      literal: goodLiteral,
      readable: [
        ["This one was", 1, 2],
        ["in the beginning with God.", 3, 4, 5, 6, 7],
      ],
      notes: ["v", { word: 7, note: "w" }],
    });
  });

  it("checks status and layers", () => {
    expectProblem("missing (status draft)", { literal: goodLiteral, readable: "x" });
    expectProblem("status must be", { status: "done", literal: goodLiteral, readable: "x" });
    expectProblem("missing (readable", { status: "draft", literal: goodLiteral });
    expectProblem("missing (literal", { status: "draft", readable: "x" });
    expectProblem("unknown item", draft(goodLiteral), [S("gloss"), "x"]);
  });

  const shortLiteral: Seg[] = [...goodLiteral.slice(0, 7), ["the", [6, "the"]]];

  it("checks coverage: word 7 dropped, then listed as untranslated", () => {
    expectProblem("Greek word 7 (θεόν) is not translated", draft(shortLiteral));
    expectOk({ ...draft(shortLiteral), untranslated: [{ word: 7, why: "test" }] });
    expectProblem("needs a reason", {
      ...draft(shortLiteral),
      untranslated: [{ word: 7, why: "" }],
    });
  });

  it("checks brackets: wholly supplied, partly supplied, punctuation outside them", () => {
    const noOne = goodLiteral.filter((s) => s[0] !== "[one]");
    expectProblem("has Greek words", draft([["[This]", 1], ...noOne.slice(1)]));
    expectProblem("has Greek words", draft([["[This].", 1], ...noOne.slice(1)]));
    expectProblem("has no Greek words", draft(swap(1, ["one"])));
    expectOk(
      draft([
        ["This [one]", 1],
        ["was", 2],
        ["in [the] beginning", 3, 4],
        ["with", 5],
        ["God", [6, "unrendered"], 7],
        ["[indeed]."],
      ])
    );
    expectProblem("unbalanced or nested", draft([["This [one", 1], ...noOne.slice(1)]));
    expectProblem("unbalanced or nested", draft(swap(1, ["[[one]]"])));
  });

  it("checks articles: unbracketed the/a need Greek behind them; bracketed ones do not", () => {
    const article = (text: string) => [
      ...goodLiteral.slice(0, 4),
      [text, 4],
      ...goodLiteral.slice(6),
    ];
    expectProblem("no Greek article", draft(article("the beginning")));
    expectProblem("indefinite article", draft(article("a beginning")));
    expectOk(draft(article("[a] beginning")));
  });

  it("checks senses and glosses; a bare number means the first sense listed", () => {
    const bare = swap(7, ["God.", 6, 7]);
    expectProblem("(the default: first listed)", draft(bare));
    const unrenderedFirst = parseGlosses(
      glossForms.map((f) =>
        (f as Datum[])[1] === "ὁ"
          ? glossesFrom(
              `- {lemma: "ὁ", senses: [{sense: unrendered, gloss: [""], why: "w"}, {sense: the, gloss: ["the"], why: "w"}]}`
            )[0]
          : f
      )
    );
    expect(check(verse(draft(bare)), unrenderedFirst).errors).toEqual([]);
    expectProblem("has no sense", draft(swap(7, ["God.", [6, "nope"], 7])));
    expectProblem("holds none of its glosses", draft(swap(5, ["start", 4])));
  });

  const splitLiteral: Seg[] = [
    ["This", 1],
    ["[one]"],
    ["was", 2],
    ["along", 5],
    ["in", 3],
    ["[the]"],
    ["beginning", 4],
    ["with", { cont: 5 }],
    ["God.", [6, "unrendered"], 7],
  ];
  /** splitLiteral less its segment I, with SEGS inserted at J. */
  const split = (drop: number[], at: number, ...segs: Seg[]): Seg[] => {
    const kept = splitLiteral.filter((_, k) => !drop.includes(k));
    return [...kept.slice(0, at), ...segs, ...kept.slice(at)];
  };

  it("checks continuations: (cont N) carries word N's English on in a later segment", () => {
    expectOk({
      status: "draft",
      literal: splitLiteral,
      readable: [
        ["This one was", 1, 2],
        ["along", 5],
        ["in the beginning", 3, 4],
        ["with", { cont: 5 }],
        ["God.", 6, 7],
      ],
    });
    expectProblem("holds none of its glosses", draft(split([7], 7)));
    expectProblem(
      "no earlier segment aligns word 5",
      draft([
        ["This", 1],
        ["[one]"],
        ["was", 2],
        ["with", { cont: 5 }],
        ["in", 3],
        ["[the]"],
        ["beginning", 4],
        ["along", 5],
        ["God.", [6, "unrendered"], 7],
      ])
    );
    expectProblem("both aligns and continues", draft(split([3, 7], 3, ["with", 5, { cont: 5 }])));
    expectProblem(
      "which this verse does not have",
      draft([...split([3, 7], 3, ["with", 5]), ["too", { cont: 9 }]])
    );
    expectProblem(
      "Greek word 5 (πρὸς) is not translated",
      draft(split([3, 7], 6, ["with", { cont: 2 }]))
    );
  });

  it("lists a verse's uses with their senses and English", () => {
    const uses = verseUses(
      verse({ status: "draft", literal: splitLiteral }) as Datum[],
      verses[0][1],
      glosses
    );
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
    expectProblem("aligned twice", draft(swap(7, ["God.", [6, "unrendered"], 7, 7])));
    expectProblem("does not have", { ...draft(goodLiteral), notes: [{ word: 9, note: "w" }] });
    const e = checkChapter(
      "t.yaml",
      "john",
      1,
      [verseForm(99, { status: "draft" })],
      verses,
      glosses
    );
    expect(e.some((m) => m.includes("no such verse"))).toBe(true);
  });

  describe("keeps the source's ambiguity", () => {
    it("1. reports a demonstrative as a personal pronoun or name, in either aligned layer", () => {
      expectProblem(
        "renders the demonstrative οὗτος (word 1, Οὗτος)",
        draft([["He", 1], ...goodLiteral.slice(2)])
      );
      expectProblem('readable segment "He was" renders the demonstrative', {
        status: "draft",
        literal: goodLiteral,
        readable: [
          ["He was", 1, 2],
          ["in the beginning with God.", 3, 4, 5, 6, 7],
        ],
      });
      expectOk(draft([["This", 1], ["[one]"], ["he", { cont: 1 }], ...goodLiteral.slice(2)]));
    });

    it("2. reports a name with no word for it behind the segment", () => {
      expectProblem(
        'says "God", but its Greek (ἦν) has no θεός',
        draft([...swap(2, ["God was", 2]).slice(0, 7), ["him.", [6, "unrendered"], 7]])
      );
      expectProblem(
        'says "Adam", but its Greek (none: the segment is supplied)',
        draft(swap(1, ["[Adam]"]))
      );
      expectProblem('readable segment "Adam was" says "Adam"', {
        status: "draft",
        literal: goodLiteral,
        readable: [
          ["Adam was", 1, 2],
          ["in the beginning with God.", 3, 4, 5, 6, 7],
        ],
      });
      expectOk({
        status: "draft",
        literal: goodLiteral,
        readable: "This name was in the beginning with God.",
      });
    });

    it("2a. takes a name spelled like an ordinary gloss word for that word when it opens the segment", () => {
      const g = parseGlosses([
        ...glossForms,
        ...glossesFrom(`
- {lemma: "Ὤν", senses: [{sense: name, gloss: ["On"], why: "w"}]}
- {lemma: "ἐπί", senses: [{sense: on, gloss: ["on"], why: "w"}]}`),
      ]);
      const at = (seg: string) =>
        check(verse(draft([...goodLiteral.slice(0, 4), [seg, 4], ...goodLiteral.slice(6)])), g)
          .errors;
      expect(at("On beginning")).toEqual([]);
      expect(at("beginning On").some((m) => m.includes('says "On"'))).toBe(true);
    });

    it("2b. takes a name from a lemma's second sense as that lemma's, and not \"I\" for a name", () => {
      const g = parseGlosses(
        glossesFrom(`
- {lemma: "Θαμνά", senses: [{sense: name, gloss: ["Timna"], why: "w"}, {sense: timnah, gloss: ["Timnah"], why: "w"}]}
- {lemma: "Θαμνᾶθα", senses: [{sense: name, gloss: ["Timnah"], why: "w"}]}
- {lemma: "ἐγώ", senses: [{sense: i, gloss: ["I"], why: "w"}]}
- {lemma: "λαλέω", senses: [{sense: speak, gloss: ["speak"], why: "w"}]}`)
      );
      const vs: TableVerse[] = [
        ["gen.38.12", [row(1, "Θαμνά", "", "Θαμνά"), row(2, "λαλήσω", "", "λαλέω")]],
      ];
      const e = checkChapter(
        "t.yaml",
        "gen",
        38,
        [
          verseForm(12, {
            status: "draft",
            literal: [
              ["Timnah", [1, "timnah"]],
              ["I will speak", 2],
            ],
            readable: "x",
          }),
        ],
        vs,
        g,
        { avoid }
      );
      expect(e).toEqual([]);
    });

    it("3. compares a plain readable layer with the literal: more names, a lost demonstrative", () => {
      expectProblem('readable layer says "God" 2 times, the literal layer 1', {
        status: "draft",
        literal: goodLiteral,
        readable: "This one was in the beginning with God, God.",
      });
      const { errors, warnings } = check(
        verse({
          status: "draft",
          literal: goodLiteral,
          readable: "He was in the beginning with God.",
        })
      );
      expect(errors).toEqual([]);
      expect(
        warnings.some((m) =>
          m.includes('warning: the literal layer points with "This" (Οὗτος, word 1)')
        )
      ).toBe(true);
    });
  });

  it("checks the words the readable layer avoids, plain and aligned", () => {
    expectProblem('readable layer uses "borne"; write "moving"', {
      status: "draft",
      literal: goodLiteral,
      readable: "This one was borne in the beginning.",
    });
    expectProblem('readable layer uses "borne"', {
      status: "draft",
      literal: goodLiteral,
      readable: [
        ["This one was Borne", 1, 2],
        ["in the beginning with God.", 3, 4, 5, 6, 7],
      ],
    });
    expectOk({
      status: "draft",
      literal: goodLiteral,
      readable: "This one was stubborne in the beginning with God.",
    });
  });
});

// Beyond the Guile tests: details the port must keep exactly.
describe("details", () => {
  it("prints a message word for word as the Guile does", () => {
    expect(
      errors(
        draft([
          ["This", 1],
          ["[one]"],
          ["was", 2],
          ["along", 5],
          ["in", 3],
          ["[the]"],
          ["start", 4],
          ["with", { cont: 5 }],
          ["God.", 6, 7],
        ])
      )
    ).toEqual([
      't.yaml: john.1.2: segment "start" renders ἀρχή (word 4) but holds none of its glosses for sense beginning (the default: first listed) ("beginning"); use the concordance gloss, name another sense (4 <sense>), or add a form/sense in data/lexicon/glosses/',
      't.yaml: john.1.2: segment "God." renders ὁ (word 6) but holds none of its glosses for sense the (the default: first listed) ("the"); use the concordance gloss, name another sense (6 <sense>), or add a form/sense in data/lexicon/glosses/',
    ]);
  });

  it("treats only #f as false: an empty lemma in a ref is a lemma, and reported", () => {
    expectProblem(
      'has no lemma in the table; write (4 <sense> "<lemma>")',
      draft(swap(5, ["beginning", [4, "beginning", ""]]))
    );
  });

  it("strips supplied words and numbers chapter files", () => {
    expect(stripSupplied("of [the] field")).toBe("of  field");
    expect(["001.yaml", "book.yaml", "1.yaml", "001.scm"].map(chapterFileNumber)).toEqual([
      1,
      false,
      false,
      false,
    ]);
  });
});
