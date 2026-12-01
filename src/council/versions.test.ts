import { randomUUID } from "node:crypto";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { LOCAL_CONNECTION_STRING, poolConfig } from "./db.js";
import { listVersions } from "./queries/versions_sql.js";
import { createUser } from "./queries/users_sql.js";
import { inTurn, skipWithoutCouncilDb, withRollback } from "./testing.js";
import { cleanVersion, saveVersion, versionProblem } from "./versions.js";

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
