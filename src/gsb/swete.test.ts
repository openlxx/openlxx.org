// The checks of scripts/lib/test/swete/test.scm in jamesaorson/ursinia, one
// for one: page parsing, verse tables in the common numbering, book
// validation, hOCR main-text extraction, collation classes, decision rows.

import { describe, expect, it } from "vitest";
import {
  bookProblems,
  bookVerses,
  collate,
  commonVerse,
  englishNumbering,
  hocrLines,
  indentHints,
  type LeafPage,
  mainTextLines,
  type OcrLine,
  type OcrToken,
  ocrLineOf,
  ocrNormalize,
  ocrTokens,
  pageHeader,
  parseVersificationRow,
  pageLines,
  pageTokens,
  parsePage,
  reconcile,
  rowsRevision,
  staleRows,
  suggestBox,
  type Word,
} from "./swete.js";
import { stringHash, writeString } from "./guile.js";

const page = (leaf: number, text: string): LeafPage => [leaf, parsePage(text)];
const verses = (pages: LeafPage[]) => bookVerses(pages);

/** The failures only, as (leaf line fail). */
const messages = (pages: LeafPage[], opening: number | null, end: number | null) =>
  bookProblems(pages, opening, end, 1)
    .filter((p) => p[2] === "fail")
    .map((p) => [p[0], p[1], p[2]]);

describe("page files", () => {
  const p38 = parsePage(
    "# theoldtestamenti00unknuoft leaf 0038 (printed page 6)\n# box 280 2700 260 2010\n# done 2026-11-26 swete-2\nfirst line\n\nsecond line\n"
  );
  it("reads the header and the printed lines", () => {
    expect(pageHeader(p38, "scan")).toEqual(["theoldtestamenti00unknuoft", 38, "6"]);
    expect(pageHeader(p38, "box")).toEqual(["280", "2700", "260", "2010"]);
    expect(pageLines(p38)).toEqual([
      [1, "first line"],
      [2, "second line"],
    ]);
  });
});

describe("verse tables", () => {
  it("runs a verse and a hyphenated word across a page break", () => {
    const pages = [
      page(
        36,
        "# s leaf 0036\n{C2}{24}ἕνεκεν τούτου¶ καὶ\nἔσονται. {C3}{1}{=2:25}καὶ ἦσαν οἱ δύο γυ-\n"
      ),
      page(37, "# s leaf 0037\nμνοί.\n{P}{=3:1}Ὁ δὲ §ὄφις [ἦν]. {2}καὶ\nεἶπεν\n"),
    ];
    expect(verses(pages)).toEqual([
      [
        [2, 24, "ἕνεκεν τούτου καὶ ἔσονται."],
        [2, 25, "καὶ ἦσαν οἱ δύο γυμνοί."],
        [3, 1, "Ὁ δὲ ὄφις [ἦν]."],
        [3, 2, "καὶ εἶπεν"],
      ],
      [],
    ]);
  });

  it("makes one row of two Swete verses in one common verse", () => {
    expect(verses([page(1, "{C1}{1}α β {2}{=1:1}γ δ {3}{=1:2}ε")])[0]).toEqual([
      [1, 1, "α β γ δ"],
      [1, 2, "ε"],
    ]);
  });
});

describe("validation", () => {
  it("fails an unmarked skip, an unclosed bracket, Latin letters, non-NFC, a bad marker", () => {
    expect(
      messages([page(33, "# s leaf 0033\n# box 1 2 3 4\n{C1}{1}α. {2}β. {4}γ.\n")], 33, null)
    ).toEqual([[33, 1, "fail"]]);
    expect(
      messages([page(33, "# s leaf 0033\n# box 1 2 3 4\n{C1}{1}α [β. {2}γ.\n")], 33, 33)
    ).toEqual([[33, 1, "fail"]]);
    expect(
      messages(
        [
          page(33, "# s leaf 0033\n# box 1 2 3 4\n{C1}{1}α [β.\n"),
          page(34, "# s leaf 0034\n# box 1 2 3 4\nγ] δ.\n"),
        ],
        33,
        null
      )
    ).toEqual([]);
    expect(
      messages([page(33, "# s leaf 0033\n# box 1 2 3 4\n{C1}{1}Kal θεός.\n")], 33, null)
    ).toEqual([[33, 1, "fail"]]);
    expect(
      messages([page(33, "# s leaf 0033\n# box 1 2 3 4\n{C1}{1}θεο\u0301ς.\n")], 33, null)
    ).toEqual([[33, 1, "fail"]]);
    expect(
      messages(
        [page(33, "# s leaf 0033\n# box 1 2 3 4\n{C1}{1}α. {2}β. {3}{=1:1}γ.\n{x}\n")],
        33,
        null
      )
    ).toEqual([
      [33, 1, "fail"],
      [33, 2, "fail"],
    ]);
    expect(messages([page(40, "# s leaf 0040\n# box 1 2 3 4\nμέσον. {9}α.\n")], 33, null)).toEqual(
      []
    );
    expect(messages([page(33, "# s leaf 0034\n{C1}{1}α.\n")], 33, null)).toEqual([
      [33, 0, "fail"],
      [33, 0, "fail"],
    ]);
  });
});

