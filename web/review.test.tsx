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
      "SELECT count(*) AS verses FROM verses v JOIN books b ON b.id = v.book AND b.testament = 'OT' WHERE v.greek <> ''"
    ))!;
    await db.close();
    const all = books.flatMap((b) => b.chapters);
    expect(all.reduce((n, c) => n + c.verses, 0)).toBe(verses);
    const gen = books.find((b) => b.slug === "genesis")!;
    expect(gen.id).toBe("gen");
    expect(gen.chapters).toHaveLength(50);
    expect(gen.chapters[0]).toEqual({ label: "1", verses: 31 });
    expect(books.find((b) => b.id === "esth")!.chapters).toHaveLength(10);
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

  it("shows a verse our text does not have, with nothing to write or approve (#452)", async () => {
    const job36 = (await chapter("job", "36"))!;
    const council = {
      members: 2,
      versions: {},
      approvals: {},
      accepted: {},
      csrf: "t",
      you: { name: "Ann", admin: false },
    } as unknown as Review["council"];
    const one = page({ chapter: job36, verse: "7", council });
    expect(one).toContain("Our text does not have this verse.");
    expect(one).not.toContain("<textarea");
    expect(one).not.toContain("No version yet</span>");
    // The verses it has still have their forms, and only they are counted.
    expect(page({ chapter: job36, verse: "12", council })).toContain("<textarea");
    const ours = job36.items.filter((i) => i.kind === "verse" && i.words.length > 0).length;
    expect(page({ chapter: job36, council })).toContain(`${ours} verses: ${ours} without`);
    expect(books.find((b) => b.id === "job")!.chapters[35]).toEqual({ label: "36", verses: ours });
  });

  it("addresses lettered and ranged verses", async () => {
    const gen = (await chapter("genesis", "31"))!;
    const html = page({
      chapter: gen,
      verse: "48a",
      council: { members: 2, versions: {}, approvals: {}, accepted: {} },
    });
    expect(html).toContain("Genesis 31:48a");
    expect(html).toMatch(/Verse \d+ of \d+ · <a rel="prev"/);
    expect(html).toContain(`href="${SIGN_IN}"`);
    expect(html).not.toContain("<form");
    // The chapter's verses link to their own pages.
    expect(
      page({ chapter: gen, council: { members: 1, versions: {}, approvals: {}, accepted: {} } })
    ).toContain(`href="${reviewHref("genesis", "31", "48a")}"`);

    const exod = (await chapter("exodus", "37"))!;
    expect(exod.items.some((i) => i.kind === "verse" && i.verse === "4-5")).toBe(true);
    expect(reviewHref("exodus", "37", "4-5")).toBe("/review/exodus/37/4-5/");

    const esth = (await chapter("esther", "4"))!;
    expect(
      page({
        chapter: esth,
        verse: "17aa",
        council: { members: 0, versions: {}, approvals: {}, accepted: {} },
      })
    ).toContain("Esther 4:17aa");
    expect(reviewHref("esther", "4", "17aa")).toBe("/review/esther/4/17aa/");
    expect(reviewHref("genesis", "1", "34,36b")).toBe("/review/genesis/1/34%2C36b/");
  });

  it("shows a chapter printed inside another, linked to its review", async () => {
    const jer = (await chapter("jeremiah", "25"))!;
    const html = page({
      chapter: jer,
      council: { members: 0, versions: {}, approvals: {}, accepted: {} },
    });
    expect(html).toContain("Swete prints");
    expect(html).toContain('href="/review/jeremiah/49/"');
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
    expect(html).toContain('<a href="/read/genesis/50/">Read</a>');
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
    expect(fresh).toContain("Save as v1");
    // Swete's notes on the verse (#217): Genesis 1:1 is A's text, B lacking.
    expect(fresh).toContain('<details class="witnesses">');
    expect(fresh).toContain("Swete prints A and compares D and E here.");

    const versions = {
      [ref]: [
        {
          number: 1,
          text: "In the beginning God made",
          author: "Anna",
          at: "2026-11-30T14:05:00Z",
          aligned: true,
        },
        {
          number: 2,
          text: "In the beginning God created <b>",
          author: "Basil",
          at: "2026-11-30T15:00:00Z",
          aligned: true,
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
    // Every version's text in the list, newest first, the one shown marked.
    expect(html).toMatch(
      /<li><span class="v">v2<\/span><div><p class="version-text"><q>In the beginning God created &lt;b&gt;<\/q>/
    );
    expect(html).toContain('<li class="current"><span class="v">v1</span>');
    expect(html).toContain("Anna · <time");
    expect(html).toContain("Nov 30, 2026</time>");
    expect(html).toContain("November 30, 2026 at 2:05 PM UTC");
    // ?v=1: the readable layer shows v1, and the switcher says so.
    expect(html).toContain("<dt>Readable v1</dt>");
    expect(html).toContain('data-layer="readable" data-version="1"');
    expect(html).toContain(
      '<a href="/review/genesis/1/1/?v=1#genesis-1-1" aria-current="true">v1</a>'
    );
    expect(html).toContain(
      '<a href="/review/genesis/1/1/#genesis-1-1">v2<span class="visually-hidden"> (newest)</span></a>'
    );
    expect(html).toContain("An earlier version. The newest is v2.");
    expect(html).toContain('<a href="/review/genesis/1/1/?v=2#genesis-1-1">Show v2 above</a>');
    expect(html).toContain('<h3 id="compare">Changes from v1 to v2</h3>');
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

  it("shows a version's footnotes as markers and notes, with the Footnote button (#259)", async () => {
    const gen = (await chapter("genesis", "1"))!;
    const versions = {
      "gen.1.1": [
        {
          number: 1,
          text: "In the beginning [God](θεός) made [the sky](a note) and the earth",
          author: "Anna",
          at: "2026-11-30T14:05:00Z",
          aligned: true,
        },
      ],
    };
    const html = page({
      chapter: gen,
      verse: "1",
      council: { members: 1, versions, approvals: {}, accepted: {}, csrf: "t", view: {} },
    });
    // The readable layer: the words, each footnote's marker after its last word, no markup.
    expect(html).toContain(
      '<span data-s="4" data-e="4">God</span><sup class="fn-mark"><a href="#genesis-1-1-fn-a" id="genesis-1-1-fn-a-ref"><span class="visually-hidden">Footnote </span>a</a></sup>'
    );
    expect(html).toContain(
      '<span data-s="7" data-e="7">sky</span><sup class="fn-mark"><a href="#genesis-1-1-fn-b"'
    );
    expect(html).toContain('<ol class="footnotes" aria-label="Footnotes to verse 1">');
    expect(html).toContain(
      '<li id="genesis-1-1-fn-b"><a href="#genesis-1-1-fn-b-ref" class="fn-back"><span class="visually-hidden">Back to footnote </span>b</a> <span class="fn-words">the sky</span>: a note</li>'
    );
    // The version list too, with its own ids.
    expect(html).toContain('<a href="#genesis-1-1-v1-fn-a" id="genesis-1-1-v1-fn-a-ref">');
    expect(html).toContain("<q>In the beginning God<sup");
    // The text box keeps the markup, to edit.
    expect(html).toMatch(/<textarea[^>]*>In the beginning \[God\]\(θεός\)/);
    // The editor: the Add footnote button names the text box, its hint says how.
    expect(html).toMatch(
      /<button type="button" class="text-button" data-footnote="text"[^>]*>Add footnote</
    );
    expect(html).toContain('aria-describedby="text-hint footnote-hint"');
  });

  it("shows each verse's status, who approves what and the admin's form", async () => {
    const gen = (await chapter("genesis", "1"))!;
    const ref = "gen.1.1";
    const at = "2026-11-30T14:05:00Z";
    const council = {
      members: 3,
      versions: {
        [ref]: [
          { number: 1, text: "one", author: "Anna", at, aligned: true },
          { number: 2, text: "two", author: "Basil", at, aligned: true },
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
    // The chapter: a status on every verse, where the member's approval
    // stands, and one primary action: here, approving v2 of verse 1.
    const chapterPage = page({
      chapter: gen,
      council: { ...council, csrf: "t", you: { name: "Basil", admin: false } },
    });
    expect(chapterPage).toContain('<span class="chip">In review · 1 of 3 approvals</span>');
    expect(chapterPage).toContain("v1 is accepted");
    expect(chapterPage).toContain('<span class="you">Your approval is on v1</span>');
    expect(chapterPage).toContain('<span class="chip none">No version yet</span>');
    expect(chapterPage).toContain('class="verse needs" id="genesis-1-1"');
    expect(chapterPage).toContain("1 verse is waiting for your approval.");
    expect(chapterPage).toContain('<a href="#genesis-1-1">Go to verse 1</a>');
    expect(chapterPage).toContain('action="/review/genesis/1/1/approve#genesis-1-1"');
    expect(chapterPage).toContain('<input type="hidden" name="back" value="genesis-1-1"/>');
    expect(chapterPage).not.toContain('class="button primary"');
    expect(chapterPage).toContain(
      '<button type="submit" class="button">Approve v2<span class="visually-hidden"> of verse 1</span></button>'
    );
    expect(chapterPage).toContain(
      '<a class="button" href="/review/genesis/1/2/#write">Write the first version<span class="visually-hidden"> of verse 2</span></a>'
    );
    expect(chapterPage).toContain(
      '<a class="text-button" href="/review/genesis/1/1/#write">Revise'
    );
    expect(chapterPage).not.toContain("Withdraw");

    // Accepted, by the council or by an admin: no primary action, a note.
    const settled = (forced: { by: string; reason: string } | null) =>
      page({
        chapter: gen,
        council: {
          ...council,
          approvals: { [ref]: [{ member: "Basil", number: 2 }] },
          accepted: { [ref]: { number: 2, forced, at } },
          csrf: "t",
          you: { name: "Basil", admin: false },
        },
      });
    const unanimous = settled(null);
    expect(unanimous).toContain(
      '<span class="chip accepted"><span aria-hidden="true">✓ </span>Accepted · 1 of 3 approvals</span>'
    );
    expect(unanimous).toContain('<span class="you">You approved v2</span>');
    expect(unanimous).not.toContain("button primary");
    expect(unanimous).toContain("Nothing in this chapter is waiting for your approval.");
    expect(settled({ by: "Anna", reason: "r" })).toContain(
      '<span class="chip forced">Accepted by an admin · 1 of 3 approvals</span>'
    );

    // Signed out: no buttons, one quiet way to sign in.
    const outChapter = page({ chapter: gen, council });
    expect(outChapter).not.toContain("<form");
    expect(outChapter).not.toContain("#write");
    expect(outChapter).toContain(">Council members sign in</a>");

    // The verse, for a member it waits on: the next step by the status, once,
    // and the next verse that needs them.
    const basil = page({
      chapter: gen,
      verse: "1",
      council: {
        ...council,
        csrf: "t",
        view: {},
        you: { name: "Basil", admin: false },
        next: { title: "Genesis 1:5", href: "/review/genesis/1/5/" },
      },
    });
    expect(basil).toContain('<span class="you">Your approval is on v1</span>');
    expect(basil).toContain('action="/review/genesis/1/1/approve#approvals"');
    expect(basil.match(/>Approve v2</g)).toHaveLength(1);
    expect(basil).toContain('<button type="submit" class="button primary">Approve v2</button>');
    expect(basil).toContain('<button type="submit" class="button primary">Save as v3</button>');
    expect(basil).toContain(
      '<button type="submit" class="button primary">Save alignment as v3</button>'
    );
    expect(basil).toContain(
      '<a href="/review/genesis/1/5/">Next verse that needs you: Genesis 1:5</a>'
    );
    expect(basil).toContain('<a rel="next" href="/review/genesis/1/2/">Next verse</a>');
    // Showing v1: the approve of v2 moves to v2's own row, by its text.
    const older = page({
      chapter: gen,
      verse: "1",
      council: { ...council, csrf: "t", view: { open: 1 }, you: { name: "Basil", admin: false } },
    });
    expect(older).not.toContain('<button type="submit" class="button primary">Approve v2</button>');
    // The next verse is the one that needs you: one link says both.
    const merged = page({
      chapter: gen,
      verse: "1",
      council: {
        ...council,
        view: {},
        csrf: "t",
        you: { name: "Basil", admin: false },
        next: { title: "Genesis 1:2", href: "/review/genesis/1/2/" },
      },
    });
    expect(merged).toContain(
      '<a rel="next" href="/review/genesis/1/2/">Next verse (needs you)</a>'
    );
    expect(merged).not.toContain("Next verse that needs you");
    expect(older.match(/>Approve v2</g)).toHaveLength(1);
    expect(basil).toContain(
      '<h1>Genesis 1:1</h1><span class="chip">In review · 1 of 3 approvals</span>'
    );

    // The verse, for an admin: the reason, the roster, the buttons and the form.
    const admin = page({
      chapter: gen,
      verse: "1",
      council: { ...council, csrf: "t", view: {}, you: { name: "Anna", admin: true } },
    });
    expect(admin).toContain("v1 was accepted by Anna without full approval");
    expect(admin).toContain("Clement &lt;away&gt;");
    expect(admin).toMatch(/Basil<\/span><span>Approved v1, an earlier version/);
    expect(admin).toMatch(/Clement<\/span><span>Not yet/);
    expect(admin).toContain("You approved v2");
    expect(admin).toContain('action="/review/genesis/1/1/withdraw#approvals"');
    expect(admin).toContain('action="/review/genesis/1/1/accept#approvals"');
    expect(admin).toContain(">Approve v1<");
    expect(admin).toContain("<legend>Admin: accept without full approval</legend>");
    expect(admin).not.toContain("Approve v2");

    // Signed out: everything to read, no forms that write.
    const out = page({ chapter: gen, verse: "1", council: { ...council, view: {} } });
    expect(out).toContain("approved by Anna");
    expect(out).not.toContain('method="post"');
    expect(out).not.toContain("Next verse that needs you");
    expect(out).toContain("to comment, write and approve.");
  });

  it("shows a version's alignment, its editor, and approval waiting on it (#200)", async () => {
    const gen = (await chapter("genesis", "1"))!;
    const ref = "gen.1.1";
    const at = "2026-11-30T14:05:00Z";
    const verse = gen.items.find((i) => i.kind === "verse" && i.ref === ref)!;
    const greek = verse.kind === "verse" ? verse.words.map((w) => w.n) : [];
    const council = (v2: {
      aligned: boolean;
      groups?: { greek: number[]; readable: number[] }[];
    }) => ({
      members: 2,
      versions: {
        [ref]: [
          { number: 1, text: "In the beginning", author: "Anna", at, aligned: false },
          { number: 2, text: "In the beginning", author: "Basil", at, ...v2 },
        ],
      },
      approvals: {},
      accepted: {},
      roster: ["Anna", "Basil"],
      csrf: "t",
      you: { name: "Anna", admin: true },
      view: {},
    });
    // v2 aligns only ἐν ἀρχῇ to "In beginning": the rest is left.
    const partial = page({
      chapter: gen,
      verse: "1",
      council: council({
        aligned: false,
        groups: [{ greek: greek.slice(0, 2), readable: [1, 3] }],
      }),
    });
    expect(partial).toContain('<h2 id="align">Alignment <span class="count">v2</span></h2>');
    expect(partial).toContain(`${greek.length - 2} Greek words and 1 English word are left.`);
    expect(partial).toContain(
      `Align every word before approving: ${greek.length - 2} Greek words and 1 English word are left.`
    );
    expect(partial).toMatch(
      /<button type="button" class="button" aria-disabled="true" aria-describedby="status-blocked">Approve v2<\/button>/
    );
    expect(partial).not.toContain('action="/review/genesis/1/1/approve');
    expect(partial).toContain('action="/review/genesis/1/1/align#align"');
    expect(partial).toContain(
      `<span lang="grc">${
        verse.kind === "verse" &&
        verse.words
          .slice(0, 2)
          .map((w) => w.word)
          .join(" ")
      }</span>`
    );
    expect(partial).toContain("Save alignment as v3");
    expect(partial).toContain('<span class="visually-hidden">, not aligned</span>');
    expect(partial).toContain("Align v1 to approve it");
    // No aligned version: the admin can't force one.
    expect(partial).toContain("once its alignment is complete");
    expect(partial).not.toContain("Accept without full approval</button>");

    const whole = page({
      chapter: gen,
      verse: "1",
      council: council({ aligned: true, groups: [{ greek, readable: [1, 2, 3] }] }),
    });
    expect(whole).toContain("Every word is aligned.");
    expect(whole).toContain('action="/review/genesis/1/1/approve#approvals"');
    expect(whole).not.toContain('aria-disabled="true"');
    expect(whole).toContain('required="" disabled="" name="number" value="1"');
    expect(whole).toContain("v1 (not aligned)");

    // Signed out: the groups, no editor.
    const reader = page({
      chapter: gen,
      verse: "1",
      council: {
        ...council({ aligned: true, groups: [{ greek, readable: [1, 2, 3] }] }),
        csrf: undefined,
        you: undefined,
      },
    });
    expect(reader).toContain('<ol class="align-groups">');
    expect(reader).not.toContain("align-form");

    // The chapter: the next step is aligning.
    const chapterPage = page({
      chapter: gen,
      council: council({ aligned: false }),
    });
    expect(chapterPage).toContain(
      '<a class="button" href="/review/genesis/1/1/#align">Align v2<span class="visually-hidden"> of verse 1</span></a>'
    );
  });

  it("shows earlier renderings from accepted verses, linked (#201)", async () => {
    const gen = (await chapter("genesis", "1"))!;
    const council = { members: 1, versions: {}, approvals: {}, accepted: {}, view: {} };
    const none = page({ chapter: gen, verse: "3", council: { ...council, precedents: [] } });
    expect(none).toContain("None yet: no accepted, aligned verse shares this verse’s Greek.");
    const html = page({
      chapter: gen,
      verse: "3",
      council: {
        ...council,
        precedents: [
          {
            start: 0,
            end: 1,
            ns: [1, 2],
            greek: "καὶ εἶπεν",
            renderings: [
              {
                english: "And said",
                uses: 7,
                exact: false,
                sources: [{ ref: "gen.1.6", title: "Genesis 1:6", href: "/review/genesis/1/6/" }],
              },
            ],
          },
        ],
      },
    });
    expect(html).toContain(
      '<h2 id="renderings">Earlier renderings<span class="count"> 1</span></h2>'
    );
    expect(html).toContain('<span lang="grc" class="greek">καὶ εἶπεν</span>');
    expect(html).toContain(
      '<q>And said</q> · 7 verses · another form: <a href="/review/genesis/1/6/">Genesis 1:6</a> and 6 more'
    );
  });

  it("offers a suggested version with its pieces' sources, and a way to start from it (#202)", async () => {
    const gen = (await chapter("genesis", "1"))!;
    const suggestion = {
      text: "And God said",
      groups: [{ greek: [1], readable: [1] }],
      pieces: [
        {
          text: "And God",
          ns: [1, 3],
          source: { ref: "gen.1.6", title: "Genesis 1:6", href: "/review/genesis/1/6/" },
        },
        { text: "said", ns: [2], source: null },
      ],
    };
    const council = { members: 1, versions: {}, approvals: {}, accepted: {}, view: {} };
    const reader = page({ chapter: gen, verse: "3", council: { ...council, suggestion } });
    expect(reader).toContain('<h2 id="suggested">A suggested version</h2>');
    expect(reader).toContain('<q>And God</q> · <a href="/review/genesis/1/6/">Genesis 1:6</a>');
    expect(reader).toContain("<q>said</q> · literal");
    expect(reader).not.toContain("Start a version from this");
    const member = page({
      chapter: gen,
      verse: "3",
      council: { ...council, suggestion, csrf: "t", you: { name: "Anna", admin: false } },
    });
    expect(member).toContain("Start a version from this");
    expect(member).toContain('name="prefill" value=""');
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
        { number: 1, text: "In the beginning God made", author: "Anna", at, aligned: true },
        { number: 2, text: "In the beginning God created", author: "Basil", at, aligned: true },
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
    // A Greek word opens its details (ReviewWords.tsx, #275), which link to its threads.
    expect(signedOut).toContain(
      `<span class="w threaded" role="button" tabindex="0" aria-expanded="false" data-s="${w1!.n}" data-e="${w1!.n}" data-threads="2" data-href="#thread-2">`
    );
    expect(signedOut).toContain(`<span class="visually-hidden" lang="en"> (1 thread)</span>`);
    expect(signedOut).toContain(
      `<span class="w" role="button" tabindex="-1" aria-expanded="false" data-s="${one.words[2]!.n}" data-e="${one.words[2]!.n}">`
    );
    expect(signedOut).toContain(`data-words="/study/genesis/1/chapter.json"`);
    // The hooks a text selection is read from (council.ts).
    expect(signedOut).toContain('<div class="words" lang="grc" data-layer="greek">');
    expect(signedOut).toContain('<dd class="literal" data-layer="literal">');
    expect(signedOut).toContain('<dd class="readable" data-layer="readable" data-version="2">');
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
    expect(signedOut).toContain('<span class="count"> 7 open threads, 1 resolved</span>');
    expect(signedOut).not.toContain(`method="post"`);
    expect(signedOut).not.toContain("Start a thread");

    // A member: a reply box and a resolve button on each thread, and the
    // one-step form for a new one, here on the Greek (?layer=greek).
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
    // #168: one form, no "Choose layer"; the layer is a radio, and every word
    // layer has its own lists under its name.
    expect(member).not.toContain("Choose layer");
    expect(member).not.toContain('method="get" action="/review/genesis/1/1/#new-thread"');
    expect(member).toContain("<legend>On</legend>");
    expect(member).toContain('<input type="radio" name="layer" checked="" value="greek"/> Greek');
    expect(member).toContain('<input type="radio" name="layer" value="verse"/> Whole verse');
    expect(member).toContain(
      '<input type="radio" name="layer" value="readable"/> Readable</label>'
    );
    for (const l of ["greek", "literal", "readable"]) {
      expect(member).toContain(`<fieldset class="range" data-layer="${l}">`);
      expect(member).toContain(`<label for="thread-start-${l}">From word</label>`);
      expect(member).toContain(`<select id="thread-end-${l}" name="end_${l}"`);
    }
    expect(member).toContain(`<option value="${w2!.n}">2. ${w2!.word}</option>`);
    // #170: the readable lists are the shown version's, and any version can be chosen.
    expect(member).toContain("<legend>Readable v2 words</legend>");
    expect(member).toContain('<input type="hidden" name="listed" value="2"/>');
    expect(member).toContain(
      '<label for="thread-version">Version</label><select id="thread-version" name="version"><option value="1">v1</option><option value="2" selected="">v2 (newest)</option></select>'
    );
    expect(member).toMatch(/name="end_readable"[^>]*>(?:(?!<\/select>).)*5\. created</);
    // ?v=1: v1's words, v1 chosen.
    const older = page({
      chapter: gen,
      verse: "1",
      council: { ...council, csrf: "t", view: { open: 1 } },
    });
    expect(older).toContain("<legend>Readable v1 words</legend>");
    expect(older).toContain('<input type="hidden" name="listed" value="1"/>');
    expect(older).toContain('<option value="1" selected="">v1</option>');
    expect(older).toMatch(/name="end_readable"[^>]*>(?:(?!<\/select>).)*5\. made</);
    // Without ?layer=, the whole verse; a refused thread keeps its layer and words.
    const plain = page({ chapter: gen, verse: "1", council: { ...council, csrf: "t", view: {} } });
    expect(plain).toContain('<input type="radio" name="layer" checked="" value="verse"/>');
    const again = page({
      chapter: gen,
      verse: "1",
      council: {
        ...council,
        csrf: "t",
        view: {
          layer: "literal",
          comment: {
            layer: "literal",
            start: seg.ns[0],
            end: seg.ns.at(-1),
            body: "Hm",
            error: "Choose.",
          },
        },
      },
    });
    expect(again).toContain('<input type="radio" name="layer" checked="" value="literal"/>');
    expect(again).toMatch(
      new RegExp(
        `name="start_literal"[^>]*>(?:(?!</select>).)*<option value="${seg.ns[0]}" selected=""`
      )
    );
    expect(again).toContain('id="thread-error">Choose.');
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
    expect(html).toContain(
      '<a href="/review/genesis/1/1/#threads">7 open threads, 1 resolved<span class="visually-hidden"> of verse 1</span></a>'
    );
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
    expect(out).toContain(`<td class="num" data-label="No version yet">35</td>`);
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
        rows: [{ key: "4", name: "4", ...tally }],
      },
      null
    );
    expect(out).toContain(`<a href="/review/">Review</a>`);
    expect(out).toContain(`<a href="/review/esther/4/">Esther 4</a>`);
    expect(out).toContain(`style="width:20%"`);
  });
});
