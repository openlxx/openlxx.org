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

  it("renders Genesis 1's verses, English and Greek", () => {
    const chapter = reading.chapters.find((c) => c.title === "Genesis 1")!;
    const html = renderToString(<App page={{ kind: "chapter", chapter }} />);
    for (let v = 1; v <= 31; v++) expect(html).toContain(`id="genesis-1-${v}"`);
    expect(html).toContain("In beginning God made the heaven and the earth.");
    expect(html).toContain('lang="grc">ΕΝ ΑΡΧΗ ἐποίησεν');
    expect(chapter.prev).toBeNull();
    expect(chapter.next?.href).toBe("/read/genesis/2/");
    expect(html).toContain('<a href="/review/genesis/1/">See the council&#x27;s review</a>');
    expect(html).toContain('<a href="/review/">Review</a>');
  });

  it("renders both English layers, or a note where the readable isn't done", () => {
    const render = (title: string) =>
      renderToString(
        <App
          page={{ kind: "chapter", chapter: reading.chapters.find((c) => c.title === title)! }}
        />
      );
    const genesis1 = render("Genesis 1");
    expect(genesis1).toContain(
      '<p class="en lit">In beginning God made the heaven and the earth.</p>'
    );
    expect(genesis1).toContain(
      '<p class="en rd">In the beginning God made the heaven and the earth.</p>'
    );
    expect(genesis1).toContain('name="layer" value="both"');
    expect(genesis1).not.toContain("isn&#x27;t done yet");
    const genesis4 = render("Genesis 4");
    expect(genesis4).not.toContain('class="en rd"');
    expect(genesis4).toContain(
      '<p class="note layer-note">The readable English isn&#x27;t done yet for this chapter, so the literal is shown.</p>'
    );
  });

  it("keeps Esther's lettered chapters in Swete's order", () => {
    const esther = reading.books.find((b) => b.slug === "esther")!;
    expect(esther.chapters.map((c) => c.label).join(" ")).toBe("A 1 2 3 B 4 C D 5 6 7 8 E 9 10 F");
    expect(esther.chapters[0]).toEqual({
      href: "/read/esther/a/",
      title: "Esther, addition A",
      label: "A",
    });
    // Swete prints addition B between 3:13 and 3:14.
    const three = reading.chapters.find((c) => c.title === "Esther 3")!;
    const at = three.items.findIndex((i) => i.kind === "interruption");
    expect(three.items[at - 1]).toMatchObject({ verse: "13" });
    expect(three.items[at]).toMatchObject({ chapters: [{ label: "B" }] });
  });

  it("lists books not yet transcribed with no chapters", () => {
    const judith = reading.books.find((b) => b.english === "Judith")!;
    expect(judith.chapters).toEqual([]);
    const html = renderToString(<App page={{ kind: "books", books: reading.books }} />);
    expect(html).toMatch(/Judith<\/span> <span class="meta">Greek not yet transcribed/);
  });
});