const HOCR =
  "<div class='ocr_page' title='bbox 0 0 2000 3000'>" +
  "<span class='ocr_line' title=\"bbox 200 100 1800 150\"><span class='ocrx_word' title='bbox 200 100 400 150'>ΓΕΝΕΣΙΣ</span></span>" +
  "<span class='ocr_line' title=\"bbox 200 300 1800 330\"><span class='ocrx_word' title='bbox 200 300 260 330'>᾿ς</span><span class='ocrx_word' title='bbox 300 300 360 330'>« ’</span></span>" +
  "<span class='ocr_line' title=\"bbox 200 300 1800 370\">" +
  "<span class='ocrx_word' title='bbox 200 310 400 370'>καὶ</span>" +
  "<span class='ocrx_word' title='bbox 420 310 700 370'>&#39;Αδὰμ</span>" +
  "<span class='ocrx_word' title='bbox 720 310 900 370'><strong>εἶπεν</strong></span>" +
  "<span class='ocrx_word' title='bbox 1900 310 1950 370'>17</span></span>" +
  "<span class='ocr_line' title=\"bbox 200 400 1800 470\">" +
  "<span class='ocrx_word' title='bbox 200 410 500 470'>Τενηθήτω</span>" +
  "<span class='ocrx_word' title='bbox 520 410 700 470'>φῶς:</span></span>" +
  "</div>";
const lines = mainTextLines(hocrLines(HOCR), [250, 3000, 150, 1850]);

describe("hOCR main text", () => {
  it("keeps the text lines in the box", () => {
    expect(lines.map((l) => l[2].map((w) => w[4]))).toEqual([
      ["καὶ", "'Αδὰμ", "εἶπεν"],
      ["Τενηθήτω", "φῶς:"],
    ]);
  });
  it("normalizes OCR breathings and elision", () => {
    expect(ocrNormalize("᾿Αδὰμ")).toBe("Ἀδὰμ");
    expect(ocrNormalize("'Αδὰμ")).toBe("Ἀδὰμ");
    expect(ocrNormalize("καθ’")).toBe("καθ᾽");
  });
});

describe("collation", () => {
  const ours = parsePage("{C1}{3}καὶ Ἀδὰμ εἶπεν\nΓενηθήτω φῶς·\n");
  const rows = collate(pageTokens(ours), ocrTokens(lines), ocrTokens(lines));
  const row = (c: string) => rows.find((r) => r.c === c);
  it("classifies rows", () => {
    expect(row("Ἀδὰμ")?.hazards).toEqual(["H1"]);
    expect(row("Ἀδὰμ")?.basis).toBe(null);
    expect(row("Γενηθήτω")?.classA).toBe("OPEN");
    expect(row("Γενηθήτω")?.basis).toBe(null);
    expect(row("φῶς·")?.classB).toBe("R2");
    expect(row("φῶς·")?.basis).not.toBe(null);
    expect(row("Ἀδὰμ")?.word).toEqual([420, 310, 700, 370, "'Αδὰμ"]);
  });

  it("crops the word the token was read as when the alignment drifts", () => {
    // The OCR lost ἀντὶ, so the LCS pairs each token with the next word.
    const w = (x: number, t: string): OcrToken => [t, [x, 0, x + 50, 40, t], 0];
    const ocr = [w(0, "καὶ"), w(100, "θεου"), w(200, "εγω"), w(300, "Kal")];
    const page = parsePage("καὶ ἀντὶ θεοῦ ἐγώ καὶ\n");
    const word = (c: string) =>
      collate(pageTokens(page), ocr, ocr).find((r) => r.c === c)?.word?.[4] ?? null;
    expect(word("θεοῦ")).toBe("θεου");
    expect(word("ἐγώ")).toBe("εγω");
    // nothing on the line resembles it: no word, so the crop is the whole line
    expect(word("ἀντὶ")).toBe(null);
  });

  const classOf = (c: string, o: string, atVerse: boolean) => {
    const toks: OcrToken[] = [[o, [0, 0, 10, 10, "x"], 0]];
    const r = collate([[c, 1, atVerse]], toks, toks);
    return r.length ? r[0].classA : false;
  };
  it("knows each class", () => {
    expect(classOf("καὶ", "3καὶ", true)).toBe("R1");
    expect(classOf("καὶ", "3καὶ", false)).toBe("OPEN");
    expect(classOf("πετόμεν[α]", "πετόμενα", false)).toBe("R4");
    expect(classOf("καὶ", "Kal", false)).toBe("R5");
    expect(classOf("ὁ", "ὃ", false)).toBe("DIA");
    expect(classOf("ἦσαν", "ησαν", false)).toBe("DROP");
    expect(classOf("καὶ", "καὶ", false)).toBe(false);
  });
});

