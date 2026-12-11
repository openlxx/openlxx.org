import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  bookTable,
  capitalizeFirst,
  compareKey,
  contextualAccent,
  decapitalize,
  hasCoronis,
  diffHunks,
  dropThrowback,
  finalSigma,
  foldKey,
  graveToAcute,
  hashInc,
  indexSpelling,
  isAllCaps,
  lcsOps,
  type LemmaEntry,
  type LemmaTable,
  lemmatize,
  lxxVerseWords,
  mostFrequent,
  normalizeElision,
  percent,
  readLines,
  readTranscription,
  type SpellingTable,
  spellingKey,
  splitPunct,
  splitTab,
  stripMarks,
  strongLabel,
  translitToGreek,
  tsvLines,
  uniqueSpelling,
  writeIfChanged,
} from "./core.js";
import { EqualMap } from "./guile.js";

const data = (path: string) => new URL(`../../data/${path}`, import.meta.url).pathname;

// The checks of scripts/lib/test/gsb/test.scm, in order.
describe("checks carried over from the Guile tests", () => {
  it("normalization", () => {
    expect(foldKey("Ἐν")).toBe("εν");
    expect(foldKey("θεὸς")).toBe("θεοσ");
    expect(foldKey("κατ᾽")).toBe(foldKey("κατ’"));
    expect(foldKey("τῷ")).toBe("τω");
    expect(compareKey("εἰσίν")).toBe(compareKey("εισι"));
    expect(compareKey("εἶπεν")).toBe(compareKey("ειπε"));
    expect(compareKey("οὕτως")).toBe(compareKey("ουτω"));
    expect(compareKey("ἐν")).toBe("εν"); // too short to be movable nu
    expect(graveToAcute("θεὸς")).toBe("θεός");
    expect(normalizeElision("κατ᾽")).toBe("κατ’");
    expect(stripMarks("Ἐν ἀρχῇ ἦν ὁ λόγος")).toBe("Εν αρχη ην ο λογος");
  });

  it("Swete capitals", () => {
    expect(isAllCaps("ΕΝ")).toBe(true);
    expect(isAllCaps("ΑΡΧΗ")).toBe(true);
    expect(isAllCaps("Ἐν")).toBe(false);
    expect(isAllCaps("Ὁ")).toBe(false);
    expect(capitalizeFirst("ἐν")).toBe("Ἐν");
  });

  it("punctuation split", () => {
    expect(splitPunct("γῆν.")).toEqual(["", "γῆν", "."]);
    expect(splitPunct("“Διδάσκαλε”),")).toEqual(["“", "Διδάσκαλε", "”),"]);
    expect(splitPunct("[[Ἀναστὰς")).toEqual(["[[", "Ἀναστὰς", ""]);
    expect(splitPunct("ιβʹ,")).toEqual(["", "ιβʹ", ","]); // a numeral keeps its keraia (U+02B9)
    expect(splitPunct("μετ’")).toEqual(["", "μετ’", ""]);
    expect(splitPunct("ὅ,_τι")).toEqual(["", "ὅ,_τι", ""]);
    expect(splitPunct("⸆")).toEqual(["⸆", "", ""]);
  });

  it("Textus Receptus transliteration", () => {
    expect(translitToGreek("treiv")).toBe("τρεις");
    expect(translitToGreek("marturountev")).toBe("μαρτυρουντες");
    expect(translitToGreek("qeov")).toBe("θεος");
    expect(translitToGreek("pneuma")).toBe("πνευμα");
    expect(translitToGreek("x1")).toBe(null);
  });

  it("word diff: hunks are [after, deleted, inserted]", () => {
    const hunks = (a: string[], b: string[]) => diffHunks(lcsOps(a, b, (x, y) => x === y));
    expect(hunks(["a", "b", "c"], ["a", "b", "c"])).toEqual([]);
    // Pure insertion after base word 1 ("b").
    expect(hunks(["a", "b", "c"], ["a", "b", "x", "y", "c"])).toEqual([[1, [], [2, 3]]]);
    // Insertion at the start and at the end.
    expect(hunks(["a"], ["x", "a", "y"])).toEqual([
      [-1, [], [0]],
      [0, [], [2]],
    ]);
    // Substitution: one hunk with both sides.
    expect(hunks(["a", "b", "c"], ["a", "x", "c"])).toEqual([[0, [1], [1]]]);
    // Word that only the base has.
    expect(hunks(["a", "b", "c"], ["a", "c"])).toEqual([[0, [1], []]]);
    // Transposition shows up as a deletion plus an insertion of the same
    // word, which the build classifies as an order difference, never a
    // restoration.
    expect(hunks(["a", "b", "c"], ["b", "a", "c"])).toEqual([
      [-1, [0], []],
      [1, [], [1]],
    ]);
  });

  it("weighted pairing: the heavier match wins (Luke 2:38 αὕτη αὐτῇ / αὐτῇ)", () => {
    expect(lcsOps(["x"], ["y", "x"], (a, b) => a === "x" && (b === "x" ? 3 : 1))).toEqual([
      ["+", 0],
      ["=", 0, 1],
    ]);
  });

  it("throwback and clitic accents", () => {
    expect(dropThrowback("εἶπέν")).toBe("εἶπεν");
    expect(dropThrowback("ἀνθρώπου")).toBe("ἀνθρώπου");
    const t: SpellingTable<string> = new EqualMap();
    for (const s of ["ἐν", "ἐν", "Ἐν", "ἔν", "ΕΝ"]) indexSpelling(t, "εν", s);
    expect(uniqueSpelling(t, "εν")).toBe(null); // ἐν/ἔν differ without clitics
    expect(uniqueSpelling(t, "εν", { clitics: true })).toBe("ἐν");
  });

  it("an accentless misprint does not make the accented word ambiguous (#165)", () => {
    const t: SpellingTable<string> = new EqualMap();
    for (const s of ["καὶ", "καί", "και", "ἐν", "ἕν", "ἐν"]) indexSpelling(t, foldKey(s), s);
    expect(uniqueSpelling(t, "και")).toBe(null);
    expect(uniqueSpelling(t, "και", { accentlessMisprints: true })).toBe("καί");
    // ἐν has no accent but is no misprint of ἕν, nor οὐ of οὔ: proclitics stay.
    expect(uniqueSpelling(t, "εν", { accentlessMisprints: true })).toBe(null);
    for (const s of ["οὐ", "οὔ"]) indexSpelling(t, foldKey(s), s);
    expect(uniqueSpelling(t, "ου", { accentlessMisprints: true })).toBe(null);
  });

  it("LXX stage on a typed-in fixture (Swete, Genesis 1:1-2): tokenizing, capital restoration and the lemma join", () => {
    const dir = mkdtempSync(join(tmpdir(), "gsb-core-"));
    const path = join(dir, "01-gen.tsv");
    writeFileSync(
      path,
      "chapter\tverse\ttext\n" +
        "1\t1\tΕΝ ΑΡΧΗ ἐποίησεν ὁ θεὸς τὸν οὐρανὸν καὶ τὴν γῆν.\n" +
        "1\t2\tἡ δὲ γῆ ἦν ἀόρατος καὶ ἀκατασκεύαστος, καὶ σκότος ἐπάνω τῆς ἀβύσσου· καὶ πνεῦμα θεοῦ ἐπεφέρετο ἐπάνω τοῦ ὕδατος.\n"
    );
    const fixture = readTranscription(path).map(({ key, items }) => ({
      key,
      items: lxxVerseWords(items),
    }));
    expect(fixture.map((v) => v.key)).toEqual([
      ["1", "1"],
      ["1", "2"],
    ]);
    expect(fixture[0].items.map((w) => w.word)).toEqual([
      "ΕΝ",
      "ΑΡΧΗ",
      "ἐποίησεν",
      "ὁ",
      "θεὸς",
      "τὸν",
      "οὐρανὸν",
      "καὶ",
      "τὴν",
      "γῆν",
    ]);
    expect(fixture[0].items.at(-1)?.post).toBe(".");

    // ΕΝ stays ambiguous (ἐν and ἕν both known); ΑΡΧΗ has one known spelling.
    const spellings: SpellingTable<string> = new EqualMap();
    for (const s of ["ἐν", "ἕν", "ἀρχῇ"]) indexSpelling(spellings, foldKey(s), s);
    const { verses: decapped, report } = decapitalize(fixture, spellings);
    expect(decapped[0].items.slice(0, 2).map((w) => [w.word, w.flags])).toEqual([
      ["ΕΝ", ["caps"]],
      ["ἀρχῇ", ["decap"]],
    ]);
    expect(report.map((r) => [r.n, r.capitals, r.status, r.restored])).toEqual([
      [1, "ΕΝ", "unresolved", ""],
      [2, "ΑΡΧΗ", "restored", "ἀρχῇ"],
    ]);

    // a crasis with a coronis (ταὐτά) is no spelling of a capitalized ΤΑΥΤΑ
    expect([
      hasCoronis("ταὐτά"),
      hasCoronis("κἀγὼ"),
      hasCoronis("αὐτά"),
      hasCoronis("ῥῆμα"),
    ]).toEqual([true, true, false, false]);
    const crasis: SpellingTable<string> = new EqualMap();
    indexSpelling(crasis, foldKey("ταῦτα"), "ταῦτα");
    const opening = [{ key: ["1", "1"], items: [{ ...fixture[0].items[0], word: "ΤΑΥΤΑ" }] }];
    const withCrasis = [
      ...opening,
      { key: ["1", "2"], items: [{ ...fixture[0].items[2], word: "ταὐτά" }] },
    ];
    expect(decapitalize(withCrasis, crasis).verses[0].items[0].word).toBe("Ταῦτα");

    const forms: LemmaTable = new EqualMap();
    const stripped: LemmaTable = new EqualMap();
    forms.set("θεός", new EqualMap<LemmaEntry, number>().set(["θεός", 2316], 5));
    stripped.set("υδατοσ", new EqualMap<LemmaEntry, number>().set(["ὕδωρ", 5204], 2));
    const table = bookTable(
      "gen",
      decapped.map(({ key, items }) => ({
        key,
        items: items.map((w) => lemmatize(forms, stripped, w)),
      }))
    ).split("\n");
    expect(table.slice(0, 3)).toEqual([
      "ref\tn\tpre\tword\tpost\tlemma\tstrong\tmorph\tflags",
      "gen.1.1\t1\t\tΕΝ\t\t\t\t\tcaps",
      "gen.1.1\t2\t\tἀρχῇ\t\t\t\t\tdecap",
    ]);
    expect(table.filter((l) => l.includes("θεὸς"))).toEqual([
      "gen.1.1\t5\t\tθεὸς\t\tθεός\tG2316\t\t",
    ]);
    expect(table.filter((l) => l.includes("ὕδατος"))).toEqual([
      "gen.1.2\t19\t\tὕδατος\t.\tὕδωρ\tG5204\t\tlemma?",
    ]);
  });

  it("committed lemmas are NFC (Nestle spells acute as oxia; John 1:1 ἀρχή is the bug that was)", () => {
    const notNfc = readLines(data("greek/63-john.tsv"))
      .slice(1)
      .filter((line) => {
        const lemma = splitTab(line)[5];
        return lemma !== lemma.normalize("NFC");
      });
    expect(notNfc).toEqual([]);
  });
});

