// The apparatus format (#218): parsing a leaf's notes, matching lemmas to our
// verse text, the rows, and the OCR measure.

import { describe, expect, it } from "vitest";
import {
  apparatusBand,
  apparatusRows,
  comparable,
  editDistance,
  matchLemma,
  normalizeOcr,
  ownToCommon,
  parseApparatus,
} from "./swete-apparatus.js";
import type { OcrLine } from "./swete.js";

const HEAD = "# theoldtestamenti00unknuoft leaf 0571 (printed page 539)\n# box 1 2 3 4\n";
const parse = (lines: string) => parseApparatus(HEAD + lines);
const words = (s: string) => s.split(" ");

describe("parseApparatus", () => {
  it("reads the header and splits notes into lemma, witnesses and readings", () => {
    const f = parse("1:15 συννυμφος] pr η A | επιστραφητι B*A] επιστραφηθι B¹ᵇ\n");
    expect(f.problems).toEqual([]);
    expect([f.scan, f.leaf, f.printedPage, f.box, f.done]).toEqual([
      "theoldtestamenti00unknuoft",
      571,
      "539",
      [1, 2, 3, 4],
      null,
    ]);
    const [a, b] = f.lines[0].notes;
    expect(a).toEqual({
      lemma: ["συννυμφος"],
      ours: false,
      lemmaWitnesses: [],
      readings: [{ op: "pr", words: ["η"], witnesses: ["A"], marks: [] }],
    });
    expect(b.lemmaWitnesses).toEqual(["B*", "A"]);
    expect(b.readings).toEqual([{ op: "", words: ["επιστραφηθι"], witnesses: ["B¹ᵇ"], marks: [] }]);
  });

  it("takes `om X` as the lemma, a supplied {lemma}, marks and parenthesized readings", () => {
    const f = parse("3:16 om αυτη 1° A | {Τίς} τι B* (τις BᵃᵇA) | {Βαιθλέεμ} Βηθλεεμ A (item 2)\n");
    expect(f.problems).toEqual([]);
    const [om, tis, item] = f.lines[0].notes;
    expect(om.lemma).toEqual(["αυτη", "1°"]);
    expect(tis.ours).toBe(true);
    expect(tis.readings.map((r) => [r.words, r.witnesses])).toEqual([
      [["τι"], ["B*"]],
      [["τις"], ["Bᵃᵇ", "A"]],
    ]);
    expect(item.readings[0].marks).toEqual(["(item 2)"]);
  });

  it("refuses a version or the Three (rule 21), a reading with no witness, a bad line", () => {
    const f = parse("1:1 εν] ενι Syr | εν] ενι α′ | εν] ενι\nnot a ref\n");
    expect(f.problems.join("\n")).toMatch(/Syr is not a Greek manuscript/);
    expect(f.problems.join("\n")).toMatch(/α′ is not a Greek manuscript/);
    expect(f.problems.join("\n")).toMatch(/a reading with no witness: ενι/);
    expect(f.problems.join("\n")).toMatch(/line 2: start with the verse/);
  });
});

describe("matchLemma", () => {
  const v = words("καὶ εἶπεν Νωεμεὶν Ἐπιστράφητε δή, θυγατέρες μου· καὶ εἶπεν Κύριος Νωεμείν");
  it("matches without accents, abbreviations, nomina sacra, occurrences and gaps", () => {
    expect(matchLemma(["θυγ.", "μου"], v)).toEqual({ spans: [[6, 7]] });
    expect(matchLemma(["κ̅ς̅"], v)).toEqual({ spans: [[10, 10]] });
    expect(matchLemma(["και", "2°"], v)).toEqual({ spans: [[8, 8]] });
    expect(matchLemma(["επιστραφητε", "—", "μου"], v)).toEqual({ spans: [[4, 7]] });
    expect(matchLemma(["Νωεμειν"], v, 2)).toEqual({
      spans: [
        [3, 3],
        [11, 11],
      ],
    });
  });
  it("fails rather than guess", () => {
    expect(matchLemma(["και"], v)).toEqual({ fail: "ambiguous", candidates: 2 });
    expect(matchLemma(["θυγατηρ"], v)).toEqual({ fail: "unmatched", candidates: 0 });
    expect(matchLemma(["και", "3°"], v)).toEqual({ fail: "unmatched", candidates: 2 });
  });
});

describe("apparatusRows", () => {
  it("gives one row per witness with its kind and span, and statuses for what it cannot match", () => {
    const f = parse(
      "1:1 κρινειν] pr εν A | om τους κριτας A | {Μωάβ} Μωαβ A | κριτας λιμος] λιμος κριτας A | ουκ] ου A\n2:1 και] om A\nsubscr Ρουθ B\n"
    );
    const verses = new Map([["1:1", "ἐν τῷ κρίνειν τοὺς κριτὰς λιμὸς ἐν ἀγρῷ Μωάβ,"]]);
    const { rows, status } = apparatusRows("ruth", [[571, f]], verses);
    expect(rows.map((r) => [r[1], r[7], r[8], r[9], r[10], r[14]])).toEqual([
      ["1:1", "3", "κρίνειν", "A", "addition", "ok"],
      ["1:1", "4-5", "τοὺς κριτὰς", "A", "omission", "ok"],
      ["1:1", "9", "Μωάβ,", "A", "agrees", "ok"],
      ["1:1", "5-6", "κριτὰς λιμὸς", "A", "transposition", "ok"],
      ["1:1", "", "", "A", "substitution", "unmatched"],
      ["2:1", "", "", "A", "omission", "no-verse"],
      ["subscr", "", "", "B", "substitution", "title"],
    ]);
    expect(status).toHaveLength(7);
  });
});