describe("verse numbering the Septuagint way", () => {
  const p99 = page(
    33,
    "# s leaf 0033\n# box 1 2 3 4\n{C1}{15}α.\n{P}{16}{=1:21}β. {=1:16}γ. {17}δ. {18}ε. {19}ζ. {20}η. {21}{=1:22}θ. {22}ι.\n"
  );
  it("keeps transposed verses in printed order", () => {
    const [rows] = verses([p99]);
    expect(rows.map((r) => [r[0], r[1]])).toEqual([
      [1, 15],
      [1, 21],
      [1, 16],
      [1, 17],
      [1, 18],
      [1, 19],
      [1, 20],
      [1, 22],
    ]);
    expect(rows[rows.length - 1][2]).toBe("θ. ι.");
    expect(messages([p99], 33, null)).toEqual([[33, 1, "fail"]]);
  });

  const p92 = page(
    40,
    "# s leaf 0040\n# box 1 2 3 4\n{46}α. {=31:48a}β. {47}γ. {48}{=31:51}δ. {=31:52a}ε. {=31:48b}ζ.\n{49}η. {50}{=31:50a}θ. {52!}{=31:52b}ι. {53}κ.\n"
  );
  it("handles half verses and a printed skip", () => {
    expect(
      messages(
        [page(39, "# s leaf 0039\n# box 1 2 3 4\n# done 2026-11-27 swete-2\n{C31}{1}ξ.\n"), p92],
        null,
        null
      )
    ).toEqual([[40, 1, "fail"]]);
    expect(messages([p92], null, null)).toEqual([]);
    expect(verses([page(39, "# s\n{C31}{45}x.\n"), p92])[0].map((r) => r[1])).toEqual([
      45,
      46,
      "48a",
      47,
      51,
      "52a",
      "48b",
      49,
      "50a",
      "52b",
      53,
    ]);
    expect(
      messages([page(40, "# s leaf 0040\n# box 1 2 3 4\n{49}α. {50}β. {52}γ.\n")], null, null)
    ).toEqual([[40, 1, "fail"]]);
    expect(
      messages([page(40, "# s leaf 0040\n# box 1 2 3 4\n{49}α. {50!}β.\n")], null, null)
    ).toEqual([[40, 1, "fail"]]);
  });

  it("handles chapters opening late and numbers out of sequence", () => {
    const m = (text: string) =>
      messages([page(40, "# s leaf 0040\n# box 1 2 3 4\n" + text + "\n")], null, null);
    expect(m("{C17}{1}α. {C18}{6!}β. {7}γ.")).toEqual([]);
    expect(m("{C17}{1}α. {C18}{6}β.")).toEqual([[40, 1, "fail"]]);
    expect(m("{C17}{1}α. {C18}{1!}β.")).toEqual([[40, 1, "fail"]]);
    // Sirach 30-36 in the Greek order: Swete's own chapters out of sequence.
    expect(
      m("{C30}{1}α. {C33!}{13!}{=33:13b}β. {C34}{1}γ. {C30!}{25!}δ. {C33!}{13!!}{=33:13a}ε.")
    ).toEqual([]);
    expect(m("{C30}{1}α. {C33}{13!}β.")).toEqual([[40, 1, "fail"]]);
    expect(m("{C33}{1}α. {C36!}{16!!}{=36:16b}β.")).toEqual([]);
    expect(m("{C35}{1}α. {C36}{16!!}β.")).toEqual([[40, 1, "fail"]]);
    expect(m("{C30}{1}α. {C31!}{1}β.")).toEqual([[40, 1, "fail"]]);
    expect(
      bookProblems(
        [
          page(
            40,
            "# s leaf 0040\n# box 1 2 3 4\n{C10}{1}α. {2}β. {3}γ. {5!}δ. {6}ε. {4!}ζ. {C11}{1}η.\n"
          ),
        ],
        null,
        null,
        1
      )
    ).toEqual([]);
    expect(
      verses([page(40, "{C10}{33}α. {35!}β. {36}γ. {34!}δ. {C11}{1}ε.")])[0].map((r) => r[1])
    ).toEqual([33, 35, 36, 34, 1]);
    expect(m("{23}α. {27!}β. {24}γ.")).toEqual([[40, 1, "fail"]]);
    expect(m("{C10}{1}α. {2}β. {3}γ. {2!}{=10:9}δ.")).toEqual([[40, 1, "fail"]]);
    expect(
      bookProblems(
        [
          page(
            40,
            "# s leaf 0040\n# box 1 2 3 4\n{C23}{1}ω. {29!}α. {31!}{=23:31a}β. {32}γ. {30!}δ. {31!!}{=23:31b}ε. {C24}{1}ζ.\n"
          ),
        ],
        null,
        null,
        1
      )
    ).toEqual([]);
    expect(
      verses([page(40, "{C23}{29}α. {31!}{=23:31a}β. {32}γ. {30!}δ. {31!!}{=23:31b}ε.")])[0].map(
        (r) => r[1]
      )
    ).toEqual([29, "31a", 32, 30, "31b"]);
    expect(m("{C10}{1}α. {2}β. {4!!}γ.")).toEqual([[40, 1, "fail"]]);
    expect(m("{C31}{1}α. {2}{=31:5}β. {3}γ. {4}{=31:5}δ.")).toEqual([[40, 1, "fail"]]);
    expect(m("{C31}{1}α. {2}{=31:1a}β.")).toEqual([[40, 1, "fail"]]);
    expect(m("{C31}{1}α. {=31:1}β.")).toEqual([]);
  });

  it("handles psalm titles and stich depths", () => {
    const pt = page(
      40,
      "# s leaf 0040\n# box 1 2 3 4\n{C1}{S}{1}α,\n{S1}β. {C2}{T}γ\n{T}δ.\n{S}{2}ε\n{S2}ζ. {C3}{T}η. {S}{1}θ. {2}ι.\n"
    );
    expect(bookProblems([pt], 40, null, 1)).toEqual([]);
    expect(verses([pt])[0]).toEqual([
      [1, 1, "α, β."],
      [2, 1, "γ δ."],
      [2, 2, "ε ζ."],
      [3, 1, "η. θ."],
      [3, 2, "ι."],
    ]);
    expect(verses([page(40, "{C2}{T}γ-\n{T}δ. {2}ε")])[0]).toEqual([
      [2, 1, "γδ."],
      [2, 2, "ε"],
    ]);
    expect(
      messages([page(40, "# s leaf 0040\n# box 1 2 3 4\n{C2}{1}α. {T}β.\n")], null, null)
    ).toEqual([[40, 1, "fail"]]);
    expect(
      messages(
        [page(40, "# s leaf 0040\n# box 1 2 3 4\n{C2}{T}α {2}β\n{S}γ.\n{T}δ.\n")],
        null,
        null
      )
    ).toEqual([[40, 3, "fail"]]);
    const pt2 = page(
      40,
      "# s leaf 0040\n# box 1 2 3 4\n{C51}{T}α, {2}β\n{T}γ.\n{S}δ\n{S1}ε. {3}ζ.\n"
    );
    expect(bookProblems([pt2], null, null, 1)).toEqual([]);
    expect(
      bookProblems(
        [page(40, "# s leaf 0040\n# box 1 2 3 4\n{S}α.\n{C51}{T}β, {2}γ\n{T}δ.\n")],
        null,
        null,
        1
      )
    ).toEqual([]);
    expect(verses([pt2])[0]).toEqual([
      [51, 1, "α,"],
      [51, 2, "β γ. δ ε."],
      [51, 3, "ζ."],
    ]);
    expect(
      messages([page(40, "# s leaf 0040\n# box 1 2 3 4\n{C2}{T}α. {3}β.\n")], null, null)
    ).toEqual([[40, 1, "fail"]]);
    // A title inside a chapter (Ode IVb) opens the verse numbered on its line.
    const odes = page(
      40,
      "# s leaf 0040\n# box 1 2 3 4\n{C4}{T}α {S}{1}β\n{S}{2}{=4:2a}γ\n{T}{2!!}{=4:2b}δ\n{T}ε\n{S}{3}ζ\n"
    );
    expect(bookProblems([odes], null, null, 1)).toEqual([]);
    expect(verses([odes])[0].map((r) => [r[1], r[2]])).toEqual([
      [1, "α β"],
      ["2a", "γ"],
      ["2b", "δ ε"],
      [3, "ζ"],
    ]);
    expect(
      messages(
        [page(40, "# s leaf 0040\n# box 1 2 3 4\n{C4}{T}α {S}{1}β\n{T}γ {2}δ\n")],
        null,
        null
      )
    ).toEqual([[40, 2, "fail"]]);
  });

  it("handles Swete's own lettered verses", () => {
    const pj = page(
      40,
      "# s leaf 0040\n# box 1 2 3 4\n{C24}{1}α. {4!}β. {2!}γ. {3}δ. {3a}ε. {5!}ζ. {6}η. {6a}θ. {6b}ι.\n"
    );
    expect(bookProblems([pj], null, null, 1)).toEqual([]);
    expect(verses([pj])[0].map((r) => r[1])).toEqual([1, 4, 2, 3, "3a", 5, 6, "6a", "6b"]);
    const m = (text: string) =>
      messages([page(40, "# s leaf 0040\n# box 1 2 3 4\n" + text + "\n")], null, null);
    expect(m("{C21}{1}α. {2}β. {2a}γ. {2b}δ. {3}ε.")).toEqual([]);
    expect(m("{C21}{1}α. {2a}β.")).toEqual([[40, 1, "fail"]]);
    expect(m("{C21}{1}α. {2}β. {2a}γ. {2a}δ.")).toEqual([[40, 1, "fail"]]);
  });

  it("handles lettered sections", () => {
    const pe = page(
      40,
      "# s leaf 0040\n# box 1 2 3 4\n{CA}{1}α. {2}β. {C1}{1}γ. {C2}{1}δ. {C3}{1}ε. {2}ζ. {CB}{1}η. {2}θ. {C3}{3}ι. {C4}{1}κ. {CC}{1}λ. {CD}{1}μ. {C5}{3!}ν.\n"
    );
    expect(bookProblems([pe], 40, null, 1)).toEqual([]);
    expect(verses([pe])[0].map((r) => [r[0], r[1]])).toEqual([
      ["A", 1],
      ["A", 2],
      [1, 1],
      [2, 1],
      [3, 1],
      [3, 2],
      ["B", 1],
      ["B", 2],
      [3, 3],
      [4, 1],
      ["C", 1],
      ["D", 1],
      [5, 3],
    ]);
    const m = (text: string, opening: number | null) =>
      messages([page(40, "# s leaf 0040\n# box 1 2 3 4\n" + text + "\n")], opening, null);
    expect(m("{CA}{1}α. {C1}{1}β. {CC}{1}γ.", 40)).toEqual([[40, 1, "fail"]]);
    expect(m("{C1}{1}α. {2}β. {CA}{1}γ. {C1}{4}δ.", 40)).toEqual([[40, 1, "fail"]]);
    expect(m("{C1}{1}α. {CA}{1}γ. {C3}{1}δ.", 40)).toEqual([[40, 1, "fail"]]);
    expect(m("{CA}{1}α. {3}β.", 40)).toEqual([[40, 1, "fail"]]);
    expect(m("{2}α. {3}β. {CD}{1}γ. {C5}{3!}δ.", null)).toEqual([]);
    expect(m("α. {C8}{13}β. {14}γ.", null)).toEqual([]);
    expect(m("{C8}{13}β.", null)).toEqual([[40, 1, "fail"]]);
  });

  it("handles combined common numbers and halves", () => {
    expect(
      verses([page(40, "{C38}{1}{=37:4-5}α. {2}{=36:34,36}β. {3}{=37:6}γ.")])[0].map((r) => r[1])
    ).toEqual(["4-5", "34,36", 6]);
    const m = (text: string) =>
      messages([page(40, "# s leaf 0040\n# box 1 2 3 4\n" + text + "\n")], null, null);
    expect(m("{C38}{1}{=37:4-5}α. {2}{=36:34,36}β. {3}{=36:35}γ.")).toEqual([]);
    expect(m("{C38}{1}{=37:4-5}α. {2}{=37:5}β.")).toEqual([[40, 1, "fail"]]);
    expect(m("{C38}{1}{=36:36}α. {2}{=36:34,36}β.")).toEqual([[40, 1, "fail"]]);
    expect(m("{C38}{1}{=37:5-4}α.")).toEqual([[40, 1, "fail"]]);
    expect(m("{C39}{1}{=39:1a}α. {2}{=38:2}β. {3}{=39:1b}γ.")).toEqual([]);
    expect(m("{C38}{1}{=36:36a}α. {2}{=36:34,36b}β.")).toEqual([]);
    expect(m("{C38}{1}{=36:36a}α. {2}{=36:34,36a}β.")).toEqual([[40, 1, "fail"]]);
    expect(
      verses([page(40, "{C10}{1}{=9:17a}α. {2}{=9:17b-19}β. {3}{=9:20}γ.")])[0].map((r) => r[1])
    ).toEqual(["17a", "17b-19", 20]);
    expect(m("{C10}{1}{=9:17a}α. {2}{=9:17b-19}β.")).toEqual([]);
    expect(m("{C10}{1}{=9:17}α. {2}{=9:17b-19}β.")).toEqual([[40, 1, "fail"]]);
    expect(m("{C10}{1}{=9:17b-19}α. {2}{=9:18}β.")).toEqual([[40, 1, "fail"]]);
    expect(m("{C10}{1}{=9:17b,19}α. {2}{=9:18}β.")).toEqual([]);
  });

  it("warns where a Swete verse without {=c:v} lands in another chapter", () => {
    const warnings = (text: string) =>
      bookProblems([page(40, "# s leaf 0040\n# box 1 2 3 4\n" + text)], null, null, 1)
        .filter((p) => p[2] === "warn")
        .map((p) => p[1]);
    expect(warnings("{C36}{25}{=39:17}α.\n{26}β.\n")).toEqual([2]);
    expect(warnings("{C36}{25}{=39:17}α.\n{26}{=39:17}β.\n")).toEqual([]);
    expect(warnings("{C8}{32}{=8:28}α.\n{C9}{1}β.\n")).toEqual([]);
  });

  it("ends a run at an unfinished leaf", () => {
    const problemText = (pages: LeafPage[]) =>
      bookProblems(pages, null, null, 1).map((p) => [p[0], p[2], p[3]]);
    expect(
      problemText([
        page(40, "# s leaf 0040\n# box 1 2 3 4\n{C1}{1}α.\n"),
        page(41, "# s leaf 0041\n# box 1 2 3 4\n{5}β.\n"),
      ])
    ).toEqual([
      [
        41,
        "warn",
        "order checks against earlier leaves skipped: leaf 40 is unfinished (they run once it is done)",
      ],
    ]);
    expect(
      problemText([
        page(40, "# s leaf 0040\n# box 1 2 3 4\n# done 2026-11-27 swete-2\n{C1}{1}α. {2}β.\n"),
        page(41, "# s leaf 0041\n# box 1 2 3 4\nβ.\n"),
        page(42, "# s leaf 0042\n# box 1 2 3 4\n# done 2026-11-27 swete-2\n{2}γ.\n"),
      ])
    ).toEqual([
      [
        42,
        "warn",
        "order checks against earlier leaves skipped: leaf 41 is unfinished (they run once it is done)",
      ],
    ]);
    expect(
      bookProblems(
        [
          page(40, "# s leaf 0040\n# box 1 2 3 4\n# done 2026-11-27 swete-2\n{C1}{1}α.\n"),
          page(41, "# s leaf 0041\n# box 1 2 3 4\n{5}β.\n"),
        ],
        null,
        null,
        1
      ).filter((p) => p[2] === "fail").length
    ).toBe(1);
  });

  it("catches a verse given twice across a missing leaf", () => {
    const fails = bookProblems(
      [
        page(40, "# s leaf 0040\n# box 1 2 3 4\n# done 2026-11-27 swete-2\n{C1}{1}α.\n"),
        page(42, "# s leaf 0042\n# box 1 2 3 4\n# done 2026-11-27 swete-2\n{C1}{1}β.\n"),
      ],
      null,
      null,
      1
    ).filter((p) => p[2] === "fail");
    expect(fails.map((p) => p[0])).toEqual([42, 42]);
    expect(fails.every((p) => p[3].includes("already at leaf 40 line 1"))).toBe(true);
  });
});

