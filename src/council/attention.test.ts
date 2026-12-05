import express from "express";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { fromExpressApp } from "../lib/rest/application.js";
import { reviewHandler, type ReviewPages } from "../lib/site.js";
import { approve } from "./approvals.js";
import { attentionCount, attentionHandler } from "./attention.js";
import type { Db } from "./auth.js";
import { countAttention, listAttention } from "./queries/attention_sql.js";
import { createUser } from "./queries/users_sql.js";
import { ALIGNED, skipWithoutCouncilDb, withRollback } from "./testing.js";
import { saveVersion } from "./versions.js";

const user = async (db: Db, name = `attention-${randomUUID()}`) =>
  (await createUser(db, { displayName: name, passwordHash: "x", role: "member" }))!.id;

/** A council of exactly these new members: everyone else is deactivated, inside the rollback. */
async function council(db: Db, ...names: string[]) {
  await db.query("UPDATE users SET active = false WHERE active");
  const ids = [];
  for (const n of names) ids.push(await user(db, `${n}-${randomUUID()}`));
  return ids;
}

/** What needs MEMBER on the verse REF, as "kind vNUMBER (approved)" or "thread by WHO". */
const items = async (db: Db, member: number, ref: string) =>
  (await listAttention(db, { userId: member }))
    .filter((r) => r.ref === ref)
    .map((r) =>
      r.kind === "thread"
        ? `thread by ${r.who.replace(/-[0-9a-f-]{36}/g, "")}`
        : `${r.kind} v${r.number}${r.approved ? ` (v${r.approved})` : ""} ${r.approvals}`
    );

/** A thread on REF started by BY, and a comment HOURS from now (negative: in the past). */
async function thread(db: Db, ref: string, by: number, hours: number) {
  const { rows } = await db.query<{ id: number }>(
    "INSERT INTO threads (ref, layer, quote, creator) VALUES ($1, 'verse', '', $2) RETURNING id",
    [ref, by]
  );
  await comment(db, rows[0]!.id, by, hours);
  return rows[0]!.id;
}
const comment = (db: Db, thread: number, by: number, hours: number) =>
  db.query(
    "INSERT INTO comments (thread, author, body, created_at) VALUES ($1, $2, 'x', now() + make_interval(hours => $3))",
    [thread, by, hours]
  );
const read = (db: Db, member: number, thread: number) =>
  db.query("INSERT INTO thread_reads (user_id, thread) VALUES ($1, $2)", [member, thread]);

const verse = () => `test.${randomUUID()}`;

