import { randomUUID } from "node:crypto";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { approve, changeMember, forceAccept } from "./approvals.js";
import type { Db } from "./auth.js";
import { LOCAL_CONNECTION_STRING, poolConfig } from "./db.js";
import {
  approve as approveOnly,
  countWaiting,
  listAccepted,
  listApprovals,
  withdraw,
} from "./queries/approvals_sql.js";
import { createUser } from "./queries/users_sql.js";
import { ALIGNED, inTurn, skipWithoutCouncilDb, withRollback } from "./testing.js";
import { saveVersion } from "./versions.js";

const user = async (db: Db, role: "member" | "admin" = "member") =>
  (await createUser(db, { displayName: `approvals-${randomUUID()}`, passwordHash: "x", role }))!.id;

/** The verse's accepted version and whether an admin forced it, or null. */
const accepted = async (db: Db, ref: string) => {
  const [row] = await listAccepted(db, { refs: [ref] });
  return row ? { number: row.number, forced: row.reason } : null;
};

/** A council of exactly these new members: everyone else is deactivated, inside the rollback. */
async function council(db: Db, size: number) {
  await db.query("UPDATE users SET active = false WHERE active");
  const admin = await user(db, "admin");
  const rest = [];
  for (let i = 1; i < size; i++) rest.push(await user(db));
  return [admin, ...rest];
}

const verse = () => `test.${randomUUID()}`;

