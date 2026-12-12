import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  doneMessage,
  focusTarget,
  insertFootnote,
  pickRange,
  reviewShortcutHref,
  showChosen,
  showVersion,
} from "./src/council.js";
import type { Council, Review, StudyChapter } from "./src/page.js";
import { ReviewPage } from "./src/Review.js";

const here = "/review/genesis/1/1/";
const fields = (f: Record<string, string>) => new URLSearchParams({ _csrf: "t", ...f });

describe("council posts in place", () => {
  it("says what each action did", () => {
    expect(doneMessage(`${here}threads/2/`, fields({ body: "Yes" }))).toBe("Reply posted.");
    expect(doneMessage(`${here}threads/2/`, fields({ resolve: "1" }))).toBe("Thread resolved.");
    expect(doneMessage(`${here}threads/2/`, fields({ resolve: "0" }))).toBe("Thread reopened.");
    expect(doneMessage(`${here}threads/`, fields({ layer: "verse" }))).toBe("Thread started.");
    expect(doneMessage(`${here}approve#approvals`, fields({ number: "3" }))).toBe(
      "You approved v3."
    );
    expect(doneMessage(`${here}withdraw#approvals`, fields({}))).toBe(
      "Your approval is withdrawn."
    );
    expect(doneMessage(`${here}accept#approvals`, fields({ number: "2" }))).toBe("v2 is accepted.");
    // A saved version: the page's own notice says it.
    expect(doneMessage(`${here}#versions`, fields({ text: "In the beginning" }))).toBeNull();
  });

  it("moves focus to what the action touched", () => {
    const before = new Set(["thread-1", "thread-2"]);
    // A new thread is the one that wasn't there before.
    expect(focusTarget(`${here}threads/`, before, ["thread-1", "thread-9", "thread-2"])).toBe(
      "thread-9"
    );
    expect(focusTarget(`${here}threads/2/`, before, [...before])).toBe("thread-2");
    expect(focusTarget(`${here}approve#approvals`, before, [...before])).toBe("approvals");
    expect(focusTarget(`${here}#versions`, before, [...before])).toBe("versions");
    expect(focusTarget(here, before, [...before])).toBeNull();
  });
});

describe("the new-thread form", () => {
  it("shows only the chosen layer's word lists", () => {
    const groups = ["greek", "literal", "readable"].map((layer) => ({
      dataset: { layer },
      hidden: false,
    }));
    const form = (chosen?: string) =>
      ({
        querySelector: () => (chosen ? { value: chosen } : null),
        querySelectorAll: () => groups,
      }) as unknown as HTMLFormElement;
    showChosen(form("literal"));
    expect(groups.map((g) => g.hidden)).toEqual([true, false, true]);
    // The whole verse: none.
    showChosen(form("verse"));
    expect(groups.map((g) => g.hidden)).toEqual([true, true, true]);
  });
});

describe("the readable version in the new-thread form (#170)", () => {
  /** A page of stub parts by selector; replaceWith puts the fresh part in its place. */
  const stubPage = (version: string) => {
    const parts: Record<string, unknown> = {};
    const part = (selector: string, extra: object = {}) => ({
      selector,
      version,
      replaceWith: (fresh: { selector: string }) => (parts[fresh.selector] = fresh),
      ...extra,
    });
    const selects: Record<string, { value: string }> = {
      start_readable: { value: "" },
      end_readable: { value: "" },
    };
    const radio = { checked: false };
    const textarea = { focused: false, focus: () => (textarea.focused = true) };
    const form = {
      querySelector: (s: string) =>
        s.startsWith("input[name=layer]:checked")
          ? radio.checked && { value: "readable" }
          : s.startsWith("input[name=layer]")
            ? radio
            : s === "textarea"
              ? textarea
              : selects[/select\[name=(\w+)\]/.exec(s)?.[1] ?? ""],
      querySelectorAll: () => [],
    };
    parts[".verses"] = part(".verses");
    parts["form.new-thread fieldset.range[data-layer=readable]"] = part(
      "form.new-thread fieldset.range[data-layer=readable]"
    );
    const page = {
      querySelector: (s: string) =>
        s === "form.new-thread"
          ? form
          : s === "form.new-thread input[name=listed]"
            ? { value: (parts[".verses"] as { version: string }).version }
            : parts[s],
    } as unknown as Document;
    return { page, parts, selects, radio, textarea };
  };

  it("shows the chosen version above and in the word lists", async () => {
    const { page, parts } = stubPage("2");
    const asked: string[] = [];
    const load = async (v: string) => {
      asked.push(v);
      return stubPage(v).page;
    };
    expect(await showVersion(page, "1", load)).toBe(true);
    expect(asked).toEqual(["1"]);
    expect(Object.values(parts).map((p) => (p as { version: string }).version)).toEqual(["1", "1"]);
  });

  it("selecting words in another version lists that version's words first", async () => {
    const { page, parts, selects, radio, textarea } = stubPage("2");
    const asked: string[] = [];
    const load = async (v: string) => {
      asked.push(v);
      return stubPage(v).page;
    };
    const picked = { layer: "readable", start: "4", end: "5", quote: "God made" };
    expect(await pickRange(page, { ...picked, version: "1" }, load)).toBe(true);
    expect(asked).toEqual(["1"]);
    expect((parts[".verses"] as { version: string }).version).toBe("1");
    expect([radio.checked, selects.start_readable!.value, selects.end_readable!.value]).toEqual([
      true,
      "4",
      "5",
    ]);
    expect(textarea.focused).toBe(true);
    // The version already listed: nothing to load.
    expect(await pickRange(page, { ...picked, version: "1" }, load)).toBe(true);
    expect(asked).toEqual(["1"]);
  });
});

