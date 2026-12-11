// Shared helpers of the Greek Source Bible's data tooling: Greek string
// normalization (accent stripping, comparison keys, grave and elision
// spelling), word/punctuation splitting, the LCS word diff used to merge the
// Textus Receptus into the Nestle 1904 base (and to compare Swete pages), the
// Textus Receptus transliteration, the word rows of data/greek/*.tsv, the
// spelling choice behind Swete's capitals and the Textus Receptus accent
// repair, lemma lookup, reading our Swete transcription, and TSV and file
// helpers.
//
// Ported from scripts/lib/gsb.scm in jamesaorson/ursinia; the output must
// stay identical. Function names are the Guile names in camelCase (each doc
// comment gives the Guile name). Where Guile's string primitives differ from
// JavaScript's (simple vs full case mapping, code point vs UTF-16 indexing,
// Guile's character tables) the port goes through ./guile.js, which says how
// each was checked. Pure except for the file helpers at the end.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  charDowncase,
  charUpcase,
  display,
  EqualMap,
  isCharAlphabetic,
  isCharUpperCase,
  isNonspacingMark,
  type SchemeValue,
  stringDowncase,
  stringLess,
  stringTokenize,
  stringTrimBoth,
} from "./guile.js";

// ---- Greek strings ---------------------------------------------------------

function memoize(f: (s: string) => string): (s: string) => string {
  // Unicode normalization is the slow part of the build, and the corpus has
  // far fewer distinct words than tokens.
  const cache = new Map<string, string>();
  return (s) => {
    let r = cache.get(s);
    if (r === undefined) {
      r = f(s);
      cache.set(s, r);
    }
    return r;
  };
}

function filterChars(s: string, keep: (c: string) => boolean): string {
  let out = "";
  for (const c of s) if (keep(c)) out += c;
  return out;
}

function mapChars(s: string, f: (c: string) => string): string {
  let out = "";
  for (const c of s) out += f(c);
  return out;
}

/**
 * `strip-marks`: S without any accent, breathing, diaeresis or iota
 * subscript (every nonspacing mark of its NFD), in NFC.
 */
export const stripMarks = memoize((s) =>
  filterChars(s.normalize("NFD"), (c) => !isNonspacingMark(c)).normalize("NFC")
);

// U+2019 right single quotation mark, U+1FBD Greek koronis, U+02BC modifier
// letter apostrophe, U+0027 apostrophe.
const ELISION_MARKS = new Set(["\u2019", "\u1fbd", "\u02bc", "'"]);

/** `normalize-elision`: every elision mark in S written as U+2019, the one Nestle 1904 uses. */
export function normalizeElision(s: string): string {
  return mapChars(s, (c) => (ELISION_MARKS.has(c) ? "\u2019" : c));
}

/**
 * `fold-key`: the accent-stripped, lowercase letters of S with final sigma
 * as σ and elision marks dropped, so ἀπ’ and απ compare equal.
 */
export const foldKey = memoize((s) =>
  mapChars(
    filterChars(stringDowncase(stripMarks(s)), (c) => !ELISION_MARKS.has(c)),
    (c) => (c === "ς" ? "σ" : c)
  )
);

// Spelling noise that must not pass for a textual variant when the base text
// is compared with the Textus Receptus: movable nu (εἰσίν/εἰσί, εἶπεν/εἶπε)
// and the two common adverbs with an optional final sigma.
const OPTIONAL_SIGMA = ["ουτωσ", "αχρισ", "μεχρισ"];

/**
 * `compare-key`: foldKey without movable nu (on a key of four letters or
 * more ending in εν or ιν) or the optional final sigma of οὕτως, ἄχρις,
 * μέχρις.
 */
export function compareKey(s: string): string {
  const k = Array.from(foldKey(s));
  const n = k.length;
  if (OPTIONAL_SIGMA.includes(k.join(""))) return k.slice(0, n - 1).join("");
  if (n >= 4 && k[n - 1] === "ν" && (k[n - 2] === "ε" || k[n - 2] === "ι")) {
    return k.slice(0, n - 1).join("");
  }
  return k.join("");
}

/** `grave->acute`: S with every grave accent written acute, in NFC. */
export const graveToAcute = memoize((s) =>
  mapChars(s.normalize("NFD"), (c) => (c === "\u0300" ? "\u0301" : c)).normalize("NFC")
);

