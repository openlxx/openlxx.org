// Our text (#222): rule 2 leaves out the words a manuscript has under the
// asterisk, by the owner's rulings of 2026-12-25, and records each one.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { asteriskedSpans, bookText } from "./asterisked.js";
import { accentKey, type Accents, type ByHand, dictionary, unsettled } from "./lucianic.js";
import {
  type Decision,
  NOT_ALONE,
  ourText,
  readAccents,
  readDecisions,
  reportOf,
  rule2,
} from "./our-text.js";
import { ROWS_HEADER } from "./swete-apparatus.js";
import type { ApparatusRow } from "./witnesses.js";

// book|ref|leaf|line|note|lemma|common|words|matched|witness|kind|op|reading|marks|status
const row = (line: string): ApparatusRow =>
  Object.fromEntries(ROWS_HEADER.split("\t").map((c, i) => [c, line.split("|")[i] ?? ""]));

const greek = (verses: Readonly<Record<string, string>>) =>
  Object.entries(verses).flatMap(([cv, text]) =>
    text.split(" ").map((w, i) => ({
      ref: `job.${cv.replace(":", ".")}`,
      n: i + 1,
      pre: "",
      word: w.replace(/[·.,;]$/u, ""),
      post: /[·.,;]$/u.exec(w)?.[0] ?? "",
    }))
  );
const words = greek({ "1:1": "καὶ ἦλθεν εἰς οἶκον· καὶ ἰδοὺ", "1:2": "καὶ εἶπεν." });

/** A note: WITNESS has LEMMA, our WORDS of 1:1, under the sign. */
const note = (witness: string, lemma: string, span: string, marks = "habet sub ※") =>
  row(`job|1:1|9|1|1|${lemma}|1:1|${span}|${lemma}|${witness}|agrees|||${marks}|ok`);
const house = (witness: string, marks?: string) => note(witness, "εἰς οἶκον", "3-4", marks);

const formsOf = (ws: typeof words) => dictionary(ws.map((w) => w.word));

const run = (
  hp: readonly ApparatusRow[],
  decisions: readonly Decision[] = [],
  ws = words,
  swete: readonly ApparatusRow[] = []
) => {
  const t = bookText(
    ws.map((w) => ({ cv: w.ref.split(".").slice(1).join(":"), n: w.n, word: w.word }))
  );
  const spans = asteriskedSpans("job", t, { swete, "holmes-parsons": hp });
  const ruled = rule2("job", t, spans, decisions);
  return { ...ourText(ws, ruled.omitted, formsOf(ws)), ruled, t, spans };
};
const verse = (verses: string, n = 1) => verses.split("\n")[n].split("\t")[2];
const outcomes = (r: ReturnType<typeof run>) => r.ruled.outcomes;
const decided = (decision: Decision["decision"], w: string): Decision => ({
  book: "job",
  ref: "1:1",
  words: w,
  decision,
  why: "a reason",
});