describe("OCR measure", () => {
  it("compares the printed characters only", () => {
    const file = comparable(HEAD + "1:1 {Μωάβ} Μωαβ A | και] om A\n", true);
    expect(file.join("")).toBe("ΜωαβA|και]omA");
    expect(editDistance(comparable("1 Μωαβ Α | και] οm A", false), file)).toBe(2);
  });
});

describe("sigla across the books", () => {
  it("reads numeric, Greek-capital and corrector sigla, and keeps a count of letters", () => {
    const f = parse(
      "1:2 ※ εις οικον 87 | κυριου] θεου ℵᶜ·ᵃ,ᶜ·ᵇAΓ | εν] om Q*ᵛⁱᵈ Dˢⁱˡ | ου] seq ras 10 litt A\n"
    );
    expect(f.problems).toEqual([]);
    const ws = f.lines[0].notes.map((n) => n.readings.flatMap((r) => r.witnesses));
    expect(ws).toEqual([["87"], ["ℵᶜ·ᵃ,ᶜ·ᵇ", "A", "Γ"], ["Q*ᵛⁱᵈ", "Dˢⁱˡ"], ["A"]]);
    expect(f.lines[0].notes[3].readings[0].marks).toEqual(["seq", "ras", "10", "litt"]);
  });
  it("reads Swete's italic sigla and parenthesized witnesses (Genesis: 𝐷 beside D)", () => {
    const f = parse("32:1 την εαυτου οδον] την ο. εαυτου 𝐷ˢⁱˡ (Dᵛⁱᵈ) την ο. αυτου E\n");
    expect(f.problems).toEqual([]);
    expect(f.lines[0].notes[0].readings.map((r) => r.witnesses)).toEqual([["𝐷ˢⁱˡ", "Dᵛⁱᵈ"], ["E"]]);
  });
  it("refuses Syr and the Three wherever they stand (rule 21)", () => {
    const f = parse("1:2 εις] προς 87 Syr | εις] προς Syrᵛⁱᵈ | εις] προς Syr-hex | οικον] οι γ′\n");
    expect(f.problems.filter((p) => /not a Greek manuscript/.test(p))).toHaveLength(4);
  });
  it("reads the Psalms of Solomon's lower-case sigla only when asked", () => {
    const text = HEAD + "2:1 κυριε] θεε c h\n";
    expect(parseApparatus(text).problems).toEqual([
      "line 1 note 1: a reading with no witness: θεε",
    ]);
    const f = parseApparatus(text, { lowerSigla: true });
    expect(f.problems).toEqual([]);
    expect(f.lines[0].notes[0].readings[0].witnesses).toEqual(["c", "h"]);
  });
});

describe("the kind of a note", () => {
  const verses = new Map([
    ["3:3", "καὶ πιεῖν καὶ φαγεῖν· ἐγένετο Κύριος"],
    ["4:17", "πατὴρ Δαυείδ."],
  ]);
  const kinds = (line: string) =>
    apparatusRows("ruth", [[573, parse(line)]], verses).rows.map((r) => [r[7], r[9], r[10]]);
  it("anchors a reading inside the lemma to its own word", () => {
    expect(kinds("3:3 πιειν (πειν B*) και φαγειν] φ. και πιειν A\n")).toEqual([
      ["2-4", "A", "transposition"],
      ["2", "B*", "substitution"],
    ]);
  });
  it("takes an unbarred nomen sacrum as the word, but another abbreviation as a variant", () => {
    expect(kinds("3:3 κς] κ̅ς̅ A κυριος B\n4:17 {Δαυείδ} Δᾱδ A\n")).toEqual([
      ["6", "A", "agrees"],
      ["6", "B", "agrees"],
      ["2", "A", "substitution"],
    ]);
  });
  it("takes a sign over a span printed with a gap as agreeing (Dan 1:20 ÷)", () => {
    expect(
      kinds(
        "3:3 {πιεῖν ... φαγεῖν} ÷ πιειν ... φαγειν 87 | {πιεῖν ... φαγεῖν} ÷ πιειν...φαγειν 87\n"
      )
    ).toEqual([
      ["2-4", "87", "agrees"],
      ["2-4", "87", "agrees"],
    ]);
  });
  it("takes letters written over an erasure that begin our word as agreeing", () => {
    expect(kinds("3:3 {φαγεῖν} φαγ sup ras A | {φαγεῖν} φαγ A\n")).toEqual([
      ["4", "A", "agrees"],
      ["4", "A", "substitution"],
    ]);
  });
});

