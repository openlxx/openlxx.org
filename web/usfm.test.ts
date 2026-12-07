import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { beforeAll, describe, expect, it } from "vitest";
import {
  additions,
  alternate,
  publishUsfm,
  readable,
  strong,
  tagged,
  USFM_CODES,
  usfmBook,
  type UsfmFile,
} from "./usfm.js";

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
        .replace(/\\va \S+\\va\*/g, "")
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

/** Each sample verse's text out of ZIP, against TEXT, the database's for it. */
function roundTrip(zip: Map<string, string>, rows: { ref: string; text: string }[]) {
  expect(rows.length).toBeGreaterThan(100);
  const books = new Map(Object.entries(FILES).map(([b, f]) => [b, verses(zip.get(f)!)]));
  for (const r of rows) {
    const [book, c, v] = r.ref.split(".");
    expect(books.get(book)!.get(`${c}:${v}`), r.ref).toBe(r.text);
  }
}

describe("the USFM helpers", () => {
  it("marks supplied words as additions", () => {
    expect(additions("In [the] beginning man[na]")).toBe(
      "In \\add the\\add* beginning man\\add na\\add*"
    );
  });

  it("gives the English number only where it differs", () => {
    expect(alternate(1, "1", "genesis.1.1")).toBeNull();
    expect(alternate(9, "22", "psalm.10.1")).toBe("10:1");
    expect(alternate(9, "2", "psalm.9.1")).toBe("1");
    expect(alternate(3, "1", null)).toBeNull();
  });

  it("writes a header, chapters, paragraphs and poetry lines", () => {
    const usfm = usfmBook({ code: "PSA", name: "Psalms", about: "test" }, [
      { chapter: 1, verse: "1", english_ref: "psalm.1.1", lead: null, text: "A" },
      { chapter: 1, verse: "2", english_ref: "psalm.1.2", lead: null, text: "B" },
      { chapter: 2, verse: "1", english_ref: "psalm.3.1", lead: "\\q1", text: "C" },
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
      "\\q1",
      "\\v 1 \\va 3:1\\va* C",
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

  it("writes a readable verse's footnotes as \\f and its supplied words as \\add", () => {
    expect(
      readable(3, "15", "He will crush [your] [head](Or: watch for (it)), and you his heel.")
    ).toBe(
      "He will crush \\add your\\add* head\\f + \\fr 3:15 \\ft Or: watch for (it)\\f*, and you his heel."
    );
    expect(readable(1, "1", "In [the] beginning")).toBe("In \\add the\\add* beginning");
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
    const literal = files.find((f) => f.edition === "literal")!;
    expect(literal.href).toBe("/data/gsb-usfm-literal.zip");
    const zip = unzip(join(out, "data", "gsb-usfm-literal.zip"));
    expect(zip.size).toBe(literal.books);
    const gen = zip.get("01-GEN.usfm")!;
    expect(gen).toMatch(/^\\id GEN Greek Source Bible \(GSB\), literal layer/);
    const conn = await sqlite.open({ filename: DB, driver: sqlite3.Database });
    try {
      const rows = await conn.all<{ ref: string; text: string }[]>(
        `SELECT ref, text FROM translation WHERE layer = 'literal' AND ${SAMPLE}`
      );
      roundTrip(
        zip,
        rows.map((r) => ({ ...r, text: r.text.replace(/[[\]]/g, "") }))
      );
    } finally {
      await conn.close();
    }
    expect(zip.get("25-PSA.usfm")).toContain("\\c 22\n\\q1\n\\v 1 \\va 23:1\\va* ");
    expect(zip.get("17-ESG.usfm")).toContain("\\v 1a \\va 11:2\\va* ");
    expect(zip.get("16-EZR.usfm")).toContain("\\c 11\n\\p\n\\v 1 \\va 1:1\\va* ");
  });

  it("round-trips the Greek: each verse's words and punctuation are the database's", async () => {
    const greek = files.find((f) => f.edition === "greek")!;
    const zip = unzip(join(out, "data", "gsb-usfm-greek.zip"));
    expect(zip.size).toBe(greek.books);
    const conn = await sqlite.open({ filename: DB, driver: sqlite3.Database });
    try {
      roundTrip(
        zip,
        await conn.all<{ ref: string; text: string }[]>(
          `SELECT ref, greek AS text FROM verses WHERE ${SAMPLE}`
        )
      );
    } finally {
      await conn.close();
    }
    expect(zip.get("01-GEN.usfm")).toContain(
      '\\v 1 \\w ΕΝ|lemma="ἐν" x-morph="PREP"\\w* \\w ΑΡΧΗ|lemma="ἀρχή" strong="G0746" x-morph="N-DSF"\\w* '
    );
    // Swete's printed lines: a psalm's title, then its lines and indented lines.
    expect(zip.get("25-PSA.usfm")).toMatch(/\\c 3\n\\d\n\\v 1 [^\n]+\n\\q1\n\\v 2 [^\n]+\n\\q2 /);
  });

  it("publishes the readable edition only once the council has accepted verses", async () => {
    const conn = await sqlite.open({ filename: DB, driver: sqlite3.Database });
    try {
      const { n } = (await conn.get<{ n: number }>(
        "SELECT count(*) AS n FROM translation WHERE layer = 'readable' AND status = 'reviewed'"
      ))!;
      const file = files.find((f) => f.edition === "readable");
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
