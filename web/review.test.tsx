import { existsSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { beforeAll, describe, expect, it } from "vitest";
import { openReview, type ReviewBook, type ReviewChapter } from "./review.js";
import { App } from "./src/App.js";
import {
  ACCOUNT,
  ATTENTION,
  MEMBERS,
  reviewHref,
  SIGN_IN,
  type Progress,
  type Review,
  type Thread,
  type Viewer,
} from "./src/page.js";

const DB = join(import.meta.dirname, "..", "build", "gsb", "gsb.sqlite");

// Without React's text separators, so assertions read as the page does.
const page = (review: Review) =>
  renderToString(<App page={{ kind: "review", review }} viewer={null} />).replaceAll(
    "<!-- -->",
    ""
  );

describe("review pages", () => {
  let chapter: ReviewChapter;
  let books: ReviewBook[];
  beforeAll(async () => {
    if (!existsSync(DB)) throw new Error(`${DB} is missing: run \`make gsb/db\` first.`);
    ({ chapter, books } = await openReview(DB));
  });

  it("outlines every book's chapters with their verse counts", async () => {
    const db = await sqlite.open({ filename: DB, driver: sqlite3.Database });
    const { verses } = (await db.get<{ verses: number }>(
      "SELECT count(*) AS verses FROM verses v JOIN books b ON b.id = v.book AND b.testament = 'OT'"
    ))!;
    await db.close();
    const all = books.flatMap((b) => b.chapters);
    expect(all.reduce((n, c) => n + c.verses, 0)).toBe(verses);
    const gen = books.find((b) => b.slug === "genesis")!;
    expect(gen.id).toBe("gen");
    expect(gen.chapters).toHaveLength(50);
    expect(gen.chapters[0]).toEqual({ label: "1", verses: 31 });
    expect(books.find((b) => b.id === "esth")!.chapters.map((c) => c.label)).toContain("A");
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
      expect(
        page({
          chapter: study!,
          council: { members: 0, versions: {}, approvals: {}, accepted: {} },
        })
      ).toContain("<h1>");
    }
  }, 300_000);

  it("addresses lettered and ranged verses and lettered chapters", async () => {
    const gen = (await chapter("genesis", "31"))!;
    const html = page({
      chapter: gen,
      verse: "48a",
      council: { members: 2, versions: {}, approvals: {}, accepted: {} },
    });
    expect(html).toContain("Genesis 31:48a");
    expect(html).toContain("The council has 2 members.");
    expect(html).toContain(`href="${SIGN_IN}"`);
    expect(html).not.toContain("<form");
    // The chapter's verses link to their own pages.
    expect(
      page({ chapter: gen, council: { members: 1, versions: {}, approvals: {}, accepted: {} } })
    ).toContain(`href="${reviewHref("genesis", "31", "48a")}"`);

    const exod = (await chapter("exodus", "37"))!;
    expect(exod.items.some((i) => i.kind === "verse" && i.verse === "4-5")).toBe(true);
    expect(reviewHref("exodus", "37", "4-5")).toBe("/review/exodus/37/4-5/");

    const esth = (await chapter("esther", "a"))!;
    expect(esth.label).toBe("A");
    expect(
      page({
        chapter: esth,
        verse: "1",
        council: { members: 0, versions: {}, approvals: {}, accepted: {} },
      })
    ).toContain("Esther, addition A, verse 1");
    expect(reviewHref("esther", "A", "1")).toBe("/review/esther/a/1/");
    expect(reviewHref("genesis", "1", "34,36b")).toBe("/review/genesis/1/34%2C36b/");
  });

  it("shows a chapter printed inside another, linked to its review", async () => {
    const esth = (await chapter("esther", "3"))!;
    const html = page({
      chapter: esth,
      council: { members: 0, versions: {}, approvals: {}, accepted: {} },
    });
    expect(html).toContain("Swete prints");
    expect(html).toContain('href="/review/esther/b/"');
  });

  it("links prev and next across books to their reviews, and back to the text", async () => {
    const gen = (await chapter("genesis", "50"))!;
    expect(gen.next?.href).toBe("/review/exodus/1/");
    expect(gen.prev?.href).toBe("/review/genesis/49/");
    const html = page({
      chapter: gen,
      council: { members: 0, versions: {}, approvals: {}, accepted: {} },
    });
    expect(html).toContain('<a rel="next" href="/review/exodus/1/">');
    expect(html).toContain('<a href="/read/genesis/50/">Read this chapter</a>');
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
      council: { members: 1, versions: {}, approvals: {}, accepted: {}, csrf: "t", view: {} },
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
        approvals: {},
        accepted: {},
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
    expect(
      page({ chapter: gen, council: { members: 2, versions, approvals: {}, accepted: {} } })
    ).toContain("Readable v2");
  });

  it("shows each verse's status, who approves what and the admin's form", async () => {
    const gen = (await chapter("genesis", "1"))!;
    const ref = "gen.1.1";
    const at = "2026-11-30T14:05:00Z";
    const council = {
      members: 3,
      versions: {
        [ref]: [
          { number: 1, text: "one", author: "Anna", at },
          { number: 2, text: "two", author: "Basil", at },
        ],
      },
      approvals: {
        [ref]: [
          { member: "Anna", number: 2 },
          { member: "Basil", number: 1 },
        ],
      },
      accepted: { [ref]: { number: 1, forced: { by: "Anna", reason: "Clement <away>" }, at } },
      roster: ["Anna", "Basil", "Clement"],
    };
    // The chapter: a status on every verse, and where the member's approval stands.
    const chapterPage = page({
      chapter: gen,
      council: { ...council, csrf: "t", you: { name: "Basil", admin: false } },
    });
    expect(chapterPage).toContain("Accepted by an admin: v1 · 1 of 3");
    expect(chapterPage).toContain('<a href="/read/genesis/1/#genesis-1-1">Published on /read/</a>');
    expect(chapterPage).toContain("In review: v2 · 1 of 3");
    expect(chapterPage).toContain("Your approval is on v1, an earlier version");
    expect(chapterPage).toContain("No version yet");

    // The verse, for an admin: the reason, the roster, the buttons and the form.
    const admin = page({
      chapter: gen,
      verse: "1",
      council: { ...council, csrf: "t", view: {}, you: { name: "Anna", admin: true } },
    });
    expect(admin).toContain("v1 was accepted by Anna without full approval");
    expect(admin).toContain("Clement &lt;away&gt;");
    expect(admin).toMatch(/Basil<\/span><span class="yes">Approved v1, an earlier version/);
    expect(admin).toMatch(/Clement<\/span><span>Not yet/);
    expect(admin).toContain("You approved v2");
    expect(admin).toContain('action="/review/genesis/1/1/withdraw#approvals"');
    expect(admin).toContain('action="/review/genesis/1/1/accept#approvals"');
    expect(admin).toContain("Approve v1");
    expect(admin).not.toContain("Approve v2");

    // Signed out: everything to read, no forms that write.
    const out = page({ chapter: gen, verse: "1", council: { ...council, view: {} } });
    expect(out).toContain("approved by Anna");
    expect(out).not.toContain('method="post"');
  });

  it("shows threads on each layer, marks their words and keeps moved ones quoted", async () => {
    const gen = (await chapter("genesis", "1"))!;
    const one = gen.items.find((i) => i.kind === "verse" && i.verse === "1")!;
    if (one.kind !== "verse") throw new Error("Genesis 1:1 is a verse");
    const [w1, w2] = one.words;
    const seg = one.segments.find((s) => s.ns.length > 0)!;
    const at = "2026-11-30T14:05:00Z";
    const versions = {
      [one.ref]: [
        { number: 1, text: "In the beginning God made", author: "Anna", at },
        { number: 2, text: "In the beginning God created", author: "Basil", at },
      ],
    };
    const thread = (id: number, rest: Partial<Thread> & Pick<Thread, "layer">): Thread => ({
      id,
      quote: "",
      by: "Anna",
      at,
      comments: [{ author: "Anna", body: `Comment ${id} <script>`, at }],
      ...rest,
    });
    const threads = {
      [one.ref]: [
        thread(1, { layer: "verse" }),
        thread(2, {
          layer: "greek",
          first: w1!.n,
          last: w2!.n,
          quote: `${w1!.word} ${w2!.word}`,
        }),
        // Started on words since changed: quoted, not attached to whatever is there now.
        thread(3, { layer: "greek", first: w1!.n, last: w1!.n, quote: "λόγος" }),
        thread(4, { layer: "literal", first: seg.ns[0], last: seg.ns.at(-1), quote: seg.text }),
        // On v1, with v2 the newest.
        thread(5, { layer: "readable", version: 1, first: 4, last: 5, quote: "God made" }),
        thread(6, { layer: "readable", version: 2, first: 5, last: 5, quote: "created" }),
        thread(7, {
          layer: "verse",
          resolved: { by: "Basil", at },
        }),
        thread(8, { layer: "readable", version: 2, first: 5, last: 5, quote: "created" }),
      ],
    };
    const council = { members: 2, versions, threads };
    const signedOut = page({ chapter: gen, verse: "1", council: { ...council, view: {} } });
    expect(signedOut).toContain(
      `<a class="w threaded" href="#thread-2" data-threads="2" data-s="${w1!.n}" data-e="${w1!.n}">`
    );
    // The hooks a text selection is read from (council.ts).
    expect(signedOut).toContain('<div class="words" lang="grc" data-layer="greek">');
    expect(signedOut).toContain('<dd data-layer="literal">');
    expect(signedOut).toContain('<dd data-layer="readable" data-version="2">');
    expect(signedOut).not.toContain(`href="#thread-3"`);
    expect(signedOut).toContain(
      "The words have changed since this thread was started. It quotes them as they were."
    );
    expect(signedOut).toContain('<q lang="grc">λόγος</q>');
    expect(signedOut).toContain(
      `<a class="threaded" href="#thread-4" data-threads="4"><span data-s="${seg.ns[0]}" data-e="${seg.ns.at(-1)}">${seg.text}</span></a>`
    );
    // Two threads on one word: the link goes to the list and says how many.
    expect(signedOut).toContain(
      '<a class="threaded" href="#threads" data-threads="6 8"><span data-s="5" data-e="5">created</span><span class="visually-hidden"> (2 threads)</span></a>'
    );
    expect(signedOut).not.toContain('href="#thread-5"');
    expect(signedOut).toContain("On v1; the newest is v2.");
    expect(signedOut).toContain("The readable v1: <q>God made</q>");
    expect(signedOut).toContain("Comment 1 &lt;script&gt;");
    expect(signedOut).toMatch(/<details id="thread-7" class="thread">/);
    expect(signedOut).toContain("Resolved by Basil");
    expect(signedOut).toContain("7 open threads");
    expect(signedOut).not.toContain(`method="post"`);
    expect(signedOut).toContain("to start or reply to a thread");

    // A member: a reply box and a resolve button on each thread, and the
    // two-step form for a new one, here on the Greek.
    const member = page({
      chapter: gen,
      verse: "1",
      council: { ...council, csrf: "t", view: { layer: "greek" } },
    });
    expect(member).toContain('action="/review/genesis/1/1/threads/2/"');
    // Each thread's reply and resolve are told apart by name.
    expect(member).toContain(
      'Resolve this thread<span class="visually-hidden">: The Greek: <q lang="grc">'
    );
    expect(member).toContain(
      'Reply<span class="visually-hidden">: The whole verse, started by Anna</span></button>'
    );
    expect(member).toContain('class="account-form thread-form new-thread"');
    expect(member).toContain("Reopen this thread");
    expect(member).toContain('action="/review/genesis/1/1/threads/"');
    expect(member).toContain('<input type="hidden" name="layer" value="greek"/>');
    expect(member).toContain(`<option value="${w2!.n}">2. ${w2!.word}</option>`);
    // A refused reply comes back with what was typed.
    const refused = page({
      chapter: gen,
      verse: "1",
      council: {
        ...council,
        csrf: "t",
        view: { comment: { thread: 2, body: "<i>", error: "Too long." } },
      },
    });
    expect(refused).toMatch(/<textarea[^>]*aria-invalid="true"[^>]*>&lt;i&gt;<\/textarea>/);
    expect(refused).toContain('id="reply-2-error">Too long.');

    // The chapter: marks link to the verse's page, and the count.
    const html = page({ chapter: gen, council });
    expect(html).toContain('href="/review/genesis/1/1/#thread-2"');
    expect(html).toContain('<a href="/review/genesis/1/1/#threads">7 open threads</a>');
  });

  it("answers null for a chapter that is not there", async () => {
    expect(await chapter("genesis", "51")).toBeNull();
    expect(await chapter("nope", "1")).toBeNull();
  });
});

