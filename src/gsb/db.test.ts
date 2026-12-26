// The database builder: a tiny database built from a two-verse data/ tree in
// a temporary directory and queried (row counts, the word_english view,
// full-text search, SQL quoting); and the whole database built from the real
// data/ (about 25 seconds), with rows checked. The whole SQL text is pinned in
// pinned-sql.test.ts.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dbCli } from "./db-cli.js";
import {
  buildDatabase,
  json,
  markdownSection,
  spellingVariant,
  sql,
  sqliteProblem,
  EMPTY,
} from "./db.js";

const repo = process.cwd();
const schema = readFileSync(join(repo, "data/schema.sql"), "utf8");

/** Rows of QUERY against the database file DB, each a list of strings (NULL as ""). */
async function q(db: string, query: string): Promise<string[][]> {
  const h = await sqlite.open({
    filename: db,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY,
  });
  try {
    const rows = await h.all<Record<string, unknown>[]>(query);
    return rows.map((r) => Object.values(r).map((v) => (v === null ? "" : String(v))));
  } finally {
    await h.close();
  }
}

/** Run F with the working directory at DIR. */
async function inDir<T>(dir: string, f: () => Promise<T>): Promise<T> {
  const old = process.cwd();
  process.chdir(dir);
  try {
    return await f();
  } finally {
    process.chdir(old);
  }
}

// #286: a word the literal layer gives a new lemma keeps the table's Strong's
// number only when the new lemma is the table's spelled another way.
describe("spellingVariant", () => {
  it("takes one word spelled two ways for one", () => {
    const same: readonly (readonly [string, string])[] = [
      ["Ἰερουσαλήμ", "Ἱερουσαλήμ"], // breathing
      ["Σειών", "Σιών"], // ει for ι
      ["γένημα", "γέννημα"], // a doubled letter
      ["ἐπιλαμβάνω", "ἐπιλαμβάνομαι"], // the middle
      ["ἐμπίμπρημι", "ἐμπίπρημι"], // a consonant more
      ["Μωσῆς", "Μωϋσῆς"],
      ["Ἠλειού", "Ἠλίας"],
      ["Ἰουδά", "Ἰούδας"],
      ["μήν", "μήν (II)"], // a homograph's label
    ];
    for (const [a, b] of same) expect([a, b, spellingVariant(a, b)]).toEqual([a, b, true]);
  });

  it("tells different words apart", () => {
    const different: readonly (readonly [string, string])[] = [
      ["θεέ", "θεός"],
      ["βάαλ", "Βάαλ"], // a common word and a name
      ["Ἀνά", "ἀνά"],
      ["κάλος", "καλός"], // the accent
      ["πώς", "πῶς"],
      ["βάρις", "βάρος"], // a vowel
      ["Ἐλλαδά", "Ἑλλάς"], // two letters in a short name
    ];
    for (const [a, b] of different) expect([a, b, spellingVariant(a, b)]).toEqual([a, b, false]);
  });
});

describe("sql and json", () => {
  it("writes literals", () => {
    expect([sql(false), sql(""), sql(EMPTY), sql(3), sql("God's"), sql("in")]).toEqual([
      "NULL",
      "NULL",
      "''",
      "3",
      "'God''s'",
      "'in'",
    ]);
    // a sense named `empty` (of κενός) is a name like any other
    expect(sql("empty")).toBe("'empty'");
    expect(json(['a"b', "c\\d", "e\nf", 1, true])).toBe('["a\\"b","c\\\\d","e\\u000af",1,true]');
  });

  it("finds a markdown section", () => {
    const md = "# T\n\n## A\n\n one \n\n## B\nx";
    expect([markdownSection(md, "A"), markdownSection(md, "B"), markdownSection(md, "C")]).toEqual([
      "one",
      "x",
      "",
    ]);
  });

  it("has a SQLite with JSON and FTS5", async () => {
    expect(await sqliteProblem()).toBe(null);
  });
});