describe("decision rows", () => {
  const dr = [
    ["lev", "s", "40", "3", "ὁ", "ὁ", "ὃ", "ὃ", "TODO zoom"],
    ["lev", "s", "40", "5", "Τῇ", "Τῇ", "Γῇ", "Γῇ", "TODO zoom"],
  ];
  it("keeps the rows revision through decide and flag, not a renumbering", () => {
    expect(rowsRevision(dr)).toBe(rowsRevision([[...dr[0].slice(0, 8), "image: rough"], dr[1]]));
    expect(rowsRevision(dr)).toBe(
      rowsRevision([...dr, ["lev", "s", "40", "7", "-", "-", "ω", "ω", "ambiguous"]])
    );
    expect(rowsRevision(dr)).not.toBe(rowsRevision([...dr].reverse()));
  });

  it("maps a printed line to its OCR line", () => {
    const toks: OcrToken[] = ["α", "β", "δ", "ε", "ζ", "η", "θ"].map((t, i): OcrToken => [
      t,
      null,
      [0, 0, 1, 1, 1, 2, 3][i],
    ]);
    expect(ocrLineOf(pageTokens(parsePage("α β γ\nδ ε ζ η\nθ")), toks, 2)).toBe(1);
    expect(ocrLineOf(pageTokens(parsePage("α\nβ")), [], 1)).toBe(null);
  });

  it("allows the keraia only right after the letters", () => {
    expect(
      messages([page(40, "# s leaf 0040\n# box 1 2 3 4\n{C1}{1}ἦσαν ιβʹ πηγαί.\n")], null, null)
    ).toEqual([]);
    expect(
      messages([page(40, "# s leaf 0040\n# box 1 2 3 4\n{C1}{1}κ' στύλους ιβ΄ ʹα.\n")], null, null)
    ).toEqual([[40, 1, "fail"]]);
    expect(pageTokens(parsePage("{C1}{1}ἦσαν ιβʹ, πηγαί")).map((t) => t[0])).toEqual([
      "ἦσαν",
      "ιβʹ,",
      "πηγαί",
    ]);
  });
});

