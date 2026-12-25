// Witness readings (#217): the rows loaded into gsb.sqlite and the report of
// where B stands alone.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROWS_HEADER } from "./swete-apparatus.js";
import {
  type ApparatusRow,
  B_ALONE,
  bAlone,
  bAloneReport,
  runningTexts,
  firstHand,
  inScope,
  readApparatusRows,
  resolveReading,
  spellingKey,
  UNRESOLVED,
  unresolvedReport,
  witnessValues,
  wordSpan,
} from "./witnesses.js";

/** A rows-file row from its fields in `ROWS_HEADER` order. */
const row = (line: string): ApparatusRow =>
  Object.fromEntries(ROWS_HEADER.split("\t").map((c, i) => [c, line.split("|")[i] ?? ""]));

// book|ref|leaf|line|note|lemma|common|words|matched|witness|kind|op|reading|marks|status
const note = (witness: string, kind: string, reading = "x", n = "1") =>
  row(
    `ruth|1:1|570|1|${n}|λ|1:1|3|λόγος|${witness}|${kind}|${kind === "omission" ? "om" : ""}|${reading}||ok`
  );

describe("wordSpan", () => {
  it("reads one word, a span, and a span into another verse", () => {
    expect(wordSpan("5")).toEqual([5, null, 5]);
    expect(wordSpan("3-5")).toEqual([3, null, 5]);
    expect(wordSpan("16-1:7#2")).toEqual([16, "1:7", 2]);
    expect(wordSpan("1-4:17aa#7")).toEqual([1, "4:17aa", 7]);
    expect(wordSpan("")).toBeNull();
  });
});

