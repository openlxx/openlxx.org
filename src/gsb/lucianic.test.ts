// Rule 4 (#222): inside a revised stretch, the Lucianic group's reading where
// at least two of its manuscripts agree against B; both editions read, each
// manuscript counted once.

import { describe, expect, it } from "vitest";
import { ROWS_HEADER } from "./swete-apparatus.js";
import {
  type Asterisked,
  type BmLeafFacts,
  LUCIANIC,
  type Unit,
  applyUnits,
  cites,
  decide,
  dictionary,
  groupOf,
  lucianicOutputs,
  spelling,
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
    expect(text).toContain("10\t2\tκαί Ποιήσω");
  });

  it("gives a left-out word's closing point to the words put in for it", () => {
    const { text } = run(
      ["b", "o"].map((w) => bm(w, "ναας|10:2|6|Ναάς|W|substitution||αυτου||ok"))
    );
    expect(text).toContain("10\t2\tΠοιήσω ἔλεος μετὰ Ἁννὼν υἱοῦ Αυτου.\n");
  });

  it("keeps a closing point before words put in ahead of the next word (4 Kgdms 4:3)", () => {
    const at = (rest: string) =>
      ["b", "o"].map((w) => `2kgdms|10:3|150|1|2|${rest.replace("W", w)}`);
    // `pr και` on μη: the καί opens the next clause
    const pr = run(at("μη|10:3|3|μὴ|W|addition|pr|και||ok"));
    expect(pr.text).toContain("10\t3\tσκεύη κενά· καί μὴ ὀλιγώσῃς.\n");
    // words put in for κενα take its point; the καί put in ahead of μη does not
    const both = run([
      ...at("κενα|10:3|2|κενά|W|substitution||ἀγγεῖα καινα||ok"),
      ...at("μη|10:3|3|μὴ|W|addition|pr|και||ok"),
    ]);
    expect(both.text).toContain("10\t3\tσκεύη ἀγγεῖα καινα· καί μὴ ὀλιγώσῃς.\n");
    // `+ και` after κενα: words put in after the word take its point
    const plus = run(at("κενα|10:3|2|κενά|W|addition|+|και||ok"));
    expect(plus.text).toContain("10\t3\tσκεύη κενά καί· μὴ ὀλιγώσῃς.\n");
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