describe("the Footnote button (#259)", () => {
  it("wraps the selection, the cursor in the note", () => {
    const next = insertFootnote("And Moyses said", 4, 10);
    expect(next.value).toBe("And [Moyses]() said");
    expect(next.start).toBe(next.end);
    expect(next.value.slice(0, next.start)).toBe("And [Moyses](");
  });

  it("leaves spaces at the selection's ends outside the brackets", () => {
    expect(insertFootnote("And Moyses said", 3, 11).value).toBe("And [Moyses]() said");
  });

  it("with nothing selected inserts [translation](footnote), translation selected", () => {
    const next = insertFootnote("And said", 4, 4);
    expect(next.value).toBe("And [translation](footnote)said");
    expect(next.value.slice(next.start, next.end)).toBe("translation");
    // A selection of spaces alone is nothing selected.
    expect(insertFootnote("a  b", 1, 3).value).toBe("a[translation](footnote)b");
  });
});

describe("review shortcuts", () => {
  it("resolves prev, next, and next-needy hrefs from the review element", () => {
    const stub = {
      querySelector: (sel: string) => {
        if (sel === 'a[rel="prev"]') return { getAttribute: () => "/review/genesis/1/1/" };
        if (sel === 'a[rel="next"]') return { getAttribute: () => "/review/genesis/1/3/" };
        if (sel === "[data-next-needs-you]")
          return { dataset: { nextNeedsYou: "/review/genesis/1/5/" } };
        return null;
      },
    } as unknown as Element;
    expect(reviewShortcutHref(stub, "p")).toBe("/review/genesis/1/1/");
    expect(reviewShortcutHref(stub, "n")).toBe("/review/genesis/1/3/");
    expect(reviewShortcutHref(stub, "j")).toBe("/review/genesis/1/5/");
    expect(reviewShortcutHref(stub, "x")).toBeNull();
  });
});