describe("readApparatusRows", () => {
  it("leaves out the readings flagged as an interpreter's unless asked for them (#220)", () => {
    const dir = mkdtempSync(join(tmpdir(), "gsb-rows-"));
    try {
      const path = join(dir, "rows.tsv");
      const line = (witness: string, status: string) =>
        ["gen", "8:11", "82", "1", "1", "λ", "8:11", "3", "λ", witness, "addition", "pr", "x", ""]
          .concat(status)
          .join("\t");
      writeFileSync(
        path,
        [ROWS_HEADER, line("83", "interpreter"), line("15", "ok"), ""].join("\n")
      );
      expect(readApparatusRows(path).map((r) => r.witness)).toEqual(["15"]);
      expect(readApparatusRows(path, true).map((r) => r.witness)).toEqual(["83", "15"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("witnessValues", () => {
  it("gives the verse refs, the span and the manuscript", () => {
    const r = row("gen|1:6-7|33|3|1|{ὕδατος}|1:6|16-1:7#2|ὕδατος|Aᵃ|agrees||υδατος|sup ras|ok");
    expect(witnessValues(r)).toEqual([
      "swete",
      "gen",
      "gen.1.6",
      16,
      "gen.1.7",
      2,
      "1:6-7",
      33,
      3,
      1,
      "{ὕδατος}",
      "Aᵃ",
      "A",
      "agrees",
      "",
      "υδατος",
      "υδατος",
      "sup ras",
      "ok",
    ]);
  });
  it("leaves a row on no verse without one", () => {
    const r = row("ruth|subscr|576|9|1||||Ρουθ|B|remark||||title");
    expect(witnessValues(r).slice(2, 6)).toEqual(["", "", "", ""]);
  });
  it("leaves out Psalm 151", () => {
    expect(inScope(row("ps|151:1|435|1|1|λ|151:1|1|λ|A|substitution||x||ok"))).toBe(false);
    expect(inScope(row("ps|150:1|435|1|1|λ|150:1|1|λ|A|substitution||x||ok"))).toBe(true);
  });
});

describe("firstHand", () => {
  it("tells a first hand from a corrector", () => {
    for (const w of ["A", "A*", "A*ᵛⁱᵈ", "A?", "87", "ℵ*", "𝐷"]) expect(firstHand(w)).toBe(true);
    for (const w of ["Aᵃ", "A¹", "Aᵐᵍ", "Bᵃᵇ", "ℵᶜ·ᵃ", "87ᵐᵍ"]) expect(firstHand(w)).toBe(false);
  });
});

describe("spellingKey", () => {
  it("folds itacism, assimilation and final ν", () => {
    expect(spellingKey("ἐγκατέλιπεν")).toBe(spellingKey("ενκατελειπε"));
    expect(spellingKey("Σειὼν")).toBe(spellingKey("Σιων"));
    expect(spellingKey("λόγος")).not.toBe(spellingKey("λογου"));
  });
});

describe("bAlone", () => {
  const margin = new Map([["ruth:570", "AF"]]);
  it("finds B alone where every collated manuscript differs", () => {
    const out = bAlone([note("A", "substitution", "y"), note("F", "omission", "")], margin);
    expect(out).toEqual([
      ["ruth.1.1", "3", "λόγος", "570", "1", "1", "alone", "", "y A | om F", "", "AF", "margin"],
    ]);
  });
  it("does not where a collated manuscript is silent (it reads our text)", () => {
    expect(bAlone([note("A", "substitution")], margin)).toEqual([]);
  });
  it("counts first hands only, and an agreeing first hand stands with B", () => {
    const rows = [note("A", "substitution"), note("F*", "substitution"), note("Fᵃ", "agrees")];
    expect(bAlone(rows, margin)[0][6]).toBe("alone");
    const m = new Map([["ruth:570", "ℵACF"]]);
    const near = bAlone(
      [
        note("A", "substitution"),
        note("C", "substitution"),
        note("F", "substitution"),
        note("ℵ", "agrees"),
      ],
      m
    );
    expect(near[0].slice(6, 8)).toEqual(["nearly alone", "ℵ"]);
  });
  it("skips a note where B's first hand differs from our text", () => {
    const rows = [note("A", "substitution"), note("F", "substitution"), note("B*", "substitution")];
    expect(bAlone(rows, margin)).toEqual([]);
  });
  it("without a margin siglum, takes the manuscripts cited on the leaf", () => {
    const none = new Map([["ruth:570", null]]);
    const rows = [
      note("A", "substitution"),
      note("F", "substitution"),
      note("C", "substitution", "z", "2"),
    ];
    // C is cited on the leaf (note 2) and silent in note 1: it stands with B
    expect(bAlone(rows, none)).toEqual([]);
    expect(bAlone(rows.slice(0, 2), none)[0].slice(10)).toEqual(["AF", "cited"]);
  });
  it("marks a reading that is only our words spelled otherwise", () => {
    const rows = [note("A", "substitution", "λογος"), note("F", "substitution", "λογος")];
    expect(bAlone(rows, margin)[0][9]).toBe("yes");
  });
});

describe("resolveReading", () => {
  it("completes a cut-off word from our word at the lemma", () => {
    expect(resolveReading("το γηρ. μου", "τὸ γῆρας μου")).toBe("το γηρας μου");
    // the witness's own spelling stands, the rest is ours (ει/ι, ν/γ before a velar)
    expect(resolveReading("Λευιτ.", "Λευείτης·")).toBe("Λευιτης");
    expect(resolveReading("συγκλ.", "συνκλύσουσιν")).toBe("συγκλυσουσιν");
    expect(resolveReading("συν|εχ.", "συνεχόμενος")).toBe("συν|εχομενος");
    expect(resolveReading("Ευ. και Αμ.", "Ἀμορραίων καὶ Εὑαίων")).toBe("Ευαιων και Αμορραιων");
  });
  it("completes a name given by its first letter", () => {
    expect(resolveReading("Ζ. εγεννησεν", "Ζάρα ἐγέννησεν")).toBe("Ζαρα εγεννησεν");
  });
  it("puts an ending on our word where its first letter stands once", () => {
    expect(resolveReading("-μενη", "ἐρχομένη")).toBe("ερχομενη");
    expect(resolveReading("-βειμ", "χερουβείν,")).toBe("χερουβειμ");
    expect(resolveReading("-σωμαι", "πορεύσομαι")).toBe("πορευσωμαι");
  });
  it("fills an ellipsis with our words between its ends", () => {
    expect(resolveReading("τις εστιν ... δοξης", "τίς ἐστιν οὗτος ὁ βασιλεὺς τῆς δόξης;")).toBe(
      "τις εστιν ουτος ο βασιλευς της δοξης"
    );
    expect(resolveReading("και Δανιηλ ...Δαρειου", "καὶ Δανιὴλ κατεστάθη Δαρείου·")).toBe(
      "και Δανιηλ κατεσταθη Δαρειου"
    );
  });
  it("gives an unabbreviated reading as printed", () => {
    expect(resolveReading("ειδεν", "ἴδεν")).toBe("ειδεν");
    expect(resolveReading("", "ἴδεν")).toBe("");
  });
  it("leaves what does not resolve unresolved", () => {
    // τ. could be τὸν or τῆς
    expect(resolveReading("τ.", "τὸν οἶκον τῆς")).toBeNull();
    // λ stands twice in ἀποστελλεῖς: ἀποστε-λεις or ἀποστελ-λεις
    expect(resolveReading("-λεις", "ἀποστελλεῖς")).toBeNull();
    // no word of ours begins θ
    expect(resolveReading("θ. το καλυμμα", "ἐπιθήσεις κάλυμμα")).toBeNull();
    // the ends of the ellipsis are not our first and last words
    expect(resolveReading("εστησα ... ποταμους", "ἐπέστησα τοὺς ποταμοὺς")).toBeNull();
    // an ending that is itself cut off
    expect(resolveReading("-ληψ.", "καταλήμψεται")).toBeNull();
    // no words of ours to complete it from
    expect(resolveReading("γηρ.", "")).toBeNull();
  });
});

describe("the committed report", () => {
  it("is what the apparatus rows give (make gsb)", () => {
    expect(readFileSync(B_ALONE, "utf8")).toBe(bAloneReport());
  });
  it("lists the abbreviated readings left unresolved (make gsb)", () => {
    expect(readFileSync(UNRESOLVED, "utf8")).toBe(unresolvedReport());
  });
});

describe("runningTexts (#217)", () => {
  // book|ref|leaf|line|note|lemma|common|words|matched|witness|kind|op|reading|marks|status
  const r = (
    words: string,
    witness: string,
    kind: string,
    op: string,
    reading: string,
    status = "ok"
  ) => row(`ruth|1:1|570|1|1|λ|1:1|${words}|x|${witness}|${kind}|${op}|${reading}||${status}`);
  const verse = {
    ref: "ruth.1.1",
    sweteRef: "1:1",
    words: ["καὶ", "ἐγένετο", "ἐν", "τῷ", "κρίνειν"],
    leaves: [570],
  };
  const margin = new Map([["ruth:570", "AF"]]);
  it("applies each collated manuscript's first-hand readings to our words", () => {
    const rows = [
      r("2", "A", "substitution", "", "εγενηθη"),
      r("3", "A", "addition", "pr", "εν ταις ημεραις"),
      r("1", "Aᵃ", "omission", "om", ""),
      r("5", "F", "omission", "om", ""),
    ];
    expect(runningTexts([verse], rows, margin)).toEqual([
      ["swete", "A", "ruth.1.1", "καὶ εγενηθη εν ταις ημεραις ἐν τῷ κρίνειν", "complete"],
      ["swete", "F", "ruth.1.1", "καὶ ἐγένετο ἐν τῷ", "complete"],
    ]);
  });
  it("gives no text where a reading is abbreviated past completing, or a note isn't placed", () => {
    const abbreviated = [r("2", "A", "substitution", "", "γεν.")];
    expect(runningTexts([verse], abbreviated, margin)[0]).toEqual([
      "swete",
      "A",
      "ruth.1.1",
      null,
      "abbreviated",
    ]);
    const unplaced = [r("", "F", "substitution", "", "y", "unmatched")];
    expect(runningTexts([verse], unplaced, margin)[1].slice(3)).toEqual([null, "unplaced"]);
    const across = [row("ruth|1:1|570|1|1|λ|1:1|5-1:2#1|x|A|omission|om|||ok")];
    expect(runningTexts([verse], across, margin)[0].slice(3)).toEqual([null, "spans"]);
  });
  it("leaves out a verse whose leaves don't all say which manuscripts are collated", () => {
    expect(runningTexts([verse], [], new Map([["ruth:570", null]]))).toEqual([]);
    // and a manuscript collated on only one of its leaves
    const two = { ...verse, leaves: [570, 571] };
    const m = new Map([
      ["ruth:570", "AF"],
      ["ruth:571", "A"],
    ]);
    expect(runningTexts([two], [], m).map((t) => t[1])).toEqual(["A"]);
  });
});
