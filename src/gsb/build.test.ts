// The Greek-table build: its small parsers and pairing rules, its command
// line, the pinned-source check, and the real-data parity test: the whole
// build run from data/sources/ into a temporary directory must reproduce the
// committed data/greek/, data/reports/ and data/lexicon/strongs.tsv byte for
// byte (they are what ursinia's ./scripts/gsb-build.sh writes from the same
// sources), and --check must fail there once an output is perturbed. Each run of the full build takes about 11 seconds.

import {
  appendFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  build,
  type BuildResult,
  parseStrong,
  sameWord,
  stringToNumber,
  stripBraces,
  unquoteCsv,
  xmlText,
} from "./build.js";
import { readSums, sha256File, verifySources } from "./fetch.js";

describe("gsb-build helpers", () => {
  it("reads Nestle's Strong's numbers (parse-strong)", () => {
    expect(parseStrong("976")).toBe(976);
    expect(parseStrong("01061&5712")).toBe(1061);
    expect(parseStrong("0")).toBe(null);
    expect(parseStrong("")).toBe(null);
  });

  it("reads integers as string->number does, and refuses other numbers", () => {
    expect(stringToNumber("0001")).toBe(1);
    expect(stringToNumber("+5")).toBe(5);
    expect(stringToNumber("biblov")).toBe(null);
    expect(stringToNumber("Strong's")).toBe(null);
    expect(() => stringToNumber("1.5")).toThrow();
    expect(() => stringToNumber("#x10")).toThrow();
  });

  it("weighs base/TR word pairs (same-word?)", () => {
    expect(sameWord(["αυτη", 846], ["αυτη", 846])).toBe(3);
    expect(sameWord(["αυτη", 846], ["αυτη", 3778])).toBe(2);
    expect(sameWord(["αυτη", null], ["αυτη", null])).toBe(2);
    expect(sameWord(["δαυειδ", 1138], ["δαβιδ", 1138])).toBe(1);
    expect(sameWord(["δαυειδ", 1138], ["ταβιδ", 1138])).toBe(false);
    expect(sameWord(["α", 1], ["αβ", 1])).toBe(false);
    expect(sameWord(["αβγδεφ", 1], ["αβγ", 1])).toBe(false);
    expect(sameWord(["αυτη", null], ["αυτο", null])).toBe(false);
  });

  it("drops RP's {...} apparatus notes, nested or not", () => {
    expect(stripBraces("ἐν {A} ἀρχῇ {B {C}} ἦν}")).toBe("ἐν  ἀρχῇ  ἦν");
  });

  it("unquotes Dodson's CSV fields", () => {
    expect(unquoteCsv(' "say ""hi""" ')).toBe('say "hi"');
    expect(unquoteCsv('"')).toBe('"');
    expect(unquoteCsv("plain")).toBe("plain");
  });

  it("flattens Strong's XML (xml-text)", () => {
    expect(
      xmlText(
        'from <strongsref language="GREEK" strongs="0001"/> and <greek>x</greek>\n  &amp; more'
      )
    ).toBe("from G1 and x & more");
  });
});

describe("pinned sources", () => {
  const dir = mkdtempSync(join(tmpdir(), "gsb-sums-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("checks the committed sources against data/sources/SHA256SUMS", () => {
    expect(verifySources("data/sources")).toBe(null);
    expect(readSums("data/sources/SHA256SUMS").length).toBe(63);
  });

  it("names a changed source, and leaves a missing one to its reader", () => {
    mkdirSync(join(dir, "x"));
    writeFileSync(join(dir, "x", "a.txt"), "a\n");
    writeFileSync(join(dir, "x", "b.txt"), "b\n");
    const sum = sha256File(join(dir, "x", "a.txt"));
    writeFileSync(join(dir, "SHA256SUMS"), `${sum}  x/a.txt\n${sum}  x/b.txt\n${sum}  x/c.txt\n`);
    expect(verifySources(dir)).toBe(
      `source checksum mismatch against ${dir}/SHA256SUMS: ${dir}/x/b.txt\n` +
        "  run `make gsb/fetch` to restore the pinned sources (after moving a pin on purpose, `npm run gsb:fetch -- --update-sums`)"
    );
    rmSync(join(dir, "SHA256SUMS"));
    expect(verifySources(dir)).toMatch(/SHA256SUMS missing/);
  });
});

