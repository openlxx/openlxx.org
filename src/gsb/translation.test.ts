// The translation-file rules: each fires on a small broken verse and stays
// quiet on a good one. The verses and concordance entries are written as in
// the YAML files; what a schema rules out (a missing field, a wrong type) is
// checked against the schema itself.

import YAML from "yaml";
import { describe, expect, it } from "vitest";
import {
  type GlossEntry,
  type Kind,
  type TranslationVerse,
  schemaLine,
  yamlProblems,
} from "./data-yaml.js";
import {
  checkChapter,
  checkGlosses,
  checkGlossFiles,
  glossOrderProblems,
  checkGreekOnly,
  checkLoanwords,
  checkNames,
  chapterFileNumber,
  glossReasoning,
  otherSourceTerms,
  ourText,
  translationReasoning,
  type Glosses,
  parseGlosses,
  readableText,
  stripSupplied,
  textWordNumber,
  type TableVerse,
  verseUses,
  type WordRow,
} from "./translation.js";

/** Concordance entries written as in data/lexicon/glosses/ (YAML). */
const glossesFrom = (text: string): GlossEntry[] => YAML.parse(text) as GlossEntry[];

/** The schema problems of YAML entries TEXT as a file of KIND. */
function schemaProblems(kind: Kind, path: string, text: string): string[] {
  return yamlProblems(path, schemaLine(path, kind) + "\n" + text, kind);
}

/** A segment as in the YAML files: ["english", ref, ...]. */
type Seg = unknown[];

/** A verse's items as in data/translation/ (YAML keys: status, literal, readable, untranslated, notes). */
type Items = Record<string, unknown>;

/** The verse N with ITEMS. */
const verseForm = (n: number, items: Items): TranslationVerse =>
  ({ verse: n, ...items }) as unknown as TranslationVerse;
const verse = (items: Items): TranslationVerse => verseForm(2, items);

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

const glossEntries = glossesFrom(`
- {lemma: "οὗτος", senses: [{sense: this, gloss: ["this"], why: "w"}]}
- {lemma: "εἰμί", senses: [{sense: be, gloss: ["be", "was"], why: "w"}]}
- {lemma: "ἐν", senses: [{sense: in, gloss: ["in"], why: "w"}]}
- {lemma: "ἀρχή", senses: [{sense: beginning, gloss: ["beginning"], why: "w"}]}
- {lemma: "πρός", senses: [{sense: with, gloss: ["with"], why: "w"}]}
- {lemma: "ὁ", senses: [{sense: the, gloss: ["the"], why: "w"}, {sense: unrendered, gloss: [""], why: "w"}]}
- {lemma: "θεός", senses: [{sense: god, gloss: ["God"], why: "w"}]}
- {lemma: "Ἀδάμ", senses: [{sense: name, gloss: ["Adam"], why: "w"}]}
- {lemma: "ὄνομα", senses: [{sense: name, gloss: ["name"], why: "w"}]}`);

const glosses = parseGlosses(glossEntries);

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

function check(form: TranslationVerse, g: Glosses = glosses): { errors: string[] } {
  return { errors: checkChapter("t.yaml", "john", 1, [form], verses, g) };
}

const errors = (items: Items): string[] => check(verse(items)).errors;
const expectOk = (items: Items) => expect(errors(items)).toEqual([]);
const expectProblem = (needle: string, items: Items) =>
  expect(
    errors(items).some((m) => m.includes(needle)),
    JSON.stringify(errors(items))
  ).toBe(true);
/** A draft verse with LITERAL and the readable layer "x". */
const draft = (literal: Seg[]): Items => ({ status: "draft", literal, readable: "x" });

