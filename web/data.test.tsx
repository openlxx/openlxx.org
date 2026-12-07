import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { describe, expect, it } from "vitest";
import { describeData } from "./data.js";
import { App } from "./src/App.js";
import { size, USES } from "./src/Data.js";

const root = join(import.meta.dirname, "..");
const DB = join(root, "build", "gsb", "gsb.sqlite");
const SCHEMA = join(root, "data", "schema.sql");

describe("the data page", () => {
  it("lists the files with their sizes and the tables from the schema", async () => {
    if (!existsSync(DB)) throw new Error(`${DB} is missing: run \`make gsb/db\` first.`);
    const bytes = statSync(SCHEMA).size;
    const data = await describeData(
      DB,
      readFileSync(SCHEMA, "utf8"),
      {
        gz: 41_234_567,
        schema: bytes,
      },
      { href: "/data/gsb.txt", bytes: 9_876_543 },
      [
        {
          edition: "literal",
          format: "usfm",
          href: "/data/gsb-usfm-literal.zip",
          bytes: 4_321_000,
          books: 39,
        },
        {
          edition: "literal",
          format: "usj",
          href: "/data/gsb-usj-literal.zip",
          bytes: 5_000_000,
          books: 39,
        },
      ]
    );
    const words = data.tables.find((t) => t.name === "words")!;
    expect(words.rows).toBeGreaterThan(400_000);
    expect(words.about).toBe("One row per Greek word.");
    expect(data.tables.find((t) => t.name === "verse_text")?.view).toBe(true);
    const html = renderToString(<App page={{ kind: "data", data }} />);
    expect(html).toContain('<a href="/data/gsb.sqlite.gz" download="">');
    expect(html).toContain("41.2 MB, unpacks to");
    expect(html).toContain(`(${size(bytes)})`);
    expect(html).toContain('<a href="/data/gsb.txt" download="">');
    expect(html).toContain("(9.9 MB)");
    expect(html).toContain('<a href="/data/gsb-usfm-literal.zip" download="">');
    expect(html).toContain("(4.3 MB, 39 books)");
    // The USX and USJ beside the USFM, not as items of their own.
    expect(html).toContain(
      '<a href="/data/gsb-usj-literal.zip" download="">gsb-usj-literal.zip</a>'
    );
    expect(html).not.toContain("<b>gsb-usj-literal.zip</b>");
  }, 30_000);

  it("gives queries that run", async () => {
    const conn = await sqlite.open({
      filename: DB,
      driver: sqlite3.Database,
      mode: sqlite3.OPEN_READONLY,
    });
    try {
      for (const u of USES.filter((u) => !u.sql.startsWith("sqlite3 ")))
        for (const q of u.sql.split(";\n\n")) await conn.all(q);
    } finally {
      await conn.close();
    }
  }, 30_000);
});
