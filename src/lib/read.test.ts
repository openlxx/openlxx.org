import express from "express";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { forceAccept } from "../council/approvals.js";
import { createUser } from "../council/queries/users_sql.js";
import { ALIGNED, skipWithoutCouncilDb, withRollback } from "../council/testing.js";
import { saveVersion, versionAlignment } from "../council/versions.js";
import { fromExpressApp } from "./rest/application.js";
import { readHandler, siteHandler } from "./site.js";

const REF = `test.${randomUUID()}`;

/** A prerendered chapter at /read/<slug>/1/ with REF's verse; returns the site's dir. */
function site(slug: string, readable = "From the repo.", draft = true) {
  const dir = mkdtempSync(join(tmpdir(), "read-"));
  const page = {
    kind: "chapter",
    chapter: { items: [{ kind: "verse", ref: REF, readable, draft }] },
  };
  mkdirSync(join(dir, "read", slug, "1"), { recursive: true });
  writeFileSync(
    join(dir, "read", slug, "1", "index.html"),
    `<main>prerendered</main><script>window.__PAGE__ = ${JSON.stringify(page)};</script>`
  );
  return dir;
}

async function serve(
  council: pg.ClientBase | pg.Pool,
  dir: string,
  run: (base: string) => Promise<void>
) {
  const app = fromExpressApp(express(), { council: council as pg.Pool });
  app.get(
    ["/read/:book/:chapter/", "/study/:book/:chapter/"],
    readHandler((page) => `rendered ${JSON.stringify(page)}`, dir)
  );
  app.use(siteHandler(dir));
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.close();
  }
}

/**
 * A prerendered study chapter at /study/<slug>/1/ with REF's verse, its data
 * in chapter.json beside it (web/prerender.ts); returns the site's dir.
 */
function studySite(slug: string) {
  const dir = mkdtempSync(join(tmpdir(), "study-"));
  const href = `/study/${slug}/1/chapter.json`;
  const page = {
    kind: "study",
    chapter: {
      items: [
        {
          kind: "verse",
          ref: REF,
          readable: null,
          draft: true,
          readableSegments: [{ text: "Old.", ns: [1] }],
        },
      ],
    },
  };
  mkdirSync(join(dir, "study", slug, "1"), { recursive: true });
  writeFileSync(join(dir, href), JSON.stringify(page));
  writeFileSync(
    join(dir, "study", slug, "1", "index.html"),
    `<main>prerendered</main><script>window.__PAGE__ = ${JSON.stringify({ fetch: href })};</script>`
  );
  return dir;
}

const readable = async (res: Response) => {
  const body = await res.text();
  expect(body.startsWith("rendered ")).toBe(true);
  return (
    JSON.parse(body.slice("rendered ".length)) as {
      chapter: { items: { readable: string; draft: boolean }[] };
    }
  ).chapter.items[0];
};

