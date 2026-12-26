// Rule 4 (#222): inside a revised stretch, the Lucianic group's reading where
// at least two of its manuscripts agree against B; both editions read, each
// manuscript counted once.

import { describe, expect, it } from "vitest";
import { ROWS_HEADER } from "./swete-apparatus.js";
import {
  type Accents,
  type Asterisked,
  type BmLeafFacts,
  type GreekWord,
  LUCIANIC,
  type Unit,
  accentKey,
  applyUnits,
  cites,
  decide,
  dictionary,
  groupOf,
  lexical,
  lucianicOutputs,
  seat,
  spelling,
  unsettled,
} from "./lucianic.js";
import type { ApparatusRow } from "./witnesses.js";

// book|ref|leaf|line|note|lemma|common|words|matched|witness|kind|op|reading|marks|status
const row = (line: string): ApparatusRow =>
  Object.fromEntries(ROWS_HEADER.split("\t").map((c, i) => [c, line.split("|")[i] ?? ""]));

const greek =
  "ref\tn\tpre\tword\tpost\n" +
  ["Ποιήσω", "ἔλεος", "μετὰ", "Ἁννὼν", "υἱοῦ", "Ναάς."]
    .map((w, i) => `2kgdms.10.2\t${i + 1}\t\t${w.replace(".", "")}\t${w.endsWith(".") ? "." : ""}`)
    .join("\n") +
  "\n" +
  ["σκεύη", "κενά·", "μὴ", "ὀλιγώσῃς."]
    .map(
      (w, i) =>
        `2kgdms.10.3\t${i + 1}\t\t${w.replace(/[·.]/u, "")}\t${w.match(/[·.]$/u)?.[0] ?? ""}`
    )
    .join("\n") +
  "\n" +
  "2kgdms.9.1\t1\t\tἔλεος\t.\n";

const leaves = new Map<number, BmLeafFacts>([
  [150, { extant: new Set(LUCIANIC), notes: new Map(), printed: new Map() }],
]);

const run = (
  bm: string[],
  hp: string[] = [],
  extant = leaves,
  asterisked: Asterisked = new Map()
) => {
  const out = new Map(
    lucianicOutputs(
      () => greek,
      [{ id: "2kgdms", stem: "10-2kgdms" }],
      [{ book: "2kgdms", from: "10:1", to: "24:25" }],
      dictionary(["ἔλεος", "υἱός", "καί", "καί"]),
      { bm: () => bm.map(row), hp: () => hp.map(row), leaves: () => extant },
      undefined,
      asterisked
    )
  );
  const report = (out.get("data/reports/lucianic-kingdoms.tsv") ?? "")
    .split("\n")
    .slice(1)
    .filter(Boolean)
    .map((l) => l.split("\t"));
  return {
    text: out.get("data/text/10-2kgdms.tsv") ?? "",
    words: out.get("data/text/10-2kgdms.words.tsv") ?? "",
    report,
  };
};

const bm = (witness: string, rest: string) => `2kgdms|10:2|150|1|1|${rest.replace("W", witness)}`;
const sub = (w: string) => bm(w, "ελεος|10:2|2|ἔλεος|W|substitution||ελεον||ok");

