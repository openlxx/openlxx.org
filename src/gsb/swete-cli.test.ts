// The Swete commands on the real data: `merge` run on a temporary copy of
// data/sources/swete/ must reproduce every committed generated file (the
// NN-<id>.tsv verse tables, decisions.tsv, provenance.tsv) byte for byte, as
// ursinia's ./scripts/gsb-swete.sh merge does from the same page files; the
// whole merge takes about 2 seconds. `status` and the verse preview on the
// real pages, the commands' error answers, and the fetcher's offline parts.
// None of this needs Guile, ffmpeg, Tesseract or the network.

import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseRowWords, swete } from "./swete-cli.js";
import { rowsRevision } from "./swete.js";
import { cutLeaf, fetchCache, fetchUsage, itemBase, sweteFetch } from "./swete-fetch.js";
import { sweteVerses } from "./swete-verses.js";

const SWETE = "data/sources/swete";
// A merge takes about 2 seconds alone, more beside the other test files.
const MERGE_TIMEOUT = 60_000;
const generated = (f: string) =>
  /^[0-9]{2}-.*\.tsv$/.test(f) || f === "decisions.tsv" || f === "provenance.tsv";

let root: string;
let repo: string;
let cache: string;
let savedCache: string | undefined;

/** Run the command in the temporary copy. */
function inCopy<T>(f: () => T): T {
  process.chdir(root);
  try {
    return f();
  } finally {
    process.chdir(repo);
  }
}

beforeAll(() => {
  repo = process.cwd();
  root = mkdtempSync(join(tmpdir(), "gsb-swete-"));
  cache = join(root, "cache");
  mkdirSync(join(root, "data/sources"), { recursive: true });
  cpSync(SWETE, join(root, SWETE), { recursive: true });
  cpSync("data/books.tsv", join(root, "data/books.tsv"));
  // (apparatus done runs the schema check, round 8)
  cpSync("data/schema", join(root, "data/schema"), { recursive: true });
  savedCache = process.env.GSB_SWETE_CACHE;
  process.env.GSB_SWETE_CACHE = cache;
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
  if (savedCache === undefined) delete process.env.GSB_SWETE_CACHE;
  else process.env.GSB_SWETE_CACHE = savedCache;
});