describe("ReviewPage SSR contracts", () => {
  const chapter: StudyChapter = {
    book: { slug: "genesis", href: "/read/genesis/", english: "Genesis" },
    label: "1",
    title: "Genesis 1",
    readHref: "/read/genesis/1/",
    prev: null,
    next: null,
    lemmas: {},
    parses: {},
    items: [
      {
        kind: "verse",
        ref: "gen.1.1",
        anchor: "genesis-1-1",
        verse: "1",
        english: "In the beginning God made",
        readable: null,
        draft: false,
        words: [
          { n: 1, word: "ἐν", gloss: "In" },
          { n: 2, word: "ἀρχῇ", gloss: "the beginning" },
          { n: 3, word: "ἐποίησεν", gloss: "made" },
          { n: 4, word: "ὁ", gloss: "" },
          { n: 5, word: "θεός", gloss: "God" },
        ],
        segments: [
          { text: "In the beginning", ns: [1, 2] },
          { text: "God", ns: [4, 5] },
          { text: "made", ns: [3] },
        ],
      },
    ],
  };

  const render = (review: Review) =>
    renderToString(createElement(ReviewPage, { review })).replaceAll("<!-- -->", "");

  it("never nests FootnoteMark <a> inside ThreadLink <a>", () => {
    const at = "2026-11-30T14:05:00Z";
    const council: Council = {
      members: 2,
      versions: {
        "gen.1.1": [
          {
            number: 1,
            text: "In the beginning [God](θεός) made",
            author: "Anna",
            at,
            aligned: true,
          },
        ],
      },
      threads: {
        "gen.1.1": [
          {
            id: 10,
            layer: "readable",
            version: 1,
            first: 3,
            last: 5,
            quote: "beginning God made",
            by: "Anna",
            at,
            comments: [{ author: "Anna", body: "Check", at }],
          },
        ],
      },
      approvals: {},
      accepted: {},
      view: {},
    };
    const html = render({ chapter, verse: "1", council });
    // FootnoteMark must sit right after </ThreadLink>, never inside <a>...</a>.
    expect(html).not.toMatch(/<a\b[^>]*>(?:(?!<\/a>).)*<a\b/);
    expect(html).toContain(
      '<a class="threaded" href="#thread-10" data-threads="10"><span data-s="3" data-e="3">beginning</span> <span data-s="4" data-e="4">God</span></a><sup class="fn-mark"><a href="#genesis-1-1-fn-a" id="genesis-1-1-fn-a-ref">'
    );
    expect(html).toContain(
      ' <a class="threaded" href="#thread-10" data-threads="10"><span data-s="5" data-e="5">made</span></a>'
    );
  });

  it("renders review tabs, disclosures, cross-links, ARIA fixes, and button hierarchy", () => {
    const at = "2026-11-30T14:05:00Z";
    const baseCouncil: Council = {
      members: 2,
      versions: {
        "gen.1.1": [
          {
            number: 1,
            text: "In the beginning God made",
            author: "Anna",
            at,
            aligned: true,
            groups: [{ greek: [1, 2, 3, 4, 5], readable: [1, 2, 3, 4, 5] }],
          },
        ],
      },
      threads: {
        "gen.1.1": [
          {
            id: 1,
            layer: "greek",
            first: 1,
            last: 1,
            quote: "ἐν",
            by: "Anna",
            at,
            comments: [{ author: "Anna", body: "Hi", at }],
          },
        ],
      },
      approvals: {},
      accepted: {},
      roster: ["Anna", "Basil"],
      csrf: "tok",
      you: { name: "Basil", admin: true },
      view: { refused: { error: "Need reason.", number: 1, reason: "" } },
    };

    const verseHtml = render({ chapter, verse: "1", council: baseCouncil });
    // Cross-links to /read/ and /study/
    expect(verseHtml).toContain('<a href="/read/genesis/1/#genesis-1-1">Read</a>');
    expect(verseHtml).toContain('<a href="/study/genesis/1/#genesis-1-1">Study</a>');
    // GreekWord: lang="en" on hidden thread count, no static aria-controls
    expect(verseHtml).toContain('<span class="visually-hidden" lang="en"> (1 thread)</span>');
    expect(verseHtml).not.toContain('aria-controls="genesis-1-1-details"');
    // #reason has aria-invalid when refused
    expect(verseHtml).toMatch(/<textarea[^>]*id="reason"[^>]*aria-invalid="true"/);
    // Review guide & mobile tabs & section data-tab markers
    expect(verseHtml).toContain('<details class="review-guide"><summary>Review guide</summary>');
    expect(verseHtml).toContain(
      '<nav class="review-tabs" aria-label="Verse sections" data-review-tabs="">'
    );
    expect(verseHtml).toContain('data-tab-target="write"');
    expect(verseHtml).toContain("Threads (1)");
    expect(verseHtml).toContain("Versions (1)");
    expect(verseHtml).toContain('data-tab="threads"');
    expect(verseHtml).toContain('data-tab="write"');
    expect(verseHtml).toContain('data-tab="versions"');
    expect(verseHtml).toContain('data-tab="approvals"');
    // Disclosures on open thread reply and Start a thread
    expect(verseHtml).toContain('<details class="reply-disclosure"><summary class="text-button">');
    expect(verseHtml).toContain(
      '<details class="panel new-thread-panel thread-disclosure" id="new-thread-disclosure"><summary class="button" id="new-thread">Start a thread</summary>'
    );
    // Add footnote button & hint
    expect(verseHtml).toContain("Add footnote");
    expect(verseHtml).toContain("choose Add footnote");
    // Primary buttons on single-verse page: Approve v1, Save as v2, Save alignment as v2
    expect(verseHtml).toContain('<button type="submit" class="button primary">Approve v1</button>');
    expect(verseHtml).toContain('<button type="submit" class="button primary">Save as v2</button>');
    expect(verseHtml).toContain(
      '<button type="submit" class="button primary">Save alignment as v2</button>'
    );
    // Align sticky bar and whole-verse confirmation
    expect(verseHtml).toContain('<div class="acts align-sticky-bar">');
    expect(verseHtml).toContain(
      'data-confirm="Replace all existing alignment groups with one whole-verse group?"'
    );

    // Signed-out verse: empty threads copy does not tell visitor to start one
    const signedOutVerse = render({
      chapter,
      verse: "1",
      council: { members: 2, versions: {}, threads: {}, approvals: {}, accepted: {}, view: {} },
    });
    expect(signedOutVerse).toContain("No open threads yet.");
    expect(signedOutVerse).not.toContain("Start one on the whole verse");

    // Chapter view: signed-in Approve is demoted to .button; signed-out has clear Open link
    const chapterSignedIn = render({ chapter, council: baseCouncil });
    expect(chapterSignedIn).not.toContain('class="button primary"');
    expect(chapterSignedIn).toContain(
      '<button type="submit" class="button">Approve v1<span class="visually-hidden"> of verse 1</span></button>'
    );
    const chapterSignedOut = render({
      chapter,
      council: { members: 2, versions: {}, threads: {}, approvals: {}, accepted: {} },
    });
    expect(chapterSignedOut).toContain(
      '<a class="open-verse" href="/review/genesis/1/1/">Open<span class="visually-hidden"> verse 1</span></a>'
    );
  });
});