describe("rule 4", () => {
  it("leaves out the words rule 2 does where they still stand, and keeps its own change", () => {
    const omission = { witness: "64", apparatus: "holmes-parsons:1:1:1" };
    const { text, words } = run(
      [sub("b"), sub("o")],
      [],
      leaves,
      new Map([
        ["2kgdms.10.2#2", omission], // ἔλεος, which rule 4 replaces with ἔλεον
        ["2kgdms.10.2#5", omission],
        ["2kgdms.10.2#6", omission],
      ])
    );
    expect(text.split("\n")[1]).toMatch(/^10\t2\tΠοιήσω \S+ μετὰ Ἁννὼν\.$/u);
    expect(words).toMatch(/10\.2\t2\tἔλεος\tomitted\tswete\t#222 rule 4/u);
    expect(words).toContain(
      "10.2\t6\tΝαάς\tomitted\tswete\t#222 rule 2\t64\tholmes-parsons:1:1:1\t\n"
    );
  });

  it("reads a place decided by hand as the manuscript named has it, or as B (#423)", () => {
    const words = (verse: string) =>
      ["τοῦ", "πορευθῆναι"].map((word, i) => ({
        ref: `judg.${verse.replace(":", ".")}`,
        n: i + 1,
        pre: "",
        word,
        post: "",
      }));
    // Brooke–McLean: πορευθηναι] απελθειν; Holmes–Parsons: τοῦ πορευθῆναι] απελθειν
    const unit = (verse: string, reading?: string, at = "1-2") => {
      const rows = (hp: boolean) =>
        (hp ? ["54", "75"] : ["g", "n"]).map((w) =>
          row(
            hp
              ? `judg|${verse}|1|1|1|τοῦ πορευθῆναι|${verse}|1-2|τοῦ πορευθῆναι|${w}|substitution||απελθειν||ok`
              : `judg|${verse}|1|1|1|πορευθηναι|${verse}|2|πορευθῆναι|${w}|substitution||απελθειν||ok`
          )
        );
      const read = (edition: "brooke-mclean" | "holmes-parsons") =>
        cites(
          edition,
          "judg",
          rows(edition === "holmes-parsons"),
          new Map([[verse, words(verse)]]),
          [{ book: "judg", from: "1:1", to: "21:25" }],
          dictionary([])
        ).cites;
      return decide(
        "judg",
        verse,
        words(verse),
        [...read("brooke-mclean"), ...read("holmes-parsons")],
        () => false,
        reading ? [{ book: "judg", ref: verse, words: at, reading }] : []
      )[0];
    };
    const brief = (u: ReturnType<typeof unit>) => [u.result, u.reading, u.why];
    expect(brief(unit("19:8"))).toEqual([
      "not applied",
      "τοῦ απελθειν",
      "the two editions disagree on 54 75",
    ]);
    expect(brief(unit("19:8", "54"))).toEqual([
      "adopted",
      "τοῦ απελθειν",
      "the two editions disagree on 54 75; decided in text/decisions.tsv",
    ]);
    expect(unit("19:8", "B")).toMatchObject({ result: "not applied", adopted: null });
    expect(() => unit("19:8", "82")).toThrow(/no reading of 82/u);
    expect(() => unit("19:8", "54", "7")).toThrow(/but no unit/u);
  });

  it("adopts the group's reading where two or more agree; b is 19 and 108", () => {
    const { text, words, report } = run([sub("b")]);
    // b (19, 108) against o c₂ e₂ silent: 2 against 3 for B
    expect(report[0].slice(4, 8)).toEqual([
      "not applied",
      "most of the group reads B",
      "19 108",
      "82 93 127",
    ]);
    expect(text).toContain("Ποιήσω ἔλεος");
    const all = run(["b", "o", "c₂", "e₂"].map(sub));
    expect(all.report[0].slice(2, 7)).toEqual([
      "ἔλεος",
      "ελεον",
      "adopted",
      "",
      "19 108 82 93 127",
    ]);
    expect(all.text).toContain("10\t2\tΠοιήσω ελεον μετὰ");
    const lines = all.words.split("\n");
    expect(lines[0]).toBe("ref\tn\tword\tstatus\tsource\trule\twitness\tapparatus\tform");
    expect(lines[2]).toMatch(
      /^2kgdms\.10\.2\t2\tἔλεος\tomitted\tswete\t#222 rule 4\t19 108 82 93 127\tbrooke-mclean 150:1:1 b;/u
    );
    expect(lines[3]).toMatch(/^2kgdms\.10\.2\t2\.1\tελεον\tadded\tlucianic\t#222 rule 4\t/u);
    expect(lines[3].endsWith("\tprinted")).toBe(true);
    expect(words).not.toBe("");
  });

  it("counts a manuscript cited in both editions once, and reports where they disagree", () => {
    const hp = (ms: string) =>
      `2kgdms|10:2|469|9|2|ἔλεος|10:2|2|ἔλεος|${ms}|substitution||ελεον||ok`;
    // Holmes–Parsons alone for 19 and 108 (Brooke–McLean silent: they read B there)
    const { report } = run([sub("o")], ["19", "108"].map(hp));
    expect(report[0][4]).toBe("not applied");
    expect(report[0][5]).toBe("the two editions disagree on 19 108");
    // both editions for 82: still one manuscript
    const one = run([sub("o")], [hp("82")]);
    expect(one.report[0].slice(4, 8)).toEqual([
      "not applied",
      "most of the group reads B",
      "82",
      "19 108 93 127",
    ]);
  });

  it("puts an addition in, with its accents from our own words", () => {
    const { text, report } = run(
      ["b", "o"].map((w) => bm(w, "ποιησω|10:2|1|Ποιήσω|W|addition|pr|και||ok"))
    );
    expect(report[0][4]).toBe("adopted");
    expect(text).toContain("10\t2\tκαὶ Ποιήσω");
  });

  it("gives a left-out word's closing point to the words put in for it", () => {
    const { text } = run(
      ["b", "o"].map((w) => bm(w, "ναας|10:2|6|Ναάς|W|substitution||αυτου||ok"))
    );
    expect(text).toContain("10\t2\tΠοιήσω ἔλεος μετὰ Ἁννὼν υἱοῦ αυτου.\n");
  });

  it("keeps a closing point before words put in ahead of the next word (4 Kgdms 4:3)", () => {
    const at = (rest: string) =>
      ["b", "o"].map((w) => `2kgdms|10:3|150|1|2|${rest.replace("W", w)}`);
    // `pr και` on μη: the καί opens the next clause
    const pr = run(at("μη|10:3|3|μὴ|W|addition|pr|και||ok"));
    expect(pr.text).toContain("10\t3\tσκεύη κενά· καὶ μὴ ὀλιγώσῃς.\n");
    // words put in for κενα take its point; the καί put in ahead of μη does not
    const both = run([
      ...at("κενα|10:3|2|κενά|W|substitution||ἀγγεῖα καινα||ok"),
      ...at("μη|10:3|3|μὴ|W|addition|pr|και||ok"),
    ]);
    expect(both.text).toContain("10\t3\tσκεύη ἀγγεῖα καινα· καὶ μὴ ὀλιγώσῃς.\n");
    // `+ και` after κενα: a point does not follow a καί (#444)
    const plus = run(at("κενα|10:3|2|κενά|W|addition|+|και||ok"));
    expect(plus.text).toContain("10\t3\tσκεύη κενά· καὶ μὴ ὀλιγώσῃς.\n");
  });

  it("puts the point before the καί that stays, of `καὶ [ἀνὴρ δυνάμεως· καὶ]` (4 Kgdms 9:16)", () => {
    const verse = ["Συρίας,", "καὶ", "ἀνὴρ", "δυνάμεως·", "καὶ", "Ὀχοζείας"];
    const words = verse.map((w, i) => ({
      ref: "4kgdms.9.16",
      n: i + 1,
      pre: "",
      word: w.replace(/[·,]/u, ""),
      post: w.match(/[·,]/u)?.[0] ?? "",
    }));
    const text = (gone: readonly number[]) =>
      applyUnits(
        "4kgdms",
        words,
        gone.map((n) => ({
          ...({} as Unit),
          book: "4kgdms",
          verse: "9:16",
          lo: 2 * n - 1,
          hi: 2 * n - 1,
          adopted: new Map([[2 * n - 1, "-"]]),
          leads: new Map(),
        })),
        dictionary([])
      ).verses.split("\n")[1];
    expect(text([3, 4, 5])).toBe("9\t16\tΣυρίας, καὶ Ὀχοζείας");
  });

  it("does not count `rell` for a manuscript another note says omits the words (Judg 18:3)", () => {
    const note = (n: number, w: string, rest: string) =>
      `2kgdms|10:2|150|1|${n}|${rest.replace("W", w)}`;
    const long = (w: string) =>
      note(1, w, "ελεος — υιου|10:2|2-5|ἔλεος μετὰ Ἁννὼν υἱοῦ|W|omission|om|||ok");
    const rell = (w: string) => note(2, w, "μετα|10:2|3|μετὰ|W|substitution||προς||ok");
    const { report } = run([long("o"), long("c₂"), rell("rell")]);
    // rell: 19, 108 and 93, not o and c₂
    expect(report[0].slice(4, 9)).toEqual(["adopted", "", "19 108 93", "", "82 127: (nothing)"]);
  });

  it("counts a witness's own words inside a reading with that reading, and prints the commonest", () => {
    // `εν] επι τας (τους o) πυλας boc₂e₂`
    const own = "επι τους πυλας";
    const facts = new Map<number, BmLeafFacts>([
      [
        150,
        {
          extant: new Set(LUCIANIC),
          notes: new Map(),
          printed: new Map([["1:1 o", ["επι", "τας", "πυλας"]]]),
        },
      ],
    ]);
    const reads = (o: readonly string[]) =>
      o.map((w) =>
        bm(w, `ελεος|10:2|2|ἔλεος|W|substitution||${w === "o" ? own : "επι τας πυλας"}||ok`)
      );
    // with o they are three of the five
    const { report, text } = run(reads(["b", "o"]), [], facts);
    expect(report[0].slice(3, 9)).toEqual([
      "επι τας πυλας",
      "adopted",
      "",
      "19 108 82",
      "93 127",
      "82: επι τους πυλας",
    ]);
    expect(text).toContain("Ποιήσω επι τας πυλας μετὰ");
  });

  it("does not apply a divided group, a parenthesis naming a witness, or a verse outside the stretch", () => {
    const tie = run([
      sub("b"),
      ...["o", "c₂"].map((w) => bm(w, "ελεος|10:2|2|ἔλεος|W|substitution||ελεημοσυνην||ok")),
    ]);
    expect(tie.report[0].slice(4, 6)).toEqual(["not applied", "the group is divided evenly"]);
    const paren = run(
      ["b", "o"].map((w) => bm(w, "ελεος|10:2|2|ἔλεος|W|substitution||ελεον|(ελεως b)|ok"))
    );
    expect(paren.report[0][9]).toMatch(/^19: b brooke-mclean 150:1:1: \(ελεως b\)/u);
    const outside = run(
      ["b", "o"].map((w) => `2kgdms|9:1|150|1|1|ελεος|9:1|1|ἔλεος|${w}|substitution||ελεον||ok`)
    );
    expect(outside.report).toEqual([]);
  });

  it("keeps spellings of one word together", () => {
    expect(spelling("συνλυσων")).toBe(spelling("συλλυσων"));
    expect(spelling("οὐχ")).toBe(spelling("οὐκ"));
    expect(spelling("ἐστιν")).toBe(spelling("εστι"));
  });

  it("reads Judges with its own group, g l n o w and the uncials K and Z, into its own report", () => {
    expect(groupOf("judg").mss).toEqual(["54", "59", "75", "82", "w", "K", "Z"]);
    expect(groupOf("2kgdms").mss).toEqual(LUCIANIC);
    const judg =
      "ref\tn\tpre\tword\tpost\n" +
      ["Καὶ", "ἐγένετο", "μετὰ", "τὴν", "τελευτὴν"]
        .map((w, i) => `judg.1.1\t${i + 1}\t\t${w}\t`)
        .join("\n") +
      "\n";
    const bmJ = (w: string) =>
      `judg|1:1|138|1|1|εγενετο|1:1|2|ἐγένετο|${w}|substitution||εγενηθη||ok`;
    const hpJ = (ms: string) =>
      `judg|1:1|160|1|1|ἐγένετο|1:1|2|ἐγένετο|${ms}|substitution||εγενηθη||ok`;
    const extant = new Map<number, BmLeafFacts>([
      [
        138,
        { extant: new Set(["54", "59", "75", "82", "w"]), notes: new Map(), printed: new Map() },
      ],
    ]);
    const out = new Map(
      lucianicOutputs(
        () => judg,
        [{ id: "judg", stem: "07-judg" }],
        [{ book: "judg", from: "1:1", to: "21:25" }],
        dictionary([]),
        {
          bm: () => ["g", "l", "w"].map(bmJ).map(row),
          hp: () => [hpJ("54")].map(row),
          leaves: () => extant,
        },
        "data/reports/lucianic-judges.tsv"
      )
    );
    const report = (out.get("data/reports/lucianic-judges.tsv") ?? "").split("\n")[1].split("\t");
    // g (54, in both editions, once), l (59) and w against n (75) and o (82) silent; K and Z not on the page
    expect(report.slice(4, 8)).toEqual(["adopted", "", "54 59 w", "75 82"]);
    expect(out.get("data/text/07-judg.tsv")).toContain("Καὶ εγενηθη μετὰ");
    expect(out.has("data/reports/lucianic-kingdoms.tsv")).toBe(false);
  });
});

describe("the accents of the adopted words (#444)", () => {
  /** VERSE of 2 Kingdoms 10:2 with each change [its slots, the words put in, in CHANGES], its accents from OURS and TABLE. */
  const adopt = (
    verse: string,
    changes: readonly (readonly [lo: number, hi: number, put: string])[],
    ours: readonly string[] = [],
    table: readonly string[] = []
  ) => {
    const words: GreekWord[] = verse.split(" ").map((w, i) => ({
      ref: "2kgdms.10.2",
      n: i + 1,
      pre: "",
      word: w.replace(/[·.,;]$/u, ""),
      post: /[·.,;]$/u.exec(w)?.[0] ?? "",
    }));
    const accents: Accents = new Map(
      table.map((l) => {
        const [f, ref = "", n = ""] = l.split(" ");
        return [accentKey(f, ref, n), f];
      })
    );
    // words LO to HI left out, PUT put in after them (LO > HI: only put in, after HI)
    const units = changes.map(([lo, hi, put]) => ({
      ...({} as Unit),
      verse: "10:2",
      lo: Math.min(2 * lo - 1, 2 * hi),
      hi: 2 * hi,
      adopted: new Map([
        ...Array.from({ length: Math.max(hi - lo + 1, 0) }, (_, i) => [2 * (lo + i) - 1, "-"]),
        ...(put ? [[2 * hi, put]] : []),
      ] as [number, string][]),
      leads: new Map<number, string>(),
    }));
    const { verses, provenance } = applyUnits(
      "2kgdms",
      words,
      units,
      dictionary([...words.map((w) => w.word), ...ours]),
      new Map(),
      accents
    );
    return {
      text: verses.split("\n")[1].split("\t")[2],
      form: provenance
        .split("\n")
        .filter((l) => l.includes("\tadded\t"))
        .map((l) => l.split("\t").at(-1)),
      faults: unsettled([provenance], accents),
    };
  };

  it("reads a form as a lexicon has it, and seats it before the next word", () => {
    expect(["καὶ", "οἶκόν", "ἐστιν", "εἰσήνεγκάν"].map(lexical)).toEqual([
      "καί",
      "οἶκον",
      "ἐστιν",
      "εἰσήνεγκαν",
    ]);
    expect(seat("καί", "ἦλθεν")).toBe("καὶ");
    expect(seat("καί", null)).toBe("καί");
    expect(seat("οἶκον", "μου")).toBe("οἶκόν");
    expect(seat("ἄνθρωπος", "τις")).toBe("ἄνθρωπός");
    expect(seat("λόγος", "μου")).toBe("λόγος");
    expect(seat("θεός", "μου")).toBe("θεός");
    expect(seat("τίς", "ἐρεῖ")).toBe("τίς");
    expect(seat("τῷ", "οἴκῳ")).toBe("τῷ");
  });

  it("gives a word of ours in the same place its accent, then our one form, then the table's", () => {
    // ἦν stands in the place; elsewhere the letters are also ἤν
    const same = adopt("καὶ ἦν ἐκεῖ", [[1, 2, "ην"]], ["ἤν"]);
    expect(same).toEqual({ text: "ἦν ἐκεῖ", form: ["ours"], faults: [] });
    expect(adopt("καὶ ἐκεῖ", [[2, 1, "λογοσ"]], ["λόγος", "λόγος"]).form).toEqual(["corpus"]);
    const two = adopt("καὶ ἐκεῖ", [[2, 1, "ην"]], ["ἤν", "ἦν"]);
    expect(two.form).toEqual(["printed"]);
    expect(two.faults).toEqual([
      "ην (2kgdms.10.2 1.1): our text does not settle its accent; add its form",
    ]);
    expect(adopt("καὶ ἐκεῖ", [[2, 1, "ην"]], ["ἤν", "ἦν"], ["ἦν"])).toEqual({
      text: "καὶ ἦν ἐκεῖ",
      form: ["table"],
      faults: [],
    });
  });

  it("takes the table's form for one word before its form for every place, and as it is written", () => {
    const table = ["ἦν", "Ἣν 2kgdms.10.2 1.1"];
    expect(adopt("καὶ ἐκεῖ", [[2, 1, "ην ην"]], [], table).text).toBe("καὶ Ἣν ἦν ἐκεῖ");
  });

  it("names a word without an accent and a row no word uses", () => {
    expect(adopt("καὶ ἐκεῖ", [[2, 1, "αββα"]], [], ["αββα", "λόγος"]).faults).toEqual([
      "αββα (2kgdms.10.2 1.1): no accent; add its form",
      "λόγος (λογοσ): no adopted word takes this row; take it out",
    ]);
    // (an enclitic, a proclitic and an elided word need none)
    expect(adopt("καὶ ἐκεῖ", [[2, 1, "ουκ δι’ μου"]], ["οὐκ", "δι’", "μου"]).faults).toEqual([]);
  });

  it("gives a word that opens a speech the capital of the word it replaces, and no other word", () => {
    const ours = ["ἰδοὺ", "πορεύου", "ὅτι"];
    expect(adopt("εἶπεν Ἰδοὺ ἥκει", [[2, 2, "πορευου οτι"]], ours).text).toBe(
      "εἶπεν Πορεύου ὅτι ἥκει"
    );
    expect(adopt("εἶπεν Δαυεὶδ ἥκει", [[2, 2, "οτι"]], ours).text).toBe("εἶπεν ὅτι ἥκει");
  });

  it("writes Κύριος where no article stands before it, as Swete does", () => {
    const ours = ["κύριος", "ὁ", "μου", "κύριε"];
    const of = (put: string) => adopt("εἶπεν ἥκει", [[2, 1, put]], ours).text;
    expect(of("κυριοσ")).toBe("εἶπεν Κύριος ἥκει");
    expect(of("ο κυριοσ")).toBe("εἶπεν ὁ κύριος ἥκει");
    expect(of("κυριε μου")).toBe("εἶπεν κύριέ μου ἥκει");
  });

  it("does not leave a point after a word that leads the next, or before a pronoun", () => {
    const ours = ["μὴ", "καὶ", "διότι", "κυρίου", "πλὴν", "ἀλλὰ", "πόλιν", "δι’", "οὓς"];
    const of = (verse: string, lo: number, hi: number, put: string) =>
      adopt(verse, [[lo, hi, put]], ours).text;
    // 2 Kgdms 24:14, 4 Kgdms 9:16
    expect(of("σφόδρα, εἰς χεῖρας", 2, 1, "και")).toBe("σφόδρα, καὶ εἰς χεῖρας");
    expect(of("ἐπορεύθη Ἰσραήλ, ὅτι Ἰωρὰμ", 2, 3, "πολιν διοτι")).toBe(
      "ἐπορεύθη πόλιν, διότι Ἰωρὰμ"
    );
    expect(of("Σαλμανά, ἐν οἷς ὠνειδίσατε", 2, 3, "δι’ ουσ")).toBe("Σαλμανά, δι’ οὓς ὠνειδίσατε");
    // 2 Kgdms 16:4
    expect(of("τοῦ βασιλέως, μου", 2, 2, "κυριου")).toBe("τοῦ κυρίου μου");
    // 2 Kgdms 13:26, 18:18: none after a word that opens a speech, or a preposition of ours
    expect(of("Ἀβεσσαλώμ Μή, πορευθήτω", 2, 2, "αλλα")).toBe("Ἀβεσσαλώμ Ἀλλὰ πορευθήτω");
    expect(of("στήλην ἐν ᾗ ἐλήμφθη, τῇ κοιλάδι", 3, 4, "")).toBe("στήλην ἐν τῇ κοιλάδι");
    // 4 Kgdms 10:21: of the points before a καί of ours, the last left out
    expect(of("Ἰσραὴλ Καὶ νῦν, πάντες. ἦλθον", 3, 4, "")).toBe("Ἰσραὴλ. Καὶ ἦλθον");
  });
});
