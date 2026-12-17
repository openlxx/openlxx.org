// The B-alone review (#222 rule 5): "Outside revised stretches B stands. A
// reading where B is alone against every other Greek witness is flagged for
// the owner, never changed automatically." Every row of the two B-alone
// reports (data/reports/swete-b-alone.tsv, brooke-mclean-b-alone.tsv) outside
// the revised stretches (data/reports/kaige/revised.tsv), with a first-pass
// class for the owner to rule on in bulk: `slip` (likely a scribal slip of
// B's), `distinctive` (B's own reading, good Greek and sense-bearing) or
// `undecidable`, and the reason. Greek evidence only: the readings themselves
// and our words, forms and lemmas (data/greek/). Our text does not change.
// Written by `make gsb` (./build.ts); the heuristics are in data/README.md.
import { splitTab, tsvLines } from "./core.js";
import { BM_B_ALONE } from "./brooke-mclean.js";
import { inStretch, readRevised } from "./lucianic.js";
import { baseLetters } from "./swete.js";
import { bookField, greekTablePath, readBooks } from "./translation.js";
import { B_ALONE, spellingKey, wordSpan } from "./witnesses.js";

export const B_ALONE_REVIEW = "data/reports/b-alone-review.tsv";
export const B_ALONE_COUNTS = "data/reports/b-alone-review-counts.tsv";

export type Class = "slip" | "distinctive" | "undecidable";
const CLASSES: readonly Class[] = ["slip", "distinctive", "undecidable"];

/** A word folded: no accents, breathings or punctuation, lower case, ς as σ. */
const fold = (w: string): string => baseLetters(w).replace(/[^\p{L}]/gu, "");

/** A word as printed, without its punctuation. */
const bare = (w: string): string => w.replace(/[^\p{L}\p{M}]/gu, "");

/**
 * A word folded for spelling: `fold`, then the vowel interchanges of the
 * period (αι/ε, ει/η/ι, οι/υ, ω/ο), doubled letters single, ν before a velar
 * as γ, no final ν.
 */
const orthKey = (w: string): string =>
  fold(w)
    .replaceAll("αι", "ε")
    .replace(/ει|η/gu, "ι")
    .replaceAll("οι", "υ")
    .replaceAll("ω", "ο")
    .replace(/ν(?=[γκξχ])/gu, "γ")
    .replace(/(\p{L})\1/gu, "$1")
    .replace(/ν$/u, "");

/**
 * Whether two folded words differ only by a movable ν (εἶπε/εἶπεν, -σι/-σιν)
 * or an elided final vowel (ἀλλά/ἀλλ᾽, διά/δι᾽).
 */
const movableOrElided = (x: string, y: string): boolean => {
  const [s, l] = x.length < y.length ? [x, y] : [y, x];
  return (
    l.length === s.length + 1 &&
    l.startsWith(s) &&
    ((l.endsWith("ν") && /[ει]$/u.test(s)) || /[αειο]$/u.test(l))
  );
};

/** Each folded form of our LXX: how often it occurs, and how often with each lemma. */
export type FormIndex = ReadonlyMap<string, { count: number; lemmas: ReadonlyMap<string, number> }>;

/**
 * The FormIndex of data/greek tables' TEXTS. (ponytail: the tables' lemmas
 * only; the literal layer's form files know more, but `make gsb` does not
 * read them, and a form row would then make this report stale.)
 */
export function formIndex(texts: readonly string[]): FormIndex {
  const m = new Map<string, { count: number; lemmas: Map<string, number> }>();
  for (const text of texts)
    for (const line of text.split("\n").slice(1)) {
      const f = splitTab(line);
      const k = fold(f[3] ?? "");
      if (!k) continue;
      const e = m.get(k) ?? { count: 0, lemmas: new Map<string, number>() };
      e.count += 1;
      if (f[5]) e.lemmas.set(f[5], (e.lemmas.get(f[5]) ?? 0) + 1);
      m.set(k, e);
    }
  return m;
}

const countOf = (forms: FormIndex, w: string): number => forms.get(fold(w))?.count ?? 0;
/** A form's lemma in our data: its most frequent (the first of a tie), null where it has none. */
const lemmaOf = (forms: FormIndex, w: string): string | null =>
  [...(forms.get(fold(w))?.lemmas ?? [])].reduce<[string | null, number]>(
    (a, [l, n]) => (n > a[1] ? [l, n] : a),
    [null, 0]
  )[0];

