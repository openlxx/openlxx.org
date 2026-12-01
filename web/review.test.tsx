import { existsSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { beforeAll, describe, expect, it } from "vitest";
import { openReview, type ReviewChapter } from "./review.js";
import { App } from "./src/App.js";
import { reviewHref, SIGN_IN, type Review } from "./src/page.js";

const DB = join(import.meta.dirname, "..", "build", "gsb", "gsb.sqlite");

// Without React's text separators, so assertions read as the page does.
const page = (review: Review) =>
  renderToString(<App page={{ kind: "review", review }} viewer={null} />).replaceAll(
    "<!-- -->",
    ""
  );

describe("review pages", () => {
  let chapter: ReviewChapter;
  beforeAll(async () => {
    if (!existsSync(DB)) throw new Error(`${DB} is missing: run \`make gsb/db\` first.`);
    chapter = await openReview(DB);
  });

  it("renders every chapter of every book with all its verses", async () => {
    const db = await sqlite.open({ filename: DB, driver: sqlite3.Database });
    const all = await db.all<{ slug: string; chapter: string; verses: number }[]>(
      `SELECT b.slug, CAST(v.chapter AS TEXT) AS chapter, count(*) AS verses
       FROM verses v JOIN books b ON b.id = v.book AND b.testament = 'OT'
       GROUP BY v.book, v.chapter`
    );
    await db.close();
    expect(all.length).toBeGreaterThan(900);
    for (const c of all) {
      const study = await chapter(c.slug, c.chapter.toLowerCase());
      expect(study, `${c.slug} ${c.chapter}`).not.toBeNull();
      const verses = study!.items.filter((i) => i.kind === "verse");
      expect(verses).toHaveLength(c.verses);
      expect(page({ chapter: study!, council: { members: 0, versions: {} } })).toContain("<h1>");
    }
  }, 300_000);

  it("addresses lettered and ranged verses and lettered chapters", async () => {
    const gen = (await chapter("genesis", "31"))!;
    const html = page({ chapter: gen, verse: "48a", council: { members: 2, versions: {} } });
    expect(html).toContain("Genesis 31:48a");
    expect(html).toContain("The council has 2 members.");
    expect(html).toContain(`href="${SIGN_IN}"`);
    expect(html).not.toContain("<form");
    // The chapter's verses link to their own pages.
    expect(page({ chapter: gen, council: { members: 1, versions: {} } })).toContain(
      `href="${reviewHref("genesis", "31", "48a")}"`
    );

    const exod = (await chapter("exodus", "37"))!;
    expect(exod.items.some((i) => i.kind === "verse" && i.verse === "4-5")).toBe(true);
    expect(reviewHref("exodus", "37", "4-5")).toBe("/review/exodus/37/4-5/");

    const esth = (await chapter("esther", "a"))!;
    expect(esth.label).toBe("A");
    expect(page({ chapter: esth, verse: "1", council: { members: 0, versions: {} } })).toContain(
      "Esther, addition A, verse 1"
    );
    expect(reviewHref("esther", "A", "1")).toBe("/review/esther/a/1/");
    expect(reviewHref("genesis", "1", "34,36b")).toBe("/review/genesis/1/34%2C36b/");
  });

  it("shows a chapter printed inside another, linked to its review", async () => {
    const esth = (await chapter("esther", "3"))!;
    const html = page({ chapter: esth, council: { members: 0, versions: {} } });
    expect(html).toContain("Swete prints");
    expect(html).toContain('href="/review/esther/b/"');
  });

  it("links prev and next across books to their reviews", async () => {
    const gen = (await chapter("genesis", "50"))!;
    expect(gen.next?.href).toBe("/review/exodus/1/");
    expect(gen.prev?.href).toBe("/review/genesis/49/");
  });

  it("shows a verse's versions, the edit form for a member and a comparison", async () => {
    const gen = (await chapter("genesis", "1"))!;
    const one = gen.items.find((i) => i.kind === "verse" && i.verse === "1")!;
    const ref = one.kind === "verse" ? one.ref : "";
    expect(ref).toBe("gen.1.1");
    const literal = one.kind === "verse" ? one.english! : "";

    // A member, no versions yet: the box starts from the literal.
    const fresh = page({
      chapter: gen,
      verse: "1",
      council: { members: 1, versions: {}, csrf: "t", view: {} },
    });
    expect(fresh).toContain('name="base" value="0"');
    expect(fresh).toMatch(new RegExp(`<textarea[^>]*>${literal.slice(0, 20)}`));
    expect(fresh).toContain("None yet.");

    const versions = {
      [ref]: [
        {
          number: 1,
          text: "In the beginning God made",
          author: "Anna",
          at: "2026-11-30T14:05:00Z",
        },
        {
          number: 2,
          text: "In the beginning God created <b>",
          author: "Basil",
          at: "2026-11-30T15:00:00Z",
        },
      ],
    };
    const html = page({
      chapter: gen,
      verse: "1",
      council: {
        members: 2,
        versions,
        view: { open: 1, compare: [1, 2], saved: { number: 2, base: 0 } },
      },
    });
    // Signed out: no edit form, a way to sign in, the history and the comparison.
    expect(html).not.toContain("<textarea");
    expect(html).toContain("/review/sign-in/?next=%2Freview%2Fgenesis%2F1%2F1%2F");
    expect(html).toContain("v1 by Anna, <time");
    expect(html).toContain("November 30, 2026 at 2:05 PM UTC");
    expect(html).toContain("Someone saved v1 while you were writing.");
    expect(html).toContain("&lt;b&gt;");
    expect(html).toMatch(/<del><span class="visually-hidden">removed: <\/span>made<\/del>/);
    expect(html).toMatch(
      /<ins><span class="visually-hidden">added: <\/span>created &lt;b&gt;<\/ins>/
    );
    // The chapter shows each verse's newest version.
    expect(page({ chapter: gen, council: { members: 2, versions } })).toContain("Readable v2");
  });

  it("answers null for a chapter that is not there", async () => {
    expect(await chapter("genesis", "51")).toBeNull();
    expect(await chapter("nope", "1")).toBeNull();
  });
});