/** `word-char?`: a letter, a nonspacing mark or an elision mark. */
export function isWordChar(c: string): boolean {
  return isCharAlphabetic(c) || isNonspacingMark(c) || ELISION_MARKS.has(c);
}

/**
 * `split-punct`: S as [pre, word, post], the leading and trailing runs of
 * non-word characters around the word proper. Punctuation inside the word
 * stays put.
 */
export function splitPunct(s: string): [string, string, string] {
  const cs = Array.from(s);
  const n = cs.length;
  let start = cs.findIndex(isWordChar);
  if (start < 0) start = n;
  let end = n;
  if (start < n) {
    let last = n - 1;
    while (!isWordChar(cs[last])) last--;
    end = last + 1;
  }
  return [cs.slice(0, start).join(""), cs.slice(start, end).join(""), cs.slice(end).join("")];
}

/**
 * `all-caps?`: true when S is written in unaccented capitals, the way Swete
 * prints the opening word(s) of a chapter. Every letter is uppercase, and a
 * single letter carries no mark (Ὁ is a capitalized word, not capitals).
 */
export function isAllCaps(s: string): boolean {
  const letters = Array.from(s).filter(isCharAlphabetic);
  return (
    letters.length > 0 &&
    letters.every(isCharUpperCase) &&
    (letters.length > 1 || !Array.from(s.normalize("NFD")).some(isNonspacingMark))
  );
}

/** `capitalize-first`: S with its first character uppercased (simple mapping), in NFC. */
export function capitalizeFirst(s: string): string {
  if (s === "") return s;
  const [first, ...rest] = Array.from(s);
  return (charUpcase(first) + rest.join("")).normalize("NFC");
}

/** `final-sigma`: a word-final σ written as ς. */
export function finalSigma(s: string): string {
  return s.endsWith("σ") ? s.slice(0, -1) + "ς" : s;
}

// ---- Word diff -------------------------------------------------------------

/** One step of an edit script: [=, i, j] pairs a[i] with b[j]; [-, i] drops a[i]; [+, j] adds b[j]. */
export type LcsOp =
  readonly ["=", number, number] | readonly ["-", number] | readonly ["+", number];

/**
 * `lcs-ops`: the edit script turning A into B along a heaviest common
 * subsequence. SAME returns false (no match), true (weight 1) or a weight,
 * so better pairings win over merely possible ones; a weight of 0 or less is
 * no match.
 */
export function lcsOps<A, B>(
  a: readonly A[],
  b: readonly B[],
  same: (x: A, y: B) => boolean | number
): LcsOp[] {
  const n = a.length;
  const m = b.length;
  const w = m + 1;
  const t = new Float64Array((n + 1) * w);
  const at = (i: number, j: number) => t[i * w + j];
  const weight = (i: number, j: number) => {
    const s = same(a[i], b[j]);
    return s === false ? 0 : s === true ? 1 : s;
  };
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const s = weight(i, j);
      t[i * w + j] = Math.max(at(i + 1, j), at(i, j + 1), s > 0 ? s + at(i + 1, j + 1) : 0);
    }
  }
  const ops: LcsOp[] = [];
  let i = 0;
  let j = 0;
  for (;;) {
    if (i === n && j === m) return ops;
    if (i === n) {
      ops.push(["+", j++]);
    } else if (j === m) {
      ops.push(["-", i++]);
    } else {
      const s = weight(i, j);
      if (s > 0 && at(i, j) === s + at(i + 1, j + 1)) {
        ops.push(["=", i++, j++]);
      } else if (at(i + 1, j) >= at(i, j + 1)) {
        ops.push(["-", i++]);
      } else {
        ops.push(["+", j++]);
      }
    }
  }
}

/**
 * A run of non-matching ops: [after, deleted, inserted]. AFTER is the index
 * of the last matched base word before the hunk (-1 at the start); DELETED
 * and INSERTED list the base and other indexes in the hunk.
 */
export type Hunk = [after: number, deleted: number[], inserted: number[]];