describe("progress pages", () => {
  const render = (progress: Progress, viewer: Viewer | null) =>
    renderToString(<App page={{ kind: "progress", progress }} viewer={viewer} />).replaceAll(
      "<!-- -->",
      ""
    );
  const tally = { verses: 50, accepted: 10, inReview: 5, threads: 2 };

  it("lists the books with the council's links", () => {
    const hub = { rows: [{ key: "genesis", name: "Genesis", ...tally }] };
    const out = render(hub, null);
    expect(out).toContain(`<a href="/review/genesis/">Genesis</a>`);
    expect(out).toContain(`href="${SIGN_IN}"`);
    expect(out).toContain("10 <span>of 50 verses</span>");
    expect(out).toContain(`<td class="num">35</td>`);
    const admin = render(hub, { name: "a", admin: true });
    expect(admin).not.toContain(SIGN_IN);
    expect(admin).toContain(`href="${ACCOUNT}"`);
    expect(admin).toContain(`href="${MEMBERS}"`);
    expect(admin).toContain(`<a href="${ATTENTION}">Needs attention</a>`);
    expect(render(hub, { name: "m", admin: false })).not.toContain(MEMBERS);
  });

  it("lists a book's chapters under a breadcrumb back to /review/", () => {
    const out = render(
      {
        book: { slug: "esther", english: "Esther" },
        rows: [{ key: "A", name: "A", ...tally }],
      },
      null
    );
    expect(out).toContain(`<a href="/review/">Review</a>`);
    expect(out).toContain(`<a href="/review/esther/a/">Esther, addition A</a>`);
    expect(out).toContain(`style="width:20%"`);
  });
});