describe("where JavaScript's own string functions would differ from Guile", () => {
  it("lowercases letter by letter: a capital final Σ is σ, not ς", () => {
    expect(spellingKey("ΘΕΟΣ")).toBe("θεοσ");
    expect("ΘΕΟΣ".toLowerCase()).toBe("θεος");
    expect(foldKey("ΘΕΟΣ")).toBe("θεοσ");
  });

  it("uppercases by the simple mapping: iota subscript stays a subscript", () => {
    expect(capitalizeFirst("ᾳδω")).toBe("ᾼδω");
    expect(capitalizeFirst("ᾀδω")).toBe("ᾈδω");
    expect(capitalizeFirst("ὐ")).toBe("ὐ");
  });

  it("counts letters by code point", () => {
    // 𝔊ιν is three letters (too short for movable nu) but four UTF-16 units.
    expect(compareKey("𝔊ιν")).toBe("𝔊ιν");
    expect(compareKey("𝔊ειν")).toBe("𝔊ει");
  });

  it("drop-throwback leaves a word with fewer than two accents as it was, and fails without an acute", () => {
    const nfd = "θεός".normalize("NFD");
    expect(dropThrowback(nfd)).toBe(nfd);
    expect(() => dropThrowback("ὰὸ")).toThrow();
  });

  it("contextual accent: a final acute turns grave unless a vowel follows it or the word ends the verse", () => {
    expect(contextualAccent("θεός", false)).toBe("θεὸς");
    expect(contextualAccent("θεός", true)).toBe("θεός");
    expect(contextualAccent("λόγος", false)).toBe("λόγος");
  });
});