describe("gsb-db on a two-verse tree", () => {
  const tmp = mkdtempSync(join(tmpdir(), "gsb-db-test-"));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));
  const put = (path: string, text: string) => {
    mkdirSync(dirname(join(tmp, path)), { recursive: true });
    writeFileSync(join(tmp, path), text);
  };
  const db = join(tmp, "out.sqlite");

  beforeAll(async () => {
    put("data/schema.sql", schema);
    put(
      "data/books.tsv",
      "nn\tid\tenglish\tgreek\ttestament\tdeuterocanonical\trole\tsource\tnotes\tchapters\n01\tgen\tGenesis\tΓένεσις\tOT\tno\tmain\tswete\t\t50\n"
    );
    put(
      "data/greek/01-gen.tsv",
      "ref\tn\tpre\tword\tpost\tlemma\tstrong\tmorph\tflags\n" +
        "gen.1.1\t1\t\tΕΝ\t\t\t\t\tcaps\n" +
        "gen.1.1\t2\t\tἀρχῇ\t.\tἀρχή\tG746\t\t\n" +
        "gen.1.2\t1\t\tἡ\t\tὁ\tG3588\t\t\n" +
        "gen.1.2\t2\t\tγῆ\t.\tγῆ\tG1093\t\tlemma?,bracket\n"
    );
    put(
      "data/lexicon/glosses/01-alpha.yaml",
      "# yaml-language-server: $schema=../../schema/glosses.schema.json\n" +
        '- lemma: "ἐν"\n  senses:\n    - sense: in\n      gloss: ["in"]\n      why: "w"\n' +
        '- lemma: "ἀρχή"\n  senses:\n    - sense: beginning\n      gloss: ["beginning"]\n      why: "God\'s \'first\' word"\n'
    );
    put(
      "data/translation/01-gen/001.yaml",
      "# yaml-language-server: $schema=../../schema/translation.schema.json\n" +
        '- note: "Chapter note."\n' +
        "- verse: 1\n" +
        "  status: draft\n" +
        '  literal:\n    - clause: [["In", [1, in, "ἐν"]], ["[the]"], ["beginning.", 2]]\n' +
        '  readable: "In the beginning."\n' +
        '  notes:\n    - word: 2\n      note: "Word note."\n'
    );
    put("data/audio/capitals.tsv", "ref\tn\tcapitals\tspoken\tbasis\ngen.1.1\t1\tΕΝ\tἐν\tb\n");
    put(
      "data/sources/swete/decisions.tsv",
      "book\tscan\tleaf\tline\treading_a\treading_b\treading_c_first\tchosen\tbasis\ngen\tscan\t33\t1\tEN\tἘΝ\tΕΝ\tΕΝ\timage\n"
    );
    await inDir(tmp, async () => {
      expect(await dbCli(["out.sqlite"])).toEqual({
        stdout: "GSB: out.sqlite\n",
        stderr: "",
        code: 0,
      });
    });
  });

  it("has the words and verses", async () => {
    expect(await q(db, "SELECT count(*) FROM words")).toEqual([["4"]]);
    expect(await q(db, "SELECT ref, greek FROM verses ORDER BY id")).toEqual([
      ["gen.1.1", "ΕΝ ἀρχῇ."],
      ["gen.1.2", "ἡ γῆ."],
    ]);
    expect(await q(db, "SELECT flags FROM words WHERE ref = 'gen.1.2' AND n = 2")).toEqual([
      ['["lemma?","bracket"]'],
    ]);
  });

  it("aligns the translation", async () => {
    expect(
      await q(
        db,
        "SELECT n, lemma, sense, english FROM word_english WHERE ref = 'gen.1.1' ORDER BY n"
      )
    ).toEqual([
      ["1", "ἐν", "in", "In"],
      ["2", "ἀρχή", "beginning", "beginning."],
    ]);
    expect(
      await q(db, "SELECT seg, clause, text, supplied FROM translation_segments ORDER BY seg")
    ).toEqual([
      ["1", "0", "In", "0"],
      ["2", "0", "[the]", "1"],
      ["3", "0", "beginning.", "0"],
    ]);
  });

  it("quotes, searches and keeps notes", async () => {
    expect(await q(db, "SELECT why FROM glosses WHERE lemma = 'ἀρχή'")).toEqual([
      ["God's 'first' word"],
    ]);
    expect(
      await q(
        db,
        "SELECT v.ref FROM search JOIN verses v ON v.id = search.rowid WHERE search MATCH 'greek_plain: αρχη'"
      )
    ).toEqual([["gen.1.1"]]);
    expect(
      await q(db, "SELECT count(*) FROM search WHERE search MATCH 'english: beginning'")
    ).toEqual([["1"]]);
    expect(
      await q(
        db,
        "SELECT ifnull(chapter,''), ifnull(ref,''), ifnull(n,''), markdown FROM notes ORDER BY id"
      )
    ).toEqual([
      ["1", "", "", "Chapter note."],
      ["1", "gen.1.1", "2", "Word note."],
    ]);
  });

  it("stores the transcription decisions compactly", async () => {
    expect(await q(db, "SELECT leaf, chosen FROM transcription_decisions")).toEqual([["33", "ΕΝ"]]);
    // A reading equal to the chosen one is NULL, the basis a number; the view
    // spells every value out again.
    expect(
      await q(db, "SELECT ifnull(reading_c, 'NULL'), basis FROM transcription_decision_rows")
    ).toEqual([["NULL", "1"]]);
    expect(
      await q(
        db,
        "SELECT scan, reading_a, reading_b, reading_c, chosen, basis FROM transcription_decisions"
      )
    ).toEqual([["scan", "EN", "ἘΝ", "ΕΝ", "ΕΝ", "image"]]);
  });

  it("gives the same bytes for the same inputs", async () => {
    await inDir(tmp, () => buildDatabase("again.sqlite"));
    expect(readFileSync(join(tmp, "again.sqlite")).equals(readFileSync(db))).toBe(true);
  });

  it("answers the command line", async () => {
    expect((await dbCli(["--help"])).stdout).toMatch(/^Usage: npm run gsb:db -- \[OUT\]/);
    expect(await dbCli(["doctor"])).toEqual({
      stdout: "sqlite3: ok (JSON and FTS5 available)\n",
      stderr: "",
      code: 0,
    });
    expect((await dbCli(["a", "b"])).code).toBe(2);
    await inDir(tmpdir(), async () => {
      expect(await dbCli([])).toEqual({
        stdout: "",
        stderr: "gsb-db: data/books.tsv not found; run from the repo root (make gsb/db)\n",
        code: 1,
      });
    });
  });

  it("refuses a broken concordance", async () => {
    const bad = mkdtempSync(join(tmpdir(), "gsb-db-bad-"));
    try {
      mkdirSync(join(bad, "data/lexicon/glosses"), { recursive: true });
      writeFileSync(join(bad, "data/books.tsv"), "nn\tid\n");
      writeFileSync(
        join(bad, "data/lexicon/glosses/01-alpha.yaml"),
        "# yaml-language-server: $schema=../../schema/glosses.schema.json\n" +
          '- lemma: "ἐν"\n  senses:\n    - sense: in\n      gloss: ["in"]\n      why: "w"\n'.repeat(
            2
          )
      );
      const lines: string[] = [];
      await inDir(bad, async () => {
        await expect(buildDatabase("x.sqlite", { say: (l) => lines.push(l) })).rejects.toThrow(
          "fix the concordance first (see `make gsb/lint`)"
        );
      });
      expect(lines).toEqual([
        "data/lexicon/glosses/: lemma ἐν is listed twice; merge its senses into the first entry",
      ]);
      // a file its schema rejects stops the build before that, naming the place
      writeFileSync(
        join(bad, "data/lexicon/glosses/01-alpha.yaml"),
        '# yaml-language-server: $schema=../../schema/glosses.schema.json\n- lemma: "ἐν"\n  senses: []\n'
      );
      await inDir(bad, async () => {
        await expect(buildDatabase("x.sqlite")).rejects.toThrow(
          "data/lexicon/glosses/01-alpha.yaml: /0/senses: must NOT have fewer than 1 items"
        );
      });
    } finally {
      rmSync(bad, { recursive: true, force: true });
    }
  });
});

