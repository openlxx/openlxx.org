// The apparatus format (#218): parsing a leaf's notes, matching lemmas to our
// verse text, the rows, and the OCR measure.

import { describe, expect, it } from "vitest";
import {
  apparatusRows,
  comparable,
  editDistance,
  matchLemma,
  parseApparatus,
} from "./swete-apparatus.js";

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
    expect(rows.map((r) => [r[1], r[6], r[7], r[8], r[9], r[13]])).toEqual([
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