describe("the concordance", () => {
  it("takes a good one", () => {
    expect(checkGlosses(glossEntries)).toEqual([]);
  });

  it("reports a lemma listed twice and two senses with one name; the schema a missing why", () => {
    const errs = checkGlosses(
      glossesFrom(`
- {lemma: "x", senses: [{sense: a, gloss: ["a"], why: "w"}, {sense: a, gloss: ["b"], why: "w"}]}
- {lemma: "x", senses: [{sense: b, gloss: ["b"], why: "w"}]}`)
    );
    expect(errs.some((e) => e.includes("share a name"))).toBe(true);
    expect(errs.some((e) => e.includes("twice"))).toBe(true);
    const p = "data/lexicon/glosses/01-alpha.yaml";
    expect(
      schemaProblems("glosses", p, `- {lemma: "x", senses: [{sense: a, gloss: ["a"]}]}`)
    ).toEqual([`${p}: /0/senses/0: must have required property 'why'`]);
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

  it("names a concordance entry out of alphabetical order, accents and case ignored (#84)", () => {
    const e = (l: string): string =>
      `- {lemma: "${l}", senses: [{sense: a, gloss: ["a"], why: "w"}]}`;
    const errs = glossOrderProblems([
      ["a.yaml", glossesFrom([e("Ἀαρών"), e("ἄβυσσος"), e("ἀγαθός"), e("ἀβαρής")].join("\n"))],
    ]);
    expect(errs).toEqual([
      "a.yaml: lemma ἀβαρής is out of alphabetical order (after ἀγαθός); move it after Ἀαρών",
    ]);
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

  it("allows a verse with no readable layer; leaves status, literal and other keys to the schema", () => {
    expectOk({ status: "draft", literal: goodLiteral });
    const p = "data/translation/43-john/001.yaml";
    const problems = (verse: Items) =>
      schemaProblems("translation", p, JSON.stringify([{ verse: 2, ...verse }]));
    expect(problems({ literal: goodLiteral, readable: "x" })).toContain(
      `${p}: /0: must have required property 'status'`
    );
    expect(problems({ status: "done", literal: goodLiteral, readable: "x" })).toContain(
      `${p}: /0/status: must be equal to one of the allowed values`
    );
    // literal may be left out (an exported verse); checkChapter needs it where nothing generates it
    expect(problems({ status: "reviewed", readable: "x" })).toEqual([]);
    expect(problems({ ...draft(goodLiteral), gloss: "x" })).toContain(
      `${p}: /0: must NOT have additional properties`
    );
  });

  it("takes a footnote on a readable segment, one at most, and writes it back as markup (#259)", () => {
    const p = "data/translation/43-john/001.yaml";
    const problems = (readable: unknown) =>
      schemaProblems(
        "translation",
        p,
        JSON.stringify([{ verse: 2, status: "reviewed", readable }])
      );
    const readable = [
      ["This one", 1, 2, { footnote: "a note" }],
      ["was in the beginning with God.", 3, 4, 5, 6, 7],
    ];
    expect(problems(readable)).toEqual([]);
    expectOk({ status: "reviewed", literal: goodLiteral, readable });
    expect(problems([["x", { footnote: "a" }, { footnote: "b" }]])).not.toEqual([]);
    expect(problems([["x", { footnote: "" }]])).not.toEqual([]);
    expect(readableText(readable as never)).toBe(
      "[This one](a note) was in the beginning with God."
    );
  });

  const shortLiteral: Seg[] = [...goodLiteral.slice(0, 7), ["the", [6, "the"]]];

  it("checks coverage: word 7 dropped, then listed as untranslated", () => {
    expectProblem("Greek word 7 (θεόν) is not translated", draft(shortLiteral));
    expectOk({ ...draft(shortLiteral), untranslated: [{ word: 7, why: "test" }] });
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
      glossEntries.map((f) =>
        f.lemma === "ὁ"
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

  it("matches a gloss with supplied letters as the segment writes it (μάν man[na], #215)", () => {
    const bracketed = parseGlosses(
      glossEntries.map((f) =>
        f.lemma === "ἀρχή"
          ? glossesFrom(
              `- {lemma: "ἀρχή", senses: [{sense: beginning, gloss: ["begin[ning]"], why: "w"}]}`
            )[0]
          : f
      )
    );
    expect(check(verse(draft(swap(5, ["begin[ning]", 4]))), bracketed).errors).toEqual([]);
  });

  it("finds a multi-word gloss past a negation or a question's subject pronoun (#72 round 9)", () => {
    // ἀρχή glossed "in beginning": "in not beginning" and "in you beginning" hold it
    const two = parseGlosses(
      glossEntries.map((f) =>
        f.lemma === "ἀρχή"
          ? glossesFrom(
              `- {lemma: "ἀρχή", senses: [{sense: beginning, gloss: ["in beginning"], why: "w"}]}`
            )[0]
          : f
      )
    );
    const with4 = (text: string) =>
      draft([...goodLiteral.slice(0, 3), [text, 3, 4], ...goodLiteral.slice(6)]);
    expect(check(verse(with4("in not [the] beginning")), two).errors).toEqual([]);
    expect(check(verse(with4("in you [the] beginning")), two).errors).toEqual([]);
    expect(check(verse(with4("in such [the] beginning")), two).errors.join("\n")).toContain(
      "holds none of its glosses"
    );
  });

  it("finds a gloss whose last preposition was dropped for want of an object (#72 round 12)", () => {
    const on = parseGlosses(
      glossEntries.map((f) =>
        f.lemma === "ἀρχή"
          ? glossesFrom(
              `- {lemma: "ἀρχή", senses: [{sense: beginning, gloss: ["have beginning on"], why: "w"}]}`
            )[0]
          : f
      )
    );
    const with4 = (text: string) =>
      draft([...goodLiteral.slice(0, 3), [text, 3, 4], ...goodLiteral.slice(6)]);
    expect(check(verse(with4("in will not have [the] beginning")), on).errors).toEqual([]);
    expect(check(verse(with4("in will not have [the] end")), on).errors.join("\n")).toContain(
      "holds none of its glosses"
    );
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

  it("needs a literal layer where data/literal/ does not generate the chapter (#126)", () => {
    expectProblem("missing literal", { status: "reviewed", readable: "x" });
  });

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
      verse({ status: "draft", literal: splitLiteral }),
      verses[0][1],
      glosses
    );
    expect(uses.find((u) => u.n === 5)).toEqual({
      n: 5,
      lemma: "πρός",
      sense: "with",
      isDefault: true,
      english: "along … with",
    });
    expect(uses.find((u) => u.n === 6)).toEqual({
      n: 6,
      lemma: "ὁ",
      sense: "unrendered",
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
    it("1. reports a demonstrative as a personal pronoun or name in the literal layer", () => {
      expectProblem(
        "renders the demonstrative οὗτος (word 1, Οὗτος)",
        draft([["He", 1], ...goodLiteral.slice(2)])
      );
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
    });

    it("2a. takes a name spelled like an ordinary gloss word for that word when it opens the segment", () => {
      const g = parseGlosses([
        ...glossEntries,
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
        g
      );
      expect(e).toEqual([]);
    });
  });

  it("leaves the readable layer's wording to the council: only its alignment is checked", () => {
    expectOk({
      status: "draft",
      literal: goodLiteral,
      readable: "He was in the beginning with God, God.",
    });
    expectOk({
      status: "draft",
      literal: goodLiteral,
      readable: [
        ["Adam was", 1, 2],
        ["in the beginning with God.", 3, 4, 5, 6, 7],
      ],
    });
    expectProblem("readable segment refers to Greek word 99, which this verse does not have", {
      status: "draft",
      literal: goodLiteral,
      readable: [["This one was", 99]],
    });
  });
});

describe("details", () => {
  it("prints a message word for word, its fix as YAML", () => {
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
      't.yaml: john.1.2: segment "start" renders ἀρχή (word 4) but holds none of its glosses for sense beginning (the default: first listed) (gloss: ["beginning"]); use the concordance gloss, name another sense [4, <sense>], or add a form/sense in data/lexicon/glosses/',
      't.yaml: john.1.2: segment "God." renders ὁ (word 6) but holds none of its glosses for sense the (the default: first listed) (gloss: ["the"]); use the concordance gloss, name another sense [6, <sense>], or add a form/sense in data/lexicon/glosses/',
    ]);
  });

  it("treats only #f as false: an empty lemma in a ref is a lemma, and reported", () => {
    expectProblem(
      'has no lemma in the table; write [4, <sense>, "<lemma>"]',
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

describe("from the Greek alone (rule 21)", () => {
  it("flags the Three and their sigla (#221), not the name Aquila's Greek or a prime elsewhere", () => {
    expect(otherSourceTerms("as Theodotion's Daniel has it")).toEqual(["Theodotion"]);
    expect(otherSourceTerms("Aquila and Symmachus read otherwise")).toEqual([
      "Aquila",
      "Symmachus",
    ]);
    expect(otherSourceTerms("α′ σ′ θ′ and οἱ γ′ agree")).toEqual(["α′", "θ′", "οἱ γ′", "σ′"]);
    expect(otherSourceTerms("θʹ ναῷ")).toEqual(["θʹ"]);
    expect(otherSourceTerms("Ἀκύλας, Πρίσκιλλα; the Greek θεός")).toEqual([]);
  });

  it("finds appeals to the Hebrew and other translations, whole-word and case-aware", () => {
    expect(otherSourceTerms("as the Hebrew has it; MT, Heb. and the KJV agree")).toEqual([
      "Heb.",
      "Hebrew",
      "KJV",
      "MT",
    ]);
    expect(otherSourceTerms("Hebrews 9:14; summit; the hebrew; LXX; ESVs")).toEqual([]);
    expect(otherSourceTerms("as English Bibles do; Vulgate and Old Latin; NETS")).toEqual([
      "English Bibles",
      "NETS",
      "Old Latin",
      "Vulgate",
    ]);
    expect(otherSourceTerms("the Vetus Latina and the Itala")).toEqual(["Itala", "Vetus Latina"]);
  });

  it("lets a gloss cite its English word's Latin etymology (#177)", () => {
    expect(otherSourceTerms('"Senate" (Latin senex, old man) is made the same way')).toEqual([]);
  });

  it("names where each piece of reasoning is", () => {
    expect(
      glossReasoning("g.yaml", [
        { lemma: "λόγος", senses: [{ sense: "word", gloss: ["word"], why: "w" }] },
      ])
    ).toEqual([{ where: "g.yaml: λόγος word", text: "w" }]);
    expect(
      translationReasoning("t.yaml", [
        { note: "a" },
        {
          verse: 2,
          status: "draft",
          notes: ["b", { word: 3, note: "c" }],
          untranslated: [{ word: 4, why: "d" }],
        },
      ])
    ).toEqual([
      { where: "t.yaml: note 1", text: "a" },
      { where: "t.yaml: verse 2 note 1", text: "b" },
      { where: "t.yaml: verse 2 note 2", text: "c" },
      { where: "t.yaml: verse 2 untranslated 4", text: "d" },
    ]);
  });

  it("allows the baseline, fails a new appeal, and fails a baseline line gone stale", () => {
    const baseline = new Map([
      ["a", "Hebrew"],
      ["b", "Hebrew,KJV"],
      ["c", "Hebrew"],
    ]);
    expect(
      checkGreekOnly(
        [
          { where: "a", text: "the Hebrew name" },
          { where: "b", text: "the Hebrew name" },
          { where: "c", text: "from Greek usage" },
          { where: "d", text: "as the NRSV has it" },
          { where: "e", text: "Hebrews 1:1" },
        ],
        baseline,
        "base.tsv"
      )
    ).toEqual([
      "base.tsv: b: now appeals only to Hebrew; change its terms column to that",
      'd: reasoning appeals to "NRSV"; the GSB is rendered from the Greek alone (data/AGENTS.md rule 21): rest it on Greek usage and our own Greek data, and drop the appeal to the Hebrew or other translations',
      "base.tsv: c: no longer appeals to the Hebrew or other translations (or is gone); delete its line",
    ]);
  });
});

describe("checkNames", () => {
  const entry = (lemma: string, gloss: string[], plural?: string, sense = "name") => ({
    lemma,
    senses: [{ sense, gloss, why: "", ...(plural ? { plural } : {}) }],
  });

  it("passes names by the scheme, with possessives and Greek plurals", () => {
    expect(
      checkNames(
        [
          entry("Ἀβραάμ", ["Abraam", "Abraam's"]),
          entry("Χαναναῖος", ["Chananaios", "Chananaioi"], "Chananaioi"),
          entry("θεός", ["God"]),
          entry("ἀλλόφυλος", ["Philistine"]),
        ],
        []
      )
    ).toEqual([]);
  });

  it("names the expected form", () => {
    expect(checkNames([entry("Μωϋσῆς", ["Moses"])], [])).toEqual([
      'lemma Μωϋσῆς sense name: gloss "Moses" should be "Moyses"; render it from the Greek by the #182 scheme (src/gsb/names.ts), or list it in data/name-exceptions.tsv with a why',
    ]);
    expect(
      checkNames([entry("Χαναναῖος", ["Chananaios", "Chananaioi"], "Chananaioss")], [])[0]
    ).toMatch(/plural "Chananaioss" should be "Chananaioi" or "Chananaios"/);
    expect(checkNames([entry("Χαναναῖος", ["Chananaios", "Canaanites"])], [])[0]).toMatch(
      /gloss "Canaanites" is not a form of "Chananaios"/
    );
  });

  it("keeps a name's marks on names and a title's on common nouns", () => {
    const sense = (lemma: string, gloss: string, marks: object) => ({
      lemma,
      senses: [{ sense: "name", gloss: [gloss], why: "", ...marks }],
    });
    expect(
      checkNames(
        [
          sense("Ἐσθήρ", "Esther", { female: true }),
          sense("βασιλεύς", "king", { apposition: "person" }),
        ],
        []
      )
    ).toEqual([]);
    expect(checkNames([sense("βασίλισσα", "queen", { female: true })], [])[0]).toMatch(
      /female marks a name/
    );
    expect(checkNames([sense("Σαλωμών", "Salomon", { apposition: "person" })], [])[0]).toMatch(
      /apposition marks a title/
    );
    expect(checkNames([sense("Γάζα", "Gaza", { place: true })], [])).toEqual([]);
    expect(checkNames([sense("πόλις", "city", { place: true })], [])[0]).toMatch(
      /place marks a name/
    );
    expect(checkNames([sense("Θαμάρ", "Thamar", { place: true, female: true })], [])[0]).toMatch(
      /place and female contradict/
    );
  });

  it("skips listed exceptions and reports stale ones", () => {
    const hebrew = entry("Ἑβραῖος", ["Hebraia", "Hebraiai"], "Hebraiai", "woman");
    expect(checkNames([hebrew], [{ lemma: "Ἑβραῖος", sense: "woman" }])).toEqual([]);
    expect(checkNames([], [{ lemma: "Ἑβραῖος", sense: "woman" }])).toEqual([
      "data/name-exceptions.tsv: Ἑβραῖος woman is not a name sense in the concordance (or is listed twice); delete its line",
    ]);
  });
});

describe("checkLoanwords", () => {
  const entry = (lemma: string, gloss: string[], plural?: string, sense = gloss[0]) => ({
    lemma,
    senses: [{ sense, gloss, why: "", ...(plural ? { plural } : {}) }],
  });
  const foreign = new Set(["ἁβειρά", "νάβλα", "εἵν", "πλησίον"]);

  it("passes foreign words transliterated, lowercase, with the Greek plural", () => {
    expect(
      checkLoanwords(
        [
          entry("ἁβειρά", ["habeira"]),
          entry("νάβλα", ["nabla", "nablai"], "nablai"),
          entry("εἵν", ["hein"], "hein"),
          entry("ἄγγελος", ["angel"]), // not tagged N-OI: a Greek word, not checked
        ],
        foreign,
        []
      )
    ).toEqual([]);
  });

  it("names the expected form", () => {
    expect(checkLoanwords([entry("ἁβειρά", ["habira"])], foreign, [])[0]).toMatch(
      /lemma ἁβειρά sense habira: gloss "habira" should be "habeira"/
    );
    expect(checkLoanwords([entry("εἵν", ["hein"], "hins")], foreign, [])[0]).toMatch(
      /plural "hins" should be "hein"/
    );
  });

  it("skips listed exceptions and reports stale ones", () => {
    const near = entry("πλησίον", ["near"]);
    expect(checkLoanwords([near], foreign, [{ lemma: "πλησίον", sense: "near" }])).toEqual([]);
    expect(checkLoanwords([], foreign, [{ lemma: "πλησίον", sense: "near" }])).toEqual([
      "data/loanword-exceptions.tsv: πλησίον near is not a sense of a lowercase N-OI lemma or a transliterated sense in the concordance (or is listed twice); delete its line",
    ]);
  });

  it("checks a declined loanword's sense marked transliterated", () => {
    const marked = (lemma: string, gloss: string[], plural?: string) => ({
      lemma,
      senses: [
        {
          sense: gloss[0],
          gloss,
          why: "",
          transliterated: true as const,
          ...(plural ? { plural } : {}),
        },
      ],
    });
    expect(
      checkLoanwords(
        [
          marked("τάλαντον", ["talanton", "talanta"], "talanta"),
          marked("σμάραγδος", ["smaragdos"], "smaragdoi"),
        ],
        foreign,
        []
      )
    ).toEqual([]);
    expect(checkLoanwords([marked("τάλαντον", ["talent"])], foreign, [])[0]).toMatch(
      /gloss "talent" should be "talanton"/
    );
  });
});

describe("our own text (#452)", () => {
  // Swete: ὁ λόγος, καὶ θεός. | λόγος.   Ours leaves out word 3 and the whole
  // second verse, puts two words in after word 2 and corrects word 4.
  const swete: TableVerse[] = [
    [
      "x.1.1",
      [
        row(1, "ὁ", "", "ὁ"),
        row(2, "λόγος", ",", "λόγος"),
        row(3, "καὶ", "", "καί"),
        row(4, "θεός", ".", "θεός"),
      ],
    ],
    ["x.1.2", [row(1, "λόγος", ".", "λόγος")]],
  ];
  const words = [
    ["x.1.1", "1", "ὁ", "kept", "swete", "", "", ""],
    ["x.1.1", "2", "λόγος", "kept", "swete", "", "", ""],
    ["x.1.1", "2.1", "πρὸς", "added", "lucianic", "#222 rule 4", "19 108", "bm 1:2:3 b"],
    ["x.1.1", "2.2", "τὸν", "added", "lucianic", "#222 rule 4", "19 108", "bm 1:2:3 b"],
    ["x.1.1", "3", "καὶ", "omitted", "swete", "#222 rule 4", "19 108", "bm 1:2:3 b"],
    ["x.1.1", "4", "θεὸς", "kept", "swete", "#448", "", "swete θεός", "seat"],
    ["x.1.2", "1", "λόγος", "omitted", "swete", "#222 rule 2", "Q, 86", "swete:1:2:3"],
  ];
  const texts = new Map([
    ["x.1.1", "ὁ λόγος (πρὸς τὸν) θεὸς·"],
    ["x.1.2", ""],
  ]);
  const { verses, departures } = ourText(swete, words, texts);

  it("numbers a word put in between the words it stands between", () => {
    expect(["3", "3.1", "3.10", "0.1"].map(textWordNumber)).toEqual([3, 3.001, 3.01, 0.001]);
  });

  it("keeps Swete's numbers, with gaps, and takes the points of our text", () => {
    expect(verses[0][1].map((w) => [w.n, w.pre + w.text + w.post, w.lemma])).toEqual([
      [1, "ὁ", "ὁ"],
      [2, "λόγος", "λόγος"],
      [2.001, "(πρὸς", ""],
      [2.002, "τὸν)", ""],
      [4, "θεὸς·", "θεός"],
    ]);
  });

  it("keeps the place of a verse whose every word is left out", () => {
    expect(verses[1]).toEqual(["x.1.2", []]);
  });

  it("says where it departs from Swete, and on what witness", () => {
    expect(departures.map((d) => [d.ref, d.n, d.status, d.swete, d.witness])).toEqual([
      ["x.1.1", 2.001, "added", null, "19 108"],
      ["x.1.1", 2.002, "added", null, "19 108"],
      ["x.1.1", 3, "omitted", "καὶ", "19 108"],
      ["x.1.1", 4, "corrected", "θεός", ""],
      ["x.1.2", 1, "omitted", "λόγος", "Q, 86"],
    ]);
  });

  it("refuses a verse text its word list does not give", () => {
    expect(() => ourText(swete, words, new Map([["x.1.1", "ὁ λόγος"]]))).toThrow(
      /x\.1\.1.*make gsb/
    );
  });
});
