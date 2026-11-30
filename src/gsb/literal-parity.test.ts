// The scripted literal layer regenerated from data/ and compared byte for
// byte with the committed chapters in data/literal/, which ursinia's Guile
// generator wrote: every chapter already generated is rendered again (the
// verses, pins, the verse before as context), written into a temporary
// directory, and the files compared. Runs in about 20 seconds; set
// GSB_LITERAL_BOOKS=gen,exod to run a few books only.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { existingChapters, generatedChapter } from "./literal-cli.js";
import { bookField, bookFileStem, literalChapterPath, loadLiteralEnv } from "./literal.js";
import { greekTablePath, readGreekTable } from "./translation.js";

const only = process.env.GSB_LITERAL_BOOKS?.split(",");
const { env, problems } = loadLiteralEnv();
const out = mkdtempSync(join(tmpdir(), "gsb-literal-"));
afterAll(() => rmSync(out, { recursive: true, force: true }));

describe("data/literal regenerated", () => {
  it("loads the data without problems", () => {
    expect(problems).toEqual([]);
  });

  const books = existingChapters().filter(([b]) => !only || only.includes(bookField(b, "id")));
  it("has the 291 chapters of ten books", () => {
    if (!only) expect(books.reduce((n, [, cs]) => n + cs.length, 0)).toBe(291);
  });
  for (const [book, chapters] of books) {
    it(`${bookField(book, "id")}: ${chapters.length} chapters byte for byte`, () => {
      const verses = readGreekTable(greekTablePath(book));
      const differ: string[] = [];
      for (const c of chapters) {
        const committed = literalChapterPath(book, c);
        const path = join(out, bookFileStem(book) + "-" + String(c) + ".scm");
        writeFileSync(path, generatedChapter(env, book, c, verses));
        if (!readFileSync(path).equals(readFileSync(committed))) differ.push(committed);
      }
      expect(differ).toEqual([]);
    }, 120_000);
  }
});
