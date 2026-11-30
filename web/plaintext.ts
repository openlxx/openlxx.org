// The English as one plain-text file, /data/gsb.txt, for mirrors such as
// ursinia.net, which hosts it beside the KJV and BSB: a title line, then one
// tab-separated line per translated verse, "<book> <chapter>:<verse>\t<text>",
// in printed order. The literal layer (every supplied word in [brackets]);
// verses and books not yet translated are left out. The same database gives
// the same bytes. Run at build time by web/prerender.ts.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { DATA, type DataFile } from "./src/page.js";

export const TITLE =
  "Greek Source Bible (GSB), literal layer: a hyper-literal English translation of the Septuagint, " +
  "Swete's text. Incomplete: only the verses translated so far are here, and untranslated verses " +
  "and books are left out. Words in square brackets are supplied, with no Greek word behind them. " +
  "Source and latest version: https://openlxx.org. Public domain (CC0).";

export interface PlainRow {
  book: string;
  chapter: string;
  verse: string;
  text: string;
}

/** A book's name with no parentheses, which a mirror's link anchors cannot hold: "Daniel Theodotion". */
export const plainBook = (english: string) => english.replace(/ \((.+)\)$/, " $1");

/** The file's text from rows in printed order. */
export const plaintext = (rows: PlainRow[]) =>
  [TITLE, ...rows.map((r) => `${plainBook(r.book)} ${r.chapter}:${r.verse}\t${r.text}`)].join(
    "\n"
  ) + "\n";

/** The Old Testament's translated verses, in printed order. */
export async function readPlain(db: string): Promise<PlainRow[]> {
  const conn = await sqlite.open({
    filename: db,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY,
  });
  try {
    return await conn.all<PlainRow[]>(
      `SELECT b.english AS book, CAST(v.chapter AS TEXT) AS chapter, v.verse, t.text
       FROM verses v
       JOIN books b ON b.id = v.book AND b.testament = 'OT'
       JOIN translation t ON t.ref = v.ref AND t.layer = 'literal'
       ORDER BY v.id`
    );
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