describe("rule 2", () => {
  it("leaves out an asterisked span and records its witness and place", () => {
    const r = run([house("248"), house("137")]);
    expect(verse(r.verses)).toBe("καὶ ἦλθεν· καὶ ἰδοὺ");
    expect(r.provenance.split("\n")[3]).toBe(
      "job.1.1\t3\tεἰς\tomitted\tswete\t#222 rule 2\t248, 137\tholmes-parsons:9:1:1"
    );
    expect(r.provenance.split("\n")[1]).toBe("job.1.1\t1\tκαὶ\tkept\tswete\t\t\t");
    expect(outcomes(r)).toEqual(["applied"]);
  });

  it("keeps obelized words, a sign the manuscript lacks, and unclear spans", () => {
    for (const marks of ["sub ÷", "sine asterisco", "※ præmittit V."])
      expect(verse(run([house("248", marks)]).verses)).toContain("εἰς οἶκον·");
    expect(outcomes(run([house("248", "※ præmittit V.")]))).toEqual(["unclear"]);
  });

  it("leaves out words only a manuscript's margin has under the sign", () => {
    const margin = row(
      "job|1:1|9|1|1|εἰς οἶκον|1:1|3-4|εἰς οἶκον|XII|omission|om|εις οικον|printed ∧ (XII. adscript. marg. sub ※)|ok"
    );
    expect(verse(run([margin]).verses)).toBe("καὶ ἦλθεν· καὶ ἰδοὺ");
  });

  it("does not act on the ruling's seven manuscripts alone, only beside another", () => {
    expect([...NOT_ALONE]).toEqual(["22", "23", "36", "48", "96", "231", "238"]);
    const alone = run([house("22"), house("48")]);
    expect([verse(alone.verses), outcomes(alone)]).toEqual([
      "καὶ ἦλθεν εἰς οἶκον· καὶ ἰδοὺ",
      ["excluded"],
    ]);
    expect(outcomes(run([house("22"), house("88")]))).toEqual(["applied"]);
  });

  it("keeps the words another manuscript has under an obelus, not the same one", () => {
    const by = (witness: string) => run([house("88"), house(witness, "sub ÷")]);
    expect([verse(by("IV").verses), outcomes(by("IV"))]).toEqual([
      "καὶ ἦλθεν εἰς οἶκον· καὶ ἰδοὺ",
      ["kept"],
    ]);
    expect(outcomes(by("88"))).toEqual(["applied"]);
  });

  it("holds or keeps the words a decision names, and leaves out the rest of the span", () => {
    const r = run([house("248")], [decided("keep", "3")]);
    expect(verse(r.verses)).toBe("καὶ ἦλθεν εἰς· καὶ ἰδοὺ");
    expect(outcomes(r)).toEqual(["kept, applied"]);
    const held = run([house("248")], [decided("hold", "3-4")]);
    expect(verse(held.verses)).toBe("καὶ ἦλθεν εἰς οἶκον· καὶ ἰδοὺ");
    expect(outcomes(held)).toEqual(["held"]);
  });

  it("leaves a decision to read a manuscript to rule 4", () => {
    expect(outcomes(run([house("248")], [decided("read 54", "1")]))).toEqual(["applied"]);
  });

  it("fails on a decision for words the rule would not leave out", () => {
    expect(() => run([house("248")], [decided("hold", "2-4")])).toThrow(/1:1#2 is not/u);
    expect(() => run([house("22")], [decided("hold", "3-4")])).toThrow(/is not/u);
  });

  it("gives a left-out span's stop to the word before, across verses, but keeps a printed comma", () => {
    const passage = (ref: string) =>
      row(`job|${ref}|9|1|1|Tot. com.|${ref}|1-2||248|substitution||Tot. com.|habet sub ※|ok`);
    const text = (end: string, stop = ".") =>
      run(
        [passage("1:2"), passage("1:3")],
        [],
        greek({
          "1:1": `ἦλθεν οἶκον${end}`,
          "1:2": "καὶ εἶπεν,",
          "1:3": `καὶ ἔστη${stop}`,
          "1:4": "καὶ ἦν",
        })
      ).verses;
    expect(text("")).toBe(
      "chapter\tverse\ttext\n1\t1\tἦλθεν οἶκον.\n1\t2\t\n1\t3\t\n1\t4\tκαὶ ἦν\n"
    );
    expect(verse(text(","))).toBe("ἦλθεν οἶκον,");
    // A question's mark passes over the comma, but not from a span that ends inside a verse.
    expect(verse(text(",", ";"))).toBe("ἦλθεν οἶκον;");
    const inside = greek({ "1:1": "ἦλθεν εἰς, τὸν οἶκον; καὶ ἰδοὺ" });
    expect(verse(run([note("248", "τὸν οἶκον", "3-4")], [], inside).verses)).toBe(
      "ἦλθεν εἰς, καὶ ἰδοὺ"
    );
  });
});

describe("ourText", () => {
  it("ends a sentence whose left-out words run on into the next verse", () => {
    const ws = greek({ "1:1": "εἶπεν τοῖς φίλοις αὐτοῦ.", "1:2": "καὶ εἶπεν Ἰδοὺ" });
    const o = { witness: "87", apparatus: "swete:1:1:1" };
    const omitted = new Map(["1.1#4", "1.2#1"].map((k) => [`job.${k}`, o]));
    const { verses } = ourText(ws, omitted, formsOf(ws));
    expect(verses).toBe("chapter\tverse\ttext\n1\t1\tεἶπεν τοῖς φίλοις.\n1\t2\tεἶπεν Ἰδοὺ\n");
  });

  /** VERSES without the words at GONE (`1.1#3`), with the rows POINTS (`1.1#2`, a point) and ACCENTS (`1.1#2`, a form). */
  const set = (
    verses: Readonly<Record<string, string>>,
    gone: readonly string[],
    points: Readonly<Record<string, string>> = {},
    rows: Readonly<Record<string, string>> = {},
    more: Partial<ByHand> = {}
  ) => {
    const ws = greek(verses);
    const accents: Accents = new Map(
      Object.entries(rows).map(([k, f]) => {
        const [ref, n] = k.split("#");
        return [accentKey(f, `job.${ref}`, n), f];
      })
    );
    const out = ourText(
      ws,
      new Map(gone.map((k) => [`job.${k}`, { witness: "248", apparatus: "hp:1:1:1" }])),
      formsOf(ws),
      accents,
      {
        points: new Map(Object.entries(points).map(([k, p]) => [`job.${k}`, p])),
        words: new Map(),
        ...more,
      }
    );
    return {
      text: out.verses
        .split("\n")
        .slice(1, -1)
        .map((l) => l.split("\t")[2]),
      corrected: out.provenance
        .split("\n")
        .filter((l) => l.includes("#448"))
        .map((l) => l.replaceAll("\t", " ")),
      faults: unsettled([out.provenance], accents),
    };
  };

  it("sets the accent of a word that stays for what now follows it, and records Swete's (#452)", () => {
    // Deut 11:19, 4:21: an enclitic gone; and a stop come
    expect(set({ "1:1": "καθεύδοντός σου καὶ" }, ["1.1#2"])).toEqual({
      text: ["καθεύδοντος καὶ"],
      corrected: ["job.1.1 1 καθεύδοντος kept swete #448  swete καθεύδοντός"],
      faults: [],
    });
    expect(set({ "1:1": "θεός σου δίδωσίν σοι ἐν" }, ["1.1#2", "1.1#4"]).text).toEqual([
      "θεὸς δίδωσιν ἐν",
    ]);
    expect(set({ "1:1": "ἐπὶ αὐτὸν ἐκεῖ." }, ["1.1#3"]).text).toEqual(["ἐπὶ αὐτόν."]);
  });

  it("reads the next word over a verse's end, and leaves Swete's accent beside his own words", () => {
    // no stop ends 1:1: the sentence runs on
    expect(set({ "1:1": "τὸν λαὸν αὐτοῦ", "1:2": "εἶπεν" }, ["1.1#3"]).text[0]).toBe("τὸν λαὸν");
    const odd = set({ "1:1": "τὸν λαὸν. ἀνήρ ἦν ἐκεῖ" }, ["1.1#5"]);
    expect([odd.text, odd.corrected]).toEqual([["τὸν λαὸν. ἀνήρ ἦν"], []]);
  });

  it("sets a point by hand, before the accents, and fails where the row changes nothing (#452)", () => {
    const verse = { "1:1": "ἐπὶ τὸν λαὸν, αὐτοῦ. καὶ" };
    // (his own λαὸν before a stop stands)
    expect(set(verse, ["1.1#4"], { "1.1#3": "." }).text).toEqual(["ἐπὶ τὸν λαὸν. καὶ"]);
    expect(set({ "1:1": "ἰδὼν αὐτὸν ἐκεῖ ἦν" }, ["1.1#3"], { "1.1#2": "," }).text).toEqual([
      "ἰδὼν αὐτόν, ἦν",
    ]);
    expect(() => set(verse, ["1.1#4"], { "1.1#3": "," })).toThrow(/job\.1\.1#3: .*already/u);
    expect(() => set(verse, ["1.1#4"], { "1.1#4": "." })).toThrow(/job\.1\.1#4: no such word/u);
    expect(() => set(verse, ["1.1#4"], { "1.7#1": "." })).toThrow(/job\.1\.7#1: no such verse/u);
    const put: Partial<ByHand> = { words: new Map([["job.1.1#1.1", ["αἴρω", "ερω"]]]) };
    expect(() => set(verse, ["1.1#4"], {}, {}, put)).toThrow(
      /job\.1\.1#1\.1: no such word put in/u
    );
  });

  it("corrects a word by an accents row for its number, and names a row that changes nothing (#452)", () => {
    const verse = { "1:1": "λέγει Κύριος Ἀλλὰ λῦε" };
    const at = (rows: Readonly<Record<string, string>>) => set(verse, ["1.1#2"], {}, rows);
    expect(at({ "1.1#3": "ἀλλά" })).toEqual({
      text: ["λέγει ἀλλὰ λῦε"],
      corrected: ["job.1.1 3 ἀλλὰ kept swete #448  swete Ἀλλὰ"],
      faults: [],
    });
    for (const [k, f] of [
      ["1.1#4", "λῦε"],
      ["1.1#2", "κύριος"],
      ["1.9#1", "λῦε"],
    ])
      expect(at({ [k]: f }).faults).toEqual([expect.stringMatching(/no word takes this row/u)]);
  });
});

describe("reportOf", () => {
  it("gives each span's outcome and counts what rule 2 left out, not what rule 4 had", () => {
    const whole = row(
      "job|1:2|9|1|1|Tot. com.|1:2|1-2||248|substitution||Tot. com.|habet sub ※|ok"
    );
    const { t, spans, ruled } = run([house("248"), whole, note("22", "ἦλθεν", "2")]);
    const book = { id: "job", t, spans, ...ruled };
    const plain = reportOf([book], () => new Set());
    expect(
      plain.report
        .split("\n")
        .slice(1, -1)
        .map((l) => l.split("\t")[10])
    ).toEqual(["excluded", "applied", "applied"]);
    expect(plain.counts.split("\n")[1]).toBe("job\t3\t0\t2\t1\t0\t0\t0\t4\t1");
    // Rule 4 had already left out εἰς.
    const met = reportOf([book], () => new Set(["job.1.1#3"]));
    expect(met.report.split("\n")[2].split("\t")[10]).toBe("rule 4, applied");
    expect(met.counts.split("\n")[1]).toBe("job\t3\t0\t2\t1\t0\t0\t1\t3\t1");
  });
});

/** What READ makes of a file of HEADER and ROWS. */
const fromFile = <T>(read: (path: string) => T, header: string, rows: readonly string[]): T => {
  const dir = mkdtempSync(join(tmpdir(), "gsb-our-text-"));
  try {
    const path = join(dir, "table.tsv");
    writeFileSync(path, [header, ...rows].join("\n") + "\n");
    return read(path);
  } finally {
    rmSync(dir, { recursive: true });
  }
};

describe("readAccents (#444, #448)", () => {
  const read = (...rows: readonly string[]) => [
    ...fromFile(readAccents, "form\tref\tn\tnote", rows),
  ];

  it("reads a form for every place, for one verse, for one word put in and for one of Swete's", () => {
    expect(
      read(
        "# names",
        "Ἰλά\t\t\ta name",
        "ἢ\t2kgdms.19.42\t",
        "ἤ\tjudg.18.19\t9.2\tor",
        "ὁ\tjudg.20.9\t5\tthe article"
      )
    ).toEqual([
      ["ιλα", "Ἰλά"],
      ["η 2kgdms.19.42", "ἢ"],
      ["η judg.18.19 9.2", "ἤ"],
      ["ο judg.20.9 5", "ὁ"],
    ]);
  });

  it("refuses a word's number that is none or has no verse, and two rows for one place", () => {
    expect(() => read("ἤ\tjudg.18.19\tx")).toThrow(/expected form, ref/u);
    expect(() => read("ἤ\t\t9.1")).toThrow(/expected form, ref/u);
    expect(() => read("ἤ\t\t", "ἦ\t\t")).toThrow(/two rows for η/u);
  });
});

describe("readDecisions (#448)", () => {
  const read = (...rows: readonly string[]) =>
    fromFile(readDecisions, "book\tref\twords\tdecision\twhy", rows).map((d) => d.decision);

  it("reads our word for one put in, and a point moved, dropped or put in", () => {
    const rows = ["8.1\tread αἴρω for ερω", "3\tpoint none", "3.1\tpoint ·"];
    expect(read(...rows.map((r) => `2kgdms\t24:12\t${r}\twhy`))).toEqual([
      "read αἴρω for ερω",
      "point none",
      "point ·",
    ]);
  });

  it("refuses a word put in where the decision is of ours, and more than one word for a point", () => {
    expect(read("2kgdms\t20:7\t5.1\tread 93\twhy")).toEqual(["read 93"]); // a gap (#455)
    expect(() => read("2kgdms\t24:12\t3.1\tkeep\twhy")).toThrow(/expected book, ref/u);
    expect(() => read("2kgdms\t24:12\t3-4\tpoint ,\twhy")).toThrow(/expected book, ref/u);
    expect(() => read("2kgdms\t24:12\t3\tread αἴρω for ερω\twhy")).toThrow(/expected book, ref/u);
    expect(() => read("2kgdms\t24:12\t3\tpoint x\twhy")).toThrow(/expected book, ref/u);
  });
});
