import { randomUUID } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readGreekTable, readTranslation } from "../gsb/translation.js";
import { forceAccept } from "./approvals.js";
import { COUNCIL, councilNotes, exportBook, exportChapter } from "./export.js";
import { listExports } from "./queries/exports_sql.js";
import { createThread, setResolved } from "./queries/threads_sql.js";
import { createUser } from "./queries/users_sql.js";
import { skipWithoutCouncilDb, withRollback } from "./testing.js";
import { saveVersion } from "./versions.js";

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
          const refs = [...new Set(readGreekTable("data/greek/39-obad.tsv").map(([ref]) => ref))];
          const admin = (await createUser(db, {
            displayName: `export-${randomUUID()}`,
            passwordHash: "x",
            role: "admin",
          }))!.id;
          for (const ref of refs) {
            await saveVersion(db, { ref, text: `Accepted ${ref}.`, author: admin });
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
            readable: "Accepted obad.1.1.",
            notes: [
              `${COUNCIL} Accepted by an admin without every member's approval: Test.`,
              { word: 2, note: `${COUNCIL} Resolved thread on "Ἀβδιού": Keep this.` },
            ],
          });
          expect((await listExports(db)).find((e) => e.book === "obad")?.newer).toBe(0);
          await saveVersion(db, { ref: "obad.1.5", text: "Changed.", author: admin });
          await forceAccept(db, { ref: "obad.1.5", number: 2, admin, reason: "Test." });
          expect((await listExports(db)).find((e) => e.book === "obad")?.newer).toBe(1);
        } finally {
          process.chdir(repo);
          rmSync(root, { recursive: true, force: true });
        }
      })
  );
});
