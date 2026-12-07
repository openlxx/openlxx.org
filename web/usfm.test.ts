import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { beforeAll, describe, expect, it } from "vitest";
import {
  additions,
  aligned,
  chapters,
  plain,
  readable,
  strong,
  tagged,
  USFM_CODES,
  usfmBook,
  usfmFiles,
} from "./usfm.js";
import { publishUsfm, type UsfmFile } from "./data.js";
import type { UsjElement, UsjNode } from "./usx.js";

const DB = join(import.meta.dirname, "..", "build", "gsb", "gsb.sqlite");

/** A zip's entries by name, read from its central directory. */
function unzip(path: string): Map<string, string> {
  const zip = readFileSync(path);
  const end = zip.length - 22;
  expect(zip.readUInt32LE(end)).toBe(0x06054b50);
  const files = new Map<string, string>();
  let at = zip.readUInt32LE(end + 16);
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    const size = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const name = zip.toString("utf8", at + 46, at + 46 + nameLength);
    const local = zip.readUInt32LE(at + 42);
    expect(zip.readUInt32LE(local)).toBe(0x04034b50);
    const data = local + 30 + zip.readUInt16LE(local + 26);
    files.set(name, inflateRawSync(zip.subarray(data, data + size)).toString());
    at += 46 + nameLength;
  }
  return files;
}

/** A book's verses back out of its USFM, "c:v" to the text with the markup stripped. */
function verses(usfm: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const chunk of usfm.split(/^\\c /m).slice(1)) {
    const chapter = chunk.slice(0, chunk.indexOf("\n"));
    for (const part of chunk.split(/\\v /).slice(1)) {
      const verse = part.slice(0, part.indexOf(" "));
      const text = part
        .slice(verse.length)
        .replace(/\\v[ap] \S+\\v[ap]\*/g, "")
        .replace(/\\zaln-s \|[^\\]*\\\*|\\zaln-e\\\*/g, "")
        .replace(/\\w ([^|]+)\|[^\\]*\\w\*/g, "$1")
        .replace(/\\add\*?/g, "")
        .replace(/\\(q1|q2|d|p)(?=\s|$)/g, "")
        .replace(/\s+/g, " ")
        .trim();
      out.set(`${chapter}:${verse}`, text);
    }
  }
  return out;
}

/** The chapters the round trips check: Genesis 1, Psalm 22 (Septuagint numbering), Esther A, Daniel 3. */
const SAMPLE =
  "(ref LIKE 'gen.1.%' OR ref LIKE 'ps.22.%' OR ref LIKE 'esth.1.1_' OR ref LIKE 'dan.3.%')";
const FILES: Readonly<Record<string, string>> = {
  gen: "01-GEN.usfm",
  ps: "25-PSA.usfm",
  esth: "17-ESG.usfm",
  dan: "55-DAG.usfm",
};

/** Where a verse is in the USFM: our c:v, or for an addition to Esther (Swete's A:1) chapter 11-16 and Swete's verse. */
function at(ref: string, swete: string | null): string {
  const add = /^([A-F]):(\d+)$/.exec(swete ?? "");
  return add ? `${11 + "ABCDEF".indexOf(add[1])}:${add[2]}` : ref.split(".").slice(1).join(":");
}

/** Each sample verse's text out of ZIP, against TEXT, the database's for it. */
function roundTrip(
  zip: Map<string, string>,
  rows: { ref: string; swete_ref: string | null; text: string }[],
  format: "usfm" | "usx" | "usj" = "usfm"
) {
  expect(rows.length).toBeGreaterThan(100);
  const read = { usfm: verses, usx: usxVerses, usj: usjVerses }[format];
  const books = new Map(
    Object.entries(FILES).map(([b, f]) => [b, read(zip.get(f.replace(/usfm$/, format))!)])
  );
  for (const r of rows)
    expect(books.get(r.ref.split(".")[0])!.get(at(r.ref, r.swete_ref)), r.ref).toBe(r.text);
}

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