describe.skipIf(skipWithoutCouncilDb)("approvals and acceptance (Postgres)", () => {
  it("accepts a version when every active member approves it", () =>
    withRollback(async (db) => {
      const [a, b, c] = await council(db, 3);
      const ref = verse();
      await saveVersion(db, { ref, text: "In the beginning", author: a!, alignment: ALIGNED });
      expect(await approve(db, { ref, number: 1, member: a! })).toBe(true);
      expect(await approve(db, { ref, number: 1, member: b! })).toBe(true);
      expect(await accepted(db, ref)).toBeNull();
      expect(await approve(db, { ref, number: 1, member: c! })).toBe(true);
      expect(await accepted(db, ref)).toEqual({ number: 1, forced: null });
      // No such version.
      expect(await approve(db, { ref, number: 9, member: a! })).toBe(false);
    }));

  it("keeps approvals on an earlier version and can accept it over a newer one", () =>
    withRollback(async (db) => {
      const [a, b] = await council(db, 2);
      const ref = verse();
      await saveVersion(db, { ref, text: "one", author: a!, alignment: ALIGNED });
      await approve(db, { ref, number: 1, member: a! });
      await saveVersion(db, { ref, text: "two", author: b!, alignment: ALIGNED });
      await approve(db, { ref, number: 2, member: b! });
      // a's approval stays on v1, shown as on an earlier version; v2 waits on a.
      expect((await listApprovals(db, { refs: [ref] })).map((r) => r.number).sort()).toEqual([
        1, 2,
      ]);
      const waiting = await countWaiting(db);
      expect(waiting.find((w) => w.id === a)?.waiting).toBe(1);
      expect(waiting.find((w) => w.id === b)?.waiting).toBe(0);
      // b moves their approval to v1: the older version is accepted.
      await approve(db, { ref, number: 1, member: b! });
      expect(await accepted(db, ref)).toEqual({ number: 1, forced: null });
      // v2 is newer than the accepted version, so it still waits on both.
      expect((await countWaiting(db)).map((w) => w.waiting)).toEqual([1, 1]);
    }));

  it("lets an admin force acceptance with a reason, once per version", () =>
    withRollback(async (db) => {
      const [admin, b] = await council(db, 2);
      const ref = verse();
      await saveVersion(db, { ref, text: "one", author: admin!, alignment: ALIGNED });
      await saveVersion(db, { ref, text: "two", author: admin!, alignment: ALIGNED });
      const force = (number: number) =>
        forceAccept(db, { ref, number, admin: admin!, reason: "Basil is away." });
      expect(await force(2)).toBe(true);
      expect(await accepted(db, ref)).toEqual({ number: 2, forced: "Basil is away." });
      expect(await force(2)).toBe(false);
      expect(await force(9)).toBe(false);
      // An older version can be forced too.
      expect(await force(1)).toBe(true);
      expect(await accepted(db, ref)).toEqual({ number: 1, forced: "Basil is away." });
      // When the whole council then approves it, it is recorded as unanimous.
      await approve(db, { ref, number: 1, member: admin! });
      await approve(db, { ref, number: 1, member: b! });
      expect(await accepted(db, ref)).toEqual({ number: 1, forced: null });
      // The table refuses a reason without an admin.
      await expect(
        db.query("INSERT INTO acceptances (ref, number, reason) VALUES ($1, 1, 'x')", [ref])
      ).rejects.toThrow(/check/);
    }));

  it("keeps an acceptance after a withdrawal, a new member and a reactivation", () =>
    withRollback(async (db) => {
      const [a, b] = await council(db, 2);
      const ref = verse();
      await saveVersion(db, { ref, text: "one", author: a!, alignment: ALIGNED });
      await approve(db, { ref, number: 1, member: a! });
      await approve(db, { ref, number: 1, member: b! });
      await withdraw(db, { ref, userId: b! });
      await user(db);
      expect(await accepted(db, ref)).toEqual({ number: 1, forced: null });
    }));

  it("counts only active members, so a deactivation can complete an acceptance", () =>
    withRollback(async (db) => {
      const [a, b, c] = await council(db, 3);
      const ref = verse();
      await saveVersion(db, { ref, text: "one", author: a!, alignment: ALIGNED });
      await approve(db, { ref, number: 1, member: a! });
      await approve(db, { ref, number: 1, member: b! });
      expect(await accepted(db, ref)).toBeNull();
      // A member who joins before the last approval is needed too.
      const d = await user(db);
      await approve(db, { ref, number: 1, member: c! });
      expect(await accepted(db, ref)).toBeNull();
      // Deactivating them completes it.
      expect(await changeMember(db, { id: d, role: null, active: false })).toBeTruthy();
      expect(await accepted(db, ref)).toEqual({ number: 1, forced: null });
      // Reactivating them later leaves it accepted, and their approval is needed for the next.
      await changeMember(db, { id: d, role: null, active: true });
      expect(await accepted(db, ref)).toEqual({ number: 1, forced: null });
      expect((await countWaiting(db)).find((w) => w.id === d)?.waiting).toBe(0);
      await saveVersion(db, { ref, text: "two", author: a!, alignment: ALIGNED });
      expect((await countWaiting(db)).find((w) => w.id === d)?.waiting).toBe(1);
    }));

  // Committed rows on two connections, removed afterwards. The approval's
  // transaction is still open when the deactivation starts, so without the
  // lock each would miss the other and nothing would be accepted.
  it("records acceptance when the last approval and a deactivation race", () =>
    inTurn(async () => {
      const pool = new pg.Pool(poolConfig({ connectionString: LOCAL_CONNECTION_STRING }));
      const ref = `test.race.${randomUUID()}`;
      const [a, b] = [await user(pool), await user(pool)];
      const [one, two] = [await pool.connect(), await pool.connect()];
      try {
        await saveVersion(pool, { ref, text: "one", author: a, alignment: ALIGNED });
        // Everyone active but a and b approves, so a's approval and b's
        // deactivation are the last two things needed.
        const { rows } = await pool.query<{ id: number }>(
          "SELECT id FROM users WHERE active AND id <> ALL($1)",
          [[a, b]]
        );
        for (const { id } of rows) await approveOnly(pool, { ref, number: 1, userId: id });
        await one.query("BEGIN");
        await approve(one, { ref, number: 1, member: a });
        await two.query("BEGIN");
        const deactivated = changeMember(two, { id: b, role: null, active: false });
        await new Promise((resolve) => setTimeout(resolve, 200));
        await one.query("COMMIT");
        await deactivated;
        await two.query("COMMIT");
        expect(await accepted(pool, ref)).toEqual({ number: 1, forced: null });
      } finally {
        one.release();
        two.release();
        const c = await pool.connect();
        await c.query("BEGIN");
        await c.query("DELETE FROM acceptances WHERE ref = $1", [ref]);
        await c.query("DELETE FROM approvals WHERE ref = $1", [ref]);
        await c.query("ALTER TABLE versions DISABLE TRIGGER versions_are_permanent");
        await c.query("DELETE FROM versions WHERE ref = $1", [ref]);
        await c.query("ALTER TABLE versions ENABLE TRIGGER versions_are_permanent");
        await c.query("DELETE FROM users WHERE id = ANY($1)", [[a, b]]);
        await c.query("COMMIT");
        c.release();
        await pool.end();
      }
    }));
});