/** `diff-hunks`: the non-matching runs of OPS, grouped into hunks. */
export function diffHunks(ops: readonly LcsOp[]): Hunk[] {
  const hunks: Hunk[] = [];
  let after = -1;
  let dels: number[] = [];
  let ins: number[] = [];
  const flush = () => {
    if (dels.length || ins.length) hunks.push([after, dels, ins]);
  };
  for (const op of ops) {
    if (op[0] === "=") {
      flush();
      after = op[1];
      dels = [];
      ins = [];
    } else if (op[0] === "-") {
      dels.push(op[1]);
    } else {
      ins.push(op[1]);
    }
  }
  flush();
  return hunks;
}

// ---- Textus Receptus transliteration (Robinson's ASCII scheme) -------------

const TRANSLIT: Record<string, string> = {
  a: "α",
  b: "β",
  g: "γ",
  d: "δ",
  e: "ε",
  z: "ζ",
  h: "η",
  q: "θ",
  i: "ι",
  k: "κ",
  l: "λ",
  m: "μ",
  n: "ν",
  x: "ξ",
  o: "ο",
  p: "π",
  r: "ρ",
  s: "σ",
  v: "σ",
  t: "τ",
  u: "υ",
  f: "φ",
  c: "χ",
  y: "ψ",
  w: "ω",
};

/**
 * `translit->greek`: unaccented lowercase Greek for Robinson's
 * transliteration S, or null if S holds a character outside the scheme.
 */
export function translitToGreek(s: string): string | null {
  let out = "";
  for (const c of s) {
    const g = Object.hasOwn(TRANSLIT, charDowncase(c)) ? TRANSLIT[charDowncase(c)] : undefined;
    if (g === undefined) return null;
    out += g;
  }
  return finalSigma(out);
}

// ---- Small utilities -------------------------------------------------------

/** `hash-inc!`: add one to KEY's count in TABLE. */
export function hashInc<K extends SchemeValue>(table: EqualMap<K, number>, key: K): void {
  table.set(key, 1 + (table.get(key) ?? 0));
}

/** `hash->sorted-alist`: TABLE's (key, value) pairs, stably sorted by the predicate LESS. */
export function hashToSortedAlist<K extends SchemeValue, V>(
  table: EqualMap<K, V>,
  less: (a: [K, V], b: [K, V]) => boolean
): [K, V][] {
  return table.entries().sort((a, b) => (less(a, b) ? -1 : less(b, a) ? 1 : 0));
}

/** `by-count-then-key`: higher count first, then the key as `~a` prints it, in code point order. */
export function byCountThenKey<K extends SchemeValue>(a: [K, number], b: [K, number]): boolean {
  return a[1] > b[1] || (a[1] === b[1] && stringLess(display(a[0]), display(b[0])));
}

/** `most-frequent`: TABLE's (key, count) with the highest count (ties by key), or null if empty. */
export function mostFrequent<K extends SchemeValue>(
  table: EqualMap<K, number>
): [K, number] | null {
  return hashToSortedAlist(table, byCountThenKey)[0] ?? null;
}

/** `percent`: 100 PART / WHOLE to one decimal place ("0.0" when WHOLE is 0), as Guile's `~,1f`. */
export function percent(part: number, whole: number): string {
  return whole === 0 ? "0.0" : ((100 * part) / whole).toFixed(1);
}

/** `string->tsv-field`: S with tabs and newlines as spaces. */
export function stringToTsvField(s: string): string {
  return s.replace(/[\t\n]/g, " ");
}

/** `tsv-lines`: TSV text, the HEADER line then one line per row, each field as `~a` prints it. */
export function tsvLines(
  header: readonly string[],
  rows: readonly (readonly SchemeValue[])[]
): string {
  return (
    header.join("\t") +
    "\n" +
    rows.map((row) => row.map((f) => stringToTsvField(display(f))).join("\t") + "\n").join("")
  );
}

/** `strong-label`: "G<n>" for a Strong's number in 1-5624, "" otherwise. */
export function strongLabel(n: number | null): string {
  return n !== null && n > 0 && n <= 5624 ? `G${n}` : "";
}

// ---- Word rows: the columns of data/greek/*.tsv after ref and n ------------

/**
 * One word row (Guile: a list made by `make-word`, read with `word-pre`,
 * `word-text`, `word-post`, `word-lemma`, `word-strong`, `word-morph` and
 * `word-flags`). STRONG is null for #f.
 */