/** A book's verses back out of its USJ, "c:v" to the text, notes left out. */
function usjVerses(json: string): Map<string, string> {
  const out = new Map<string, string>();
  let sid = "";
  const walk = (nodes: readonly UsjNode[]) => {
    for (const n of nodes) {
      if (typeof n === "string") out.set(sid, (out.get(sid) ?? "") + n);
      else if (n.type === "verse") sid = (n.sid as string).split(" ")[1];
      else if (n.type === "chapter") sid = "";
      else if (n.type !== "note") {
        // A paragraph's line break is a space, as in USFM.
        if (n.type === "para") out.set(sid, (out.get(sid) ?? "") + " ");
        walk(n.content ?? []);
      }
    }
  };
  walk((JSON.parse(json) as UsjElement).content!);
  return new Map([...out].map(([k, v]) => [k, tidy(v)]));
}

/** A book's verses back out of its USX, "c:v" to the text. */
function usxVerses(xml: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of xml.split(/<verse number="[^"]*" style="v"[^>]*? sid="/).slice(1)) {
    const sid = part.slice(0, part.indexOf('"')).split(" ")[1];
    const text = part
      .slice(part.indexOf("/>") + 2)
      .split(/<verse eid=|<chapter /)[0]
      .replace(/<note .*?<\/note>/g, "")
      .replace(/<\/?para[^>]*>/g, " ")
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&");
    out.set(sid, tidy(text));
  }
  return out;
}

