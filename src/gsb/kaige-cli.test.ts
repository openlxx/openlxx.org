// The kaige marker counts (#222 rule 3): each marker on its own Greek, and
// A's words rebuilt from B's and the apparatus.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { aText, chapterRows, MARKERS, type Token, token, type Verse } from "./kaige-cli.js";
import { ROWS_HEADER } from "./swete-apparatus.js";
import { bookFileStem, readBooks } from "./translation.js";
import type { ApparatusRow } from "./witnesses.js";

// "word/TAG" or "word" (no tag); punctuation after a word is its own
const words = (text: string): Token[] =>
  text.split(" ").map((w) => {
    const [form, tag] = w.split("/");
    const m = /^(.*?)([.,·;]?)$/u.exec(form)!;
    return token(m[1], tag ?? false, m[2]);
  });
const counts = (text: string): Record<string, number> =>
  Object.fromEntries(MARKERS.map((m) => [m.id, m.count(words(text))]).filter(([, n]) => n));

// book|ref|leaf|line|note|lemma|common|words|matched|witness|kind|op|reading|marks|status
const row = (line: string): ApparatusRow =>
  Object.fromEntries(ROWS_HEADER.split("\t").map((c, i) => [c, line.split("|")[i] ?? ""]));

describe("markers", () => {
  it("καί γε, unaccented and in any case", () => {
    expect(counts("ΚΑΙ γε ἐγὼ")).toEqual({ kai_ge: 1 });
  });

  it("ἐγώ εἰμι with a finite verb, not with a noun or across a stop", () => {
    expect(counts("ἐγώ εἰμι πορεύομαι/V-PNI-1S")).toEqual({ ego_eimi: 1, ego_eimi_finite: 1 });
    expect(counts("ἐγώ εἰμι κύριος/N-NSM")).toEqual({ ego_eimi: 1 });
    expect(counts("ἐγώ εἰμι; ἐποίησα/V-AAI-1S")).toEqual({ ego_eimi: 1 });
    expect(counts("ἐγώ εἰμι ὁ/T-NSM χρίσας/V-AAP-NSM")).toEqual({ ego_eimi: 1 });
  });

  it("ἀνήρ for each beside a plural verb, not ἀνὴρ Ἰσραήλ or πᾶς ἀνήρ", () => {
    expect(counts("ἐπορεύθησαν/V-API-3P ἀνὴρ εἰς τὸν τόπον αὐτοῦ")).toEqual({
      aner_each: 1,
    });
    expect(counts("ἔφυγον/V-2AAI-3P ἀνὴρ Ἰσραὴλ εἰς σκήνωμα αὐτοῦ")).toEqual({});
    expect(counts("εἰσῆλθον/V-2AAI-3P πᾶς ἀνὴρ εἰς τὸν οἶκον αὐτοῦ")).toEqual({});
    expect(counts("ὤμοσαν/V-AAI-3P λέγοντες Ἀνὴρ οὐ δώσει θυγατέρα αὐτοῦ")).toEqual({});
    expect(counts("ἦλθεν/V-2AAI-3S ἀνὴρ εἰς τὸν οἶκον αὐτοῦ")).toEqual({});
    expect(counts("ἔφυγεν ἕκαστος")).toEqual({ hekastos: 1 });
  });

  it("καί and a third-person present or past indicative, not εἰμί or the oath ζῇ", () => {
    expect(counts("καὶ παραγίνεται/V-PNI-3S καὶ εἶπεν/V-2AAI-3S")).toEqual({
      kai_present: 1,
      kai_past: 1,
    });
    expect(counts("καὶ ἔστιν/V-PAI-3S καὶ ζῇ/V-PAI-3S καὶ λέγω/V-PAI-1S")).toEqual({});
    expect(counts("καὶ ἐλάλει/V-IAI-3S")).toEqual({ kai_past: 1 });
  });

  it("the words and pairs", () => {
    expect(counts("οὐκ ἔστιν οὐκ ἦν ἐπάνωθεν κερατίνῃ σάλπιγγι ἐγενήθη ἐγένοντο")).toEqual({
      ouk_estin: 1,
      ouk_en: 1,
      epanothen: 1,
      keratine: 1,
      salpinx: 1,
      egenethe: 1,
      egeneto: 1,
    });
  });
});