export interface Word {
  pre: string;
  word: string;
  post: string;
  lemma: string;
  strong: number | null;
  morph: string;
  flags: string[];
}

/** `make-word` */
export function makeWord(
  pre: string,
  word: string,
  post: string,
  lemma: string,
  strong: number | null,
  morph: string,
  flags: string[]
): Word {
  return { pre, word, post, lemma, strong, morph, flags };
}

/** `word-with`: a copy of W with the given fields replaced. */
export function wordWith(w: Word, changes: Partial<Word>): Word {
  return { ...w, ...changes };
}

function deleteDuplicates<T>(xs: readonly T[]): T[] {
  return [...new Set(xs)];
}

/** `add-flags`: a copy of W with FLAGS appended to its flags, each flag once (first kept). */
export function addFlags(w: Word, flags: readonly string[]): Word {
  return wordWith(w, { flags: deleteDuplicates([...w.flags, ...flags]) });
}

/** A verse: its key (chapter and verse, or a longer key) and its items. */
export interface Verse<K, T> {
  key: K;
  items: T[];
}

/** A (chapter, verse) key, as transcriptions and books number verses. */
export type ChapterVerse = readonly [chapter: string | number, verse: string | number];

const WORD_HEADER = ["ref", "n", "pre", "word", "post", "lemma", "strong", "morph", "flags"];

/** `book-table`: the data/greek/*.tsv text of book ID's VERSES. */
export function bookTable(id: string, verses: readonly Verse<ChapterVerse, Word>[]): string {
  return tsvLines(
    WORD_HEADER,
    verses.flatMap(({ key: [chapter, verse], items }) =>
      items.map((w, i) => [
        `${id}.${display(chapter)}.${display(verse)}`,
        i + 1,
        w.pre,
        w.word,
        w.post,
        w.lemma,
        strongLabel(w.strong),
        w.morph,
        w.flags.join(","),
      ])
    )
  );
}

// ---- Spelling choice, shared by decapitalization and TR accent repair ------

/** `spelling-key`: S lowercase with grave as acute, the key an accented form is counted under. */
export function spellingKey(s: string): string {
  return stringDowncase(graveToAcute(s));
}

/** `capitalized?`: S starts with an uppercase letter. */
export function isCapitalized(s: string): boolean {
  const first = s.codePointAt(0);
  return first !== undefined && isCharUpperCase(String.fromCodePoint(first));
}

const ACCENTS = new Set(["\u0301", "\u0300", "\u0342"]);

function accentCount(s: string): number {
  return Array.from(s.normalize("NFD")).filter((c) => ACCENTS.has(c)).length;
}

/**
 * `drop-throwback`: S without the extra acute an enclitic throws back onto
 * it (εἶπέν → εἶπεν): with two accents or more, the last acute goes. S is
 * returned as it is when it has fewer than two accents. Throws, as the Guile
 * does, when S has two accents and no acute.
 */
export function dropThrowback(s: string): string {
  const d = s.normalize("NFD");
  if (accentCount(s) < 2) return s;
  const i = d.lastIndexOf("\u0301");
  if (i < 0) throw new Error(`drop-throwback: two accents but no acute in ${JSON.stringify(s)}`);
  return (d.slice(0, i) + d.slice(i + 1)).normalize("NFC");
}

// Greek's proclitics: the words that rightly carry no accent.
const PROCLITICS = new Set([
  "ὁ",
  "ἡ",
  "οἱ",
  "αἱ",
  "ἐν",
  "εἰς",
  "ἐς",
  "ἐκ",
  "ἐξ",
  "εἰ",
  "ὡς",
  "οὐ",
  "οὐκ",
  "οὐχ",
]);

function stripAccents(s: string): string {
  return Array.from(s.normalize("NFD"))
    .filter((c) => !ACCENTS.has(c))
    .join("")
    .normalize("NFC");
}

function stripAcute(s: string): string {
  return s.normalize("NFD").replaceAll("\u0301", "").normalize("NFC");
}

/** A spelling table: KEY → spelling (as written, grave made acute) → count. */
export type SpellingTable<K extends SchemeValue> = EqualMap<K, EqualMap<string, number>>;

