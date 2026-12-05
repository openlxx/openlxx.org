import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { listRenderings } from "./queries/versions_sql.js";
import { createUser } from "./queries/users_sql.js";
import { phrases, precedents, suggestVerse } from "./suggestions.js";
import { skipWithoutCouncilDb, withRollback } from "./testing.js";
import { saveVersion, versionAlignment } from "./versions.js";

// καὶ εἶπεν ὁ θεός
const WORDS = [
  { n: 1, word: "καὶ", lemma: "καί" },
  { n: 2, word: "εἶπεν", lemma: "λέγω" },
  { n: 3, word: "ὁ", lemma: "ὁ" },
  { n: 4, word: "θεός", lemma: "θεός" },
];
const link = (ref: string) => ({ ref, title: ref, href: `/review/${ref}/` });

describe("suggestions from accepted verses", () => {
  it("looks up every run of words by lemma, the longest first", () => {
    const all = phrases(WORDS);
    expect(all).toHaveLength(10);
    expect(all[0]).toEqual({
      start: 0,
      end: 3,
      key: "καί λέγω ὁ θεός",
      forms: "καί εἶπεν ὁ θεός",
    });
    expect(all.at(-1)!.key).toBe("θεός");
  });

  it("matches phrases and words, exact forms before lemma-only ones", () => {
    const found = precedents(
      WORDS,
      [
        { lemmas: "ὁ θεός", forms: "ὁ θεός", english: "God", uses: 3, refs: ["gen.1.3"] },
        { lemmas: "λέγω", forms: "λέγει", english: "says", uses: 9, refs: ["gen.3.1"] },
        { lemmas: "λέγω", forms: "εἶπεν", english: "said", uses: 2, refs: ["gen.1.6"] },
      ],
      link
    );
    expect(
      found.map((p) => [p.greek, p.ns, p.renderings.map((r) => [r.english, r.exact])])
    ).toEqual([
      ["ὁ θεός", [3, 4], [["God", true]]],
      [
        "εἶπεν",
        [2],
        [
          ["said", true],
          ["says", false],
        ],
      ],
    ]);
    expect(found[0]!.renderings[0]!.sources).toEqual([link("gen.1.3")]);
  });

  it("offers a whole-verse group only where the whole Greek recurs", () => {
    const idiom = {
      lemmas: "καί λέγω ὁ θεός",
      forms: "x",
      english: "God spoke",
      uses: 1,
      refs: ["a"],
    };
    expect(precedents(WORDS, [idiom], link).map((p) => p.greek)).toEqual(["καὶ εἶπεν ὁ θεός"]);
    expect(precedents(WORDS.slice(1), [idiom], link)).toEqual([]);
  });

  it("suggests a verse from the longest renderings, the literal for the rest, in Greek order (#202)", () => {
    const found = precedents(
      WORDS,
      [
        { lemmas: "ὁ θεός", forms: "ὁ θεός", english: "God", uses: 3, refs: ["gen.1.3"] },
        { lemmas: "θεός", forms: "θεός", english: "god", uses: 1, refs: ["x"] },
        { lemmas: "καί", forms: "καὶ", english: "and", uses: 9, refs: ["gen.1.2"] },
      ],
      link
    );
    const literal = [
      { text: "And", ns: [1] },
      { text: "[he/she/it]", ns: [] },
      { text: "said", ns: [2] },
      { text: "the God", ns: [3, 4] },
    ];
    const suggestion = suggestVerse(found, literal)!;
    expect(suggestion.pieces).toEqual([
      { text: "and", ns: [1], source: link("gen.1.2") },
      { text: "said", ns: [2], source: null },
      { text: "God", ns: [3, 4], source: link("gen.1.3") },
    ]);
    expect(suggestion.text).toBe("And said God");
    expect(suggestion.groups).toEqual([
      { greek: [1], readable: [1] },
      { greek: [2], readable: [2] },
      { greek: [3, 4], readable: [3] },
    ]);
    expect(suggestVerse([], literal)).toBeNull();
  });

  it.skipIf(skipWithoutCouncilDb)(
    "finds renderings only in accepted, aligned versions of other verses",
    () =>
      withRollback(async (db) => {
        const author = (await createUser(db, {
          displayName: `suggest-${randomUUID()}`,
          passwordHash: "x",
          role: "member",
        }))!.id;
        const verse = (ref: string) => ({ ref, words: WORDS, segments: [] });
        const save = (
          ref: string,
          text: string,
          groups: { greek: number[]; readable: number[] }[]
        ) =>
          saveVersion(db, {
            ref,
            text,
            author,
            alignment: versionAlignment(verse(ref), text, groups),
          });
        const groups = [
          { greek: [1], readable: [1] },
          { greek: [2], readable: [3] },
          { greek: [3, 4], readable: [2] },
        ];
        const [accepted, draft, here] = [1, 2, 3].map((i) => `test.${randomUUID()}.${i}`);
        await save(accepted!, "And God said", groups);
        await db.query("INSERT INTO acceptances (ref, number) VALUES ($1, 1)", [accepted]);
        await save(draft!, "Then God spoke", groups);
        await save(here!, "And God said", groups);
        await db.query("INSERT INTO acceptances (ref, number) VALUES ($1, 1)", [here]);
        const keys = phrases(WORDS).map((p) => p.key);
        const rows = await listRenderings(db, { keys, ref: here! });
        const mine = rows.filter((r) => r.refs.includes(accepted!));
        expect(mine.map((r) => [r.lemmas, r.english])).toEqual(
          expect.arrayContaining([
            ["καί", "And"],
            ["λέγω", "said"],
            ["ὁ θεός", "God"],
          ])
        );
        expect(rows.some((r) => r.refs.includes(draft!) || r.refs.includes(here!))).toBe(false);
      })
  );
});
