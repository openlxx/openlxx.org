// The translation as USFM 3 (#293): one file per book, NN-CODE.usfm, zipped
// per edition as /data/gsb-usfm-<edition>.zip. Built from the database at
// build time by web/data.ts, one book at a time (the server's 512 MB heap,
// #57). Untranslated verses are left out, so software shows a gap, not an
// empty verse. \c and \v carry our ref's numbers (the site's and gsb.txt's);
// where English Bibles number a verse otherwise (#67) it is carried as \va.
// The same database gives the same bytes.
import { closeSync, mkdirSync, openSync, rmSync, writeSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { parseFootnotes } from "../src/council/footnotes.js";
import { DATA, type DataFile } from "./src/page.js";

/**
 * Our book ids to USFM book codes. The Septuagint's 2 Esdras is one book here
 * (Swete's chapters 1-23), so EZR: never 2ES, which is the Latin 4 Ezra.
 * Greek Esther and Daniel are ESG and DAG; Psalm 151 stays chapter 151 of PSA.
 */
export const USFM_CODES: ReadonlyMap<string, string> = new Map([
  ["gen", "GEN"],
  ["exod", "EXO"],
  ["lev", "LEV"],
  ["num", "NUM"],
  ["deut", "DEU"],
  ["josh", "JOS"],
  ["judg", "JDG"],
  ["ruth", "RUT"],
  ["1kgdms", "1SA"],
  ["2kgdms", "2SA"],
  ["3kgdms", "1KI"],
  ["4kgdms", "2KI"],
  ["1chr", "1CH"],
  ["2chr", "2CH"],
  ["1esd", "1ES"],
  ["2esd", "EZR"],
  ["esth", "ESG"],
  ["jdt", "JDT"],
  ["tob", "TOB"],
  ["1macc", "1MA"],
  ["2macc", "2MA"],
  ["3macc", "3MA"],
  ["4macc", "4MA"],
  ["ps", "PSA"],
  ["odes", "ODA"],
  ["prov", "PRO"],
  ["eccl", "ECC"],
  ["song", "SNG"],
  ["job", "JOB"],
  ["wis", "WIS"],
  ["sir", "SIR"],
  ["pssol", "PSS"],
  ["hos", "HOS"],
  ["amos", "AMO"],
  ["mic", "MIC"],
  ["joel", "JOL"],
  ["obad", "OBA"],
  ["jonah", "JON"],
  ["nah", "NAM"],
  ["hab", "HAB"],
  ["zeph", "ZEP"],
  ["hag", "HAG"],
  ["zech", "ZEC"],
  ["mal", "MAL"],
  ["isa", "ISA"],
  ["jer", "JER"],
  ["bar", "BAR"],
  ["lam", "LAM"],
  ["epjer", "LJE"],
  ["ezek", "EZK"],
  ["sus", "SUS"],
  ["dan", "DAG"],
  ["bel", "BEL"],
  // ponytail: no code yet for Sirach's prologue (sir-prol) or Sinaiticus
  // Tobit (tob-s, comparison only); neither is transcribed. The owner decides
  // where they go (#293) before either is: until then they are left out.
]);

/** One verse as an edition writes it: its numbers and its USFM. */
export interface UsfmVerse {
  readonly chapter: number;
  readonly verse: string;
  /** 'psalm.23.1': the English Bible number, null where they have none. */
  readonly english_ref: string | null;
  /** The paragraph marker the verse starts with (a poetry line, \q1), or null to run on in prose (\p). */
  readonly lead: string | null;
  readonly text: string;
}

/** The English number as \va takes it, where it differs: "1" in the same chapter, "23:1" in another. */
export function alternate(chapter: number, verse: string, english: string | null): string | null {
  if (english === null) return null;
  const [, c, v] = english.split(".");
  if (Number(c) === chapter) return v === verse ? null : v;
  return `${c}:${v}`;
}

/** Supplied words, [in brackets], as USFM's translator's additions. */
export const additions = (text: string) => text.replace(/\[([^\]]*)\]/g, "\\add $1\\add*");

export interface UsfmHead {
  readonly code: string;
  readonly name: string;
  /** What the edition is, for \id and \rem. */
  readonly about: string;
}

/** A book's USFM: the header, then each verse, a \c at each new chapter. */
export function usfmBook(head: UsfmHead, verses: Iterable<UsfmVerse>): string {
  const out = [
    `\\id ${head.code} Greek Source Bible (GSB), ${head.about}`,
    "\\usfm 3.0",
    "\\ide UTF-8",
    "\\rem Public domain (CC0): no permission or attribution needed. Source and latest version: https://openlxx.org",
    "\\rem Incomplete: only the verses translated so far are here; the rest are left out.",
    `\\h ${head.name}`,
    `\\toc1 ${head.name}`,
    `\\toc2 ${head.name}`,
    `\\toc3 ${head.code}`,
    `\\mt1 ${head.name}`,
  ];
  let chapter = 0;
  let para = "";
  for (const v of verses) {
    if (v.chapter !== chapter) {
      chapter = v.chapter;
      para = "";
      out.push(`\\c ${chapter}`);
    }
    if (v.lead !== null) {
      out.push(v.lead);
      para = v.lead;
    } else if (para !== "\\p") {
      out.push("\\p");
      para = "\\p";
    }
    const va = alternate(v.chapter, v.verse, v.english_ref);
    out.push(`\\v ${v.verse} ${va === null ? "" : `\\va ${va}\\va* `}${v.text}`);
  }
  return out.join("\n") + "\n";
}

