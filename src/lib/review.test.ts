import express from "express";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { councilUnavailableHandler } from "../council/db.js";
import { countActiveMembers } from "../council/queries/review_sql.js";
import { createUser } from "../council/queries/users_sql.js";
import { skipWithoutCouncilDb, withRollback } from "../council/testing.js";
import { fromExpressApp } from "./rest/application.js";
import { reviewHandler, saveVersionHandler, type ReviewPages } from "./site.js";

// A ref no real verse has, so the local database's own versions don't show.
const REF = `test.${randomUUID()}`;

// The text is stubbed; web/review.test.tsx renders the real chapters.
const pages: ReviewPages = {
  chapter: async (slug, label) =>
    slug === "genesis" && label === "31"
      ? {
          items: [
            { verse: "1", ref: REF },
            { verse: "48a", ref: `${REF}a` },
          ],
        }
      : null,
  render: (page, viewer) => {
    const { verse, council } = page.review as {
      verse?: string;
      council: { members: number; versions: Record<string, { text: string }[]>; view?: unknown };
    };
    const texts = (council.versions[REF] ?? []).map((v) => v.text).join("|");
    const view =
      JSON.stringify(council.view ?? {}) !== "{}" ? ` view=${JSON.stringify(council.view)}` : "";
    return `verse=${verse ?? ""} members=${council.members} viewer=${viewer === null}${texts && ` versions=${texts}`}${view}`;
  },
};

async function serve(
  council: pg.ClientBase | pg.Pool,
  run: (base: string) => Promise<void>,
  memberId?: number
) {
  const app = fromExpressApp(express(), { council: council as pg.Pool });
  app.use(express.urlencoded({ extended: false }), (_req, res, next) => {
    res.locals.member = memberId ? { id: memberId, name: "versions", role: "member" } : null;
    res.locals.csrf = "t";
    next();
  });
  app.get(["/review/:book/:chapter/", "/review/:book/:chapter/:verse/"], reviewHandler(pages));
  app.post("/review/:book/:chapter/:verse/", saveVersionHandler(pages));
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

  it.skipIf(skipWithoutCouncilDb)("saves versions from the verse's form and shows them", () =>
    withRollback(async (db) => {
      const user = await createUser(db, {
        displayName: `versions-${randomUUID()}`,
        passwordHash: "x",
        role: "member",
      });
      await serve(
        db,
        async (base) => {
          const save = (text: string, from = "0") =>
            fetch(`${base}/review/genesis/31/1/`, {
              method: "POST",
              redirect: "manual",
              body: new URLSearchParams({ text, base: from }),
            });
          const first = await save("  In the beginning  ");
          expect(first.status).toBe(303);
          expect(first.headers.get("location")).toBe(
            "/review/genesis/31/1/?saved=1&base=0#versions"
          );
          expect((await save("In the beginning")).headers.get("location")).toBe(
            "/review/genesis/31/1/?unchanged=1#versions"
          );
          // Started from nothing while v1 was saved: told so after the save.
          expect((await save("At the start")).headers.get("location")).toBe(
            "/review/genesis/31/1/?saved=2&base=0#versions"
          );
          const empty = await save("   ");
          expect(empty.status).toBe(400);
          expect(await empty.text()).toContain('"error":"Write the verse before saving it."');
          const page = await (await fetch(`${base}/review/genesis/31/1/?from=1&to=2`)).text();
          expect(page).toContain("versions=In the beginning|At the start");
          expect(page).toContain('view={"compare":[1,2]}');
          expect(
            (
              await fetch(`${base}/review/genesis/31/9/`, {
                method: "POST",
                body: new URLSearchParams({ text: "x" }),
              })
            ).status
          ).toBe(404);
        },
        user!.id
      );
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