/**
 * `index-spelling!`: count SPELLING (grave made acute, throwback dropped)
 * under KEY in TABLE. Words in unaccented capitals carry no accent
 * information and are skipped.
 */
export function indexSpelling<K extends SchemeValue>(
  table: SpellingTable<K>,
  key: K,
  spelling: string
): void {
  if (isAllCaps(spelling)) return;
  let inner = table.get(key);
  if (inner === undefined) {
    inner = new EqualMap();
    table.set(key, inner);
  }
  hashInc(inner, dropThrowback(graveToAcute(spelling)));
}

/**
 * `unique-spelling`: the one spelling recorded under KEY, ignoring case and
 * grave/acute, or null. It is capitalized only when every occurrence was.
 * With CLITICS (use it only when KEY pins down the word, e.g. letters plus
 * Strong's number) spellings that differ by an acute alone count as one, and
 * the least accented wins: the acute on ἔν, μού or εἰμί comes from a
 * following enclitic, not from the word. With ACCENTLESS_MISPRINTS a spelling
 * with no accent at all is dropped when another spelling is that same word
 * with an accent, unless it is a proclitic (ὁ, ἐν, οὐ ... have no accent of
 * their own, and οὐ is not a misprint of οὔ): Swete misprints a handful of words without their accent
 * (και for καὶ at Lev 7:31, Num 26:1, 4 Kgdms 9:18, Ezek 10:3; το for τὸ at
 * Josh 18:14, all kept as printed, #165), and those must not make καί or τό
 * ambiguous.
 */
export function uniqueSpelling<K extends SchemeValue>(
  table: SpellingTable<K>,
  key: K,
  {
    clitics = false,
    accentlessMisprints = false,
  }: { clitics?: boolean; accentlessMisprints?: boolean } = {}
): string | null {
  const inner = table.get(key);
  if (inner === undefined) return null;
  const all = hashToSortedAlist(inner, byCountThenKey);
  const accented = new Set(
    all.filter(([f]) => accentCount(f) > 0).map(([f]) => stringDowncase(stripAccents(f)))
  );
  const forms = accentlessMisprints
    ? all.filter(
        ([f]) =>
          accentCount(f) > 0 ||
          PROCLITICS.has(stringDowncase(f)) ||
          !accented.has(stringDowncase(f))
      )
    : all;
  const groupOf = ([f]: [string, number]) => {
    const s = stringDowncase(f);
    return clitics ? stripAcute(s) : s;
  };
  if (new Set(forms.map(groupOf)).size !== 1) return null;
  const fewest = Math.min(...forms.map(([f]) => accentCount(f)));
  const best = forms.find(([f]) => accentCount(f) === fewest)![0];
  return forms.every(([f]) => isCapitalized(f)) ? best : stringDowncase(best);
}

const VOWELS = new Set(Array.from("αεηιουωΑΕΗΙΟΥΩ"));

/**
 * `contextual-accent`: an oxytone's final acute turned into the grave Greek
 * writes before another word (unless VERSE_FINAL). SPELLING is returned as it
 * is when its last acute has a vowel after it.
 */
export function contextualAccent(spelling: string, verseFinal: boolean): string {
  if (verseFinal) return spelling;
  const d = spelling.normalize("NFD");
  const i = d.lastIndexOf("\u0301");
  if (i >= 0 && !Array.from(d.slice(i + 1)).some((c) => VOWELS.has(c))) {
    return (d.slice(0, i) + "\u0300" + d.slice(i + 1)).normalize("NFC");
  }
  return spelling;
}

// ---- Lemma lookup from the NT-derived tables -------------------------------

/** A (lemma . strong) entry of the lemma tables; strong is null for none. */
export type LemmaEntry = readonly [lemma: string, strong: number | null];

/** A lemma table: a form key → (lemma . strong) → count. */
export type LemmaTable = EqualMap<string, EqualMap<LemmaEntry, number>>;

/** What `lookup-lemma` finds: the lemma, its Strong's number and flags ("lemma?" when unsure). */
export interface LemmaMatch {
  lemma: string;
  strong: number | null;
  flags: string[];
}

