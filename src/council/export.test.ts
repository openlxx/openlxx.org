import { randomUUID } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  literalSegments,
  readGreekTable,
  readLiteralChapter,
  readTranslation,
} from "../gsb/translation.js";
import { forceAccept } from "./approvals.js";
import type { Segment } from "../gsb/data-yaml.js";
import {
  alignReadable,
  COUNCIL,
  councilNotes,
  exportBook,
  exportChapter,
  exportedText,
  readableSegments,
  withFootnotes,
} from "./export.js";
import { listExports } from "./queries/exports_sql.js";
import { createThread, setResolved } from "./queries/threads_sql.js";
import { createUser } from "./queries/users_sql.js";
import { ALIGNED, skipWithoutCouncilDb, withRollback } from "./testing.js";
import { saveVersion, versionAlignment } from "./versions.js";

describe("exportChapter", () => {
  it("writes the readable text as reviewed, keeping the file's notes and literal layer", () => {
    const entries = exportChapter(
      [
        { note: "Chapter note." },
        {
          verse: 1,
          status: "draft",
          literal: [["In", 1]],
          readable: "Old draft.",
          notes: ["Kept.", `${COUNCIL} From the last export.`],
        },
      ],
      [
        { verse: 1, readable: "In the beginning.", notes: [`${COUNCIL} New.`] },
        { verse: 2, readable: "Second.", notes: [] },
      ]
    );
    expect(entries).toEqual([
      { note: "Chapter note." },
      {
        verse: 1,
        status: "reviewed",
        literal: [["In", 1]],
        readable: "In the beginning.",
        notes: ["Kept.", `${COUNCIL} New.`],
      },
      { verse: 2, status: "reviewed", readable: "Second." },
    ]);
  });
});

describe("alignReadable", () => {
  // Obadiah 1:1, shortened.
  const literal: readonly Segment[] = [
    ["Sight", [1, "sight", "ὅρασις"]],
    ["of Obadiah.", [2, "name", "Ἀβδειού"]],
    ["These", 3],
    ["the Lord God", 5, 6, 7],
    ["says", 4],
    ["[the]"],
    ["nations", 17],
  ];
  const text = "Sight of Obadiah. These the Lord God says [the] nations";

  it("aligns an unchanged verse exactly as the literal layer", () => {
    expect(alignReadable(literal, text)).toEqual(literal);
  });

  it("aligns words kept up to case, punctuation and brackets", () => {
    expect(
      alignReadable(literal, "sight of Obadiah: these the Lord God says the nations.")
    ).toEqual([
      ["sight", [1, "sight", "ὅρασις"]],
      ["of Obadiah:", [2, "name", "Ἀβδειού"]],
      ["these", 3],
      ["the Lord God", 5, 6, 7],
      ["says", 4],
      ["the"],
      ["nations.", 17],
    ]);
  });

  it("leaves inserted, deleted and replaced words unaligned", () => {
    expect(
      alignReadable(literal, "The vision of Obadiah. The Lord God says this to the nations")
    ).toEqual([
      ["The vision"],
      ["of Obadiah.", [2, "name", "Ἀβδειού"]],
      ["The Lord God", 5, 6, 7],
      ["says", 4],
      ["this to"],
      ["the"],
      ["nations", 17],
    ]);
  });

  it("aligns only one side of a reordering", () => {
    expect(
      alignReadable(literal, "Sight of Obadiah. These says the Lord God [the] nations")
    ).toEqual([
      ["Sight", [1, "sight", "ὅρασις"]],
      ["of Obadiah.", [2, "name", "Ἀβδειού"]],
      ["These", 3],
      ["says"],
      ["the Lord God", 5, 6, 7],
      ["[the]"],
      ["nations", 17],
    ]);
  });

  it("leaves a literal segment unaligned when only part of it is kept or it is split", () => {
    expect(alignReadable(literal, "Sight of Obadiah. These the Lord says the nations")).toEqual([
      ["Sight", [1, "sight", "ὅρασις"]],
      ["of Obadiah.", [2, "name", "Ἀβδειού"]],
      ["These", 3],
      ["the Lord"],
      ["says", 4],
      ["the"],
      ["nations", 17],
    ]);
    expect(alignReadable(literal, "Sight of Obadiah. These the Lord our God says")).toEqual([
      ["Sight", [1, "sight", "ὅρασις"]],
      ["of Obadiah.", [2, "name", "Ἀβδειού"]],
      ["These", 3],
      ["the Lord our God"],
      ["says", 4],
    ]);
  });

  it("aligns {cont: N} only after the segment that owns word N", () => {
    const sent: readonly Segment[] = [
      ["sent", 2],
      ["him", 3],
      ["out", { cont: 2 }],
    ];
    expect(alignReadable(sent, "sent him out")).toEqual(sent);
    expect(alignReadable(sent, "dispatched him out")).toEqual([
      ["dispatched"],
      ["him", 3],
      ["out"],
    ]);
  });

  it("keeps the text as it is when nothing is aligned", () => {
    expect(alignReadable(literal, "Something else entirely.")).toBe("Something else entirely.");
  });
});

