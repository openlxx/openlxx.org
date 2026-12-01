import express from "express";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { councilUnavailableHandler } from "../council/db.js";
import { countActiveMembers } from "../council/queries/review_sql.js";
import { createUser } from "../council/queries/users_sql.js";
import { skipWithoutCouncilDb, withRollback } from "../council/testing.js";
import { fromExpressApp } from "./rest/application.js";
import { reviewHandler, type ReviewPages } from "./site.js";

// The text is stubbed; web/review.test.tsx renders the real chapters.
const pages: ReviewPages = {
  chapter: async (slug, label) =>
    slug === "genesis" && label === "31" ? { items: [{ verse: "1" }, { verse: "48a" }] } : null,
  render: (page, viewer) => {
    const { verse, council } = page.review as { verse?: string; council: { members: number } };
    return `verse=${verse ?? ""} members=${council.members} viewer=${viewer === null}`;
  },
};

async function serve(council: pg.ClientBase | pg.Pool, run: (base: string) => Promise<void>) {
  const app = fromExpressApp(express(), { council: council as pg.Pool });
  app.get(["/review/:book/:chapter/", "/review/:book/:chapter/:verse/"], reviewHandler(pages));
  app.use(councilUnavailableHandler("production"));
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.close();
  }
}

describe("reviewHandler", () => {
  it.skipIf(skipWithoutCouncilDb)("renders a chapter and a verse with the council's state", () =>
    withRollback(async (db) => {
      const before = (await countActiveMembers(db))!.members;
      await createUser(db, { displayName: "review-test", passwordHash: "x", role: "member" });
      await serve(db, async (base) => {
        const chapter = await fetch(`${base}/review/genesis/31/`);
        expect(chapter.status).toBe(200);
        expect(chapter.headers.get("cache-control")).toBe("no-cache");
        expect(await chapter.text()).toBe(`verse= members=${before + 1} viewer=true`);
        const verse = await fetch(`${base}/review/genesis/31/48a/`);
        expect(await verse.text()).toBe(`verse=48a members=${before + 1} viewer=true`);
      });
    })
  );

  it("falls through to the 404 for an unknown chapter or verse, without the database", async () => {
    const down = new pg.Pool({ connectionString: "postgres://x:x@127.0.0.1:1/x" });
    await serve(down, async (base) => {
      expect((await fetch(`${base}/review/genesis/51/`)).status).toBe(404);
      expect((await fetch(`${base}/review/genesis/31/99/`)).status).toBe(404);
    });
    await down.end();
  });

  it("answers 503 when the council database is down", async () => {
    const down = new pg.Pool({ connectionString: "postgres://x:x@127.0.0.1:1/x" });
    await serve(down, async (base) => {
      const res = await fetch(`${base}/review/genesis/31/`);
      expect(res.status).toBe(503);
      expect(await res.text()).toMatch(/council is unavailable/);
    });
    await down.end();
  });
});
