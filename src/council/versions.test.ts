import { randomUUID } from "node:crypto";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { LOCAL_CONNECTION_STRING, poolConfig } from "./db.js";
import { listAlignment, listVersions } from "./queries/versions_sql.js";
import { createUser } from "./queries/users_sql.js";
import { inTurn, skipWithoutCouncilDb, withRollback } from "./testing.js";
import {
  cleanVersion,
  draftAlignment,
  saveVersion,
  versionAlignment,
  versionProblem,
} from "./versions.js";

const member = async (db: pg.ClientBase | pg.Pool) =>
  (await createUser(db, {
    displayName: `versions-${randomUUID()}`,
    passwordHash: "x",
    role: "member",
  }))!.id;

describe("readable versions", () => {
  it("cleans and checks the text", () => {
    expect(cleanVersion("  In the beginning\r\nGod  ")).toBe("In the beginning\nGod");
    expect(versionProblem("")).toMatch(/Write the verse/);
    expect(versionProblem("x".repeat(2001))).toMatch(/at most 2000/);
    expect(versionProblem("a\u0000b")).toMatch(/plain text/);
    expect(versionProblem("a\nb")).toBeNull();
    // Footnotes (#259): well formed is fine; malformed says what to fix.
    expect(versionProblem("[Moyses](Moses) said [one] word")).toBeNull();
    expect(versionProblem("[Moyses](Moses said")).toMatch(/no "\)" to end its note/);
    expect(versionProblem("[Moyses]() said")).toMatch(/no note/);
  });

  it.skipIf(skipWithoutCouncilDb)(
    "numbers saves within a verse, skips identical text and never changes a version",
    () =>
      withRollback(async (db) => {
        const author = await member(db);
        const ref = `test.${randomUUID()}`;
        expect(await saveVersion(db, { ref, text: "In the beginning", author })).toEqual({
          number: 1,
          saved: true,
        });
        expect(await saveVersion(db, { ref, text: "In the beginning", author })).toEqual({
          number: 1,
          saved: false,
        });
        expect(await saveVersion(db, { ref, text: "At the start", author })).toEqual({
          number: 2,
          saved: true,
        });
        expect(await saveVersion(db, { ref: `${ref}.other`, text: "And", author })).toEqual({
          number: 1,
          saved: true,
        });
        const rows = await listVersions(db, { refs: [ref] });
        expect(rows.map((r) => [r.number, r.text])).toEqual([
          [1, "In the beginning"],
          [2, "At the start"],
        ]);
        await expect(
          db.query("UPDATE versions SET text = 'x' WHERE ref = $1", [ref])
        ).rejects.toThrow(/never changed or deleted/);
      })
  );

  const verse = (ref: string) => ({
    ref,
    words: [
      { n: 1, word: "ἐν", lemma: "ἐν" },
      { n: 2, word: "ἀρχῇ", lemma: "ἀρχή" },
    ],
    segments: [
      { text: "in", ns: [1] },
      { text: "[a]", ns: [] },
      { text: "beginning", ns: [2] },
    ],
  });

  it.skipIf(skipWithoutCouncilDb)(
    "saves an alignment with its version, and a new alignment as a new version (#199)",
    () =>
      withRollback(async (db) => {
        const author = await member(db);
        const ref = `test.${randomUUID()}`;
        const text = "In the beginning";
        // The draft from the literal: "in" and "beginning" kept, "the" new.
        const draft = await draftAlignment(db, verse(ref), text, 0);
        expect(draft.aligned).toBe(false);
        expect(draft.groups.map((g) => [g.greek, g.readable])).toEqual([
          [[1], [1]],
          [[2], [3]],
        ]);
        expect(await saveVersion(db, { ref, text, author, alignment: draft })).toEqual({
          number: 1,
          saved: true,
        });
        const full = versionAlignment(verse(ref), text, [
          { greek: [1, 2], readable: [1, 3] },
          { greek: [], readable: [2] },
        ]);
        expect(full.aligned).toBe(true);
        // Same text, new alignment: a new version.
        expect(await saveVersion(db, { ref, text, author, alignment: full })).toEqual({
          number: 2,
          saved: true,
        });
        expect(await saveVersion(db, { ref, text, author, alignment: full })).toEqual({
          number: 2,
          saved: false,
        });
        expect((await listVersions(db, { refs: [ref] })).map((v) => v.aligned)).toEqual([
          false,
          true,
        ]);
        const rows = await listAlignment(db, { refs: [ref] });
        expect(rows.map((r) => [r.number, r.greek, r.readable])).toEqual([
          [1, [1], [1]],
          [1, [2], [3]],
          [2, [1, 2], [1, 3]],
          [2, [], [2]],
        ]);
        // A new text starts from the alignment of the version it was written from.
        const next = await draftAlignment(db, verse(ref), "In the very beginning", 2);
        expect(next.groups.map((g) => [g.greek, g.readable])).toEqual([
          [
            [1, 2],
            [1, 4],
          ],
          [[], [2]],
        ]);
        await db.query("SAVEPOINT s");
        await expect(
          db.query("UPDATE alignment_groups SET english = 'x' WHERE ref = $1", [ref])
        ).rejects.toThrow(/never changed or deleted/);
        await db.query("ROLLBACK TO SAVEPOINT s");
        const lemmas = await db.query(
          "SELECT lemmas, forms FROM alignment_groups WHERE ref = $1 AND number = 2",
          [ref]
        );
        expect(lemmas.rows).toEqual([
          { lemmas: "ἐν ἀρχή", forms: "ἐν ἀρχῇ" },
          { lemmas: null, forms: null },
        ]);
      })
  );

  it.skipIf(skipWithoutCouncilDb)("keeps the number of a word our text puts in (#452)", () =>
    withRollback(async (db) => {
      const ref = `test.${randomUUID()}`;
      const text = "In beginning";
      const added = {
        ref,
        words: [
          { n: 1, word: "ἐν", lemma: "ἐν" },
          { n: 1.001, word: "ἀρχῇ", lemma: "ἀρχή" },
        ],
        segments: [
          { text: "in", ns: [1] },
          { text: "beginning", ns: [1.001] },
        ],
      };
      const alignment = await draftAlignment(db, added, text, 0);
      expect(alignment.aligned).toBe(true);
      await saveVersion(db, { ref, text, author: await member(db), alignment });
      const rows = await listAlignment(db, { refs: [ref] });
      expect(rows.map((r) => [r.greek, r.readable])).toEqual([
        [[1], [1]],
        [[1.001], [2]],
      ]);
    })
  );

  it.skipIf(skipWithoutCouncilDb)("refuses an alignment added to a version saved earlier", () =>
    inTurn(async () => {
      const pool = new pg.Pool(poolConfig({ connectionString: LOCAL_CONNECTION_STRING }));
      const ref = `test.later.${randomUUID()}`;
      const author = await member(pool);
      try {
        await saveVersion(pool, { ref, text: "In", author });
        await expect(
          pool.query(
            "INSERT INTO alignment_groups (ref, number, ord, greek, readable, english) VALUES ($1, 1, 0, '{}', '{1}', 'In')",
            [ref]
          )
        ).rejects.toThrow(/saved with its version/);
      } finally {
        const c = await pool.connect();
        await c.query("BEGIN");
        await c.query("ALTER TABLE versions DISABLE TRIGGER versions_are_permanent");
        await c.query("DELETE FROM versions WHERE ref = $1", [ref]);
        await c.query("ALTER TABLE versions ENABLE TRIGGER versions_are_permanent");
        await c.query("DELETE FROM users WHERE id = $1", [author]);
        await c.query("COMMIT");
        c.release();
        await pool.end();
      }
    })
  );

  // Two connections, each in its own transaction, so the rows are committed
  // and removed after with the trigger off.
  it.skipIf(skipWithoutCouncilDb)("gives two saves at once a version each", () =>
    inTurn(async () => {
      const pool = new pg.Pool(poolConfig({ connectionString: LOCAL_CONNECTION_STRING }));
      const ref = `test.race.${randomUUID()}`;
      const author = await member(pool);
      const [a, b] = [await pool.connect(), await pool.connect()];
      try {
        await a.query("BEGIN");
        await b.query("BEGIN");
        expect(await saveVersion(a, { ref, text: "one", author })).toEqual({
          number: 1,
          saved: true,
        });
        // b reads no versions and waits on a's uncommitted v1.
        const second = saveVersion(b, { ref, text: "two", author });
        await new Promise((resolve) => setTimeout(resolve, 200));
        await a.query("COMMIT");
        expect(await second).toEqual({ number: 2, saved: true });
        await b.query("COMMIT");
        const rows = await listVersions(pool, { refs: [ref] });
        expect(rows.map((r) => [r.number, r.text])).toEqual([
          [1, "one"],
          [2, "two"],
        ]);
      } finally {
        a.release();
        b.release();
        const c = await pool.connect();
        await c.query("BEGIN");
        await c.query("ALTER TABLE versions DISABLE TRIGGER versions_are_permanent");
        await c.query("DELETE FROM versions WHERE ref = $1", [ref]);
        await c.query("ALTER TABLE versions ENABLE TRIGGER versions_are_permanent");
        await c.query("DELETE FROM users WHERE id = $1", [author]);
        await c.query("COMMIT");
        c.release();
        await pool.end();
      }
    })
  );
});