/** A zip written one entry at a time (deflated, no timestamps), so a whole edition is never in memory. */
export function zipWriter(path: string) {
  const fd = openSync(path, "w");
  const central: Buffer[] = [];
  let offset = 0;
  let count = 0;
  const write = (b: Buffer) => {
    writeSync(fd, b);
    offset += b.length;
  };
  return {
    add(name: string, text: string) {
      const data = Buffer.from(text);
      const packed = deflateRawSync(data, { level: 9 });
      const file = Buffer.from(name);
      // The fields local and central headers share: version 2.0, UTF-8 names,
      // deflate, 1980-01-01 00:00, CRC-32, sizes, the name's length.
      const common = Buffer.alloc(26);
      common.writeUInt16LE(20, 0);
      common.writeUInt16LE(0x0800, 2);
      common.writeUInt16LE(8, 4);
      common.writeUInt16LE(0, 6);
      common.writeUInt16LE(0x21, 8);
      common.writeUInt32LE(crc32(data), 10);
      common.writeUInt32LE(packed.length, 14);
      common.writeUInt32LE(data.length, 18);
      common.writeUInt16LE(file.length, 22);
      const local = Buffer.alloc(4);
      local.writeUInt32LE(0x04034b50);
      const entry = Buffer.alloc(46);
      entry.writeUInt32LE(0x02014b50, 0);
      entry.writeUInt16LE(20, 4);
      common.copy(entry, 6);
      entry.writeUInt32LE(offset, 42);
      central.push(entry, file);
      count++;
      write(Buffer.concat([local, common, file, packed]));
    },
    close(): number {
      const start = offset;
      const dir = Buffer.concat(central);
      write(dir);
      const end = Buffer.alloc(22);
      end.writeUInt32LE(0x06054b50, 0);
      end.writeUInt16LE(count, 8);
      end.writeUInt16LE(count, 10);
      end.writeUInt32LE(dir.length, 12);
      end.writeUInt32LE(start, 16);
      write(end);
      closeSync(fd);
      return offset;
    },
  };
}

type Db = sqlite.Database;

/** An edition: what it is, and a book's verses from the database. */
interface Edition {
  readonly name: string;
  readonly about: string;
  readonly verses: (db: Db, book: string) => Promise<UsfmVerse[]>;
}

/** A Greek word's row, with the lemma the literal layer used where it has one. */
interface WordRow {
  ref: string;
  n: number;
  pre: string | null;
  word: string;
  post: string | null;
  lemma: string | null;
  strong: string | null;
  morph: string | null;
}

interface VerseCols {
  ref: string;
  chapter: number;
  verse: string;
  english_ref: string | null;
}

/** Strong's number as USFM writes it, four digits: G746 as G0746. */
export const strong = (s: string) =>
  s.replace(/^G(\d+)$/, (_, d: string) => `G${d.padStart(4, "0")}`);

/** A word as \w with its lemma, Strong's number and parsing, its punctuation outside. */
export function tagged(w: Omit<WordRow, "ref" | "n">): string {
  const attrs = [
    w.lemma && `lemma="${w.lemma}"`,
    w.strong && `strong="${strong(w.strong)}"`,
    w.morph && `x-morph="${w.morph}"`,
  ].filter(Boolean);
  const word = attrs.length ? `\\w ${w.word}|${attrs.join(" ")}\\w*` : w.word;
  return `${w.pre ?? ""}${word}${w.post ?? ""}`;
}

/** Swete's printed lines (verse_lines.kind) as USFM: a line, an indented line, a psalm title. */
const LINE: Readonly<Record<string, string>> = { S: "\\q1", S1: "\\q2", T: "\\d" };

/** Whether a verse is set as poetry: it has printed lines (verse_lines). */
const POETRY = "EXISTS (SELECT 1 FROM verse_lines l WHERE l.ref = v.ref) AS poetry";

/** A readable verse's text: supplied words as \add, its footnotes (#259) as \f at the words they follow. */
export const readable = (chapter: number, verse: string, text: string) =>
  parseFootnotes(text)
    .pieces.map((p) =>
      typeof p === "string"
        ? additions(p)
        : `${additions(p.words)}\\f + \\fr ${chapter}:${verse} \\ft ${additions(p.note)}\\f*`
    )
    .join("");