/**
 * `lookup-lemma`: the lemma for TEXT, or null. FORMS maps an accented form
 * (spellingKey) and STRIPPED a foldKey to (lemma . strong) counts. An exact
 * form gives its most frequent entry, flagged "lemma?" if the form has more
 * than one lemma; failing that, a stripped key with only one lemma gives its
 * most frequent entry, always flagged "lemma?".
 */
export function lookupLemma(
  forms: LemmaTable,
  stripped: LemmaTable,
  text: string
): LemmaMatch | null {
  const lemmasOf = (table: EqualMap<LemmaEntry, number>) =>
    new Set(table.keys().map(([lemma]) => lemma)).size;
  const exact = forms.get(spellingKey(text));
  if (exact !== undefined) {
    const [[lemma, strong]] = mostFrequent(exact)!;
    return { lemma, strong, flags: lemmasOf(exact) > 1 ? ["lemma?"] : [] };
  }
  const loose = stripped.get(foldKey(text));
  if (loose === undefined || lemmasOf(loose) !== 1) return null;
  const [[lemma, strong]] = mostFrequent(loose)!;
  return { lemma, strong, flags: ["lemma?"] };
}

/** `lemmatize`: W with the lemma lookupLemma finds for its text, and that match's flags. */
export function lemmatize(forms: LemmaTable, stripped: LemmaTable, w: Word): Word {
  const found = lookupLemma(forms, stripped, w.word);
  return found === null
    ? w
    : addFlags(wordWith(w, { lemma: found.lemma, strong: found.strong }), found.flags);
}

// ---- LXX: our Swete transcription (data/sources/swete/NN-<id>.tsv) ---------

/**
 * `read-transcription`: the verses of a transcription file, each keyed
 * [chapter, verse] with its raw tokens (the NFC text split at whitespace).
 * Columns: chapter, verse, text; header row first. A verse with no tokens is
 * left out.
 */
export function readTranscription(path: string): Verse<readonly [string, string], string>[] {
  const lines = readLines(path);
  if (lines.length === 0) throw new Error(`read-transcription: ${path} is empty`);
  return lines.slice(1).flatMap((line) => {
    const fields = splitTab(line);
    if (fields.length < 3) {
      throw new Error(`expected chapter<TAB>verse<TAB>text in ${path} ${JSON.stringify(line)}`);
    }
    const [chapter, verse, text] = fields;
    const tokens = stringTokenize(text.normalize("NFC"));
    return tokens.length
      ? [{ key: [stringTrimBoth(chapter), stringTrimBoth(verse)] as const, items: tokens }]
      : [];
  });
}

function isSiglum(c: string): boolean {
  // Editorial sigla such as ⸂ ⸃ ⸆ (U+2E00-U+2E0F).
  const i = c.codePointAt(0) ?? 0;
  return i >= 0x2e00 && i <= 0x2e0f;
}

const isBracket = (c: string) => c === "[" || c === "]";

/**
 * A raw token as [pre, word, post, flags]; word is "" when the token holds no
 * Greek (a bare siglum or stray punctuation).
 */
function cleanToken(tok: string): [string, string, string, string[]] {
  const cs = Array.from(tok);
  const flags = [
    ...(cs.some(isSiglum) ? ["siglum"] : []),
    ...(cs.some(isBracket) ? ["bracket"] : []),
  ];
  const [pre, word, post] = splitPunct(cs.filter((c) => !isSiglum(c) && !isBracket(c)).join(""));
  return [pre, normalizeElision(word), post, flags];
}

/**
 * `lxx-verse-words`: the word rows for one verse's raw tokens. Tokens
 * without Greek are dropped; their flags and punctuation go to the previous
 * word (at verse start their flags go to the next word, and their
 * punctuation is lost).
 */
export function lxxVerseWords(tokens: readonly string[]): Word[] {
  const acc: Word[] = [];
  let pending: string[] = [];
  for (const [pre, word, post, flags] of tokens.map(cleanToken)) {
    if (word !== "") {
      acc.push(makeWord(pre, word, post, "", null, "", [...pending, ...flags]));
      pending = [];
    } else if (acc.length) {
      const last = acc[acc.length - 1];
      acc[acc.length - 1] = addFlags(wordWith(last, { post: last.post + pre + post }), [
        ...pending,
        ...flags,
      ]);
      pending = [];
    } else {
      pending = [...pending, ...flags];
    }
  }
  if (acc.length && pending.length) acc[acc.length - 1] = addFlags(acc[acc.length - 1], pending);
  return acc;
}