describe("English chapter division", () => {
  it("renumbers the versification.tsv ranges", () => {
    expect(
      englishNumbering(
        [
          [7, 25, "a"],
          [7, 26, "b"],
          [7, 29, "c"],
          [8, 1, "d"],
          [8, "2a", "e"],
          [8, "3-4", "f"],
          [9, 1, "g"],
        ],
        [
          [7, 26, 29, 8, 1],
          [8, 1, 28, 8, 5],
        ]
      )
    ).toEqual([
      [7, 25, "a"],
      [8, 1, "b"],
      [8, 4, "c"],
      [8, 5, "d"],
      [8, "6a", "e"],
      [8, "7-8", "f"],
      [9, 1, "g"],
    ]);
    expect(
      englishNumbering(
        [
          [25, 18, "a"],
          [25, 19, "b"],
          [26, 1, "c"],
          [26, 2, "d"],
        ],
        [[25, 19, 19, 26, 1]]
      )
    ).toEqual([
      [25, 18, "a"],
      [26, 1, "b c"],
      [26, 2, "d"],
    ]);
  });

  // Esther's additions: a lettered section becomes our lettered verses (#67).
  it("letters a lettered section's verses after the verse they follow", () => {
    const range = parseVersificationRow(["esth", "C:1", "C:30", "4:17a"]);
    expect(range).toEqual(["C", 1, 30, 4, 17, true]);
    expect(
      englishNumbering(
        [
          [4, 17, "a"],
          ["C", 1, "b"],
          ["C", 26, "c"],
          ["C", 27, "d"],
          ["C", 30, "e"],
          [5, 3, "f"],
        ],
        [range!]
      )
    ).toEqual([
      [4, 17, "a"],
      [4, "17a", "b"],
      [4, "17z", "c"],
      [4, "17aa", "d"],
      [4, "17dd", "e"],
      [5, 3, "f"],
    ]);
    expect(parseVersificationRow(["exod", "7:26", "7:29", "8:1"])).toEqual([7, 26, 29, 8, 1]);
    expect(parseVersificationRow(["exod", "7:26", "8:2", "8:1"])).toBeNull();
    expect(commonVerse("A", 17, [["A", 1, 17, 1, 1, true]])).toEqual([1, "1q"]);
  });
});