describe("parentheses, brackets and (bis)", () => {
  const verses = new Map([["14:17", "τὸν δεύτερον τοῦ ἱλαστηρίου καὶ δύο πόλεις δύο"]]);
  const rows = (line: string) =>
    apparatusRows("isa", [[150, parse(line)]], verses).rows.map((r) => [r[7], r[9], r[12]]);
  it("gives sigla after a parenthesized reading to the reading before it", () => {
    expect(rows("14:17 {πόλεις} πολις ℵ* (-λεις ℵᶜ·ᵇ) Q*\n")).toEqual([
      ["7", "ℵ*", "πολις"],
      ["7", "Q*", "πολις"],
      ["7", "ℵᶜ·ᵇ", "-λεις"],
    ]);
  });
  it("anchors a reading of several words inside the lemma to as many words", () => {
    expect(rows("14:17 τον δευτερον (του δευτερου B*) του ιλαστηριου] το δ. A\n")[1]).toEqual([
      "1-2",
      "B*",
      "του δευτερου",
    ]);
  });
  it("takes (bis) in the lemma, and refuses a bracketed note", () => {
    expect(rows("14:17 δυο (bis)] + δακτυλιους A\n").map((r) => r[0])).toEqual(["6", "8"]);
    expect(parse("14:17 [om A]\n").problems.join()).toMatch(/a bracketed note/);
  });
});

describe("Swete's own numbering and the common one", () => {
  it("gives each word its common verse and number (Gen 31:55 = 32:1)", () => {
    const own: [string, string][] = [
      ["31:54", "καὶ ἔθυσεν Ἰακὼβ"],
      ["31:55", "ἀναστὰς δὲ Λαβὰν"],
      ["32:1", "Καὶ Ἰακὼβ ἀπῆλθεν"],
    ];
    const common: [string, string][] = [
      ["31:54", "καὶ ἔθυσεν Ἰακὼβ"],
      ["31:55", "ἀναστὰς δὲ"],
      ["32:1", "Λαβὰν"],
      ["32:2", "Καὶ Ἰακὼβ ἀπῆλθεν"],
    ];
    const map = ownToCommon(own, common);
    expect(map?.get("31:55")).toEqual([
      ["31:55", 1],
      ["31:55", 2],
      ["32:1", 1],
    ]);
    expect(ownToCommon(own, common.slice(1))).toBeNull();
    const f = parse("31:55 Λαβαν] Λαβ. A | δε Λαβαν] om A\n32:1 απηλθεν] + A\n");
    const verses = new Map(own);
    const rows = apparatusRows("gen", [[92, f]], verses, map).rows;
    expect(rows.map((r) => [r[1], r[6], r[7]])).toEqual([
      ["31:55", "32:1", "1"],
      ["31:55", "31:55", "2-32:1#1"],
      ["32:1", "32:2", "3"],
    ]);
  });
});

describe("normalizeOcr", () => {
  it("strips accents, maps sigla and fixes the Latin misreadings", () => {
    const raw =
      "Α 2. θυγατῆηρ ΒΑ 8 συνελεξεν] ΡΥ ελθουσα Α [ οἵη τὴν Α | ὁ 29] Ἔ δη ἃ\nκαι] (ἴετα 2) εκλαυσά 50 γὰ5 Β᾽ | εν-\nτολη Α";
    const { text, dropped } = normalizeOcr(raw);
    expect(text).toBe(
      "2. θυγατηρ BA 8 συνελεξεν] pr ελθουσα A | om την A | ο 2°] + δη A\nκαι] (item 2) εκλαυσα sup ras B* | εντολη\nA"
    );
    expect(dropped).toEqual(["the margin siglum A before the first note"]);
  });
  it("drops the margin siglum after the first line's last note (leaf 575)", () => {
    expect(normalizeOcr("3 οἵη τω Α | 5 Νοομμει Α[ᾺΑ\nΜωαβιτιδος Α").text).toBe(
      "3 om τω A | 5 Νοομμει A |\nΜωαβιτιδος A"
    );
  });
});

describe("apparatusBand", () => {
  const line = (y: number, ...ws: [number, number, string][]): OcrLine => [
    y,
    y + 50,
    ws.map(([x0, x1, t]) => [x0, y, x1, y + 50, t]),
  ];
  const lines = [
    line(500, [300, 900, "main text"]),
    line(2600, [240, 275, "Α"], [380, 1900, "2 θυγατηρ ΒΑ"]),
    line(2655, [296, 1970, "notes"]),
    line(2710, [298, 2010, "notes"]),
    line(3100, [1100, 1180, "540"]),
  ];
  it("takes the lines below the text, the measure from the lines after the first", () => {
    expect(apparatusBand(lines, [[200, 2550, 268, 1940]])).toEqual([2588, 2772, 281, 2025]);
  });
  it("starts below the lower text on a leaf two books share, and gives null without notes", () => {
    expect(
      apparatusBand(lines, [
        [200, 1200, 268, 1940],
        [1300, 2630, 268, 1940],
      ])?.[0]
    ).toBe(2643);
    expect(apparatusBand(lines.slice(0, 1), [[200, 2550, 268, 1940]])).toBeNull();
  });
});
