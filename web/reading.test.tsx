import { existsSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { readReading } from "./reading.js";
import { App } from "./src/App.js";

const DB = join(import.meta.dirname, "..", "build", "gsb", "gsb.sqlite");

describe("the reading text from the database", () => {
  let reading: Awaited<ReturnType<typeof readReading>>;
  beforeAll(async () => {
    if (!existsSync(DB)) throw new Error(`${DB} is missing: run \`make gsb/db\` first.`);
    reading = await readReading(DB);
  });

  it("renders Genesis 1's verses, with no draft readable English and no controls (#161)", () => {
    const chapter = reading.chapters.find((c) => c.title === "Genesis 1")!;
    // Genesis 1's readable layer is a draft: the public pages never show it.
    expect(chapter.items.every((i) => i.kind !== "verse" || i.readable === null)).toBe(true);
    const html = renderToString(<App page={{ kind: "chapter", chapter }} />).replace(
      /<!-- -->/g,
      ""
    );
    for (let v = 1; v <= 31; v++) expect(html).toContain(`id="genesis-1-${v}"`);
    expect(html).not.toContain("In the beginning God made");
    // Nor the literal, nor the Greek: those are on /study/.
    expect(html).not.toContain("In beginning God made");
    expect(html).not.toContain('lang="grc">ΕΝ ΑΡΧΗ');
    expect(html).not.toContain('name="layer"');
    expect(html).not.toContain("Keyboard shortcuts");
    expect(html).not.toContain("Show the Greek alongside");
    expect(html).toContain("No verse of this chapter has accepted readable English yet.");
    expect(html).toContain(
      '<p class="en missing">Not yet translated · <a href="/study/genesis/1/#genesis-1-3">Study<span class="visually-hidden"> verse 3</span></a> · <a href="/review/genesis/1/3/">Review<span class="visually-hidden"> verse 3</span></a></p>'
    );
    expect(chapter.prev).toBeNull();
    expect(chapter.next?.href).toBe("/read/genesis/2/");
    expect(html).toContain('<a href="/review/genesis/1/">See the council&#x27;s review</a>');
    expect(html).toContain('<a href="/review/">Review</a>');
  });

  it("shows an approved verse's readable English, and marks the rest", () => {
    const chapter = reading.chapters.find((c) => c.title === "Genesis 1")!;
    const items = chapter.items.map((i, n) =>
      n === 0 && i.kind === "verse" ? { ...i, readable: "Approved.", draft: false } : i
    );
    const html = renderToString(<App page={{ kind: "chapter", chapter: { ...chapter, items } }} />);
    expect(html).toContain('<p class="en">Approved.</p>');
    expect(html).toContain("Only the readable English the review council has accepted");
    expect(html).not.toContain("No verse of this chapter");
    expect(html).toContain('href="/study/genesis/1/#genesis-1-2"');
  });

  it("interleaves Esther's additions as lettered verses, in Swete's order (#67)", () => {
    const esther = reading.books.find((b) => b.slug === "esther")!;
    expect(esther.chapters.map((c) => c.label).join(" ")).toBe("1 2 3 4 5 6 7 8 9 10");
    // Addition A is printed before 1:1; C runs on after 4:17 to 4:17dd.
    const verses = (title: string) =>
      reading.chapters
        .find((c) => c.title === title)!
        .items.flatMap((i) => (i.kind === "verse" ? [i.verse] : []));
    expect(verses("Esther 1").slice(0, 18).join(" ")).toBe(
      "1a 1b 1c 1d 1e 1f 1g 1h 1i 1j 1k 1l 1m 1n 1o 1p 1q 1"
    );
    expect(verses("Esther 4").slice(-3)).toEqual(["17bb", "17cc", "17dd"]);
  });

  it("names the chapters Swete prints inside another (Jeremiah 25:13, then 49:34)", () => {
    const jer = reading.chapters.find((c) => c.title === "Jeremiah 25")!;
    const at = jer.items.findIndex((i) => i.kind === "interruption");
    expect(jer.items[at - 1]).toMatchObject({ verse: "13" });
    expect(jer.items[at]).toMatchObject({
      chapters: expect.arrayContaining([
        { href: "/read/jeremiah/49/", label: "49", title: "Jeremiah 49" },
      ]),
    });
  });

  it("lists books not yet transcribed with no chapters", () => {
    const judith = reading.books.find((b) => b.english === "Judith")!;
    expect(judith.chapters).toEqual([]);
    const html = renderToString(<App page={{ kind: "books", books: reading.books }} />);
    expect(html).toMatch(/Judith<\/span> <span class="meta">Greek not yet transcribed/);
  });
});