describe("gsb-build command line", () => {
  it("prints its usage with --help", () => {
    const r = build(["--help"]);
    expect([r.code, r.stderr]).toEqual([0, ""]);
    expect(r.stdout.split("\n")[0]).toBe("Usage: npm run gsb:build [-- OPTIONS]");
  });

  it("refuses an unknown option or an argument, with exit 2", () => {
    const unknown = build(["--frobnicate"]);
    expect([unknown.code, unknown.stdout]).toEqual([2, ""]);
    expect(
      unknown.stderr.startsWith(
        "src/gsb/build.ts: no such option: --frobnicate\ngsb-build: unknown option\n\nUsage:"
      )
    ).toBe(true);
    const extra = build(["a", "b"]);
    expect(extra.code).toBe(2);
    expect(extra.stderr.startsWith("gsb-build: unexpected arguments (a b)\n\nUsage:")).toBe(true);
  });
});

/** The .tsv files of the build's output directories under ROOT, relative to ROOT. */
function outputs(root: string): string[] {
  return ["data/greek", "data/reports", "data/lexicon"].flatMap((d) =>
    readdirSync(join(root, d))
      .filter((f) => f.endsWith(".tsv"))
      .sort()
      .map((f) => `${d}/${f}`)
  );
}

describe("gsb-build on data/sources/ (parity with the committed tables)", () => {
  const repo = process.cwd();
  const root = mkdtempSync(join(tmpdir(), "gsb-build-"));
  let first: BuildResult;
  const inRoot = (args: string[]): BuildResult => {
    process.chdir(root);
    try {
      return build(args);
    } finally {
      process.chdir(repo);
    }
  };

  beforeAll(() => {
    mkdirSync(join(root, "data"));
    cpSync("data/books.tsv", join(root, "data/books.tsv"));
    symlinkSync(resolve("data/sources"), join(root, "data/sources"));
    // Our text (#222) reads its recorded decisions and accents beside its output.
    mkdirSync(join(root, "data/text"));
    for (const f of ["decisions", "accents"])
      cpSync(`data/text/${f}.tsv`, join(root, `data/text/${f}.tsv`));
    // ... and rule 4 the owner's revised stretches (#222, #331).
    mkdirSync(join(root, "data/reports/kaige"), { recursive: true });
    cpSync("data/reports/kaige/revised.tsv", join(root, "data/reports/kaige/revised.tsv"));
    // The lexicon directory holds more than the build's output: only its
    // .tsv files are the build's to remove.
    mkdirSync(join(root, "data/lexicon"));
    writeFileSync(join(root, "data/lexicon/notes.yaml"), "- x\n");
    first = inRoot([]);
  }, 180_000);
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("writes every output, as ursinia's build reports it", () => {
    expect([first.code, first.stderr]).toEqual([0, ""]);
    const lines = first.stdout.split("\n");
    expect(lines.slice(0, 2)).toEqual([
      "NT: merging Nestle 1904 with the Textus Receptus",
      "LXX: 55 of 55 books transcribed",
    ]);
    expect(lines.slice(-2)).toEqual(["gsb-build: 133 files, 133 changed", ""]);
    expect(lines).toContain("  data/greek/60-matt.tsv: wrote");
  });

  it("reproduces data/greek/, data/reports/ and data/lexicon/strongs.tsv byte for byte", () => {
    const built = outputs(root);
    expect(built).toEqual(outputs(repo));
    expect(built.length).toBe(97);
    for (const f of built) {
      expect(readFileSync(join(root, f)).equals(readFileSync(f)), f).toBe(true);
    }
  });

  it("fails --check once an output is stale or stray", () => {
    appendFileSync(join(root, "data/greek/86-rev.tsv"), "x\n");
    writeFileSync(join(root, "data/reports/old.tsv"), "a\tb\n");
    const r = inRoot(["--check"]);
    expect(r).toEqual({
      code: 1,
      stdout:
        "NT: merging Nestle 1904 with the Textus Receptus\n" +
        "LXX: 55 of 55 books transcribed\n" +
        "  data/reports/old.tsv: STRAY (no longer produced by the build)\n" +
        "  data/greek/86-rev.tsv: stale\n" +
        "gsb-build: 133 files, 2 changed\n",
      stderr: "gsb-build: data/ output is out of date -- run `make gsb` to rebuild\n",
    });
  }, 180_000);
});