describe("readableSegments", () => {
  it("writes the council's alignment as segments: refs, {cont: N} and supplied (#203)", () => {
    expect(
      readableSegments({
        text: "In the beginning",
        groups: [
          { greek: [1, 2], readable: [1, 3] },
          { greek: [], readable: [2] },
        ],
      })
    ).toEqual([["In", 1, 2], ["the"], ["beginning", { cont: 1 }, { cont: 2 }]]);
  });
});

describe("withFootnotes", () => {
  it("leaves a text with no footnotes as it is", () => {
    expect(withFootnotes("In the beginning", "In the beginning")).toBe("In the beginning");
  });

  it("makes each footnote's words one segment carrying its note (#259)", () => {
    expect(
      withFootnotes("And Moyses said, go", "And [Moyses](Moses, in English Bibles) said, go")
    ).toEqual([["And"], ["Moyses", { footnote: "Moses, in English Bibles" }], ["said, go"]]);
  });

  it("splits an aligned segment, continuing its refs, and joins the segments a footnote spans", () => {
    const aligned: Segment[] = [
      ["the sons", 1, 2],
      ["of", 3],
      ["Israel went", 4, 5],
    ];
    expect(withFootnotes(aligned, "the [sons of Israel](a note) went")).toEqual([
      ["the", 1, 2],
      ["sons of Israel", { cont: 1 }, { cont: 2 }, 3, 4, 5, { footnote: "a note" }],
      ["went", { cont: 4 }, { cont: 5 }],
    ]);
    // A segment's {cont: N} whose word the footnote's segment owns is dropped.
    expect(
      withFootnotes(
        [
          ["sent", 2],
          ["out", { cont: 2 }],
        ],
        "[sent out](a note)"
      )
    ).toEqual([["sent out", 2, { footnote: "a note" }]]);
  });
});

describe("exportedText", () => {
  it("is the text as the export writes it: each footnote on whole words (#299)", () => {
    expect(exportedText("In the beginning")).toBe("In the beginning");
    expect(exportedText('And "[Moyses](a note), said.')).toBe('And ["Moyses,](a note) said.');
  });
});

describe("councilNotes", () => {
  it("keeps forced reasons and resolved threads, Greek and literal ones on their first word", () => {
    const notes = councilNotes(
      [
        { ref: "x.1.1", reason: "Long debated." },
        { ref: "x.1.2", reason: null },
      ],
      [
        { thread: 1, ref: "x.1.1", layer: "greek", first: 3, quote: "λόγος", body: "Word?" },
        { thread: 1, ref: "x.1.1", layer: "greek", first: 3, quote: "λόγος", body: "Yes." },
        { thread: 2, ref: "x.1.2", layer: "verse", first: null, quote: "", body: "Fine." },
      ]
    );
    expect(Object.fromEntries(notes)).toEqual({
      "x.1.1": [
        `${COUNCIL} Accepted by an admin without every member's approval: Long debated.`,
        { word: 3, note: `${COUNCIL} Resolved thread on "λόγος": Word? / Yes.` },
      ],
      "x.1.2": [`${COUNCIL} Resolved thread: Fine.`],
    });
  });
});