describe("gsb-swete merge on data/", () => {
  it(
    "reproduces the committed tables, decisions.tsv and provenance.tsv",
    { timeout: MERGE_TIMEOUT },
    () => {
      const outputs = readdirSync(SWETE).filter(generated).sort();
      expect(outputs.length).toBe(57);
      for (const f of outputs) rmSync(join(root, SWETE, f));
      const r = inCopy(() => swete(["merge"]));
      expect([r.code, r.stderr]).toEqual([0, ""]);
      expect(r.stdout.split("\n").filter((l) => l.startsWith("wrote ")).length).toBe(57);
      for (const f of outputs) {
        expect(readFileSync(join(root, SWETE, f)).equals(readFileSync(join(SWETE, f))), f).toBe(
          true
        );
      }
      // Nothing changes on a second run.
      expect(inCopy(() => swete(["merge"]))).toEqual({ stdout: "", stderr: "", code: 0 });
    }
  );

  it(
    "stops a table at a page not done, and names a broken page",
    { timeout: MERGE_TIMEOUT },
    () => {
      const edit = (leaf: string, change: (t: string) => string, check: () => void) => {
        const page = join(root, SWETE, `pages/obad/v3-${leaf}.txt`);
        const text = readFileSync(page, "utf8");
        writeFileSync(page, change(text));
        try {
          check();
        } finally {
          writeFileSync(page, text);
        }
      };
      edit(
        "0070",
        (t) => t.replace(/^# done .*\n/m, ""),
        () => {
          const r = inCopy(() => swete(["merge"]));
          expect(r.code).toBe(0);
          expect(r.stdout).toContain(
            "obad: table stops before leaf 70 (missing or not done); 2 later page files left out\n"
          );
        }
      );
      edit(
        "0069",
        (t) => t.replace("{C1}", ""),
        () => {
          expect(inCopy(() => swete(["merge"]))).toEqual({
            stdout: "",
            stderr:
              "gsb-swete: obad: leaf 69 line 1: verse {1} before any {C<n>} chapter marker\n  fix the page, then rerun merge\n",
            code: 1,
          });
        }
      );
      inCopy(() => swete(["merge"]));
      expect(
        readFileSync(join(root, SWETE, "39-obad.tsv")).equals(
          readFileSync(join(SWETE, "39-obad.tsv"))
        )
      ).toBe(true);
    }
  );
});

describe("gsb-swete status on data/", () => {
  it("shows Genesis done leaf by leaf", () => {
    const r = swete(["status", "gen"]);
    const lines = r.stdout.split("\n");
    expect([r.code, r.stderr]).toEqual([0, ""]);
    expect(lines[0]).toBe("gen: leaves 33-135 (theoldtestamenti00unknuoft)");
    expect(lines[1]).toBe("v1-0033  p.1    done   ");
    expect(lines.at(-2)).toBe("103 done, 0 wip, 0 FAIL, 0 missing");
  });

  it("walks Daniel's alternate leaves and a range", () => {
    expect(swete(["status", "dan"]).stdout.split("\n")[0]).toBe(
      "dan: leaves 522-598 every 2 (oldtestgreek00unknuoft)"
    );
    expect(swete(["status", "gen", "134", "137"]).stdout).toBe(
      "gen: leaves 134-137 (theoldtestamenti00unknuoft)\n" +
        "v1-0134  p.102  done   \n" +
        "v1-0135  p.103  done   \n" +
        "v1-0136  p.?    missing\n" +
        "v1-0137  p.?    missing\n" +
        "2 done, 0 wip, 0 FAIL, 2 missing\n"
    );
  });

  it("answers bad arguments as gsb-swete.sh does", () => {
    expect(swete(["status", "nope"])).toMatchObject({ code: 1, stdout: "" });
    expect(swete(["status", "nope"]).stderr).toMatch(
      /^gsb-swete: unknown book 'nope'\. Known: gen, exod, /
    );
    expect(swete(["status", "gen", "x1", "2"]).stderr).toBe(
      "gsb-swete: leaf 'x1' is not a number (see --help)\n"
    );
    expect(swete(["status", "gen", "1"]).stderr).toBe(
      "gsb-swete: status takes BOOK, or BOOK FIRST LAST\n"
    );
    expect(swete([]).code).toBe(2);
    expect(swete(["help"]).stdout.split("\n")[0]).toBe(
      "Usage: npm run gsb:swete -- COMMAND ARGS..."
    );
    const unknown = swete(["frob"]);
    expect([unknown.code, unknown.stderr.split("\n")[0]]).toEqual([
      2,
      "gsb-swete: unknown command or wrong arguments: frob",
    ]);
    expect(swete(["collate", "gen", "39"]).stderr).toBe(
      `gsb-swete: OCR files for leaf 39 are missing: run npm run gsb:swete:fetch -- 1 39 first\n`
    );
  });
});

describe("gsb-swete decide", () => {
  const file = `${SWETE}/pages/1kgdms/v1-0600.decisions.tsv`;
  const rev = () =>
    rowsRevision(
      readFileSync(join(root, file), "utf8")
        .split("\n")
        .slice(1)
        .filter((l) => l !== "")
        .map((l) => l.split("\t"))
    );
  const decide = (...a: string[]) => inCopy(() => swete(["decide", "1kgdms", "600", ...a]));

  it("reads ROW=WORD pairs, a word ending in a comma included", () => {
    expect(parseRowWords("3=κυρίῳ,,5=καὶ")).toEqual([
      [3, "κυρίῳ,"],
      [5, "καὶ"],
    ]);
    expect(parseRowWords("3")).toBeNull();
    expect(parseRowWords("3,5")).toBeNull();
    expect(parseRowWords("3=x,5")).toBeNull();
  });

  it("refuses a row that no longer holds the word named, and a row with no word (#69)", () => {
    const was = readFileSync(join(root, file), "utf8");
    // the 1 Kingdoms leaf 600 case: an old row number under the fresh revision
    const stale = decide(`2=οὐθέν@${rev()}`, "image (3x): acute", "οὐθέν");
    expect(stale.code).toBe(1);
    expect(stale.stderr).toContain("row 2 (line 1) holds ὅτι, not οὐθέν: the rows changed");
    expect(stale.stderr).toContain("npm run gsb:swete -- collate 1kgdms 600 again");
    const bare = decide(`1@${rev()}`, "image (3x): acute", "οὐθέν");
    expect(bare.code).toBe(1);
    expect(bare.stderr).toContain("name each row's word as well as its number, ROW=WORD");
    expect(readFileSync(join(root, file), "utf8")).toBe(was);
    const ok = decide(`1=οὐθέν@${rev()}`, "image (4x): acute on οὐθέν", "οὐθέν");
    expect([ok.code, ok.stderr]).toEqual([0, ""]);
    expect(ok.stdout).toContain("#1 L1 chosen=οὐθέν  image (4x): acute on οὐθέν");
    writeFileSync(join(root, file), was);
  });
});

describe("gsb-swete flag --replace and unflag (#323)", () => {
  const file = `${SWETE}/pages/1kgdms/v1-0588.decisions.tsv`;
  const run = (...a: string[]) => inCopy(() => swete(a));
  const row = "1kgdms\ttheoldtestamenti00unknuoft\t588\t27\t-\t-\tἑώρων,\tἑώρων,\t";

  it("amends a flag row in place, withdraws it, and the leaf stays done", () => {
    const was = readFileSync(join(root, file), "utf8");
    const at = was.split("\n").findIndex((l) => l.startsWith(row));
    expect(at).toBeGreaterThan(0);
    const r = run("flag", "--replace", "1kgdms", "588", "27", "ἑώρων,", "image (6x): new note");
    expect([r.code, r.stderr]).toEqual([0, ""]);
    const amended = readFileSync(join(root, file), "utf8").split("\n");
    expect(amended[at]).toBe(row + "image (6x): new note");
    expect(amended.length).toBe(was.split("\n").length);
    expect(run("status", "1kgdms", "588", "588").stdout).toContain("1 done, 0 wip, 0 FAIL");
    const u = run("unflag", "1kgdms", "588", "27", "ἑώρων,");
    expect([u.code, u.stderr]).toEqual([0, ""]);
    expect(readFileSync(join(root, file), "utf8")).not.toContain(row);
    // nothing left to amend or withdraw
    expect(run("unflag", "1kgdms", "588", "27", "ἑώρων,").stderr).toContain("has no flag row");
    expect(run("flag", "--replace", "1kgdms", "588", "27", "ἑώρων,", "image: x").code).toBe(1);
    writeFileSync(join(root, file), was);
  });
});

describe("gsb-swete audit compare", () => {
  it("seals the reading only if it is what the reader reported", () => {
    const dir = join(cache, "audit", "test-blind");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "README.txt"), "packet\n");
    const page = readFileSync(`${SWETE}/pages/gen/v1-0039.txt`, "utf8");
    // the reader misread one breathing on the first line
    const reading = page
      .split("\n")
      .filter((l) => !l.startsWith("#"))
      .join("\n")
      .replace("Ἑνώχ.", "Ἐνώχ.");
    writeFileSync(join(dir, "reading.txt"), reading);
    const hash = createHash("sha256").update(reading).digest("hex");
    const wrong = swete(["audit", "compare", "gen", "39", dir, "0".repeat(64)]);
    expect(wrong.code).toBe(1);
    expect(wrong.stderr).toContain("not the 0000");
    const right = swete(["audit", "compare", "gen", "39", dir, hash]);
    expect([right.code, right.stderr]).toEqual([0, ""]);
    expect(right.stdout).toContain(
      `sha256 ${hash} (sealed, read-only; the hash the reader reported)`
    );
    expect(right.stdout).toContain("  line 1: page Ἑνώχ. | reader Ἐνώχ.\n");
    // without the reader's hash, the sealed file still compares, with a note
    expect(swete(["audit", "compare", "gen", "39", dir]).stdout).toContain("NOTE no hash given");
  });
});

