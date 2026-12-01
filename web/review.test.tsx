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

const page = (review: Review) =>
  renderToString(<App page={{ kind: "review", review }} viewer={null} />);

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
      expect(page({ chapter: study!, council: { members: 0 } })).toContain("<h1>");
    }
  }, 300_000);

  it("addresses lettered and ranged verses and lettered chapters", async () => {
    const gen = (await chapter("genesis", "31"))!;
    const html = page({ chapter: gen, verse: "48a", council: { members: 2 } });
    expect(html).toContain("Genesis 31:48a");
    expect(html).toContain("The council has 2 members.");
    expect(html).toContain(`href="${SIGN_IN}"`);
    expect(html).not.toContain("<form");
    // The chapter's verses link to their own pages.
    expect(page({ chapter: gen, council: { members: 1 } })).toContain(
      `href="${reviewHref("genesis", "31", "48a")}"`
    );

    const exod = (await chapter("exodus", "37"))!;
    expect(exod.items.some((i) => i.kind === "verse" && i.verse === "4-5")).toBe(true);
    expect(reviewHref("exodus", "37", "4-5")).toBe("/review/exodus/37/4-5/");

    const esth = (await chapter("esther", "a"))!;
    expect(esth.label).toBe("A");
    expect(page({ chapter: esth, verse: "1", council: { members: 0 } })).toContain(
      "Esther, addition A, verse 1"
    );
    expect(reviewHref("esther", "A", "1")).toBe("/review/esther/a/1/");
    expect(reviewHref("genesis", "1", "34,36b")).toBe("/review/genesis/1/34%2C36b/");
  });

  it("shows a chapter printed inside another, linked to its review", async () => {
    const esth = (await chapter("esther", "3"))!;
    const html = page({ chapter: esth, council: { members: 0 } });
    expect(html).toContain("Swete prints");
    expect(html).toContain('href="/review/esther/b/"');
  });

  it("links prev and next across books to their reviews", async () => {
    const gen = (await chapter("genesis", "50"))!;
    expect(gen.next?.href).toBe("/review/exodus/1/");
    expect(gen.prev?.href).toBe("/review/genesis/49/");
  });

  it("answers null for a chapter that is not there", async () => {
    expect(await chapter("genesis", "51")).toBeNull();
    expect(await chapter("nope", "1")).toBeNull();
  });
});