describe("exportBook", () => {
  it.skipIf(skipWithoutCouncilDb)(
    "refuses a partly accepted book, then writes it whole and records it",
    () =>
      withRollback(async (db) => {
        const repo = process.cwd();
        const root = mkdtempSync(join(tmpdir(), "council-export-"));
        try {
          for (const f of ["data/books.tsv", "data/greek/39-obad.tsv", "data/literal/39-obad"]) {
            mkdirSync(join(root, f, ".."), { recursive: true });
            cpSync(f, join(root, f), { recursive: true });
          }
          const table = readGreekTable("data/greek/39-obad.tsv");
          const refs = [...new Set(table.map(([ref]) => ref))];
          const greek = (ref: string) =>
            table.find(([r]) => r === ref)![1].map((w) => ({ n: w.n as number, word: w.text }));
          const admin = (await createUser(db, {
            displayName: `export-${randomUUID()}`,
            passwordHash: "x",
            role: "admin",
          }))!.id;
          // Verse 1 keeps the literal text but its first word, so it is aligned.
          const literal = literalSegments(
            readLiteralChapter("data/literal/39-obad/001.yaml")[0]!.literal
          );
          const verse1 = ["The vision", ...literal.slice(1).map((s) => s[0])].join(" ");
          for (const ref of refs) {
            // Verse 2 has a footnote (#259).
            const text =
              ref === "obad.1.1"
                ? verse1
                : ref === "obad.1.2"
                  ? `Accepted [${ref}](a note).`
                  : `Accepted ${ref}.`;
            // Verse 3 has the council's own alignment (#203): the whole verse as one group.
            const own =
              ref === "obad.1.3"
                ? versionAlignment({ ref, words: greek(ref), segments: [] }, text, [
                    { greek: greek(ref).map((w) => w.n), readable: [1, 2] },
                  ])
                : ALIGNED;
            await saveVersion(db, { ref, text, author: admin, alignment: own });
            if (ref !== "obad.1.21") {
              await forceAccept(db, { ref, number: 1, admin, reason: "Test." });
            }
          }
          const thread = (await createThread(db, {
            author: admin,
            body: "Keep this.",
            ref: "obad.1.1",
            layer: "greek",
            first: 2,
            last: 2,
            version: null,
            quote: "Ἀβδιού",
          }))!.thread;
          await setResolved(db, { by: admin, thread, ref: "obad.1.1" });

          process.chdir(root);
          expect(await exportBook(db, "obad")).toEqual({
            kind: "missing",
            refs: ["obad.1.21"],
            verses: 21,
          });
          await forceAccept(db, { ref: "obad.1.21", number: 1, admin, reason: "Test." });
          expect(await exportBook(db, "obad")).toEqual({
            kind: "exported",
            files: ["data/translation/39-obad/001.yaml"],
            verses: 21,
          });
          const path = "data/translation/39-obad/001.yaml";
          expect(readFileSync(path, "utf8").split("\n")[0]).toBe(
            "# yaml-language-server: $schema=../../schema/translation.schema.json"
          );
          const verses = readTranslation(path);
          expect(verses).toHaveLength(21);
          expect(verses[0]).toEqual({
            verse: 1,
            status: "reviewed",
            readable: [["The vision"], ...literal.slice(1)],
            notes: [
              `${COUNCIL} Accepted by an admin without every member's approval: Test.`,
              { word: 2, note: `${COUNCIL} Resolved thread on "Ἀβδιού": Keep this.` },
            ],
          });
          expect(verses[1]).toMatchObject({
            readable: [["Accepted"], ["obad.1.2.", { footnote: "a note" }]],
          });
          expect(verses[2]).toMatchObject({
            readable: [["Accepted obad.1.3.", ...greek("obad.1.3").map((w) => w.n)]],
          });
          expect((await listExports(db)).find((e) => e.book === "obad")?.newer).toBe(0);
          await saveVersion(db, {
            ref: "obad.1.5",
            text: "Changed.",
            author: admin,
            alignment: ALIGNED,
          });
          await forceAccept(db, { ref: "obad.1.5", number: 2, admin, reason: "Test." });
          expect((await listExports(db)).find((e) => e.book === "obad")?.newer).toBe(1);
        } finally {
          process.chdir(repo);
          rmSync(root, { recursive: true, force: true });
        }
      })
  );
});
