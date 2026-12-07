// The download (/data/gsb.sqlite.gz, /data/schema.sql, /data/gsb.txt, the USFM
// zips) and what the data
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
  statSync,
} from "node:fs";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { publishPlaintext } from "./plaintext.js";
import { publishUsfm, type UsfmFile } from "./usfm.js";
import { DATA, type DataFile, type DataInfo, type DataTable } from "./src/page.js";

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
