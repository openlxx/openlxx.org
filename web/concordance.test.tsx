import { existsSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { assembleConcordance, concordancePages } from "./concordance.js";
import { readReading } from "./reading.js";
import { App } from "./src/App.js";
import { concordanceHref, type LemmaEntry } from "./src/page.js";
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
  });

  it("renders a lemma page with every verse linked to the study edition", () => {
    const arche = entries.filter((e) => e.lemma === "ἀρχή");
    const html = renderToString(<App page={{ kind: "lemma", entries: arche }} />);
    expect(html).toContain('<a href="/study/genesis/1/#genesis-1-1">1:1</a>');
    expect(html).toContain('data-audio="a1rxh3.mp3" hidden=""');
  });
});
