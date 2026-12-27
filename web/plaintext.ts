// The English as one plain-text file, /data/gsb.txt, for mirrors such as
// ursinia.net, which hosts it beside the KJV and BSB: a title line, then one
// tab-separated line per translated verse, "<book> <chapter>:<verse>\t<text>\t<English>",
// in printed order. <English> is the verse's number in English Bibles (#186),
// "<book> <chapter>:<verse>" as the KJV and BSB name it ("Psalm 23:1" for our
// Psalms 22:1), empty where they have none (a psalm title). The literal layer
// (every supplied word in [brackets]); verses and books not yet translated are
// left out. The same database gives
// the same bytes. Run at build time by web/prerender.ts.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { bibleBooks, bookSlug } from "../src/gsb/bible.js";
import { DATA, type DataFile } from "./src/page.js";

export const TITLE =
  "Greek Source Bible (GSB), literal layer: a hyper-literal English translation of the Septuagint, " +
  "Swete's text without the words Greek manuscripts mark with Origen's asterisk, and with the Lucianic manuscripts' readings in parts of Judges and Kingdoms. Incomplete: only the verses translated so far are here, and untranslated verses " +
  "and books are left out. Words in square brackets are supplied, with no Greek word behind them. " +
  "Each line is the reference, the text, and the verse's number in English Bibles (empty where " +
  "they have none), separated by tabs. " +
  "Source and latest version: https://openlxx.org. Public domain (CC0).";

export interface PlainRow {
  book: string;
  chapter: string;
  verse: string;
  text: string;
  /** The verse's number in English Bibles, "Psalm 23:1", or "" where they have none. */
  english: string;
}

/** A book's name with no parentheses, which a mirror's link anchors cannot hold: "2 Esdras Ezra-Nehemiah". */
export const plainBook = (english: string) => english.replace(/ \((.+)\)$/, " $1");

/** The file's text from rows in printed order. */
export const plaintext = (rows: PlainRow[]) =>
  [
    TITLE,
    ...rows.map((r) => `${plainBook(r.book)} ${r.chapter}:${r.verse}\t${r.text}\t${r.english}`),
  ].join("\n") + "\n";

interface EnglishCols {
  english_ref: string | null;
  english_book: string | null;
}

const englishNames: ReadonlyMap<string, string> = new Map(
  bibleBooks.map((b) => [bookSlug(b), b.displayName])
);

/** "psalm.23.1" as "Psalm 23:1", by the KJV and BSB's book name, else ours (BOOK); "" for null. */
export function englishLabel(ref: string | null, book: string | null): string {
  if (ref === null) return "";
  const [slug, chapter, verse] = ref.split(".");
  return `${englishNames.get(slug) ?? plainBook(book ?? slug)} ${chapter}:${verse}`;
}

/** The Old Testament's translated verses, in printed order. */
export async function readPlain(db: string): Promise<PlainRow[]> {
  const conn = await sqlite.open({
    filename: db,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY,
  });
  try {
    // english_ref is <slug>.<chapter>.<verse>; eb names a slug the KJV and BSB do not (Tobit).
    const rows = await conn.all<(Omit<PlainRow, "english"> & EnglishCols)[]>(
      `SELECT b.english AS book, CAST(v.chapter AS TEXT) AS chapter, v.verse, t.text,
              v.english_ref, eb.english AS english_book
       FROM verses v
       JOIN books b ON b.id = v.book AND b.testament = 'OT'
       JOIN translation t ON t.ref = v.ref AND t.layer = 'literal'
       LEFT JOIN books eb ON eb.slug = substr(v.english_ref, 1, instr(v.english_ref, '.') - 1)
       ORDER BY v.id`
    );
    return rows.map(({ english_ref, english_book, ...r }) => ({
      ...r,
      english: englishLabel(english_ref, english_book),
    }));
  } finally {
    await conn.close();
  }
}

/** Writes OUT/data/gsb.txt (OUT is build/web) and returns where it is and its size. */
export async function publishPlaintext(db: string, out: string): Promise<DataFile> {
  const dir = join(out, DATA);
  mkdirSync(dir, { recursive: true });
  const text = plaintext(await readPlain(db));
  writeFileSync(join(dir, "gsb.txt"), text);
  return { href: `${DATA}gsb.txt`, bytes: Buffer.byteLength(text) };
}
