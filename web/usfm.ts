// The translation as USFM 3 (#293): one file per book, NN-CODE.usfm, zipped
// per edition as /data/gsb-usfm-<edition>.zip. Built from the database at
// build time by web/data.ts, one book at a time (the server's 512 MB heap,
// #57). Untranslated verses are left out, so software shows a gap, not an
// empty verse. \c and \v carry our ref's numbers (the site's and gsb.txt's),
// \vp Swete's own where it differs, and \ca and \va the English Bibles'
// (#67); Esther's additions are chapters of their own (\cp A-F). The rules
// are in chapters(). The same database gives the same bytes.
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
 * Greek Esther and Daniel are ESG and DAG; Psalm 151 is its own book, PS2
 * (usfmFiles).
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
  /** '38:18': Swete's own number, null where we have none. */
  readonly swete_ref: string | null;
  /** 'psalm.23.1': the English Bible number, null where they have none. */
  readonly english_ref: string | null;
  /** The chapter's published label (\cp), where the book gives it one: Psalm 151 in PS2. */
  readonly cp?: string;
  /** The paragraph marker the verse starts with (a poetry line, \q1), or null to run on in prose (\p). */
  readonly lead: string | null;
  readonly text: string;
}

/** A verse number USFM accepts: digits, a letter, a bridge (4-5, 17b-19); not 17aa or 34,36b. */
const VERSE_NUMBER = /^\d+[a-z]?(-\d+[a-z]?)?$/;

/** A number USFM accepts: the label itself, or its leading digits (34,36b as 34). */
export const plain = (verse: string) =>
  VERSE_NUMBER.test(verse) ? verse : (/^\d+/.exec(verse)?.[0] ?? verse);

/** Swete's number for a verse of an addition to Esther ('A:1'). */
const ADDITION = /^([A-F]):(\d+)$/;

/** A chapter as USFM writes it: \c, its English number \ca where that differs, its published label \cp. */
export interface UsfmChapter {
  readonly c: number;
  readonly ca: string | null;
  readonly cp: string | null;
  readonly verses: readonly {
    readonly v: string;
    /** The English verse number, where it differs. */
    readonly va: string | null;
    /** The printed number, where it differs: Swete's own, or a label \v cannot carry. */
    readonly vp: string | null;
    readonly lead: string | null;
    readonly text: string;
  }[];
}

/** Swete's number as \vp takes it, where it differs from ours: "18" in the same chapter, "38:18" in another. */
function swete(chapter: number, verse: string, ref: string | null): string | null {
  if (ref === null || ref === "" || ref === `${chapter}:${verse}`) return null;
  const [c, v] = ref.split(":");
  return Number(c) === chapter ? v : ref;
}

/**
 * A book's verses, in printed order, as USFM chapters (#293).
 *
 * - \c and \v are our numbers. A label USFM rejects (Exod 36:34,36b) is its
 *   leading number in \v and the label in \vp; otherwise \vp is Swete's own
 *   number where it differs from ours.
 * - Esther's additions are chapters of their own: \c 11-16 with \cp A-F and
 *   Swete's verse numbers (A:1 is \v 1), so \cp and \v print Swete's number.
 *   Each follows the chapter it is printed in, since a USFM chapter cannot
 *   be resumed: A before chapter 1, B after 3:15 (not 3:13), C after 4:17,
 *   D before 5:3, E after 8:17 (not 8:12), F after 10:3.
 * - A verse printed among another chapter's (Exod 36:34,36b, in Swete's
 *   chapter 38) goes back to its own chapter, so no \c is written twice.
 * - English numbers: \ca where the chapter's first English chapter differs,
 *   \va where the verse number does. \va takes no chapter, so a verse in
 *   another English chapter than that (Ps 9:22-39, English Ps 10) has none.
 */
export function chapters(verses: Iterable<UsfmVerse>): UsfmChapter[] {
  type Pending = UsfmChapter["verses"][number] & { readonly english: readonly string[] | null };
  const byC = new Map<number, { readonly cp: string | null; readonly verses: Pending[] }>();
  for (const x of verses) {
    const add = x.swete_ref === null ? null : ADDITION.exec(x.swete_ref);
    const c = add ? 11 + "ABCDEF".indexOf(add[1]) : x.chapter;
    const v = add ? add[2] : plain(x.verse);
    const vp = add ? null : v !== x.verse ? x.verse : swete(x.chapter, x.verse, x.swete_ref);
    const english = x.english_ref?.split(".").slice(1) ?? null;
    const chapter = byC.get(c) ?? { cp: add ? add[1] : (x.cp ?? null), verses: [] };
    byC.set(c, chapter);
    chapter.verses.push({ v, va: null, vp, lead: x.lead, text: x.text, english });
  }
  return [...byC].map(([c, { cp, verses }]) => {
    const first = verses.find((x) => x.english !== null)?.english?.[0];
    const ca = first === undefined || first === String(c) ? null : first;
    return {
      c,
      ca,
      cp,
      verses: verses.map(({ english, ...x }) => {
        const ev = english && english[0] === (ca ?? String(c)) ? plain(english[1]) : null;
        return { ...x, va: ev === x.v ? null : ev };
      }),
    };
  });
}

