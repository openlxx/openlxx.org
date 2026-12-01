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
import { requireAdmin, requireMember } from "../council/auth.js";
import { listAccepted, listApprovals } from "../council/queries/approvals_sql.js";
import {
  acceptHandler,
  approveHandler,
  reviewHandler,
  saveVersionHandler,
  withdrawHandler,
  type ReviewPages,
} from "./site.js";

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
  memberId?: number,
  role: "member" | "admin" = "member"
) {
  const app = fromExpressApp(express(), { council: council as pg.Pool });
  app.use(express.urlencoded({ extended: false }), (_req, res, next) => {
    res.locals.member = memberId ? { id: memberId, name: "versions", role } : null;
    res.locals.csrf = "t";
    next();
  });
  app.get(["/review/:book/:chapter/", "/review/:book/:chapter/:verse/"], reviewHandler(pages));
  app.post("/review/:book/:chapter/:verse/", saveVersionHandler(pages));
  app.post("/review/:book/:chapter/:verse/approve", requireMember, approveHandler(pages));
  app.post("/review/:book/:chapter/:verse/withdraw", requireMember, withdrawHandler(pages));
  app.post("/review/:book/:chapter/:verse/accept", ...requireAdmin, acceptHandler(pages));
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

  it.skipIf(skipWithoutCouncilDb)("approves, withdraws and forces acceptance from forms", () =>
    withRollback(async (db) => {
      const user = async (role: "member" | "admin") =>
        (await createUser(db, {
          displayName: `approvals-${randomUUID()}`,
          passwordHash: "x",
          role,
        }))!.id;
      const [admin, member] = [await user("admin"), await user("member")];
      const post = (base: string, action: string, form: Record<string, string>) =>
        fetch(`${base}/review/genesis/31/1/${action}`, {
          method: "POST",
          redirect: "manual",
          body: new URLSearchParams(form),
        });
      await serve(
        db,
        async (base) => {
          await post(base, "", { text: "In the beginning" });
          const approved = await post(base, "approve", { number: "1" });
          expect(approved.status).toBe(303);
          expect(approved.headers.get("location")).toBe("/review/genesis/31/1/#approvals");
          expect((await listApprovals(db, { refs: [REF] })).map((a) => a.number)).toEqual([1]);
          const missing = await post(base, "approve", { number: "7" });
          expect(missing.status).toBe(400);
          expect(await missing.text()).toContain("This verse has no v7 to approve.");
          expect((await post(base, "withdraw", {})).status).toBe(303);
          expect(await listApprovals(db, { refs: [REF] })).toEqual([]);
          // Only an admin can force acceptance.
          expect((await post(base, "accept", { number: "1", reason: "x" })).status).toBe(403);
        },
        member
      );
      await serve(
        db,
        async (base) => {
          const noReason = await post(base, "accept", { number: "1", reason: "  " });
          expect(noReason.status).toBe(400);
          expect(await noReason.text()).toContain("Give the reason");
          expect((await post(base, "accept", { number: "1", reason: "Away." })).status).toBe(303);
          expect((await post(base, "accept", { number: "1", reason: "Again." })).status).toBe(409);
          const [row] = await listAccepted(db, { refs: [REF] });
          expect([row?.number, row?.reason]).toEqual([1, "Away."]);
        },
        admin,
        "admin"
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