describe("small utilities", () => {
  it("counts and picks the most frequent key, ties by key as ~a prints it", () => {
    const t = new EqualMap<LemmaEntry, number>();
    hashInc(t, ["β", 2]);
    hashInc(t, ["α", null]);
    hashInc(t, ["α", 1]);
    hashInc(t, ["β", 2]);
    hashInc(t, ["α", 1]);
    expect(t.size).toBe(3);
    expect(mostFrequent(t)).toEqual([["α", 1], 2]);
    t.set(["β", 2], 2);
    expect(mostFrequent(t)).toEqual([["α", 1], 2]);
    expect(mostFrequent(new EqualMap<string, number>())).toBe(null);
  });

  it("formats percentages and TSV as Guile does", () => {
    expect([percent(1, 16), percent(1, 8), percent(2, 3), percent(5, 0)]).toEqual([
      "6.3",
      "12.5",
      "66.7",
      "0.0",
    ]);
    expect(tsvLines(["a", "b"], [["x\ty", 3, null, true]])).toBe("a\tb\nx y\t3\t#f\t#t\n");
    expect([strongLabel(2316), strongLabel(0), strongLabel(null), strongLabel(9999)]).toEqual([
      "G2316",
      "",
      "",
      "",
    ]);
    expect(finalSigma("λογοσ")).toBe("λογος");
  });

  it("lxx-verse-words gives a bare siglum's flags and punctuation to the word before, or its flags to the next", () => {
    const ws = lxxVerseWords(["⸂", "καὶ", "[ἐγένετο]", "⸃,", "οὕτως."]);
    expect(ws.map((w) => [w.pre, w.word, w.post, w.flags])).toEqual([
      ["", "καὶ", "", ["siglum"]],
      ["", "ἐγένετο", ",", ["bracket", "siglum"]],
      ["", "οὕτως", ".", []],
    ]);
  });

  it("reads lines without BOM, carriage returns or blank lines, and writes only on change", () => {
    const dir = mkdtempSync(join(tmpdir(), "gsb-core-"));
    const path = join(dir, "a.txt");
    writeFileSync(path, "\ufeffone\r\n\r\ntwo\tx\n");
    expect(readLines(path)).toEqual(["one", "two\tx"]);
    expect(splitTab("a\t\tb")).toEqual(["a", "", "b"]);
    const out = join(dir, "sub", "dir", "b.txt");
    expect(writeIfChanged(out, "text", true)).toBe("stale");
    expect(writeIfChanged(out, "text", false)).toBe("wrote");
    expect(writeIfChanged(out, "text", true)).toBe("unchanged");
    expect(writeIfChanged(out, "other", true)).toBe("stale");
    expect(readFileSync(out, "utf8")).toBe("text");
    // Guile's port drops a leading BOM before read-lines drops another.
    writeFileSync(path, "\ufeff\ufeffa\n");
    expect(readLines(path)).toEqual(["a"]);
    writeFileSync(out, "\ufefftext");
    expect(writeIfChanged(out, "text", true)).toBe("unchanged");
  });
});