describe("collate's reconciliation", () => {
  const drow = (line: string, a: string, b: string, c: string, chosen: string, basis: string) => [
    "gen",
    "s",
    "40",
    line,
    a,
    b,
    c,
    chosen,
    basis,
  ];
  const crow = (line: number, a: string, b: string, c: string) => ({ line, a, b, c });
  it("keeps, carries over, drops and appends", () => {
    const [matches, decisions, orphans] = reconcile(
      [crow(3, "ὁ", "ὁ", "ὃ"), crow(5, "Τῇ", "Τῇ", "Γῇ"), crow(9, "ἄγε", "ἀγε", "ἄγε")],
      [
        drow("3", "ὁ", "ὁ", "ὃ", "ὃ", "image: rough breathing"),
        drow("5", "Τη", "Τη", "Γῇ", "Γῇ", "image: Γ"),
        drow("7", "x", "y", "ζ", "ζ", "TODO zoom"),
        drow("8", "p", "q", "ω", "ω", "image: omega"),
        drow("8", "-", "-", "ω", "ω", "ambiguous: ink"),
      ]
    );
    expect(matches).toEqual([0, 1, 4]);
    expect(decisions.map((d) => d && [d[3], d[4], d[8]])).toEqual([
      ["3", "ὁ", "image: rough breathing"],
      ["5", "Τῇ", "image: Γ"],
      ["8", "p", "image: omega"],
      ["8", "-", "ambiguous: ink"],
      null,
    ]);
    expect(orphans).toEqual([2, 3]);
  });
  it("follows a line inserted above", () => {
    const [, decisions, orphans] = reconcile(
      [crow(6, "Τῇ", "Τῇ", "Γῇ")],
      [drow("5", "Τῇ", "Τῇ", "Γῇ", "Γῇ", "image: Γ")]
    );
    expect(decisions.map((d) => d?.[3])).toEqual(["6"]);
    expect(orphans).toEqual([]);
  });
  it("lets a TODO row take the page's current reading", () => {
    const [, decisions] = reconcile(
      [crow(4, "ὁ", "ὁ", "ὅ")],
      [drow("4", "ὁ", "ὁ", "ὃ", "ὃ", "TODO zoom")]
    );
    expect(decisions.map((d) => d?.[7])).toEqual(["ὅ"]);
  });
  it("reopens settled rows whose word left their line", () => {
    const toks = pageTokens(parsePage("{C1}{1}καὶ ὅ θεός\nὃ ἐὰν\nὪξ ἐκεῖ.¶\n"));
    const ds = [
      drow("1", "ὅ", "ὅ", "ὁ", "ὃ", "image: d-shape"),
      drow("3", "-", "-", "Ὣξ", "Ὣξ", "ambiguous: rough"),
      drow("3", "-", "-", "Ὢξ", "Ὢξ", "corrected"),
      drow("3", "-", "-", "{2}ἐκεῖ.¶", "{2}ἐκεῖ.¶", "image"),
      drow("2", "-", "-", "Ὢξ", "Ὢξ", "image"),
      drow("3", "-", "-", "Ὢξ", "Ὢξ", "image: re-flagged"),
      drow("1", "-", "-", "θεὸς", "θεὸς", "image"),
    ];
    expect(staleRows(ds, [0, 1, 3, 4, 6], toks)).toEqual([0, 6]);
  });
});