describe("gsb-swete apparatus on data/", () => {
  const rows = `${SWETE}/apparatus/08-ruth.tsv`;
  it("reproduces the committed rows of Ruth and matches every lemma", () => {
    rmSync(join(root, rows));
    const r = inCopy(() => swete(["apparatus", "rows", "ruth"]));
    expect([r.code, r.stderr]).toEqual([0, ""]);
    expect(r.stdout).toMatch(/7 done leaves, .* \(100\.0%\): 0 unmatched, 0 ambiguous/);
    expect(readFileSync(join(root, rows)).equals(readFileSync(rows))).toBe(true);
  });
  it("finds every committed table fresh, and fails on a stale one (#352)", () => {
    const ok = inCopy(() => swete(["apparatus", "rows", "--check"]));
    expect([ok.code, ok.stderr, ok.stdout]).toEqual([
      0,
      "",
      "apparatus rows: 0 tables out of date\n",
    ]);
    const jer = join(root, `${SWETE}/apparatus/48-jer.tsv`);
    const committed = readFileSync(jer, "utf8");
    // main's stale table before #352: Jer 23:9's title had moved the words on by three
    const stale = committed.replace("\t23:9\t4\tΣυνετρίβη\t", "\t23:9\t1\tΣυνετρίβη\t");
    expect(stale).not.toBe(committed);
    writeFileSync(jer, stale);
    try {
      const r = inCopy(() => swete(["apparatus", "rows", "--check"]));
      expect([r.code, r.stdout]).toEqual([
        1,
        `  ${SWETE}/apparatus/48-jer.tsv: stale -- run npm run gsb:swete -- apparatus rows jer\n` +
          "apparatus rows: 1 tables out of date\n",
      ]);
    } finally {
      writeFileSync(jer, committed);
    }
  }, 300_000);
  it("shows every leaf of Ruth done", () => {
    const r = inCopy(() => swete(["apparatus", "status", "ruth"]));
    expect([r.code, r.stdout.split("\n").at(-2)]).toEqual([0, "7 done, 0 wip, 0 FAIL, 0 missing"]);
  });
  it("lists the leaves by state, with no batch left once every leaf is done", () => {
    const r = inCopy(() => swete(["apparatus", "batches", "12"]));
    expect([r.code, r.stderr]).toEqual([0, ""]);
    expect(r.stdout).toMatch(/^ruth +570-576 +7 +0 +0 +0 +0$/m);
    // Every leaf is done now (#218), so no batch is left to cut.
    expect(r.stdout).toMatch(/^obad +69-71 +3 +0 +0 +0 +0$/m);
    expect(r.stdout).toMatch(/^total +2410 leaves: 2410 done, 0 wip, 0 FAIL, 0 missing/m);
    expect(r.stdout).not.toMatch(/^[0-9]{3} {2}/m);
    expect(swete(["apparatus", "batches", "0"]).code).toBe(1);
  }, 60_000);
  it("logs a decision for the leaf as a whole (LINE 0) before any verse line", () => {
    const file = `${SWETE}/apparatus/gen/v1-0044.txt`;
    writeFileSync(join(root, file), "# theoldtestamenti00unknuoft leaf 0044 (printed page 12)\n");
    const r = inCopy(() =>
      swete(["apparatus", "flag", "gen", "44", "0", "band", "image: band set by hand"])
    );
    expect([r.code, r.stderr]).toEqual([0, ""]);
    expect(readFileSync(join(root, file.replace(".txt", ".decisions.tsv")), "utf8")).toMatch(
      /\t44\t0\tband\timage: band set by hand\n$/
    );
    expect(inCopy(() => swete(["apparatus", "flag", "gen", "44", "3", "x", "image: y"])).code).toBe(
      1
    );
  });
  it("logs a supplied lemma, and a note's end printed on the next leaf (continued:)", () => {
    const head = (n: number) =>
      `# theoldtestamenti00unknuoft leaf 00${n} (printed page ${n - 32})\n# box 1 2 3 4\n`;
    const file = (n: number) => `${SWETE}/apparatus/gen/v1-00${n}.txt`;
    writeFileSync(join(root, file(44)), head(44) + "10:1 αβ] γδ A | εζ...κλ] ηθ ικ A\n");
    writeFileSync(join(root, file(45)), head(45) + "10:2 μν] ξο A\n");
    const flag = (...a: string[]) => inCopy(() => swete(["apparatus", "flag", "gen", ...a]));
    expect(flag("44", "1", "γδ A", "supplied: the lemma ours").code).toBe(0);
    expect(flag("45", "0", "ηθ ικ A", "continued: the 10:1 note begun on leaf 44").code).toBe(0);
    // the text must be the end of the note as leaf 44 has it, on LINE 0
    expect(flag("45", "0", "ηθ ικ B", "continued: x").stderr).toContain("leaf 44's file has no");
    expect(flag("45", "1", "ηθ ικ A", "continued: x").code).toBe(1);
    expect(flag("45", "1", "ξο A", "guess: x").code).toBe(1);
  });
  it("amends a decision row in place and withdraws it (#323)", () => {
    const head = "# theoldtestamenti00unknuoft leaf 0046 (printed page 14)\n# box 1 2 3 4\n";
    const file = `${SWETE}/apparatus/gen/v1-0046.txt`;
    const rows = join(root, file.replace(".txt", ".decisions.tsv"));
    const was = [readFileSync(join(root, file), "utf8"), readFileSync(rows, "utf8")];
    writeFileSync(join(root, file), head + "10:3 αβ] γδ A\n10:4 εζ] ηθ A\n");
    rmSync(rows);
    const app = (...a: string[]) => inCopy(() => swete(["apparatus", ...a]));
    expect(app("flag", "gen", "46", "1", "γδ A", "image: first").code).toBe(0);
    expect(app("flag", "gen", "46", "2", "ηθ A", "image: second").code).toBe(0);
    const r = app("flag", "--replace", "gen", "46", "1", "γδ A", "ambiguous: amended");
    expect([r.code, r.stderr]).toEqual([0, ""]);
    const body = (s: string) =>
      s
        .split("\n")
        .slice(1, -1)
        .map((l) => l.split("\t").slice(3));
    expect(body(readFileSync(rows, "utf8"))).toEqual([
      ["1", "γδ A", "ambiguous: amended"],
      ["2", "ηθ A", "image: second"],
    ]);
    expect(app("unflag", "gen", "46", "1", "γδ A").code).toBe(0);
    expect(body(readFileSync(rows, "utf8"))).toEqual([["2", "ηθ A", "image: second"]]);
    expect(app("unflag", "gen", "46", "1", "γδ A").stderr).toContain("has no row for line 1");
    expect(app("flag", "--replace", "gen", "46", "1", "γδ A", "image: x").code).toBe(1);
    writeFileSync(join(root, file), was[0]);
    writeFileSync(rows, was[1]);
  });
  it("checks a leaf that will not stamp, writing nothing (apparatus check)", () => {
    const file = `${SWETE}/apparatus/ruth/v1-0571.txt`;
    const was = readFileSync(join(root, file), "utf8");
    writeFileSync(join(root, file), was + "1:22 εν] ενι\n");
    const r = inCopy(() => swete(["apparatus", "check", "ruth", "571"]));
    expect(r.code).toBe(1);
    expect(r.stdout).toMatch(/^ruth\t1:11\t571\t/m);
    expect(r.stdout).toContain("a reading with no witness: ενι");
    expect(r.stdout).toMatch(/\(nothing written\)/);
    expect(readFileSync(join(root, file), "utf8")).toBe(was + "1:22 εν] ενι\n");
    writeFileSync(join(root, file), was);
  });
  it("sets the margin siglum by hand and warns of a siglum the leaf does not collate (apparatus collated)", () => {
    const file = `${SWETE}/apparatus/ruth/v1-0571.txt`;
    const was = readFileSync(join(root, file), "utf8");
    writeFileSync(join(root, file), was + "1:22 εν] ενι ℵ\n");
    const set = (s: string) => inCopy(() => swete(["apparatus", "collated", "ruth", "571", s]));
    expect(set("Syr").code).toBe(1);
    const r = set("A");
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("ℵ is not collated on this leaf (# collated A)");
    expect(readFileSync(join(root, file), "utf8")).toMatch(/^# box [^\n]*\n# collated A\n/m);
    const st = inCopy(() => swete(["apparatus", "status", "ruth"]));
    expect([st.code, st.stdout.includes("FAIL")]).toEqual([1, true]);
    // (round 8) done refuses it too, as check/data does
    const done = inCopy(() => swete(["apparatus", "done", "ruth", "571"]));
    expect(done.code).toBe(1);
    expect(done.stdout).toContain("ℵ is not collated on this leaf");
    writeFileSync(join(root, file), was);
  });
  it("sends Tobit's ℵ text to tob's apparatus files, and leaves it out of the batches", () => {
    const r = swete(["apparatus", "ocr", "tob-s", "840"]);
    expect([r.code, r.stderr]).toEqual([
      1,
      "gsb-swete: tob-s has no apparatus files of its own: Swete prints one apparatus for it and tob, filed under tob: run npm run gsb:swete -- apparatus ocr tob 840\n",
    ]);
  });
  it("answers bad arguments with its usage", () => {
    const r = swete(["apparatus", "nope"]);
    expect([r.code, r.stderr.split("\n")[0]]).toEqual([
      2,
      "gsb-swete: unknown apparatus command or wrong arguments: nope",
    ]);
  });
});

describe("gsb-swete-verses on data/", () => {
  it("previews a book's table from its pages", () => {
    const r = sweteVerses([`${SWETE}/pages/obad`]);
    expect([r.code, r.stderr]).toEqual([0, ""]);
    expect(r.stdout).toBe(readFileSync(`${SWETE}/39-obad.tsv`, "utf8"));
  });
  it("names a missing directory", () => {
    expect(sweteVerses(["nowhere"])).toEqual({
      stdout: "",
      stderr:
        "gsb-swete-verses: no page directory nowhere\n  transcribe pages there first (see .claude/skills/gsb-transcribe/SKILL.md)\n",
      code: 1,
    });
  });
});

describe("gsb-swete-fetch, offline", () => {
  it("cuts one leaf out of a volume's hOCR as the awk did", () => {
    const vol =
      '<html>\n<div class="ocr_page" title=\'image "x_0001.jp2"\'>\none\n</div>\n' +
      '<div class="ocr_page" title=\'image "x_0002.jp2"\'>\ntwo\n</div>\n</html>';
    expect(cutLeaf(vol, 2)).toBe(
      '<div class="ocr_page" title=\'image "x_0002.jp2"\'>\ntwo\n</div>\n</html>\n'
    );
    expect(cutLeaf(vol, 3)).toBe("");
  });
  it("fetches a volume file from the server archive.org says is up, not a fixed d1", () => {
    // vol. I on 2026-12-25: d1 answered 502 and only d2 was workable.
    const meta =
      '{"alternate_locations":{"servers":[{"server":"dn1.eu.archive.org","dir":"/0/items/x"}]},' +
      '"d1":"ia1.us.archive.org","d2":"ia2.us.archive.org","dir":"/32/items/x",' +
      '"server":"ia2.us.archive.org","workable_servers":["ia2.us.archive.org"]}';
    expect(itemBase("x", meta)).toBe("https://ia2.us.archive.org/32/items/x");
    for (const none of ["", "{}", "<html>"])
      expect(itemBase("x", none)).toBe("https://archive.org/download/x");
  });
  it("finds its cache as the sh script did (an empty variable is unset)", () => {
    expect(fetchCache({ GSB_SWETE_CACHE: "/c" })).toBe("/c");
    expect(fetchCache({ GSB_SWETE_CACHE: "", XDG_CACHE_HOME: "/x", HOME: "/h" })).toBe(
      "/x/gsb-swete"
    );
    expect(fetchCache({ HOME: "/h" })).toBe("/h/.cache/gsb-swete");
  });
  it("answers its usage and bad arguments", async () => {
    expect(await sweteFetch([])).toEqual({ stdout: "", stderr: fetchUsage(cache), code: 2 });
    expect((await sweteFetch(["-h"])).code).toBe(0);
    expect(await sweteFetch(["4", "1"])).toEqual({
      stdout: "",
      stderr: "gsb-swete-fetch: unknown volume '4': use 1, 2 or 3 (see --help)\n",
      code: 1,
    });
    expect((await sweteFetch(["1"])).stderr).toBe(
      "gsb-swete-fetch: no leaves given: e.g. npm run gsb:swete:fetch -- 1 39 40 (see --help)\n"
    );
    expect((await sweteFetch(["1", "3x"])).stderr).toBe(
      "gsb-swete-fetch: leaf '3x' is not a number (see --help)\n"
    );
  });
});