describe("the USFM helpers", () => {
  it("marks supplied words as additions", () => {
    expect(additions("In [the] beginning man[na]")).toBe(
      "In \\add the\\add* beginning man\\add na\\add*"
    );
  });

  it("makes a verse label USFM rejects a plain number", () => {
    expect(plain("1a")).toBe("1a");
    expect(plain("17b-19")).toBe("17b-19");
    expect(plain("34,36b")).toBe("34");
    expect(plain("17aa")).toBe("17");
  });

  const verse = (
    chapter: number,
    verse: string,
    swete_ref: string | null,
    english_ref: string | null
  ) => ({ chapter, verse, swete_ref, english_ref, lead: null, text: `${chapter}:${verse}` });
  const numbers = (vs: ReturnType<typeof verse>[]) =>
    chapters(vs).map((c) => [c.c, c.ca, c.cp, c.verses.map((v) => [v.v, v.va, v.vp])]);

  it("carries Swete's number in \\vp and the English in \\ca and \\va, where they differ", () => {
    expect(
      numbers([
        verse(9, "1", "9:1", "psalm.9.1"),
        verse(9, "2", "9:2", "psalm.9.1"),
        verse(9, "22", "9:22", "psalm.10.1"),
        verse(22, "1", "22:1", "psalm.23.1"),
        verse(22, "2", "22:2", "psalm.23.1"),
        verse(37, "4-5", "38:4", "exodus.37.4-5"),
        verse(37, "6", "37:5", "exodus.37.6"),
        verse(3, "1", null, null),
      ])
    ).toEqual([
      [
        9,
        null,
        null,
        [
          ["1", null, null],
          ["2", "1", null],
          // English Psalm 10: \va takes no chapter.
          ["22", null, null],
        ],
      ],
      [
        22,
        "23",
        null,
        [
          ["1", null, null],
          ["2", "1", null],
        ],
      ],
      [
        37,
        null,
        null,
        [
          ["4-5", null, "38:4"],
          ["6", null, "5"],
        ],
      ],
      [3, null, null, [["1", null, null]]],
    ]);
  });

  it("writes a label USFM rejects as its number, the label in \\vp, and returns a stray verse to its chapter", () => {
    expect(
      numbers([
        verse(36, "8", "37:1", "exodus.36.8"),
        verse(37, "1", "38:1", "exodus.37.1"),
        verse(36, "34,36b", "38:18", "exodus.36.34,36b"),
      ])
    ).toEqual([
      [
        36,
        null,
        null,
        [
          ["8", null, "37:1"],
          ["34", null, "34,36b"],
        ],
      ],
      [37, null, null, [["1", null, "38:1"]]],
    ]);
  });

  it("makes Esther's additions chapters 11-16, \\cp A-F, each after the chapter it is printed in", () => {
    expect(
      numbers([
        verse(1, "1a", "A:1", "esther.11.2"),
        verse(1, "1q", "A:17", "esther.12.6"),
        verse(1, "1", "1:1", "esther.1.1"),
        verse(3, "13", "3:13", "esther.3.13"),
        verse(3, "13a", "B:1", "esther.13.1"),
        verse(3, "14", "3:14", "esther.3.14"),
        verse(4, "17dd", "C:30", "esther.14.19"),
      ])
    ).toEqual([
      [
        11,
        null,
        "A",
        [
          ["1", "2", null],
          ["17", null, null],
        ],
      ],
      [1, null, null, [["1", null, null]]],
      [
        3,
        null,
        null,
        [
          ["13", null, null],
          ["14", null, null],
        ],
      ],
      [12, "13", "B", [["1", null, null]]],
      [13, "14", "C", [["30", "19", null]]],
    ]);
  });

  it("writes a header, chapters, paragraphs and poetry lines", () => {
    const usfm = usfmBook({ code: "PSA", name: "Psalms", about: "test" }, [
      { ...verse(1, "1", "1:1", "psalm.1.1"), text: "A" },
      { ...verse(1, "2", "1:2", "psalm.1.2"), text: "B" },
      { ...verse(2, "1", "2:1", "psalm.3.1"), lead: "\\q1", text: "C" },
    ]);
    expect(usfm.split("\n")).toEqual([
      "\\id PSA Greek Source Bible (GSB), test",
      "\\usfm 3.0",
      "\\ide UTF-8",
      expect.stringContaining("CC0"),
      expect.stringContaining("Incomplete"),
      "\\h Psalms",
      "\\toc1 Psalms",
      "\\toc2 Psalms",
      "\\toc3 PSA",
      "\\mt1 Psalms",
      "\\c 1",
      "\\p",
      "\\v 1 A",
      "\\v 2 B",
      "\\c 2",
      "\\ca 3\\ca*",
      "\\q1",
      "\\v 1 C",
      "",
    ]);
  });

  it("tags a Greek word with its lemma, Strong's number and parsing, punctuation outside", () => {
    expect(strong("G746")).toBe("G0746");
    expect(strong("G5624")).toBe("G5624");
    expect(
      tagged({ pre: "(", word: "ἀρχῇ", post: ",", lemma: "ἀρχή", strong: "G746", morph: "N-DSF" })
    ).toBe('(\\w ἀρχῇ|lemma="ἀρχή" strong="G0746" x-morph="N-DSF"\\w*,');
    expect(
      tagged({ pre: null, word: "ΛΙΘ", post: null, lemma: null, strong: null, morph: null })
    ).toBe("ΛΙΘ");
  });

  it("aligns each English segment to its Greek words with USFM 3 milestones", () => {
    const greek = [
      { n: 1, word: "ἐν" },
      { n: 2, word: "ἀρχῇ" },
      { n: 3, word: "ἐν" },
    ];
    const w = (n: number, strong: string | null) => ({
      ...greek[n - 1],
      lemma: "λ",
      strong,
      morph: "PREP",
    });
    expect(
      aligned(greek, [
        { text: "In", greek: [w(1, "G1722")] },
        { text: "[the] beginning in", greek: [w(2, null), w(3, null)] },
        { text: "[it].", greek: [] },
      ])
    ).toBe(
      '\\zaln-s |x-strong="G1722" x-lemma="λ" x-morph="PREP" x-occurrence="1" x-occurrences="2" x-content="ἐν"\\*\\w In|x-occurrence="1" x-occurrences="1"\\w*\\zaln-e\\* ' +
        '\\zaln-s |x-lemma="λ" x-morph="PREP" x-occurrence="1" x-occurrences="1" x-content="ἀρχῇ"\\*\\zaln-s |x-lemma="λ" x-morph="PREP" x-occurrence="2" x-occurrences="2" x-content="ἐν"\\*' +
        '\\add the\\add* \\w beginning|x-occurrence="1" x-occurrences="1"\\w* \\w in|x-occurrence="1" x-occurrences="1"\\w*\\zaln-e\\*\\zaln-e\\* \\add it\\add*.'
    );
  });

  it("writes a readable verse's footnotes as \\f and its supplied words as \\add", () => {
    expect(
      readable(3, "15", "He will crush [your] [head](Or: watch for (it)), and you his heel.")
    ).toBe(
      "He will crush \\add your\\add* head\\f + \\fr 3:15 \\ft Or: watch for (it)\\f*, and you his heel."
    );
    expect(readable(1, "1", "In [the] beginning")).toBe("In \\add the\\add* beginning");
  });

  it("makes Psalm 151 its own book, PS2, its chapter printed as 151", () => {
    const files = usfmFiles({ id: "ps", nn: "25", english: "Psalms" }, [
      verse(150, "6", "150:6", "psalm.150.6"),
      verse(151, "1", "151:1", null),
    ]);
    expect(files.map((f) => [f.file, f.code, f.name, f.verses.length])).toEqual([
      ["25-PSA.usfm", "PSA", "Psalms", 1],
      ["25-PS2.usfm", "PS2", "Psalm 151", 1],
    ]);
    expect(usfmBook({ code: "PS2", name: "Psalm 151", about: "test" }, files[1].verses)).toContain(
      "\\c 1\n\\cp 151\n\\p\n\\v 1 151:1"
    );
    expect(usfmFiles({ id: "sir-prol", nn: "40", english: "Prologue" }, files[0].verses)).toEqual(
      []
    );
  });

  it("never uses 2ES, the Latin 4 Ezra, and gives each code once", () => {
    expect([...USFM_CODES.values()]).not.toContain("2ES");
    expect(new Set(USFM_CODES.values()).size).toBe(USFM_CODES.size);
  });
});