describe("OCR tokens", () => {
  it("joins the question mark after Swete's thin space", () => {
    const l: OcrLine = [
      0,
      10,
      [
        [0, 0, 10, 10, "ἐστιν"],
        [12, 0, 14, 10, ";"],
        [20, 0, 30, 10, "καὶ"],
      ],
    ];
    expect(ocrTokens([l]).map((t) => t[0])).toEqual(["ἐστιν;", "καὶ"]);
  });
});

describe("indentation hints", () => {
  const ocrLine = (y: number, x0: number, ...words: string[]): OcrLine => [
    y,
    y + 60,
    words.map((w, i): Word => [x0 + i * 200, y, x0 + i * 200 + 180, y + 60, w]),
  ];
  const hintPage = parsePage("{C1}{1}καὶ ἦν\nτὸ φῶς\nκαὶ ἐγένετο\n{P}Καὶ εἶπεν\n{S}ὁ θεὸς\n");
  it("judges indents against the flush edge and the neighbors", () => {
    expect(
      indentHints(
        [
          ocrLine(0, 100, "15", "καὶ", "ἦν"),
          ocrLine(70, 300, "τὸ", "φῶς"),
          ocrLine(140, 300, "ἐγένετο"),
          ocrLine(210, 400, "Καὶ", "εἶπεν"),
          ocrLine(280, 300, "ὁ", "θεὸς"),
        ],
        hintPage
      )
    ).toEqual([]);
    expect(
      indentHints(
        [
          ocrLine(0, 300, "καὶ", "ἦν"),
          ocrLine(70, 300, "τὸ", "φῶς"),
          ocrLine(140, 450, "καὶ", "ἐγένετο"),
          ocrLine(210, 300, "Καὶ", "εἶπεν"),
          ocrLine(280, 300, "ὁ", "θεὸς"),
        ],
        hintPage
      )
    ).toEqual([
      "line 3 looks indented in the scan: a new paragraph? (add {P} at its start, or {S} for a line of poetry)",
      "line 4 has {P} but does not look indented: check the image",
    ]);
    expect(
      indentHints(
        [
          ocrLine(0, 300, "καὶ", "ἦν"),
          ocrLine(70, 450, "τὸ", "φῶς"),
          ocrLine(140, 450, "καὶ", "ἐγένετο"),
          ocrLine(210, 300, "Καὶ", "εἶπεν"),
          ocrLine(280, 300, "ὁ", "θεὸς"),
        ],
        hintPage
      )
    ).toEqual(["line 4 has {P} but does not look indented: check the image"]);
    expect(
      indentHints(
        [
          ocrLine(0, 300, "καὶ", "ἦν"),
          ocrLine(70, 450, "τὸ", "φῶς"),
          ocrLine(140, 450, "καὶ", "ἐγένετο"),
          ocrLine(210, 400, "Καὶ", "εἶπεν"),
          ocrLine(280, 300, "καὶ", "ἦν"),
        ],
        parsePage("{C1}{1}καὶ ἦν\nτὸ φῶς\nκαὶ ἐγένετο\n{P}Καὶ εἶπεν\nκαὶ ἦν\n")
      )
    ).toEqual([]);
    expect(
      indentHints(
        [
          ocrLine(0, 300, "καὶ", "ἦν"),
          ocrLine(70, 400, "τὸ", "φῶς"),
          ocrLine(140, 300, "καὶ", "ἐγένετο"),
          ocrLine(210, 400, "Καὶ", "εἶπεν"),
        ],
        parsePage("{C1}{1}καὶ ἦν\n{S}τὸ φῶς\n{P}καὶ ἐγένετο\n{S}Καὶ εἶπεν\n")
      )
    ).toEqual([]);
  });
});

