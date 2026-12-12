import express from "express";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { describe, expect, it, vi } from "vitest";
import type { AskModel } from "../council/ai-suggest.js";
import { councilUnavailableHandler } from "../council/db.js";
import { countActiveMembers } from "../council/queries/review_sql.js";
import { createUser } from "../council/queries/users_sql.js";
import { ALIGNED, skipWithoutCouncilDb, withRollback } from "../council/testing.js";
import { fromExpressApp } from "./rest/application.js";
import { councilAuth, CSRF_COOKIE, requireAdmin, requireMember } from "../council/auth.js";
import { approve, forceAccept } from "../council/approvals.js";
import { listAccepted, listApprovals } from "../council/queries/approvals_sql.js";
import { createThread, setResolved } from "../council/queries/threads_sql.js";
import { listAlignment, listVersions } from "../council/queries/versions_sql.js";
import { saveVersion } from "../council/versions.js";
import {
  acceptHandler,
  alignHandler,
  approveHandler,
  nextNeed,
  progressHandler,
  reviewHandler,
  saveVersionHandler,
  suggestHandler,
  withdrawHandler,
  type ReviewPages,
} from "./site.js";

// A ref no real verse has, so the local database's own versions don't show.
const REF = `test.${randomUUID()}`;

// A book no real one shares, for the progress pages (#122).
const BOOK = `t${randomUUID()}`;

// The text is stubbed; web/review.test.tsx renders the real chapters.
const pages: ReviewPages = {
  books: [
    {
      slug: "test",
      english: "Test",
      id: BOOK,
      chapters: [
        { label: "1", verses: 4 },
        { label: "A", verses: 3 },
      ],
    },
  ],
  chapter: async (slug, label) =>
    slug === "genesis" && label === "31"
      ? {
          items: [
            {
              verse: "1",
              ref: REF,
              anchor: "genesis-31-1",
              // "In the beginning", as the literal has it, is aligned when saved (#199).
              words: [
                { n: 1, word: "ἐν", lemma: "ἐν" },
                { n: 2, word: "ἀρχῇ", lemma: "ἀρχή" },
              ],
              segments: [
                { text: "In the", ns: [1] },
                { text: "beginning", ns: [2] },
              ],
            },
            { verse: "48a", ref: `${REF}a`, anchor: "genesis-31-48a" },
          ],
        }
      : null,
  verse: (ref) => ({ title: `title of ${ref}`, href: `/to/${ref}/` }),
  render: (page, viewer) => {
    if (page.kind === "progress") return JSON.stringify(page.progress);
    const { verse, council } = page.review as {
      verse?: string;
      council: {
        members: number;
        versions: Record<string, { text: string }[]>;
        view?: unknown;
        next?: { href: string };
      };
    };
    const texts = (council.versions[REF] ?? []).map((v) => v.text).join("|");
    const view =
      JSON.stringify(council.view ?? {}) !== "{}" ? ` view=${JSON.stringify(council.view)}` : "";
    const next = council.next ? ` next=${council.next.href}` : "";
    return `verse=${verse ?? ""} members=${council.members} viewer=${viewer === null}${texts && ` versions=${texts}`}${view}${next}`;
  },
};