export const EDITIONS: readonly Edition[] = [
  {
    name: "readable",
    about:
      "readable layer: the English the review council has accepted, translated from the Septuagint, Swete's text.",
    async verses(db, book) {
      const rows = await db.all<(VerseCols & { poetry: number; text: string })[]>(
        `SELECT v.ref, v.chapter, v.verse, v.english_ref, ${POETRY}, t.text
         FROM verses v JOIN translation t ON t.ref = v.ref AND t.layer = 'readable' AND t.status = 'reviewed'
         WHERE v.book = ? ORDER BY v.id`,
        book
      );
      return rows.map((r) => ({
        chapter: r.chapter,
        verse: r.verse,
        english_ref: r.english_ref,
        lead: r.poetry ? "\\q1" : null,
        text: readable(r.chapter, r.verse, r.text),
      }));
    },
  },
  {
    name: "literal",
    about:
      "literal layer: a hyper-literal English translation of the Septuagint, Swete's text. Supplied words are marked as translator's additions.",
    async verses(db, book) {
      const rows = await db.all<
        {
          chapter: number;
          verse: string;
          english_ref: string | null;
          poetry: number;
          text: string;
        }[]
      >(
        `SELECT v.chapter, v.verse, v.english_ref, ${POETRY}, t.text
         FROM verses v JOIN translation t ON t.ref = v.ref AND t.layer = 'literal'
         WHERE v.book = ? ORDER BY v.id`,
        book
      );
      return rows.map((r) => ({
        chapter: r.chapter,
        verse: r.verse,
        english_ref: r.english_ref,
        lead: r.poetry ? "\\q1" : null,
        text: additions(r.text),
      }));
    },
  },
  {
    name: "greek",
    about:
      "Greek: Swete's Septuagint in our transcription, every word tagged with its lemma, Strong's number (where it has one) and Robinson parsing code.",
    async verses(db, book) {
      const rows = await db.all<(VerseCols & { lines: string | null })[]>(
        `SELECT v.ref, v.chapter, v.verse, v.english_ref,
                (SELECT group_concat(l.n || ' ' || l.kind, ',') FROM verse_lines l WHERE l.ref = v.ref) AS lines
         FROM verses v WHERE v.book = ? ORDER BY v.id`,
        book
      );
      const words = await db.all<WordRow[]>(
        `SELECT w.ref, w.n, w.pre, w.word, w.post, coalesce(o.lemma, w.lemma) AS lemma, w.strong, w.morph
         FROM words w
         LEFT JOIN translation_words o ON o.ref = w.ref AND o.n = w.n AND o.layer = 'literal' AND o.cont = 0
         WHERE w.book = ? ORDER BY w.ref, w.n`,
        book
      );
      const byRef = new Map<string, WordRow[]>();
      for (const w of words) byRef.set(w.ref, [...(byRef.get(w.ref) ?? []), w]);
      return rows.map((r) => {
        const lines = new Map(
          (r.lines ?? "")
            .split(",")
            .filter(Boolean)
            .map((l) => {
              const [n, kind] = l.split(" ");
              return [Number(n), LINE[kind] ?? "\\q1"] as const;
            })
            // A title's printed lines run on as one \d.
            .filter(([, m], i, all) => !(m === "\\d" && all[i - 1]?.[1] === "\\d"))
        );
        const ws = byRef.get(r.ref) ?? [];
        return {
          chapter: r.chapter,
          verse: r.verse,
          english_ref: r.english_ref,
          lead: lines.get(ws[0]?.n ?? 1) ?? null,
          text: ws
            .map((w, i) => (i > 0 && lines.has(w.n) ? `\n${lines.get(w.n)} ` : "") + tagged(w))
            .join(" ")
            .replace(/ \n/g, "\n"),
        };
      });
    },
  },
];

export interface UsfmFile extends DataFile {
  readonly edition: string;
  /** How many books it holds. */
  readonly books: number;
}

/** Writes OUT/data/gsb-usfm-<edition>.zip for each edition with any verses, one book at a time. */
export async function publishUsfm(db: string, out: string): Promise<UsfmFile[]> {
  const dir = join(out, DATA);
  mkdirSync(dir, { recursive: true });
  const conn = await sqlite.open({
    filename: db,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY,
  });
  try {
    const books = await conn.all<{ id: string; nn: string; english: string }[]>(
      "SELECT id, nn, english FROM books WHERE testament = 'OT' ORDER BY ord"
    );
    const files: UsfmFile[] = [];
    for (const edition of EDITIONS) {
      const name = `gsb-usfm-${edition.name}.zip`;
      const zip = zipWriter(join(dir, name));
      let written = 0;
      for (const b of books) {
        const code = USFM_CODES.get(b.id);
        if (code === undefined) continue;
        const verses = await edition.verses(conn, b.id);
        if (verses.length === 0) continue;
        zip.add(
          `${b.nn}-${code}.usfm`,
          usfmBook({ code, name: b.english, about: edition.about }, verses)
        );
        written++;
      }
      const bytes = zip.close();
      if (written === 0) rmSync(join(dir, name));
      else files.push({ edition: edition.name, href: `${DATA}${name}`, bytes, books: written });
    }
    return files;
  } finally {
    await conn.close();
  }
}