describe("aText", () => {
  const verse: Verse = [
    "2kgdms.11.1",
    ["καὶ", "ἐγένετο", "ἕκαστος", "ἐκεῖ"].map((w, i) => [i + 1, token(w, false)] as const),
  ];
  const a = (...lines: string[]) =>
    aText([verse], lines.map(row))
      .verses.get("2kgdms.11.1")!
      .map((t) => t.s)
      .join(" ");

  it("applies A's substitution, omission and additions; skips correctors", () => {
    expect(a("2kgdms|11:1|1|1|1|{ἕκαστος}|11:1|3|ἕκαστος|A|substitution||ανηρ||ok")).toBe(
      "και εγενετο ανηρ εκει"
    );
    expect(a("2kgdms|11:1|1|1|1|x|11:1|2-3|x|A|omission|om|||ok")).toBe("και εκει");
    expect(
      a(
        "2kgdms|11:1|1|1|1|x|11:1|1|x|A|addition|+|γε||ok",
        "2kgdms|11:1|1|1|2|x|11:1|4|x|A|addition|pr|και||ok",
        "2kgdms|11:1|1|1|3|x|11:1|2|x|Aᵃ|substitution||εγενηθη||ok"
      )
    ).toBe("και γε εγενετο εκαστοσ και εκει");
  });

  it("skips an overlapping span, one across verses and a cut-short reading", () => {
    const { skipped } = aText(
      [verse],
      [
        "2kgdms|11:1|1|1|1|x|11:1|2-3|x|A|omission|om|||ok",
        "2kgdms|11:1|1|1|2|x|11:1|3|x|A|substitution||ανηρ||ok",
        "2kgdms|11:1|1|1|3|x|11:1|4-11:2#1|x|A|omission|om|||ok",
        "2kgdms|11:1|1|1|4|x|11:1|1|x|A|substitution||κ...||ok",
      ].map(row)
    );
    expect(skipped).toBe(3);
  });
});

describe("chapterRows", () => {
  it("leaves the tagged markers blank in A, and A's chapters where Swete cites no A", () => {
    const vs = new Map([
      ["judg.1.1", words("καὶ ἦλθον/V-2AAI-3P καὶ γε")],
      ["judg.2.1", words("καὶ")],
    ]);
    const [one, two] = chapterRows("judg", "A", vs, new Set(["1"]));
    const f = one.split("\t");
    expect(f.slice(0, 6)).toEqual(["judg", "1", "A", "4", "1", "250.00"]);
    expect(f[6]).toBe("");
    expect(
      two
        .split("\t")
        .slice(3)
        .every((c) => c === "")
    ).toBe(true);
    expect(chapterRows("judg", "B", vs)[0].split("\t")[16]).toBe("1");
  });
});

describe("the owner's ruling on the revised stretches (revised.tsv)", () => {
  const lines = readFileSync("data/reports/kaige/revised.tsv", "utf8").trimEnd().split("\n");
  const rows = lines.slice(1).map((l) => l.split("\t"));

  it("parses: book, from, to, why on every row", () => {
    expect(lines[0]).toBe("book\tfrom\tto\twhy");
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r).toHaveLength(4);
      expect(r[3]).toMatch(/\S/);
    }
  });

  it("each range runs forward between real verses of Swete's table", () => {
    const books = readBooks();
    for (const [id, from, to] of rows) {
      const book = books.find((b) => b.id === id);
      expect(book, id).toBeDefined();
      const refs = readFileSync(`data/sources/swete/${bookFileStem(book!)}.tsv`, "utf8")
        .split("\n")
        .slice(1)
        .map((l) => l.split("\t").slice(0, 2).join(":"));
      const [i, j] = [refs.indexOf(from), refs.indexOf(to)];
      expect(i, `${id} ${from}`).toBeGreaterThanOrEqual(0);
      expect(j, `${id} ${to}`).toBeGreaterThanOrEqual(i);
    }
  });
});
