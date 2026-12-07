// The download (/data/gsb.sqlite.gz, /data/schema.sql, /data/gsb.txt, the USFM,
// USX and USJ zips) and what the data
// page says about it: each file's size, and each table of the database with
// its rows and what it holds (from the comments in data/schema.sql). Run at
// build time by web/prerender.ts. The Guile `make gsb/db` in ursinia
// gzipped the database the same way (gzip -6, no name or time in the header).
import {
  copyFileSync,
  createReadStream,
  createWriteStream,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { publishPlaintext } from "./plaintext.js";
import { EDITIONS, USFM_CODES, usfmBook, usfmFiles, zipWriter, type UsfmHead } from "./usfm.js";
import { usjBook, usxBook } from "./usx.js";
import { DATA, type DataFile, type DataInfo, type DataTable } from "./src/page.js";

export interface UsfmFile extends DataFile {
  readonly edition: string;
  readonly format: string;
  /** How many books it holds. */
  readonly books: number;
}

/** The formats each edition is written in, and a book in each. */
const FORMATS: readonly {
  readonly name: string;
  readonly book: (head: UsfmHead, verses: Parameters<typeof usfmBook>[1]) => string;
}[] = [
  { name: "usfm", book: usfmBook },
  { name: "usx", book: (head, verses) => usxBook(usjBook(head, verses)) },
  { name: "usj", book: (head, verses) => JSON.stringify(usjBook(head, verses)) + "\n" },
];

/**
 * Writes OUT/data/gsb-<format>-<edition>.zip for each format and each edition
 * with any verses, one book at a time (#293): USFM, and the same as USX and USJ.
 */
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
      const zips = FORMATS.map((f) => {
        const name = `gsb-${f.name}-${edition.name}.zip`;
        return { ...f, file: name, zip: zipWriter(join(dir, name)) };
      });
      let written = 0;
      for (const b of books) {
        if (!USFM_CODES.has(b.id)) continue;
        for (const f of usfmFiles(b, await edition.verses(conn, b.id))) {
          const head = { code: f.code, name: f.name, about: edition.about };
          for (const z of zips) z.zip.add(f.file.replace(/usfm$/, z.name), z.book(head, f.verses));
          written++;
        }
      }
      FORMATS.forEach((format, i) => {
        const { file: name, zip } = zips[i];
        const bytes = zip.close();
        if (written === 0) rmSync(join(dir, name));
        else
          files.push({
            edition: edition.name,
            format: format.name,
            href: `${DATA}${name}`,
            bytes,
            books: written,
          });
      });
    }
    return files;
  } finally {
    await conn.close();
  }
}

/**
 * Each table and view's description: the comment beside its CREATE line, or
 * the first sentence of the comment block above it.
 */
export function schemaDocs(schema: string): Map<string, string> {
  const docs = new Map<string, string>();
  let comment: string[] = [];
  for (const line of schema.split("\n")) {
    const m = /^CREATE (?:VIRTUAL )?(?:TABLE|VIEW) ([a-z_]+)[^-]*(?:-- (.*))?/.exec(line);
    if (line.startsWith("-- ")) {
      comment.push(line.slice(3));
      continue;
    }
    if (m) {
      const block = comment.join(" ");
      const end = block.indexOf(". ");
      docs.set(m[1], m[2] ?? (end < 0 ? block : block.slice(0, end + 1)));
    }
    comment = [];
  }
  return docs;
}

/** The data page's facts: the tables and their rows from the database, the file sizes given. */
export async function describeData(
  db: string,
  schema: string,
  sizes: { gz: number; schema: number },
  txt: DataFile,
  usfm: readonly UsfmFile[] = []
): Promise<DataInfo> {
  const docs = schemaDocs(schema);
  const conn = await sqlite.open({
    filename: db,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY,
  });
  try {
    const objects = await conn.all<{ name: string; type: string }[]>(
      `SELECT name, type FROM sqlite_master
       WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'search_%'
       ORDER BY rowid`
    );
    const tables: DataTable[] = [];
    for (const { name, type } of objects) {
      const view = type === "view";
      const rows = view
        ? undefined
        : (await conn.get<{ n: number }>(`SELECT count(*) AS n FROM "${name}"`))!.n;
      tables.push({ name, view, rows, about: docs.get(name) ?? "" });
    }
    const updated = await conn.get<{ value: string }>(
      "SELECT value FROM meta WHERE key = 'updated'"
    );
    return {
      gz: { href: `${DATA}gsb.sqlite.gz`, bytes: sizes.gz },
      schema: { href: `${DATA}schema.sql`, bytes: sizes.schema },
      txt,
      usfm,
      sqliteBytes: statSync(db).size,
      updated: updated?.value ?? "",
      tables,
    };
  } finally {
    await conn.close();
  }
}

/** Writes the download into OUT (build/web) and describes it. */
export async function publishData(db: string, schemaPath: string, out: string): Promise<DataInfo> {
  const dir = join(out, DATA);
  mkdirSync(dir, { recursive: true });
  const gz = join(dir, "gsb.sqlite.gz");
  await pipeline(createReadStream(db), createGzip({ level: 6 }), createWriteStream(gz));
  const schema = join(dir, "schema.sql");
  copyFileSync(schemaPath, schema);
  return describeData(
    db,
    readFileSync(schemaPath, "utf8"),
    { gz: statSync(gz).size, schema: statSync(schema).size },
    await publishPlaintext(db, out),
    await publishUsfm(db, out)
  );
}