async function serve(
  council: pg.ClientBase | pg.Pool,
  run: (base: string) => Promise<void>,
  memberId?: number,
  role: "member" | "admin" = "member",
  ask?: AskModel | null
) {
  const app = fromExpressApp(express(), {
    council: council as pg.Pool,
    ...(ask !== undefined && { ask }),
  });
  app.use(express.urlencoded({ extended: false }), (_req, res, next) => {
    res.locals.member = memberId ? { id: memberId, name: "versions", role } : null;
    res.locals.csrf = "t";
    next();
  });
  app.get(["/review/", "/review/:book/"], progressHandler(pages));
  app.get(["/review/:book/:chapter/", "/review/:book/:chapter/:verse/"], reviewHandler(pages));
  app.post("/review/:book/:chapter/:verse/", saveVersionHandler(pages));
  app.post("/review/:book/:chapter/:verse/approve", requireMember, approveHandler(pages));
  app.post("/review/:book/:chapter/:verse/withdraw", requireMember, withdrawHandler(pages));
  app.post("/review/:book/:chapter/:verse/accept", ...requireAdmin, acceptHandler(pages));
  app.post("/review/:book/:chapter/:verse/align", requireMember, alignHandler(pages));
  app.post("/review/:book/:chapter/:verse/suggest", requireMember, suggestHandler(pages));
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

describe("nextNeed", () => {
  const items = [{ ref: "a" }, {}, { ref: "b" }, { ref: "c" }];
  const of = (...refs: string[]) => refs.map((ref) => ({ ref }));
  it("picks the next verse in the chapter, then the chapter's first, then any other", () => {
    expect(nextNeed(of("a", "c"), items, "b")).toBe("c");
    expect(nextNeed(of("a", "b"), items, "c")).toBe("a");
    expect(nextNeed(of("b", "z"), items, "b")).toBe("z");
    expect(nextNeed(of("b"), items, "b")).toBeUndefined();
  });
});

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
          // From the chapter's page (#166): back to the verse there.
          const fromChapter = await post(base, "approve", { number: "1", back: "genesis-31-1" });
          expect(fromChapter.headers.get("location")).toBe("/review/genesis/31/#genesis-31-1");
          const elsewhere = await post(base, "approve", { number: "1", back: "//evil.example" });
          expect(elsewhere.headers.get("location")).toBe("/review/genesis/31/1/#approvals");
          // A version of 48a waits on the member: the verse page for 1 leads there.
          await fetch(`${base}/review/genesis/31/48a/`, {
            method: "POST",
            body: new URLSearchParams({ text: "Witness" }),
          });
          const one = await (await fetch(`${base}/review/genesis/31/1/`)).text();
          expect(one).toContain(`next=/to/${REF}a/`);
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

  it.skipIf(skipWithoutCouncilDb)(
    "refuses to approve a version not aligned, and aligns it as a new version (#200)",
    () =>
      withRollback(async (db) => {
        const member = (await createUser(db, {
          displayName: `align-${randomUUID()}`,
          passwordHash: "x",
          role: "member",
        }))!.id;
        const post = (base: string, action: string, form: Record<string, string>) =>
          fetch(`${base}/review/genesis/31/1/${action}`, {
            method: "POST",
            redirect: "manual",
            body: new URLSearchParams(form),
          });
        await serve(
          db,
          async (base) => {
            // "In" kept, "the start" changed: the draft leaves ἀρχῇ and two words.
            await post(base, "", { text: "In the start" });
            const [v1] = await listVersions(db, { refs: [REF] });
            expect(v1?.aligned).toBe(false);
            const refused = await post(base, "approve", { number: "1" });
            expect(refused.status).toBe(400);
            expect(await refused.text()).toContain("Align every word of v1 before approving it");
            const bad = await post(base, "align", { number: "1", groups: "[[1]]" });
            expect(bad.status).toBe(400);
            expect(await bad.text()).toContain("could not be read");
            const twice = await post(base, "align", {
              number: "1",
              groups: JSON.stringify([
                { greek: [1], readable: [1] },
                { greek: [1], readable: [2] },
              ]),
            });
            expect(await twice.text()).toContain("only belong to one group");
            const groups = JSON.stringify([
              { greek: [1, 2], readable: [1, 3] },
              { greek: [], readable: [2] },
            ]);
            const aligned = await post(base, "align", { number: "1", base: "1", groups });
            expect(aligned.status).toBe(303);
            expect(aligned.headers.get("location")).toBe(
              "/review/genesis/31/1/?saved=2&base=1#align"
            );
            const again = await post(base, "align", { number: "1", base: "2", groups });
            expect(again.headers.get("location")).toBe("/review/genesis/31/1/?unchanged=2#align");
            const versions = await listVersions(db, { refs: [REF] });
            expect(versions.map((v) => [v.number, v.text, v.aligned])).toEqual([
              [1, "In the start", false],
              [2, "In the start", true],
            ]);
            expect((await post(base, "approve", { number: "2" })).status).toBe(303);
          },
          member
        );
      })
  );

  it.skipIf(skipWithoutCouncilDb)(
    "saves a version started from a suggestion with the suggestion's alignment (#202)",
    () =>
      withRollback(async (db) => {
        const member = (await createUser(db, {
          displayName: `suggest-${randomUUID()}`,
          passwordHash: "x",
          role: "member",
        }))!.id;
        await serve(
          db,
          async (base) => {
            const prefill = JSON.stringify({
              text: "In beginning",
              groups: [
                { greek: [1], readable: [1] },
                { greek: [2], readable: [2] },
              ],
            });
            const res = await fetch(`${base}/review/genesis/31/1/`, {
              method: "POST",
              redirect: "manual",
              body: new URLSearchParams({ text: "In the beginning", prefill }),
            });
            expect(res.status).toBe(303);
            const rows = await listAlignment(db, { refs: [REF] });
            expect(rows.map((r) => [r.greek, r.readable])).toEqual([
              // Not the literal's "In the": "the" is new to the suggestion.
              [[1], [1]],
              [[2], [3]],
            ]);
          },
          member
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

describe("progressHandler", () => {
  it.skipIf(skipWithoutCouncilDb)(
    "counts verses by stage and open threads, as the verse pages show them",
    () =>
      withRollback(async (db) => {
        await db.query("UPDATE users SET active = false WHERE active");
        const join = async (role: "admin" | "member") =>
          (await createUser(db, {
            displayName: `progress-${randomUUID()}`,
            passwordHash: "x",
            role,
          }))!.id;
        const admin = await join("admin");
        const member = await join("member");
        const ref = (chapter: string, verse: string) => `${BOOK}.${chapter}.${verse}`;
        const save = (r: string, text: string) =>
          saveVersion(db, { ref: r, text, author: member, alignment: ALIGNED });
        // 1:1 accepted by the council, 1:2 by an admin, 1:3 back in review
        // with a newer version, 1:4 untouched; A:1 in review with one approval.
        await save(ref("1", "1"), "one");
        await approve(db, { ref: ref("1", "1"), number: 1, member: admin });
        await approve(db, { ref: ref("1", "1"), number: 1, member });
        await save(ref("1", "2"), "two");
        await forceAccept(db, { ref: ref("1", "2"), number: 1, admin, reason: "test" });
        await save(ref("1", "3"), "three");
        await forceAccept(db, { ref: ref("1", "3"), number: 1, admin, reason: "test" });
        await save(ref("1", "3"), "three again");
        await save(ref("A", "1"), "A one");
        await approve(db, { ref: ref("A", "1"), number: 1, member });
        // An open thread on 1:4 and on A:1; a resolved one on 1:4.
        const thread = (r: string) =>
          createThread(db, {
            ref: r,
            layer: "verse",
            first: null,
            last: null,
            version: null,
            quote: "",
            author: member,
            body: "a thread",
          });
        await thread(ref("1", "4"));
        await thread(ref("A", "1"));
        const resolved = (await thread(ref("1", "4")))!.thread;
        await setResolved(db, { by: member, thread: resolved, ref: ref("1", "4") });

        // The verse pages' status (web/src/Review.tsx Status), from their own queries.
        const refs = ["1.1", "1.2", "1.3", "1.4", "A.1"].map((r) => `${BOOK}.${r}`);
        const versions = await listVersions(db, { refs });
        const accepted = await listAccepted(db, { refs });
        const stage = (r: string) => {
          const newest = versions.filter((v) => v.ref === r).at(-1);
          if (!newest) return "none";
          return accepted.find((a) => a.ref === r)?.number === newest.number
            ? "accepted"
            : "review";
        };
        expect(refs.map(stage)).toEqual(["accepted", "accepted", "review", "none", "review"]);

        await serve(db, async (base) => {
          const book = await fetch(`${base}/review/test/`);
          expect(book.status).toBe(200);
          expect(book.headers.get("cache-control")).toBe("no-cache");
          expect(await book.json()).toEqual({
            book: { slug: "test", english: "Test" },
            rows: [
              { key: "1", name: "1", verses: 4, accepted: 2, inReview: 1, threads: 1 },
              { key: "A", name: "A", verses: 3, accepted: 0, inReview: 1, threads: 1 },
            ],
          });
          expect(await (await fetch(`${base}/review/`)).json()).toEqual({
            rows: [{ key: "test", name: "Test", verses: 7, accepted: 2, inReview: 2, threads: 2 }],
          });
          expect((await fetch(`${base}/review/nonesuch/`)).status).toBe(404);
        });
      })
  );
});

describe("suggestHandler (#260)", () => {
  // Never connected: every request here is answered before the database.
  const offline = new pg.Pool({ host: "127.0.0.1", port: 1 });

  /** The real councilAuth and requireMember, as src/main.ts mounts them; MEMBER stubs a session. */
  async function withAuth(run: (base: string) => Promise<void>, member = false) {
    const app = fromExpressApp(express(), { council: offline });
    app.use("/review", councilAuth());
    if (member)
      app.use((_req, res, next) => {
        res.locals.member = { id: 1, name: "m", role: "member" };
        next();
      });
    app.post("/review/:book/:chapter/:verse/suggest", requireMember, suggestHandler(pages));
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    try {
      await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    } finally {
      server.close();
    }
  }
  const post = (base: string, csrf: string, cookie = csrf) =>
    fetch(`${base}/review/genesis/31/1/suggest`, {
      method: "POST",
      headers: {
        cookie: `${CSRF_COOKIE}=${cookie}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ _csrf: csrf }),
    });

  it("refuses a signed-out visitor and a bad CSRF token, before anything else", () =>
    withAuth(async (base) => {
      expect((await post(base, "t")).status).toBe(403);
      expect((await post(base, "wrong", "t")).status).toBe(403);
    }));

  it("answers 503 to a member while ANTHROPIC_API_KEY is unset, and the server still builds", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    return withAuth(async (base) => {
      expect((await post(base, "wrong", "t")).status).toBe(403);
      const res = await post(base, "t");
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({
        error:
          "AI suggestions aren't configured on this server. Write the verse yourself, or ask an admin to enable them.",
      });
    }, true).finally(() => vi.unstubAllEnvs());
  });

  it.skipIf(skipWithoutCouncilDb)(
    "fills the text from the model, and a save from it is an ordinary version marked as AI-started",
    () =>
      withRollback(async (db) => {
        const user = await createUser(db, {
          displayName: `ai-${randomUUID()}`,
          passwordHash: "x",
          role: "member",
        });
        const prompts: string[] = [];
        const ask: AskModel = async (_system, prompt) => {
          prompts.push(prompt);
          return prompts.length === 1 ? "In the [beginning](at the start)." : "**Not a verse**";
        };
        await serve(
          db,
          async (base) => {
            const suggest = () => fetch(`${base}/review/genesis/31/1/suggest`, { method: "POST" });
            const first = await suggest();
            expect(first.status).toBe(200);
            const { text } = (await first.json()) as { text: string };
            expect(text).toBe("In the [beginning](at the start).");
            expect(prompts[0]).toContain("ἀρχῇ; lemma ἀρχή");
            expect(prompts[0]).toContain("In the beginning");
            const bad = await suggest();
            expect(bad.status).toBe(502);
            expect(((await bad.json()) as { error: string }).error).toContain("markup");
            const saved = await fetch(`${base}/review/genesis/31/1/`, {
              method: "POST",
              redirect: "manual",
              body: new URLSearchParams({ text, base: "0", ai: "1" }),
            });
            expect(saved.headers.get("location")).toBe(
              "/review/genesis/31/1/?saved=1&base=0#versions"
            );
            await fetch(`${base}/review/genesis/31/1/`, {
              method: "POST",
              redirect: "manual",
              body: new URLSearchParams({ text: "At the start.", base: "1" }),
            });
            const versions = await listVersions(db, { refs: [REF] });
            expect(versions.map((v) => [v.number, v.fromAi])).toEqual([
              [1, true],
              [2, false],
            ]);
            // Past the hourly limit: 429, without asking the model.
            for (let i = 0; i < 8; i++) await suggest();
            const asked = prompts.length;
            expect((await suggest()).status).toBe(429);
            expect(prompts.length).toBe(asked);
          },
          user!.id,
          "member",
          ask
        );
      })
  );
});
