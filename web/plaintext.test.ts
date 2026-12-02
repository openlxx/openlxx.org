import { existsSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { plainBook, plaintext, readPlain, TITLE, type PlainRow } from "./plaintext.js";

const DB = join(import.meta.dirname, "..", "build", "gsb", "gsb.sqlite");

describe("the plain-text English, /data/gsb.txt", () => {
  let rows: PlainRow[];
  let lines: string[];
  beforeAll(async () => {
    if (!existsSync(DB)) throw new Error(`${DB} is missing: run \`make gsb/db\` first.`);
    rows = await readPlain(DB);
    lines = plaintext(rows).split("\n");
  });

  it("starts with the title line, which says it is incomplete and where it comes from", () => {
    expect(lines[0]).toBe(TITLE);
    expect(TITLE).toContain("Incomplete");
    expect(TITLE).toContain("https://openlxx.org");
  });

  it("gives one verse per line as <book> <chapter>:<verse>, a tab, the literal text", () => {
    expect(lines[1]).toBe("Genesis 1:1\tIn beginning God made the heaven and the earth.");
    expect(lines.find((l) => l.startsWith("Esther 1:1a\t"))).toMatch(
      /^Esther 1:1a\tOf year second/
    );
    expect(lines.some((l) => l.startsWith("3 Kingdoms 2:35a\t"))).toBe(true);
    expect(lines.some((l) => l.startsWith("Daniel Theodotion 1:1\t"))).toBe(true);
    expect(lines.at(-1)).toBe("");
    for (const l of lines.slice(1, -1)) expect(l).toMatch(/^[^\t()]+ [0-9]+:[0-9a-z,-]+\t[^\t]+$/);
  });

  it("keeps the supplied words' brackets", () => {
    expect(lines).toContain("Genesis 1:2\t" + rows[1].text);
    expect(rows.some((r) => r.text.includes("[the]"))).toBe(true);
  });

  it("names books without parentheses", () => {
    expect(plainBook("Daniel (Theodotion)")).toBe("Daniel Theodotion");
    expect(plainBook("2 Esdras (Ezra-Nehemiah)")).toBe("2 Esdras Ezra-Nehemiah");
    expect(plainBook("Song of Songs")).toBe("Song of Songs");
  });

  it("is the same bytes from the same database", async () => {
    expect(plaintext(await readPlain(DB))).toBe(plaintext(rows));
  });
});