describe.skipIf(skipWithoutCouncilDb)("needs attention (Postgres)", () => {
  it("lists a thread with others' comments since the member's last comment or read", () =>
    withRollback(async (db) => {
      const [anna, basil, clement] = await council(db, "Anna", "Basil", "Clement");
      const ref = verse();
      const t = await thread(db, ref, anna!, -3);
      // Only Anna has written: nothing new for her, and Clement took no part.
      expect(await items(db, anna!, ref)).toEqual([]);
      await comment(db, t, basil!, -2);
      expect(await items(db, anna!, ref)).toEqual(["thread by Basil"]);
      // Basil's own comment is the newest: nothing for him.
      expect(await items(db, basil!, ref)).toEqual([]);
      expect(await items(db, clement!, ref)).toEqual([]);
      // Reading it (now, after the comments) clears it.
      await read(db, anna!, t);
      expect(await items(db, anna!, ref)).toEqual([]);
      // A comment after the read brings it back; replying clears it.
      await comment(db, t, clement!, 1);
      expect(await items(db, anna!, ref)).toEqual(["thread by Clement"]);
      expect(await items(db, basil!, ref)).toEqual(["thread by Clement"]);
      await comment(db, t, basil!, 2);
      expect(await items(db, basil!, ref)).toEqual([]);
      expect(await items(db, anna!, ref)).toEqual(["thread by Basil, Clement"]);
    }));

  it("lists versions waiting for the member and approvals on an earlier version", () =>
    withRollback(async (db) => {
      const [a, b] = await council(db, "a", "b");
      const ref = verse();
      expect(await items(db, a!, ref)).toEqual([]);
      await saveVersion(db, { ref, text: "one", author: a!, alignment: ALIGNED });
      expect(await items(db, a!, ref)).toEqual(["waiting v1 0"]);
      await approve(db, { ref, number: 1, member: a! });
      expect(await items(db, a!, ref)).toEqual([]);
      expect(await items(db, b!, ref)).toEqual(["waiting v1 1"]);
      await saveVersion(db, { ref, text: "two", author: b!, alignment: ALIGNED });
      expect(await items(db, a!, ref)).toEqual(["superseded v2 (v1) 0"]);
      await approve(db, { ref, number: 2, member: b! });
      expect(await items(db, a!, ref)).toEqual(["superseded v2 (v1) 1"]);
      expect(await items(db, b!, ref)).toEqual([]);
      // Unanimous: v2 is accepted and nothing waits.
      await approve(db, { ref, number: 2, member: a! });
      expect(await items(db, a!, ref)).toEqual([]);
      expect(await items(db, b!, ref)).toEqual([]);
    }));

  it("lists a version waiting on its alignment, open or accepted before alignments (#200)", () =>
    withRollback(async (db) => {
      const [a, b] = await council(db, "a", "b");
      const ref = verse();
      await saveVersion(db, { ref, text: "one", author: b! });
      expect(await items(db, a!, ref)).toEqual(["align v1 0"]);
      expect(await approve(db, { ref, number: 1, member: a! })).toBe(false);
      await saveVersion(db, { ref, text: "one", author: b!, alignment: ALIGNED });
      expect(await items(db, a!, ref)).toEqual(["waiting v2 0"]);
      // Accepted before alignments: it waits on one for everyone.
      const old = verse();
      await saveVersion(db, { ref: old, text: "old", author: b! });
      await db.query("INSERT INTO acceptances (ref, number) VALUES ($1, 1)", [old]);
      expect(await items(db, a!, old)).toEqual(["align v1 0"]);
      expect(await items(db, b!, old)).toEqual(["align v1 0"]);
    }));

  it("counts what it lists, and nothing when nothing needs the member", () =>
    withRollback(async (db) => {
      const [a, b] = await council(db, "a", "b");
      // Accept every open verse in the database, aligned, inside the rollback.
      await db.query("ALTER TABLE versions DISABLE TRIGGER versions_are_permanent");
      await db.query("UPDATE versions SET aligned = true");
      await db.query("ALTER TABLE versions ENABLE TRIGGER versions_are_permanent");
      await db.query(
        `INSERT INTO acceptances (ref, number)
         SELECT DISTINCT ON (ref) ref, number FROM versions ORDER BY ref, number DESC`
      );
      expect(await countAttention(db, { userId: a! })).toEqual({ items: 0 });
      expect(await listAttention(db, { userId: a! })).toEqual([]);
      const ref = verse();
      await saveVersion(db, { ref, text: "one", author: b!, alignment: ALIGNED });
      await comment(db, await thread(db, ref, a!, -2), b!, -1);
      expect(await countAttention(db, { userId: a! })).toEqual({ items: 2 });
      expect((await listAttention(db, { userId: a! })).map((r) => r.kind)).toEqual([
        "thread",
        "waiting",
      ]);
    }));
});

// The text is stubbed; the page and the header are JSON.
const pages: ReviewPages = {
  books: [],
  chapter: async (slug, label) =>
    slug === "genesis" && label === "1" ? { items: [{ verse: "1", ref: REF }] } : null,
  render: (page, viewer) => JSON.stringify({ page, viewer }),
};
const REF = verse();

async function serve(db: pg.ClientBase, member: number, run: (base: string) => Promise<void>) {
  const app = fromExpressApp(express(), { council: db as unknown as pg.Pool });
  app.use((_req, res, next) => {
    res.locals.member = { id: member, name: "Anna", role: "member" };
    next();
  }, attentionCount);
  app.get("/review/attention/", attentionHandler({ ...pages, verse: () => null }));
  app.get("/review/:book/:chapter/:verse/", reviewHandler(pages));
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.close();
  }
}

interface Shown {
  page: { attention?: { items: { kind: string; verse: string }[] } };
  viewer: { attention?: number };
}
const get = async (url: string) => (await (await fetch(url)).json()) as Shown;

describe.skipIf(skipWithoutCouncilDb)("needs attention pages (Postgres)", () => {
  it("counts in the header, lists on its page, and marks a verse's threads read", () =>
    withRollback(async (db) => {
      const [a, b] = await council(db, "a", "b");
      await db.query(
        `INSERT INTO acceptances (ref, number)
         SELECT DISTINCT ON (ref) ref, number FROM versions ORDER BY ref, number DESC`
      );
      await comment(db, await thread(db, REF, a!, -2), b!, -1);
      await serve(db, a!, async (base) => {
        const page = await get(`${base}/review/attention/`);
        expect(page.viewer.attention).toBe(1);
        expect(page.page.attention?.items).toMatchObject([{ kind: "thread", verse: REF }]);
        // Opening the verse reads its threads: its own header already counts 0.
        expect((await get(`${base}/review/genesis/1/1/`)).viewer.attention).toBe(0);
        const after = await get(`${base}/review/attention/`);
        expect(after.viewer.attention).toBe(0);
        expect(after.page.attention?.items).toEqual([]);
      });
    }));
});
