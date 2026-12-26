import express from "express";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { fromExpressApp } from "../lib/rest/application.js";
import { reviewHandler, saveVersionHandler, type ReviewPages } from "../lib/site.js";
import { createUser } from "./queries/users_sql.js";
import { skipWithoutCouncilDb, withRollback } from "./testing.js";
import { commentProblem, newThreadHandler, threadHandler } from "./threads.js";

// A ref no real verse has, so the local database's own threads don't show.
const REF = `test.${randomUUID()}`;

// The text is stubbed (web/review.test.tsx renders the real chapters); the
// page is the council's state as JSON.
const pages: ReviewPages = {
  books: [],
  chapter: async (slug, label) =>
    slug === "genesis" && label === "1"
      ? {
          items: [
            {
              verse: "1",
              ref: REF,
              words: [
                { n: 1, word: "ἐν" },
                { n: 2, word: "ἀρχῇ" },
                { n: 3, word: "ἐποίησεν" },
                // a word our text puts in (#452)
                { n: 3.001, word: "Κύριος" },
              ],
              segments: [
                { text: "in", ns: [1] },
                { text: "the", ns: [] },
                { text: "beginning", ns: [2] },
                { text: "made", ns: [3] },
              ],
            },
            { verse: "2", ref: `${REF}.2`, words: [{ n: 1, word: "ἡ" }], segments: [] },
          ],
        }
      : null,
  render: (page) => JSON.stringify((page.review as { council: unknown }).council),
};

interface Council {
  threads?: Record<
    string,
    {
      id: number;
      layer: string;
      first?: number;
      last?: number;
      version?: number;
      quote: string;
      resolved?: { by: string };
      comments: { author: string; body: string }[];
    }[]
  >;
  view?: {
    open?: number;
    layer?: string;
    comment?: { error: string; body: string; layer?: string; start?: number; end?: number };
  };
}

async function serve(db: pg.ClientBase, run: (base: string) => Promise<void>, memberId: number) {
  const app = fromExpressApp(express(), { council: db as unknown as pg.Pool });
  app.use(express.urlencoded({ extended: false }), (_req, res, next) => {
    res.locals.member = { id: memberId, name: "threads", role: "member" };
    res.locals.csrf = "t";
    next();
  });
  app.get("/review/:book/:chapter/:verse/", reviewHandler(pages));
  app.post("/review/:book/:chapter/:verse/", saveVersionHandler(pages));
  app.post("/review/:book/:chapter/:verse/threads/", newThreadHandler(pages));
  app.post("/review/:book/:chapter/:verse/threads/:thread/", threadHandler(pages));
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.close();
  }
}

const post = (url: string, form: Record<string, string>) =>
  fetch(url, { method: "POST", redirect: "manual", body: new URLSearchParams(form) });

describe("commentProblem", () => {
  it("refuses empty, too long and control characters", () => {
    expect(commentProblem("")).toMatch(/Write/);
    expect(commentProblem("x".repeat(4001))).toMatch(/at most 4000/);
    expect(commentProblem("a\u0007b")).toMatch(/plain text/);
    expect(commentProblem("two\nlines")).toBeNull();
  });
});