/** One row of decapitalize's report: the verse key, word number, the capitals, and what became of them. */
export interface CapsReport<K> {
  key: K;
  n: number;
  capitals: string;
  status: "restored" | "unresolved";
  restored: string;
}

/**
 * Whether WORD is a crasis with a coronis (ταὐτά, κἀγώ, τἀληθές): a
 * breathing after a consonant, never at a word's start. A crasis is no
 * spelling of a capitalized opening (1 Macc's ταὐτά would leave Exodus's
 * ΤΑΥΤΑ two spellings).
 */
export function hasCoronis(word: string): boolean {
  // (a consonant before the letter that carries the breathing: ῥῆμα's ρ
  // carries its own)
  let before = false;
  let seen = false;
  for (const c of word.normalize("NFD")) {
    if (c === "\u0313" || c === "\u0314") {
      if (before) return true;
    } else if (isCharAlphabetic(c)) {
      before = seen;
      if (!/[αεηιουωΑΕΗΙΟΥΩ]/u.test(c)) seen = true;
    }
  }
  return false;
}

/**
 * `decapitalize`: Swete's capitalized chapter openings restored where the
 * word has exactly one known accented spelling (flagged "decap"; the rest
 * flagged "caps"). SPELLINGS (foldKey → spellings, see indexSpelling) comes
 * pre-seeded with other corpora; the non-capital words of VERSES are added to
 * it. Returns the verses and a report row for every word in capitals.
 */
export function decapitalize<K>(
  verses: readonly Verse<K, Word>[],
  spellings: SpellingTable<string>
): { verses: Verse<K, Word>[]; report: CapsReport<K>[] } {
  for (const { items } of verses) {
    for (const w of items)
      if (!isAllCaps(w.word) && !hasCoronis(w.word))
        indexSpelling(spellings, foldKey(w.word), w.word);
  }
  const report: CapsReport<K>[] = [];
  const result = verses.map(({ key, items }) => {
    const last = items.length - 1;
    return {
      key,
      items: items.map((w, n) => {
        if (!isAllCaps(w.word)) return w;
        const found = uniqueSpelling(spellings, foldKey(w.word), { accentlessMisprints: true });
        report.push({
          key,
          n: n + 1,
          capitals: w.word,
          status: found !== null ? "restored" : "unresolved",
          restored: found ?? "",
        });
        if (found === null) return addFlags(w, ["caps"]);
        const s = contextualAccent(found, n === last);
        return addFlags(wordWith(w, { word: n === 0 ? capitalizeFirst(s) : s }), ["decap"]);
      }),
    };
  });
  return { verses: result, report };
}

// ---- Files -----------------------------------------------------------------

/**
 * PATH's text as Guile reads it (call-with-input-file and get-string-all,
 * UTF-8): a byte order mark at the very start is consumed by the port.
 */
export function readText(path: string): string {
  const text = readFileSync(path, "utf8");
  return text.startsWith("\ufeff") ? text.slice(1) : text;
}

/**
 * `read-lines`: the non-empty lines of PATH (UTF-8), with any BOM and
 * carriage returns removed. (As in Guile, where the port drops one BOM and
 * read-lines another, up to two leading BOMs go.)
 */
export function readLines(path: string): string[] {
  let text = readText(path);
  if (text.startsWith("\ufeff")) text = text.slice(1);
  return text
    .replaceAll("\r", "")
    .split("\n")
    .filter((l) => l !== "");
}

/** `split-tab`: LINE's tab-separated fields (empty fields kept). */
export function splitTab(line: string): string[] {
  return line.split("\t");
}

/**
 * `write-if-changed`: write TEXT to PATH (making its directory) unless it
 * already holds it (a leading BOM in the file is not compared, as Guile's
 * port drops it). Returns "unchanged", "wrote", or "stale" (CHECK set and
 * the file differs or is missing; nothing is written).
 */
export function writeIfChanged(
  path: string,
  text: string,
  check: boolean
): "unchanged" | "wrote" | "stale" {
  const existing = existsSync(path) ? readText(path) : null;
  if (existing === text) return "unchanged";
  if (check) return "stale";
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return "wrote";
}
