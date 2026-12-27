import { copyFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { beforeAll, describe, expect, it } from "vitest";
import { readReading } from "./reading.js";
import { App } from "./src/App.js";
import type { Chapter, StudyChapter, StudyVerse } from "./src/page.js";
import { compare, kindOf, SWETE, sweteWords, witnessesOf } from "./src/compare.js";
import {
  CompareWitnesses,
  detailsOf,
  TextNote,
  typeset,
  WitnessPanel,
  WordDetails,
} from "./src/Study.js";
import {
  assembleStudy,
  bmExtant,
  bmLacking,
  type DepartureRow,
  describeTag,
  readStudy,
  verseCoverage,
  type WordRow,
} from "./study.js";

const DB = join(import.meta.dirname, "..", "build", "gsb", "gsb.sqlite");

describe("Brooke–McLean's manuscripts on a verse's pages", () => {
  it("counts those on every page, and passes over a preface's collation of a fragment (#219)", () => {
    const extant = bmExtant([
      { ref: "gen.3.8", collated: "EM(U₂)a-c" },
      { ref: "gen.3.8", collated: "Ma-b" },
      { ref: "gen.3.8", collated: "(P₁₀₀₇)" },
      { ref: "gen.3.9", collated: "(P₁₀₀₇)" },
    ]);
    expect([...extant]).toEqual([
      ["gen.3.8", ["M", "a", "b"]],
      ["gen.3.9", []],
    ]);
  });

  it("leaves out those the notes say omit the verse (#445)", () => {
    const rows = [
      { ref: "exod.40.14", collated: "ABa-ck", omitted: "k" },
      // our verse made of two of the page's: h lacks one of them
      { ref: "josh.7.2", collated: "Bbhk", omitted: "h k" },
      { ref: "josh.7.2", collated: "Bbhk", omitted: "k" },
      // b is b′ and 𝑏 together
      { ref: "josh.7.3", collated: "Bbh", omitted: "b′" },
      { ref: "josh.7.4", collated: "Bbh", omitted: null },
    ];
    expect([...bmExtant(rows)]).toEqual([
      ["exod.40.14", ["A", "B", "a", "b", "c"]],
      ["josh.7.2", ["B", "b"]],
      ["josh.7.3", ["B", "h"]],
      ["josh.7.4", ["B", "b", "h"]],
    ]);
    expect([...bmLacking(rows)]).toEqual([
      ["exod.40.14", ["k"]],
      ["josh.7.2", ["k"]],
      ["josh.7.3", ["b′"]],
    ]);
  });
});

describe("the study edition from the database", () => {
  let genesis1: StudyChapter;
  let chapters: Awaited<ReturnType<typeof readReading>>["chapters"];
  beforeAll(async () => {
    if (!existsSync(DB)) throw new Error(`${DB} is missing: run \`make gsb/db\` first.`);
    ({ chapters } = await readReading(DB));
    const study = await readStudy(
      DB,
      chapters.filter((c) => c.title === "Genesis 1")
    );
    genesis1 = study[0];
  }, 30_000);

  it("gives Genesis 1:1 word by word with lemma, parsing, gloss and audio", () => {
    const verse = genesis1.items[0] as StudyVerse;
    expect(verse.anchor).toBe("genesis-1-1");
    const pick = verse.words.map(({ word, lemma, tag, gloss }) => [word, lemma, tag, gloss]);
    expect(pick).toEqual([
      ["ΕΝ", "ἐν", "PREP", "In"],
      ["ΑΡΧΗ", "ἀρχή", "N-DSF", "beginning"],
      ["ἐποίησεν", "ποιέω", "V-AAI-3S", "made"],
      ["ὁ", "ὁ", "T-NSM", undefined],
      ["θεὸς", "θεός", "N-NSM", "God"],
      ["τὸν", "ὁ", "T-ASM", undefined],
      ["οὐρανὸν", "οὐρανός", "N-ASM", "the heaven"],
      ["καὶ", "καί", "CONJ", "and"],
      ["τὴν", "ὁ", "T-ASF", undefined],
      ["γῆν", "γῆ", "N-ASF", "the earth"],
    ]);
    const made = verse.words[2];
    expect(made).toMatchObject({ sense: "make", audio: "e1poi3hsen.mp3", english: "made" });
    expect(genesis1.parses["V-AAI-3S"]).toBe("Verb, aorist active indicative, 3rd person singular");
    expect(genesis1.lemmas["ποιέω"].senses[0]).toMatchObject({ sense: "make", gloss: "make" });
    // Swete's capitals say their recorded accented form (ΑΡΧΗ as ἀρχῇ), and their lemma plays too.
    expect(verse.words[1]).toMatchObject({ word: "ΑΡΧΗ", audio: "a1rxh57.mp3" });
    expect(genesis1.lemmas["ἀρχή"].audio).toBe("a1rxh3.mp3");
    expect(genesis1.readHref).toBe("/read/genesis/1/");
    expect(genesis1.next?.href).toBe("/study/genesis/2/");
  });

  it("renders the words as text, with no buttons until the script can work them", () => {
    const html = renderToString(<App page={{ kind: "study", chapter: genesis1 }} />);
    expect(html).toContain(
      '<span class="w"><span class="g">ἐποίησεν</span><span class="e" lang="en">made</span></span>'
    );
    expect(html).not.toMatch(/<button[^>]*class="(w|play)/);
    expect(html).toContain("The word details and the audio need JavaScript.");
  });

  it("shows the literal and the layer options, but no draft readable English (#161)", () => {
    const html = renderToString(<App page={{ kind: "study", chapter: genesis1 }} />);
    expect(html).toContain('<span class="seg">made</span>');
    expect(html).toContain('name="layer" value="both"');
    expect(html).not.toContain('class="en rd"');
    expect(html).not.toContain("In the beginning God made");
    expect(html).not.toContain("greek-toggle");
  });

  it("cuts an aligned readable verse into segments, leaving unaligned English plain", async () => {
    // No readable verse of Genesis 1 is accepted or aligned yet (the drafts
    // went in #87): align 1:1 in a copy of the database and approve two here.
    const chapter = chapters.find((c) => c.title === "Genesis 1")!;
    // 1:1 has a footnote (#259): its segments still spell its words.
    const approved = [
      "In the beginning [God](θεός) made the heaven and the earth.",
      "And the earth was unseen and unformed.",
    ];
    const segments: readonly [string, readonly number[]][] = [
      ["In the beginning", [1, 2]],
      ["God", [4, 5]],
      ["made", [3]],
      ["the heaven", [6, 7]],
      ["and", [8]],
      ["the earth.", [9, 10]],
    ];
    const dir = mkdtempSync(join(tmpdir(), "gsb-study-"));
    const copy = join(dir, "gsb.sqlite");
    copyFileSync(DB, copy);
    const db = await sqlite.open({ filename: copy, driver: sqlite3.Database });
    for (const [i, [text, ns]] of segments.entries()) {
      await db.run(
        "INSERT INTO translation_segments VALUES ('gen.1.1', 'readable', ?, NULL, ?, 0)",
        i + 1,
        text
      );
      for (const [pos, n] of ns.entries()) {
        await db.run(
          "INSERT INTO translation_words VALUES ('gen.1.1', 'readable', ?, ?, ?, 0, NULL, NULL, NULL)",
          i + 1,
          pos + 1,
          n
        );
      }
    }
    await db.close();
    const [study] = await readStudy(copy, [
      {
        ...chapter,
        items: chapter.items.map((i, n) =>
          n < 2 && i.kind === "verse" ? { ...i, readable: approved[n], draft: false } : i
        ),
      },
    ]).finally(() => rmSync(dir, { recursive: true, force: true }));
    const [v1, v2] = study.items as StudyVerse[];
    expect(v1.readableSegments).toEqual([
      { text: "In the beginning", ns: [1, 2] },
      { text: "God", ns: [4, 5] },
      { text: "made", ns: [3] },
      { text: "the heaven", ns: [6, 7] },
      { text: "and", ns: [8] },
      { text: "the earth.", ns: [9, 10] },
    ]);
    expect(v2.readable).not.toBeNull();
    expect(v2.readableSegments).toBeUndefined();
    const items = [
      { ...v1, readableSegments: [...v1.readableSegments!, { text: "Amen.", ns: [] }] },
      ...study.items.slice(1),
    ];
    const html = renderToString(<App page={{ kind: "study", chapter: { ...study, items } }} />);
    expect(html).toContain(
      '<p class="en rd"><span class="visually-hidden layer-label">Readable: </span><span class="seg">In the beginning</span> '
    );
    expect(html).toContain('<span class="seg">the earth.</span> <!-- -->Amen.</p>');
    // The footnote's marker follows its word, its note below the readable English.
    expect(html).toContain(
      '<span class="seg">God<sup class="fn-mark"><a href="#genesis-1-1-fn-a" id="genesis-1-1-fn-a-ref">'
    );
    expect(html).toContain('<ol class="footnotes rd" aria-label="Footnotes to verse 1">');
    expect(html).toContain('<span class="fn-words">God</span>: <!-- -->θεός</li>');
    // A plain-string readable verse prints as before.
    expect(html).toContain(
      `<p class="en rd"><span class="visually-hidden layer-label">Readable: </span>${v2.readable}</p>`
    );
    // (it copies the whole database)
  }, 30_000);

  it("marks the words other manuscripts read otherwise, from Swete's apparatus (#217)", async () => {
    const [ruth1] = await readStudy(
      DB,
      chapters.filter((c) => c.title === "Ruth 1")
    );
    const v1 = ruth1.items[0] as StudyVerse;
    // Ruth 1:1 Βαιθλέεμ (word 18): A reads Βηθλεεμ
    expect(v1.variants).toContainEqual({ from: 18, to: 18, readings: [["Βηθλεεμ", ["A"]]] });
    // εν τω κρινειν (words 3-5): A adds εν ταις ημεραις before it
    expect(v1.variants).toContainEqual({
      from: 3,
      to: 5,
      readings: [["pr εν ταις ημεραις", ["A"]]],
    });
    const html = renderToString(<App page={{ kind: "study", chapter: ruth1 }} />);
    expect(html).toContain('<span class="w v"><span class="g">Βαιθλέεμ</span>');
    expect(html).toContain("A dotted underline marks a word where other manuscripts read");
    // The details list the readings in words.
    const details = renderToString(
      <WordDetails
        id="d"
        word={v1.words[17]}
        lemma={undefined}
        parse={undefined}
        variants={[
          {
            from: 3,
            to: 5,
            readings: [
              ["pr εν ταις ημεραις", ["A"]],
              ["=", ["B"]],
            ],
            words: ["ἐν", "τῷ", "κρίνειν"],
          },
        ]}
        onClose={() => {}}
      />
    );
    expect(details).toContain("Other manuscripts (Swete&#x27;s notes)");
    expect(details).toContain('On <span lang="grc">ἐν τῷ κρίνειν</span>:');
    expect(details).toContain(
      '<b>A</b>: <span lang="grc">εν ταις ημεραις</span> <!-- -->added before'
    );
    expect(details).toContain("<b>B</b>: <!-- -->as printed");
  });

  it("lists each manuscript's readings in a verse, and what the notes don't cover (#217)", async () => {
    const [ruth1] = await readStudy(
      DB,
      chapters.filter((c) => c.title === "Ruth 1")
    );
    const v1 = ruth1.items[0] as StudyVerse;
    expect(v1.coverage).toEqual({ text: "B", collated: ["A"], lacking: [] });
    const panel = renderToString(<WitnessPanel verse={v1} />);
    expect(panel).toContain("Swete prints B and compares A here.");
    expect(panel).toContain('<span lang="grc">Βηθλεεμ</span> for <span lang="grc">Βαιθλέεμ</span>');
    // Brooke–McLean's Greek manuscripts (#219): gathered for Ruth, with its
    // sigla; not gathered yet in its other public-domain books; not covered
    // past them.
    expect(v1.brookeMcLean).toContainEqual({
      from: 18,
      to: 18,
      readings: [
        ["=", ["B"]],
        ["βιθλεεμ", ["𝑏", "c", "k", "n", "r"]],
        ["βηθλεεμ", ["A", "M", "N", "rell"]],
        ["βηθλαιεμ", ["131"]],
      ],
    });
    expect(panel).toContain(
      '<span lang="grc">βηθλεεμ</span> for <span lang="grc">Βαιθλέεμ</span> <!-- -->A M N rell'
    );
    expect(renderToString(<WitnessPanel verse={{ ...v1, brookeMcLean: null }} />)).toContain(
      "<dt>Brooke–McLean</dt><dd>Not gathered yet.</dd>"
    );
    expect(renderToString(<WitnessPanel verse={{ ...v1, brookeMcLean: undefined }} />)).toContain(
      "Not covered: this part was published after 1930"
    );
    // Holmes–Parsons (#220): its manuscripts by number, matched to our words.
    expect(v1.holmesParsons?.length).toBeGreaterThan(0);
    expect(panel).toContain('<span lang="grc">λοιμος</span> for <span lang="grc">λιμὸς</span>');
    expect(renderToString(<WitnessPanel verse={{ ...v1, holmesParsons: [] }} />)).toContain(
      "No variants recorded for this verse."
    );
    // Not in the prerendered page: the panel needs the script (#96, #171).
    const html = renderToString(<App page={{ kind: "study", chapter: ruth1 }} />);
    expect(html).not.toContain('class="witnesses"');
    // A manuscript the book collates elsewhere is said to be missing here.
    const cov = verseCoverage(
      [{ ref: "gen.30.1", book: "gen", swete_ref: "30:1", collated: "DE" }],
      [
        { book: "gen", collated: "DE" },
        { book: "gen", collated: "D𝐸F" },
      ]
    );
    expect(cov.get("gen.30.1")).toEqual({ text: "A", collated: ["D", "E"], lacking: ["B", "F"] });
    const blank = verseCoverage(
      [{ ref: "1kgdms.13.1", book: "1kgdms", swete_ref: "13:1", collated: "-" }],
      [{ book: "1kgdms", collated: "A" }]
    ).get("1kgdms.13.1")!;
    expect(blank).toEqual({ text: "B", collated: [], lacking: ["A"] });
    const none = renderToString(
      <WitnessPanel verse={{ ...v1, variants: undefined, coverage: blank, holmesParsons: null }} />
    );
    expect(none).toContain("No other manuscript survives here: Swete has B alone.");
    expect(none).toContain("<b>A</b>: not covered on this page");
    expect(none).toContain("<dt>Holmes–Parsons</dt><dd>Not gathered yet.</dd>");
  });

  it("compares a verse's witnesses side by side, each difference named (#217)", async () => {
    const [ruth1, gen5] = await readStudy(
      DB,
      chapters.filter((c) => c.title === "Ruth 1" || c.title === "Genesis 5")
    ).then((s) => [s.find((c) => c.title === "Ruth 1")!, s.find((c) => c.title === "Genesis 5")!]);
    const v1 = ruth1.items[0] as StudyVerse;
    const show = (v: StudyVerse, picked: string[]) =>
      compare(v, picked).map((p) =>
        p.cells.map((c) => `${c.words?.join(" ") ?? "?"}${c.kind ? ` [${c.kind}]` : ""}`)
      );
    const places = show(v1, [SWETE, "A"]);
    expect(places).toContainEqual(["ἐν τῷ κρίνειν", "εν ταις ημεραις ἐν τῷ κρίνειν [addition]"]);
    expect(places).toContainEqual(["Βαιθλέεμ", "Βηθλεεμ [substitution]"]);
    // Named against the first column: from A's side, Swete leaves out its words.
    expect(show(v1, ["A", SWETE])).toContainEqual([
      "εν ταις ημεραις ἐν τῷ κρίνειν",
      "ἐν τῷ κρίνειν [omission]",
    ]);
    // Genesis 5:3: D and E put the numbers the other way round.
    expect(show(gen5.items[2] as StudyVerse, [SWETE, "D"])).toContainEqual([
      "διακόσια καὶ τριάκοντα",
      "τριακοντα και διακοσια [transposition]",
    ]);
    const html = renderToString(<CompareWitnesses verse={v1} />);
    expect(html).toContain("Swete&#x27;s text");
    expect(html).toContain(
      '<td class="differs" data-label="A (Swete)"><span lang="grc">Βηθλεεμ</span>'
    );
    expect(html).not.toContain("gathered yet");
  });

  it("says which manuscripts omit the verse, and never compares them (#445)", async () => {
    const [exodus40] = await readStudy(
      DB,
      chapters.filter((c) => c.title === "Exodus 40")
    );
    // `40:1 om και—(17) σκηνην k`
    const verse = exodus40.items.find((i) => "ref" in i && i.ref === "exod.40.14") as StudyVerse;
    expect(verse.brookeMcLeanLacking).toContain("k");
    expect(verse.brookeMcLeanExtant).toContain("n");
    expect(witnessesOf(verse).map((w) => w.id)).not.toContain("bm:k");
    expect(renderToString(<CompareWitnesses verse={verse} />)).toContain(
      "Without this verse, by Brooke–McLean&#x27;s notes: "
    );
  });

  it("leaves out a reading Holmes–Parsons credit to an interpreter (#220)", async () => {
    const [genesis8] = await readStudy(
      DB,
      chapters.filter((c) => c.title === "Genesis 8")
    );
    const verse = genesis8.items.find((i) => "anchor" in i && i.anchor === "genesis-8-11");
    // 83's θαλλον before φύλλον, among readings that are the manuscripts' own
    expect((verse as StudyVerse).holmesParsons?.length).toBeGreaterThan(0);
    expect(JSON.stringify(genesis8)).not.toContain("θαλλον");
  });

  it("compares Brooke–McLean's and Holmes–Parsons's manuscripts too, each kept to its edition (#217)", async () => {
    const [ruth1] = await readStudy(
      DB,
      chapters.filter((c) => c.title === "Ruth 1")
    );
    const v1 = ruth1.items[0] as StudyVerse;
    // The manuscripts Brooke–McLean's page prints above its notes (AMNa-km-ya₂b₂e₂).
    expect(v1.brookeMcLeanExtant).toEqual([..."AMNabcdefghijkmnopqrstuvwxy", "a₂", "b₂", "e₂"]);
    const ws = witnessesOf(v1);
    expect(ws).toContainEqual({ id: "B", source: "swete", ms: "B", full: true });
    expect(ws).toContainEqual({ id: "bm:A", source: "brooke-mclean", ms: "A", full: true });
    // Cited, not on the page's list: its noted places only.
    expect(ws).toContainEqual({ id: "bm:131", source: "brooke-mclean", ms: "131", full: false });
    expect(ws).toContainEqual({ id: "hp:16", source: "holmes-parsons", ms: "16", full: false });
    const show = (picked: string[]) =>
      compare(v1, picked).map((p) =>
        p.cells.map((c) => `${c.words?.join(" ") ?? "?"}${c.kind ? ` [${c.kind}]` : ""}`)
      );
    // At Βαιθλέεμ: c reads βιθλεεμ; d, not named, is among `rell`; A from
    // Swete's notes and A from Brooke–McLean's stay two columns.
    expect(show([SWETE, "A", "bm:A", "bm:c", "bm:d"])).toContainEqual([
      "Βαιθλέεμ",
      "Βηθλεεμ [substitution]",
      "βηθλεεμ [substitution]",
      "βιθλεεμ [substitution]",
      "βηθλεεμ [substitution]",
    ]);
    // Holmes–Parsons notes against the Sixtine: where it says nothing, unknown.
    const hp = show([SWETE, "hp:16"]);
    expect(hp).toContainEqual(["ἐν τῷ κρίνειν", "εν ταις ημεραις του κρινειν [substitution]"]);
    expect(hp.at(-1)![1]).toBe("?");
    const html = renderToString(<CompareWitnesses verse={v1} />);
    expect(html).toContain("<legend>Brooke–McLean</legend>");
    expect(html).toContain("<legend>Holmes–Parsons</legend>");
    expect(html).not.toContain("gathered yet");
    // Where an edition isn't gathered, or doesn't reach the book, it says so.
    const none = renderToString(
      <CompareWitnesses verse={{ ...v1, brookeMcLean: null, holmesParsons: undefined }} />
    );
    expect(none).toContain("Brooke–McLean isn&#x27;t gathered for this book yet.");
    expect(none).toContain("Holmes–Parsons doesn&#x27;t cover this book.");
  });

  it("carries each witness's family into the compare view (#217, rule 21)", async () => {
    const [k10] = await readStudy(
      DB,
      chapters.filter((c) => c.title === "2 Kingdoms 10")
    );
    const v1 = k10.items[0] as StudyVerse;
    expect(v1.families).toMatchObject({ B: "kaige", "bm:o": "Lucianic", "hp:19": "Lucianic" });
    const html = renderToString(<CompareWitnesses verse={v1} />);
    expect(html).toContain("Swete&#x27;s text<!-- --> (B, kaige)");
    expect(html).toContain("o<!-- --> (Lucianic)");
  });

  it("reads Brooke–McLean's hands, rell and omn for the compare view (#217)", () => {
    const words = ["καὶ", "εἶπεν", "αὐτῷ"].map((word, i) => ({ n: i + 1, word }));
    const verse = {
      verse: "1",
      words,
      coverage: { text: "B", collated: ["A"], lacking: [] },
      brookeMcLean: [
        {
          from: 1,
          to: 1,
          readings: [
            ["om", ["c₂*", "b", "Θᵃ"]],
            ["δε", ["rell"]],
          ],
        },
        { from: 3, to: 3, readings: [["αυτοις", ["c₂ᵃ", "omn"]]] },
      ],
      brookeMcLeanExtant: ["A", "Θ", "b", "o", "c₂"],
      holmesParsons: [{ from: 2, to: 2, readings: [["ειπαν", ["19", "Cat. Nic."]]] }],
    } as unknown as StudyVerse;
    const cells = compare(verse, [SWETE, "bm:c₂", "bm:Θ", "bm:o", "hp:19", "hp:Cat. Nic."]).map(
      (p) => p.cells.map((c) => c.words?.join(" ") ?? "?")
    );
    expect(cells).toEqual([
      ["καὶ", "", "καὶ", "δε", "?", "?"],
      ["εἶπεν", "εἶπεν", "εἶπεν", "εἶπεν", "ειπαν", "ειπαν"],
      ["αὐτῷ", "αυτοις", "αυτοις", "αυτοις", "?", "?"],
    ]);
  });

  it("shows our text, says what it leaves out and why, and compares Swete's whole (#452)", async () => {
    const [genesis2, job36] = await readStudy(
      DB,
      chapters.filter((c) => c.title === "Genesis 2" || c.title === "Job 36")
    );
    const verse = (c: StudyChapter, v: string) =>
      c.items.find((i) => i.kind === "verse" && i.verse === v) as StudyVerse;
    // Genesis 2:4: Κύριος is left out; its number, 13, is not used again.
    const v4 = verse(genesis2, "4");
    expect(v4.words.slice(11, 14).map((w) => [w.n, w.word])).toEqual([
      [12, "ἐποίησεν"],
      [14, "ὁ"],
      [15, "θεὸς"],
    ]);
    const html = (v: StudyVerse) =>
      renderToString(<TextNote verse={v} />).replaceAll("<!-- -->", "");
    expect(html(v4)).toMatch(
      /Our text leaves out <span lang="grc">Κύριος<\/span>, under Origen’s asterisk \(※\) in \S+\.<\/p>/
    );
    const swete = (v: StudyVerse) =>
      compare(v, [SWETE, "A"])
        .flatMap((p) => p.cells[0].words ?? [])
        .join(" ");
    expect(swete(v4)).toContain("ἐποίησεν Κύριος ὁ θεὸς");
    // Job 36:7: the whole verse is out, its place and Swete's words still there.
    const v7 = verse(job36, "7");
    expect(v7.words).toEqual([]);
    expect(html(v7)).toContain("Our text does not have this verse. Swete prints ");
    expect(sweteWords(v7).length).toBe(v7.departures!.length);
    expect(swete(v7)).toBe(v7.departures!.map((d) => d.swete).join(" "));
    const page = renderToString(<App page={{ kind: "study", chapter: job36 }} />);
    expect(page).toContain('id="job-36-7"');
    expect(page).not.toContain("Not yet translated.");
    expect(html(genesis1.items[0] as StudyVerse)).toBe("");
  });

  it("says a word corrected to fit its new neighbors is, not what manuscript it follows (#452)", () => {
    const verse = {
      words: [{ n: 1, word: "θεὸς" }],
      departures: [
        { n: 1, status: "corrected", swete: "θεός", rule: "#448", witness: "" },
        { n: 2, status: "omitted", swete: "σου", rule: "#222 rule 2", witness: "85" },
      ],
    } as unknown as StudyVerse;
    expect(
      renderToString(<TextNote verse={verse} />)
        .replaceAll("<!-- -->", "")
        .replace(/<[^>]+>/g, "")
    ).toBe(
      "Our text reads (Swete’s word in brackets) θεὸς (θεός), to fit the words now beside it; " +
        "leaves out σου, under Origen’s asterisk (※) in 85."
    );
  });

  it("takes words put in and corrected, numbered between Swete's (#452)", () => {
    const words = [
      { n: 1, word: "καὶ" },
      { n: 1.001, word: "οὗτος" },
      { n: 1.002, word: "ἦν" },
      { n: 3, word: "ἀνήρ" },
      { n: 5, word: "μέγας" },
    ];
    const rule = "#222 rule 4";
    const departures = [
      { n: 1.001, status: "added", swete: null, rule, witness: "82" },
      { n: 1.002, status: "added", swete: null, rule, witness: "82" },
      { n: 2, status: "omitted", swete: "ἐγένετο", rule, witness: "82" },
      { n: 4, status: "omitted", swete: "ὁ", rule, witness: "82" },
      { n: 5, status: "corrected", swete: "μέγας·", rule, witness: "82" },
    ];
    const verse = {
      words,
      departures,
      coverage: { text: "B", collated: ["A"], lacking: [] },
      variants: [{ from: 2, to: 3, readings: [["ην ανηρ", ["A"]]] }],
    } as unknown as StudyVerse;
    expect(sweteWords(verse).map((w) => w.word)).toEqual(["καὶ", "ἐγένετο", "ἀνήρ", "ὁ", "μέγας·"]);
    expect(compare(verse, [SWETE, "A"]).map((p) => p.cells.map((c) => c.words!.join(" ")))).toEqual(
      [
        ["καὶ", "καὶ"],
        ["ἐγένετο ἀνήρ", "ην ανηρ"],
        ["ὁ μέγας·", "ὁ μέγας·"],
      ]
    );
    expect(
      renderToString(<TextNote verse={verse} />)
        .replaceAll("<!-- -->", "")
        .replace(/<[^>]+>/g, "")
    ).toBe(
      "Our text takes its readings here from the Lucianic manuscript 82. " +
        "Choose a word to see whether Swete has it; “Manuscripts” shows his text."
    );
  });

  it("says which Lucianic manuscripts leave out a verse our text does not have (#452)", () => {
    const d = (n: number, swete: string, rule = "#222 rule 4", witness = "19 108 82 93 127") => ({
      n,
      status: "omitted",
      swete,
      rule,
      witness,
    });
    const note = (departures: unknown[]) =>
      renderToString(<TextNote verse={{ words: [], departures } as unknown as StudyVerse} />)
        .replaceAll("<!-- -->", "")
        .replace(/<[^>]+>/g, "");
    expect(note([d(1, "Υἱὸς"), d(2, "ἐτῶν"), d(3, "ἑπτὰ")])).toBe(
      "Our text does not have this verse. Swete prints Υἱὸς ἐτῶν ἑπτὰ, " +
        "which the Lucianic manuscripts 19, 82, 93, 108 and 127 leave out."
    );
    expect(note([d(1, "Υἱὸς", undefined, "82"), d(2, "ἐτῶν", "#222 rule 2", "85")])).toBe(
      "Our text does not have this verse. Swete prints Υἱὸς, " +
        "which the Lucianic manuscript 82 leaves out; ἐτῶν, under Origen’s asterisk (※) in 85."
    );
  });

  it("names rule 4's manuscripts once, and not every word they change (#452)", () => {
    const d = (n: number, status: string, rule: string, witness: string) => ({
      n,
      status,
      swete: status === "added" ? null : "ὁ",
      rule,
      witness,
    });
    const note = (departures: unknown[], manuscripts?: boolean) =>
      renderToString(
        <TextNote
          verse={{ words: [{ n: 1, word: "ὃ" }], departures } as unknown as StudyVerse}
          manuscripts={manuscripts}
        />
      )
        .replaceAll("<!-- -->", "")
        .replace(/<[^>]+>/g, "");
    const four = [
      d(1, "corrected", "#448", ""),
      d(1.001, "added", "#222 rule 4", "19 108 82"),
      d(2, "omitted", "#222 rule 4", "82 93 127"),
    ];
    expect(note([...four, d(3, "omitted", "#222 rule 2", "XII, 88")])).toBe(
      "Our text takes its readings here from the Lucianic manuscripts 19, 82, 93, 108 and 127. " +
        "Choose a word to see whether Swete has it; “Manuscripts” shows his text. " +
        "Our text leaves out ὁ, under Origen’s asterisk (※) in XII, 88."
    );
    // The review chapter has no “Manuscripts” under its verses.
    expect(note(four, false)).toBe(
      "Our text takes its readings here from the Lucianic manuscripts 19, 82, 93, 108 and 127. " +
        "Choose a word to see whether Swete has it."
    );
  });

  it("hangs Swete's notes on his words only, and says which words are not his (#452)", () => {
    const row = (n: number, word: string) =>
      ({ ref: "gen.1.1", n, word, lemma: null, flags: null, seg: null }) as unknown as WordRow;
    const [chapter] = assembleStudy(
      [
        {
          book: { slug: "genesis" },
          label: "1",
          items: [{ kind: "verse", ref: "gen.1.1", anchor: "genesis-1-1" }],
        } as unknown as Chapter,
      ],
      [row(1, "καὶ"), row(1.001, "Κύριος"), row(2, "ὃ")],
      [],
      [],
      new Set(),
      [],
      new Map(),
      new Set(),
      new Map(),
      new Map(),
      [],
      [
        { n: 1.001, status: "added", swete: null, rule: "#222 rule 4", witness: "19 82" },
        { n: 2, status: "corrected", swete: "ὁ", rule: "#448", witness: "" },
      ].map((d) => ({ ref: "gen.1.1", ...d }) as DepartureRow)
    );
    const verse = chapter.items[0] as StudyVerse;
    expect(verse.words.map((w) => w.notes)).toEqual([
      undefined,
      ["Not in Swete’s text: our text has it from 19 and 82."],
      ["Swete prints ὁ."],
    ]);
    const noted = {
      ...verse,
      variants: [{ from: 1, to: 2, readings: [["om", ["A"]]] }],
    } as unknown as StudyVerse;
    expect(verse.words.map((w) => detailsOf(chapter, noted, w).variants?.length)).toEqual([
      1, 0, 1,
    ]);
  });

  it("never shows a witness's silence as agreement (#217)", () => {
    const words = ["ἐν", "ἀρχῇ", "ἐποίησεν", "ὁ", "θεός"].map((word, i) => ({ n: i + 1, word }));
    const verse = {
      verse: "1",
      words,
      variants: [
        { from: 2, to: 2, readings: [["om", ["ℵ"]]] },
        { from: 3, to: 5, readings: [["ο θ̅ς̅ εποιησεν", ["Q*"]]] },
        { from: 5, to: 5, readings: [["κ̅ς̅", ["Aᵃ"]]] },
        { from: 1, to: 1, readings: [["εις", ["C"], null]] },
      ],
      coverage: { text: "B", collated: ["ℵ", "Q"], lacking: ["A"], unplaced: 2 },
    } as unknown as StudyVerse;
    expect(witnessesOf(verse)).toEqual([
      { id: "B", source: "swete", ms: "B", full: true },
      { id: "ℵ", source: "swete", ms: "ℵ", full: true },
      { id: "Q", source: "swete", ms: "Q", full: true },
      { id: "C", source: "swete", ms: "C", full: false },
    ]);
    const places = compare(verse, [SWETE, "ℵ", "Q", "C"]);
    expect(places.map((p) => [p.from, p.to])).toEqual([
      [1, 1],
      [2, 2],
      [3, 5],
    ]);
    const [first, second, third] = places.map((p) => p.cells);
    // C is cited only at word 1, abbreviated: elsewhere it is unknown, not our text.
    expect(first[3]).toEqual({ words: ["εις"], kind: "substitution", abbreviated: true });
    expect(second[1]).toEqual({ words: [], kind: "omission", abbreviated: false });
    expect(second[3].words).toBeNull();
    // A nomen sacrum matches its word; a corrector (Aᵃ) is not A's first hand.
    expect(third[2].kind).toBe("transposition");
    expect(third[1].kind).toBeNull();
    const html = renderToString(<CompareWitnesses verse={verse} />);
    expect(html).toContain("Not in Swete&#x27;s notes");
    expect(html).toContain("C<!-- --> (noted places only)");
    expect(html).toContain("2 of Swete&#x27;s notes on this verse aren&#x27;t matched");
    expect(html).toContain("Not on Swete&#x27;s page: <!-- -->A");
    expect(kindOf(["a", "b"], ["a", "c", "b"])).toBe("addition");
    expect(kindOf(["a", "b"], ["a", "c"])).toBe("substitution");
  });

  it("typesets the concordance's reasoning", () => {
    expect(typeset('Also "make fruit" (Genesis 1:11-12).')).toBe(
      "Also “make fruit” (Genesis 1:11–12)."
    );
  });

  it("decodes Robinson codes", () => {
    expect(describeTag("V-PAP-NSM")).toBe(
      "Verb, present active participle, nominative singular masculine"
    );
    expect(describeTag("P-1NS-K")).toBe(
      "Personal pronoun, 1st person nominative singular, joined with καί (crasis)"
    );
    expect(describeTag("N-PRI")).toBe("Proper noun, indeclinable");
    expect(describeTag("A-NSM-C")).toBe("Adjective, nominative singular masculine, comparative");
  });
});