/** A siglum, not a word of a reading: no Greek letter, or one Greek capital (Γ). */
const isSiglum = (t: string): boolean => !/\p{Script=Greek}/u.test(t) || /^\p{Lu}[*′]?$/u.test(t);

/**
 * The reading most witnesses give in a report's `against` (`y A F | om C`):
 * its `op` (`om`, `pr`, `+` or none), its words, and the segment as printed.
 * The first wins a tie.
 */
export function majority(against: string): { op: string; reading: string; text: string } {
  const parsed = against.split(" | ").map((text) => {
    const t = text.split(" ").filter(Boolean);
    const op = ["om", "pr", "+"].includes(t[0]) ? t[0] : "";
    let end = t.length;
    while (end > (op ? 1 : 0) && isSiglum(t[end - 1])) end -= 1;
    const sigla = new Set(t.slice(end).filter((s) => !/^\p{Lm}+$/u.test(s)));
    return { op, reading: t.slice(op ? 1 : 0, end).join(" "), text, n: sigla.size };
  });
  const best = parsed.reduce((a, b) => (b.n > a.n ? b : a));
  return { op: best.op, reading: best.reading, text: best.text };
}

/** A reading's words: Swete's `κ.` is καί. */
const wordsOf = (s: string): string[] =>
  s
    .split(/\s+/u)
    .filter((w) => fold(w))
    .map((w) => (w === "κ." ? "και" : w));

const ends = (a: string, b: string): boolean =>
  fold(a).length >= 3 && fold(a).slice(-3) === fold(b).slice(-3);
const begins = (a: string, b: string): boolean =>
  fold(a).length >= 3 && fold(a).slice(0, 3) === fold(b).slice(0, 3);

/**
 * The class of B's reading MATCHED against the others' (`majority` of
 * AGAINST), with a one-line reason. CTX is our words just before and after
 * B's (blank where none). The heuristics, in order, are in data/README.md.
 * (ponytail: one reading against one, three-letter endings for eye-skip, no
 * grammatical agreement check; a first pass for the owner, not a verdict.)
 */
export function classify(
  matched: string,
  against: string,
  ctx: { readonly before: string; readonly after: string },
  forms: FormIndex
): readonly [Class, string] {
  const { op, reading } = majority(against);
  const b = wordsOf(matched);
  const m = wordsOf(reading);
  if (/\.|-|…/u.test(reading.replace(/(^|\s)κ\.(?=\s|$)/gu, "$1και")))
    return ["undecidable", "the others' reading is abbreviated"];
  if (b.length === 0 || (op !== "om" && m.length === 0))
    return ["undecidable", "no words to compare"];
  if (op === "om") {
    if (fold(b[0]) === fold(ctx.before) || fold(b[b.length - 1]) === fold(ctx.after))
      return ["slip", "dittography: B repeats the word beside it"];
    return [
      "distinctive",
      `a plus in B (${b.length} word${b.length > 1 ? "s" : ""}), not a repetition`,
    ];
  }
  if (op === "+" || op === "pr") {
    const [w1, w2] = op === "+" ? [b[b.length - 1], ctx.after] : [ctx.before, b[0]];
    if (w1 && ends(m[m.length - 1], w1))
      return ["slip", "homoioteleuton: the words B lacks end like the word before them"];
    if (w2 && begins(m[0], w2))
      return ["slip", "homoioarcton: the words B lacks begin like the word after them"];
    return ["distinctive", `B lacks ${reading}`];
  }
  const fb = b.map(fold);
  const fm = m.map(fold);
  if (fb.join(" ") !== fm.join(" ") && [...fb].sort().join(" ") === [...fm].sort().join(" "))
    return ["distinctive", "another word order"];
  if (b.length !== m.length)
    return ["distinctive", `another wording: ${b.length} words for ${m.length}`];
  const diffs = b.map((w, i) => [w, m[i]] as const).filter(([x, y]) => fold(x) !== fold(y));
  // ει/ι and ν before a velar never mark grammar (`spellingKey` without its final ν)
  const itacism = (w: string): string => spellingKey(`${w}ς`);
  if (diffs.every(([x, y]) => itacism(x) === itacism(y)))
    return ["slip", "spelling only: ει/ι or ν before a velar"];
  if (diffs.every(([x, y]) => movableOrElided(fold(x), fold(y))))
    return ["slip", "spelling only: a movable ν or an elided vowel"];
  if (diffs.every(([x, y]) => orthKey(x) === orthKey(y))) {
    const both = diffs.find(([x, y]) => countOf(forms, x) > 0 && countOf(forms, y) > 0);
    return both
      ? [
          "undecidable",
          `spelling or grammar: ${bare(both[0])} and ${both[1]} are both forms in our LXX`,
        ]
      : ["slip", "spelling only: a vowel interchange or a doubled letter"];
  }
  if (diffs.length > 1) return ["distinctive", `${diffs.length} words differ`];
  const [x, y] = diffs[0];
  if (/^\p{Lu}/u.test(bare(x))) return ["undecidable", "a proper name spelled otherwise"];
  if (countOf(forms, x) <= 1 && countOf(forms, y) > 0)
    return ["slip", `B's ${bare(x)} occurs nowhere else in our LXX; the others' ${y} does`];
  if (countOf(forms, y) === 0) return ["undecidable", `the others' ${y} is not a form in our LXX`];
  const [lx, ly] = [lemmaOf(forms, x), lemmaOf(forms, y)];
  if (lx && ly && lx === ly)
    return ["undecidable", `same lemma ${lx}, another form: grammar or sense`];
  if (lx && ly) return ["distinctive", `another word: ${lx} for ${ly}`];
  return ["undecidable", `no lemma for ${lx ? y : bare(x)} in our data`];
}

