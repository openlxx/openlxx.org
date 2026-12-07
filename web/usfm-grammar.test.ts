// Every book of every edition, as published, through usfm-grammar (#293), a
// USFM 3 parser: the USFM must parse with no error, the USJ must match its
// USJ schema, and the USX must convert back to USFM that parses. A book is
// parsed with usfm-grammar's own tree-sitter grammar and checked for any
// ERROR or MISSING node, as usfm-grammar does; its slower USFMParser, which
// walks the whole tree in JavaScript, runs only to report what is wrong.
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { publishUsfm, type UsfmFile } from "./data.js";

const require = createRequire(import.meta.url);
const grammar = require("usfm-grammar") as {
  USFMParser: {
    new (usfm: string): { readonly errors: readonly string[] };
    readonly prototype: { convertUSXToUSFM(this: { usx: unknown }): string };
  };
  Validator: new () => { isValidUSJ(usj: unknown): boolean; message: string };
};
// usfm-grammar's own parts: its tree-sitter grammar, and the xmldom it reads USX with.
const own = createRequire(require.resolve("usfm-grammar"));
const TreeSitter = own("tree-sitter") as new () => {
  setLanguage(language: unknown): void;
  parse(
    text: string,
    old: null,
    options: { bufferSize: number }
  ): { rootNode: { hasError: boolean } };
};
const parser = new TreeSitter();
parser.setLanguage(own("tree-sitter-usfm3"));
const { DOMParser } = own("@xmldom/xmldom") as {
  DOMParser: new () => { parseFromString(xml: string, type: string): { documentElement: unknown } };
};

/** What usfm-grammar finds wrong with a USFM book: nothing, or its errors. */
function errors(usfm: string): readonly string[] {
  if (!parser.parse(usfm, null, { bufferSize: 1024 * 1024 }).rootNode.hasError) return [];
  const found = new grammar.USFMParser(usfm).errors;
  return found.length > 0 ? found : ["a parse error usfm-grammar does not describe"];
}

const DB = join(import.meta.dirname, "..", "build", "gsb", "gsb.sqlite");

/** A zip's entries, one at a time, so a whole edition is never in memory. */
function* entries(path: string): Generator<[string, string]> {
  const zip = readFileSync(path);
  const end = zip.length - 22;
  let at = zip.readUInt32LE(end + 16);
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    const size = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const name = zip.toString("utf8", at + 46, at + 46 + nameLength);
    const local = zip.readUInt32LE(at + 42);
    const data = local + 30 + zip.readUInt16LE(local + 26);
    yield [name, inflateRawSync(zip.subarray(data, data + size)).toString()];
    at += 46 + nameLength;
  }
}

describe("the USFM, USX and USJ editions, through usfm-grammar", () => {
  let files: UsfmFile[];
  let out: string;
  beforeAll(async () => {
    if (!existsSync(DB)) throw new Error(`${DB} is missing: run \`make gsb/db\` first.`);
    out = mkdtempSync(join(tmpdir(), "usfm-grammar-"));
    files = await publishUsfm(DB, out);
  }, 120_000);

  /** Each book of FORMAT's zips, with the errors usfm-grammar finds in it. */
  function check(format: string, bad: (text: string) => readonly string[]) {
    const zips = files.filter((f) => f.format === format);
    expect(zips.length).toBeGreaterThan(0);
    for (const f of zips)
      for (const [name, text] of entries(join(out, f.href)))
        expect(bad(text).slice(0, 5), `${f.href} ${name}`).toEqual([]);
  }

  it("catches a fault: a verse inside \\d", () => {
    expect(errors("\\id PSA x\n\\c 3\n\\d\n\\v 1 title\n")).not.toEqual([]);
    expect(errors("\\id PSA x\n\\c 3\n\\p\n\\v 1 title\n")).toEqual([]);
  });

  it("parses every USFM book with no error", () => {
    check("usfm", errors);
  }, 120_000);

  it("finds every USJ book valid against the USJ schema", () => {
    const validator = new grammar.Validator();
    check("usj", (text) =>
      validator.isValidUSJ(JSON.parse(text) as unknown) ? [] : [validator.message]
    );
  }, 120_000);

  it("converts every USX book back to USFM that parses", () => {
    check("usx", (text) =>
      errors(
        grammar.USFMParser.prototype.convertUSXToUSFM.call({
          usx: new DOMParser().parseFromString(text, "text/xml").documentElement,
        })
      )
    );
  }, 300_000);
});