describe("the USFM editions, /data/gsb-usfm-*.zip", () => {
  let files: UsfmFile[];
  let out: string;
  beforeAll(async () => {
    if (!existsSync(DB)) throw new Error(`${DB} is missing: run \`make gsb/db\` first.`);
    out = mkdtempSync(join(tmpdir(), "usfm-"));
    files = await publishUsfm(DB, out);
  }, 120_000);

  it("gives every transcribed book a code, but Sirach's prologue and Sinaiticus Tobit", async () => {
    const conn = await sqlite.open({ filename: DB, driver: sqlite3.Database });
    try {
      const books = await conn.all<{ book: string }[]>(
        "SELECT DISTINCT v.book FROM verses v JOIN books b ON b.id = v.book AND b.testament = 'OT'"
      );
      for (const { book } of books)
        if (book !== "sir-prol" && book !== "tob-s")
          expect(USFM_CODES.get(book), book).toBeTruthy();
    } finally {
      await conn.close();
    }
  });

  it("round-trips the literal layer: each verse's text is the database's", async () => {
    const literal = files.find((f) => f.edition === "literal" && f.format === "usfm")!;
    expect(literal.href).toBe("/data/gsb-usfm-literal.zip");
    const zip = unzip(join(out, "data", "gsb-usfm-literal.zip"));
    expect(zip.size).toBe(literal.books);
    const gen = zip.get("01-GEN.usfm")!;
    expect(gen).toMatch(/^\\id GEN Greek Source Bible \(GSB\), literal layer/);
    const conn = await sqlite.open({ filename: DB, driver: sqlite3.Database });
    try {
      const rows = await conn.all<{ ref: string; swete_ref: string | null; text: string }[]>(
        `SELECT ref, v.swete_ref, t.text FROM translation t JOIN verses v USING (ref) WHERE layer = 'literal' AND ${SAMPLE}`
      );
      roundTrip(
        zip,
        rows.map((r) => ({ ...r, text: r.text.replace(/[[\]]/g, "") }))
      );
    } finally {
      await conn.close();
    }
    expect(zip.get("25-PSA.usfm")).toContain("\\c 22\n\\ca 23\\ca*\n\\q1\n\\v 1 ");
    expect(zip.get("25-PSA.usfm")).not.toContain("\\c 151");
    expect(zip.get("17-ESG.usfm")).toMatch(/^\\c 11\n\\cp A\n\\p\n\\v 1 \\va 2\\va\* /m);
    expect(zip.get("16-EZR.usfm")).toContain("\\c 11\n\\ca 1\\ca*\n\\p\n\\v 1 ");
    expect(zip.get("02-EXO.usfm")).toContain("\\v 34 \\vp 34,36b\\vp* ");
  });

  it("numbers every chapter once and every verse as USFM accepts it, once per chapter", () => {
    for (const [file, usfm] of unzip(join(out, "data", "gsb-usfm-literal.zip"))) {
      const cs = [...usfm.matchAll(/^\\c (\S+)/gm)].map((m) => m[1]);
      expect(new Set(cs).size, file).toBe(cs.length);
      for (const chunk of usfm.split(/^\\c /m).slice(1)) {
        const vs = [...chunk.matchAll(/\\v (\S+)/g)].map((m) => m[1]);
        expect(new Set(vs).size, `${file} ${chunk.slice(0, 3)}`).toBe(vs.length);
        for (const v of vs) expect(v, file).toMatch(/^\d+[a-z]?(-\d+[a-z]?)?$/);
      }
    }
  });

  it("round-trips the Greek: each verse's words and punctuation are the database's", async () => {
    const greek = files.find((f) => f.edition === "greek" && f.format === "usfm")!;
    const zip = unzip(join(out, "data", "gsb-usfm-greek.zip"));
    expect(zip.size).toBe(greek.books);
    const conn = await sqlite.open({ filename: DB, driver: sqlite3.Database });
    try {
      roundTrip(
        zip,
        await conn.all<{ ref: string; swete_ref: string | null; text: string }[]>(
          `SELECT ref, swete_ref, greek AS text FROM verses WHERE ${SAMPLE}`
        )
      );
    } finally {
      await conn.close();
    }
    expect(zip.get("01-GEN.usfm")).toContain(
      '\\v 1 \\w ΕΝ|lemma="ἐν" x-morph="PREP"\\w* \\w ΑΡΧΗ|lemma="ἀρχή" strong="G0746" x-morph="N-DSF"\\w* '
    );
    expect(zip.get("25-PS2.usfm")).toContain("\\c 1\n\\cp 151\n");
    // Swete's printed lines: a psalm's title, then its lines and indented lines.
    expect(zip.get("25-PSA.usfm")).toMatch(/\\c 3\n\\p\n\\v 1 [^\n]+\n\\q1\n\\v 2 [^\n]+\n\\q2 /);
  });

  it("writes the same chapters as USX and USJ: each verse's text is the database's", async () => {
    const conn = await sqlite.open({ filename: DB, driver: sqlite3.Database });
    try {
      const literal = (
        await conn.all<{ ref: string; swete_ref: string | null; text: string }[]>(
          `SELECT ref, v.swete_ref, t.text FROM translation t JOIN verses v USING (ref) WHERE layer = 'literal' AND ${SAMPLE}`
        )
      ).map((r) => ({ ...r, text: r.text.replace(/[[\]]/g, "") }));
      const greek = await conn.all<{ ref: string; swete_ref: string | null; text: string }[]>(
        `SELECT ref, swete_ref, greek AS text FROM verses WHERE ${SAMPLE}`
      );
      for (const format of ["usx", "usj"] as const) {
        for (const [edition, rows] of [
          ["literal", literal],
          ["greek", greek],
          ["aligned", literal],
        ] as const) {
          const file = files.find((f) => f.edition === edition && f.format === format)!;
          expect(file.href).toBe(`/data/gsb-${format}-${edition}.zip`);
          const zip = unzip(join(out, file.href));
          expect(zip.size).toBe(file.books);
          roundTrip(zip, rows, format);
        }
      }
    } finally {
      await conn.close();
    }
    const esg = unzip(join(out, "data", "gsb-usx-literal.zip")).get("17-ESG.usx")!;
    expect(esg).toMatch(/^<\?xml version="1.0" encoding="utf-8"\?>\n<usx version="3.1">\n/);
    expect(esg).toContain(
      '<chapter number="11" style="c" sid="ESG 11" pubnumber="A"/>\n<para style="p"><verse number="1" style="v" altnumber="2" sid="ESG 11:1"/>'
    );
    const gen = JSON.parse(unzip(join(out, "data", "gsb-usj-greek.zip")).get("01-GEN.usj")!);
    expect(gen.content[0]).toEqual({
      type: "book",
      marker: "id",
      code: "GEN",
      content: [expect.stringContaining("Greek Source Bible (GSB), Greek")],
    });
    expect(gen.content).toContainEqual(
      expect.objectContaining({ type: "chapter", number: "1", sid: "GEN 1" })
    );
  });

  it("aligns the literal layer to the Greek: each verse's text is the literal's", async () => {
    const file = files.find((f) => f.edition === "aligned" && f.format === "usfm")!;
    expect(file.href).toBe("/data/gsb-usfm-aligned.zip");
    const zip = unzip(join(out, file.href));
    const conn = await sqlite.open({ filename: DB, driver: sqlite3.Database });
    try {
      const rows = await conn.all<{ ref: string; swete_ref: string | null; text: string }[]>(
        `SELECT ref, v.swete_ref, t.text FROM translation t JOIN verses v USING (ref) WHERE layer = 'literal' AND ${SAMPLE}`
      );
      roundTrip(
        zip,
        rows.map((r) => ({ ...r, text: r.text.replace(/[[\]]/g, "") }))
      );
    } finally {
      await conn.close();
    }
    expect(zip.get("01-GEN.usfm")).toContain(
      '\\v 1 \\zaln-s |x-lemma="ἐν" x-morph="PREP" x-occurrence="1" x-occurrences="1" x-content="ΕΝ"\\*\\w In|x-occurrence="1" x-occurrences="1"\\w*\\zaln-e\\* \\zaln-s |x-strong="G0746" x-lemma="ἀρχή" x-morph="N-DSF" x-occurrence="1" x-occurrences="1" x-content="ΑΡΧΗ"\\*\\w beginning|x-occurrence="1" x-occurrences="1"\\w*\\zaln-e\\* '
    );
  });

  it("publishes the readable edition only once the council has accepted verses", async () => {
    const conn = await sqlite.open({ filename: DB, driver: sqlite3.Database });
    try {
      const { n } = (await conn.get<{ n: number }>(
        "SELECT count(*) AS n FROM translation WHERE layer = 'readable' AND status = 'reviewed'"
      ))!;
      const file = files.find((f) => f.edition === "readable" && f.format === "usfm");
      expect(file === undefined).toBe(n === 0);
      expect(existsSync(join(out, "data", "gsb-usfm-readable.zip"))).toBe(n > 0);
    } finally {
      await conn.close();
    }
  });

  it("is the same bytes from the same database", async () => {
    const again = mkdtempSync(join(tmpdir(), "usfm-"));
    await publishUsfm(DB, again);
    for (const f of files)
      expect(readFileSync(join(again, f.href)).equals(readFileSync(join(out, f.href)))).toBe(true);
  }, 120_000);
});