/** Supplied words, [in brackets], as USFM's translator's additions. */
export const additions = (text: string) => text.replace(/\[([^\]]*)\]/g, "\\add $1\\add*");

export interface UsfmHead {
  readonly code: string;
  readonly name: string;
  /** What the edition is, for \id and \rem. */
  readonly about: string;
}

/** A book's USFM: the header, then each chapter and its verses. */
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
  for (const ch of chapters(verses)) {
    out.push(`\\c ${ch.c}`);
    if (ch.ca !== null) out.push(`\\ca ${ch.ca}\\ca*`);
    if (ch.cp !== null) out.push(`\\cp ${ch.cp}`);
    let para = "";
    for (const v of ch.verses) {
      if (v.lead !== null) {
        out.push(v.lead);
        para = v.lead;
      } else if (para !== "\\p") {
        out.push("\\p");
        para = "\\p";
      }
      const va = v.va === null ? "" : `\\va ${v.va}\\va* `;
      const vp = v.vp === null ? "" : `\\vp ${v.vp}\\vp* `;
      out.push(`\\v ${v.v} ${va}${vp}${v.text}`);
    }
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
  swete_ref: string | null;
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
        `SELECT v.ref, v.chapter, v.verse, v.swete_ref, v.english_ref, ${POETRY}, t.text
         FROM verses v JOIN translation t ON t.ref = v.ref AND t.layer = 'readable' AND t.status = 'reviewed'
         WHERE v.book = ? ORDER BY v.id`,
        book
      );
      return rows.map((r) => ({
        chapter: r.chapter,
        verse: r.verse,
        swete_ref: r.swete_ref,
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
          swete_ref: string | null;
          english_ref: string | null;
          poetry: number;
          text: string;
        }[]
      >(
        `SELECT v.chapter, v.verse, v.swete_ref, v.english_ref, ${POETRY}, t.text
         FROM verses v JOIN translation t ON t.ref = v.ref AND t.layer = 'literal'
         WHERE v.book = ? ORDER BY v.id`,
        book
      );
      return rows.map((r) => ({
        chapter: r.chapter,
        verse: r.verse,
        swete_ref: r.swete_ref,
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
        `SELECT v.ref, v.chapter, v.verse, v.swete_ref, v.english_ref,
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
          swete_ref: r.swete_ref,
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

/** A USFM book: its file name in the zip, its header, its verses. */
export interface UsfmBookFile {
  readonly file: string;
  readonly code: string;
  readonly name: string;
  readonly verses: readonly UsfmVerse[];
}

/**
 * One of our books as USFM books: one, but for Psalms, whose Psalm 151 is
 * its own book PS2, chapter 1 printed as 151 (\cp).
 */
export function usfmFiles(
  book: { readonly id: string; readonly nn: string; readonly english: string },
  verses: readonly UsfmVerse[]
): UsfmBookFile[] {
  const code = USFM_CODES.get(book.id);
  if (code === undefined) return [];
  const one = (code: string, name: string, vs: readonly UsfmVerse[]) =>
    vs.length === 0 ? [] : [{ file: `${book.nn}-${code}.usfm`, code, name, verses: vs }];
  if (book.id !== "ps") return one(code, book.english, verses);
  return [
    ...one(
      code,
      book.english,
      verses.filter((v) => v.chapter !== 151)
    ),
    ...one(
      "PS2",
      "Psalm 151",
      verses
        .filter((v) => v.chapter === 151)
        .map((v) => ({ ...v, chapter: 1, cp: "151", swete_ref: null }))
    ),
  ];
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
        if (!USFM_CODES.has(b.id)) continue;
        for (const f of usfmFiles(b, await edition.verses(conn, b.id))) {
          zip.add(f.file, usfmBook({ code: f.code, name: f.name, about: edition.about }, f.verses));
          written++;
        }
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
