// Rule 4 (#222): inside a revised stretch, the Lucianic group's reading where
// at least two of its manuscripts agree against B; both editions read, each
// manuscript counted once.

import { describe, expect, it } from "vitest";
import type { Dagger } from "./brooke-mclean.js";
import { ROWS_HEADER } from "./swete-apparatus.js";
import {
  type Accents,
  type Asterisked,
  type BmLeafFacts,
  type ByHand,
  type GreekWord,
  LUCIANIC,
  type Unit,
  accentKey,
  applyUnits,
  bmLeafFacts,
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
  [150, { extant: new Set(LUCIANIC), notes: new Map(), printed: new Map(), own: new Map() }],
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
    expect(text.split("\n")[1]).toMatch(/^10\t2\tΠοιήσω \S+ μετὰ Ἁννών\.$/u);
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
        (ms) => ms === "w", // (which has no note: it reads B)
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

  it("reads a manuscript named by hand from Holmes–Parsons where Brooke–McLean's note is not on our word (#457)", () => {
    const words = ["ἀπὸ", "Γαβααθαμωρὰ"].map((word, i) => ({
      ref: "judg.7.1",
      n: i + 1,
      pre: "",
      word,
      post: "",
    }));
    // (Brooke–McLean's lemmas are γαβααθ and αμωρα: neither is our word)
    const { cites: cited } = cites(
      "holmes-parsons",
      "judg",
      [
        row(
          "judg|7:1|1|1|1|Γαβααθαμωραὶ|7:1|2|Γαβααθαμωρὰ|54|substitution||του βωμου του Αβορε||ok"
        ),
      ],
      new Map([["7:1", words]]),
      [{ book: "judg", from: "1:1", to: "21:25" }],
      dictionary([])
    );
    const read = (reading: string) => {
      const [u] = decide("judg", "7:1", words, cited, () => true, [
        { book: "judg", ref: "7:1", words: "2", reading },
      ]);
      return [u.result, u.reading];
    };
    expect(read("54")).toEqual(["adopted", "του βωμου του Αβορε"]);
    expect(read("w")[0]).toBe("not applied");
  });

  it("reads the words put into a gap by the number they take there, `1.1` after word 1 (#455)", () => {
    const words = ["τοῦ", "πορευθῆναι", "αὐτόν"].map((word, i) => ({
      ref: "judg.19.8",
      n: i + 1,
      pre: "",
      word,
      post: "",
    }));
    // 54 adds δη after word 1 and has another word for word 3; the other three read B
    const { cites: cited } = cites(
      "brooke-mclean",
      "judg",
      [
        row("judg|19:8|1|1|1|του|19:8|1|τοῦ|g|addition|+|δη||ok"),
        row("judg|19:8|1|1|2|αυτον|19:8|3|αὐτόν|g|substitution||αυτους||ok"),
      ],
      new Map([["19:8", words]]),
      [{ book: "judg", from: "1:1", to: "21:25" }],
      dictionary([])
    );
    const units = (at: string) =>
      decide("judg", "19:8", words, cited, (ms) => ["n", "o", "w"].includes(ms), [
        { book: "judg", ref: "19:8", words: at, reading: "54" },
      ]).map((u) => u.result);
    expect(units("1.1")).toEqual(["adopted", "not applied"]);
    expect(units("3")).toEqual(["not applied", "adopted"]);
    expect(() => units("1")).toThrow(/but no unit/u);
  });

  it("reads some words of a unit as another manuscript, by a second row for them (#452)", () => {
    const words = ["Εἰς", "γῆν", "νότου", "ἐκδέδοσαί", "με"].map((word, i) => ({
      ref: "judg.1.14",
      n: i + 1,
      pre: "",
      word,
      post: "",
    }));
    // 54 has another word for word 1 and a slip for 4-5, where w has B's words;
    // an unclear note on 75 joins them in one unit
    const { cites: cited } = cites(
      "brooke-mclean",
      "judg",
      [
        row("judg|1:14|1|1|1|εισ|1:14|1|Εἰς|g|substitution||επι||ok"),
        row("judg|1:14|1|1|2|εκδεδοσαι με|1:14|4-5|ἐκδέδοσαί με|g|substitution||εκδεδωμε||ok"),
      ],
      new Map([["1:14", words]]),
      [{ book: "judg", from: "1:1", to: "21:25" }],
      dictionary([])
    );
    const whole = { ...cited[0], ms: "75", siglum: "n", s: 1, e: 5, lo: 0, hi: 10, seq: null };
    const read = (...rows: [words: string, reading: string][]) =>
      decide(
        "judg",
        "1:14",
        words,
        [...cited, whole],
        () => true,
        rows.map(([at, reading]) => ({ book: "judg", ref: "1:14", words: at, reading }))
      ).map((u) => [u.result, u.reading]);
    expect(read(["1", "54"])).toEqual([["adopted", "επι γῆν νότου εκδεδωμε"]]);
    const mixed = [["adopted", "επι γῆν νότου ἐκδέδοσαί με"]];
    expect(read(["1", "54"], ["4-5", "w"])).toEqual(mixed);
    expect(read(["1", "54"], ["4-5", "B"])).toEqual(mixed);
    expect(() => read(["1", "54"], ["5", "w"])).toThrow(/cuts a run/u);
  });

  it("puts a Brooke–McLean note on the word its lemma spells otherwise, in the verse it stands under (#457)", () => {
    const verses = (ref: string, text: string) =>
      new Map([
        [
          ref,
          text.split(" ").map((word, i) => ({
            ref: `2kgdms.${ref.replace(":", ".")}`,
            n: i + 1,
            pre: "",
            word,
            post: "",
          })),
        ],
      ]);
    // our words S-E the note of LEMMA is put on, in a verse of TEXT; null: not placed
    const on = (lemma: string, text: string) => {
      const { cites: cited, unplaced } = cites(
        "brooke-mclean",
        "2kgdms",
        [row(`2kgdms|13:9|150|1|1|${lemma}||||o|substitution||λογος||unmatched`)],
        verses("13:9", text),
        [{ book: "2kgdms", from: "10:1", to: "24:25" }],
        dictionary([])
      );
      expect(cited.length + unplaced.length).toBe(1);
      return cited[0] ? [cited[0].s, cited[0].e, cited[0].seq] : null;
    };
    expect(on("ηθελησεν", "καὶ οὐκ ἠθέλησε φαγεῖν")).toEqual([3, 3, ["λογος"]]);
    // `2°`: the second of two spellings of a name (13:29)
    expect(on("αβεσσαλωμ 2°", "τοῦ Ἀβεσσαλὼν καθὰ Ἀβεσσαλώμ")).toEqual([4, 4, ["λογος"]]);
    // a verse divided otherwise: the words are ours as printed (4 Kgdms 4:6)
    expect(on("εως — σκευη", "ἕως ἐπλήσθησαν τὰ σκεύη καὶ")).toEqual([1, 4, ["λογος"]]);
    // one word of the edition's that we write as two (24:6), and its article that we lack (Judg 9:42)
    expect(on("δανειδαν", "εἰς Δὰν Εἰδὰν καὶ")).toEqual([2, 3, ["λογος"]]);
    expect(on("τον αγρον", "ὁ λαὸς εἰς ἀγρόν")).toEqual([4, 4, ["λογος"]]);
    // a name with a letter more at its start (15:21), and a word our spelling ends in ν (23:19)
    expect(on("σεθθει", "ἀπεκρίθη Ἐθθεὶ τῷ")).toEqual([2, 2, ["λογος"]]);
    expect(on("ηλθεν", "τριῶν οὐκ ἦλθε")).toEqual([3, 3, ["λογος"]]);
    // a word of ours too short to know by its spelling (2:13), or two that would do
    expect(on("εν", "ἐξῆλθον ἐκ Χεβρών")).toBeNull();
    expect(on("ηθελησεν", "ἠθέλησε καὶ ἠθέλησε")).toBeNull();
  });

  it("puts a reading for words of two verses in the verse it is printed under, and leaves the rest out of the other (#457)", () => {
    const words = (ref: string, text: string): [string, GreekWord[]] => [
      ref,
      text.split(" ").map((word, i) => ({
        ref: `judg.${ref.replace(":", ".")}`,
        n: i + 1,
        pre: "",
        word,
        post: "",
      })),
    ];
    const verses = new Map([
      words("5:10", "ἐφ’ ὁδῷ διηγεῖσθε"),
      words("5:11", "ἀπὸ φωνῆς ἀνακρουομένων"),
      words("5:12", "ἐξεγείρου"),
    ]);
    const cited = (line: string) => {
      const { cites: out, unplaced } = cites(
        "brooke-mclean",
        "judg",
        [row(line)],
        verses,
        [{ book: "judg", from: "1:1", to: "21:25" }],
        dictionary([])
      );
      return [...out.map((c) => [c.verse, c.s, c.e, c.seq]), ...unplaced.map((r) => r.status)];
    };
    const lemma = "διηγεισθε απο φωνης|5:10|3-5:11#2|διηγεῖσθε ἀπὸ φωνῆς|g";
    expect(cited(`judg|5:11|1|1|1|${lemma}|substitution||φθεγξασθε φωνην||ok`)).toEqual([
      ["5:10", 3, 3, []],
      ["5:11", 1, 2, ["φθεγξασθε", "φωνην"]],
    ]);
    expect(cited(`judg|5:10|1|1|1|${lemma}|substitution||φθεγξασθε φωνην||ok`)).toEqual([
      ["5:10", 3, 3, ["φθεγξασθε", "φωνην"]],
      ["5:11", 1, 2, []],
    ]);
    // an omission over two verses is a gap in the manuscript, not a reading
    expect(cited(`judg|5:10|1|1|1|${lemma}|omission|om|||ok`)).toEqual(["spans two verses"]);
    // and with a whole verse between them the words are not two verses' end and start
    const far = "διηγεισθε — εξεγειρου|5:10|3-5:12#1|διηγεῖσθε — ἐξεγείρου|g";
    expect(cited(`judg|5:10|1|1|1|${far}|substitution||λογος||ok`)).toEqual(["spans two verses"]);
  });

  it("reads a manuscript Brooke–McLean collates and is silent on as the edition's printed words (#459)", () => {
    const verse = (text: string) =>
      new Map([
        [
          "9:42",
          text
            .split(" ")
            .map((word, i): GreekWord => ({ ref: "judg.9.42", n: i + 1, pre: "", word, post: "" })),
        ],
      ]);
    const facts = new Map<number, BmLeafFacts>([
      [
        1,
        {
          extant: new Set(["54", "59", "75"]),
          notes: new Map(),
          printed: new Map(),
          own: new Map(),
        },
      ],
    ]);
    // each manuscript's words for our S-E (E = S-1: put in before S), with the edition's words in DAGGER
    const read = (
      text: string,
      dagger: Pick<Dagger, "printed" | "b" | "after">,
      ...notes: string[]
    ) => {
      const { cites: out, unplaced } = cites(
        "brooke-mclean",
        "judg",
        notes.map((n) => row(`judg|9:42|1|1|1|${n}`)),
        verse(text),
        [{ book: "judg", from: "1:1", to: "21:25" }],
        dictionary([]),
        facts,
        [{ ref: "9:42", ...dagger }]
      );
      expect(unplaced).toEqual([]);
      return Object.fromEntries(out.map((c) => [c.ms, [c.s, c.e, c.seq?.join(" ")]]));
    };
    const other = "και|9:42|1|καὶ|g|substitution||ος||ok";
    // (9:24) a word B leaves out: 54's note is on another word of ours; a note on the words before too has its own
    const his = { printed: ["αυτου"], b: [], after: ["αδελφους"] };
    const brothers = "τους αδελφους αυτου||||n|substitution||τον αδελφον αυτων||unmatched";
    expect(read("καὶ τοὺς ἀδελφούς", his, other.replace("|g|", "|K|"), brothers)).toEqual({
      54: [4, 3, "αυτου"],
      59: [4, 3, "αυτου"],
      75: [2, 3, "τον αδελφον αυτων"],
      K: [1, 1, "ος"],
    });
    // (9:42) a reading for the edition's word and ours together leaves neither
    const field = "τον αγρον||||l|substitution||το πεδιον||unmatched";
    const the = { printed: ["τον"], b: [], after: ["εις"] };
    expect(read("εἰς ἀγρόν", the, field)).toEqual({
      54: [2, 1, "τον"],
      59: [2, 2, "το πεδιον"],
      75: [2, 1, "τον"],
    });
    // (13:14) another word than B's, and a note on it; a note over the place on words of ours speaks for it
    const her = { printed: ["αυτη"], b: ["αυτω"], after: ["ενετειλαμην"] };
    const hers = "αυτη||||n|substitution||αυτης||unmatched";
    const lacks = "ενετειλαμην — φυλαξεται|9:42|1-3|ἐνετειλάμην αὐτῷ φυλάξεται|l|omission|om|||ok";
    expect(read("ἐνετειλάμην αὐτῷ φυλάξεται", her, hers, lacks)).toEqual({
      54: [2, 2, "αυτη"],
      59: [1, 3, ""],
      75: [2, 2, "αυτης"],
    });
    // (20:25) a reading, or an omission, of some of the words leaves the rest
    const all = { printed: "παντες ουτοι ελκοντες ρομφαιαν".split(" "), b: [], after: ["γην"] };
    const drawn = "παντες ουτοι ελκοντες||||g|substitution||παντων τουτων σπωμενων||unmatched";
    const these = "ουτοι||||l|omission|om|ουτοι||unmatched";
    expect(read("τὴν γῆν", all, drawn, these)).toEqual({
      54: [3, 2, "παντων τουτων σπωμενων ρομφαιαν"],
      59: [3, 2, "παντες ελκοντες ρομφαιαν"],
      75: [3, 2, "παντες ουτοι ελκοντες ρομφαιαν"],
    });
  });

  it("puts the edition's words where most of the group is silent on them (#459)", () => {
    const words = ["τοὺς", "ἀδελφούς"].map((word, i): GreekWord => ({
      ref: "judg.9.24",
      n: i + 1,
      pre: "",
      word,
      post: "",
    }));
    const cited = cites(
      "brooke-mclean",
      "judg",
      [row("judg|9:24|1|1|1|αδελφους|9:24|2|ἀδελφούς|n|substitution||αδελφον||ok")],
      new Map([["9:24", words]]),
      [{ book: "judg", from: "1:1", to: "21:25" }],
      dictionary([]),
      new Map([
        [
          1,
          {
            extant: new Set(["54", "59", "75"]),
            notes: new Map(),
            printed: new Map(),
            own: new Map(),
          },
        ],
      ]),
      [{ ref: "9:24", printed: ["αυτου"], b: [], after: ["αδελφους"] }]
    ).cites;
    const units = decide("judg", "9:24", words, cited, (ms) => ["54", "59", "75"].includes(ms));
    expect(units.map((u) => [u.reading, u.result, u.support])).toEqual([
      ["ἀδελφούς αυτου", "adopted", "54 59"],
    ]);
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

  it("counts `rell` for a manuscript another note only moves words past these for: it does not read B (2 Kgdms 18:11)", () => {
    const { report } = run([
      `2kgdms|10:2|150|1|1|ελεος|10:2|2|ἔλεος|o|transposition||υιου|post|ok`,
      `2kgdms|10:2|150|1|2|μετα|10:2|3|μετὰ|rell|substitution||προς||ok`,
    ]);
    expect(report[0].slice(3, 5)).toEqual(["ἔλεος προς Ἁννὼν υἱοῦ", "adopted"]);
    expect(report[0].slice(6, 10)).toEqual([
      "19 108 93 127",
      "",
      "",
      "82: rell brooke-mclean 150:1:2: two readings of one place",
    ]);
  });

  it("does not count `rell` for a manuscript another note names for a wider stretch (2 Kgdms 23:18)", () => {
    const verse = ["ἔλεος", "μετὰ", "Ἁννὼν"].map((word, i) => ({
      ref: "2kgdms.10.2",
      n: i + 1,
      pre: "",
      word,
      post: "",
    }));
    const note = (n: number, rest: string) =>
      row(`2kgdms|10:2|150|1|${n}|${rest}|substitution||${n === 1 ? "λογοσ προσ" : "παρα"}||ok`);
    const { cites: cited } = cites(
      "brooke-mclean",
      "2kgdms",
      [note(1, "ελεος—μετα|10:2|1-2|ἔλεος μετὰ|c₂"), note(2, "μετα|10:2|2|μετὰ|rell")],
      new Map([["10:2", verse]]),
      [{ book: "2kgdms", from: "10:1", to: "24:25" }],
      dictionary([]),
      new Map([
        [150, { extant: new Set(["127"]), notes: new Map(), printed: new Map(), own: new Map() }],
      ])
    );
    const units = decide("2kgdms", "10:2", verse, cited, () => false);
    expect(units.map((u) => [u.reading, u.support, u.unclear])).toEqual([
      ["λογοσ προσ", "127", ""],
    ]);
  });

  it("puts a word moved `post ελεος 2°` after that ἔλεος where the word stands twice (4 Kgdms 3:22)", () => {
    const verse = ["ἔλεος", "μετὰ", "ἔλεος", "Ναάς"].map((word, i) => ({
      ref: "2kgdms.10.2",
      n: i + 1,
      pre: "",
      word,
      post: "",
    }));
    const read = (note: string) => {
      const { cites: cited } = cites(
        "brooke-mclean",
        "2kgdms",
        [row("2kgdms|10:2|150|1|1|μετα|10:2|2|μετὰ|b|transposition||ελεος|post|ok")],
        new Map([["10:2", verse]]),
        [{ book: "2kgdms", from: "10:1", to: "24:25" }],
        dictionary([]),
        new Map([
          [
            150,
            {
              extant: new Set(),
              notes: new Map([["1:1", note]]),
              printed: new Map(),
              own: new Map(),
            },
          ],
        ])
      );
      return cited.map((c) => [c.s, c.e, c.seq?.join(" ")]);
    };
    const twice = (x: unknown) => [x, x];
    expect(read("μετα] post ελεος 2° b")).toEqual(twice([2, 3, "ἔλεος μετὰ"]));
    expect(read("μετα] post ελεος 1° b")).toEqual(twice([1, 2, "ἔλεος μετὰ"]));
    // no place given, or one the verse lacks: not placed
    expect(read("μετα] post ελεος b")).toEqual(twice([2, 2, undefined]));
    expect(read("μετα] post ελεος 3° b")).toEqual(twice([2, 2, undefined]));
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
          own: new Map(),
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
    expect(spelling("δυναμει")).toBe(spelling("δυναμι"));
    // the dative of a word in -σις and its accusative are two forms (2 Kgdms 16:12)
    expect(spelling("ταπείνωσιν")).not.toBe(spelling("ταπεινώσει"));
    expect(spelling("πόλιν")).not.toBe(spelling("πόλει"));
  });

  it("does not put our own word in for itself where a name ends in -αι for -ε (Βηρσάβεε, #452)", () => {
    const greek = "ref\tn\tpre\tword\tpost\n2kgdms.10.2\t1\t\tΒηρσάβεε\t.\n";
    const out = new Map(
      lucianicOutputs(
        () => greek,
        [{ id: "2kgdms", stem: "10-2kgdms" }],
        [{ book: "2kgdms", from: "10:1", to: "24:25" }],
        dictionary(["Βηρσάβεε"]),
        {
          bm: () =>
            ["𝑏", "o", "c₂", "e₂"].map((w) =>
              row(bm(w, "βηρσαβεε|10:2|1|Βηρσάβεε|W|substitution||βηρσαβεαι||ok"))
            ),
          hp: () => [],
          leaves: () => leaves,
        }
      )
    );
    expect(out.get("data/reports/lucianic-kingdoms.tsv")).toContain("not applied\tspelling only");
    expect(out.get("data/text/10-2kgdms.words.tsv") ?? "").not.toContain("added");
  });

  it("leaves out our word where the details of the reading give the manuscripts none for it (#455)", () => {
    const both = ["b", "o", "c₂", "e₂"].map((w) =>
      bm(w, "ελεος μετα|10:2|2-3|ἔλεος μετὰ|W|substitution||οικτιρμον ελεος μετα||ok")
    );
    expect(run(both).text).toContain("Ποιήσω οικτιρμον ἔλεος μετὰ");
    const [leaf, facts] = [...leaves][0];
    const own = new Map(LUCIANIC.map((ms) => [`1:1 ${ms}`, ["οικτιρμον", "ελεος"]]));
    expect(run(both, [], new Map([[leaf, { ...facts, own }]])).text).toContain(
      "Ποιήσω οικτιρμον ἔλεος Ἁννὼν"
    );
  });

  it("adopts the reading Brooke–McLean gives for the whole group, whatever Holmes–Parsons has (#455)", () => {
    const hp = (ms: string, w = "ἔλεος") =>
      `2kgdms|10:2|469|9|2|ἔλεος|10:2|2|ἔλεος|${ms}|substitution||${w}||ok`;
    const others = ["19", "82", "93", "108"].map((ms) => hp(ms, "οικτιρμον"));
    const all = run(["b", "o", "c₂", "e₂"].map(sub), others).report[0];
    expect(all.slice(3, 7)).toEqual([
      "ελεον",
      "adopted",
      "the editions differ on 19 108 82 93; Brooke–McLean's agreed reading stands",
      "19 108 82 93 127",
    ]);
    // split in Brooke–McLean (127 silent: it reads B)
    expect(run(["b", "o", "e₂"].map(sub), others).report[0].slice(4, 6)).toEqual([
      "not applied",
      "the two editions disagree on 19 108 82 93",
    ]);
    // 127 unclear in Brooke–McLean
    const unclear = bm("c₂", "ελεος|10:2|2|ἔλεος|W|substitution||ελ.||ok");
    expect(run([...["b", "o", "e₂"].map(sub), unclear], others).report[0][4]).toBe("not applied");
    // one manuscript only that Brooke–McLean collates here
    const one = new Map([[150, { ...leaves.get(150)!, extant: new Set(["82"]) }]]);
    expect(run([sub("o")], others, one).report[0][5]).not.toMatch(/agreed/u);
    // agreed on B, by silence: the page has a note on another word
    const elsewhere = bm("o", "υιου|10:2|5|υἱοῦ|W|substitution||θυγατρος||ok");
    expect(run([elsewhere], others).report[0][4]).toBe("not applied");
  });

  it("leaves out the whole verses every manuscript of the group omits, by our numbers for them (#452)", () => {
    const omits = (w: string, ref = "10:3", marks = "totum comma") =>
      `2kgdms|${ref}|150|2|1|||||${w}|omission|om||${marks}|verse`;
    const group = ["b", "o", "c₂", "e₂"];
    const verses = (rows: string[], extant = leaves) => run(rows, [], extant).text.split("\n");
    const { text, words, report } = run(group.map((w) => omits(w)));
    expect(text.split("\n").slice(1, 3)).toEqual([
      "10\t2\tΠοιήσω ἔλεος μετὰ Ἁννὼν υἱοῦ Ναάς.",
      "10\t3\t",
    ]);
    expect(words).toMatch(/10\.3\t4\tὀλιγώσῃς\tomitted\tswete\t#222 rule 4\t19 108 82 93 127\t/u);
    expect(report).toHaveLength(1);
    expect(report[0].slice(1, 7)).toEqual([
      "10:3",
      "σκεύη κενά μὴ ὀλιγώσῃς",
      "(nothing)",
      "adopted",
      "",
      "19 108 82 93 127",
    ]);
    // `rell` is of the group too, and a run of verses is each of them
    expect(verses([omits("rell", "10:2-3", "")]).slice(1, 3)).toEqual(["10\t2\t", "10\t3\t"]);
    // Holmes–Parsons does not hold it back
    const hp = `2kgdms|10:3|469|9|2|κενὰ|10:3|2|κενά|82|substitution||καινα||ok`;
    expect(
      run(
        group.map((w) => omits(w)),
        [hp]
      ).text
    ).toContain("10\t3\t\n");

    // only some of them: not read there, as before
    const some = run([omits("b"), omits("o")]);
    expect(some.text).toContain("10\t3\tσκεύη");
    expect(some.report[0].slice(3, 6)).toEqual([
      "om",
      "not applied",
      "cannot be put on our words (verse, omission)",
    ]);
    // a corrector, a space left for the words, or a manuscript that has the page in part
    expect(verses([...group.slice(1).map((w) => omits(w)), omits("bᵃ")])[2]).toContain("σκεύη");
    expect(verses(group.map((w) => omits(w, "10:3", "(spat relict)")))[2]).toContain("σκεύη");
    const facts = leaves.get(150)!;
    const torn = { ...facts, extant: new Set(["19", "108", "82", "93"]) };
    const three = ["b", "o", "e₂"].map((w) => omits(w));
    expect(verses(three, new Map([[150, torn]]))[2]).toBe("10\t3\t");
    expect(verses(three, new Map([[150, { ...torn, partly: new Set(["127"]) }]]))[2]).toContain(
      "σκεύη"
    );
    // one manuscript only
    const one = new Map([[150, { ...facts, extant: new Set(["82"]) }]]);
    expect(verses([omits("o")], one)[2]).toContain("σκεύη");

    // the edition's 10:4 is our 10:3, and what it numbers 10:3 begins in our 10:2
    // (3 Kgdms 22:41-51 is our 22:41-50; our 22:51 is its 22:52)
    const noted = (ref: string, at: string) => `2kgdms|${ref}|150|3|1|${at}|A|agrees||||ok`;
    const shifted = [noted("10:2", "ελεος|10:2|2|ἔλεος"), noted("10:3", "ναας|10:2|6|Ναάς")];
    const next = noted("10:4", "κενα|10:3|2|κενά");
    expect(verses([...shifted, next, ...group.map((w) => omits(w))]).slice(1, 3)).toEqual([
      "10\t2\tΠοιήσω ἔλεος μετὰ Ἁννὼν υἱοῦ Ναάς.",
      "10\t3\tσκεύη κενά· μὴ ὀλιγώσῃς.",
    ]);
    expect(verses([...shifted, next, ...group.map((w) => omits(w, "10:3-4", ""))])[2]).toBe(
      "10\t3\t"
    );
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
        {
          extant: new Set(["54", "59", "75", "82", "w"]),
          notes: new Map(),
          printed: new Map(),
          own: new Map(),
        },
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
    table: readonly string[] = [],
    byHand: Partial<ByHand> = {}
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
      accents,
      { points: new Map(), words: new Map(), ...byHand }
    );
    return {
      text: verses.split("\n")[1].split("\t")[2],
      kept: provenance
        .split("\n")
        .filter((l) => l.includes("\tkept\t") && l.includes("#448"))
        .map((l) => l.split("\t").slice(1).join(" ")),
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
    expect(same).toEqual({ text: "ἦν ἐκεῖ", kept: [], form: ["ours"], faults: [] });
    expect(adopt("καὶ ἐκεῖ", [[2, 1, "λογοσ"]], ["λόγος", "λόγος"]).form).toEqual(["corpus"]);
    const two = adopt("καὶ ἐκεῖ", [[2, 1, "ην"]], ["ἤν", "ἦν"]);
    expect(two.form).toEqual(["printed"]);
    expect(two.faults).toEqual([
      "ην (2kgdms.10.2 1.1): our text does not settle its accent; add its form",
    ]);
    expect(adopt("καὶ ἐκεῖ", [[2, 1, "ην"]], ["ἤν", "ἦν"], ["ἦν"])).toEqual({
      text: "καὶ ἦν ἐκεῖ",
      kept: [],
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
      "λόγος (λογοσ): no word takes this row; take it out",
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
    // said to a man (Judg 4:18): a row for its place is as it is written
    const row = ["κύριε 2kgdms.10.2 1.1"];
    expect(adopt("εἶπεν ἥκει", [[2, 1, "κυριε"]], [], row).text).toBe("εἶπεν κύριε ἥκει");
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

  it("sets the accent of a word that stays for its new neighbor, and records Swete's (#448)", () => {
    // a stop gone, an enclitic come or gone, a stop come
    const gone = adopt("ἦλθεν ἀνήρ, ἐκεῖνος ἦν", [[3, 3, "και"]], ["καὶ"]);
    expect([gone.text, gone.kept]).toEqual(["ἦλθεν ἀνήρ, καὶ ἦν", []]);
    const moved = adopt("ἦλθεν ἀνήρ, ἐκεῖνος ἦν", [[3, 2, "εκεινοσ"]]);
    expect(moved.text).toBe("ἦλθεν ἀνὴρ ἐκεῖνος, ἐκεῖνος ἦν");
    expect(moved.kept).toEqual(["2 ἀνὴρ kept swete #448  swete ἀνήρ seat"]);
    expect(adopt("Ἐγὼ δὲ ἥκω", [[2, 2, "ειμι"]], ["εἰμι"]).text).toBe("Ἐγώ εἰμι ἥκω");
    expect(adopt("οἶκόν μου ἔχω", [[2, 2, ""]]).text).toBe("οἶκον ἔχω");
    expect(adopt("ἰδὼν αὐτὸν ἐκεῖνος, ἦν", [[3, 3, ""]]).text).toBe("ἰδὼν αὐτόν, ἦν");
  });

  it("reads no name after a word that leads it as the opening of a speech (Judg 9:34) (#448)", () => {
    expect(adopt("ἐπὶ Συχὲμ ἦν", [[2, 2, "Σικιμα"]], ["σίκιμα"], ["Σίκιμα"]).text).toBe(
      "ἐπὶ Σίκιμα ἦν"
    );
  });

  it("leaves Swete's own accent where the words beside it are his (#448)", () => {
    const { text, kept } = adopt("τὸν λαὸν. ἀνήρ ἦν ἐκεῖ", [[4, 4, "ηλθεν"]], ["ἦλθεν"]);
    expect([text, kept]).toEqual(["τὸν λαὸν. ἀνήρ ἦλθεν ἐκεῖ", []]);
  });

  it("corrects a word that stays by a row for its number, which must change it (#448)", () => {
    const at = (row: string) => adopt("ὃ λόγος ἦν", [[3, 3, ""]], [], [row]);
    expect(at("ὁ 2kgdms.10.2 1")).toMatchObject({
      text: "ὁ λόγος",
      kept: ["1 ὁ kept swete #448  swete ὃ table"],
      faults: [],
    });
    expect(at("λόγος 2kgdms.10.2 2").faults).toEqual([
      "λόγος (λογοσ 2kgdms.10.2 2): no word takes this row; take it out",
    ]);
    // an enclitic, no longer before another (2 Kgdms 13:20)
    const enclitic = adopt("καρδίᾳ σού ἐστιν ἐκεῖ", [[3, 3, ""]], [], ["σου 2kgdms.10.2 2"]);
    expect(enclitic.text).toBe("καρδίᾳ σου ἐκεῖ");
    // (a word that no longer stands)
    expect(at("ἦν 2kgdms.10.2 3").faults).toHaveLength(1);
  });

  it("writes a name that differs from ours only in spelling as we do (#448)", () => {
    // the verse's own spelling, the book's, and any other of our text
    const of = (put: string, ours: readonly string[] = [], table: readonly string[] = []) => {
      const r = adopt("Ἐδώμ ἦλθεν Ἐλεισαῖε", [[2, 1, put]], ["ἦλθεν", ...ours], table);
      return [r.text.split(" ")[1], r.form[0]];
    };
    expect(of("αιδωμ")).toEqual(["Ἐδὼμ", "name"]);
    expect(of("ελισεαι")).toEqual(["Ἐλεισαῖε", "name"]);
    expect(of("νομαν", ["Ναιμάν"])).toEqual(["νομαν", "printed"]);
    expect(of("νεμαν", ["Ναιμάν"])).toEqual(["Ναιμὰν", "name"]);
    // a row says it is another name; a spelling of our own text stays, but for the verse's
    expect(of("αιδωμ", [], ["Αἰδώμ"])).toEqual(["Αἰδὼμ", "table"]);
    expect(of("νεμαν", ["Ναιμάν", "Ναιμάν", "Νεμάν"])).toEqual(["Νεμὰν", "corpus"]);
    expect(of("ελισαιε", ["Ἐλισαῖε"])).toEqual(["Ἐλεισαῖε", "name"]);
    // no ordinary word is one
    expect(of("ειδωμ", ["ἴδωμ", "Ἰδώμ", "εἴδωμ"])).toEqual(["εἴδωμ", "corpus"]);
  });

  it("moves, drops or puts in a point by hand, and fails where the row changes nothing (#448)", () => {
    const at = (points: readonly (readonly [string, string])[]) =>
      adopt("καὶ ἀπέθανεν, ἀνὴρ ἦν", [[4, 3, "τισ"]], ["τις"], [], {
        points: new Map(points.map(([n, p]) => [`2kgdms.10.2#${n}`, p])),
      }).text;
    expect(at([])).toBe("καὶ ἀπέθανεν, ἀνήρ τις ἦν");
    expect(
      at([
        ["2", ""],
        ["3.1", ","],
      ])
    ).toBe("καὶ ἀπέθανεν ἀνήρ τις, ἦν");
    expect(() => at([["2", ","]])).toThrow(/2kgdms\.10\.2#2: .*already/u);
    expect(() => at([["9", ","]])).toThrow(/2kgdms\.10\.2#9: no such word/u);
  });

  it("reads our word for one put in, which must be the one the row names (#448)", () => {
    // 2 Kgdms 24:12
    const at = (n: string, theirs: string) =>
      adopt("ἐγώ εἰμι αἴρω ἐπὶ", [[2, 3, "ερω δε"]], ["δὲ"], [], {
        words: new Map([[`2kgdms.10.2#${n}`, ["αἴρω", theirs]]]),
      });
    expect(at("3.1", "ερω")).toMatchObject({
      text: "ἐγὼ αἴρω δὲ ἐπὶ",
      form: ["for ερω", "corpus"],
      faults: [],
    });
    expect(() => at("3.2", "ερω")).toThrow(/the word put in is δε, not ερω/u);
    expect(() => at("1.1", "ερω")).toThrow(/no such word put in/u);
  });

  it("spells one word put in as its own row does (παιδεία, 2 Kgdms 22:36) (#448)", () => {
    const row = ["παιδεία 2kgdms.10.2 1.2"];
    expect(adopt("ἡ ἦν", [[2, 1, "και παιδια"]], ["καὶ", "παιδία"], row)).toMatchObject({
      text: "ἡ καὶ παιδεία ἦν",
      faults: [],
    });
  });
});

describe("a leaf's witness line", () => {
  it("leaves out a manuscript printed in parentheses, unless the page says which verses it omits (#466, #463)", () => {
    const [judg, kgdms] = [bmLeafFacts("judg"), bmLeafFacts("3kgdms")];
    const on = (facts: typeof judg, leaf: number) => [...facts.get(leaf)!.extant].sort();
    // `(K)`: a fragment, and nothing on the page says what of it K lacks
    expect(on(judg, 195)).not.toContain("K");
    // ANbd-h𝑖jm-qs-zc₂e₂(f₂), and AN(b)d-h𝑖jmn(o)pqs-z(c₂e₂) twice: `22:41-51 om boc₂e₂`
    const all = on(kgdms, 98);
    expect(all).toHaveLength(5);
    expect(on(kgdms, 111)).toEqual(all);
    expect(on(kgdms, 112)).toEqual(all);
  }, 60_000);
});