describe("gsb-db on a book in our own text (#452)", () => {
  // Swete's three verses; ours leaves out 1.1#1 and the whole of 1.3, and
  // puts a word in after 1.2#1, as rule 4 does.
  const tmp = mkdtempSync(join(tmpdir(), "gsb-db-ours-"));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));
  const put = (path: string, text: string) => {
    mkdirSync(dirname(join(tmp, path)), { recursive: true });
    writeFileSync(join(tmp, path), text);
  };
  const db = join(tmp, "out.sqlite");

  beforeAll(async () => {
    put("data/schema.sql", schema);
    put(
      "data/books.tsv",
      "nn\tid\tenglish\tgreek\ttestament\tdeuterocanonical\trole\tsource\tnotes\tchapters\n01\tgen\tGenesis\tΓένεσις\tOT\tno\tmain\tswete\t\t50\n"
    );
    put(
      "data/greek/01-gen.tsv",
      "ref\tn\tpre\tword\tpost\tlemma\tstrong\tmorph\tflags\n" +
        "gen.1.1\t1\t\tἐν\t\tἐν\tG1722\t\t\n" +
        "gen.1.1\t2\t\tἀρχῇ\t.\tἀρχή\tG746\t\t\n" +
        "gen.1.2\t1\t\tἡ\t\tὁ\tG3588\t\t\n" +
        "gen.1.2\t2\t\tγῆ\t.\tγῆ\tG1093\t\t\n" +
        "gen.1.3\t1\t\tφῶς\t.\tφῶς\tG5457\t\t\n"
    );
    put("data/text/01-gen.tsv", "chapter\tverse\ttext\n1\t1\tἀρχῇ.\n1\t2\tἡ δὲ γῆ.\n1\t3\t\n");
    put(
      "data/text/01-gen.words.tsv",
      "ref\tn\tword\tstatus\tsource\trule\twitness\tapparatus\n" +
        "gen.1.1\t1\tἐν\tomitted\tswete\t#222 rule 2\tXII\tswete:33:1:εν\n" +
        "gen.1.1\t2\tἀρχῇ\tkept\tswete\t\t\t\n" +
        "gen.1.2\t1\tἡ\tkept\tswete\t\t\t\n" +
        "gen.1.2\t1.1\tδὲ\tadded\tlucianic\t#222 rule 4\t82\tbrooke-mclean:1:1:δε\n" +
        "gen.1.2\t2\tγῆ\tkept\tswete\t\t\t\n" +
        "gen.1.3\t1\tφῶς\tomitted\tswete\t#222 rule 2\t88\tswete:33:3:φως\n"
    );
    put(
      "data/lexicon/glosses/01-alpha.yaml",
      "# yaml-language-server: $schema=../../schema/glosses.schema.json\n" +
        '- lemma: "ὁ"\n  senses:\n    - sense: the\n      gloss: ["the"]\n      why: "w"\n' +
        '- lemma: "δέ"\n  senses:\n    - sense: but\n      gloss: ["but"]\n      why: "w"\n' +
        '- lemma: "γῆ"\n  senses:\n    - sense: earth\n      gloss: ["earth"]\n      why: "w"\n'
    );
    put(
      "data/translation/01-gen/001.yaml",
      "# yaml-language-server: $schema=../../schema/translation.schema.json\n" +
        "- verse: 2\n  status: draft\n" +
        '  literal: [["But", [1.001, but, "δέ"]], ["the earth.", 1, 2]]\n'
    );
    await inDir(tmp, () => buildDatabase("out.sqlite"));
  });

  it("holds our words, Swete's numbers and the words put in between them", async () => {
    expect(await q(db, "SELECT ref, n, word FROM words ORDER BY ref, n")).toEqual([
      ["gen.1.1", "2", "ἀρχῇ"],
      ["gen.1.2", "1", "ἡ"],
      ["gen.1.2", "1.001", "δὲ"],
      ["gen.1.2", "2", "γῆ"],
    ]);
    expect(
      await q(db, "SELECT n, lemma, english FROM word_english WHERE ref = 'gen.1.2' ORDER BY n")
    ).toEqual([
      ["1", "ὁ", "the earth."],
      ["1.001", "δέ", "But"],
      ["2", "γῆ", "the earth."],
    ]);
  });

  it("keeps the place of a verse our text does not have", async () => {
    expect(await q(db, "SELECT ref, greek FROM verses ORDER BY id")).toEqual([
      ["gen.1.1", "ἀρχῇ."],
      ["gen.1.2", "ἡ δὲ γῆ."],
      ["gen.1.3", ""],
    ]);
  });

  it("says what our text leaves out and puts in, and why", async () => {
    expect(
      await q(
        db,
        "SELECT ref, n, status, ifnull(swete, 'NULL'), rule, witness FROM text_departures ORDER BY ref, n"
      )
    ).toEqual([
      ["gen.1.1", "1", "omitted", "ἐν", "#222 rule 2", "XII"],
      ["gen.1.2", "1.001", "added", "NULL", "#222 rule 4", "82"],
      ["gen.1.3", "1", "omitted", "φῶς", "#222 rule 2", "88"],
    ]);
  });

  it("still gives the pronunciation of every word Swete prints", async () => {
    const said = (await q(db, "SELECT spelling FROM pronunciations")).flat();
    expect(said).toEqual(expect.arrayContaining(["ἐν", "φῶσ", "δέ"]));
  });
});

