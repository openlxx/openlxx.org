import { describe, expect, it } from "vitest";
import type { OverrideEntry, WordOverride } from "./data-yaml.js";
import { glossSenses, indexFormsRows, makeEnv, renderVerse, type Env } from "./literal.js";
import { applyToText, redundancy } from "./literal-redundant.js";
import type { WordRow } from "./translation.js";

const senses = glossSenses([
  { lemma: "γίνομαι", senses: [{ sense: "come-to-be", gloss: ["come to be"], why: "w" }] },
  { lemma: "φῶς", senses: [{ sense: "light", gloss: ["light"], why: "w" }] },
]);
const forms = indexFormsRows([
  ["Γενηθήτω", "γίνομαι", "V-AOM-3S"],
  ["φῶς", "φῶς", "N-NSN"],
]);
const w = (n: number, text: string, post: string, lemma: string): WordRow => ({
  n,
  pre: "",
  text,
  post,
  lemma,
  strong: "",
  morph: "",
  flags: [],
});
const verse = (): WordRow[] => [w(1, "Γενηθήτω", "", "γίνομαι"), w(2, "φῶς", ".", "φῶς")];
const refs = ["gen.1.3", "gen.1.4", "gen.1.5"];
const generate = (e: Env, book: string, ch: string): string | false =>
  book === "gen" && ch === "1"
    ? refs
        .map((r) =>
          e.pins.has(r)
            ? JSON.stringify(e.pins.get(r))
            : renderVerse(e, r, verse(), true)[0]
                .map((s) => s[0])
                .join(" ")
        )
        .join("\n")
    : false;

const entries: [string, OverrideEntry][] = [
  // the default sense again: changes nothing
  ["o.yaml", { word: "gen.1.3#2", sense: "light", why: "same" }],
  // a tag is kept even when the English is the same
  ["o.yaml", { word: "gen.1.3#1", tag: "V-AOM-3S", why: "tag" }],
  // english matters, its sense field does not
  ["o.yaml", { word: "gen.1.4#2", english: "lamp", sense: "light", why: "field" }],
  // an open form is kept
  ["o.yaml", { word: "gen.1.4#1", english: "him/it", why: "open" }],
  // inside a pinned verse
  ["o.yaml", { word: "gen.1.5#2", english: "lamp", why: "masked" }],
  ["o.yaml", { verse: "gen.1.5", why: "pin", literal: [["Pinned.", 1, 2]] }],
];
const env = makeEnv(
  forms,
  new Map(),
  senses,
  [],
  new Map(entries.flatMap(([, e]): [string, WordOverride][] => ("word" in e ? [[e.word, e]] : []))),
  new Map([["gen.1.5", [["Pinned.", 1, 2]]]])
);

describe("the redundancy pass", () => {
  const found = redundancy(env, entries, generate);
  const status = (key: string, kind = "word") =>
    found
      .filter((f) => f.key === key && f.kind === kind)
      .map((f) => [f.fields.join(","), f.status]);
  it("finds redundant overrides and fields, and keeps tag and open-form ones", () => {
    expect(status("gen.1.3#2")).toEqual([["sense", "redundant"]]);
    expect(status("gen.1.3#1")).toEqual([["tag", "keep"]]);
    expect(status("gen.1.4#2")).toEqual([["english,sense", "needed"]]);
    expect(status("gen.1.4#2", "field")).toEqual([["sense", "redundant"]]);
    expect(status("gen.1.4#1")).toEqual([["english", "keep"]]);
    expect(status("gen.1.5#2")).toEqual([["english", "masked"]]);
    expect(status("gen.1.5", "pin")).toEqual([["", "needed"]]);
  });
  it("with readings, tries a tag too (the caller's output then holds each reading)", () => {
    const withReadings = redundancy(env, entries, generate, new Set(), /^tag$/, true);
    expect(withReadings.map((f) => [f.key, f.fields.join(","), f.status])).toEqual([
      ["gen.1.3#1", "tag", "redundant"],
    ]);
  });
  it("limits the pass by book and by why", () => {
    expect(redundancy(env, entries, generate, new Set(["exod"]))).toEqual([]);
    expect(redundancy(env, entries, generate, new Set(), /^same$/).map((f) => f.key)).toEqual([
      "gen.1.3#2",
    ]);
  });
  it("deletes the redundant entries and fields from a file", () => {
    const text = [
      "# Genesis 1",
      '- word: "gen.1.3#2"',
      "  sense: light",
      '  why: "same"',
      '- word: "gen.1.4#2"',
      '  english: "lamp"',
      "  sense: light",
      '  why: "field"',
      "",
    ].join("\n");
    expect(applyToText(text, found)).toBe(
      ["# Genesis 1", '- word: "gen.1.4#2"', '  english: "lamp"', '  why: "field"', ""].join("\n")
    );
  });
});
