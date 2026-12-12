import { existsSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  assembleConcordance,
  concordanceLetters,
  concordancePages,
  lemmaBookPages,
  letterLinks,
} from "./concordance.js";
import { readReading } from "./reading.js";
import { App } from "./src/App.js";
import { BY_BOOK_OVER, concordanceHref, type LemmaEntry } from "./src/page.js";
import { readStudy } from "./study.js";

const DB = join(import.meta.dirname, "..", "build", "gsb", "gsb.sqlite");

describe("the concordance from the study edition", () => {
  let entries: LemmaEntry[];
  beforeAll(async () => {
    if (!existsSync(DB)) throw new Error(`${DB} is missing: run \`make gsb/db\` first.`);
    const { chapters } = await readReading(DB);
    const study = await readStudy(
      DB,
      chapters.filter((c) => c.title === "Genesis 1" || c.title === "Genesis 2")
    );
    entries = assembleConcordance(study);
  }, 30_000);

  it("gives ποιέω's senses, forms and verses", () => {
    const poieo = entries.find((e) => e.lemma === "ποιέω")!;
    expect(poieo.senses[0]).toMatchObject({ sense: "make", gloss: "make" });
    expect(poieo.senseUses.make).toBeGreaterThan(0);
    expect(poieo.forms.map((f) => f.form)).toContain("ἐποίησεν");
    expect(poieo.books[0].english).toBe("Genesis");
    expect(poieo.books[0].verses[0]).toEqual({
      href: "/study/genesis/1/#genesis-1-1",
      label: "1:1",
    });
    // Each verse once, though ποιέω is in Genesis 1:7 and 2:2 twice.
    const hrefs = poieo.books[0].verses.map((v) => v.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(poieo.uses).toBeGreaterThan(hrefs.length);
  });

  it("keeps homographs apart and lets case-only twins share a page", () => {
    expect(concordanceHref("μήν (II)")).toBe("/concordance/μήν%20(ii)/");
    expect(concordanceHref("Λίβανος")).toBe(concordanceHref("λίβανος"));
    const twin = (lemma: string) => ({ ...entries[0], lemma });
    const pages = concordancePages([twin("Λίβανος"), twin("λίβανος"), twin("μήν (I)")]);
    expect([...pages.values()].map((es) => es.map((e) => e.lemma))).toEqual([
      ["Λίβανος", "λίβανος"],
      ["μήν (I)"],
    ]);
    expect(() => concordancePages([twin("../x")])).toThrow(/can't be a path/);
    expect(() => concordancePages([twin("Ω")])).toThrow(/same page as its letter/);
  });

  it("splits the index into a page per letter, and sends old #letter- links there", () => {
    const byLetter = letterLinks(entries);
    const letters = concordanceLetters(byLetter);
    expect(letters[0]).toMatchObject({ letter: "Α", href: "/concordance/α/" });
    expect(letters.map((l) => l.letter)).toContain("Ω");
    expect(letters.reduce((n, l) => n + l.lemmas, 0)).toBe(entries.length);
    expect(byLetter.get("Α")!.some((l) => l.lemma === "ἀρχή")).toBe(true);

    const index = renderToString(<App page={{ kind: "concordance", letters }} />);
    expect(index).toContain('<a href="/concordance/α/" lang="grc">Α</a>');
    expect(index).not.toContain("ἀρχή");
    // The inline script, run against an old link.
    const script = /<script>(.*?)<\/script>/.exec(index)![1].replaceAll("&quot;", '"');
    const location = { hash: encodeURIComponent("#letter-Α"), replace: vi.fn() };
    new Function("location", script)(location);
    expect(location.replace).toHaveBeenCalledWith("/concordance/α/");

    const alpha = renderToString(
      <App page={{ kind: "letter", letter: "Α", letters, lemmas: byLetter.get("Α")! }} />
    );
    expect(alpha).toContain('<a href="/concordance/ἀρχή/" lang="grc">ἀρχή</a>');
    expect(alpha).toContain('aria-current="page"');
  });

  it("renders a lemma page with every verse linked to the study edition", () => {
    const arche = entries.filter((e) => e.lemma === "ἀρχή");
    const html = renderToString(<App page={{ kind: "lemma", entries: arche }} />);
    expect(html).toContain('<a href="/study/genesis/1/#genesis-1-1">1:1</a>');
    expect(html).toContain('data-audio="a1rxh3.mp3" hidden=""');
    expect(html).not.toContain("/concordance/ἀρχή/genesis/");
    expect(lemmaBookPages(arche).size).toBe(0);
  });

  it("lists the commonest lemmas by book, each book's verses on its own page", () => {
    const o = entries.find((e) => e.lemma === "ὁ")!;
    const verses = o.books[0].verses;
    // ὁ as the whole Old Testament has it: more verses than one page holds.
    const big: LemmaEntry = {
      ...o,
      books: [
        o.books[0],
        { english: "Exodus", slug: "exodus", verses: Array(BY_BOOK_OVER).fill(verses[0]) },
      ],
    };
    const pages = lemmaBookPages([big]);
    expect([...pages.keys()]).toEqual(["/concordance/ὁ/genesis/", "/concordance/ὁ/exodus/"]);

    const lemma = renderToString(<App page={{ kind: "lemma", entries: [big] }} />);
    expect(lemma).toContain('<a href="/concordance/ὁ/genesis/">Genesis</a>');
    expect(lemma).not.toContain(verses[0].href);

    const genesis = renderToString(<App page={pages.get("/concordance/ὁ/genesis/")!} />);
    expect(genesis).toContain(`<a href="${verses[0].href}">1:1</a>`);
    expect(genesis).toContain('<a href="/concordance/ὁ/" lang="grc" class="crumb-parent">ὁ</a>');

    expect(() => lemmaBookPages([big, { ...big, lemma: "Ὁ" }])).toThrow(/two lemmas' page/);
  });
});