describe("readHandler", () => {
  it.skipIf(skipWithoutCouncilDb)(
    "serves the prerendered file until a verse is accepted, then its accepted text",
    () =>
      withRollback(async (db) => {
        const slug = `t${randomUUID()}`;
        const dir = site(slug);
        const file = readFileSync(join(dir, "read", slug, "1", "index.html"), "utf8");
        const admin = (await createUser(db, {
          displayName: `read-${randomUUID()}`,
          passwordHash: "x",
          role: "admin",
        }))!.id;
        await saveVersion(db, {
          ref: REF,
          text: "First accepted.",
          author: admin,
          alignment: ALIGNED,
        });
        await saveVersion(db, {
          ref: REF,
          text: "Second accepted.",
          author: admin,
          alignment: ALIGNED,
        });
        await serve(db, dir, async (base) => {
          const url = `${base}/read/${slug}/1/`;
          const before = await fetch(url);
          expect(before.status).toBe(200);
          expect(await before.text()).toBe(file);

          await forceAccept(db, { ref: REF, number: 1, admin, reason: "Test." });
          expect(await readable(await fetch(url))).toEqual({
            kind: "verse",
            ref: REF,
            readable: "First accepted.",
            draft: false,
          });

          await forceAccept(db, { ref: REF, number: 2, admin, reason: "Test." });
          expect((await readable(await fetch(url))).readable).toBe("Second accepted.");
        });
      })
  );

  it.skipIf(skipWithoutCouncilDb)(
    "serves an exported chapter's prerendered file until a new version is accepted (#126)",
    () =>
      withRollback(async (db) => {
        const slug = `t${randomUUID()}`;
        const dir = site(slug, "Exported.", false);
        const file = readFileSync(join(dir, "read", slug, "1", "index.html"), "utf8");
        const admin = (await createUser(db, {
          displayName: `read-${randomUUID()}`,
          passwordHash: "x",
          role: "admin",
        }))!.id;
        await saveVersion(db, { ref: REF, text: "Exported.", author: admin, alignment: ALIGNED });
        await saveVersion(db, { ref: REF, text: "Changed.", author: admin, alignment: ALIGNED });
        await forceAccept(db, { ref: REF, number: 1, admin, reason: "Test." });
        await serve(db, dir, async (base) => {
          const url = `${base}/read/${slug}/1/`;
          expect(await (await fetch(url)).text()).toBe(file);
          await forceAccept(db, { ref: REF, number: 2, admin, reason: "Test." });
          expect((await readable(await fetch(url))).readable).toBe("Changed.");
        });
      })
  );

  it.skipIf(skipWithoutCouncilDb)(
    "serves an exported chapter's prerendered file when punctuation follows a footnote (#299)",
    () =>
      withRollback(async (db) => {
        const slug = `t${randomUUID()}`;
        // The export's footnote takes the whole word, its comma too.
        const dir = site(slug, 'And ["Moyses,](a note) said.', false);
        const file = readFileSync(join(dir, "read", slug, "1", "index.html"), "utf8");
        const admin = (await createUser(db, {
          displayName: `read-${randomUUID()}`,
          passwordHash: "x",
          role: "admin",
        }))!.id;
        const text = 'And "[Moyses](a note), said.';
        await saveVersion(db, { ref: REF, text, author: admin, alignment: ALIGNED });
        await forceAccept(db, { ref: REF, number: 1, admin, reason: "Test." });
        await serve(db, dir, async (base) => {
          expect(await (await fetch(`${base}/read/${slug}/1/`)).text()).toBe(file);
        });
      })
  );

  it.skipIf(skipWithoutCouncilDb)(
    "renders a /study/ chapter with an accepted verse from its chapter.json (#161)",
    () =>
      withRollback(async (db) => {
        const slug = `t${randomUUID()}`;
        const dir = studySite(slug);
        const file = readFileSync(join(dir, "study", slug, "1", "index.html"), "utf8");
        const admin = (await createUser(db, {
          displayName: `study-${randomUUID()}`,
          passwordHash: "x",
          role: "admin",
        }))!.id;
        await saveVersion(db, { ref: REF, text: "Accepted.", author: admin, alignment: ALIGNED });
        await serve(db, dir, async (base) => {
          const url = `${base}/study/${slug}/1/`;
          expect(await (await fetch(url)).text()).toBe(file);
          await forceAccept(db, { ref: REF, number: 1, admin, reason: "Test." });
          // The prerendered alignment is not the accepted text's: it is dropped.
          expect(await readable(await fetch(url))).toEqual({
            kind: "verse",
            ref: REF,
            readable: "Accepted.",
            draft: false,
          });
        });
      })
  );

  it.skipIf(skipWithoutCouncilDb)(
    "aligns an accepted verse on /study/ by the council's alignment (#203)",
    () =>
      withRollback(async (db) => {
        const slug = `t${randomUUID()}`;
        const dir = studySite(slug);
        const admin = (await createUser(db, {
          displayName: `study-${randomUUID()}`,
          passwordHash: "x",
          role: "admin",
        }))!.id;
        const verse = {
          ref: REF,
          words: [
            { n: 1, word: "ἐν" },
            { n: 2, word: "ἀρχῇ" },
          ],
          segments: [],
        };
        const text = "In the beginning";
        await saveVersion(db, {
          ref: REF,
          text,
          author: admin,
          alignment: versionAlignment(verse, text, [
            { greek: [1, 2], readable: [1, 3] },
            { greek: [], readable: [2] },
          ]),
        });
        await forceAccept(db, { ref: REF, number: 1, admin, reason: "Test." });
        await serve(db, dir, async (base) => {
          expect(await readable(await fetch(`${base}/study/${slug}/1/`))).toEqual({
            kind: "verse",
            ref: REF,
            readable: text,
            draft: false,
            readableSegments: [
              { text: "In", ns: [1, 2] },
              { text: "the", ns: [] },
              { text: "beginning", ns: [1, 2] },
            ],
          });
        });
      })
  );

  it("serves the prerendered file when the council database is down", async () => {
    const slug = `t${randomUUID()}`;
    const dir = site(slug);
    const pool = new pg.Pool({
      connectionString: "postgres://x:x@127.0.0.1:1/x",
      connectionTimeoutMillis: 1000,
    });
    await serve(pool, dir, async (base) => {
      const res = await fetch(`${base}/read/${slug}/1/`);
      expect(res.status).toBe(200);
      expect(await res.text()).toBe(
        readFileSync(join(dir, "read", slug, "1", "index.html"), "utf8")
      );
      expect((await fetch(`${base}/read/${slug}/2/`)).status).toBe(404);
    });
    const study = studySite(slug);
    await serve(pool, study, async (base) => {
      const res = await fetch(`${base}/study/${slug}/1/`);
      expect(res.status).toBe(200);
      expect(await res.text()).toBe(
        readFileSync(join(study, "study", slug, "1", "index.html"), "utf8")
      );
    });
    await pool.end();
  });
});