const HEADER = [
  "book",
  "ref",
  "source",
  "b",
  "words",
  "b_reading",
  "others",
  "against",
  "class",
  "reason",
] as const;

/**
 * The text of B_ALONE_REVIEW and B_ALONE_COUNTS, from the two B-alone reports
 * and data/greek as READ gives them (in `make gsb`, the build's own outputs).
 */
export function bAloneReview(read: (path: string) => string): [string, string] {
  const revised = readRevised();
  const rows = (
    [
      ["swete", B_ALONE],
      ["brooke-mclean", BM_B_ALONE],
    ] as const
  ).flatMap(([source, path]) =>
    read(path)
      .split("\n")
      .slice(1)
      .filter(Boolean)
      .map((l) => [source, ...splitTab(l)] as const)
      .filter(([, ref]) => {
        const [book, ch, v] = ref.split(".");
        return !inStretch(revised, book, `${ch}:${v}`);
      })
  );
  const books = readBooks().filter((bk) => bookField(bk, "testament") === "OT");
  const tables = books.map(greekTablePath).map(read);
  const forms = formIndex(tables);
  const word = new Map<string, string>();
  for (const t of tables)
    for (const l of t.split("\n").slice(1)) {
      const f = splitTab(l);
      word.set(`${f[0]}#${f[1]}`, f[3] ?? "");
    }
  const out = rows.map(([source, ref, words, matched, , , , b, , against]) => {
    const book = ref.split(".")[0];
    const span = wordSpan(words);
    const last = span?.[1] ? `${book}.${span[1].replace(":", ".")}` : ref;
    const ctx = {
      before: span ? (word.get(`${ref}#${span[0] - 1}`) ?? "") : "",
      after: span ? (word.get(`${last}#${span[2] + 1}`) ?? "") : "",
    };
    const [cls, reason] = classify(matched, against, ctx, forms);
    return [book, ref, source, b, words, matched, majority(against).text, against, cls, reason];
  });
  const count = (bk: string | null, c: Class) =>
    out.filter((r) => (bk === null || r[0] === bk) && r[8] === c).length;
  const ids = books.map((bk) => bookField(bk, "id")).filter((id) => out.some((r) => r[0] === id));
  const counts = [...ids, null].map((id) => [
    id ?? "TOTAL",
    ...CLASSES.map((c) => count(id, c)),
    CLASSES.reduce((s, c) => s + count(id, c), 0),
  ]);
  return [tsvLines(HEADER, out), tsvLines(["book", ...CLASSES, "total"], counts)];
}