describe("gsb-db on data/", () => {
  const tmp = mkdtempSync(join(tmpdir(), "gsb-db-full-"));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));
  const db = join(tmp, "gsb.sqlite");
  beforeAll(() => buildDatabase(db), 180_000);

  it("holds every verse once, searchable", async () => {
    expect(
      await q(
        db,
        "SELECT (SELECT count(*) FROM verses) = (SELECT count(*) FROM search), " +
          "(SELECT count(*) FROM translation t WHERE NOT EXISTS (SELECT 1 FROM verses v WHERE v.ref = t.ref)), " +
          "(SELECT count(*) FROM books)"
      )
    ).toEqual([["1", "0", "82"]]);
  });

  it("reads our text, with a place for each verse it leaves out (#452)", async () => {
    expect(
      await q(
        db,
        "SELECT count(*), sum(greek = ''), " +
          "(SELECT count(*) FROM text_departures d JOIN words w ON w.ref = d.ref AND w.n = d.n WHERE d.status = 'omitted'), " +
          "(SELECT count(*) FROM translation t JOIN verses v ON v.ref = t.ref WHERE v.greek = '') " +
          "FROM verses WHERE ref IN ('job.36.5', 'job.36.6', 'job.36.7')"
      )
    ).toEqual([["3", "2", "0", "0"]]);
  });

  // Rows pinned from the real data.
  it("has Genesis 1:1 as built from data/", async () => {
    expect(
      await q(
        db,
        "SELECT id, chapter, verse, swete_ref, leaf_first, line_first, greek FROM verses WHERE ref = 'gen.1.1'"
      )
    ).toEqual([
      ["1", "1", "1", "1:1", "33", "1", "ΕΝ ΑΡΧΗ ἐποίησεν ὁ θεὸς τὸν οὐρανὸν καὶ τὴν γῆν."],
    ]);
    expect(
      await q(db, "SELECT n, word, lemma, morph, flags FROM words WHERE ref = 'gen.1.1' AND n <= 2")
    ).toEqual([
      ["1", "ΕΝ", "ἐν", "PREP", '["caps"]'],
      ["2", "ΑΡΧΗ", "ἀρχή", "N-DSF", '["caps","lemma?"]'],
    ]);
    expect(
      await q(
        db,
        "SELECT layer, status, source FROM translation WHERE ref = 'gen.1.1' ORDER BY layer"
      )
    ).toEqual([["literal", "draft", "generated"]]);
  });

  // A's running text from Swete's notes (#217): ours with A's readings applied.
  it("gives each collated manuscript's running text", async () => {
    expect(
      await q(
        db,
        "SELECT text, status FROM witness_texts WHERE manuscript = 'A' AND ref = 'ruth.1.1'"
      )
    ).toEqual([
      [
        "Καὶ ἐγένετο εν ταις ημεραις ἐν τῷ κρίνειν τοὺς κριτὰς καὶ ἐγένετο λιμὸς ἐν τῇ γῇ καὶ ἐπορεύθη ἀνὴρ ἀπὸ Βηθλεεμ τῆς Ἰούδα τοῦ παροικῆσαι ἐν ἀγρῷ Μωάβ αὐτὸς καὶ ἡ γυνὴ αὐτοῦ καὶ οἱ δυο υἱοὶ αὐτοῦ",
        "complete",
      ],
    ]);
  });

  // Swete's unaccented capitals are said by their recorded accented form (#162).
  it("gives every word in capitals an audio file", async () => {
    const rows = await q(
      db,
      `SELECT w.ref, w.word, p.audio FROM words w
       LEFT JOIN pronunciation_keys k ON k.text = w.word
       LEFT JOIN pronunciations p ON p.spelling = k.spelling
       WHERE w.flags LIKE '%"caps"%' ORDER BY w.ref`
    );
    expect(rows.length).toBe(6); // the openings left after #165 restored ΚΑΙ and ΤΟ, Sirach accented ΠΑΡΟΙΜΙΑΙ, 3 Macc 1:1 Ο, and 4 Macc 1:1 ΦΙΛΟΣΟΦΩΤΑΤΟΝ
    expect(rows.filter(([, , audio]) => !existsSync(join(repo, "data/audio/word", audio)))).toEqual(
      []
    );
    expect(rows.find(([ref, word]) => ref === "gen.1.1" && word === "ΑΡΧΗ")).toEqual([
      "gen.1.1",
      "ΑΡΧΗ",
      "a1rxh57.mp3",
    ]);
  });

  // The owner's ruling of 2026-12-25 (#220): kept and flagged, for others to see.
  it("keeps the readings Holmes–Parsons credit to an interpreter, flagged", async () => {
    expect(
      await q(
        db,
        "SELECT witness, status FROM witness_readings WHERE source = 'holmes-parsons' AND ref = 'gen.8.11' AND reading = 'θαλλον'"
      )
    ).toEqual([["83", "interpreter"]]);
  });

  // `40:1 om και—(17) σκηνην k`, `40:10 om λουσεις—(30) αυτων m` (#445)
  it("has the manuscripts Brooke–McLean's notes say omit a verse", async () => {
    const omitting = (ref: string) =>
      q(
        db,
        `SELECT omitted FROM witness_omissions WHERE source = 'brooke-mclean' AND book = 'exod' AND source_ref = '${ref}'`
      );
    expect(await omitting("40:14")).toEqual([["k m"]]);
    expect(await omitting("1:1")).toEqual([]);
  });

  // Ps 50: the title runs on into Swete's verse 2, then the verses are poetry lines.
  it("has the printed lines of Psalm 50", async () => {
    expect(
      await q(
        db,
        "SELECT ref, line_first, line_last FROM verses WHERE ref IN ('ps.50.1', 'ps.50.2') ORDER BY id"
      )
    ).toEqual([
      ["ps.50.1", "17", "17"],
      ["ps.50.2", "17", "19"],
    ]);
    expect(
      await q(
        db,
        "SELECT ref, n, kind FROM verse_lines WHERE ref IN ('ps.50.1', 'ps.50.2', 'ps.50.3') ORDER BY ref, n"
      )
    ).toEqual([
      ["ps.50.1", "1", "T"],
      ["ps.50.2", "1", "T"],
      ["ps.50.2", "4", "T"],
      ["ps.50.2", "11", "T"],
      ["ps.50.3", "1", "S"],
      ["ps.50.3", "10", "S1"],
    ]);
  });

  // Both numberings (#67): Swete's own and the English, from english.tsv.
  it("gives each verse its Swete and English numbers", async () => {
    expect(
      await q(
        db,
        `SELECT ref, swete_ref, english_ref FROM verses WHERE ref IN
         ('ps.3.1', 'ps.3.2', 'ps.9.21', 'ps.9.22', 'ps.50.2', 'ps.50.3', 'ps.113.9', 'ps.151.1',
          '2esd.10.1', '2esd.14.1', 'esth.1.1a', 'esth.1.1', 'esth.4.17aa', 'esth.5.1a',
          'dan.3.24', 'dan.3.91', 'jer.25.15', 'gen.1.1') ORDER BY id`
      )
    ).toEqual([
      ["gen.1.1", "1:1", "genesis.1.1"],
      ["2esd.10.1", "10:1", "ezra.10.1"],
      ["2esd.14.1", "14:1", "nehemiah.4.1"],
      ["esth.1.1a", "A:1", "esther.11.2"],
      ["esth.1.1", "1:1", "esther.1.1"],
      ["esth.4.17aa", "C:27", "esther.14.16"],
      ["esth.5.1a", "D:1", "esther.15.4"],
      ["ps.3.1", "3:1", ""],
      ["ps.3.2", "3:2", "psalm.3.1"],
      ["ps.9.21", "9:21", "psalm.9.20"],
      ["ps.9.22", "9:22", "psalm.10.1"],
      ["ps.50.2", "50:2", ""],
      ["ps.50.3", "50:3", "psalm.51.1"],
      ["ps.113.9", "113:9", "psalm.115.1"],
      ["ps.151.1", "151:1", ""],
      ["jer.25.15", "32:1", "jeremiah.25.15"],
      ["dan.3.24", "3:24", ""],
      ["dan.3.91", "3:91", "daniel.3.24"],
    ]);
    expect(
      await q(db, "SELECT chapters FROM books WHERE id IN ('esth', 'dan') ORDER BY ord")
    ).toEqual([["10"], ["12"]]);
  });

  // #286: a word's Strong's number is its lemma's, not the CC0 table's, where
  // the literal layer's lemma differs from the table's.
  it("gives a word its own lemma's Strong's number", async () => {
    expect(
      await q(
        db,
        "SELECT ref || '#' || n, lemma, strong FROM words WHERE (ref, n) IN " +
          "(VALUES ('3kgdms.14.28', 20), ('2esd.4.9', 4), ('gen.4.11', 8), ('gen.8.4', 6), " +
          "('1chr.11.4', 9), ('1chr.23.13', 5), ('1chr.2.1', 10), ('2chr.36.19', 2)) ORDER BY ref"
      )
    ).toEqual([
      // a spelling of the table's lemma keeps its number
      ["1chr.11.4#9", "Ἰερουσαλήμ", "G2419"], // Strong's Ἱερουσαλήμ
      ["1chr.2.1#10", "Ἰουδά", "G2455"], // Ἰούδας, not the headword Ἰουδά G2448 "Juda, a town"
      ["1chr.23.13#5", "Μωσῆς", "G3475"], // Μωϋσῆς
      ["2chr.36.19#2", "ἐμπίμπρημι", "G1714"], // ἐμπίπρημι
      ["2esd.4.9#4", "βάαλ", ""], // its own lemma, not Βάαλ G896
      ["3kgdms.14.28#20", "θεέ", ""], // not θεός G2316
      ["gen.4.11#8", "ὅς", "G3739"], // the relative, not the article's G3588
      ["gen.8.4#6", "μήν", "G3376"], // the table's μήν (II): the same lemma, labeled
    ]);
  });

  it("names the sense `empty`", async () => {
    // (a name like any other, not the empty string)
    expect(
      await q(
        db,
        "SELECT DISTINCT quote(sense) FROM translation_words WHERE lemma = 'κενός' AND layer = 'literal'"
      )
    ).toEqual([["'empty'"]]);
  });

  it("names the data files as they lie here", async () => {
    expect(await q(db, "SELECT file FROM form_analyses WHERE ord = 1")).toEqual([
      ["data/literal/forms/00-common.tsv"],
    ]);
  });
}, 200_000);