// The Guile build made data/greek/<book>.tsv from our Swete transcription
// (data/sources/swete/) with read-transcription, lxx-verse-words and
// decapitalize; the port must split every token the same way. Lemmas come
// from tables gsb-build makes, so only the columns this module decides are
// compared: ref, n, pre, word and post, the flags (less caps, decap and
// lemma?), and for each restored capital the restored spelling of
// data/reports/lxx-capitals.tsv, with its accent and capital as decapitalize
// puts them.
describe("parity with the Guile original on the Septuagint tables", () => {
  const books = readdirSync(data("sources/swete")).filter((f) => /^\d\d-.*\.tsv$/.test(f));
  const capitals = new Map(
    readLines(data("reports/lxx-capitals.tsv"))
      .slice(1)
      .map((line) => {
        const [ref, n, , , restored] = splitTab(line);
        return [`${ref}.${n}`, restored];
      })
  );

  it("has the books to check", () => {
    expect(books.length).toBeGreaterThan(30);
  });

  it("gives the same words, punctuation and flags for every token", () => {
    let rows = 0;
    const wrong: unknown[] = [];
    for (const file of books) {
      const id = file.slice(3, -4);
      const want = readLines(data(`greek/${file}`))
        .slice(1)
        .map(splitTab);
      const got = readTranscription(data(`sources/swete/${file}`)).flatMap(({ key, items }) => {
        const words = lxxVerseWords(items);
        return words.map((w, i) => ({
          ref: `${id}.${key[0]}.${key[1]}`,
          n: i + 1,
          w,
          last: i === words.length - 1,
        }));
      });
      if (got.length !== want.length) wrong.push([file, got.length, want.length]);
      got.forEach(({ ref, n, w, last }, i) => {
        rows++;
        const [wref, wn, pre, word, post, , , , flagText] = want[i] ?? [];
        const flags = flagText ? flagText.split(",") : [];
        const restored = capitals.get(`${ref}.${n}`);
        let expected = w.word;
        if (flags.includes("decap") && restored !== undefined) {
          const s = contextualAccent(restored, last);
          expected = n === 1 ? capitalizeFirst(s) : s;
        }
        const ok =
          wref === ref &&
          Number(wn) === n &&
          pre === w.pre &&
          post === w.post &&
          word === expected &&
          isAllCaps(w.word) === (flags.includes("caps") || flags.includes("decap")) &&
          flags.filter((f) => !["caps", "decap", "lemma?"].includes(f)).join(",") ===
            [...new Set(w.flags)].join(",");
        if (!ok) wrong.push({ ref, n, got: w, want: want[i] });
      });
    }
    expect(wrong.slice(0, 10)).toEqual([]);
    expect(rows).toBeGreaterThan(400000);
  });
});
