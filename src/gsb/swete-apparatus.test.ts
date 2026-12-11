// The apparatus format (#218): parsing a leaf's notes, matching lemmas to our
// verse text, the rows, and the OCR measure.

import { describe, expect, it } from "vitest";
import {
  parseOpts,
  alephIn,
  apparatusBand,
  apparatusRows,
  comparable,
  editDistance,
  marginSiglum,
  matchLemma,
  normalizeOcr,
  ownToCommon,
  ownVerses,
  parseApparatus,
  type ApparatusFile,
  uncollated,
} from "./swete-apparatus.js";
import { type OcrLine, parsePage } from "./swete.js";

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
    // (a line of one note: since round 10 the last of several, all Greek, is unattributed)
    const f = parse("1:1 εν] ενι Syr | εν] ενι α′\nnot a ref\n1:2 εν] ενι\n");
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

  it("places an ambiguous lemma between the notes on either side of it (#273)", () => {
    // Gen 7:6: `ην]` after κατακλυσμος is the second ἦν; Deut 15:21's `η]`
    // after `και εαν` stays ambiguous, ᾖ and ἢ both before μωμον πονηρον.
    const f = parse(
      "7:6 κατακλυσμος] + του υδατος A | ην] εγενετο A\n15:21 και εαν] εαν δε A | η] pr μη B* | μωμον πονηρον] μωμος πονηρος A\n"
    );
    const verses = new Map([
      ["7:6", "Νῶε δὲ ἦν ἐτῶν ἑξακοσίων καὶ ὁ κατακλυσμὸς ἦν ἐπὶ τῆς γῆς."],
      ["15:21", "καὶ ἐὰν ᾖ ἐν αὐτῷ μῶμος, χωλὸν ἢ τυφλόν, μῶμον πονηρόν, οὐ θύσεις αὐτὸ"],
    ]);
    const { rows } = apparatusRows("gen", [[43, f]], verses);
    expect(rows.map((r) => [r[1], r[5], r[7], r[14]])).toEqual([
      ["7:6", "κατακλυσμος", "8", "ok"],
      ["7:6", "ην", "9", "ok"],
      ["15:21", "και εαν", "1-2", "ok"],
      ["15:21", "η", "", "ambiguous"],
      ["15:21", "μωμον πονηρον", "10-11", "ok"],
    ]);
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
    // (two correctors joined by a comma are two hands, each a witness: round 8)
    expect(ws).toEqual([["87"], ["ℵᶜ·ᵃ", "ℵᶜ·ᵇ", "A", "Γ"], ["Q*ᵛⁱᵈ", "Dˢⁱˡ"], ["A"]]);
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

describe("what wave 1 found (#218)", () => {
  const note = (line: string) => {
    const f = parse(line + "\n");
    expect(f.problems).toEqual([]);
    return f.lines[0].notes;
  };
  it("takes witnesses printed before a parenthesized reading or remark in the lemma", () => {
    const [n] = note("3:33 Μοολει Bᵃᵇ (Μοολι AF)] Μολει B*");
    expect([n.lemma, n.lemmaWitnesses]).toEqual([["Μοολει", "(Μοολι AF)"], ["Bᵃᵇ"]]);
    expect(n.readings.map((r) => [r.words, r.witnesses, r.at])).toEqual([
      [["Μολει"], ["B*"], undefined],
      [["Μοολι"], ["A", "F"], 0],
    ]);
    const [l] = note("3:29 λιβα BAᵃ (sup ras)] νοτον A*ᵛⁱᵈ");
    expect([l.lemma, l.lemmaWitnesses]).toEqual([
      ["λιβα", "(sup ras)"],
      ["B", "Aᵃ"],
    ]);
    const [j] = note("1:16 Ιησοι Bᵃᵇ (in mg et sup ras) F*] Ιησου A");
    expect(j.lemmaWitnesses).toEqual(["Bᵃᵇ", "F*"]);
    const [p] = note("4:9 αγγια B*F(α.|για)] αγια A");
    expect([p.lemma, p.lemmaWitnesses]).toEqual([
      ["αγγια", "(α.|για)"],
      ["B*", "F"],
    ]);
  });
  it("reads superscripts with parentheses and spaces, and two hands as two witnesses", () => {
    const ws = (line: string) => note(line).flatMap((n) => n.readings.flatMap((r) => r.witnesses));
    expect(ws("1:1 {X} x Bᵃ⁽ᵛⁱᵈ⁾ᵇAF | {X} x F¹⁽ᵐᵍ⁾ | {X} x Bᵃᵇ ᵐᵍ A")).toEqual([
      "Bᵃ⁽ᵛⁱᵈ⁾ᵇ",
      "A",
      "F",
      "F¹⁽ᵐᵍ⁾",
      "Bᵃᵇ ᵐᵍ",
      "A",
    ]);
    expect(ws("1:1 {X} x A¹?ᵃ? | {X} x B*⁽ᵛⁱᵈ⁾ ᵇ? | {X} x B*ᵛⁱᵈᶜ | {X} x Bᵃ?ᵇ B¹ᵇ")).toEqual([
      "A¹?",
      "Aᵃ?",
      "B*⁽ᵛⁱᵈ⁾",
      "Bᵇ?",
      "B*ᵛⁱᵈ",
      "Bᶜ",
      "Bᵃ?ᵇ",
      "B¹ᵇ",
    ]);
  });
  it("takes a siglum in parentheses inside the lemma as a lemma witness", () => {
    expect(note("4:26 Ιορδανην (Bᵃ ᵐᵍ)] + τουτον F")[0].lemmaWitnesses).toEqual(["Bᵃ ᵐᵍ"]);
  });
  it("keeps Swete's brackets inside a note", () => {
    const [a, b, c] = note(
      "1:28 {ηὐλόγησεν} ευλ[ογησεν] D | ανοισει[.] F] om A | x] Ζαρε [sic] Aᵃ?"
    );
    expect(a.readings[0].words).toEqual(["ευλ[ογησεν]"]);
    expect([b.lemma, b.lemmaWitnesses]).toEqual([["ανοισει[.]"], ["F"]]);
    expect(c.readings[0].marks).toEqual(["[sic]"]);
    expect(parse("1:1 [om A]\n").problems.join()).toMatch(/a bracketed note/);
  });
  it("splits a printed gap from its words, and keeps it in an om lemma", () => {
    expect(note("3:24 τω σω...την κραταιαν] om F")[0].lemma).toEqual([
      "τω",
      "σω",
      "...",
      "την",
      "κραταιαν",
    ]);
    expect(note("3:17 om εν λυπαις...ζωης σου E")[0].lemma).toEqual([
      "εν",
      "λυπαις",
      "...",
      "ζωης",
      "σου",
    ]);
    expect(note("2:3 {θῖβιν} θειβ...F")[0].readings[0]).toMatchObject({
      words: ["θειβ..."],
      witnesses: ["F"],
    });
  });
  it("reads a verse number inside a reading, a stroke in parentheses and a quoted remark", () => {
    const [v] = note("4:25 μου] + (26) και απηλθεν F");
    expect(v.readings[0]).toMatchObject({ words: ["και", "απηλθεν"], marks: ["(26)"] });
    expect(note("6:28 αυτω] om B*ᵛⁱᵈ (ν αυτω | συν Bᵃᵇᵐᵍᵍ) A")).toHaveLength(1);
    expect(note('1:17 Κυριος] "adest litura sed fortuita vid" in B')[0].readings[0].marks).toEqual([
      '"adest litura sed fortuita vid"',
      "in",
    ]);
  });
  it("takes refs of verses apart and of a range across chapters", () => {
    expect(parse("2:22,24 {X} x A\n1:29-2:3 quae uncis incl sunt perier in A\n").problems).toEqual(
      []
    );
  });
});

describe("matching what wave 1 found", () => {
  const v = words("καὶ εἶπεν γῆν Βασὰν καὶ τὴν Βασὰν ιβʹ ὕδατος καὶ ὕδατος ἐποίησεν");
  it("takes an occurrence after any word, of the lemma or of its last word", () => {
    expect(matchLemma(["την", "Βασαν", "1°"], v)).toEqual({ spans: [[6, 7]] });
    expect(matchLemma(["γην", "Βασαν", "2°"], v)).toEqual({ fail: "unmatched", candidates: 1 });
    expect(matchLemma(["γην", "Βασαν", "1°"], v)).toEqual({ spans: [[3, 4]] });
    expect(matchLemma(["την", "Βασαν", "2°"], v)).toEqual({ spans: [[6, 7]] });
    expect(matchLemma(["υδατος", "2°", "...", "εποιησεν"], v)).toEqual({ spans: [[11, 12]] });
  });
  it("matches a numeral printed with ′ against the page files' ʹ", () => {
    expect(matchLemma(["ιβ′"], v)).toEqual({ spans: [[8, 8]] });
  });
});

describe("rows for what wave 1 found", () => {
  const verses = new Map([
    ["2:13", "οἱ ἐπεσκεμμένοι"],
    ["2:14", "καὶ"],
    ["2:15", "οἱ ἐπεσκεμμένοι"],
    ["2:16", "πάντες οἱ ἐπεσκεμμένοι"],
    ["3:11", "πηχῶν τὸ μῆκος καὶ τεσσάρων πηχῶν τὸ εὖρος"],
  ]);
  const rows = (line: string) =>
    apparatusRows("num", [[287, parse(line)]], verses).rows.map((r) => [r[1], r[6], r[7], r[9]]);
  it("gives (ter) three places and a witness's own place one", () => {
    expect(rows("2:13-16 επεσκεμμενοι (ter)] ηριθμημενοι A\n")).toEqual([
      ["2:13-16", "2:13-16", "2", "A"],
      ["2:13-16", "2:13-16", "5", "A"],
      ["2:13-16", "2:13-16", "8", "A"],
    ]);
    expect(rows("3:11 {πηχῶν} πηχεων B?A (bis) F (2°)\n").map((r) => `${r[2]} ${r[3]}`)).toEqual([
      "1 B?",
      "6 B?",
      "1 A",
      "6 A",
      "6 F",
    ]);
  });
  it("gives each of the verses a note names apart its own rows", () => {
    expect(rows("2:13,15 επεσκεμμενοι] ηριθμημενοι A\n")).toEqual([
      ["2:13", "2:13", "2", "A"],
      ["2:15", "2:15", "2", "A"],
    ]);
  });
});

describe("normalizeOcr in vol. I", () => {
  it("maps E and F's misreadings to the siglum the leaf collates", () => {
    const raw =
      "1 οδον] οδον Ε' | κ] ΡΥ τω ΒΑΡΑΕ [ ΑΚ |\n2 και] Ἐ δε Ει | ο] ο ΑΕ Ἐ | om ο Β8 (510)";
    expect(normalizeOcr(raw, { ef: "F" }).text).toBe(
      "1 οδον] οδον F | κ] pr τω BᵃᵇAF |\n2 και] + δε F | ο] ο AF F | om ο Bᵃ (sic)"
    );
    expect(normalizeOcr("4 ο] ο ΑΕ | τ] τ Ει", { ef: "E" }).text).toBe("4 ο] ο AE | τ] τ E");
  });
  it("fixes verse numbers out of order, δ for 5, nomina sacra and Genesis's 𝐷", () => {
    expect(normalizeOcr("30 και] om A 832 ο] Κς A δ του] του 7)", { italicD: true }).text).toBe(
      "30 και] om A 32 ο] κ̅ς̅ A 5 του] του ⟨D/𝐷⟩"
    );
  });
});

describe("apparatusBand, footers and margins", () => {
  const line = (y: number, ...ws: [number, number, string][]): OcrLine => [
    y,
    y + 50,
    ws.map(([x0, x1, t]) => [x0, y, x1, y + 50, t]),
  ];
  it("leaves out the signature line, the page number and the margin siglum, and keeps a first line overlapping the text", () => {
    const lines = [
      line(500, [300, 900, "main text"]),
      line(2540, [380, 1900, "12 οι της διαθηκης"]),
      line(2560, [1958, 2022, "ΑΕ"]),
      line(2600, [296, 1970, "notes"]),
      line(2655, [298, 2010, "notes"]),
      line(3060, [232, 1746, "ΒΕΡΊΤ."], [1000, 1080, "193"], [1700, 1746, "Ν"]),
      line(3120, [1100, 1180, "540"]),
    ];
    expect(apparatusBand(lines, [[200, 2550, 268, 1940]])).toEqual([2528, 2717, 281, 2025]);
  });
});

describe("what wave 2 found (#218)", () => {
  const note = (line: string) => {
    const f = parse(line + "\n");
    expect(f.problems).toEqual([]);
    return f.lines[0].notes;
  };
  const kinds = (verse: string, line: string) =>
    apparatusRows(
      "gen",
      [[48, parse(line + "\n")]],
      new Map([[line.split(" ")[0], verse]])
    ).rows.map((r) => `${r[7]} ${r[9]} ${r[10]}`);
  it("reads a word with its place printed before om (gen 10:19, exod 12:3)", () => {
    const [n] = note("12:3 εκαστος 2° om A*ᵛⁱᵈ (hab Aᵃ)");
    expect(n.lemma).toEqual(["εκαστος", "2°"]);
    expect(n.readings.map((r) => [r.op, r.witnesses])).toEqual([
      ["om", ["A*ᵛⁱᵈ"]],
      ["", ["Aᵃ"]],
    ]);
    expect(kinds("ἕως ἕως ἕως Γάζης", "10:19 {ἕως 3°} εως 3° om E")).toEqual(["3 E omission"]);
    expect(kinds("ἕως ἕως ἕως Γάζης", "10:19 εως 3° om E")).toEqual(["3 E omission"]);
  });
  it("reads a partial reading a witness has, and a Latin remark naming a lemma (josh 9:8)", () => {
    const v = "καὶ Ἰσραὴλ καὶ υἱοὶ Ἰσραὴλ καὶ καὶ";
    expect(kinds(v, "9:8 om και 3° A (hab F .αι)")).toEqual(["6 A omission", "6 F agrees"]);
    expect(kinds(v, "9:8 Ισραηλ 1°] hiat F multa desiderantur usque Ισραηλ 2°")).toEqual([
      "2 F remark",
    ]);
  });
  it("tells the Three's sigla from numerals inside a reading (num 7:20)", () => {
    const [, n] = note("7:20 om μιαν F | om δεκα χρυσων A* (hab ιʹ χρυσω̄ A¹ ᵐᵍ)");
    expect(n.readings[1]).toMatchObject({ words: ["ιʹ", "χρυσω̄"], witnesses: ["A¹ ᵐᵍ"] });
    expect(note("1:1 εν] + α′ ετη A")[0].readings[0].words).toEqual(["α′", "ετη"]);
    for (const bad of ["1:1 εν] σ′ ο ταραξας", "1:1 εν] ενι θ′", "1:1 εν] ενι οι γ′"])
      expect(parse(bad + "\n").problems.join("\n")).toMatch(/is not a Greek manuscript/);
    expect(parse("1:1 εν] γ′ ετη A\n").problems).toEqual([]);
  });
  it("gives the sigla of a parenthesized remark their rows", () => {
    const v = "καὶ εἶπεν αὐτῷ τοῦτο ἡμῖν";
    expect(kinds(v, "1:1 om αυτω 𝐷* (adscr ‘quasi custodem’ 𝐷ᵃ)")).toEqual([
      "3 𝐷* omission",
      "3 𝐷ᵃ remark",
    ]);
    expect(kinds(v, "1:1 και] pr ουκ F (om B*A)")).toEqual([
      "1 F addition",
      "1 B* agrees",
      "1 A agrees",
    ]);
    expect(kinds(v, "1:1 ειπεν] ελεγεν B* (om A*)")).toEqual([
      "2 B* substitution",
      "2 A* omission",
    ]);
    expect(kinds(v, "1:1 τουτο ημιν] υμιν τουτο (τουτο Aᶜ?ᵐᵍ) A")).toEqual([
      "4-5 A substitution",
      "4 Aᶜ?ᵐᵍ agrees",
    ]);
  });
  it("takes letters over an erasure, rewritten or above the line as our text", () => {
    const v = "ἐν τῷ πεδίῳ βασιλέως σωτηρίου καὶ ἔγραψεν";
    expect(kinds(v, "1:1 πεδ. βασιλεως] ε 1° et ς sup ras Aᵃ")).toEqual(["3-4 Aᵃ agrees"]);
    expect(kinds(v, "1:1 {σωτηρίου καὶ ἔγραψεν} rescr τηριου και εγραψεν Aᵇ?")).toEqual([
      "5-7 Aᵇ? agrees",
    ]);
    expect(kinds(v, "1:1 βασιλεως] βασιλεω F* (ς superscr F¹)")).toEqual([
      "4 F* substitution",
      "4 F¹ agrees",
    ]);
    expect(kinds(v, "1:1 {καὶ} ϗ A")).toEqual(["6 A agrees"]);
  });
  it("reads post, counts of letters, several places, items and bis", () => {
    const v = "σὺ ἐνποιῇ οὔτε οὔτε τεσσεράκοντα ἡμέρας καὶ τεσσεράκοντα νύκτας";
    expect(kinds(v, "9:17 {σὺ} συ post ενποιη A")).toEqual(["1 A transposition"]);
    expect(note("9:19 εν] εν (sup ras 10 vel 11 litt Aᵃ) A")[0].readings[0].witnesses).toEqual([
      "A",
    ]);
    expect(kinds(v, "5:21 ουτε 1°, 2°] ουδε AF")).toEqual([
      "3 A substitution",
      "4 A substitution",
      "3 F substitution",
      "4 F substitution",
    ]);
    const rows = (line: string) =>
      apparatusRows(
        "num",
        [[295, parse(line + "\n")]],
        new Map([
          ["9:9", v],
          ["9:11", v],
          ["4:42", "Μεραρεί"],
          ["4:45", "Μεραρεί"],
          ["4:33", "Μεραρεί"],
        ])
      ).rows.map((r) => `${r[1]} ${r[7]}`);
    expect(rows("9:9 {τεσσεράκοντα} τεσσαρακοντα Bᵃᵇ (bis: item 11 bis)")).toEqual([
      "9:9 5",
      "9:9 8",
      "9:11 5",
      "9:11 8",
    ]);
    expect(rows("4:33 {Μεραρεὶ} Μεραρι A (item 42, 45)")).toEqual(["4:33 1", "4:42 1", "4:45 1"]);
    // `ras bis`: erased twice, not two places
    expect(kinds("Θάρα Θάρα", "11:27 {Θάρα Θάρα} Θαρρα Θαρρα A*ᵛⁱᵈ (ρ 1° ras bis A¹?ᵃ?)")).toEqual([
      "1-2 A*ᵛⁱᵈ substitution",
      "1-2 A¹? agrees",
      "1-2 Aᵃ? agrees",
    ]);
  });
  it("matches places, gaps and partial words in a lemma", () => {
    const v = words(
      "καὶ κακώσουσιν αὐτὸ καὶ δουλώσουσιν αὐτοὺς Ἀβραὰμ καὶ Ἰσαὰκ καὶ Ἰακώβ πληθυνθέντων καὶ πληθυνθέντων καὶ ἐπαύσαντο τῆς γῆς"
    );
    expect(matchLemma(["πληθῡ|θεντων", "(2°)"], v)).toEqual({ spans: [[14, 14]] });
    expect(matchLemma(["Ισαακ,", "Ιακωβ"], v)).toEqual({ spans: [[9, 11]] });
    expect(matchLemma(["κακ...", "αυτους", "1°"], v)).toEqual({ spans: [[2, 6]] });
    expect(matchLemma(["και", "επαυσαντο", "......", "της", "γης"], v)).toEqual({
      spans: [[15, 18]],
    });
    expect(matchLemma(["και", "δουλωσουσιν", "1°", "...", "Αβρααμ"], v)).toEqual({
      spans: [[4, 7]],
    });
    expect(note("11:8 om και επαυσαντο......της γης 2° E")[0].lemma).toEqual([
      "και",
      "επαυσαντο",
      "......",
      "της",
      "γης",
      "2°",
    ]);
  });
  it("reads a bracketed word, a scholion, ℵᶜᵉʳᵗᵉ * and the same verse twice", () => {
    expect(note("14:1 {Χοδολλογόμορ} [Χ]οδολλα[γομορ] D")[0].readings[0].words).toEqual([
      "[Χ]οδολλα[γομορ]",
    ]);
    expect(
      kinds(
        "ὅτι",
        "12:19 adnot σχολ. φυλαξιν δραπαταις η μετοικους· ει γουν παροικους Bᵃ?ᵐᵍ | {ὅτι} οτι A"
      )
    ).toEqual([" Bᵃ?ᵐᵍ remark", "1 A agrees"]);
    expect(note("5:30 om και στησει ℵᶜᵉʳᵗᵉ *")[0].readings[0].witnesses).toEqual(["ℵᶜᵉʳᵗᵉ *"]);
    const f = parse("8:20 ουκετι] ουκ F\n8:20-21 om και A\n8:20 ουκετι] ουκ A\n");
    expect(f.problems).toEqual([]);
    expect(f.lines.map((l) => l.ref)).toEqual(["8:20", "8:20-21", "8:20"]);
  });
  it("keeps the witnesses of a spaced or unspaced run of sigla (num 7:29, 7:41)", () => {
    for (const s of ["Bᵃᵇ ᵐᵍ ⁱⁿᶠ AF¹ ᵐᵍ", "BᵃᵇᵐᵍⁱⁿᶠAF¹ ᵐᵍ"])
      expect(note(`7:29 κριους] + τραγους ${s}`)[0].readings[0].witnesses).toHaveLength(3);
    expect(note("1:1 εν] om Bᵃ ᵛⁱᵈ A* ᵛⁱᵈ")[0].readings[0].witnesses).toEqual(["Bᵃ ᵛⁱᵈ", "A* ᵛⁱᵈ"]);
  });
});

describe("apparatusBand, wave 2's footers", () => {
  const line = (y: number, ...ws: [number, number, string][]): OcrLine => [
    y,
    y + 50,
    ws.map(([x0, x1, t]) => [x0, y, x1, y + 50, t]),
  ];
  const notes = [
    line(500, [300, 900, "main text"]),
    line(2600, [296, 1900, "notes"]),
    line(2986, [256, 1169, "notes"]),
  ];
  it("stops above the signature, with specks beside it (josh 465, 467; deut 385)", () => {
    const band = (...foot: OcrLine[]) =>
      apparatusBand([...notes, ...foot], [[200, 2550, 268, 1940]]);
    expect(
      band(line(3100, [1741, 1759, "[Ὁ"]), line(3095, [274, 395, "ΒΕΡΤ."], [998, 1076, "ΕΕῚ"]))
    ).toEqual([2588, 3048, 241, 1184]);
    expect(band(line(3076, [997, 1073, "4138"], [1695, 1805, "35Ἐ:2"]))?.[1]).toBe(3048);
    expect(band(line(3112, [274, 396, "5ΕΡΊ."], [1015, 1092, "253"], [1802, 1826, "Ζ"]))?.[1]).toBe(
      3048
    );
    expect(band(line(3040, [1000, 1070, "438"]))?.[1]).toBe(3036);
  });
});

describe("normalizeOcr, wave 2's misreadings", () => {
  it("maps hab, ᵐᵍ, superscr, Ι̅σ̅λ̅, (sic), ※ and BᵃᵇAF, and keeps a chapter numeral", () => {
    const o = { ef: "F" as const };
    expect(normalizeOcr("ΙΧ 1 λατρευσωσιν μοι Α", o)).toEqual({
      text: "IX 1 λατρευσωσιν μοι A",
      dropped: [],
    });
    expect(
      normalizeOcr("4 ογη και (Π4}0 Bᵃᵇ πιρ) | κυ] κυ Ξρευβου A | υιοι Τσλ A [510] | Χ' | ΒΑΡΑΤ", o)
        .text
    ).toBe("4 om και (hab Bᵃᵇ ᵐᵍ) | κυ] κ̅υ̅ superscr A | υιοι Ι̅σ̅λ̅ A [sic] | ※ | BᵃᵇAF");
  });
  it("reads ℵ in vol. I only where it is collated, and δ before a word as 5", () => {
    const raw = "δ οσαβ] ας Δ | εαν] αν δ (ογη δας.8)";
    expect(normalizeOcr(raw, { ef: "F", alephI: true }).text).toBe(
      "5 οσαβ] ας ℵ | εαν] αν ℵ (om ℵᶜ·ᵃ)"
    );
    expect(normalizeOcr(raw, { ef: "F" }).text).not.toMatch(/ℵ/u);
  });
});

describe("what wave 3 found (#218)", () => {
  const note = (line: string) => {
    const f = parse(line + "\n");
    expect(f.problems).toEqual([]);
    return f.lines[0].notes;
  };
  const kinds = (verse: string, line: string) =>
    apparatusRows(
      "gen",
      [[56, parse(line + "\n")]],
      new Map([[line.split(" ")[0], verse]])
    ).rows.map((r) => `${r[7]} ${r[9]} ${r[10]}`);
  it("ends a spaced superscript where a siglum begins (deut 402, num 312, josh 473, 478)", () => {
    const wits = (s: string) =>
      note(`1:1 εν] ${s}`).flatMap((n) => n.readings.flatMap((r) => r.witnesses));
    expect(wits("+ και Bᵃᵇ ᵐᵍAF")).toEqual(["Bᵃᵇ ᵐᵍ", "A", "F"]);
    expect(wits("+ και Bᵃ ᵐᵍAF")).toEqual(["Bᵃ ᵐᵍ", "A", "F"]);
    expect(wits("γνωση Bᵃᵇ ⁽ᵛⁱᵈ⁾AF")).toEqual(["Bᵃᵇ ⁽ᵛⁱᵈ⁾", "A", "F"]);
    expect(wits("+ και Bᵃ ᵐᵍ ⁱⁿᶠA")).toEqual(["Bᵃ ᵐᵍ ⁱⁿᶠ", "A"]);
    expect(wits("om B* (hab Bᵃᵇ ⁽ᵐᵍ⁾AF)")).toEqual(["B*", "Bᵃᵇ ⁽ᵐᵍ⁾", "A", "F"]);
    expect(wits("om B* (hab Bᵃᵇ ᵐᵍAF)")).toEqual(["B*", "Bᵃᵇ ᵐᵍ", "A", "F"]);
  });
  it("reads a word then pr or + with no ] (lev 11:31)", () => {
    expect(kinds("ταῦτα ἀκάθαρτα", "11:31 ταυτα pr και Aᵇ")).toEqual(["1 Aᵇ addition"]);
    expect(kinds("ταῦτα ἀκάθαρτα", "11:31 {ταῦτα} pr και Aᵇ")).toEqual(["1 Aᵇ addition"]);
  });
  it("reads bis in a lemma, a two-point gap and a siglum set close to dots (josh 474, 484; lev 244)", () => {
    expect(kinds("Λεβνα καὶ Λεβνα", "10:29 Λεβνα bis] Λεβμνα A")).toEqual([
      "1 A substitution",
      "3 A substitution",
    ]);
    expect(matchLemma(["Βαλα", "..Ερωμωθ"], words("Βαλα καὶ Ερωμωθ καὶ"))).toEqual({
      spans: [[1, 3]],
    });
    expect(note("13:26 {ἐν} εν B* (εν τω αυγ..Bᵃ)")[0].readings[1]).toMatchObject({
      words: ["εν", "τω", "αυγ.."],
      witnesses: ["Bᵃ"],
    });
    expect(note("13:55 εστιν] ε...F")[0].readings[0]).toMatchObject({
      words: ["ε..."],
      witnesses: ["F"],
    });
  });
  it("keeps a quoted remark whole, straight or curly (exod 12:37)", () => {
    for (const q of ['"εις saltem ει"', "“εις saltem ει”"])
      expect(note(`12:37 εις 1°] ${q} sup ras B¹?`)[0].readings[0]).toEqual({
        op: "",
        words: [],
        witnesses: ["B¹?"],
        marks: [q, "sup", "ras"],
      });
  });
  it("gives a remark after a siglum to it, and a spelling before sigla to them (num 313, 315; josh 476)", () => {
    const by = (line: string) =>
      note(line)[0].readings.map(
        (r) => `${r.witnesses.join(",")}:${r.words.join(" ")}:${r.marks.join(" ")}`
      );
    expect(by("10:2 σεαυτω 2°] αυτας Bᵃᵇ (sup ras) AF")).toEqual([
      "Bᵃᵇ:αυτας:(sup ras)",
      "A,F:αυτας:",
    ]);
    expect(by("12:4 Κυριος] + παραχρημα Bᵃᵇ (superscr) AF")).toEqual([
      "Bᵃᵇ:παραχρημα:(superscr)",
      "A,F:παραχρημα:",
    ]);
    expect(by("17:13 {μαχαίρας} μαχαιρας B* (η sup ras) AF")).toEqual([
      "B*:μαχαιρας:(η sup ras)",
      "A,F:μαχαιρας:",
    ]);
    expect(by("13:21 εαρος BᵃᵇA] αερος B* Fᵛⁱᵈ (.ερος)")).toEqual([
      "B*:αερος:",
      "Fᵛⁱᵈ:αερος:(.ερος)",
    ]);
    expect(by("13:20 ατειχισταις] ατειχιστοις Bᵃᵇ et (ατιχ.) AF")).toEqual([
      "Bᵃᵇ:ατειχιστοις:",
      "A,F:ατειχιστοις:(ατιχ.)",
    ]);
    expect(by("11:12 βασιλεων B*] βασιλειων B?A (βασιλιω̄) F")).toEqual([
      "B?,A:βασιλειων:",
      "F:βασιλιω̄:",
    ]);
    // a parenthesized reading with its own sigla is unchanged: Q* reads πολις
    expect(by("14:17 {πόλεις} πολις ℵ* (-λεις ℵᶜ·ᵇ) Q*")).toEqual(["ℵ*,Q*:πολις:", "ℵᶜ·ᵇ:-λεις:"]);
  });
  it("keeps a group with sigla inside an addition on the addition (josh 474, deut 400)", () => {
    expect(
      kinds(
        "τῷ βασιλεῖ αὐτῆς",
        "10:39 τω βασ. αυτης] + καθαπερ εποιησαν τη Λεβμνα (Λεμνα F) και τω βασιλει αυτης AF"
      )
    ).toEqual(["1-3 A addition", "1-3 F addition"]);
    const [n] = note(
      "12:6 και τας ομολ. υμων] + και τας θυσιας υμων (om F* hab F¹ ᵐᵍ) και τας απαρχας υμων F"
    );
    expect(n.readings).toHaveLength(1);
    expect(n.readings[0].marks).toEqual(["(om F* hab F¹ ᵐᵍ)"]);
  });
  it("gives a hab witness the words, and a remark in the lemma the whole lemma (exod 14:25, deut 14:20)", () => {
    const v = "περὶ αὐτῶν τοὺς Αἰγυπτίους";
    expect(
      kinds(v, "14:25 περι αυτων τους Αιγ.] τους Αιγ. περι αυτων A (om περι αυτων A* hab Aᵃᵐᵍ)")
    ).toEqual(["1-4 A transposition", "1-2 A* omission", "1-4 Aᵃᵐᵍ agrees"]);
    expect(kinds("τῷ θεῷ σου", "14:20 τω θεω σου (in mg et sup ras Aᵃ)] + και A")).toEqual([
      "1-3 A addition",
      "1-3 Aᵃ agrees",
    ]);
  });
  it("reads bis scr, aliq deesse ind and a printed point as their own kinds", () => {
    expect(kinds("γῆς", "6:15 {γῆς} γης bis scr F")).toEqual(["1 F remark"]);
    expect(kinds("ὅτι δέ", "18:29 om δε D (aliq deesse ind 𝐷ᵃ?) E")).toEqual([
      "2 D omission",
      "2 E omission",
      "2 𝐷ᵃ? remark",
    ]);
    expect(kinds("ἐντραπήσεται ἑπτὰ", "12:14 {ἐντραπήσεται ἑπτὰ} εντραπησεται·επτα AF")).toEqual([
      "1-2 A punctuation",
      "1-2 F punctuation",
    ]);
    // our text has the same point: no difference
    expect(kinds("αὐτοῦ· ἐκεῖ", "14:22 {αὐτοῦ ἐκεῖ} αυτου· εκει AF")).toEqual([
      "1-2 A agrees",
      "1-2 F agrees",
    ]);
  });
  it("reads a raised letter in a lemma, a misprinted [, split places and bracketed letters (gen 61-64)", () => {
    expect(kinds("καθὰ ἐλάλησεν", "19:8 καᶿα] καθο D")).toEqual(["1 D substitution"]);
    expect(kinds("εἰσεσπάσαντο", "19:10 εισεσπασαντο [επεσπασαντο E")).toEqual([
      "1 E substitution",
    ]);
    expect(kinds("ὅτι ἀδελφή ὅτι", "20:2 om οτι 1° DE : 2°, 𝐷E")).toEqual([
      "1 D omission",
      "1 E omission",
      "3 𝐷 omission",
      "3 E omission",
    ]);
    expect(note("21:4 {τῇ ἡμέρᾳ} [τη ημε]ρα τη [ο]γδ. D")[0].readings[0].words).toEqual([
      "[τη",
      "ημε]ρα",
      "τη",
      "[ο]γδ.",
    ]);
  });
  it("counts an occurrence after a gap's phrase across a range (num 11:20-22)", () => {
    const v = words("ἐξ Αἰγύπτου καὶ ἀρκέσει αὐτοῖς ἢ συναχθήσεται αὐτοῖς καὶ ἀρκέσει αὐτοῖς");
    expect(matchLemma(["εξ", "Αιγυπτου...", "αρκεσει", "αυτοις", "2°"], v)).toEqual({
      spans: [[1, 11]],
    });
    // after one word it counts the word (gen 19:2)
    const w = words("παιδὸς ὑμῶν καὶ καταλύσατε πόδας ὑμῶν ὁδὸν ὑμῶν");
    expect(matchLemma(["και", "καταλυσατε", "...", "υμων", "2°"], w)).toEqual({ spans: [[3, 6]] });
  });
  it("joins a reading cut by a spaced line-end stroke, but not two notes (josh 481)", () => {
    const ns = note(
      "13:31 κατα δ. αυτων] κατα δ. αυτων ουτοι ους | κατεκληρ. Μ. sup ras Aᵃ? | εν] om A"
    );
    expect(ns).toHaveLength(2);
    expect(ns[0].readings[0].words).toEqual([
      "κατα",
      "δ.",
      "αυτων",
      "ουτοι",
      "ους",
      "|",
      "κατεκληρ.",
      "Μ.",
    ]);
  });
  it("refuses the Three's labels in F's margin (exod 165)", () => {
    for (const t of ["Ακ.", "Συ.", "Θε."])
      expect(parse(`15:1 εν] ${t} ενι A\n`).problems.join("\n")).toMatch(/not a Greek manuscript/);
  });
});

describe("apparatusBand, wave 3's last lines", () => {
  const line = (y: number, ...ws: [number, number, string][]): OcrLine => [
    y,
    y + 50,
    ws.map(([x0, x1, t]) => [x0, y, x1, y + 50, t]),
  ];
  const full = (y: number, last = "notes"): OcrLine =>
    line(
      y,
      [125, 300, "a"],
      [400, 600, "b"],
      [700, 900, "c"],
      [1000, 1500, "d"],
      [1600, 1890, last]
    );
  const band = (...rest: OcrLine[]) =>
    apparatusBand(
      [line(500, [300, 900, "main"]), full(2600), full(2850), ...rest],
      [[205, 2591, 161, 1915]]
    );
  it("keeps a short last line at the notes' left edge (lev 245, gen 65, josh 482)", () => {
    // lev 245: one short word at the left edge, then the page number
    expect(band(line(2960, [126, 217, "ηΕ"]), line(3028, [968, 1043, "213"]))?.[1]).toBe(3022);
    // gen 65: a figure and a word at the left edge, then the signature
    expect(
      band(
        line(2960, [164, 290, "2107"], [310, 441, "του}"]),
        line(3095, [270, 389, "5ΕΡΤ."], [1013, 1059, "33"])
      )?.[1]
    ).toBe(3022);
    // josh 482: a line of notes ending in BᵃᵇAF read as ΒΕΡΙΑ
    expect(band(full(2960, "ΒΕΡΙΑ"), line(3129, [1142, 1221, "450"]))?.[1]).toBe(3022);
  });
});

describe("what wave 4 found (#218)", () => {
  const note = (line: string) => {
    const f = parse(line + "\n");
    expect(f.problems).toEqual([]);
    return f.lines[0].notes;
  };
  const rows = (verses: Record<string, string>, line: string) =>
    apparatusRows("num", [[316, parse(line + "\n")]], new Map(Object.entries(verses))).rows;
  const kinds = (verse: string, line: string) =>
    rows({ [line.split(" ")[0]]: verse }, line).map((r) => `${r[7]} ${r[9]} ${r[10]}`);
  it("reads a primed letter after adscr as a numeral, not the Three (exod 175)", () => {
    expect(kinds("ἐγώ εἰμι", "20:2 εγω] adscr α′ Bᵃ ᵐᵍ")).toEqual(["1 Bᵃ ᵐᵍ remark"]);
    expect(kinds("μνήσθητι τὴν", "20:8 μνησθ.] adscr δ′ Bᵃ ᵐᵍ γ′ A¹ ᵐᵍ")).toEqual([
      "1 Bᵃ ᵐᵍ remark",
      "1 A¹ ᵐᵍ remark",
    ]);
    note("20:16 adscr θ′ Bᵃ ᵐᵍ | {Οὐ μοιχεύσεις} adscr. ϛ′ Bᵃ ᵐᵍ");
    // and still refuses the Three elsewhere
    expect(parse("20:2 εγω] ενι θ′\n").problems.join()).toMatch(/θ′ is not a Greek manuscript/);
  });
  it("reads corr, hab ... et sine W, and hab with a word added (num 15:33, 16:40, 18:3)", () => {
    expect(
      kinds(
        "συλλέγοντα ξύλα",
        "15:33 συλλεγοντα (συλλεγοντες B* corr Bᵃᵇ) ξυλα] αυτον συλλεγοντα τα ξυλα A"
      )
    ).toEqual(["1-2 A substitution", "1 B* substitution", "1-2 Bᵃᵇ agrees"]);
    expect(
      kinds(
        "ἐν χειρὶ Μωυσῆ αὐτῷ",
        "16:40 om εν χειρι Μωυση αυτω B* (hab Bᵃᵇ ⁽ᵛⁱᵈ⁾ et sine αυτω AF)"
      )
    ).toEqual(["1-4 B* omission", "1-4 Bᵃᵇ ⁽ᵛⁱᵈ⁾ agrees", "4 A omission", "4 F omission"]);
    expect(
      kinds(
        "καὶ τὰς φυλὰς τῆς σκηνῆς",
        "18:3 om και τας φυλ. της σκηνης F* (hab και τας φυλ. της σκ. σου AF¹ ᵐᵍ ⁱⁿᶠ)"
      )
    ).toEqual(["1-5 F* omission", "1-5 A addition", "1-5 F¹ ᵐᵍ ⁱⁿᶠ addition"]);
  });
  it("takes letters over an erasure that end our first word as our text (gen 24:21)", () => {
    expect(
      kinds("εὐόδωκεν Κύριος τὴν ὁδὸν", "24:21 {εὐόδωκεν Κύριος τὴν} οδωκεν κ̅ς̅ την sup ras A¹")
    ).toEqual(["1-3 A¹ agrees"]);
  });
  it("reads a bracket of lost Greek words as words, and a remark on scraps (gen 24)", () => {
    expect(
      note(
        "24:33 {καὶ εἶπεν Οὐ μὴ φάγω ἕως τοῦ λαλῆσαι} [και ειπεν ο]υ μη [φαγω εως του] λα.. ℵ"
      )[0].readings[0].words
    ).toEqual(["[και", "ειπεν", "ο]υ", "μη", "[φαγω", "εως", "του]", "λα.."]);
    expect(
      kinds(
        "καὶ εἶπεν Οὐ μὴ φάγω ἕως τοῦ λαλῆσαι",
        "24:33 {καὶ εἶπεν Οὐ μὴ φάγω ἕως τοῦ λαλῆσαι} [και ειπεν ο]υ μη [φαγω εως του] λα.. ℵ"
      )
    ).toEqual(["1-8 ℵ agrees"]);
    expect(
      rows({ "24:17": "a", "24:18": "b" }, "24:17-18 cod ℵ supersunt fragmm tantum levissima").map(
        (r) => `${r[9]} ${r[10]} ${r[14]}`
      )
      // (a remark on what survives of a witness, with no lemma, is on the whole verse: round 8)
    ).toEqual(["ℵ remark verse"]);
  });
  it("reads Swete's doubled ] and a stroke misprinted for ] (num 13:32, 14:30)", () => {
    expect(kinds("μετ᾽ αὐτοῦ", "13:32 μετ αυτου] μετ αυτων] AF")).toEqual([
      "1-2 A substitution",
      "1-2 F substitution",
    ]);
    expect(note("13:32 μετ αυτου] μετ αυτων] AF")[0].readings[0].words).toEqual(["μετ", "αυτων"]);
    expect(kinds("Ἰησοῦς υἱὸς Ναυή", "14:30 Ναυη | inter υ et η ras 1 lit A?")).toEqual([
      // (an erasure counted in letters is a remark on a letter: round 8)
      "3 A? remark",
    ]);
  });
  it("reads a point a witness prints after a whole word (num 16:13-14)", () => {
    expect(
      rows(
        { "16:13": "ἄρχων εἰ", "16:14": "καὶ" },
        "16:13-14 {ἄρχων εἰ καὶ} αρχων. ει και AF (deest interpunct in B)"
      ).map((r) => `${r[9]} ${r[10]}`)
    ).toEqual(["A punctuation", "F punctuation", "B agrees"]);
  });
  it("matches a supplied lemma of two words apart (num 15:40)", () => {
    expect(
      kinds("ὅπως ἂν μνησθῆτε καὶ ποιήσητε", "15:40 {μνησθῆτε, ποιήσητε} μνησθηται, ποιησηται F")
    ).toEqual(["3-5 F substitution"]);
  });
  it("keeps a part-word close to its siglum on the reading (num 18:1)", () => {
    expect(kinds("πατριᾶς σου", "18:1 πατριας σου] του πατρος (π..F) σου μετα σου AF")).toEqual([
      "1-2 A substitution",
      "1-2 F substitution",
    ]);
  });
  it("puts an omission in a lemma group on its word (lev 15:20)", () => {
    expect(kinds("πᾶν ἐφ᾽ ὃ ἂν", "15:20 παν εφ ο 1° B¹?ᵇ (om εφ B*)] εαν εφ ο A")).toEqual([
      "1-3 B¹? agrees",
      "1-3 Bᵇ agrees",
      "1-3 A substitution",
      "2 B* omission",
    ]);
  });
  it("joins a reading cut by a stroke after a supplied lemma (lev 15:23)", () => {
    expect(note("15:23 {οὔσης ἢ ἐπὶ} ουσ... | επι F | εαν] αν F")).toHaveLength(2);
  });
  it("closes an outer parenthesis at a raised ⁽ᵐᵍ⁾ (deut 18:22)", () => {
    const ns = note("18:22 om εκεινος 2° A* (hab A¹?ᵃ?⁽ᵐᵍ⁾ F | αυτου] pr απ AF");
    expect(ns).toHaveLength(2);
    expect(ns[0].readings.map((r) => [r.op, r.witnesses])).toEqual([
      ["om", ["A*", "F"]],
      ["", ["A¹?", "Aᵃ?⁽ᵐᵍ⁾"]],
    ]);
  });
  it("reads numbers after item or ita as verses, never sigla (deut 16:11, josh 21:4)", () => {
    const r = (line: string, verses: Record<string, string>) =>
      rows(verses, line).map((x) => `${x[1]} ${x[9]} ${x[14]}`);
    expect(
      r("16:11 Λευειτης (Λευιτ. BᵇAF item 14)] + ο AF", {
        "16:11": "ὁ Λευείτης",
        "16:14": "ὁ Λευείτης",
      })
    ).toEqual([
      "16:11 A ok",
      "16:11 F ok",
      "16:11 Bᵇ ok",
      "16:11 A ok",
      "16:11 F ok",
      "16:14 Bᵇ ok",
      "16:14 A ok",
      "16:14 F ok",
    ]);
    expect(
      r("21:4 {Βενιαμεὶν} Βαινιαμιν A (ita 9, 17)", {
        "21:4": "Βενιαμείν",
        "21:9": "Βενιαμείν",
        "21:17": "Βενιαμείν",
      })
    ).toEqual(["21:4 A ok", "21:9 A ok", "21:17 A ok"]);
    note("21:4 {κληρωτεὶ} κληρωτι A (item 5, 6, 7, 8)");
  });
  it("matches a two-point gap before a word, and a lemma with two gaps (josh 15:58-59, 19:18-21)", () => {
    const v = words("Αλουα καὶ Βαιθσουρ καὶ Θεκουμ καὶ Ιαζηλ καὶ Ρεηρωθ καὶ Σουναμ καὶ Βηρσαφης");
    expect(matchLemma(["Αλουα..", "Θεκουμ"], v)).toEqual({ spans: [[1, 5]] });
    const [n] = note("19:18-21 Ιαζηλ...και Ρεηρωθ (Ρεηθα Bᵃ ⁽ᵛⁱᵈ⁾ ᵐᵍ)...και Βηρσαφης] Ιεζραελ A");
    expect(matchLemma(n.lemma, v)).toEqual({ spans: [[7, 13]] });
  });
});

describe("apparatusBand, wave 4's footers and specks", () => {
  const line = (y: number, ...ws: [number, number, string][]): OcrLine => [
    y,
    y + 50,
    ws.map(([x0, x1, t]) => [x0, y, x1, y + 50, t]),
  ];
  const full = (y: number, ...more: [number, number, string][]): OcrLine =>
    line(
      y,
      [125, 300, "a"],
      [400, 600, "b"],
      [700, 900, "c"],
      [1000, 1500, "d"],
      [1600, 1890, "e"],
      ...more
    );
  const band = (...rest: OcrLine[]) =>
    apparatusBand(
      [line(500, [300, 900, "main"]), full(2600), full(2850), ...rest],
      [[205, 2591, 161, 1915]]
    );
  it("stops above a page number read with a mark (lev 260, deut 409)", () => {
    expect(band(line(3067, [1112, 1188, "2,"], [1169, 1191, "ὃ"]))?.[1]).toBe(2912);
    expect(band(line(3090, [950, 1106, "“277"]))?.[1]).toBe(2912);
  });
  it("keeps specks in the gutter out of the measure (deut 414)", () => {
    expect(band(full(2700, [2172, 2225, ","], [2218, 2236, "᾿"]))?.[3]).toBe(1905);
  });
});

describe("normalizeOcr, wave 4's misreadings", () => {
  const f = { ef: "F" as const };
  const clean = (raw: string, opts: Parameters<typeof normalizeOcr>[1] = f) =>
    normalizeOcr(raw, opts).text;
  it("maps adscr and its numbers, ᵐᵍ glued to a siglum, and om and (sic) misreads", () => {
    expect(clean("12 τιμα] δαϑογ 5“ Βαπιρ")).toBe("12 τιμα] adscr ϛ′ Bᵃ ᵐᵍ");
    expect(clean("13 ουκ] δαβοσ. ι' ΒΑΡπιρ")).toBe("13 ουκ] adscr. ι′ Bᵃᵇ ᵐᵍ");
    expect(clean("2 αυτου] Βαυπιρ | οχχ και A (51ς.)")).toBe("2 αυτου] Bᵃᵇ ᵐᵍ | om και A (sic)");
    expect(clean("3 εν] BA (π|ρ)")).toBe("3 εν] BA ⁽ᵐᵍ⁾");
  });
  it("reads + glued to a word, Ι read as Τ, a line-final Δ and a ] read as )", () => {
    expect(clean("4 φυλης]-Ε σου A | εδωκεν] Εσοι A")).toBe("4 φυλης] + σου A | εδωκεν] + σοι A");
    expect(clean("5 Τησους] Τωσηφ A | κυριος]-Εο θεος F")).toBe(
      "5 Ιησους] Ιωσηφ A | κυριος] + ο θεος F"
    );
    expect(clean("6 ρηματα) λογους Δ\n7 οτι (καθοτι F) εν]")).toBe(
      "6 ρηματα] λογους A\n7 οτι (καθοτι F) εν]"
    );
    // a name that begins with Ε stays
    expect(clean("8 Εφρων] Εφρωμ A")).toBe("8 Εφρων] Εφρωμ A");
  });
  it("reads vol. I's bold 5 glued to a figure, and 8 for 3 between its neighbors", () => {
    expect(clean("40 και] om A δ1 εν] om F")).toBe("40 και] om A 51 εν] om F");
    expect(clean("12 και] om A 18 εν] om F 14 του] om A")).toBe(
      "12 και] om A 13 εν] om F 14 του] om A"
    );
  });
});

describe("what wave 5 found (#218)", () => {
  const note = (line: string) => {
    const f = parse(line + "\n");
    expect(f.problems).toEqual([]);
    return f.lines[0].notes;
  };
  const rows = (verses: Record<string, string>, line: string) =>
    apparatusRows("num", [[330, parse(line + "\n")]], new Map(Object.entries(verses))).rows;
  const kinds = (verse: string, line: string) =>
    rows({ [line.split(" ")[0].split(",")[0]]: verse }, line).map(
      (r) => `${r[7]} ${r[9]} ${r[10]}`
    );
  it("reads a siglum before its reading in a sed remark, and sigla close after a point (gen 27:45, deut 22:26)", () => {
    expect(
      kinds("μὴ ἀτεκνωθῶ", "27:45 {ἀτεκνωθῶ} αποτεκνωθω D (απο...ω) (sed 𝐷 ατεκνωθω) κενωθω E")
    ).toEqual(["2 D substitution", "2 𝐷 agrees", "2 E substitution"]);
    expect(kinds("τὸν πλησίον", "22:26 πλησιον] + αυτου.AF")).toEqual([
      "2 A addition",
      "2 F addition",
    ]);
  });
  it("splits a stroke set close between notes, and gives a remark after et to the siglum after it (exod 27:21, 28:11)", () => {
    expect(note("27:21 αυτο] αυτον AF|εναντιον] εναντι AF")).toHaveLength(2);
    const [n] = note("28:11 λιθους] + και θησεις A et (om διαγλυψεις) F");
    expect(n.readings.map((r) => [r.witnesses, r.marks])).toEqual([
      [["A"], []],
      [["F"], ["(om διαγλυψεις)"]],
    ]);
  });
  it("reads a raised parenthesis closing with none open, and an unclosed ( (lev 24:3, deut 22:23)", () => {
    expect(note("24:3 αυτον B*Fᵛⁱᵈ] αυτο Bᵃ ᵛⁱᵈ⁾ᵇA")[0].readings[0].witnesses).toEqual([
      "Bᵃ ᵛⁱᵈ⁾ᵇ",
      "A",
    ]);
    expect(
      kinds(
        "ἐν πόλει κοιμηθῇ μετ᾽ αὐτῆς",
        "22:23 om εν πολει A* ᵛⁱᵈ (εν πολει κοιμηθη sup ras Aᵃ | μετ] μεθ A"
      )
    ).toEqual(["1-2 A* ᵛⁱᵈ omission", "1-2 Aᵃ agrees", "4 A substitution"]);
  });
  it("matches two words apart with a place on the first, and a gap ending in one word (lev 24:10, exod 29:9-10)", () => {
    const v = words("Ἰσραηλείτιδος, καὶ ἐκ τῆς Ἰσραηλείτιδος καὶ ὁ Ἰσραηλείτης,");
    expect(matchLemma(["Ισραηλειτιδος", "2°,", "Ισραηλειτης"], v)).toEqual({ spans: [[5, 8]] });
    const w = words("αἰῶνα· καὶ τῆς σκηνῆς τοῦ μαρτυρίου, καὶ τῆς σκηνῆς τοῦ μαρτυρίου·");
    expect(matchLemma(["αἰῶνα", "...", "μαρτυρίου", "2°"], w)).toEqual({ spans: [[1, 11]] });
  });
  it("takes no abbreviation of another word for a nomen sacrum (num 19:16, lev 24:10)", () => {
    expect(kinds("ὀστέου ἀνθρωπίνου", "19:16 {ἀνθρωπίνου} ανο̅υ̅ A")).toEqual(["2 A substitution"]);
    expect(kinds("Ἰσραηλείτιδος", "24:10 Ισραηλειτιδος] Ισραηλιτιδος F")).toEqual([
      "1 F substitution",
    ]);
    expect(kinds("ὁ κύριος", "1:1 κυριος] κ̅ς̅ A")).toEqual(["2 A agrees"]);
  });
  it("counts a lemma that is a word of the verse as that word, not a nomen sacrum (jdt 13:18)", () => {
    // `om ος 2°`: the second ὃς, not οὐρανοὺς read as an unbarred ο(υραν)ς
    const w = words("ὁ θεὸς ὃς ἔκτισεν τοὺς οὐρανοὺς καὶ τὴν γῆν, ὃς κατεύθυνέν σε");
    expect(matchLemma(["ος", "2°"], w)).toEqual({ spans: [[10, 10]] });
    expect(matchLemma(["ος", "1°"], w)).toEqual({ spans: [[3, 3]] });
    // (and still κς for κύριος, where κς is no word of the verse)
    expect(matchLemma(["κς", "2°"], words("κύριος εἶπεν ὅτι κύριος μου"))).toEqual({
      spans: [[4, 4]],
    });
  });
  it("gives the words after hab to the witness after them (num 19:19)", () => {
    expect(
      kinds(
        "καὶ ἀφαγνισθήσεται τῇ ἡμέρᾳ",
        "19:19 om και αφαγν. τη ημ. B* (hab Bᵃᵇ ᵐᵍ ⁱⁿᶠF και αφαγν. εν τη ημ. A)"
      )
    ).toEqual(["1-4 B* omission", "1-4 Bᵃᵇ ᵐᵍ ⁱⁿᶠ agrees", "1-4 F agrees", "1-4 A addition"]);
  });
  it("reads a doubtful restoration, one witness at two places, and a bracket with a witness (num 21:16, 21:19)", () => {
    expect(
      note("21:16 om συναγαγε τον λαον A (hab συναγαγ—|[συναγαγειν ?] τον λ. F)")[0].readings[1]
    ).toEqual({
      op: "",
      words: ["συναγαγ—|", "τον", "λ."],
      witnesses: ["F"],
      marks: ["hab", "[συναγαγειν ?]"],
    });
    expect(
      kinds("Μαναήλ καὶ Μαναὴλ", "21:19 Μαναηλ (bis)] Νααλιηλ A .α—|ηλ (1°) .α.|λιηλ (2°) F")
    ).toEqual(["1 A substitution", "3 A substitution", "1 F agrees", "3 F substitution"]);
    expect(
      kinds(
        "καὶ ἀπὸ Μανθαναείν",
        "21:19 om και απο Μανθ. F* (hab και απο Μανθανεν Fᵐᵍ [Μανθαναειν F¹ ᵐᵍ])"
      )
    ).toEqual(["1-3 F* omission", "1-3 Fᵐᵍ agrees", "3 F¹ ᵐᵍ agrees"]);
  });
  it("reads letters over an erasure as written there (num 22:4, lev 23:34, gen 31:3)", () => {
    expect(kinds("πεδίου. καὶ", "22:4 {πεδίου. καὶ} πεδιου· και sup ras Bᵃᵇ")).toEqual([
      "1-2 Bᵃᵇ agrees",
    ]);
    expect(
      kinds("ἑβδόμου τούτου", "23:34 {ἑβδόμου τούτου} εβδ.τουτου sup ras et in mg F¹")
    ).toEqual(["1-2 F¹ agrees"]);
    expect(kinds("τοῦ πατρός", "31:3 του πατρος] ου π̅ρ̅ς̅ sup ras A¹")).toEqual(["1-2 A¹ agrees"]);
  });
  it("scopes a Latin remark to its own siglum (lev 21:18)", () => {
    expect(
      kinds("χωλὸς ἢ τυφλὸς", "21:18 {χωλὸς ἢ τυφλὸς} τυφλος η χωλος BᵃF non inst η χ. Bᵇ")
    ).toEqual(["1-3 Bᵃ transposition", "1-3 F transposition", "1-3 Bᵇ remark"]);
  });
  it("gives a lost-letter reading of an addition the addition (gen 29:20)", () => {
    expect(
      kinds("ἑπτὰ ἔτη", "29:20 επτα ετη] + και ησαν ως ημεραι 𝐷 (...ν ως...ημ....D) E")
    ).toEqual(["1-2 𝐷 addition", "1-2 E addition", "1-2 D addition"]);
  });
  it("reads Swete's ] misprinted for | after an om note (gen 29:35)", () => {
    expect(kinds("ἔτι τοῦτο", "29:35 om ετι 1° E] om τουτο 1° E")).toEqual([
      "1 E omission",
      "2 E omission",
    ]);
  });
  it("reads notes on whole verses and erasures after a word (deut 23:2, 24:20, 23:24; exod 25:30)", () => {
    const r = (verses: Record<string, string>, line: string) =>
      rows(verses, line).map((x) => `${x[1]} ${x[9]} ${x[10]} ${x[14]}`);
    expect(r({ "23:1": "a" }, "23:2 ουκ εισελευσεται Bᵃᵇ ᵐᵍ (om B*F)")).toEqual([
      "23:2 Bᵃᵇ ᵐᵍ addition verse",
      "23:2 B* agrees verse",
      "23:2 F agrees verse",
    ]);
    expect(r({ "24:20": "a" }, "24:20 pr vv 21—22 F")).toEqual(["24:20 F addition verse"]);
    expect(r({ "23:24": "a", "23:25": "b" }, "23:24,25 transp ut vid Aᵃ (sup ras rescr)")).toEqual([
      "23:24 Aᵃ transposition verse",
      "23:25 Aᵃ transposition verse",
    ]);
    expect(r({ "25:30": "a" }, "25:30 post χρυσιου ras 1 lit A")).toEqual([
      "25:30 A remark no-lemma",
    ]);
  });
});

describe("normalizeOcr and apparatusBand, wave 5's misreadings", () => {
  const clean = (raw: string, opts: Parameters<typeof normalizeOcr>[1]) =>
    normalizeOcr(raw, opts).text;
  it("maps Genesis's italic 𝐷, E before a stroke or verse, om, pr and a glued +", () => {
    const g = { ef: "E" as const, italicD: true };
    expect(clean("30 εχρησαμεθα 7)51}}] 31 om αυτου Και | ταχυ EΞ ο δε] om A", g)).toBe(
      "30 εχρησαμεθα ⟨D/𝐷⟩ˢⁱˡ 31 om αυτου E | ταχυ E | ο δε] om A"
    );
    const f = { ef: "F" as const };
    expect(clean("2 τον κυριον] ΟΠ] τον A | οι εν F | γη] ργ λεγων F", f)).toBe(
      "2 τον κυριον] om τον A | om εν F | γη] pr λεγων F"
    );
    expect(clean("4 διδωσιν σοι] Εεν κληρω F | οι υιοι] om A", f)).toBe(
      "4 διδωσιν σοι] + εν κληρω F | οι υιοι] om A"
    );
  });
  it("maps final ς before ], 2°] as 297, sup ras, superscr spaced, B's correctors", () => {
    const f = { ef: "F" as const };
    expect(clean("9 ποιησηΞ] ποιησητε A | σου 297 υμων AF", f)).toBe(
      "9 ποιησης] ποιησητε A | σου 2°] υμων AF"
    );
    expect(clean("5 φου 800 ras A | το] B* (Ξ ρουβου) AF | προσοισεις ΒΕΟΑΕ", f)).toBe(
      "5 φου sup ras A | το] B* (superscr) AF | προσοισεις BᵃᵇAF"
    );
  });
  it("puts a verse number between neighbors two apart (exod 194)", () => {
    expect(clean("4 εν υδατι] om εν F ο ενδυσεις] + αυτα A 6 θησεις] om F", { ef: "F" })).toBe(
      "4 εν υδατι] om εν F 5 ενδυσεις] + αυτα A 6 θησεις] om F"
    );
    expect(clean("14 και] om A 16 εν] om F 16 του] om A", { ef: "F" })).toBe(
      "14 και] om A 15 εν] om F 16 του] om A"
    );
  });
  const line = (y: number, ...ws: [number, number, string][]): OcrLine => [
    y,
    y + 50,
    ws.map(([x0, x1, t]) => [x0, y, x1, y + 50, t]),
  ];
  const full = (y: number): OcrLine =>
    line(
      y,
      [225, 300, "a"],
      [400, 600, "b"],
      [700, 900, "c"],
      [1000, 1500, "d"],
      [1600, 2010, "e"]
    );
  it("stops above SEPT. read ΘΕΡΊΤ. and 28] 3.2, not at a figure in the margin (exod 193, deut 419, gen 88)", () => {
    const band = (...rest: OcrLine[]) =>
      apparatusBand([full(2600), full(2850), ...rest], [[231, 2400, 221, 1969]]);
    expect(band(line(3121, [306, 428, "ΘΕΡΊΤ."], [1042, 1109, "τιόι"]))?.[1]).toBe(2912);
    expect(band(line(3100, [982, 1053, "28]"], [1680, 1787, "3.2"]))?.[1]).toBe(2912);
    expect(band(line(2590, [144, 214, "1"]))?.[0]).toBe(2588);
  });
});

describe("what wave 6 found (#218, tooling round 7)", () => {
  const rows = (verses: Record<string, string>, line: string, book = "x") =>
    apparatusRows(book, [[1, parse(line + "\n")]], new Map(Object.entries(verses))).rows;
  /** Each row as `matched-words witness kind status`. */
  const kinds = (verses: Record<string, string> | string, line: string) =>
    rows(
      typeof verses === "string" ? { [line.split(" ")[0].split(/[-,]/)[0]]: verses } : verses,
      line
    ).map((r) => `${r[7]} ${r[9]} ${r[10]} ${r[14]}`);
  const clean = (line: string) => {
    const f = parse(line + "\n");
    expect(f.problems).toEqual([]);
    return f;
  };

  it("reads a stroke misprinted for ] before om, and a colon set close after a siglum (judg 4:13, 4 Kgdms 1:11)", () => {
    expect(kinds("καὶ τὸν λαὸν τὸν μετ᾽ αὐτοῦ", "4:13 τον μετ αυτου | om τον A")).toEqual([
      "4-6 A omission ok",
    ]);
    expect(
      kinds(
        { "1:11": "καὶ προσέθετο ὁ βασιλεὺς", "1:13": "καὶ προσέθετο ἔτι" },
        "1:11 προσεθετο] προσεθηκεν A: item 13 | ...] B"
      ).slice(0, 2)
    ).toEqual(["2 A substitution ok", "2 A substitution ok"]);
    expect(
      clean("1:11 προσεθετο] προσεθηκεν A: sup ras").lines[0].notes[0].readings[0].marks
    ).toEqual([":", "sup", "ras"]);
  });
  it("gives a note with its own lemma and no siglum no witness, and one siglum to an om note before (judg 7:4, 1 Kgdms 11:2)", () => {
    expect(
      kinds(
        "πορεύσεται σὺν σοί αὐτὸς πορεύσεται σὺν σοί καὶ πᾶς",
        "7:4 συν σοι] μετα σου (bis) | πας] παν B παντα A"
      )
    ).toEqual([
      "2-3  substitution unattributed",
      "6-7  substitution unattributed",
      "9 B substitution ok",
      "9 A substitution ok",
    ]);
    expect(kinds("ἐν ταύτῃ διαθήκην", "11:2 ταυτη]+τη διαθηκη | om διαθηκην A")).toEqual([
      "2 A addition ok",
      "3 A omission ok",
    ]);
    // a missing stroke before a new lemma (2 Kgdms 18:18)
    expect(kinds("στήλην στήλην ὅτι", "18:18 στηλην 2°] στηλωσιν A οτι] pr ως A")).toEqual([
      "2 A substitution ok",
      "3 A addition ok",
    ]);
  });
  it("splits a stroke set close on one side, not one inside a word after its capital (num 26:13, 26:42; 3 Kgdms 4:10-11)", () => {
    expect(clean("26:13 {Ζαραεί} Ζαραι F|{Σαουλεί} Σαουλι F").lines[0].notes).toHaveLength(2);
    expect(clean("26:42 Ιαχειραν] Αχιανει F |Ιαχειρανει] Αχιραϊ A").lines[0].notes).toHaveLength(2);
    expect(
      clean("4:10-11 Εσωθ] Εσδ εν A|ραβωθ αυτου A").lines[0].notes[0].readings[0].words
    ).toEqual(["Εσδ", "εν", "A|ραβωθ", "αυτου"]);
  });
  it("counts the Latin multiplicatives and items with brackets or bis in them", () => {
    const v = "ο ο και και και δε δε δε δε δε δε δε";
    expect(kinds(v, "1:5 δε] om A (septies)")).toHaveLength(7);
    expect(kinds({ "1:5": v, "1:38": "ο x" }, "1:5 ο] οι A (bis: item 38)")).toHaveLength(3);
    expect(kinds({ "1:5": v, "1:7": "και και και" }, "1:5 και] om A (ter : item 7)")).toEqual([
      "3 A omission ok",
      "4 A omission ok",
      "5 A omission ok",
      " A omission ambiguous",
    ]);
    expect(
      rows(
        { "1:5": "Αδωνειας", "1:9": "Αδωνειου", "1:11": "Αδωνειας", "1:13": "Αδωνειας Αδωνειας" },
        "1:5 Αδωνειας] Αδωνιας A (item 9 [pro Αδωνειου], 11, 13 bis)"
      ).map((r) => `${r[1]} ${r[7]}`)
    ).toEqual(["1:5 1", "1:9 1", "1:11 1", "1:13 1", "1:13 2"]);
    expect(clean("1:5 αυτος] αυτου A (item infra ubique)").lines[0].notes).toHaveLength(1);
    expect(kinds("ἐπ᾽ αὐτὴν x ἐπ᾽ αὐτὴν", "35:14 επ αυτην] επ αυτης 𝐷 (bis ?)")).toHaveLength(2);
  });
  it("matches an item's lemma whose ending changes at the other verse, and a lemma in lettered verses (4 Kgdms 1:8, 1 Kgdms 2:10)", () => {
    expect(
      rows(
        { "1:8": "Ἠλειοὺ τὸν Θεσβείτην", "1:3": "Ἠλειοὺ τὸν Θεσβείτης" },
        "1:8 {Θεσβείτην} Θεσβειτην A (item 3)"
      ).map((r) => `${r[1]} ${r[8]} ${r[14]}`)
    ).toEqual(["1:8 Θεσβείτην ok", "1:3 Θεσβείτης ok"]);
    expect(
      rows(
        { "2:10": "κύριος ἀσθενῆ", "2:10a": "ποιήσει τὸν ἰσχυρόν", "2:10b": "καὶ δώσει ἰσχὺν" },
        "2:10 ισχυν] ισχυι A"
      ).map((r) => `${r[8]} ${r[14]}`)
    ).toEqual(["ἰσχὺν ok"]);
  });
  it("reads vel forte, a letter for a letter, an insertion inside a word (3 Kgdms; 2 Chr 4:10, 4:17, 7:6)", () => {
    expect(kinds("Ιαλ", "3:7 Ιαλ (vel forte Ιαα) B*] Ιοδ vel forte Ιολ B? Ιολ A")).toEqual([
      "1 B* agrees ok",
      "1 B? substitution ok",
      "1 A substitution ok",
    ]);
    expect(kinds("Σεχχωθ", "4:17 Σεχχωθ] pro χ 2° ω B* ᵛⁱᵈ (χ B¹) Σοκχωθ A")).toEqual([
      "1 B* ᵛⁱᵈ substitution ok",
      "1 B¹ agrees ok",
      "1 A substitution ok",
    ]);
    expect(kinds("οἱ Λευεῖται", "7:6 Λευειται] Δ pro Λ B* ᵛⁱᵈ Λευιται A")).toEqual([
      "2 B* ᵛⁱᵈ substitution ok",
      "2 A substitution ok",
    ]);
    expect(
      clean("4:10 μετρων] inter με et τρων ins τρων κ′ χειλιαδας A").lines[0].notes[0].readings[0]
    ).toMatchObject({
      words: ["τρων", "κ′", "χειλιαδας"],
      marks: ["inter", "με", "et", "τρων", "ins"],
    });
  });
  it("reads a manuscript breaking off, Latin remarks and erasures as remarks (2 Kgdms, 2 Chr, 4 Kgdms)", () => {
    expect(kinds("τὴν Γαλααδεῖτιν", "2:9 {τὴν Γαλααδεῖτιν} την Γα| B")).toEqual([
      "1-2 B remark ok",
    ]);
    expect(kinds("2:11 x", "2:11-14 retractavit Aᵇ")).toEqual([" Aᵇ remark no-lemma"]);
    const v = "καὶ το αὐτῆς ἀνδρῶν Μωηλ ἐκ Μεσημα";
    for (const n of [
      "5:6 και 1°] sign veluti apicem in α inferius prae se fert Bᵃ?",
      "2:2 ανδρων] seq ras 2 linearum in A",
      "10:11 το] ο 1° “vid aliq passum esse” in B",
      "10:24 το] nonnulla perier in A",
      "11:14 το] πορευθωμων A* (ω 2° improb A?)",
      "2:55 εκ Μεσημα] in εσ corr aliq B? εξ Αιμαθ A",
    ])
      expect(kinds(v, n).some((k) => / remark ok$/u.test(k))).toBe(true);
    expect(kinds("αὐτῆς", "3:3 αυτης] ras των A?ᵛⁱᵈ")).toEqual(["1 A?ᵛⁱᵈ remark ok"]);
    expect(kinds("Μωηλ", "2:29 Μωηλ] Μωδαδ A (δ 2° sup ras Aᵃ)").sort()).toEqual([
      "1 A substitution ok",
      "1 Aᵃ remark ok",
    ]);
  });
  it("takes letters erased that give our text back as agreeing, and an ending as a word (gen 31:44, 33:14; Prov)", () => {
    expect(kinds("σύ", "31:44 συ] σου A* (ο ras A¹?ᵃ?)")).toEqual([
      "1 A* substitution ok",
      "1 A¹? agrees ok",
      "1 Aᵃ? agrees ok",
    ]);
    expect(kinds("προελθάτω", "33:14 προελθατω] προσελθατω A* (σ ras Aᵃ?)")).toEqual([
      "1 A* substitution ok",
      "1 Aᵃ? agrees ok",
    ]);
    expect(kinds("πόλις", "1:1 πολις ℵ* (-λεις ℵᶜ·ᵇ) Q*] πολεις A")).toContain(
      "1 ℵᶜ·ᵇ substitution ok"
    );
    expect(kinds("ὄνομα", "1:1 {ὄνομα} ονοματος A (-μα B)")).toEqual([
      "1 A substitution ok",
      "1 B agrees ok",
    ]);
  });
  it("reads verse orders and whole verses left out, and the Psalms' stichometry (3 Kgdms 7:7-10, 4:20-30, 6:2-5; Ps)", () => {
    expect(kinds("7:7 α", "7:7-10 hunc ord sequitur A: 8, 9, 7, 10")).toEqual([
      " A transposition verse",
    ]);
    expect(kinds("4:20 α", "4:20-30 hunc ord sequitur A: 22—24, 20—21, 25—30")).toEqual([
      " A transposition verse",
    ]);
    expect(kinds("7:38 α", "7:38-50 anteponit A")).toEqual([" A transposition verse"]);
    expect(kinds("6:2 α", "6:2-5 om A")).toEqual([" A omission verse"]);
    expect(kinds("10:5 α", "10:5 om B* (hab Bᵃᵇ ᵐᵍ ⁱⁿᶠ)")).toEqual([
      " B* omission verse",
      " Bᵃᵇ ᵐᵍ ⁱⁿᶠ agrees verse",
    ]);
    expect(kinds("3:9 α", "3:9 — Stich 15 BℵA 7 Rᵃ")).toEqual([
      " B remark verse",
      " ℵ remark verse",
      " A remark verse",
      " Rᵃ remark verse",
    ]);
  });
  it("reads deest and hiat as the witness lacking the text, and a spelling with no siglum in the lemma (Ps)", () => {
    expect(kinds("Ιεμενι", "4:2 Ιεμενι] Ιαμεινι B Ιεμενι A hiat R")).toEqual([
      "1 B substitution ok",
      "1 A agrees ok",
      "1 R remark ok",
    ]);
    expect(kinds("ψαλμός", "1:1 ψαλμος] deest in ℵ")).toEqual(["1 ℵ remark ok"]);
    expect(kinds("ἀποστρέψεις", "4:3 αποστρεψεις BℵU (αποστεψις)] αποστρεψης A")).toEqual([
      "1 B agrees ok",
      "1 ℵ agrees ok",
      "1 A substitution ok",
      "1 U substitution ok",
    ]);
  });
  it("reads a witness's remark inside the lemma (gen 35:2, 34:16, 37:5, 40:11, 41:11)", () => {
    expect(kinds("καθαρίσασθε", "35:2 καθαρισασθε A𝐷 (D ...ισασθε)] καθαρισεσθε E")).toEqual([
      "1 A agrees ok",
      "1 𝐷 agrees ok",
      "1 E substitution ok",
      "1 D agrees ok",
    ]);
    expect(
      rows({ "34:16": "οἰκήσωμεν" }, "34:16 {οἰκήσωμεν} οικησομεν D (...κησομ[εν]) E").map(
        (r) => `${r[9]} ${r[13]}`
      )
    ).toEqual(["D (...κησομ[εν])", "E "]);
    clean("37:5 αυτο AD (sed om 𝐷)] αυτω E* (ο superscr Eᵇ ?)");
    expect(kinds("αὐτό", "37:5 αυτο AD (sed om 𝐷)] αυτω E* (ο superscr Eᵇ ?)")).toContain(
      "1 𝐷 omission ok"
    );
    expect(kinds("τὰς χεῖρας", "40:11 τας χειρας AD (𝐷 sine τας)] την χειρα E")).toContain(
      "1 𝐷 omission ok"
    );
    expect(
      kinds("ἐνύπνιον", "41:11 ενυπνιον 1°] pr εκαστος 𝐷 (ε[κ]ασ[τος] D) + αμφοτεροι E")
    ).toEqual(["1 𝐷 addition ok", "1 D addition ok", "1 E addition ok"]);
  });
  it("reads two witnesses joined by +, a corrector's spelling of an addition, one row for a part spelling (gen 32:24, 36:23, 31:38, 33:15)", () => {
    expect(
      kinds(
        "μετ᾽ αὐτοῦ ἄνθρωπος",
        "32:24 μετ αυτου ανθρωπος] αγγελος μετ αυτου 𝐷+𝐷ˢⁱˡ α̅ν̅ο̅ς̅ μετ αυτου E"
      )
    ).toEqual(["1-3 𝐷 substitution ok", "1-3 𝐷ˢⁱˡ substitution ok", "1-3 E transposition ok"]);
    expect(kinds("Σώφ", "36:23 Σωφ] και Σωφαν 𝐷 (+ 𝐷ˢⁱˡ) Σωρ E")).toEqual([
      "1 𝐷 substitution ok",
      "1 𝐷ˢⁱˡ substitution ok",
      "1 E substitution ok",
    ]);
    expect(kinds("εἴκοσι", "31:38 εικοσι] pr ετι E* (ετη E¹?ᵃ?)")).toEqual([
      "1 E* addition ok",
      "1 E¹? addition ok",
      "1 Eᵃ? addition ok",
    ]);
    expect(
      kinds("αὐτὸς σὺ πορεύῃ", "33:15 αυτος συ πορευη] συ αυτος συμπορευση (-ρευη F) μεθ ημων AF")
    ).toEqual(["1-3 A substitution ok", "1-3 F substitution ok"]);
  });
  it("reads two statements of one witness joined by et, a numeral for a number word, 2ᶜ for 2°, Ϗ (exod 30:10, 30:23, 34:21)", () => {
    expect(
      clean(
        "30:10 επι των κερ.] επι των sup ras et pr και επιθησει Aᵃ"
      ).lines[0].notes[0].readings.map((r) => r.witnesses)
    ).toEqual([["Aᵃ"], ["Aᵃ"]]);
    expect(
      kinds(
        "καὶ καλάμου εὐώδους διακοσίους",
        "30:23 και καλ. ευωδ. διακοσιους] ϗ καλ. ευωδ. σ′ Aᵃ ᵐᵍ"
      )
    ).toEqual(["1-4 Aᵃ ᵐᵍ substitution ok"]);
    // the Three are still refused where nothing makes them a number
    expect(parse("1:1 εν] ενι α′ | εν] εν A\n").problems.join("\n")).toMatch(/α′ is not a Greek/);
    expect(kinds("κατάπαυσις κατάπαυσις", "34:21 καταπαυσις 2ᶜ] καταπαυσεις A")).toEqual([
      "2 A substitution ok",
    ]);
    expect(kinds("τὸν οὐρανόν", "1:1 {οὐρανόν} ουρανιον A")).toEqual(["2 A substitution ok"]);
  });
  it("reads 1 Chronicles' places after readings, a word with its place before its reading, a raised ι", () => {
    expect(kinds("υἱὸς καὶ υἱὸς", "3:22 υιος 2° υιοι A")).toEqual(["3 A substitution ok"]);
    expect(kinds("Αμαρεια x Αμαρεια", "6:7 Αμαρεια] Αμαριαν (1°) Αμαριας (2°) A")).toEqual([
      "1 A substitution ok",
      "3 A substitution ok",
    ]);
    expect(kinds("Ἀσαὴλ ἐκκλῖναι", "2:20 {Ἀσαὴλ ἐκκλῖναι} Ασαηλ εκκλᶥναι A")).toEqual([
      "1-2 A agrees ok",
    ]);
  });
});

describe("the leaf's collated manuscripts (#218, tooling round 7)", () => {
  it("reads the # collated line and flags a siglum the leaf does not collate", () => {
    const f = parseApparatus(`${HEAD}# collated A\n7:6 Λευειται] Λευιται ℵ | ουτος] αυτος A\n`);
    expect(f.problems).toEqual([]);
    expect(f.collated).toBe("A");
    expect(uncollated("2chr", f).join("\n")).toMatch(/line 1 \(7:6\): ℵ is not collated/);
    // B and the text's own manuscript always; correctors of a collated one
    const g = parseApparatus(`${HEAD}# collated DE\n3:1 οφις] ο οφις 𝐷ˢⁱˡ E* Eᵇ A B\n`);
    expect(uncollated("gen", g)).toEqual([]);
    expect(parseApparatus(`${HEAD}# collated Syr\n`).problems.join("")).toMatch(/# collated Syr/);
    expect(parseApparatus(`${HEAD}# collated -\n`).problems).toEqual([]);
  });
  it("lets Tobit's one apparatus cite ℵ, whose text is printed under B's", () => {
    const f = parseApparatus(`${HEAD}# collated A\n1:2 υπερανω B* υπερ ℵ? | Κυδιων A\n`);
    expect(uncollated("tob", f)).toEqual([]);
    expect(uncollated("2chr", f)).toHaveLength(1);
  });
  it("records a siglum Swete misprinted (# misprint), not as a witness (Lev 220, #217)", () => {
    const text = "1:8 στεαρ] στ sup ras Eᵃ | επι τα ξυλα] και τα ξ. A\n";
    const f = parseApparatus(`${HEAD}# collated AF\n# misprint 1:8 Eᵃ\n${text}`);
    expect(f.problems).toEqual([]);
    expect(f.misprints).toEqual([{ ref: "1:8", siglum: "Eᵃ" }]);
    expect(uncollated("lev", f)).toEqual([]);
    expect(uncollated("lev", parseApparatus(`${HEAD}# collated AF\n${text}`))).toHaveLength(1);
    const verses = new Map([["1:8", "καὶ τὸ στέαρ ἐπὶ τὰ ξύλα"]]);
    const { rows } = apparatusRows("lev", [[220, f]], verses);
    expect(rows.map((r) => [r[7], r[9], r[14]])).toEqual([
      ["3", "Eᵃ", "misprint"],
      ["4-6", "A", "ok"],
    ]);
    // a siglum the line does not cite is refused
    expect(parseApparatus(`${HEAD}# misprint 1:8 Fᵃ\n${text}`).problems.join("")).toMatch(
      /# misprint 1:8 Fᵃ: no verse line 1:8 cites Fᵃ/
    );
  });
  it("without the line, flags ℵ only where Sinaiticus does not survive", () => {
    const f = parse("4:3 Ουριον] Ουρειον ℵ\n");
    expect(uncollated("2chr", f)).toHaveLength(1);
    expect(uncollated("1chr", parse("12:3 Ουριον] Ουρειον ℵ\n"))).toEqual([]);
    expect(uncollated("1chr", parse("4:3 Ουριον] Ουρειον ℵ\n"))).toHaveLength(1);
    expect(uncollated("ps", f)).toEqual([]);
    expect([
      alephIn("2esd", 9009, 9010),
      alephIn("2esd", 8001, 9008),
      alephIn("esth", 1, 2),
    ]).toEqual([true, false, true]);
  });
  it("reads the margin siglum from Tesseract's English OCR", () => {
    expect(
      ["AF", "| AF", "RAF", "SAQ", "DE", "Ak", "Syr", "", "q", "RAR"].map((s) => marginSiglum(s))
    ).toEqual(["AF", "AF", "ℵAF", "ℵAQ", "DE", "AF", null, null, null, "ℵAR"]);
  });
  it("maps δ and Δ to ℵ only where the leaf collates it; a δ before a word is a verse 5", () => {
    expect(normalizeOcr("4 Ουριον] Ουρειον δ | 5 και] om Α", { aleph: true }).text).toBe(
      "4 Ουριον] Ουρειον ℵ | 5 και] om A"
    );
    expect(normalizeOcr("4 Ουριον] Ουρειον Δ 1 εν] om Α", { aleph: false }).text).toBe(
      "4 Ουριον] Ουρειον A 1 εν] om A"
    );
    expect(normalizeOcr("4 Ουριον] Ουρειον Α δ Σαμα] Σαμαρ Α", { aleph: true }).text).toBe(
      "4 Ουριον] Ουρειον A 5 Σαμα] Σαμαρ A"
    );
    expect(normalizeOcr("δ1 και] om Α", { aleph: true }).text).toBe("51 και] om A");
    expect(normalizeOcr("Ν 1 και] om Α", { aleph: false }).text).toBe("V 1 και] om A");
  });
  it("leaves roman D or italic 𝐷 for the transcriber, which the parser refuses", () => {
    expect(normalizeOcr("3 του] του 7)", { italicD: true }).text).toBe("3 του] του ⟨D/𝐷⟩");
    expect(parse("3:3 του] του ⟨D/𝐷⟩\n").problems.join("")).toMatch(/read roman D or italic 𝐷/);
  });
});

describe("what wave 7 found (#218, tooling round 8)", () => {
  const rows = (verses: Record<string, string>, line: string, book = "x") =>
    apparatusRows(book, [[1, parse(line + "\n")]], new Map(Object.entries(verses))).rows;
  /** Each row as `matched-words witness kind status`. */
  const kinds = (verses: Record<string, string> | string, line: string, book = "x") =>
    rows(
      typeof verses === "string" ? { [line.split(" ")[0].split(/[-,]/)[0]]: verses } : verses,
      line,
      book
    ).map((r) => `${r[7]} ${r[9]} ${r[10]} ${r[14]}`);
  const clean = (line: string) => {
    const f = parse(line + "\n");
    expect(f.problems).toEqual([]);
    return f;
  };

  it("reads a reading with no witness in a note with its own lemma as unattributed (3 Kgdms 11:5)", () => {
    const line =
      "11:5 Μωαβ (β sup ras Aᵃ seq ras 1 lit)] + εν τω ορει ο επι προσωπον| Ι̅λ̅η̅μ̅ (λ sup ras Aᵃ) | βασιλει αυτων] Μελχο A";
    expect(clean(line).lines[0].notes[0].readings[0]).toMatchObject({
      op: "+",
      unattributed: true,
    });
    expect(kinds("Μωάβ, καὶ τῷ βασιλεῖ αὐτῶν", line)).toEqual([
      "1  addition unattributed",
      "1 Aᵃ agrees ok",
      "4-5 A substitution ok",
    ]);
    // never the next note's sigla, and still refused as the line's last note
    expect(parse("11:5 Μωαβ] + εν τω ορει\n").problems.join("")).toMatch(/no witness/);
  });

  it("reads a sed, postea or mox remark of the witness before (3 Kgdms 12:24b, 1 Chr 22:8, Job 13:24, 20:23)", () => {
    expect(
      kinds("τὴν Σαρειρὰ τὴν", "12:24 {Σαρειρὰ} Αρειρα B* (Σαρ. B¹ ᵃ ᵛⁱᵈ sed σ superscr post α)")
    ).toEqual(["2 B* substitution ok", "2 B¹ agrees ok", "2 Bᵃ ᵛⁱᵈ agrees ok"]);
    expect(
      kinds(
        "πολέμους ἐποίησας·",
        "22:8 εποιησας] επολ pro εποι B* ᵛⁱᵈ (εποι B¹ sed in ι parva ras latet inferius)"
      )
    ).toEqual(["2 B* ᵛⁱᵈ substitution ok", "2 B¹ agrees ok"]);
    expect(kinds("σοι;", "13:24 σοι] σου ℵ* (σοι ℵᶜ·ᵃ postea restit σου) A")).toEqual([
      "1 ℵ* substitution ok",
      "1 A substitution ok",
      "1 ℵᶜ·ᵃ agrees ok",
    ]);
    expect(
      clean("20:23 {εἴ πως} ει πως ει Bℵ* (ει πως ℵᶜ·ᵃ ει 2° postea revoc) και A").lines[0].notes[0]
        .readings[1].marks
    ).toEqual(["ει 2° postea revoc"]);
  });

  it("gives an item list ending a parenthesized group to every reading in it (3 Kgdms 16:5)", () => {
    expect(
      kinds(
        { "16:5": "οὐκ ἰδοὺ ταῦτα", "16:14": "οὐκ ἰδοὺ ταῦτα" },
        "16:5 ουκ (ουχ B* ουκ Bᵃᵇ: item 14) ιδου] ουχι A"
      )
    ).toEqual([
      "1-2 A substitution ok",
      "1 B* substitution ok",
      "1 B* substitution ok",
      "1 Bᵃᵇ agrees ok",
      "1 Bᵃᵇ agrees ok",
    ]);
  });

  it("reads a corrector's history joined by dein, mox or et (4 Kgdms 15:35, Song 3:4, 5:2)", () => {
    expect(
      kinds(
        "ὁ λαὸς ἐθυσίαζεν καὶ ἐθυμία",
        "15:35 {ἐθυσίαζεν καὶ} εθυσιαζεν και bis scr B* (sed sine ζ 1°): ζ superscr dein om εθ. και (1°) Bᵃᵛⁱᵈ"
      )
    ).toEqual(["3-4 B* remark ok", "3-4 Bᵃᵛⁱᵈ agrees ok", "3-4 Bᵃᵛⁱᵈ agrees ok"]);
    expect(
      kinds(
        "ἐκράτησα αὐτὸν",
        "3:4 εκρατησα] pr ευρουσα τον νυμφιον ειπεν: mox in txt pr ευρουσα αυτον ℵ | αυτον] αυτην A"
      )
    ).toEqual(["1 ℵ addition ok", "1 ℵ addition ok", "2 A substitution ok"]);
    expect(
      kinds("Ἄνοιξόν μοι", "5:2 ανοιξον] pr η νυμφη ταδε ℵ* (unc incl et pr ο νυμφιος ℵ¹)")
    ).toEqual(["1 ℵ* addition ok", "1 ℵ¹ remark ok", "1 ℵ¹ addition ok"]);
    // `hab pr ...`: the witnesses have it (2 Esd 16:17)
    expect(kinds("καὶ αἱ Τωβία", "16:17 om αι Bℵ* (hab pr αι ℵᶜ·ᵃ [superscr] A)")).toEqual([
      "2 B omission ok",
      "2 ℵ* omission ok",
      "2 ℵᶜ·ᵃ agrees ok",
      "2 A agrees ok",
    ]);
  });

  it("reads a gap before om, Cod Sin-Petr, a ] misprinted for ) (1 Chr 11:18, 11:22, 12:40)", () => {
    expect(
      kinds(
        "καὶ διέρρηξαν οἱ τρεῖς τὴν πύλῃ,",
        "11:18 {καὶ διέρρηξαν ... πύλῃ} και διερρηξαν...πυλη om ℵ* (hab ϗ διερρηξαν οι γ την πυλη ℵᵃ ᵐᵍ ˢᵘᵖ)"
      )
    ).toEqual(["1-6 ℵ* omission ok", "1-6 ℵᵃ ᵐᵍ ˢᵘᵖ substitution ok"]);
    expect(
      kinds(
        "Βαναιὰ ὑπὲρ Καβασαήλ·",
        "11:22 υπερ] hactenus Cod Sin-Petr | Καβασαηλ] Βασαηλ ℵᵛⁱᵈ (certe sic inc Cod Frid-Aug)"
      )
    ).toEqual(["2  remark unattributed", "3 ℵᵛⁱᵈ substitution ok"]);
    expect(
      kinds("τῶν ἡμιόνων καὶ ἐπὶ", "12:40 om των ημιονων και επι A* (hab sup ras et in mg Aᵃ]")
    ).toEqual(["1-4 A* omission ok", "1-4 Aᵃ agrees ok"]);
    // (but a `]` with more of the note after it still ends a lemma, 1 Chr 7:7)
    expect(clean("7:7 Ουρει (Ουρι A,] pr και A").lines[0].notes[0].lemma[0]).toBe("Ουρει");
  });

  it("gives a remark of lacking, resuming or illegible text to its witness alone, places after usque (Eccl, Job, Ps)", () => {
    expect(kinds("ἐμπίπλαται", "4:8 {ἐμπίπλαται} ενπιπλαται A de C non liq")).toEqual([
      "1 A substitution ok",
      "1 C remark ok",
    ]);
    expect(
      kinds("αὐτοῦ x αὐτοῦ x αὐτοῦ", "1:1 om αυτου 3° ℵᶜ·ᵃR cett desunt in U usque XX 14")
    ).toEqual(["5 ℵᶜ·ᵃ omission ok", "5 R omission ok", "5 U remark ok"]);
    expect(kinds("τῷ λαῷ", "18:12 τω λαω] quae seq in A vix possunt legi usque 19")).toEqual([
      "1-2 A remark ok",
    ]);
    expect(kinds("εἰ", "18:13 ει] ιδου A quae seq perobscura sunt in A usque 19 inc")).toEqual([
      "1 A substitution ok",
      "1 A remark ok",
    ]);
    expect(
      kinds("εἰ", "5:27 om ει Bᵃᵇℵ*A (hab ℵᶜ·ᵃC): in C pl extersa sunt vel abscissa usque XI 2")
    ).toEqual([
      "1 Bᵃᵇ omission ok",
      "1 ℵ* omission ok",
      "1 A omission ok",
      "1 ℵᶜ·ᵃ agrees ok",
      "1 C agrees ok",
      "1 C remark ok",
    ]);
    expect(kinds("κρίσεως", "13:11 κρισεως] retractavit usque ad XVI 21 Aᵇ")).toEqual([
      "1 Aᵇ remark ok",
    ]);
    expect(
      kinds("ἀνθρώπῳ", "3:19 ανθρωπω] ανθρωπου ℵᶜ·ᵃ: in C superest tantum ανθρ̅ (sic)")
    ).toEqual(["1 ℵᶜ·ᵃ substitution ok", "1 C remark ok"]);
    expect(
      kinds({ "34:1": "x" }, "34:1-2 omnia perier in U ab αδ[ικουντας] usque ||[εκχεον]")
    ).toEqual([" U remark verse"]);
    expect(
      kinds("Βαιθσαμύς", "28:18 Βαιθσαμυς] + εν οικω κ̅υ̅ B (cf. 21 : om A) | την] om A").slice(0, 2)
    ).toEqual(["1 B addition ok", "1 A agrees ok"]);
    expect(kinds("νεφέλη", "22:14 νεφελη] νεφη ℵ post νεφ cett absciss sunt in C")).toEqual([
      "1 ℵ substitution ok",
      "1 C remark ok",
    ]);
    expect(kinds("ἀποθάνῃς,", "18:4 {ἀποθάνῃς} αποθανης in C vel periit vel ut vid deest")).toEqual(
      ["1 C remark ok"]
    );
    expect(
      kinds("ἥρπασεν,", "20:19 ηρπασεν] .πασεν C ras 1 lit ante π et superscr ε vel σ C?)")
    ).toEqual(["1 C remark ok", "1 C? remark ok"]);
  });

  it("reads a correction of a letter as a remark, not a reading of the word", () => {
    const k = (line: string) => kinds("καὶ", line).slice(1);
    expect(k("1:1 και] κα ℵ* (om ω ℵ¹)")).toEqual(["1 ℵ¹ remark ok"]);
    expect(k("1:1 και] κα C (om ο 1° C*)")).toEqual(["1 C* remark ok"]);
    expect(k("1:1 και] κα A (Σ A¹)")).toEqual(["1 A¹ remark ok"]);
    expect(k("1:1 και] κα A ο 2° A¹")).toEqual(["1 A¹ remark ok"]);
    expect(k("1:1 και] κα ℵ (seq ras 6 fere litt in ℵ)")).toEqual(["1 ℵ remark ok"]);
    // `inter lineas`, written between the lines, marks the reading after it (Sir 30:14)
    expect(kinds("καὶ", "1:1 {καὶ} inter lineas pr tit περι B")).toEqual(["1 B addition ok"]);
    // a count of two digits before `fere litt` is a count, not a siglum (Sir 18:22)
    expect(k("1:1 και] κα ℵ (seq ras 16 fere litt in ℵ)")).toEqual(["1 ℵ remark ok"]);
    expect(kinds("καὶ", "1:1 και] post τους ins υ A*")).toEqual(["1 A* remark ok"]);
    expect(kinds("καὶ", "1:1 και] pr ras 1 lit A")).toEqual(["1 A remark ok"]);
    expect(kinds("καὶ", "1:1 και] pro ζ 2° al lit coep B*")).toEqual(["1 B* remark ok"]);
    expect(kinds("καὶ", "1:1 και] sub υ latet ... B")).toEqual(["1 B remark ok"]);
    // a word of the lemma left out is still an omission
    expect(kinds("ὁ λαὸς", "1:1 om ο A")).toEqual(["1 A omission ok"]);
  });

  it("gives each hand of a superscript printed apart its own row", () => {
    expect(
      clean(
        "1:1 και] κα B¹ ? ᵃ? ℵ¹ ᶜ·ᵃ Aᵃ? ᵇ? ℵᶜ·ᵃ ᵉᵗ ᶜ·ᶜ B* ᵉᵗ ᵇ ᵛⁱᵈ Bℵᵃ? ᶜ·ᵇ?A ℵᶜ·ᵃ, ᶜ·ᵇ ᵐᵍ ⁱⁿᶠ Bᵃᵇ ᵐᵍ F*?¹?"
      ).lines[0].notes[0].readings[0].witnesses
    ).toEqual([
      "B¹?",
      "Bᵃ?",
      "ℵ¹",
      "ℵᶜ·ᵃ",
      "Aᵃ?",
      "Aᵇ?",
      "ℵᶜ·ᵃ",
      "ℵᶜ·ᶜ",
      "B*",
      "Bᵇ ᵛⁱᵈ",
      "B",
      "ℵᵃ?",
      "ℵᶜ·ᵇ?",
      "A",
      "ℵᶜ·ᵃ",
      "ℵᶜ·ᵇ ᵐᵍ ⁱⁿᶠ",
      "Bᵃᵇ ᵐᵍ",
      "F*?",
      "F¹?",
    ]);
  });

  it("compares a reading printed with accents with them, and a bar for a final ν (2 Kgdms 23:4, 23:13)", () => {
    expect(kinds("οὐ", "23:4 {οὐ} οὗ Bᵇ")).toEqual(["1 Bᵇ substitution ok"]);
    expect(kinds("οὗ", "23:4 {οὗ} οὗ Bᵇ")).toEqual(["1 Bᵇ agrees ok"]);
    expect(kinds("Ἰησοῦς", "20:25 Ιησους] Ισους A")).toEqual(["1 A substitution ok"]);
    expect(kinds("Καδὼν", "23:13 Καδων (Καδω̄ B* Κασω̄ [σ superscr] Bᵃᵇ)] Κασωαρ A")).toEqual([
      "1 A substitution ok",
      "1 B* agrees ok",
      "1 Bᵃᵇ substitution ok",
    ]);
  });

  it("reads a number Swete prints twice against the printing on the note's leaf (2 Kgdms 23:31, Job 2:9)", () => {
    const page = (lines: string[]) =>
      parsePage(`# s leaf 1 (printed page 1)\n${lines.join("\n")}\n`);
    const own: [number, ReturnType<typeof parsePage>][] = [
      [697, page(["{C23}{29}Ἐσθαὶ {31!}Ἀσβὼθ ὁ Βαρδιαμείτης,"])],
      [698, page(["{39}Οὐρείας· {30!}Ἁδαοὶ {31!!}Γαδαβιὴλ υἱὸς"])],
    ];
    const { rows: vs, starts } = ownVerses(own);
    expect(vs.map(([r]) => r)).toEqual(["23:29", "23:31", "23:39", "23:30", "23:31#2"]);
    expect(starts.get("23:31")).toEqual([697, 698]);
    const leaf = (n: number, line: string): [number, ApparatusFile] => [n, parse(line + "\n")];
    const { rows: rs } = apparatusRows(
      "2kgdms",
      [leaf(697, "23:31 Βαρδιαμειτης] Βαρωμειτης A"), leaf(698, "23:31 υιος] υιοι A")],
      new Map(vs),
      null,
      starts
    );
    expect(rs.map((r) => `${r[2]} ${r[8]} ${r[14]}`)).toEqual([
      "697 Βαρδιαμείτης, ok",
      "698 υἱὸς ok",
    ]);
  });

  it("marks a word division, reads Q's οι ο′, endings and abbreviation strokes (1 Kgdms, Hos, Job)", () => {
    expect(
      rows({ "1:1": "Ἐφράιμ" }, "1:1 {Ἐφράιμ} Εφρα|ιμ B*").map((r) => `${r[10]} ${r[13]}`)
    ).toEqual(["agrees division"]);
    expect(clean("4:14 ο συνιων] οι ο′ ου σ. Qᵐᵍ").lines[0].notes[0].readings[0]).toMatchObject({
      words: ["ου", "σ."],
      marks: ["οι ο′"],
    });
    expect(kinds("ῥήματι", "6:5 ρηματι] ρημασιν AQ* (οι ο′ Qᵐᵍ)")).toEqual([
      "1 A substitution ok",
      "1 Q* substitution ok",
      "1 Qᵐᵍ remark ok",
    ]);
    expect(kinds("φυλάσσεις", "10:14 {φυλάσσεις} φυλαξεις ℵ* (-σσεις ℵᶜ·ᵃ) A")).toEqual([
      "1 ℵ* substitution ok",
      "1 A substitution ok",
      "1 ℵᶜ·ᵃ agrees ok",
    ]);
    expect(kinds("ἀποστραφῆναι", "15:22 {ἀποστραφῆναι} αποστροφηναι ℵ* (-στραφ. ℵᶜ·ᵃ)")).toEqual([
      "1 ℵ* substitution ok",
      "1 ℵᶜ·ᵃ agrees ok",
    ]);
    expect(kinds("ἐστιν", "1:1 {ἐστιν} εστ͵ A")).toEqual(["1 A agrees ok"]);
    expect(kinds("πεντήκοντα", "1:1 πεντ·] ν A")).toEqual(["1 A substitution ok"]);
    expect(kinds("οὐδὲ x οὐδὲ x οὐδὲ x οὐδὲ", "1:7 ουδε quater] ουτε A")).toHaveLength(4);
  });

  it("reads the Psalms' stichometry after the last note as a note of its own, its counts never sigla", () => {
    const f = parseApparatus(
      `${HEAD}# collated ℵARU\n32:22 σε] σοι A — Stich 44 BA 42 ℵ 41 R | \nsubscr Stich 735 B 257 ℵ 667 A\n`.replace(
        " | \n",
        "\n"
      )
    );
    expect(f.problems).toEqual([]);
    expect(uncollated("ps", f)).toEqual([]);
    expect(f.lines[0].notes[1].readings.map((r) => [r.words, r.witnesses])).toEqual([
      [["44"], ["B", "A"]],
      [["42"], ["ℵ"]],
      [["41"], ["R"]],
    ]);
    expect(
      clean("13:7 σε] σοι A — Stich 24 Bℵ 14 A* (17 Aᵃ) 26 R").lines[0].notes[1].readings.map(
        (r) => r.witnesses
      )
    ).toEqual([["B", "ℵ"], ["A*"], ["Aᵃ"], ["R"]]);
    expect(kinds("σέ.", "32:22 σε] σοι A — Stich 44 BA").map((r) => r.replace(/^ /u, ""))).toEqual([
      "1 A substitution ok",
      "B remark verse",
      "A remark verse",
    ]);
  });

  it("reads Joel's ending inside a group, a verse after post, evan in C (Joel 2:16-18, Job)", () => {
    expect(
      kinds(
        "κατάρξαι αὐτῶν",
        "2:17 καταρξαι αυτων] καταξε αυτους ℵ* (καταρξε (-ξαι ℵᶜ·ᵇ) αυτων ℵᶜ·ᵃ, ᶜ·ᵇ)"
      )
    ).toEqual(["1-2 ℵ* substitution ok", "1-2 ℵᶜ·ᵃ substitution ok", "1-2 ℵᶜ·ᵇ agrees ok"]);
    expect(kinds({ "2:18": "x" }, "2:18 post 18 dist B")).toEqual([" B remark verse"]);
    // a chapter after `exc` is a place, not the sigla I and X (1 Esd 8:1)
    expect(
      kinds({ "8:1": "Ἔσρας" }, "8:1 {Ἔσρας} Εζρας A (Εζρ ubique exc IX 1)").filter((k) =>
        / [IX]\b/u.test(k)
      )
    ).toEqual([]);
    expect(kinds("ἐξελθάτω", "2:16 {ἐξελθάτω} εξελθετω ℵ* (-θατω ℵᶜ·ᵃ postea -θετω) Qᵃ")).toEqual([
      "1 ℵ* substitution ok",
      "1 Qᵃ substitution ok",
      "1 ℵᶜ·ᵃ agrees ok",
    ]);
    expect(kinds("λέγει δὲ", "1:1 λεγει] ειπεν A evan in C | δε] om C")).toEqual([
      "1 A substitution ok",
      "1 C remark ok",
      "2 C omission ok",
    ]);
  });

  it("keeps the band on the page (job 582: X0 -15)", () => {
    const line = (y: number, ...ws: [number, number, string][]): OcrLine => [
      y,
      y + 50,
      ws.map(([x0, x1, t]) => [x0, y, x1, y + 50, t]),
    ];
    const band = apparatusBand(
      [line(2600, [20, 1900, "2 θυγατηρ ΒΑ"]), line(2655, [3, 1970, "notes"])],
      [[200, 2550, 10, 1940]]
    );
    expect(band?.[2]).toBe(0);
  });

  it("reads the Twelve's and Job's and the Psalms' later finds", () => {
    // a stroke set close after a siglum, then a space, separates (Job 33:26)
    expect(
      kinds(
        "εὐξάμενος δὲ καὶ δεκτὰ",
        "33:26 ευξαμενος δε] ευξαμενος ℵ* ευξετε A| και δεκτα] δεκτα ℵᶜ·ᵃ"
      )
    ).toEqual(["1-2 ℵ* substitution ok", "1-2 A substitution ok", "3-4 ℵᶜ·ᵃ substitution ok"]);
    expect(kinds("ὑποίσω.", "31:23 υποισω] οιποισω ℵA (in C σω tantum superest)")).toEqual([
      "1 ℵ substitution ok",
      "1 A substitution ok",
      "1 C remark ok",
    ]);
    expect(
      kinds("ἀνταποκρινόμενος ῥήματα ὑμῶν.", "32:12 om ανταποκρινομενος . . . υμων ℵ* (hab ℵᶜ·ᵃ)")
    ).toEqual(["1-3 ℵ* omission ok", "1-3 ℵᶜ·ᵃ agrees ok"]);
    expect(kinds("ἐὰν x ἐὰν", "1:4 om εαν 2° ℵAQ* (hab Qᵃ om ανα ut vid)")).toEqual([
      "3 ℵ omission ok",
      "3 A omission ok",
      "3 Q* omission ok",
      "3 Qᵃ agrees ok",
    ]);
    expect(kinds("μου x μου.", "16:19 μου 2°] cett om ℵ* usque XVII 12 (hab ℵᶜ·ᵃ ᵐᵍ ⁱⁿᶠ)")).toEqual(
      ["3 ℵ* omission ok", "3 ℵᶜ·ᵃ ᵐᵍ ⁱⁿᶠ agrees ok"]
    );
    expect(kinds("Χαλδαίους,", "1:6 Χαλδαιους (-δεους ℵ) + τους μαχητας AQ")).toEqual([
      "1 A addition ok",
      "1 Q addition ok",
      "1 ℵ substitution ok",
    ]);
    expect(kinds("πρόσωπόν", "2:2 προσωπον] pr το Q* (improb το Qᵃ)")).toEqual([
      "1 Q* addition ok",
      "1 Qᵃ remark ok",
    ]);
    expect(
      kinds(
        "καὶ οὐχ ὑπῆρξεν, καὶ παρακαλοῦντα, καὶ οὐχ εὗρον.",
        "68:21 και ουχ υπηρξεν...ουχ ευρον] και ουχ υπηρχεν και παρακαλουντας (ita et R) και ουχ ευρον ℵᶜ·ᵃ"
      )
    ).toEqual(["1-8 ℵᶜ·ᵃ substitution ok", "1-8 R substitution ok"]);
    expect(kinds("ἠσυνθέτηκα.", "72:15 ησυνθετηκα] ησυνθετηκας R* (ras penitus Rᵃ)")).toEqual([
      "1 R* substitution ok",
      "1 Rᵃ remark ok",
    ]);
    expect(
      clean(
        "67:36 οσιοις] αγιοις ℵ — Stich 84 B 80 ℵ (de R non liq)"
      ).lines[0].notes[1].readings.at(-1)
    ).toMatchObject({ witnesses: ["R"], marks: ["Stich", "de", "non", "liq"] });
    expect(
      clean("3:15 βασιλευσει ℵᶜ·ᵃ ⁽ᵛⁱᵈ⁾,ᶜ·ᵇA] βασιλευει ℵ*").lines[0].notes[0].lemmaWitnesses
    ).toEqual(["ℵᶜ·ᵃ ⁽ᵛⁱᵈ⁾", "ℵᶜ·ᵇ", "A"]);
  });

  it("reads a Greek-capital siglum set close to a colon or stroke, a place after item (Zech 8:2, 8:10)", () => {
    const f = clean(
      "8:2 {Παντοκράτωρ} παντοκρατων ℵ*: item 6 (1°) | {Σειὼν} Σιων BᵇℵAQᵃΓ: item 3 | {ὑπάρξει} υπαρχει AQΓ| και] om A"
    );
    expect(f.lines[0].notes.map((n) => n.readings[0].witnesses)).toEqual([
      ["ℵ*"],
      ["Bᵇ", "ℵ", "A", "Qᵃ", "Γ"],
      ["A", "Q", "Γ"],
      ["A"],
    ]);
  });

  it.each([
    ["αυτης ℵᶜ·ᵃ, ᶜ·ᵇ αυτων A", [["ℵᶜ·ᵃ", "ℵᶜ·ᵇ"], ["A"]]],
    ["αυτης ℵᶜ·ᵃ,ᶜ·ᵇ αυτων A", [["ℵᶜ·ᵃ", "ℵᶜ·ᵇ"], ["A"]]],
    ["αυτης ℵᶜ·ᵃ, ᶜ·ᵇ", [["ℵᶜ·ᵃ", "ℵᶜ·ᵇ"]]],
    ["αυτης ℵᵃ, ᶜ·ᵃ ⁽ᵛⁱᵈ⁾", [["ℵᵃ", "ℵᶜ·ᵃ ⁽ᵛⁱᵈ⁾"]]],
    ["αυτης ℵ¹, ᶜ·ᵃ ⁽ᵛⁱᵈ⁾", [["ℵ¹", "ℵᶜ·ᵃ ⁽ᵛⁱᵈ⁾"]]],
    ["αυτης ℵᶜ·ᵃ ⁽ᵛⁱᵈ⁾,ᶜ·ᵇA", [["ℵᶜ·ᵃ ⁽ᵛⁱᵈ⁾", "ℵᶜ·ᵇ", "A"]]],
    ["αυτης ℵᶜ·ᵃ, ᶜ·ᵇ ᵐᵍ ⁱⁿᶠ A", [["ℵᶜ·ᵃ", "ℵᶜ·ᵇ ᵐᵍ ⁱⁿᶠ", "A"]]],
    ["αυτης ℵᶜ·ᵃ? ᶜ·ᵇ?", [["ℵᶜ·ᵃ?", "ℵᶜ·ᵇ?"]]],
    ["αυτης ℵᶜ,ᵃ ᵐᵍ", [["ℵᶜ,ᵃ ᵐᵍ"]]],
  ])("reads the two-corrector family: %s", (reading, want) => {
    expect(
      clean(`1:10 αυτου] ${reading}`).lines[0].notes[0].readings.map((r) => r.witnesses)
    ).toEqual(want);
  });

  it("reads a raised point set close before a siglum, and Zechariah's corrector narratives", () => {
    expect(kinds("εἰ", "8:19 ει] ει·ℵ*")).toEqual(["1 ℵ* punctuation ok"]);
    expect(
      kinds("ψυχή", "11:8 ψυχη] χειρ ℵ* (χειρ. ℵᶜ·ᵇ sed vult etiam ψυχαι)").map(
        (r) => r.split(" ")[1]
      )
    ).toEqual(["ℵ*", "ℵᶜ·ᵇ"]);
    expect(
      clean("13:3 συμποδιουσιν] -δισουσιν ℵ* (-δισουσιν ℵᶜ·ᵇ: postea rursus -διουσιν)").lines[0]
        .notes[0].readings[1].marks
    ).toEqual([": postea rursus -διουσιν"]);
  });
});

describe("what wave 8 found (#218, tooling round 9)", () => {
  const rows = (verse: string, line: string, book = "x") =>
    apparatusRows(
      book,
      [[1, parse(line + "\n")]],
      new Map([[line.split(" ")[0].split(/[-,]/)[0], verse]])
    ).rows.map((r) => `${r[7]} ${r[9]} ${r[10]} ${r[13]} ${r[14]}`);
  const clean = (line: string) => {
    const f = parse(line + "\n");
    expect(f.problems).toEqual([]);
    return f;
  };
  /** The witnesses of a line's notes, in order. */
  const witnesses = (line: string) =>
    clean(line).lines[0].notes.flatMap((n) => n.readings.flatMap((r) => r.witnesses));

  it("reads restored letters in brackets inside a lemma (Isa 8:9, 29:11), and still refuses a bracketed note", () => {
    const verse =
      "γνῶτε ἔθνη καὶ ἡττᾶσθε, ἐπακούσατε ἕως ἐπ᾽ ἐσχάτου τῆς γῆς, ἰσχυκότες ἡττᾶσθε· ἐὰν γὰρ πάλιν ἰσχύσητε, πάλιν ἡττηθήσεσθε.";
    expect(rows(verse, "8:9 [επακου]σατε...παλιν 1°] pr obelos Bᵃ (non inst Bᵇ)")).toEqual([
      "5-15 Bᵃ addition obelos ok",
      "5-15 Bᵇ remark non inst ok",
    ]);
    expect(
      rows(
        "τοῦ ἐσφραγισμένου, ὃ ἂν δῶσιν αὐτὸ ἀνθρώπῳ ἐπισταμένῳ γράμματα",
        "29:11 [εσφραγισ]μενου...επισταμε[νω]] pr obelos Bᵃ"
      )
    ).toEqual(["2-8 Bᵃ addition obelos ok"]);
    expect(parse("1:1 [om A]\n").problems.join()).toMatch(/a bracketed note/);
  });

  it("reads `tit pr ...` with no lemma as a title's prefix (Isa 23:1)", () => {
    const r = clean("23:1 tit pr ορασις ιδ′ Qᵐᵍ").lines[0].notes[0].readings;
    expect(r).toEqual([{ op: "pr", words: ["ορασις", "ιδ′"], witnesses: ["Qᵐᵍ"], marks: ["tit"] }]);
  });

  it("reads our word printed again with no ] before a parenthesis as the lemma (Isa 11:2, 33:19, Ps 111:4)", () => {
    expect(rows("εὐσεβείας·", "11:2 {εὐσεβείας} ευσεβειας (-βιας ℵ)")).toEqual([
      "1 ℵ substitution  ok",
    ]);
    expect(
      rows("ἐξανέτειλεν ἐν", "111:4 {ἐξανέτειλεν} εξανετειλεν (seq ras 4 litt [τοις ut vid] in A)")
    ).toEqual(["1 A remark seq ras 4 litt [τοις ut vid] in ok"]);
    // (a word that is not the lemma is still a reading with no witness)
    expect(parse("11:2 {εὐσεβείας} ασεβειας (-βιας ℵ)\n").problems.join()).toMatch(/no witness/);
  });

  it("reads `οι γ′ στιχοι` as a numeral, not the Three (Isa 3:24), but keeps `οι γ′` a citation", () => {
    clean("3:24 {σάκκον} σακκοι ℵ* (adnot οι γ′ στιχοι οι υποκειμενοι ουκ εκειντο Qᵐᵍ)");
    expect(parse("3:24 x] οι γ′ σακκον Qᵐᵍ\n").problems.join()).toMatch(
      /γ′ is not a Greek manuscript/
    );
  });

  it("splits hands at a comma and space, never inside a raised parenthesis (Isa 28:8, 40:18, 41:7, 15:9)", () => {
    expect(witnesses("28:8 om αυτη γαρ η βουλη ℵ* (hab ℵ¹, ᵃ ⁽ᵛᵉˡ ᵃ·ᵇ⁾, ᶜ·ᵇ)")).toEqual([
      "ℵ*",
      "ℵ¹",
      "ℵᵃ ⁽ᵛᵉˡ ᵃ·ᵇ⁾",
      "ℵᶜ·ᵇ",
    ]);
    expect(witnesses("40:18 ωμοιωσατε 2°] ομοιωσατε ℵᶜ·ᵃ, ᵉᵗ ᶜ·ᵇ ⁽ᵛⁱᵈ⁾")).toEqual([
      "ℵᶜ·ᵃ",
      "ℵᶜ·ᵇ ⁽ᵛⁱᵈ⁾",
    ]);
    expect(witnesses("41:7 {Ἴσχυσεν} ισχυσν ℵ* (-σεν ℵᵃ·ᶜ, ᶜ)")).toEqual(["ℵ*", "ℵᵃ·ᶜ", "ℵᶜ"]);
    expect(witnesses("6:8 x] αποστις ℵ* αποστειλω ϗ ℵᶜ·ᵃ ⁽ᵛⁱᵈ⁾, ᶜ·ᵇ")).toEqual([
      "ℵ*",
      "ℵᶜ·ᵃ ⁽ᵛⁱᵈ⁾",
      "ℵᶜ·ᵇ",
    ]);
    expect(witnesses("15:9 Αραβας] pr Αριη′ ℵ* (improb ℵ¹ᶠᵒʳᵗ, ᶜ·ᵃ, ᶜ·ᵇ)")).toEqual([
      "ℵ*",
      "ℵ¹ᶠᵒʳᵗ",
      "ℵᶜ·ᵃ",
      "ℵᶜ·ᵇ",
    ]);
  });

  it("keeps raised Latin words in the siglum of the hand they qualify, never a hand (Isa, Jer)", () => {
    const one = (w: string) => witnesses(`1:1 {φόβον} βον ℵ* (φοβον ${w})`).slice(1);
    for (const w of [
      "ℵⁱᵃᵐ ᵃⁿᵗᵉ ᶜ·ᵃ",
      "ℵⁱᵃᵐ ¹ ⁽ᵛⁱᵈ⁾",
      "ℵⁱᵃᵐ ¹",
      "ℵᵃⁿᵗᵉ ᶜ·ᵃ",
      "ℵˢᵃˡᵗ ᶜ·ᵃ",
      "ℵᶜ·ᵃ ᵉᵗ ᵃⁿᵗᵉᵃ",
      "ℵ* ᶜᵒᵐᵐ",
      "ℵᶜ·ᵇ ᶜᵒᵐᵐ",
      "ℵᵛⁱˣ ᵃⁿᵗᵉ ᶜ",
    ])
      expect(one(w)).toEqual([w]);
    // two hands still two
    expect(one("ℵᶜ·ᵃ ᵉᵗ ᶜ·ᶜ")).toEqual(["ℵᶜ·ᵃ", "ℵᶜ·ᶜ"]);
    expect(one("ℵ¹ ᶜ·ᵃ")).toEqual(["ℵ¹", "ℵᶜ·ᵃ"]);
  });

  it("reads sigla with `+` set close after them (Isa 32:14, 37:37)", () => {
    expect(witnesses("32:14 {ἐπαύλεις} επαυλις ℵ* QΓ+ποιμνιων Γ")).toEqual(["ℵ*", "Q", "Γ", "Γ"]);
    const r = clean("37:37 {ἀποστραφεὶς} αποστραφεις απηλθεν ℵAQ+ ※ και απεστρεψε̄ Qᵐᵍ").lines[0]
      .notes[0].readings;
    expect(r.map((x) => [x.op, x.witnesses.join("")])).toEqual([
      ["", "ℵAQ"],
      ["+", "Qᵐᵍ"],
    ]);
  });

  it("reads `(? R)` as a doubtful remark on R, never agreement (Ps 118:103)", () => {
    expect(rows("γλυκέα", "118:103 {γλυκέα} γλυκια A(? R)")).toEqual([
      "1 A substitution  ok",
      "1 R remark ? ok",
    ]);
  });

  it("takes ℵ as the text's manuscript where B is lacking, Ps 105:27 to 137:6", () => {
    const f = parse("# collated AR\n120:1 x] y ℵ A | z] w B\n");
    expect(uncollated("ps", f).join("\n")).toMatch(/B is lacking at ps 120:1/);
    expect(uncollated("ps", f).join("\n")).not.toMatch(/ℵ is not collated/);
    expect(uncollated("ps", parse("# collated AR\n104:1 x] y ℵ\n"))).toHaveLength(1);
  });
});

describe("Swete's `[ ` for the stroke (#218, tooling round 9)", () => {
  it("reads `[` and a space as a stroke between notes (Isa 58:3, 57:13)", () => {
    const f = parse(
      "58:3 {εἶδες} ιδες ℵ [ ουκ εγνως] ου προσεσχες A\n57:13 x] y B* [ ανεμος λημψεται ℵAQ\n"
    );
    expect(f.problems).toEqual([]);
    expect(f.lines[0].notes.map((n) => n.lemma)).toEqual([["εἶδες"], ["ουκ", "εγνως"]]);
    expect(f.lines[1].notes[1].readings[0]).toMatchObject({
      op: "",
      words: ["ανεμος", "λημψεται"],
    });
  });
});

describe("a count after the word it counts (#218, tooling round 9)", () => {
  it("reads `ιδιογραφος α′` beside another numeral as a numeral (Ps subscr), α′ heading a reading as Aquila", () => {
    const f = parse("subscr ψαλμοι ρν′ και ιδιογραφος α′ A\n");
    expect(f.problems).toEqual([]);
    expect(f.lines[0].notes[0].readings[0].witnesses).toEqual(["A"]);
    expect(parse("1:1 x] α′ ψαλμοι ρν′ A\n").problems.join()).toMatch(
      /α′ is not a Greek manuscript/
    );
  });
});

describe("the last few leaves (#218, tooling round 10)", () => {
  const rows = (verse: string, line: string) =>
    apparatusRows(
      "x",
      [[1, parse(line + "\n")]],
      new Map([[line.split(" ")[0].split(/[-,]/)[0], verse]])
    ).rows.map((r) => `${r[7]} ${r[9]} ${r[10]} ${r[11]} ${r[12]} ${r[13]} ${r[14]}`.trim());
  const clean = (line: string) => {
    const f = parse(line + "\n");
    expect(f.problems).toEqual([]);
    return f;
  };

  it("reads `tit om ...` with no lemma as what a witness omits of the title (Jer 21:1)", () => {
    expect(clean("21:1 tit om παρα Κυριου Q").lines[0].notes[0]).toEqual({
      lemma: [],
      ours: false,
      lemmaWitnesses: [],
      readings: [{ op: "om", words: ["παρα", "Κυριου"], witnesses: ["Q"], marks: ["tit"] }],
    });
  });

  it("gives an ending set close to `*` and raised Latin the `*` siglum before it (Isa 40:28)", () => {
    expect(rows("πεινάσει", "40:28 πεινασει] πιναση ℵ*ᵗˣᵗ (-σι* ᶜᵒᵐᵐ -σει ℵᶜ·ᵇ)")).toEqual([
      "1 ℵ*ᵗˣᵗ substitution  πιναση  ok",
      "1 ℵ* ᶜᵒᵐᵐ substitution  -σι  ok",
      "1 ℵᶜ·ᵇ agrees  -σει  ok",
    ]);
    // with no such siglum before, no manuscript is supplied
    expect(
      parse("1:1 x] (-σι* ᶜᵒᵐᵐ -σει ℵᶜ·ᵇ)\n").lines[0].notes[0].readings.flatMap((r) => r.witnesses)
    ).toEqual(["ℵᶜ·ᵇ"]);
  });

  it("reads `(de Q* φ tantum superest)` as Q*'s remark (Isa 51:7)", () => {
    expect(rows("φαυλισμῷ", "51:7 {φαυλισμῷ} φαυλισμω Qᵃ (de Q* φ tantum superest)")).toEqual([
      "1 Qᵃ agrees  φαυλισμω  ok",
      "1 Q* remark  φ de tantum superest ok",
    ]);
  });

  it("reads `: ς rurs ras` after a hand as that hand's remark (Isa 51:22, 52:4)", () => {
    expect(rows("οὕτως", "51:22 {οὕτως} ουτω ℵ* (-τως ℵᶜ·ᵃ: ς rurs ras)")).toEqual([
      "1 ℵ* substitution  ουτω  ok",
      "1 ℵᶜ·ᵃ agrees  -τως : ς rurs ras ok",
    ]);
  });

  it("gives a bare reading to the one witness of a letter-correction after it (Jer 8:17)", () => {
    expect(rows("ἐπᾷσαι,", "8:17 επασαι] επιλησαι A* επιλαλησαι (λα superscr A¹)")).toEqual([
      "1 A* substitution  επιλησαι  ok",
      "1 A¹ substitution  επιλαλησαι (λα superscr) ok",
    ]);
    // not when a witness follows to own it
    expect(rows("ἐπᾷσαι,", "8:17 επασαι] επιλαλησαι (λα superscr A¹) Q")).toEqual([
      "1 Q substitution  επιλαλησαι  ok",
      "1 A¹ remark  λα superscr ok",
    ]);
  });

  it("reads `om X (hab W)` with no omitting witness as unattributed, W agreeing (Jer 16:10)", () => {
    expect(rows("Κύριος", "16:10 om Κυριος (hab ℵᶜ·ᵃ⁽?⁾ ⁽ᵐᵍ⁾)")).toEqual([
      "1  omission om Κυριος  unattributed",
      "1 ℵᶜ·ᵃ⁽?⁾ ⁽ᵐᵍ⁾ agrees   hab ok",
    ]);
    // an omission with no witness and none restoring it is still refused
    expect(parse("16:10 om Κυριος\n").problems.join()).toMatch(/no witness/);
  });

  it("reads `εν Ακ.` before a siglum as a witness's spelling, `Ακ.` heading a reading as Aquila (Jer 30:4)", () => {
    expect(
      clean("30:4 εν τοις π. Ενακειμ (εν Ακ. Bᵇ)] om Εν. ℵ*").lines[0].notes[0].readings.at(-1)
    ).toMatchObject({ words: ["εν", "Ακ."], witnesses: ["Bᵇ"] });
    expect(parse("1:1 x] Ακ. αυτου F\n").problems.join()).toMatch(/Ακ\. is not a Greek manuscript/);
  });

  it("reads Daniel's sign and `(om 87)` as 87 lacking the sign (Dan 3:15, 3:42)", () => {
    expect(rows("τῇ χρυσῇ", "3:15 {τῇ χρυσῇ} ÷ (om 87) τη χρυση 87ᵛⁱᵈ")).toEqual([
      "1-2 87ᵛⁱᵈ agrees  τη χρυση (om ÷) ok",
    ]);
    expect(rows("ἔλεος", "3:42 {ἔλεος} ※ (om 87) ελεος 87")).toEqual([
      "1 87 agrees  ελεος (om ※) ok",
    ]);
  });

  it("reads 87's sign placed partway into a reading as a mark, one row (Dan 2:5, 2:18)", () => {
    expect(
      rows(
        "Ὁ λόγος ἀπ᾽ ἐμοῦ ἀπέστη·",
        "2:5 {ὁ λόγος ἀπ᾽ ἐμοῦ ἀπέστη} ※ ο λογος απ εμου (※ 87) απεστη 87"
      )
    ).toEqual(["1-5 87 agrees  ο λογος απ εμου απεστη ※ (※ 87) ok"]);
    expect(
      rows(
        "καὶ τιμωρίαν ζητῆσαι",
        "2:18 {καὶ τιμωρίαν ζητῆσαι} ÷ και τιμωριαν (superscr ÷ 87) ζητησαι 87"
      )
    ).toEqual(["1-3 87 agrees  και τιμωριαν ζητησαι ÷ (superscr ÷ 87) ok"]);
  });

  it("reads a Greek capital written over an erasure as a letter, not a siglum (Jer 41:16)", () => {
    expect(rows("Γαβαών,", "48:16 Γαβαων] Γ sup ras B? (prius Ψ)")).toEqual([
      "1 B? agrees  Γ sup ras (prius Ψ) ok",
    ]);
    expect(clean("1:1 x] Γ rescr A").lines[0].notes[0].readings[0].witnesses).toEqual(["A"]);
  });

  it("reads a point set close before the stroke after a siglum as two notes (Jer 51:8)", () => {
    expect(
      clean("51:8 om εν A.| om πασιν Q").lines[0].notes.map((n) => n.readings[0].witnesses)
    ).toEqual([["A"], ["Q"]]);
  });

  it("reads `N bis,` inside an item list as verses, never sigla (Ezek 46:5)", () => {
    const f = parse("# collated AQ\n46:5 μαναα] μαννα A: item 7, 11, 14 bis, 15, 20\n");
    expect(f.problems).toEqual([]);
    expect(f.lines[0].notes[0].readings.flatMap((r) => r.witnesses)).toEqual(["A"]);
  });

  it("reads the Psalms of Solomon's primed numerals as numbers and a colon after lower-case sigla (Ps Sol)", () => {
    const pssol = (line: string) => parseApparatus(HEAD + line + "\n", { lowerSigla: true });
    expect(pssol("inscr α′ om r").problems).toEqual([]);
    const f = pssol("8:1 η′ clrᶜᵒʳʳ] ζ′ hpv θ′ r*\n8:3 {εἶπα} ειπον chlmpv: item 7");
    expect(f.problems).toEqual([]);
    expect(f.lines[0].notes[0].readings.map((r) => [r.words, r.witnesses])).toEqual([
      [["ζ′"], ["h", "p", "v"]],
      [["θ′"], ["r*"]],
    ]);
    expect(f.lines[1].notes[0].readings[0].witnesses).toEqual(["c", "h", "l", "m", "p", "v"]);
    // elsewhere the Three are still refused
    expect(parse("1:1 x] α′ om B\n").problems.join()).toMatch(/α′ is not a Greek manuscript/);
  });

  it("reads the last note of several with no siglum as unattributed, never borrowing (Ezek 22:26, 33:24)", () => {
    expect(
      rows("ἐβεβηλούμην", "22:26 x] y A | εβεβηλουμην] τα σαββατα μου εβεβηλουν").slice(-1)
    ).toEqual(["1  substitution  τα σαββατα μου εβεβηλουν  unattributed"]);
    const f = clean("33:24 τας ηρημωμενας (τας ηρημωμεν sup ras Aᵃ)] | om εσμεν Qᵃ");
    expect(f.lines[0].notes.map((n) => n.readings.flatMap((r) => r.witnesses))).toEqual([
      ["Aᵃ"],
      ["Qᵃ"],
    ]);
  });

  it("reads a verse number after seqq as a verse, never a siglum (1 Macc 10:57)", () => {
    const f = parse(HEAD + "10:57 ετους...εκατοστου cum seqq (58) coniung ℵ\n");
    expect(f.problems).toEqual([]);
    expect(f.lines[0].notes.flatMap((n) => n.readings.flatMap((r) => r.witnesses))).toEqual(["ℵ"]);
  });

  it("reads a primed letter in the Maccabees as a numeral, never the Three (1 Macc inscr)", () => {
    const line = HEAD + "inscr Μακκαβαιων α′ ℵAV\n";
    expect(parseApparatus(line, parseOpts("1macc")).problems).toEqual([]);
    expect(parseApparatus(line).problems.join()).toMatch(/α′ is not a Greek manuscript/);
  });

  it("reads a last note with a supplied lemma and no siglum as unattributed (4 Macc 13:22)", () => {
    const f = parse("# collated ℵV\n13:22 {α} β ℵ | {γ} δ\n");
    expect(f.problems).toEqual([]);
    expect(f.lines[0].notes[1].unattributed).toBe(true);
    // a line of that note alone is still refused
    expect(parse("# collated ℵV\n13:22 {γ} δ\n").problems.join()).toMatch(/no witness: δ/);
  });

  it("gives `bis` in an item list to its number only (Ezek 44:10)", () => {
    const f = parse("44:10 {λήμψονται} ληψονται BᵇQᵃ: item 13, 22 bis\n");
    const verses = new Map([
      ["44:10", "καὶ λήμψονται"],
      ["44:13", "λήμψονται"],
      ["44:22", "λήμψονται λήμψονται"],
    ]);
    expect(
      apparatusRows("x", [[1, f]], verses).rows.map((r) => `${r[1]} ${r[7]} ${r[9]} ${r[14]}`)
    ).toEqual([
      "44:10 2 Bᵇ ok",
      "44:10 2 Qᵃ ok",
      "44:13 1 Bᵇ ok",
      "44:13 1 Qᵃ ok",
      "44:22 1 Bᵇ ok",
      "44:22 2 Bᵇ ok",
      "44:22 1 Qᵃ ok",
      "44:22 2 Qᵃ ok",
    ]);
  });

  it("reads `in notis` after the edition's siglum as its remark (Dan 3:47)", () => {
    expect(rows("διεχεῖτο", "3:47 {διεχεῖτο} δεηχειτο 87ᵉᵈ διηχ. in notis")).toEqual([
      "1 87ᵉᵈ substitution  δεηχειτο διηχ. in notis ok",
    ]);
  });
});

describe("tooling round 11 (#218)", () => {
  const rows = (verse: string, line: string, book = "x") =>
    apparatusRows(
      book,
      [[1, parseApparatus(HEAD + line + "\n", { lowerSigla: book === "pssol" })]],
      new Map([[line.split(" ")[0].split(/[-,]/)[0], verse]])
    ).rows.map((r) =>
      `${r[5]} | ${r[7]} ${r[9]} ${r[10]} ${r[11]} ${r[12]} ${r[13]} ${r[14]}`.trim()
    );
  const pssol = (line: string) => parseApparatus(HEAD + line + "\n", { lowerSigla: true });

  it("reads `codd`, all the manuscripts, as a witness the leaf collates (Ps Sol 18:4)", () => {
    const f = pssol("# collated chilmpv\n18:4 {υἱοὺς} υιον codd");
    expect(f.problems).toEqual([]);
    expect(f.lines[0].notes[0].readings[0].witnesses).toEqual(["codd"]);
    expect(uncollated("pssol", f)).toEqual([]);
  });

  it("reads a word with a stroke after it, then a siglum, as a reading (Ezek 44:15, 41:7)", () => {
    expect(rows("ἐφύλαξαντο", "44:15 εφυλαξαντο] εφυλαξᾱ| Q")).toEqual([
      "εφυλαξαντο | 1 Q substitution  εφυλαξᾱ|  ok",
    ]);
    expect(
      rows(
        "τῶν πλευρῶν κατὰ τὸ πρόσθεμα",
        "41:7 των πλευρων...προσθεμα] κατα το προσθεμα των πλευρω| Q"
      )
    ).toEqual(["των πλευρων ... προσθεμα | 1-5 Q substitution  κατα το προσθεμα των πλευρω|  ok"]);
    // a manuscript breaking off inside the lemma's word is still a remark
    expect(rows("τὴν Γαβαὼν", "2:13 την Γαβαων] την Γα| B")).toEqual([
      "την Γαβαων | 1-2 B remark  την Γα|  ok",
    ]);
  });

  it("reads `+` set close after lower-case sigla (Ps Sol 10:1)", () => {
    const f = pssol("10:1 {τῷ Σαλωμών} τω Σαλομων chilpv+ψαλμος ι′ i");
    expect(f.problems).toEqual([]);
    expect(f.lines[0].notes[0].readings.map((r) => [r.op, r.words, r.witnesses])).toEqual([
      ["", ["τω", "Σαλομων"], ["c", "h", "i", "l", "p", "v"]],
      ["+", ["ψαλμος", "ι′"], ["i"]],
    ]);
  });

  it("reads `(?Γ)` set close as a doubtful row of Γ (Ezek 39:7)", () => {
    expect(rows("ἐν", "39:7 om εν A (?Γ)")).toEqual([
      "εν | 1 A omission om εν  ok",
      "εν | 1 Γ remark   ? ok",
    ]);
  });

  it("lets the lemma's capital decide between κύριος and Κύριος (Ezek 23:46, 14:6)", () => {
    const verse = "τάδε λέγει κύριος Κύριος";
    expect(rows(verse, "23:46 κυριος] αδωναι A")).toEqual([
      "κυριος | 3 A substitution  αδωναι  ok",
    ]);
    expect(rows(verse, "14:6 Κυριος] + ο θ̅ς̅ A")).toEqual(["Κυριος | 4 A addition + ο θ̅ς̅  ok"]);
    // a capital that starts a speech says nothing (Judg 18:6)
    expect(rows("εἶπεν Πορεύεσθε ἐν ᾗ πορεύεσθε", "18:6 πορευεσθε] + και A")).toEqual([
      "πορευεσθε |  A addition + και  ambiguous",
    ]);
  });

  it("reads `(deest tit in m)` as a remark on the whole title (Ps Sol 2:1, 5:1)", () => {
    expect(
      rows("Ψαλμὸς τῷ Σαλωμών", "2:1 {Σαλωμὼν} Σαλομων hilpv deest tit in m", "pssol")
    ).toEqual([
      "{Σαλωμὼν} | 3 h substitution  Σαλομων  ok",
      "{Σαλωμὼν} | 3 i substitution  Σαλομων  ok",
      "{Σαλωμὼν} | 3 l substitution  Σαλομων  ok",
      "{Σαλωμὼν} | 3 p substitution  Σαλομων  ok",
      "{Σαλωμὼν} | 3 v substitution  Σαλομων  ok",
      "|  m remark   deest tit in title",
    ]);
    expect(
      rows("Ψαλμὸς τῷ Σαλωμών", "5:1 {Σαλωμών} Σαλομων hpv (deest tit in m)", "pssol").at(-1)
    ).toBe("|  m remark   deest tit in title");
  });

  it("splits a hand that superscribes from one that extinguishes again, and gives ※ to the next reading (Jer 30:4)", () => {
    expect(
      rows(
        "ἐν τοῖς πεδίοις Ἐνακείμ",
        "30:4 εν τοις π. Ενακειμ] om Εν. ℵ* superscr σου ℵᶜ·ᵃ rurs extinx ℵᶜ·ᵇ ※ διερευσε τα παιδια σου Qᵐᵍ"
      ).map((r) => r.split(" | ")[1])
    ).toEqual([
      "1-4 ℵ* omission om Εν.  ok",
      "1-4 ℵᶜ·ᵃ substitution  σου superscr ok",
      "1-4 ℵᶜ·ᵇ remark   rurs extinx ok",
      "1-4 Qᵐᵍ substitution  διερευσε τα παιδια σου ※ ok",
    ]);
  });
});

describe("words in a note the collated check took for sigla (#217)", () => {
  const collated = (sigla: string, line: string, book: string) =>
    uncollated(book, parseApparatus(`${HEAD}# collated ${sigla}\n${line}\n`));
  it("reads verse numbers after `vv.` as verses (Num 35:4)", () => {
    expect(
      collated("AF", "35:4 δωσετε] δωσεται A (ita infra vv. 7, 8, 13, 14 bis)", "num")
    ).toEqual([]);
  });
  it("reads a capital before `vestigia` as a letter (1 Chr 8:36)", () => {
    expect(collated("A", "8:36 Μαισα] sup M vestigia appar ras et litur in B", "1chr")).toEqual([]);
  });
  it("reads a Greek capital after an article in a lemma as a name, and matches it (Ps 29:1)", () => {
    expect(collated("ℵARTU", "29:1 του Δ ] τω Δ. ℵA Δ. RU", "ps")).toEqual([]);
    expect(matchLemma(["του", "Δ"], words("τοῦ οἴκου, τοῦ Δαυείδ."))).toEqual({
      spans: [[3, 4]],
    });
  });
  it("takes an italic margin siglum for its manuscript (Gen 117, `D𝐸F`)", () => {
    expect(collated("D𝐸F", "42:38 {ἂν} εαν 𝐸F", "gen")).toEqual([]);
  });
});

describe("lemmas that did not match our text (#217)", () => {
  const rowsOf = (line: string, verses: [string, string][]) =>
    apparatusRows("deut", [[1, parse(line + "\n")]], new Map(verses)).rows.map((r) => [
      r[1],
      r[7],
      r[9],
      r[10],
      r[14],
    ]);
  it("joins two lemma words our text writes as one", () => {
    expect(matchLemma(words("ουκ ετι"), words("μέχρι ἑσπέρας οὐκέτι εἰσίν"))).toEqual({
      spans: [[3, 3]],
    });
  });
  it("reads a gap printed as spaced points, and after an occurrence", () => {
    expect(
      rowsOf("72:17 om εισελθω . . συνω R", [["72:17", "ἕως εἰσέλθω εἰς τὸ ἁγιαστήριον, καὶ συνῶ"]])
    ).toEqual([["72:17", "2-7", "R", "omission", "ok"]]);
    const v = "ἀργύριον συντιμήσεως, ἀνὴρ ἀργύριον λαβὼν συντιμήσεως, πᾶν";
    expect(rowsOf("12:4 συντιμησεως 1°.. συντ. 2°] ανηρ A", [["12:4", v]])[0][1]).toBe("2-6");
  });
  it("finds an occurrence inside the lemma at any end, not the nearest only", () => {
    const v = "Ἰσραήλ, ἐπάκουσόν μου, Κύριε, ἐπάκουσόν μου σήμερον";
    expect(matchLemma(words("επακουσον 1° ... μου 2°"), words(v))).toEqual({ spans: [[2, 6]] });
  });
  it("reads the lemma with a spelling printed inside it that is our text", () => {
    expect(
      rowsOf("12:3 κατασκεψατε B* (κατασκαψ. Bᵃᵇ)] κατασκαψετε F", [
        ["12:3", "καὶ κατασκάψατε τοὺς βωμοὺς"],
      ])
    ).toEqual([
      ["12:3", "2", "B*", "substitution", "ok"],
      ["12:3", "2", "F", "substitution", "ok"],
      ["12:3", "2", "Bᵃᵇ", "agrees", "ok"],
    ]);
    // an ending
    expect(
      rowsOf("17:8 παιδια B* (-δεια A)] pr η A", [["17:8", "μισθὸς χαρίτων παιδεία τοῖς"]])
    ).toEqual([
      ["17:8", "3", "B*", "substitution", "ok"],
      ["17:8", "3", "A", "addition", "ok"],
      ["17:8", "3", "A", "agrees", "ok"],
    ]);
  });
  it("takes the places our text has where a reading's bis or (2°) asks for more", () => {
    const v = "ἐκάλεσας καιρόν, ἐγένοντο ὅμοιοι ἐμοί.";
    expect(rowsOf("1:21 ομοιοι εμοι] οιμμοι οιμμοι A (οιμοι bis Qᵃ)", [["1:21", v]])).toEqual([
      ["1:21", "4-5", "A", "substitution", "ok"],
      ["1:21", "4-5", "Qᵃ", "substitution", "ok"],
    ]);
    // never where the lemma names its occurrence
    expect(
      rowsOf("16:18 ενεπυρισεν 2°] ενεπυρισαν A", [["16:18", "καὶ ἐνεπύρισεν ὁ βασιλεὺς"]])[0][4]
    ).toBe("unmatched");
  });
  it("drops a supplied lemma's occurrence at a verse named by item", () => {
    const f = parse("10:2 {χερουβείν 2°} χερουβειμ (2°) Q: item 3\n");
    const verses = new Map([
      ["10:2", "ἀνὰ μέσον τῶν χερουβείν, καὶ ἐκ μέσου τῶν χερουβεὶν"],
      ["10:3", "καὶ τὰ χερουβεὶν εἱστήκει"],
    ]);
    expect(apparatusRows("ezek", [[1, f]], verses).rows.map((r) => [r[1], r[7], r[14]])).toEqual([
      ["10:2", "9", "ok"],
      ["10:3", "3", "ok"],
    ]);
  });
});

describe("the Odes (#66)", () => {
  const rows = (line: string, verses: [string, string][]) =>
    apparatusRows(
      "odes",
      [[1, parseApparatus(HEAD + line + "\n", { numerals: true })]],
      new Map(verses)
    ).rows.map((r) => `${r[1]} ${r[7]} ${r[9]} ${r[10]} ${r[12]} ${r[13]} ${r[14]}`.trim());

  it("reads a head group of the witnesses' own numbers as their remark, not the lemma", () => {
    expect(rows("7:1 (η′ T) Εζεκιου] + του βασιλεως T", [["7:1", "Προσευχὴ Ἑζεκίου."]])).toEqual([
      "7:1 2 T remark  η′ ok",
      "7:1 2 T addition του βασιλεως  ok",
    ]);
    expect(
      rows("10:1 ([η′] R ια′ T) υ. των πατερων] υ. των τριων παιδων T", [
        ["10:1", "Ὕμνος τῶν πατέρων ἡμῶν."],
      ])
    ).toEqual([
      "10:1 1-3 R remark  [η′] ok",
      "10:1 1-3 T remark  ια′ ok",
      "10:1 1-3 T substitution υ. των τριων παιδων  ok",
    ]);
    // after our {lemma}, and θ′ is a numeral here, never Theodotion
    expect(
      rows("8:1 {Μαννασσή} (θ′ T) Μανασση T + υιου Εζεκιου T", [["8:1", "Προσευχὴ Μαννασσή."]])
    ).toEqual([
      "8:1 2 T remark  θ′ ok",
      "8:1 2 T substitution Μανασση  ok",
      "8:1 2 T addition υιου Εζεκιου  ok",
    ]);
    // elsewhere θ′ is still the Three
    expect(parse("8:1 {Μαννασσή} (θ′ T) Μανασση T\n").problems).toHaveLength(1);
  });

  it("reads a chapter and verse after `a`, a verse after `(ut vid),`, and `pos`", () => {
    const f = parseApparatus(
      HEAD +
        "10:57 pr ιβ′ c tit υμνος a IX 1 repetito T\n10:77 {ὑπερυψοῦτε} υπερυψουτω R: item 84 (ut vid), 85\n",
      { numerals: true }
    );
    expect(f.lines.map((l) => l.notes[0].readings.flatMap((r) => r.witnesses))).toEqual([
      ["T"],
      ["R"],
    ]);
    expect(rows("10:55 ante 54 pos T", [["10:55", "εὐλογητὸς εἶ"]])).toEqual([
      "10:55  T transposition  ante 54 pos verse",
    ]);
    expect(rows("10:58 om R: 58, 59 suum ordinem servant in T", [["10:58", "εὐλογεῖτε"]])).toEqual([
      "10:58  R omission  : 58, 59 verse",
      "10:58  T agrees  suum ordinem servant in verse",
    ]);
  });
});
