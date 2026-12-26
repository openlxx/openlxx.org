import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { bmCli, bmRows, bmStem, bmVerses } from "./brooke-mclean-cli.js";
import {
  BM_APPARATUS,
  BM_B_ALONE,
  bmBAlone,
  bmBAloneReport,
  BM_BOOKS,
  bmManuscript,
  detailedWords,
  expandWitnesses,
  parseBmLeaf,
  readBmLeaves,
  readBmText,
  splitSigla,
  wholeWitnesses,
  withDaggers,
} from "./brooke-mclean.js";
import { readText } from "./core.js";
import type { ApparatusRow } from "./witnesses.js";
import { apparatusRows, ownToCommon, ROWS_HEADER } from "./swete-apparatus.js";
import { sweteVersesOf } from "./swete-cli.js";

const W = expandWitnesses("AMNa-km-ya₂b₂e₂");

describe("Brooke–McLean's apparatus (#219)", () => {
  it("gives a manuscript the words that a reading's details name it for (#455)", () => {
    const leaf = expandWitnesses("AMNa-ik-b₂");
    const own = (given: string, w: string) => detailedWords(given, leaf).get(w)?.join(" ");
    // Judg 2:6
    const omn =
      "απηλθαν οι υιοι ιη̅λ εκαστος εις AMN omn ⟨128⟩ ⟦om απηλθαν—ιη̅λ p | απηλθαν] απηλθον acglnwx 128 : επορευθησαν MNdefh-kmoqr-vy-b₂ | om οι w⟧";
    expect(own(omn, "g")).toBe("απηλθον οι υιοι ιη̅λ εκαστος εις");
    expect(own(omn, "o")).toBe("επορευθησαν οι υιοι ιη̅λ εκαστος εις");
    expect(own(omn, "w")).toBe("απηλθον υιοι ιη̅λ εκαστος εις");
    expect(own(omn, "p")).toBe("εκαστος εις");
    expect(own(omn, "b")).toBeUndefined();
    // Judg 3:28, 17:2 and 10:16, where the last sigla are Holmes–Parsons'
    expect(own("αφηκαν AMN rell (+ εκειθεν dglnptw)", "l")).toBe("αφηκαν εκειθεν");
    expect(own("χιλιους AMa-dgk-pw (pr τους dgklnopw)", "m")).toBeUndefined();
    expect(own("χιλιους AMa-dgk-pw (pr τους dgklnopw)", "n")).toBe("τους χιλιους");
    const last =
      "και ουκ ευηρεστησαν εν g ⟨84⟩ ⟦και] pr μονω a 84 | ευηρεστησαν] ευηρεστησε κ̅ς̅ dg 84⟧";
    expect(own(last, "g")).toBe("και ουκ ευηρεστησε κ̅ς̅ εν");
    // without its lemma, a form of one word of the reading
    expect(own("ανηνεγκεν αυτα rell (αυτας gl)", "g")).toBe("ανηνεγκεν αυτας");
    expect(own("αυτου και αυτου rell (αυτους gl)", "g")).toBeUndefined();
    // b is b′ and 𝑏, and a corrector is not the manuscript (4 Kgdms 19:10)
    const b = "ουτως ερειτε rell ⟦ουτως] ταδε b | ερειτε] λεγων b′ : ερει aᵃ⟧";
    expect([own(b, "b′"), own(b, "𝑏"), own(b, "a")]).toEqual([
      "ταδε λεγων",
      "ταδε ερειτε",
      undefined,
    ]);
    // a variant after a word is not of the sigla
    expect(own("παρα τας (τους m) βοας AMk-n", "m")).toBeUndefined();
  });

  it("expands the leaf's witnesses and a note's sigla", () => {
    expect(W).toEqual([..."AMNabcdefghijkmnopqrstuvwxy", "a₂", "b₂", "e₂"]);
    expect(expandWitnesses("AMN(Δ₁₀)a-xa₂b₂e₂").slice(0, 4)).toEqual(["A", "M", "N", "Δ₁₀"]);
    // extant on the whole page: those in parentheses left out (#217)
    expect(wholeWitnesses("A(M)Na-i(m)n-qst(v)w-c₂e₂")).toEqual([
      ..."ANabcdefghinopqstwxyz",
      "a₂",
      "b₂",
      "c₂",
      "e₂",
    ]);
    // Judges prints b′ and italic 𝑏 on the line, and ranges from 𝑏 (`a𝑏-e`)
    expect(expandWitnesses("AKMNa(b′)𝑏-e(f)g-i")).toEqual(
      "A K M N a b′ 𝑏 c d e f g h i".split(" ")
    );
    expect(splitSigla("MNdefh-kmpr-vyb₂", W)).toEqual(
      "M N d e f h i j k m p r s t u v y b₂".split(" ")
    );
    // a range to a second-alphabet minuscule, through the leaf's witnesses
    expect(splitSigla("x-b₂", W)).toEqual(["x", "y", "a₂", "b₂"]);
    expect(splitSigla("18.70.128", W)).toEqual(["18", "70", "128"]);
    expect(splitSigla("a𝑏*gnqwxa₂e₂", W)).toEqual(["a", "𝑏*", "g", "n", "q", "w", "x", "a₂", "e₂"]);
    expect(["a₂ᵃ?", "b′", "N*", "125", "Δ₁₀", "rell"].map(bmManuscript)).toEqual([
      "a₂",
      "b′",
      "N",
      "125",
      "Δ₁₀",
      "rell",
    ]);
  });

  it("reads notes: lemma, readings, sigla, Holmes–Parsons citations and remarks", () => {
    const leaf = parseBmLeaf(
      [
        "# p4oldtestamentin01broouoft leaf 0241 (printed page 887)",
        "# witnesses AMNa-km-ya₂b₂e₂",
        "1:1 βαιθλεεμ B] βιθλεεμ 𝑏cknr : βηθλεεμ AMN rell : ⟨βηθλαιεμ 131⟩ | om της hqᵃ? | {λιμὸς} λοιμος dnv | τη δευτερα ρουθ periere in r",
      ].join("\n")
    );
    expect(leaf.file.problems).toEqual([]);
    const [bethlehem, omit, ours, remark] = leaf.file.lines[0].notes;
    expect(bethlehem.lemma).toEqual(["βαιθλεεμ"]);
    expect(bethlehem.lemmaWitnesses).toEqual(["B"]);
    expect(bethlehem.readings.map((r) => [r.words, r.witnesses, r.marks])).toEqual([
      [["βιθλεεμ"], ["𝑏", "c", "k", "n", "r"], []],
      [["βηθλεεμ"], ["A", "M", "N", "rell"], []],
      [["βηθλαιεμ"], ["131"], ["⟨HP⟩"]],
    ]);
    expect([omit.lemma, omit.readings[0].op, omit.readings[0].witnesses]).toEqual([
      ["της"],
      "om",
      ["h", "qᵃ?"],
    ]);
    expect([ours.ours, ours.lemma]).toEqual([true, ["λιμὸς"]]);
    // a Latin word of siglum letters (`in`) is no witness
    expect([remark.lemma, remark.readings[0].witnesses, remark.readings[0].marks]).toEqual([
      ["τη", "δευτερα", "ρουθ"],
      ["r"],
      ["periere", "in"],
    ]);
    expect(parseBmLeaf("1:1 om και q").file.problems).toEqual([
      "no `# <scan> leaf LLLL (printed page N)` header line",
      "no `# witnesses` line (the Greek sigla printed above the notes)",
    ]);
  });

  it("reads Kingdoms' sigla: the second alphabet, italic 𝑖, Latin words and lettered verses", () => {
    expect(expandWitnesses("(A)MNa-jl-qstv-c₂e₂")).toEqual([
      ..."AMNabcdefghijlmnopqstvwxyz",
      "a₂",
      "b₂",
      "c₂",
      "e₂",
    ]);
    expect(splitSigla("v-b₂", ["v"])).toEqual(["v", "w", "x", "y", "z", "a₂", "b₂"]);
    const leaf = parseBmLeaf(
      [
        "# p2oldtestamentingr02broouoft leaf 0020 (printed page 206)",
        "# witnesses ANa-jl-qstv-c₂e₂",
        "2:35a λαου] pr του fin : om 𝑖x | om και hab mg c₂ | ο ex corr oᵃ | om αυτου Adpqt ⟨74 (om του)⟩ | {θυσίας} θυσια ex",
        "6:13-7:1 om h | κυριος] θεος y",
      ].join("\n")
    );
    expect(leaf.file.problems).toEqual([]);
    const [fin, hab, corr, hp, ex] = leaf.file.lines[0].notes;
    // a reading's last run is sigla even when it spells Latin (`fin`, `ex`)
    expect(fin.readings.map((r) => r.witnesses)).toEqual([
      ["f", "i", "n"],
      ["𝑖", "x"],
    ]);
    expect(ex.readings[0].witnesses).toEqual(["e", "x"]);
    // out-of-order letters (`hab`) and a listed word before the run (`corr`) are Latin
    expect([hab.readings[0].witnesses, hab.readings[0].marks]).toEqual([["c₂"], ["hab", "mg"]]);
    expect(corr.readings[0].witnesses).toEqual(["oᵃ"]);
    expect(hp.readings.map((r) => [r.witnesses.join(" "), r.marks.join(" ")])).toEqual([
      ["A d p q t", ""],
      ["74", "⟨HP⟩ (om του)"],
    ]);
    expect(leaf.file.lines.map((l) => l.ref)).toEqual(["2:35a", "6:13-7:1"]);
    // a minuscule not extant on the leaf is named
    expect(
      parseBmLeaf("# s leaf 1 (printed page 1)\n# witnesses Aa-c\n1:1 om και d").file.problems
    ).toEqual(["line 1: minuscules not in # witnesses: d"]);
  });

  it("keeps a fragment's restored letters inside a word (`ι̅[ηλ] Z`)", () => {
    const leaf = parseBmLeaf(
      "# s leaf 231 (printed page 877)\n# witnesses AGMNZa-b₂\n20:14 βενιαμειν] βενιαμην 𝑏 : ι̅[ηλ] Z | ανηρ ισραηλ] [ο] ανηρ Z"
    );
    expect(leaf.file.problems).toEqual([]);
    const [a, b] = leaf.file.lines[0].notes;
    expect([a.lemma, a.readings.map((r) => r.words)]).toEqual([
      ["βενιαμειν"],
      [["βενιαμην"], ["ι̅[ηλ]"]],
    ]);
    expect([b.lemma, b.readings[0].words]).toEqual([
      ["ανηρ", "ισραηλ"],
      ["[ο]", "ανηρ"],
    ]);
  });

  it("ends an omitted lemma before a run that starts with a numbered fragment (Δ₉)", () => {
    const leaf = parseBmLeaf(
      "# s leaf 157 (printed page 803)\n# witnesses AMN(Δ₉)a-b₂\n5:10 om καθημενοι επι κριτηριου Δ₉m"
    );
    expect(leaf.file.problems).toEqual([]);
    const [om] = leaf.file.lines[0].notes;
    expect([om.lemma, om.readings[0].witnesses]).toEqual([
      ["καθημενοι", "επι", "κριτηριου"],
      ["Δ₉", "m"],
    ]);
  });

  it("reads Genesis' italic 𝐷 (Grabe's collation) as D, its hands kept", () => {
    expect(expandWitnesses("(𝐷)E(U₂)ab")).toEqual(["D", "E", "U₂", "a", "b"]);
    expect(wholeWitnesses("A(𝐷)Mab")).toEqual(["A", "M", "a", "b"]);
    expect(["𝐷", "𝐷ˢⁱˡ", "𝐷*", "Dᵃ"].map(bmManuscript)).toEqual(["D", "D", "D", "D"]);
    const leaf = parseBmLeaf(
      "# s leaf 22 (printed page 6)\n# witnesses (𝐷)EMa-c\n3:3 om των 𝐷(uid) | καρπου] pr του A𝐷ˢⁱˡa-c"
    );
    expect(leaf.file.problems).toEqual([]);
    expect(leaf.file.lines[0].notes.map((n) => n.readings[0].witnesses)).toEqual([
      ["𝐷"],
      ["A", "𝐷ˢⁱˡ", "a", "b", "c"],
    ]);
  });

  it("gives Origen's sign to the manuscript that has it, not to the run it stands in", () => {
    const read = (notes: string) =>
      parseBmLeaf(`# s leaf 1 (printed page 1)\n# witnesses GMa-cjvc₂\n1:1 ${notes}`).file;
    const readings = (notes: string) =>
      read(notes).lines[0].notes[0].readings.map((r) => [r.op, r.words, r.witnesses, r.marks]);
    expect(readings("αυτου] + μου aG(sub ※)bc(mg)")).toEqual([
      ["+", ["μου"], ["a", "b", "c"], ["(mg)"]],
      ["+", ["μου"], ["G"], ["(sub ※)"]],
    ]);
    expect(readings("καρπον] + αυτων j(mg)v(mg)(sub ※) ⟨127 (sub ÷)⟩")).toEqual([
      ["+", ["αυτων"], ["j"], ["(mg)"]],
      ["+", ["αυτων"], ["v"], ["(mg)", "(sub ※)"]],
      ["+", ["αυτων"], ["127"], ["⟨HP⟩", "(sub ÷)"]],
    ]);
    // the lemma's own words under a sign, and a sign before the words: the whole reading's
    expect(readings("και 4°—ξηρα 2°] sub ÷ jv : ⟨+ ※ εις 127⟩ : pr ※ κ̅ς̅ v(mg)")).toEqual([
      ["", [], ["j", "v"], ["sub", "÷"]],
      ["+", ["εις"], ["127"], ["⟨HP⟩", "※"]],
      ["pr", ["κ̅ς̅"], ["v"], ["※", "(mg)"]],
    ]);
    // against a siglum of the lemma: G reads the lemma, under the sign
    const [lemma] = read("αυτου aG(sub ※)M(mg)] om rell").lines[0].notes;
    expect(lemma.lemmaWitnesses).toEqual(["a", "M"]);
    expect(lemma.readings.map((r) => [r.op, r.words, r.witnesses, r.marks])).toEqual([
      ["", [], ["G"], ["(sub ※)"]],
      ["om", [], ["rell"], []],
    ]);
    expect(read("αυτου] + μου aG (sub ※)").problems).toEqual([
      "line 1: a sign set apart from its manuscript, write G(sub ※): + μου aG (sub ※)",
    ]);
  });

  const leafOf = (...lines: readonly string[]) =>
    parseBmLeaf(
      ["# s leaf 1 (printed page 1)", "# witnesses (D)MSa-dfimoptvyzc₂", ...lines].join("\n")
    );
  /** The rows of LINES on VERSES: ref, lemma, common, words, matched, witness, op, reading, marks, status. */
  const rowsOf = (lines: readonly string[], verses: Readonly<Record<string, string>>) => {
    const own = Object.entries(verses).map(([ref, t]) => [ref, t] as const);
    const { rows } = apparatusRows(
      "gen",
      [[1, leafOf(...lines).file]],
      new Map(own),
      ownToCommon(own, own)
    );
    return rows.map((r) => [1, 5, 6, 7, 9, 11, 12, 13, 14].map((i) => r[i]));
  };

  /** NOTES' readings on a leaf of Genesis 48-50: op, words, witnesses, marks. */
  const late = (notes: string) => {
    const { file } = parseBmLeaf(
      `# s leaf 1 (printed page 1)\n# witnesses A𝐷FLGMa-d₂\n1:1 ${notes}`
    );
    return {
      problems: file.problems,
      readings: file.lines[0].notes.map((n) =>
        n.readings.map((r) => [r.op, r.words.join(" "), r.witnesses.join(" "), r.marks.join(" ")])
      ),
    };
  };

  it("gives a sign at the end of a run to the manuscripts it names", () => {
    expect(
      [
        "ηθελησεν] + ο πη̅ρ αυτου M(mg)acmvxzb₂c₂(sub ※ Mᵐᵍz)", // Gen 48:19
        "σπηλαιω] + τω διπλω LM(mg)dfnptvz(sub ※ vz)", // 49:29
        "και ανελαβον αυτον] pr και ηραν αυτον jᵐᵍvᵐᵍzᵐᵍ(sub ※ vᵐᵍzᵐᵍ)", // 50:13
        "αυτον] + καιγε αδελφοι M(mg)ackmxc₂(sub ※ Mᵐᵍ) ⟦om καιγε km⟧", // 50:18
        "δυο] pr και τας καμηλους EGM(mg)acmov(mg)xc₂ ⟦sub ※ Gvᵐᵍ | τους Gox⟧", // 32:7
        "υμας] + ο θς̅ M(sub ÷)dgz(sub ÷)a₂(om ταυτης) rell", // 48:21
      ].map((n) => late(n))
    ).toEqual(
      [
        [
          ["+", "ο πη̅ρ αυτου", "a c m v x b₂ c₂", "(mg)"],
          ["+", "ο πη̅ρ αυτου", "M", "(mg) (sub ※)"],
          ["+", "ο πη̅ρ αυτου", "z", "(sub ※)"],
        ],
        [
          ["+", "τω διπλω", "L M d f n p t", "(mg)"],
          ["+", "τω διπλω", "v", "(sub ※)"],
          ["+", "τω διπλω", "z", "(sub ※)"],
        ],
        [
          ["pr", "και ηραν αυτον", "jᵐᵍ", ""],
          ["pr", "και ηραν αυτον", "vᵐᵍ", "(sub ※)"],
          ["pr", "και ηραν αυτον", "zᵐᵍ", "(sub ※)"],
        ],
        [
          ["+", "καιγε αδελφοι", "a c k m x c₂", "⟦om καιγε km⟧ (mg)"],
          ["+", "καιγε αδελφοι", "M", "⟦om καιγε km⟧ (mg) (sub ※)"],
        ],
        [
          ["pr", "και τας καμηλους", "E M a c m o x c₂", "⟦τους Gox⟧ (mg) (mg)"],
          ["pr", "και τας καμηλους", "G", "⟦τους Gox⟧ (sub ※)"],
          ["pr", "και τας καμηλους", "v", "⟦τους Gox⟧ (mg) (sub ※)"],
        ],
        [
          ["+", "ο θς̅", "d g a₂ rell", "(om ταυτης)"],
          ["+", "ο θς̅", "M", "(sub ÷)"],
          ["+", "ο θς̅", "z", "(sub ÷)"],
        ],
      ].map((r) => ({ problems: [], readings: [r] }))
    );
    // one in a range, one among the rest, and one the reading does not cite
    expect(late("αυτον] + μου a-d(sub ※ c) : + σου M rell(sub ※ v)").readings).toEqual([
      [
        ["+", "μου", "a b d", ""],
        ["+", "μου", "c", "(sub ※)"],
        ["+", "σου", "M rell", ""],
        ["+", "σου", "v", "(sub ※)"],
      ],
    ]);
    expect(late("αυτον] + μου ab(sub ※ z)").problems).toEqual([
      "line 1: a sign for z, not a witness of its reading: + μου ab(sub ※ z)",
    ]);
  });

  it("keeps each Holmes–Parsons number's own detail", () => {
    expect(
      // Gen 49:3 (leaf 162), leaf 120, 42:13 (leaf 142), 1 Kgdms 24:21
      ["σκληρος] σκληρως ⟨31(κλ-).64⟩", "λεγω] ειπεν dp ⟨31(om τοις).128(om τοις)⟩"]
        .concat([
          "⟨ερωτων] αυτος ημιν 14.16(ημας).77⟩",
          "⟨και] om 74⟩ : ⟨om γυναικος 236(uid).242⟩",
        ])
        .map((n) => late(n))
    ).toEqual(
      [
        [
          ["", "σκληρως", "64", "⟨HP⟩"],
          ["", "σκληρως", "31", "⟨HP⟩ (κλ-)"],
        ],
        [
          ["", "ειπεν", "d p", ""],
          ["", "ειπεν", "31", "⟨HP⟩ (om τοις)"],
          ["", "ειπεν", "128", "⟨HP⟩ (om τοις)"],
        ],
        [
          ["", "αυτος ημιν", "14 77", "⟨HP⟩"],
          ["", "αυτος ημιν", "16", "⟨HP⟩ (ημας)"],
        ],
        [
          ["om", "", "74", "⟨HP⟩"],
          ["om", "γυναικος", "242", "⟨HP⟩"],
          ["om", "γυναικος", "236", "⟨HP⟩ (uid)"],
        ],
      ].map((r) => ({ problems: [], readings: [r] }))
    );
  });

  it("gives a variant inside a reading to the manuscripts it names", () => {
    const r = (n: string) => {
      const x = late(n);
      expect(x.problems).toEqual([]);
      return x.readings[0].map(([op, words, w]) => [op, words, w].filter(Boolean).join(" | "));
    };
    // Gen 40:5, 41:3, 42:32, 43:21
    expect(r("εν τω] εν (επι 78) τοις δεσμωτηριοις egj ⟨78⟩")).toEqual([
      "εν τοις δεσμωτηριοις | e g j",
      "επι τοις δεσμωτηριοις | 78",
    ]);
    expect(r("αι βοες] παρα τας (τους m) βοας DM rell")).toEqual([
      "παρα τας βοας | D M rell",
      "παρα τους βοας | m",
    ]);
    expect(r("εις γην] εστιν εν γη (τη i*) fir")).toEqual([
      "εστιν εν γη | f i r",
      "εστιν εν τη | i*",
    ]);
    expect(r("απεστρεψαμεν] + αυτο μεθ ημων(υμ- o*) o")).toEqual([
      "+ | αυτο μεθ ημων | o",
      "+ | αυτο μεθ υμων | o*",
    ]);
    // endings: 41:18, 31:24
    expect(r("καλαι] εκλεκται (-τοι dfp) ταις σαρξιν και καλαι (-λοι f) τω ειδει a-dfp")).toEqual([
      "εκλεκται ταις σαρξιν και καλαι τω ειδει | a b c",
      "εκλεκτοι ταις σαρξιν και καλαι τω ειδει | d",
      "εκλεκτοι ταις σαρξιν και καλοι τω ειδει | f",
      "εκλεκτοι ταις σαρξιν και καλαι τω ειδει | p",
    ]);
    expect(r("λαλησης] σκληρα λαλησης (-σας g) μετα ιακωβ egj")[1]).toBe(
      "σκληρα λαλησας μετα ιακωβ | g"
    );
    // several variants in one pair of brackets, words added and left out: 30:32, Judg 3:8, 4 Kgdms 1:17
    expect(r("και] + περκνον (περκον ak : λευκον o : + και ραντον k) και παν akox")).toEqual([
      "+ | περκνον και παν | x",
      "+ | περκον και παν | a",
      "+ | περκον και ραντον και παν | k",
      "+ | λευκον και παν | o",
    ]);
    expect(r("ηλειου] ηλιας ο (om g) αδελφος (αυτου o) gox")).toEqual([
      "ηλιας ο αδελφος | x",
      "ηλιας αδελφος | g",
      "ηλιας ο αυτου | o",
    ]);
    expect(r("ουκ] ουδε (οι δε o) οι ποδες bo")).toEqual([
      "ουδε οι ποδες | b",
      "οι δε οι ποδες | o",
    ]);
    // one that prints a manuscript's own line end: 2 Kgdms 20:12
    expect(r("αμεσσαει] αμεσσαει (αμεσσα bo : α¦αβεσαι g) τεθνηκως (+ και bo) bgot")).toEqual([
      "αμεσσαει τεθνηκως | t",
      "αμεσσα τεθνηκως και | b",
      "αμεσσα τεθνηκως και | o",
      "α¦αβεσαι τεθνηκως | g",
    ]);
    // one it cannot place (how many of the words before it?) stays a mark
    expect(late("ηλειου] και ηλιας (εν χειρι ηλιου g) go").readings[0]).toEqual([
      ["", "και ηλιας", "g o", "(εν χειρι ηλιου g)"],
    ]);
    // after the whole run it is a detail as before: Judg 5:10, Δ₉ being no Greek word
    expect(late("οδους] εν τω ιη̅λ MΔ₉ab₂ (ισ̅λ Δ₉b₂)")).toEqual({
      problems: [],
      readings: [[["", "εν τω ιη̅λ", "M Δ₉ a b₂", "(ισ̅λ Δ₉b₂)"]]],
    });
    // (and after Holmes–Parsons' numbers, Judg 7:8)
    expect(late("ανδρων] εκρατησεν AMtv ⟨84⟩ (om δε 84 : εκρατησαν tv)").readings).toEqual([
      [["", "εκρατησεν", "A M t v 84", "⟨HP⟩ (om δε 84 : εκρατησαν tv)"]],
    ]);
    // in the lemma: 41:4, and a manuscript of the lemma, 4 Kgdms inscr
    expect(late("εκλεκτας (-τους f)] + ταις σαρξιν rt").readings[0]).toEqual([
      ["+", "ταις σαρξιν", "r t", "(-τους f)"],
    ]);
    expect(r("βασιλειων (-λεων c₂*) δ′ BANc₂*] βασιλειων τεταρτη ey")).toEqual([
      "βασιλεων δ′ | c₂*",
      "βασιλειων τεταρτη | e y",
    ]);
  });

  it("keeps the reading a variant is printed inside, and splits b where the variant names b′ or 𝑏", () => {
    const readings = (book: string, note: string) =>
      parseBmLeaf(
        `# s leaf 1 (printed page 1)\n# witnesses DMabcb′𝑏oc₂e₂\n1:1 ${note}`,
        book
      ).file.lines[0].notes[0].readings.map((r) => [
        r.words.join(" "),
        r.witnesses.join(" "),
        r.printed?.join(" "),
      ]);
    for (const book of ["gen", "judg", "2kgdms", "4kgdms"])
      expect(readings(book, "αι βοες] παρα τας (τους c) βοας DMc")).toEqual([
        ["παρα τας βοας", "D M", undefined],
        ["παρα τους βοας", "c", "παρα τας βοας"],
      ]);
    // 3 Kgdms 2:34, shortened
    expect(readings("3kgdms", "και] βαναιας (βανεας bc) ιωδαε (ιωαδαε b′) A rell")).toEqual([
      ["βαναιας ιωδαε", "A rell", undefined],
      ["βανεας ιωαδαε", "b′", "βαναιας ιωδαε"],
      ["βανεας ιωδαε", "𝑏", "βαναιας ιωδαε"],
      ["βανεας ιωδαε", "c", "βαναιας ιωδαε"],
    ]);
  });

  it("reads `om και ⟨73⟩` as `⟨om και 73⟩`", () => {
    const rows = (n: string) => rowsOf([`1:1 ${n}`], { "1:1": "ἦν καὶ ὅς" });
    expect(rows("om και ⟨73⟩")).toEqual(rows("⟨om και 73⟩"));
    expect(rows("om και ⟨73⟩")).toEqual([
      ["1:1", "και", "1:1", "2", "73", "om", "και", "⟨HP⟩", "ok"],
    ]);
    expect(rows("και] om ⟨73⟩ : τε a")).toEqual(rows("και] ⟨om 73⟩ : τε a"));
  });

  it("reads a hyphened hand, a line end and the metobelus as one form (Gen 49:31, 36:39, 34:25)", () => {
    expect(late("αβρααμ] pr τον Fᵇ⁻ᵐᵍk : om E(ras Eᵃ⁻ᵐᵍ)").readings[0]).toEqual([
      ["pr", "τον", "Fᵇᵐᵍ k", ""],
      ["om", "", "E", "(ras Eᵃᵐᵍ)"],
    ]);
    expect(late("μεζοοβ] μεζοο| 𝐷 : μαιζοοβ ik").readings[0]).toEqual([
      ["", "μεζοο|", "𝐷", ""],
      ["", "μαιζοοβ", "i k", ""],
    ]);
    expect(late("μονον εν τουτω] ÷ εν τουτω ↙ μονον G").readings[0]).toEqual([
      ["", "εν τουτω μονον", "G", "÷ ↙"],
    ]);
  });

  it("gives every reading of a note the lemma printed inside its first ⟨ ⟩", () => {
    const notes = (n: string) => {
      const { file } = leafOf(`1:1 ${n}`);
      expect(file.problems).toEqual([]);
      return file.lines[0].notes.map((x) => [
        x.lemma.join(" "),
        x.ours,
        ...x.readings.map((r) =>
          [r.op, ...r.words, ...r.witnesses, ...r.marks].filter(Boolean).join(" ")
        ),
      ]);
    };
    // Gen 24:52, 26:31; 4 Kgdms 20:11
    expect(
      notes("⟨την γην] την πηγην 31⟩ : ⟨om 18⟩ | ⟨απωχοντο] απερχονται 79⟩ : ⟨+ δε 32⟩")
    ).toEqual([
      ["την γην", false, "την πηγην 31 ⟨HP⟩", "om 18 ⟨HP⟩"],
      ["απωχοντο", false, "απερχονται 79 ⟨HP⟩", "+ δε 32 ⟨HP⟩"],
    ]);
    expect(
      notes("⟨εις τα οπισω] post βαθμους 244⟩ : ⟨om εις τα 236.242⟩ : ⟨om εις 123⟩")[0].length
    ).toBe(5);
    expect(notes("⟨{ἀναβαίνοντες} επιβαινοντες 20⟩ : ⟨om 18⟩")).toEqual([
      ["ἀναβαίνοντες", true, "επιβαινοντες 20 ⟨HP⟩", "om 18 ⟨HP⟩"],
    ]);
  });

  it("matches a span that runs into the next verse, each end in its own verse", () => {
    const verses = {
      "1:7": "καὶ ἐποίησεν ὁ θεὸς τὸ στερέωμα, καὶ διεχώρισεν",
      "1:8": "καὶ ἐκάλεσεν ὁ θεὸς τὸ στερέωμα οὐρανόν. καὶ ἴδεν",
      "1:9": "καὶ εἶπεν",
    };
    // (Gen 1:7, no lemma printed: not an omission of και alone)
    expect(rowsOf(["1:7 om και 2°—(8) στερεωμα m"], verses)).toEqual([
      ["1:7", "και 2° — (8) στερεωμα", "1:7", "7-1:8#6", "m", "om", "και — στερεωμα", "", "ok"],
    ]);
    // the end's occurrence counts in its own verse, and a word there is not looked for in the first
    expect(
      rowsOf(["1:7 στερεωμα—(8) και 2°] sup ras a | om διεχωρισεν—(8) στερεωμα b"], verses).map(
        (r) => [r[3], r[8]]
      )
    ).toEqual([
      ["6-1:8#8", "ok"],
      ["8-1:8#6", "ok"],
    ]);
    // a verse between, and an end our verse lacks
    expect(
      rowsOf(["1:7 om διεχωρισεν—(9) ειπεν b | om διεχωρισεν—(8) ειπεν b"], verses).map((r) => [
        r[3],
        r[8],
      ])
    ).toEqual([
      ["8-1:9#2", "ok"],
      ["", "unmatched"],
    ]);
  });

  it("matches a span into the next chapter or a lettered verse (`(VIII 9)`, `(xvi. 15)`, `(24 z)`)", () => {
    const span = (line: string, verses: Readonly<Record<string, string>>) =>
      rowsOf([line], verses).map((r) => [r[1], r[3], r[8]]);
    const chapters = { "15:21": "καὶ τοὺς Εὑαίους", "16:1": "Σάρα δὲ ἡ γυνὴ" };
    expect(span("15:21 om ευαιους—(xvi. 1) δε d", chapters)).toEqual([
      ["ευαιους — (xvi. 1) δε", "3-16:1#2", "ok"],
    ]);
    expect(span("15:21 om ευαιους—(XVI 1) δε d", chapters)[0][1]).toBe("3-16:1#2");
    expect(
      span("12:24y ουτος—(24 z) κυριου] om d", { "12:24y": "καὶ οὗτος", "12:24z": "τοῦ κυρίου" })
    ).toEqual([["ουτος — (24 z) κυριου", "2-12:24z#2", "ok"]]);
  });

  it("keeps a reading's last word after a parenthesis and a dash (Gen 1:14)", () => {
    const [r] = leafOf("1:14 και αρχειν—νυκτος 1°] και αρχετωσαν (D)—νυκτος 𝐷*").file.lines[0]
      .notes[0].readings;
    expect([r.words, r.witnesses, r.marks]).toEqual([
      ["και", "αρχετωσαν", "—", "νυκτος"],
      ["𝐷*"],
      ["(D)"],
    ]);
    // a count in a remark is no span
    expect(leafOf("1:1 ras 2—3 litt a").file.lines[0].notes[0].readings[0].words).toEqual([]);
  });

  it("reads hands with a point or a raised parenthesis (Sᶜ·ᵃ, Bᵃ⁽ᵘⁱᵈ⁾ᵇ)", () => {
    const last = (line: string) => {
      const { problems, lines } = leafOf(line).file;
      return [problems, lines[0].notes[0].readings.at(-1)!.witnesses];
    };
    expect(last("24:36 pr παντα DMSᶜ·ᵃa")).toEqual([[], ["D", "M", "Sᶜ·ᵃ", "a"]]);
    expect(last("24:3 μετ] εν αυτοις D(+𝐷ˢⁱˡ)MSᶜ·ᵃᵐᵍ rell")).toEqual([
      [],
      ["D", "M", "Sᶜ·ᵃᵐᵍ", "rell"],
    ]);
    expect(last("13:3 ιωναδαμ 1°] ιωναδαβ Bᵃ⁽ᵘⁱᵈ⁾ᵇAMN rell")).toEqual([
      [],
      ["Bᵃ⁽ᵘⁱᵈ⁾ᵇ", "A", "M", "N", "rell"],
    ]);
    expect(bmManuscript("Sᶜ·ᵃᵐᵍ")).toBe("S");
  });

  it("names sigla it cannot read instead of dropping them", () => {
    const problems = (line: string) => leafOf(line).file.problems;
    expect(problems("1:1 μετ] εν D%MSᵃ rell")).toEqual([
      "line 1: sigla not read, `D%MSᵃ`: εν D%MSᵃ rell",
    ]);
    // (a detail in ⟦ ⟧ inside a run: write it in parentheses)
    expect(problems("1:1 ην] om d⟦λεια ην] λιαν⟧p rell")).toEqual([
      "line 1: sigla not read, `d⟦λεια ην] λιαν⟧p`: om d⟦λεια ην] λιαν⟧p rell",
    ]);
    // a divider with a space missing would join two notes
    for (const bar of ["f |την", "f| την", "f|την", "(uid)| την", "b′ |την"])
      expect(problems(`1:1 την 1°] om ${bar} 2°] om a`).join()).toMatch(/divider needs a space/);
    expect(problems("1:1 την 1°] om a |").join()).toMatch(/divider needs a space/);
    // a manuscript's own line end is no divider
    for (const read of ["οι|δε a", "το| a", "καταλυσ...|ϗ a", "κα a(κα|ρα sup ras)"])
      expect(problems(`1:1 την 1°] ${read} | την 2°] om f`)).toEqual([]);
    expect(problems("1:1 εν αρχη AM% rell] om a")).toEqual([
      "line 1: sigla not read, `AM%`: εν αρχη AM% rell",
    ]);
    // a remark's own letters are none
    expect(problems("15:7 ευειλατ] λ sup ras yᵇ?, τ add yᵇ")).toEqual([]);
  });

  it("ends an omitted lemma before sigla whose detail is Greek (Gen 27:1, 3 Kgdms 9:3)", () => {
    const { file } = leafOf("1:1 om και 4°—εγω fi(hab ωδε iᵃ) | om σου 2° ad(δεησεως ης bis scr)f");
    expect(file.problems).toEqual([]);
    expect(
      file.lines[0].notes.map((n) => [n.lemma.join(" "), n.readings[0].witnesses.join("")])
    ).toEqual([
      ["και 4° — εγω", "fi"],
      ["σου 2°", "adf"],
    ]);
  });

  it("reads `bis` in a lemma as Latin (Gen 11:13)", () => {
    const verses = { "11:13": "τὸν Σάλα καὶ ἔζησεν Σάλα" };
    expect(rowsOf(["11:13 σαλα bis] σαλαμ m"], verses).map((r) => [r[3], r[4], r[8]])).toEqual([
      ["2", "m", "ok"],
      ["5", "m", "ok"],
    ]);
  });

  it("puts the edition's verse divisions, which are Swete's, on our words (Gen 6:1 is our 5:32 and 6:1)", () => {
    const { verses, common } = sweteVersesOf("gen");
    const at = (ref: string) => {
      const ws = (verses.get(ref) ?? "").split(" ");
      const places = common?.get(ref) ?? [];
      return [ws[0], places[0], places.at(-1), ws.length === places.length];
    };
    expect(at("6:1")).toEqual(["Καὶ", ["5:32", 1], ["6:1", 15], true]);
    expect(at("15:20")).toEqual(["καὶ", ["15:20", 1], ["15:21", 15], true]);
    expect(at("23:6")).toEqual(["Μή,", ["23:5", 9], ["23:6", 35], true]);
    expect(at("23:15")).toEqual(["Οὐχί,", ["23:14", 7], ["23:15", 21], true]);
    expect(at("24:26")).toEqual(["καὶ", ["24:25", 15], ["24:26", 2], true]);
    expect(verses.has("5:32") || verses.has("15:21")).toBe(false);
    expect(common?.get("23:5")?.at(-1)).toEqual(["23:5", 8]);
  });

  it("reads a line of authorities with only a manuscript's corrector on it, and fragments (Exodus, Leviticus)", () => {
    // F's first hand is lost on I.2 leaves 118 (in part) and 120: its corrector is no witness to F's text
    expect(expandWitnesses("AF⁽*⁾ᵇMa-c").join(" ")).toBe("A F M a b c");
    expect(wholeWitnesses("AF⁽*⁾ᵇMa-c").join(" ")).toBe("A M a b c");
    expect(wholeWitnesses("AFᵇMa-c").join(" ")).toBe("A M a b c");
    expect(wholeWitnesses("AFM(U₅)N(Δ₆)a-c").join(" ")).toBe("A F M N a b c");
    expect(expandWitnesses("A(Fᵇ)M(U₅)N(Δ₆)ab(c)d").join(" ")).toBe("A F M U₅ N Δ₆ a b c d");
  });

  it("reads a verse's own number, with no parentheses, as a place and not as a Holmes–Parsons manuscript", () => {
    const read = (notes: string) => {
      const { file } = parseBmLeaf(
        `# s leaf 176 (printed page 580)\n# witnesses AMa-xz\n5:17 ${notes}`
      );
      expect(file.problems).toEqual([]);
      return file.lines[0].notes[0].readings.map((r) => [r.witnesses.join(" "), r.marks.join(" ")]);
    };
    expect(read("post (18) AMa-c")).toEqual([["A M a b c", "post (18)"]]);
    expect(read("post 18 AMa-c")).toEqual([["A M a b c", "post 18"]]);
    expect(read("hoc comma post 17 acej : om f")[0]).toEqual(["a c e j", "hoc comma post 17"]);
    expect(read("post 46h w")).toEqual([["w", "post 46h"]]);
    expect(read("γομορ—(xvii 11) σφοδρα post xvii 31 h")).toEqual([["h", "post xvii 31"]]);
    expect(read("om 55, 56 cx")).toEqual([["c x", "55, 56"]]);
    expect(read("hab 55—XVIII 5 Abc")).toEqual([["A b c", "hab 55—XVIII 5"]]);
    expect(read("hab 12—31 Abc")).toEqual([["A b c", "hab 12—31"]]);
    expect(read("om 12—14 a")).toEqual([["a", "12—14"]]);
    // a Holmes–Parsons number the page prints without ⟨ ⟩
    expect(read("om 71")).toEqual([["71", ""]]);
    expect(read("και] om ac 71.84")).toEqual([["a c 71 84", ""]]);
    expect(read("και post θεος 71")).toEqual([["71", "post"]]);
  });

  it("reads the sigla we give the fragments the prefaces collate, extant on no whole page", () => {
    expect(expandWitnesses("(P₁₁₆₆)(R₁)(J₁)(Δ₁₁)").join(" ")).toBe("P₁₁₆₆ R₁ J₁ Δ₁₁");
    expect(wholeWitnesses("(P₁₁₆₆)(R₁)")).toEqual([]);
    expect(["P₁₀₀₇", "P₁₁₆₆?", "J₁*", "J₁¹?", "Δ₁₂"].map(bmManuscript)).toEqual(
      "P₁₀₀₇ P₁₁₆₆ J₁ J₁ Δ₁₂".split(" ")
    );
    const { file } = parseBmLeaf(
      [
        "# s leaf 12 (printed page vi)",
        "# witnesses (P₁₀₀₇)(P₁₁₆₆)(J₁)(Δ₁₂)",
        "2:8 κυριος] Ζ̶Ζ̶ P₁₀₀₇",
        "16:10 πληθυνων] pr [ιδου] P₁₁₆₆?",
        "3:1 ανεβημεν J₁¹?] απηραμεν J₁*",
        "20:25 om της Δ₁₂(Harris)",
      ].join("\n")
    );
    expect(file.problems).toEqual([]);
    const read = file.lines.map(({ notes: [n] }) => [
      n.lemmaWitnesses,
      ...n.readings.map((r) => [r.op, r.words, r.witnesses, r.marks]),
    ]);
    expect(read).toEqual([
      [[], ["", ["Ζ̶Ζ̶"], ["P₁₀₀₇"], []]],
      [[], ["pr", ["[ιδου]"], ["P₁₁₆₆?"], []]],
      [["J₁¹?"], ["", ["απηραμεν"], ["J₁*"], []]],
      [[], ["om", ["της"], ["Δ₁₂"], ["(Harris)"]]],
    ]);
  });

  it("reads Θ, the Washington codex, as a siglum and not as a Greek word (Deuteronomy)", () => {
    expect(expandWitnesses("AFGMNΘa-c").join(" ")).toBe("A F G M N Θ a b c");
    expect(expandWitnesses("AFM(U₆)N(Θ)a-c").join(" ")).toBe("A F M U₆ N Θ a b c");
    expect(wholeWitnesses("AFMN(Θ)a-c").join(" ")).toBe("A F M N a b c");
    expect(wholeWitnesses("AFMNΘᵃa-c").join(" ")).toBe("A F M N a b c");
    expect(["Θ", "Θ*", "Θᵃ?"].map(bmManuscript)).toEqual(["Θ", "Θ", "Θ"]);
    const read = (notes: string) => {
      const { file } = parseBmLeaf(
        `# s leaf 200 (printed page 594)\n# witnesses AFGMNΘa-b₂\n12:6 ${notes}`,
        "deut"
      );
      return [
        file.problems,
        file.lines[0].notes.map((n) => [
          n.lemma.join(" "),
          n.lemmaWitnesses.join(" "),
          ...n.readings.map((r) => [r.op, ...r.words, "/", ...r.witnesses, ...r.marks].join(" ")),
        ]),
      ];
    };
    expect(read("om και Θ | om υμων 2° Θ*n | εκει BΘ] εκειθεν AΘᵃ : om Θ(uid)g")).toEqual([
      [],
      [
        ["και", "", "om και / Θ"],
        ["υμων 2°", "", "om υμων / Θ* n"],
        ["εκει", "B Θ", " εκειθεν / A Θᵃ", "om / Θ g (uid)"],
      ],
    ]);
    // (its sign and its own words, and a name that starts with a Θ)
    expect(read("τον] το FΘ(sub ※)g : τα (-ας Θ) NΘ | {Θεὸς} κυριος Θ")).toEqual([
      [],
      [
        ["τον", "", " το / F g", " το / Θ (sub ※)", " τα / N (-ας Θ)", " τας / Θ"],
        ["Θεὸς", "", " κυριος / Θ"],
      ],
    ]);
    expect(read("τον] το Θ| την] τη a")[0].join()).toMatch(/divider needs a space/);
    expect(read("τον] το D%Θ rell")[0]).toHaveLength(1);
  });

  it("takes Exodus' numbers, which are Swete's, to our verses; 4:26 is not in our text", () => {
    const { verses, common, starts } = sweteVersesOf("exod");
    const leaf = parseBmLeaf(
      "# s leaf 140 (printed page 282)\n# witnesses AMab\n# done 2026-12-25 x\n4:26 om totum comma a | om και 1° b\n4:27 om και 1° b\n20:13 ου—(14) κλεψεις a\n20:15 om φονευσεις a\n21:16 om ο a\n21:17 om ος a\n28:16 om ποιησεις a\n18:18 om ουκ a\n25:6 om και 1° b\n25:25 om υπο την στεφανην a\n25:33 om και 1° a\n25:34 om ο a\n25:35 om και a\n36:23 om δυο 1° a\n38:26 om ουτος b\n",
      "exod"
    );
    const { rows, status } = apparatusRows("exod", [[140, leaf.file]], verses, common, starts);
    expect(leaf.file.problems).toEqual([]);
    expect(rows.map((r, i) => [r[1], r[6], status[i]])).toEqual([
      ["4:26", "", "verse"],
      ["4:26", "", "no-verse"],
      ["4:27", "4:27", "ok"],
      ["20:13", "20:14", "ok"],
      ["20:15", "20:13", "ok"],
      ["21:16", "21:17", "ok"],
      ["21:17", "21:16", "ok"],
      ["28:16", "28:15", "ok"],
      ["18:18", "18:17", "ok"],
      ["25:6", "25:7", "ok"],
      ["25:25", "25:27", "ok"],
      ["25:33", "25:34a", "ok"],
      ["25:34", "25:35", "ok"],
      ["25:35", "25:34b", "ok"],
      ["36:23", "39:16", "ok"],
      ["38:26", "38:8", "ok"],
    ]);
  });

  describe("the daggers (Exodus, Leviticus): words the edition prints that are not B's", () => {
    /** The rows of NOTES on 1:1 with DAGGERS over our text OURS: lemma, common words, matched, witness, kind, status. */
    const rows = (daggers: readonly string[], ours: string, notes: string) => {
      const { file, daggers: read } = parseBmLeaf(
        `# s leaf 1 (printed page 1)\n# witnesses AMab\n${daggers.map((d) => `# dagger 1:1: ${d}\n`).join("")}1:1 ${notes}`,
        "exod"
      );
      const own = [["1:1", ours]] as const;
      const t = withDaggers(read, new Map(own), ownToCommon(own, own));
      const { rows } = apparatusRows("exod", [[1, file]], t.verses, t.common);
      return {
        problems: [...file.problems, ...t.problems],
        rows: rows.map((r) => [5, 7, 8, 9, 10, 14].map((i) => r[i]).join(" | ")),
      };
    };

    it("counts an occurrence past the words B lacks, and never lays a note on them to a word of ours", () => {
      const dagger = "κατωθεν της αυτου (om B) after ωμους";
      expect(
        rows(
          [dagger],
          "ἐπὶ τοὺς ὤμους, ἄνωθεν τῆς συνυφῆς τῆς ἐπωμίδος",
          "της 1°] om a | κατωθεν] om b | της 2°] om a | om της 3° b | om ωμους—ανωθεν a | om αυτου—συνυφης b"
        )
      ).toEqual({
        problems: [],
        rows: [
          "της 1° |  |  | a | omission | unmatched",
          "κατωθεν |  |  | b | omission | unmatched",
          "της 2° | 5 | τῆς | a | omission | ok",
          "της 3° | 7 | τῆς | b | omission | ok",
          "ωμους — ανωθεν | 3-4 | ὤμους, ἄνωθεν | a | omission | ok",
          "αυτου — συνυφης |  |  | b | omission | unmatched",
        ],
      });
      expect(rows(["και (om B) at the start"], "ὁ καὶ ἡ", "και 2°] om a").rows).toEqual([
        "και 2° | 2 | καὶ | a | omission | ok",
      ]);
    });

    it("passes over the words of B the edition leaves out (††)", () => {
      expect(
        rows(["†† (+ του οικου B)"], "τὴν κιβωτὸν τοῦ οἴκου τοῦ λαοῦ", "του] om a | οικου] om b")
      ).toEqual({
        problems: [],
        rows: ["του | 5 | τοῦ | a | omission | ok", "οικου |  |  | b | omission | unmatched"],
      });
      // our text without them, as the edition's (Exod 16:23); the place before B's words or after
      for (const d of ["†† (+ αυριον B) after αυριον", "†† after αυριον (+ αυριον B)"])
        expect(rows([d], "κυρίῳ αὔριον· ὅσα", "οσα] om a")).toEqual({
          problems: [],
          rows: ["οσα | 3 | ὅσα | a | omission | ok"],
        });
    });

    it("sets the daggered words in the place of B's own, where our text has B's", () => {
      expect(
        rows(["θυσιας (θυρας B)"], "τῆς θύρας καὶ τῆς θυσίας", "θυσιας 1°] om a").problems
      ).toHaveLength(1);
      const at = "θυσιας (θυρας B) after της 1°";
      expect(
        rows([at], "τῆς θύρας καὶ τῆς θυσίας", "θυσιας 1° Aa] θυρας b | θυσιας 2°] om a")
      ).toEqual({
        problems: [],
        rows: [
          "θυσιας 1° |  |  | A | agrees | unmatched",
          "θυσιας 1° |  |  | a | agrees | unmatched",
          "θυσιας 1° |  |  | b | substitution | unmatched",
          "θυσιας 2° | 5 | θυσίας | a | omission | ok",
        ],
      });
      // our text (Swete's) has the edition's word here, not B's (Exod 2:24, 5:11)
      expect(rows(["ισαακ (ισακ B)"], "καὶ Ἰσαὰκ", "ισαακ] ισακ a").rows).toEqual([
        "ισαακ | 2 | Ἰσαὰκ | a | substitution | ok",
      ]);
      expect(rows(["ισαακ (B ισακ)"], "καὶ Ἰσαὰκ", "ισαακ] ισακ a").problems).toEqual([]);
    });

    it("takes several in one verse, each place counted in the text as printed so far", () => {
      expect(
        rows(
          ["και θησεις (om B) at the start", "και (om B) after και 2°"],
          "καὶ ἐγώ",
          "και 3° a] om b"
        ).rows
      ).toEqual([
        "και 3° |  |  | a | agrees | unmatched",
        "και 3° |  |  | b | omission | unmatched",
      ]);
    });

    it("asks for a comment that says every word and where they stand", () => {
      const words = "give every word between the daggers";
      const problem = (d: string, ours = "καὶ ἐγώ") => rows([d], ours, "εγω] om a").problems.join();
      expect(problem("κατωθεν—επωμιδος 2° (om B)")).toContain(words);
      expect(problem("κατωθεν (om B)")).toContain(words);
      expect(problem("κατωθεν (om B) after ωμους")).toContain("our text has no single `ωμους`");
      expect(problem("θυσιας (θυρας B)")).toContain("add `after`");
      expect(problem("totum comma (om B)")).toBe("");
    });
  });

  it("counts with the edition's own words where they are not ours (text.txt)", () => {
    const { verses, common } = sweteVersesOf("exod");
    const read = readBmText("exod");
    expect(read.problems).toEqual([]);
    const t = withDaggers(read.daggers, verses, common);
    const leaf = parseBmLeaf(
      "# s leaf 29 (printed page 171)\n# witnesses AMabl\n# done 2026-12-25 x\n6:8 {ἐξάξω} εξαξω B*l | υμιν] ημιν a\n7:24 om απο b | ποταμου 2°] om a\n",
      "exod"
    );
    const { rows } = apparatusRows("exod", [[29, leaf.file]], t.verses, t.common);
    expect(rows.map((r) => [1, 5, 7, 9, 14].map((i) => r[i]).join(" | "))).toEqual([
      "6:8 | {ἐξάξω} |  | B* | unmatched",
      "6:8 | {ἐξάξω} |  | l | unmatched",
      "6:8 | υμιν | 23 | a | ok",
      "7:24 | απο | 20 | b | ok",
      "7:24 | ποταμου 2° | 22 | a | ok",
    ]);
  });

  it("lists in text.txt only words our text has otherwise, each found in it", () => {
    for (const book of ["exod", "lev", "num", "deut", "josh", "judg"]) {
      const { verses, common } = bmVerses(book);
      const { daggers, problems } = readBmText(book);
      expect(problems).toEqual([]);
      expect(daggers.length).toBeGreaterThan(5);
      const last = daggers.reduce<ReturnType<typeof withDaggers>>(
        (t, d) => {
          const next = withDaggers([d], t.verses, t.common);
          const same = next.verses.get(d.ref) === t.verses.get(d.ref);
          return {
            ...next,
            problems: [...t.problems, ...next.problems, ...(same ? [`${d.ref}: nothing`] : [])],
          };
        },
        { verses, common, problems: [] }
      );
      expect(last.problems).toEqual([]);
    }
  });

  it("takes the edition's own numbers in Numbers 6:24-27 and 10:34-36, the rows ours", () => {
    const { verses, common } = bmVerses("num");
    const at = (ref: string) => [verses.get(ref)?.split(" ")[1], common?.get(ref)?.[0]?.[0]];
    expect(["6:23", "6:24", "6:25", "6:26", "6:27"].map(at)).toEqual([
      ["Ἀαρὼν", "6:23"],
      ["ἐπιθήσουσιν", "6:27"],
      ["σε", "6:24"],
      ["ἐπιφάναι", "6:25"],
      ["Κύριος", "6:26"],
    ]);
    expect(["10:34", "10:35", "10:36"].map(at)).toEqual([
      ["ἐγένετο", "10:35"],
      ["ἐν", "10:36"],
      ["ἡ", "10:34"],
    ]);
  });

  it("takes the edition's own numbers in Joshua 12:22, 19:47-48a and 24:29-31a, the rows ours", () => {
    const { verses, common } = bmVerses("josh");
    const at = (ref: string) => [verses.get(ref)?.split(" ")[1], common?.get(ref)?.[0]?.join("#")];
    expect(["12:21", "12:22", "12:23"].map(at)).toEqual([
      ["Κάδης,", "12:21-22#1"],
      ["Μαρεδὼθ", "12:21-22#5"],
      ["Ἐλδὼμ", "12:23#1"],
    ]);
    expect(["19:47", "19:47a", "19:48", "19:48a", "19:49"].map(at)).toEqual([
      ["ἡ", "19:48#1"],
      ["οὐκ", "19:48a#1"],
      ["ἐπορεύθησαν", "19:47#1"],
      ["ὁ", "19:47a#1"],
      ["ἐπορεύθησαν", "19:49#1"],
    ]);
    expect(["24:29", "24:30", "24:31", "24:31a", "24:32"].map(at)).toEqual([
      ["ἐλάτρευσεν", "24:31#1"],
      ["ἐγένετο", "24:29#1"],
      ["ἔθαψαν", "24:30#1"],
      ["ἔθηκαν", "24:30a#1"],
      ["τὰ", "24:32#1"],
    ]);
    // (in the page's order, so a range counts its verses)
    const keys = [...verses.keys()];
    expect(keys.slice(keys.indexOf("12:21"), keys.indexOf("12:24"))).toEqual([
      "12:21",
      "12:22",
      "12:23",
    ]);
  });

  it("takes the edition's own numbers in the list of 2 Kingdoms 23, the rows ours (#457)", () => {
    const { verses, common } = bmVerses("2kgdms");
    const at = (ref: string) => [verses.get(ref)?.split(" ")[0], common?.get(ref)?.[0]?.join("#")];
    expect(["23:28", "23:29", "23:30", "23:31", "23:32", "23:40", "23:41"].map(at)).toEqual([
      ["Ἐλλὼν", "23:28#1"],
      ["Ἐσθαεὶ", "23:29#1"],
      ["τοῦ", "23:29#8"],
      ["Ἀσβὼθ", "23:31a#1"],
      ["Ἐμασοὺ", "23:32#1"],
      ["Ἁδαοὶ", "23:30#1"],
      ["Γαδαβιὴλ", "23:31b#1"],
    ]);
  });

  it("takes the words moved for the lemma where other readings follow (Deut 23:18, 3:28)", () => {
    const parsed = parseBmLeaf(
      "# s leaf 1 (printed page 1)\n# witnesses ABNbmow\n" +
        "1:1 κυριω—σου 2° post εστιν Nbw : κυριω post τω o : om τω θεω σου m | post 18 b : om m",
      "deut"
    );
    expect(parsed.file.problems).toEqual([]);
    const [moved, verse] = parsed.file.lines[0].notes;
    expect(moved.lemma).toEqual(["κυριω", "—", "σου", "2°"]);
    expect(moved.readings.map((r) => r.witnesses.join(""))).toEqual(["Nbw", "o", "m"]);
    expect(verse.lemma).toEqual([]);
  });

  // each line's manuscripts of its first reading, from leaves of one book
  const inRanges = (book: string, ...texts: string[]) => {
    const dir = mkdtempSync(join(tmpdir(), "bm-"));
    mkdirSync(join(dir, book));
    texts.forEach((t, i) =>
      writeFileSync(
        join(dir, book, `v1p3-${String(i + 1).padStart(4, "0")}.txt`),
        `# s leaf ${i + 1} (printed page 1)\n# witnesses ABabdf-pr\n${t}\n`
      )
    );
    const leaves = readBmLeaves(book, dir);
    rmSync(dir, { recursive: true });
    expect(leaves.flatMap(([, l]) => l.file.problems)).toEqual([]);
    return new Map(
      leaves.flatMap(([, l]) =>
        l.file.lines.map((x) => [x.ref, x.notes[0].readings[0].witnesses.join("")] as const)
      )
    );
  };
  it("counts no manuscript in a range inside verses a range line says it omits (Deut 17:8-19:16)", () => {
    const got = inRanges(
      "deut",
      "17:7 και] τε f-k\n17:8-19:16 om h\n17:8 και] τε f-k\n17:9 και] τε h-k\n17:10 om totum comma f-k",
      "18:3 και] τε f-k\n19:16 και] τε g-p\n19:17 και] τε f-k\n28:36-59 om m(𝑏=Holmes 108)\n28:55 και] τε l-pr"
    );
    expect(Object.fromEntries(got)).toEqual({
      "17:7": "fghijk",
      "17:8-19:16": "h",
      "17:8": "fgijk",
      // (named outright, as an end of the range: it stays)
      "17:9": "hijk",
      // (an omission's own range counts the manuscripts that omit it)
      "17:10": "fghijk",
      "18:3": "fgijk",
      "19:16": "gijklmnop",
      "19:17": "fghijk",
      "28:36-59": "m",
      "28:55": "lnopr",
    });
  });
  it("reads an omission's end in another chapter, and the verses strictly inside a part range", () => {
    const got = inRanges(
      "exod",
      "19:9 om ιδου—(xxi 22) το παι g\n19:9a και] τε f-i\n20:5 και] τε f-i\n21:22 και] τε f-i\n22:16-23:2 om η—ταυτης h\n22:16 και] τε f-i\n23:1 και] τε f-i\n23:2 και] τε f-i"
    );
    expect(["19:9a", "20:5", "21:22", "22:16", "23:1", "23:2"].map((r) => got.get(r))).toEqual([
      "fhi",
      "fhi",
      "fghi",
      "fghi",
      "fgi",
      "fghi",
    ]);
  });
  it("takes `rell` in an omission as the leaf's manuscripts the note does not name (2 Kgdms 23:40)", () => {
    const got = inRanges("2kgdms", "23:40-41 Bh] om A rell\n23:40 και] τε f-i");
    // (f and i are named outright)
    expect(got.get("23:40")).toBe("fhi");
  });
  it("keeps a manuscript whose hand, half or text alone omits, or that omits a part of the lemma", () => {
    const got = inRanges(
      "exod",
      "6:19-23 om h*\n6:20 και] τε f-i\n7:1-9 om h(½)\n7:2 και] τε f-i\n8:1 και—(5) λογος] om και h\n8:2 και] τε f-i"
    );
    expect(["6:20", "7:2", "8:2"].map((r) => got.get(r))).toEqual(["fghi", "fghi", "fghi"]);
  });

  it("counts no manuscript in a range inside a passage its own note says it omits (Exod 40)", () => {
    const dir = mkdtempSync(join(tmpdir(), "bm-"));
    mkdirSync(join(dir, "exod"));
    const leaf = (n: number, lines: string) =>
      writeFileSync(
        join(dir, "exod", `v1p2-${n}.txt`),
        `# s leaf ${n} (printed page 1)\n# witnesses AMi-n\n${lines}\n`
      );
    leaf(148, "40:1 om και—(17) σκηνην k | om και 2°—(3) αυτης m(½)");
    leaf(149, "40:14 παντα] om Ai-n : pr τα k\n40:17 παντα] om i-n");
    const [, [, { file }]] = readBmLeaves("exod", dir);
    rmSync(dir, { recursive: true });
    expect(file.problems).toEqual([]);
    expect(
      file.lines.map((l) => l.notes[0].readings.map((r) => r.witnesses.join("")).join(" "))
    ).toEqual(["Aijlmn k", "ijklmn"]);
  });

  it("files b's hands under b′, 19, from part I.2 on, in the Octateuch (I.2 leaf 9)", () => {
    const witnesses = (book: string) =>
      parseBmLeaf(
        "# s leaf 1 (printed page 1)\n# witnesses AMabc\n1:1 και bᵃ𝑏] om ab*c : τε bᵇ? | ο] η b",
        book
      ).file.lines[0].notes.map((n) =>
        [...n.lemmaWitnesses, ...n.readings.flatMap((r) => r.witnesses)].join(" ")
      );
    expect(witnesses("exod")).toEqual(["b′ᵃ 𝑏 a b′* c b′ᵇ?", "b"]);
    for (const book of ["lev", "num", "deut", "josh", "judg", "ruth"])
      expect(witnesses(book)).toEqual(witnesses("exod"));
    // in Genesis b is 19 alone; Kingdoms' notes cite no hand of b
    for (const book of ["gen", "2kgdms"]) expect(witnesses(book)).toEqual(["bᵃ 𝑏 a b* c bᵇ?", "b"]);
    expect(bmManuscript("b′*")).toBe("b′");
  });

  it("keeps Ruth's leaves as they are", () => {
    expect(readBmLeaves("ruth").map(([n]) => n)).toEqual([
      241, 242, 243, 244, 245, 246, 247, 248, 249, 250, 251,
    ]);
  });

  it("reads every leaf file of a book still being transcribed (no rows yet)", () => {
    const problems = [...BM_BOOKS]
      .filter((b) => !existsSync(`${BM_APPARATUS}/${bmStem(b)}.tsv`))
      .flatMap((b) =>
        readBmLeaves(b).flatMap(([n, l]) => l.file.problems.map((p) => `${b} ${n}: ${p}`))
      );
    expect(problems).toEqual([]);
  });

  // every finished book (its rows are written): no leaf with a problem, each one proofread, the rows in step
  for (const book of [...BM_BOOKS].filter((b) => existsSync(`${BM_APPARATUS}/${bmStem(b)}.tsv`)))
    it(`keeps ${book}'s rows in step with its leaf files, every leaf proofread`, () => {
      const leaves = readBmLeaves(book);
      expect(leaves.flatMap(([n, l]) => l.file.problems.map((p) => `${n}: ${p}`))).toEqual([]);
      expect(leaves.filter(([, l]) => !l.proofread).map(([n]) => n)).toEqual([]);
      const { rows } = bmRows(book);
      expect(readText(`${BM_APPARATUS}/${bmStem(book)}.tsv`)).toBe(
        ROWS_HEADER + "\n" + rows.map((r) => r.join("\t") + "\n").join("")
      );
    }, 120_000);

  it("checks a folder outside the repo, for a second reading not yet compared", async () => {
    const dir = mkdtempSync(join(tmpdir(), "bm-check-"));
    try {
      expect((await bmCli(["check", dir])).stderr).toContain(`no leaf files in ${dir}`);
      const head = "# s leaf 23 (printed page 7)\n# witnesses EMa-d\n";
      writeFileSync(join(dir, "v1p1-0023.txt"), `${head}3:9 om και a\n`);
      const ok = await bmCli(["check", dir]);
      expect([ok.code, ok.stdout]).toEqual([0, "1 leaves, 1 notes, no problems\n"]);
      writeFileSync(join(dir, "v1p1-0023.txt"), `${head}3:9 om και x\n`);
      const bad = await bmCli(["check", dir]);
      expect([bad.code, bad.stderr]).toEqual([
        1,
        "leaf 23: line 1: minuscules not in # witnesses: x\n",
      ]);
      expect((await bmCli(["rows", dir])).code).toBe(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("shows usage, and names the fix for a wrong book", async () => {
    expect((await bmCli([])).stdout).toContain(
      "Usage: npm run gsb:brooke-mclean -- fetch PART LEAF..."
    );
    expect((await bmCli(["--help"])).stdout).toContain("Genesis is part 1.1, leaves 17-170");
    expect((await bmCli(["--help"])).stdout).toContain("Exodus is part 1.2, leaves 13-151");
    const r = await bmCli(["rows", "nosuch"]);
    expect([r.code, r.stderr]).toEqual([
      2,
      "unknown book 'nosuch': use its id in data/books.tsv (judg, ruth, 1kgdms, 3kgdms)\n",
    ]);
  });
});

describe("where B stands alone in Brooke–McLean (#217, #222 rule 5)", () => {
  // book|ref|leaf|line|note|lemma|common|words|matched|witness|kind|op|reading|marks|status
  const note = (witness: string, kind: string, reading = "x"): ApparatusRow =>
    Object.fromEntries(
      ROWS_HEADER.split("\t").map((c, i) => [
        c,
        `ruth|1:1|241|2|1|λ|1:1|3|λόγος|${witness}|${kind}||${reading}||ok`.split("|")[i] ?? "",
      ])
    );
  const page = new Map([["ruth:241", "ABa-d(e)"]]);
  it("reads `rell` as the page's other manuscripts, B and those named left out", () => {
    const rows = [note("A", "substitution", "y"), note("rell", "substitution", "z")];
    expect(bmBAlone(rows, page)).toEqual([
      [
        "ruth.1.1",
        "3",
        "λόγος",
        "241",
        "2",
        "1",
        "alone",
        "",
        "y A | z a b c d",
        "",
        "ABa-d(e)",
        "margin",
      ],
    ]);
  });
  it("counts b (b′ and 𝑏 together) neither way beside `rell` where only one of them is named", () => {
    const rows = [note("𝑏", "substitution", "y"), note("rell", "substitution", "z")];
    expect(bmBAlone(rows, page)[0].slice(6, 9)).toEqual(["alone", "", "y 𝑏 | z a c d"]);
  });
  it("counts a manuscript that omits the verse neither way, in `rell` or in silence, unless named", () => {
    const omits = (book: string, ref: string) =>
      `${book} ${ref}` === "ruth 1:1" ? ["c", "d"] : [];
    const rows = [note("A", "substitution", "y"), note("rell", "substitution", "z")];
    expect(bmBAlone(rows, page, omits)[0].slice(6, 9)).toEqual(["alone", "", "y A | z a b"]);
    const silent = [
      note("A", "substitution"),
      note("a", "substitution"),
      note("b", "substitution"),
    ];
    expect(bmBAlone(silent, page)).toEqual([]);
    expect(bmBAlone(silent, page, omits)[0].slice(6, 9)).toEqual(["alone", "", "x A a b"]);
    expect(bmBAlone([...rows, note("c", "agrees", "")], page, omits)[0].slice(6, 9)).toEqual([
      "nearly alone",
      "c",
      "y A | z a b",
    ]);
  });
  // "`rell` = reliqui, i.e. the rest of the selected cursives"; the uncials are
  // "given in full. If any are omitted it is because their evidence is not
  // decisive for or against the particular variant" (I.1 leaves 16, 10)
  it("counts an uncial left out beside `rell` or `omn` neither with B nor against it", () => {
    const rows = [note("a", "substitution", "y"), note("rell", "substitution", "z")];
    expect(bmBAlone(rows, page)[0].slice(6, 9)).toEqual(["alone", "", "y a | z b c d"]);
    expect(bmBAlone([note("omn", "substitution", "z")], page)[0].slice(6, 9)).toEqual([
      "alone",
      "",
      "z a b c d",
    ]);
  });
  it("starts in Genesis after 46:28, where B's first hand begins; A is the text before", () => {
    const at = (ref: string) =>
      ["A", "a"].map((w) => ({ ...note(w, "substitution"), book: "gen", ref, common: ref }));
    const leaf = new Map([["gen:241", "Aa"]]);
    expect(bmBAlone([...at("46:27"), ...at("46:28")], leaf)).toEqual([]);
    expect(bmBAlone(at("46:29"), leaf)[0].slice(0, 9)).toEqual([
      "gen.46.29",
      "3",
      "λόγος",
      "241",
      "2",
      "1",
      "alone",
      "",
      "x A a",
    ]);
  });
  it("counts a manuscript on the page and not cited as reading B's text", () => {
    expect(bmBAlone([note("A", "substitution"), note("a", "substitution")], page)).toEqual([]);
  });
  it("finds B nearly alone, first hands only", () => {
    const rows = [
      note("A", "substitution", "y"),
      note("c", "agrees", ""),
      note("dᵃ", "agrees", ""),
      note("rell", "substitution", "z"),
    ];
    // rell: a b d (c is named; dᵃ is a corrector, but d is named in the note)
    expect(bmBAlone(rows, page)).toEqual([]);
    const near = bmBAlone(
      [...rows.slice(0, 2), note("d*", "substitution", "z"), note("rell", "substitution", "z")],
      page
    );
    expect(near[0].slice(6, 9)).toEqual(["nearly alone", "c", "y A | z d* a b"]);
  });
  it("is committed for Ruth and 1-4 Kingdoms", () => {
    expect(readText(BM_B_ALONE)).toBe(bmBAloneReport());
  }, 120_000);
});
