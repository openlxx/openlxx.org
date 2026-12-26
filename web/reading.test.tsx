import { existsSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { readReading } from "./reading.js";
import { verseNumbers } from "./src/page.js";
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
    // No readable verse of Genesis 1 is accepted yet.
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
      '<p class="en missing">Not yet accepted · <a href="/study/genesis/1/#genesis-1-3">Read literal<span class="visually-hidden"> verse 3</span></a> · <a href="/review/genesis/1/3/">See review<span class="visually-hidden"> verse 3</span></a></p>'
    );
    expect(chapter.prev).toBeNull();
    expect(chapter.next?.href).toBe("/read/genesis/2/");
    expect(html).toContain('<a href="/review/genesis/1/">See the council&#x27;s review</a>');
    expect(html).toContain('<a href="/review/">Review</a>');
  });

  it("keeps the place of a verse our text does not have, and says so (#452)", () => {
    const chapter = reading.chapters.find((c) => c.title === "Job 36")!;
    const html = renderToString(<App page={{ kind: "chapter", chapter }} />).replaceAll(
      "<!-- -->",
      ""
    );
    expect(html).toContain('id="job-36-7"');
    expect(html).toContain(
      'Our text does not have this verse · <a href="/study/job/36/#job-36-7">See why<'
    );
    expect(html.match(/Our text does not have this verse/g)!.length).toBe(
      chapter.items.filter((i) => i.kind === "verse" && i.greek === "").length
    );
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

  it("shows footnotes as markers lettered through the chapter, the notes below it (#259)", () => {
    const chapter = reading.chapters.find((c) => c.title === "Genesis 1")!;
    const texts = ["In [the beginning](a note).", "And [the earth](b note) was [unseen](c note)."];
    const items = chapter.items.map((i, n) =>
      n < 2 && i.kind === "verse" ? { ...i, readable: texts[n]!, draft: false } : i
    );
    const html = renderToString(
      <App page={{ kind: "chapter", chapter: { ...chapter, items } }} />
    ).replaceAll("<!-- -->", "");
    expect(html).toContain(
      '<p class="en">In the beginning<sup class="fn-mark"><a href="#fn-a" id="fn-a-ref"><span class="visually-hidden">Footnote </span>a</a></sup>.</p>'
    );
    expect(html).toContain('was unseen<sup class="fn-mark"><a href="#fn-c" id="fn-c-ref">');
    expect(html).toContain('<h2 id="footnotes">Footnotes</h2><ol class="footnotes">');
    expect(html).toContain(
      '<li id="fn-b"><a href="#fn-b-ref" class="fn-back"><span class="visually-hidden">Back to footnote </span>b</a> <span class="fn-words">the earth</span>: b note</li>'
    );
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

  it("shows a psalm's Hebrew number and each verse's English one, with ids in both (#67)", () => {
    const chapter = reading.chapters.find((c) => c.title === "Psalms 22")!;
    expect(chapter.alt).toBe("Hebrew 23");
    const html = renderToString(<App page={{ kind: "chapter", chapter }} />).replace(
      /<!-- -->/g,
      ""
    );
    expect(html).toContain('<h1>Psalms 22<span class="alt"> (Hebrew 23)</span></h1>');
    // Ps 22 (Heb 23): the title runs on into verse 1, so the verse numbers match.
    expect(html).toContain('id="psalm-23-1"');
    expect(html).toContain('id="lxx-psalm-22-1"');
    const three = reading.chapters.find((c) => c.title === "Psalms 3")!;
    expect(three.alt).toBeUndefined();
    expect(three.items[0]).toMatchObject({ verse: "1", anchor: "lxx-psalm-3-1" });
    expect(three.items[1]).toMatchObject({
      verse: "2",
      anchor: "psalm-3-1",
      anchors: ["lxx-psalm-3-2"],
      numbers: { english: "3:1" },
    });
    const html3 = renderToString(<App page={{ kind: "chapter", chapter: three }} />).replace(
      /<!-- -->/g,
      ""
    );
    expect(html3).toContain(
      '<a class="vn" href="#psalm-3-1" aria-label="Verse 2, English Bibles 3:1">2<small class="vn-alt"><span>Eng 3:1</span></small><span class="anchor" id="lxx-psalm-3-2"></span></a>'
    );
    expect(reading.chapters.find((c) => c.title === "Psalms 9")!.alt).toBe("Hebrew 9–10");
    expect(reading.chapters.find((c) => c.title === "2 Esdras (Ezra-Nehemiah) 14")!.alt).toBe(
      "Nehemiah 4"
    );
    const dan = reading.chapters.find((c) => c.title === "Daniel 3")!;
    expect(dan.alt).toBeUndefined();
    expect(dan.items.find((i) => i.kind === "verse" && i.verse === "91")).toMatchObject({
      anchor: "daniel-3-24",
      numbers: { english: "3:24" },
    });
    expect(dan.items.find((i) => i.kind === "verse" && i.verse === "24")).toMatchObject({
      anchor: "lxx-daniel-3-24",
    });
  });

  it("lists books not yet transcribed with no chapters", () => {
    // (the books are transcribed one by one, so this one is made empty here)
    const books = reading.books.map((b) => (b.english === "Tobit" ? { ...b, chapters: [] } : b));
    const html = renderToString(<App page={{ kind: "books", books }} />);
    expect(html).toMatch(/Tobit<\/span> <span class="meta">Greek not yet transcribed/);
  });
});

describe("a verse's ids and other numbers (#67)", () => {
  it("names a verse by its English number, and by Swete's and ours where they differ", () => {
    expect(verseNumbers("genesis", "gen.1.1", "1:1", "genesis.1.1")).toEqual({
      anchor: "genesis-1-1",
    });
    expect(verseNumbers("esther", "esth.1.1a", "A:1", "esther.11.2")).toEqual({
      anchor: "esther-11-2",
      anchors: ["lxx-esther-a-1", "esther-1-1a"],
      numbers: { english: "11:2", lxx: "A:1" },
    });
    expect(verseNumbers("jeremiah", "jer.25.15", "32:1", "jeremiah.25.15")).toEqual({
      anchor: "jeremiah-25-15",
      anchors: ["lxx-jeremiah-32-1"],
      numbers: { lxx: "32:1" },
    });
    // Swete's number names no lettered verse: 3 Kgdms 2:35a is his 2:35a.
    expect(verseNumbers("1-kings", "3kgdms.2.35a", "2:35", "1-kings.2.35a")).toEqual({
      anchor: "1-kings-2-35a",
    });
    expect(verseNumbers("2esd", "2esd.1.1", "1:1", "ezra.1.1")).toEqual({
      anchor: "ezra-1-1",
      anchors: ["lxx-2esd-1-1"],
    });
    expect(verseNumbers("psalm", "ps.151.1", "151:1", null)).toEqual({
      anchor: "lxx-psalm-151-1",
    });
  });
});