describe("box suggestion", () => {
  const hocrOfLines = (ls: [number, number, ...string[]][]) =>
    "<div class='ocr_page' title='bbox 0 0 2000 3000'>" +
    ls
      .map(
        ([y, x0, ...words]) =>
          `<span class='ocr_line' title="bbox ${x0} ${y} 1900 ${y + 60}">` +
          words
            .map(
              (w, i) =>
                `<span class='ocrx_word' title='bbox ${x0 + i * 220} ${y} ${x0 + i * 220 + 200} ${y + 60}'>${w}</span>`
            )
            .join("") +
          "</span>"
      )
      .join("") +
    "</div>";
  const full = ["καὶ", "εἶπεν", "ὁ", "θεὸς", "Γενηθήτω", "φῶς", "ἐγένετο"];
  it("brings in a short last line and leaves out the head and the apparatus", () => {
    const box = hocrOfLines([
      [100, 800, "ΓΕΝΕΣΙΣ", "ΙΙ"],
      ...[0, 1, 2, 3, 4, 5].map((k): [number, number, ...string[]] => [200 + 72 * k, 300, ...full]),
      [632, 300, "καὶ", "ἐγένετο"],
      ...[0, 1, 2].map((k): [number, number, ...string[]] => [
        780 + 55 * k,
        300,
        "και",
        "ειπεν",
        "ο",
        "θεος",
        "γενηθητω",
        "φως",
      ]),
    ]);
    expect(suggestBox(hocrLines(box), 2000, 3000)).toEqual([175, 717, 275, 1840]);
  });
  it("reaches the longest line of poetry and a last line after a paragraph gap", () => {
    const short = ["καὶ", "εἶπεν", "ὁ", "θεὸς", "φῶς"];
    const box = hocrOfLines([
      ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((k): [number, number, ...string[]] => [
        200 + 72 * k,
        300,
        ...(k === 3 ? full : short),
      ]),
      // 86 px below the last line (pitch 72): a new paragraph
      [200 + 72 * 11 + 60 + 86, 300, ...short],
      [1300, 300, "και", "ειπεν]", "ο", "θεος]", "γενηθητω", "φως"],
    ]);
    expect(suggestBox(hocrLines(box), 2000, 3000)).toEqual([175, 1223, 275, 1840]);
  });
});

describe("Guile primitives the Swete tools use", () => {
  it("hashes strings as Guile 3's string-hash does", () => {
    // Values from Guile 3.0.9: (string-hash s #x1000000).
    const cases: [string, number][] = [
      ["", 11235271],
      ["a", 3776266],
      ["ab", 12693336],
      ["abc", 16347410],
      ["abcd", 2227099],
      ["abcdefg", 6772398],
      ["ὁ", 6986934],
      ["1\tlev\ts\t40\t3\tὁ\tὁ\tὃ", 4634136],
      ["x".repeat(100), 3303585],
    ];
    for (const [s, h] of cases) expect(stringHash(s, 0x1000000)).toBe(h);
  });
  it("writes strings as Guile's ~s does", () => {
    expect(writeString('ἐν "x" \\ \t\n ̓ é')).toBe('"ἐν \\"x\\" \\\\ \\t\\n ̓ é"');
    expect(writeString("\u0000 ​\u{10ffff}")).toBe('"\\x00\\xa0\\u200b\\U10ffff"');
  });
});