describe("threads", () => {
  it.skipIf(skipWithoutCouncilDb)(
    "starts threads in every layer, replies, resolves and reopens",
    () =>
      withRollback(async (db) => {
        const user = (await createUser(db, {
          displayName: `threads-${randomUUID()}`,
          passwordHash: "x",
          role: "member",
        }))!;
        await serve(
          db,
          async (base) => {
            const verse = `${base}/review/genesis/1/1/`;
            const start = async (form: Record<string, string>) => {
              const res = await post(`${verse}threads/`, form);
              expect(res.status, await res.clone().text()).toBe(303);
              return Number(/#thread-(\d+)$/.exec(res.headers.get("location")!)![1]);
            };
            const council = async () => (await (await fetch(verse)).json()) as Council;

            // One form (#168): every word layer's lists are sent; only the chosen one's count.
            const lists = {
              start_greek: "1",
              end_greek: "1",
              start_literal: "3",
              end_literal: "3",
            };
            const whole = await start({ ...lists, layer: "verse", body: "The whole verse <b>" });
            const greek = await start({
              ...lists,
              layer: "greek",
              start_greek: "2",
              end_greek: "3",
              body: "Two words",
            });
            // From "in" to "beginning", over the supplied "the".
            const literal = await start({
              ...lists,
              layer: "literal",
              start_literal: "1",
              end_literal: "2",
              body: "Lit",
            });
            await post(verse, { text: "In the beginning he made", base: "0" });
            const readable = await start({
              layer: "readable",
              version: "1",
              start_readable: "3",
              end_readable: "3",
              start_greek: "1",
              end_greek: "1",
              body: "Readable",
            });

            const added = await start({
              ...lists,
              layer: "greek",
              start_greek: "3",
              end_greek: "3.001",
              body: "A word put in",
            });

            const threads = (await council()).threads![REF]!;
            expect(threads.map((t) => t.id)).toEqual([whole, greek, literal, readable, added]);
            expect(threads[4]).toMatchObject({ first: 3, last: 3.001, quote: "ἐποίησεν Κύριος" });
            expect(threads[0]).toMatchObject({ layer: "verse", quote: "" });
            expect(threads[0]!.comments[0]!.body).toBe("The whole verse <b>");
            expect(threads[0]).not.toHaveProperty("first");
            expect(threads[1]).toMatchObject({ first: 2, last: 3, quote: "ἀρχῇ ἐποίησεν" });
            expect(threads[2]).toMatchObject({ first: 1, last: 2, quote: "in the beginning" });
            expect(threads[3]).toMatchObject({ version: 1, first: 3, last: 3, quote: "beginning" });

            // A reply, then resolve and reopen.
            const at = `${verse}threads/${greek}/`;
            const reply = await post(at, { body: "  I agree\r\n  " });
            expect(reply.status).toBe(303);
            expect(reply.headers.get("location")).toBe(`/review/genesis/1/1/#thread-${greek}`);
            expect((await post(at, { resolve: "1" })).status).toBe(303);
            const resolved = (await council()).threads![REF]!.find((t) => t.id === greek)!;
            expect(resolved.comments.map((c) => c.body)).toEqual(["Two words", "I agree"]);
            expect(resolved.resolved?.by).toBe(user.displayName);
            await post(at, { resolve: "0" });
            expect((await council()).threads![REF]!.find((t) => t.id === greek)!.resolved).toBe(
              undefined
            );

            // A thread on another verse, or none: 404.
            const other = `${base}/review/genesis/1/2/threads/${greek}/`;
            expect((await post(other, { body: "x" })).status).toBe(404);
            expect((await post(other, { resolve: "1" })).status).toBe(404);
            expect((await post(`${verse}threads/999999999/`, { body: "x" })).status).toBe(404);
          },
          user.id
        );
      })
  );

  it.skipIf(skipWithoutCouncilDb)("starts a readable thread on any version (#170)", () =>
    withRollback(async (db) => {
      const user = (await createUser(db, {
        displayName: `threads-${randomUUID()}`,
        passwordHash: "x",
        role: "member",
      }))!;
      await serve(
        db,
        async (base) => {
          const verse = `${base}/review/genesis/1/1/`;
          await post(verse, { text: "In the beginning he made", base: "0" });
          await post(verse, { text: "At first God made", base: "1" });
          // v1's lists, v1 chosen: on v1's words, though v2 is the newest.
          const res = await post(`${verse}threads/`, {
            layer: "readable",
            version: "1",
            listed: "1",
            start_readable: "3",
            end_readable: "3",
            body: "Old",
          });
          expect(res.status, await res.clone().text()).toBe(303);
          const { threads } = (await (await fetch(verse)).json()) as Council;
          expect(threads![REF]!.at(-1)).toMatchObject({ version: 1, quote: "beginning" });

          // v2's lists sent with v1 chosen: the form comes back listing v1's
          // words, the comment kept and the picked words dropped.
          const moved = await post(`${verse}threads/`, {
            layer: "readable",
            version: "1",
            listed: "2",
            start_readable: "3",
            end_readable: "3",
            body: "Keep me",
          });
          expect(moved.status).toBe(400);
          const { view } = (await moved.json()) as Council;
          expect(view?.open).toBe(1);
          expect(view?.comment).toEqual({
            layer: "readable",
            body: "Keep me",
            error:
              "Now showing v1's words. Choose the first and last word again, then start the thread.",
          });
        },
        user.id
      );
    })
  );

  it.skipIf(skipWithoutCouncilDb)("refuses ranges that are not in the verse", () =>
    withRollback(async (db) => {
      const user = (await createUser(db, {
        displayName: `threads-${randomUUID()}`,
        passwordHash: "x",
        role: "member",
      }))!;
      await serve(
        db,
        async (base) => {
          const verse = `${base}/review/genesis/1/1/`;
          const refused = async (form: Record<string, string>, error: RegExp) => {
            const res = await post(`${verse}threads/`, { body: "Why", ...form });
            expect(res.status).toBe(400);
            const { view } = (await res.json()) as Council;
            expect(view?.comment?.error).toMatch(error);
            expect(view?.comment?.body).toBe((form.body ?? "Why").trim());
            return view?.comment;
          };
          // Refused, the form comes back on the chosen layer with the words picked.
          expect(
            await refused({ layer: "greek", start_greek: "3", end_greek: "2" }, /Choose/)
          ).toMatchObject({ layer: "greek", start: 3, end: 2 });
          await refused({ layer: "greek", start_greek: "1", end_greek: "9" }, /Choose/);
          await refused({ layer: "greek", start_greek: "1", end_greek: "3.002" }, /Choose/);
          await refused({ layer: "greek" }, /Choose/);
          // Another layer's words don't count.
          await refused({ layer: "greek", start_literal: "1", end_literal: "1" }, /Choose/);
          // The supplied "the" (no Greek behind it) can't start or end a range.
          await refused({ layer: "literal", start_literal: "0", end_literal: "2" }, /Choose/);
          // No version 1 yet.
          await refused(
            { layer: "readable", version: "1", start_readable: "1", end_readable: "1" },
            /saved version/
          );
          await refused({ layer: "verse", body: "  " }, /Write a comment/);
          const reply = await post(`${verse}threads/1/`, { body: "" });
          expect(reply.status).toBe(400);
          expect(((await reply.json()) as Council).view?.comment?.error).toMatch(/Write/);
          expect((await post(`${base}/review/genesis/1/9/threads/`, { body: "x" })).status).toBe(
            404
          );
        },
        user.id
      );
    })
  );
});
