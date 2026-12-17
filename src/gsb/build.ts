// The `make gsb` command: build the Greek Source Bible word tables
// (data/greek/NN-<id>.tsv), the reports (data/reports/*.tsv) and the Strong's
// lexicon (data/lexicon/strongs.tsv) from the pinned sources under
// data/sources/; with --check (`make gsb/check`), write nothing and fail if
// any committed output is out of date. Deterministic: a file whose content
// would not change is left untouched. The formats are documented in
// data/README.md.
//
// The New Testament is Nestle 1904 (text, lemmas, Strong's numbers, parsing)
// with the longer Textus Receptus (Scrivener 1894) readings merged in, their
// accents taken from Robinson-Pierpont; the Old Testament is our own Swete
// transcription (data/sources/swete/), decapitalized and lemmatized from the
// New Testament's forms; the lexicon joins Dodson's glosses to Strong's
// dictionary.
//
// Ported from scripts/gsb-build.scm and scripts/gsb-build.sh in
// jamesaorson/ursinia; every output file, message and exit code must stay
// identical, with the data's directory gsb/ read as data/ and the commands
// named as they are run here (npm run gsb:build, gsb:fetch). One addition:
// before reading anything, the build checks the sources it reads against
// data/sources/SHA256SUMS (see ./fetch.js), so it cannot silently build from
// files other than the pinned ones. The shared helpers are in ./core.js
// (scripts/lib/gsb.scm). Run as `npm run gsb:build` (`-- --check`) or
// `make gsb` (`make gsb/check`). Like gsb-build.sh it first moves to the repo
// root; `build` itself reads and writes under the current directory, so a
// test can run it on a copy of the data.
//
// Guile hash tables iterate in hash order; EqualMap iterates in insertion
// order. Nothing here depends on the order: every table that is read in
// iteration order is either summed, or sorted (mostFrequent, uniqueSpelling,
// the unmatched-forms report) before it is used.

import { existsSync, readdirSync, unlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  bookTable,
  byCountThenKey,
  compareKey,
  decapitalize,
  diffHunks,
  dropThrowback,
  foldKey,
  graveToAcute,
  hashInc,
  hashToSortedAlist,
  indexSpelling,
  isCapitalized,
  lcsOps,
  type LemmaEntry,
  type LemmaTable,
  lemmatize,
  type LcsOp,
  type Hunk,
  lxxVerseWords,
  makeWord,
  mostFrequent,
  normalizeElision,
  percent,
  readLines,
  readText,
  readTranscription,
  type SpellingTable,
  spellingKey,
  splitPunct,
  splitTab,
  strongLabel,
  translitToGreek,
  tsvLines,
  uniqueSpelling,
  contextualAccent,
  type Verse,
  type Word,
  wordWith,
  addFlags,
  writeIfChanged,
} from "./core.js";
import { verifySources } from "./fetch.js";
import {
  EqualMap,
  isCharAlphabetic,
  type SchemeValue,
  stringDowncase,
  stringLess,
  stringTokenize,
  stringTrimBoth,
  writeString,
} from "./guile.js";
import { bookField, bookFileStem, type BookRow, readBooks } from "./translation.js";
import { lucianicBuildOutputs } from "./lucianic.js";
import { ourTextOutputs } from "./our-text.js";
import { B_ALONE, bAloneReport, UNRESOLVED, unresolvedReport } from "./witnesses.js";
import { BM_B_ALONE, bmBAloneReport } from "./brooke-mclean.js";
import { B_ALONE_COUNTS, B_ALONE_REVIEW, bAloneReview } from "./b-alone-review.js";

const PROGRAM = "gsb-build";

/** What a run printed and its exit code. */
export interface BuildResult {
  stdout: string;
  stderr: string;
  code: number;
}

class Exit extends Error {
  constructor(readonly code: number) {
    super(`exit ${code}`);
  }
}

/** Where a run's messages go. */
interface Io {
  out: string[];
  err: string[];
}

function usage(): string {
  return (
    "Usage: npm run gsb:build [-- OPTIONS]\n\n" +
    "Build data/greek/*.tsv (one row per Greek word) and data/reports/ from the\n" +
    "sources in data/sources/ (download them first with `make gsb/fetch`).\n\n" +
    "Options:\n" +
    "  -h, --help    Show this help\n" +
    "  -c, --check   Write nothing; exit non-zero if any output is out of date\n\n" +
    "Examples:\n" +
    "  make gsb          Build\n" +
    "  make gsb/check    Verify the committed output is current\n"
  );
}

/** A fatal error: `die` prints "gsb-build: MESSAGE" and exits 1. */
class Die extends Error {}

function die(message: string): never {
  throw new Die(message);
}

/** `source`: the path of source file PATH under data/sources/, which must exist. */
function source(path: string): string {
  const full = "data/sources/" + path;
  if (!existsSync(full)) {
    die(`source missing: ${full}\n  run \`make gsb/fetch\` to download the pinned sources`);
  }
  return full;
}

const INTEGER = /^[+-]?[0-9]+$/;

/**
 * Guile's `string->number` on the strings the sources hold: a decimal
 * integer, else null. Anything else Guile would read as a number (a
 * decimal fraction, a rational, an exponent, a radix prefix) is refused
 * loudly rather than guessed at; no source has one where a number is read.
 */
export function stringToNumber(s: string): number | null {
  if (INTEGER.test(s)) return Number(s);
  if (/^[+-]?(\.?[0-9]|inf\.0|nan\.0)|^#[xXbBoOdDeEiI]/.test(s)) {
    throw new Error(`gsb-build: ${JSON.stringify(s)} is a number this port does not read`);
  }
  return null;
}

/** `parse-strong`: the Strong's number of a Nestle strongs field ("1061&5712" → 1061), or null. */
export function parseStrong(s: string): number | null {
  const n = stringToNumber(s.split("&")[0]);
  return n !== null && n > 0 ? n : null;
}

// ---- Verse keys ------------------------------------------------------------

/** A (chapter . verse) key of the New Testament sources. */
type Key = readonly [chapter: number, verse: number];

const id = (k: Key): string => `${k[0]}:${k[1]}`;

/** `key<?` */
function keyLess(a: Key, b: Key): boolean {
  return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
}

/** Guile's `alist->hash-table` as gsb-build.scm defines it: the last pair for a key wins. */
function byKey<T>(verses: readonly Verse<Key, T>[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const v of verses) m.set(id(v.key), v.items);
  return m;
}

// ---- Books -----------------------------------------------------------------

/** `book-sources`: source name → codes, from the source column ("nestle:Matt tr:MT rp:MAT"). */
export function bookSources(book: BookRow): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const item of stringTokenize(bookField(book, "source"))) {
    const parts = item.split(":");
    // assoc-ref finds the first entry of a name.
    if (!m.has(parts[0])) m.set(parts[0], (parts[1] ?? "").split(","));
  }
  return m;
}

function bookPath(b: BookRow): string {
  return `data/greek/${bookFileStem(b)}.tsv`;
}

function lxxPath(b: BookRow): string {
  return `data/sources/swete/${bookFileStem(b)}.tsv`;
}

// ---- Nestle 1904 (NT base) -------------------------------------------------

/**
 * `read-nestle`: book code → its verses in order, each a list of word rows.
 * A verse is a run of consecutive rows with the same reference.
 */
export function readNestle(): Map<string, Verse<Key, Word>[]> {
  const books = new Map<string, Verse<Key, Word>[]>();
  const path = source("nestle1904/Nestle1904.csv");
  for (const line of readLines(path).slice(1)) {
    const fields = splitTab(line);
    if (fields.length < 6)
      throw new Error(`gsb-build: no match for ${writeString(line)} in ${path}`);
    const [ref, text, morph, , strong, lemma] = fields;
    const space = ref.indexOf(" ");
    const code = ref.slice(0, space);
    const cv = ref
      .slice(space + 1)
      .split(":")
      .map((s) => stringToNumber(s));
    const key: Key = [cv[0]!, cv[1]!];
    const [pre, word, post] = splitPunct(text);
    // Nestle lemmas spell acute as oxia (U+1F7x).
    const row = makeWord(
      pre,
      normalizeElision(word),
      post,
      lemma.normalize("NFC"),
      parseStrong(strong),
      morph,
      []
    );
    let verses = books.get(code);
    if (verses === undefined) books.set(code, (verses = []));
    const last = verses[verses.length - 1];
    if (last !== undefined && last.key[0] === key[0] && last.key[1] === key[1])
      last.items.push(row);
    else verses.push({ key, items: [row] });
  }
  return books;
}

// ---- Robinson's Textus Receptus (Scrivener 1894 readings) ------------------

/** A TR word: unaccented Greek, Strong's number and parsing (null for none). */
type TrWord = [greek: string, strong: number | null, morph: string | null];

/** `verse-marker?`: a token like 3:16. */
function isVerseMarker(tok: string): boolean {
  return tok.includes(":") && Array.from(tok).every((c) => c === ":" || /^\p{Nd}$/u.test(c));
}

/** Guile's `string-trim-both` with a character set: S without leading and trailing CHARS. */
function trimChars(s: string, chars: string): string {
  const cs = Array.from(s);
  let i = 0;
  let j = cs.length;
  while (i < j && chars.includes(cs[i])) i++;
  while (j > i && chars.includes(cs[j - 1])) j--;
  return cs.slice(i, j).join("");
}

/**
 * `read-tr`: the verses of TR book CODE, each a list of [greek, strong,
 * morph]. Where the file gives | A | B | the B reading (Scrivener 1894) is
 * taken.
 */
export function readTr(code: string): Verse<Key, TrWord>[] {
  const toks = stringTokenize(readLines(source(`tr/${code}.UTR`)).join(" "));
  let state: "text" | "a" | "b" = "text";
  let key: Key | null = null;
  let words: TrWord[] = [];
  const verses: Verse<Key, TrWord>[] = [];
  const close = () => {
    if (key !== null) verses.push({ key, items: words });
  };
  // Attach a Strong's number or parsing to the latest word that lacks one.
  const tagLast = (field: "strong" | "morph", value: number | string) => {
    const last = words[words.length - 1];
    if (last === undefined) return;
    if (field === "strong" && last[1] === null) last[1] = value as number;
    else if (field === "morph" && last[2] === null) last[2] = value as string;
  };
  for (const tok of toks) {
    if (tok === "|") {
      state = state === "text" ? "a" : state === "a" ? "b" : "text";
    } else if (state === "a" || tok.startsWith("(")) {
      // the A reading, or a (note)
    } else if (isVerseMarker(tok)) {
      const cv = tok.split(":").map((s) => stringToNumber(s));
      close();
      key = [cv[0]!, cv[1]!];
      words = [];
    } else if (tok.startsWith("{")) {
      tagLast("morph", trimChars(tok, "{}"));
    } else {
      const n = stringToNumber(tok);
      if (n !== null) {
        tagLast("strong", n);
      } else {
        const greek = translitToGreek(tok);
        if (greek === null) die(`unexpected token ${writeString(tok)} in tr/${code}.UTR`);
        words.push([greek, null, null]);
      }
    }
  }
  close();
  return verses;
}

// ---- Robinson-Pierpont (accent source only) --------------------------------

/** `strip-braces`: an RP verse without its {...} apparatus notes. */
export function stripBraces(s: string): string {
  let depth = 0;
  let out = "";
  for (const c of s) {
    if (c === "{") depth++;
    else if (c === "}") depth = Math.max(0, depth - 1);
    else if (depth === 0) out += c;
  }
  return out;
}

/** `read-rp`: "chapter:verse" → the accented words of that verse, from RP files CODES. */
export function readRp(codes: readonly string[]): Map<string, string[]> {
  const verses = new Map<string, string[]>();
  for (const code of codes) {
    for (const line of readLines(source(`rp/${code}.csv`)).slice(1)) {
      const c1 = line.indexOf(",");
      const c2 = line.indexOf(",", c1 + 1);
      const k = id([stringToNumber(line.slice(0, c1))!, stringToNumber(line.slice(c1 + 1, c2))!]);
      const text = stripBraces(trimChars(line.slice(c2 + 1), '"'));
      const words = stringTokenize(text)
        .map((t) => normalizeElision(splitPunct(t)[1]))
        .filter((w) => Array.from(w).some(isCharAlphabetic));
      verses.set(k, [...(verses.get(k) ?? []), ...words]);
    }
  }
  return verses;
}

// ---- NT-derived lexical tables (CC0 / public domain data only) -------------

/** The tables build-lexicon returns. */
export interface Lexicon {
  /** Strong's number → most frequent Nestle lemma. */
  strongToLemma: Map<number, string>;
  /** Accented form (spellingKey) → (lemma . strong) → count. */
  forms: LemmaTable;
  /** foldKey → (lemma . strong) → count, TR forms added. */
  stripped: LemmaTable;
}

function countIn<K extends SchemeValue, V extends SchemeValue>(
  table: EqualMap<K, EqualMap<V, number>>,
  key: K,
  value: V
): void {
  let inner = table.get(key);
  if (inner === undefined) table.set(key, (inner = new EqualMap()));
  hashInc(inner, value);
}

/** `build-lexicon` */
export function buildLexicon(
  nestle: Map<string, Verse<Key, Word>[]>,
  trBooks: readonly Verse<Key, TrWord>[][]
): Lexicon {
  const byStrong = new EqualMap<number, EqualMap<string, number>>();
  const forms: LemmaTable = new EqualMap();
  const stripped: LemmaTable = new EqualMap();
  for (const verses of nestle.values()) {
    for (const { items } of verses) {
      for (const w of items) {
        const entry: LemmaEntry = [w.lemma, w.strong];
        if (w.strong !== null) countIn(byStrong, w.strong, w.lemma);
        countIn(forms, spellingKey(w.word), entry);
        countIn(stripped, foldKey(w.word), entry);
      }
    }
  }
  const strongToLemma = new Map<number, string>();
  for (const [strong, lemmas] of byStrong.entries()) {
    strongToLemma.set(strong, mostFrequent(lemmas)![0]);
  }
  for (const verses of trBooks) {
    for (const { items } of verses) {
      for (const [greek, strong] of items) {
        const lemma = strong !== null ? strongToLemma.get(strong) : undefined;
        if (lemma !== undefined) countIn(stripped, foldKey(greek), [lemma, strong]);
      }
    }
  }
  return { strongToLemma, forms, stripped };
}

// ---- NT merge: Nestle 1904 base + longer TR readings ------------------------

const trKey = (w: TrWord): string => compareKey(w[0]);
const baseKey = (w: Word): string => compareKey(w.word);

type Keyed = readonly [key: string, strong: number | null];

function cpLength(s: string): number {
  return Array.from(s).length;
}

function firstTwo(s: string): string {
  return Array.from(s).slice(0, 2).join("");
}

/**
 * `same-word?`: the pairing weight of base word B and TR word T, each
 * [compare key, strong]: equal letters (after the spelling-noise folding in
 * compareKey) and Strong's number 3, equal letters 2 (Luke 2:38 αὕτη αὐτῇ:
 * the base αὐτῇ pairs with the TR αὐτῇ, not αὕτη), the same Strong's number
 * with the same first two letters 1 (Δαυείδ/δαβιδ), else no match.
 */
export function sameWord(b: Keyed, t: Keyed): number | false {
  const letters = b[0] === t[0];
  const strong = b[1] !== null && b[1] === t[1];
  if (letters && strong) return 3;
  if (letters) return 2;
  if (strong) {
    const lb = cpLength(b[0]);
    const lt = cpLength(t[0]);
    if (lb >= 2 && lt >= 2 && Math.abs(lb - lt) <= 2 && firstTwo(b[0]) === firstTwo(t[0])) return 1;
  }
  return false;
}

/** `lcs-ratio` compared with 4/5: at least four fifths of KEYS are found, in order, in WINDOW. */
function lcsRatioAtLeastFourFifths(keys: readonly string[], window: readonly string[]): boolean {
  if (keys.length === 0) return false; // the ratio is 0
  const found = lcsOps(keys, window, (a, b) => a === b).filter((op) => op[0] === "=").length;
  return 5 * found >= 4 * keys.length;
}

/** `pos`: the part of speech of a Robinson parsing code (V-PAI-3S → V). */
function pos(morph: string | null): string {
  return (morph ?? "").split("-")[0];
}

function sortedStrings(xs: readonly string[]): string[] {
  return [...xs].sort((a, b) => (stringLess(a, b) ? -1 : stringLess(b, a) ? 1 : 0));
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** The spelling tables and case knowledge the TR accent repair draws on. */
export interface Spellings {
  /** (foldKey . strong) → Nestle spellings. */
  nestle: SpellingTable<readonly [string, number | null]>;
  /** foldKey → Nestle and RP spellings (and, later, Swete's). */
  any: SpellingTable<string>;
  /** spellingKeys of the words always written capitalized. */
  proper: Set<string>;
}

/**
 * `repair-accent`: the accented spelling for unaccented TR word GREEK, or
 * null: the one matching spelling in the same RP verse, else in the
 * neighboring RP verses (RP's verse breaks sometimes differ), else the one
 * Nestle spelling for these letters and Strong's number, else the one
 * Nestle/RP spelling for these letters.
 */
export function repairAccent(
  greek: string,
  strong: number | null,
  rpVerse: readonly string[],
  rpNear: readonly string[],
  sp: Spellings
): string | null {
  const key = foldKey(greek);
  // Nestle's spellings for these letters and this Strong's number, if any:
  // an RP candidate must be one of them (so εν for G1722 never becomes ἕν).
  const inner = strong !== null ? sp.nestle.get([key, strong]) : undefined;
  const known = inner !== undefined ? inner.keys().map(stringDowncase) : null;
  const plain = (w: string) => dropThrowback(graveToAcute(w));
  const oneIn = (words: readonly string[]): string | null => {
    const found: string[] = [];
    const seen = new Set<string>();
    for (const w of words) {
      if (foldKey(w) !== key) continue;
      if (known !== null && !known.includes(stringDowncase(plain(w)))) continue;
      const d = stringDowncase(plain(w));
      if (!seen.has(d)) {
        seen.add(d);
        found.push(w);
      }
    }
    if (found.length !== 1) return null;
    const s = plain(found[0]);
    return sp.proper.has(spellingKey(s)) ? s : stringDowncase(s);
  };
  return (
    oneIn(rpVerse) ??
    oneIn(rpNear) ??
    (strong !== null ? uniqueSpelling(sp.nestle, [key, strong], { clitics: true }) : null) ??
    uniqueSpelling(sp.any, key)
  );
}

/** What merge-book returns for one NT book. */
export interface MergedBook {
  rows: Verse<Key, Word>[];
  /** ref, kind, nestle1904, tr: the rows of data/reports/nt-variants.tsv. */
  variants: [string, string, string, string][];
  /** ref, n, word, strong: the rows of data/reports/nt-unaccented.tsv. */
  unaccented: [string, number, string, string][];
}

/**
 * `unmatched-base`: key → compare keys of the base words the TR does not
 * match in that verse: all of them where the TR lacks the verse, else those
 * in hunks the TR omits outright (PURE_ONLY) or omits or replaces.
 */
function unmatchedBase(
  keys: readonly Key[],
  base: Map<string, Word[]>,
  diffs: Map<string, { ops: LcsOp[]; hunks: Hunk[] }>,
  pureOnly: boolean
): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const key of keys) {
    const d = diffs.get(id(key));
    const b = base.get(id(key));
    m.set(
      id(key),
      b === undefined
        ? []
        : d === undefined
          ? b.map(baseKey)
          : d.hunks.flatMap(([, dels, ins]) =>
              ins.length === 0 || !pureOnly ? dels.map((i) => baseKey(b[i])) : []
            )
    );
  }
  return m;
}

/**
 * `merge-book`: merge one NT book. Pass 1 diffs every verse the two texts
 * share; pass 2 classifies the hunks. A TR insertion (or TR-only verse)
 * that matches Nestle words the TR lacks in a neighboring verse is a
 * verse-boundary difference ("moved"), not a longer reading, and the base is
 * kept.
 */
export function mergeBook(
  bookId: string,
  nestleVerses: readonly Verse<Key, Word>[],
  trVerses: readonly Verse<Key, TrWord>[],
  rp: Map<string, string[]>,
  sp: Spellings,
  strongToLemma: Map<number, string>
): MergedBook {
  const tr = byKey(trVerses);
  const base = byKey(nestleVerses);
  const seen = new Set<string>();
  const keys: Key[] = [];
  for (const { key } of [...nestleVerses, ...trVerses]) {
    if (!seen.has(id(key))) {
      seen.add(id(key));
      keys.push(key);
    }
  }
  keys.sort((a, b) => (keyLess(a, b) ? -1 : keyLess(b, a) ? 1 : 0));
  const diffs = new Map<string, { ops: LcsOp[]; hunks: Hunk[] }>();
  for (const key of keys) {
    const b = base.get(id(key));
    const t = tr.get(id(key));
    if (b !== undefined && t !== undefined) {
      const ops = lcsOps(
        b.map((w): Keyed => [baseKey(w), w.strong]),
        t.map((w): Keyed => [trKey(w), w[1]]),
        sameWord
      );
      diffs.set(id(key), { ops, hunks: diffHunks(ops) });
    }
  }
  const omitted = unmatchedBase(keys, base, diffs, true);
  const unmatched = unmatchedBase(keys, base, diffs, false);
  const variants: MergedBook["variants"] = [];

  const refOf = (key: Key) => `${bookId}.${key[0]}.${key[1]}`;
  const neighbors = (key: Key): Key[] => {
    const before = keys.filter((k) => keyLess(k, key));
    const after = keys.filter((k) => keyLess(key, k));
    return [...before.slice(before.length - Math.min(2, before.length)), ...after.slice(0, 2)];
  };
  // Short runs need a pure omission next door; longer runs and whole verses
  // may also match base words the TR replaced there (2 Cor 13:12-14).
  const isMoved = (tkeys: readonly string[], key: Key): boolean => {
    const pool = tkeys.length >= 3 ? unmatched : omitted;
    return lcsRatioAtLeastFourFifths(
      tkeys,
      neighbors(key).flatMap((k) => pool.get(id(k))!)
    );
  };
  const rpNear = (key: Key): string[] => [
    ...(rp.get(id([key[0], key[1] - 1])) ?? []),
    ...(rp.get(id([key[0], key[1] + 1])) ?? []),
  ];
  const restored = (key: Key, [greek, strong, morph]: TrWord): Word => {
    const accented = repairAccent(greek, strong, rp.get(id(key)) ?? [], rpNear(key), sp);
    return makeWord(
      "",
      accented ?? greek,
      "",
      strong !== null ? (strongToLemma.get(strong) ?? "") : "",
      strong,
      morph ?? "",
      accented !== null ? ["tr"] : ["tr", "accent?"]
    );
  };
  // Restored words: grave on an oxytone directly followed by another word.
  const settleAccents = (words: readonly Word[]): Word[] =>
    words.map((w, i) => {
      if (!w.flags.includes("tr") || w.flags.includes("accent?")) return w;
      const next = words[i + 1];
      const final = next === undefined || w.post !== "" || next.pre !== "";
      return wordWith(w, { word: contextualAccent(graveToAcute(w.word), final) });
    });
  const note = (key: Key, kind: string, baseWords: readonly Word[], trWords: readonly Word[]) => {
    variants.push([
      refOf(key),
      kind,
      baseWords.map((w) => w.pre + w.word + w.post).join(" "),
      settleAccents(trWords)
        .map((w) => w.word)
        .join(" "),
    ]);
  };

  const mergeVerse = (key: Key, bv: readonly Word[], tv: readonly TrWord[]): Word[] => {
    const { ops, hunks } = diffs.get(id(key))!;
    const lastBase = bv.length - 1;
    const removed = hunks.flatMap(([, dels]) => dels.map((i) => baseKey(bv[i])));
    // Base words paired with a differently spelled TR word (same Strong's):
    // a TR insertion of the same word is a misalignment, not a new reading.
    const loose = ops.flatMap((op) => {
      if (op[0] !== "=") return [];
      const k = baseKey(bv[op[1]]);
      return k !== trKey(tv[op[2]]) ? [k] : [];
    });
    // Base words the TR lacks outright, with their part of speech.
    const omits = hunks.flatMap(([, dels, ins]) =>
      ins.length === 0 ? dels.map((i) => [i, pos(bv[i].morph)] as const) : []
    );
    const restore = new Map<number, Word>();
    // [after, last inserted, length], latest first as the Guile conses them.
    const punctMoves: [number, number, number][] = [];
    // Matt 13:28 εἶπον αὐτῷ / αὐτῷ λέγουσιν: the TR word stands where the
    // base has a different word of the same part of speech one or two words
    // away, so it replaces that word rather than adding to it.
    const isSplitSubstitution = (after: number, ins: readonly number[]): boolean => {
      // |i - (after + 1/2)| <= 5/2, in integers.
      const near = omits.filter(([i]) => Math.abs(2 * i - 2 * after - 1) <= 5);
      return (
        near.length > 0 &&
        sameList(
          sortedStrings(near.map(([, p]) => p)),
          sortedStrings(ins.map((j) => pos(tv[j][2])))
        )
      );
    };
    for (const [after, dels, ins] of hunks) {
      const bw = dels.map((i) => bv[i]);
      const tw = ins.map((j) => restored(key, tv[j]));
      const tkeys = ins.map((j) => trKey(tv[j]));
      if (ins.length === 0) {
        note(key, "tr-omits", bw, []);
      } else if (dels.length > 0) {
        note(
          key,
          sameList(sortedStrings(bw.map(baseKey)), sortedStrings(tkeys)) ? "order" : "subst",
          bw,
          tw
        );
      } else if (tkeys.some((k) => removed.includes(k) || loose.includes(k))) {
        note(key, "order", [], tw);
      } else if (isMoved(tkeys, key)) {
        note(key, "moved", [], tw);
      } else if (isSplitSubstitution(after, ins)) {
        note(key, "subst-split", [], tw);
      } else {
        note(key, "insert", [], tw);
        ins.forEach((j, n) => restore.set(j, tw[n]));
        if (after >= 0 && bv[after].post !== "") {
          punctMoves.unshift([after, ins[ins.length - 1], ins.length]);
        }
      }
    }
    const words = ops.flatMap((op) => {
      if (op[0] === "+") {
        const w = restore.get(op[1]);
        return w === undefined ? [] : [w];
      }
      return [bv[op[1]]];
    });
    // Punctuation around an insertion that follows a punctuated base word. A
    // long insertion after anything but a comma is its own clause: the base
    // word keeps its mark (Matt 6:13 πονηροῦ. ὅτι ...), and at verse end the
    // insertion gets a copy (ἀμήν.). Otherwise the mark moves to the end of
    // the insertion (Rom 9:32 ἔργων νόμου·, Rev 22:21 πάντων ὑμῶν ἀμήν.).
    const edits = punctMoves.map(([after, j, len]) => {
      const donor = bv[after];
      const punct = donor.post;
      const clause = len >= 3 && punct.replace(/[ \t\n\v\f\r]+$/, "") !== ",";
      return {
        donor,
        receiver: restore.get(j),
        donorPost: clause ? punct : "",
        receiverPost: clause && after < lastBase ? "" : punct,
      };
    });
    return settleAccents(
      words.map((w) => {
        const asDonor = edits.find((e) => e.donor === w);
        const asReceiver = edits.find((e) => e.receiver === w);
        if (asDonor !== undefined) return wordWith(w, { post: asDonor.donorPost });
        if (asReceiver !== undefined && asReceiver.receiverPost !== "") {
          return addFlags(wordWith(w, { post: asReceiver.receiverPost }), ["punct"]);
        }
        return w;
      })
    );
  };

  const rows: Verse<Key, Word>[] = keys.flatMap((key): Verse<Key, Word>[] => {
    const b = base.get(id(key));
    const t = tr.get(id(key));
    if (t === undefined) return [{ key, items: b! }];
    if (b === undefined) {
      const words = t.map((w) => restored(key, w));
      if (isMoved(t.map(trKey), key)) {
        note(key, "moved-verse", [], words);
        return [];
      }
      note(key, "verse", [], words);
      return [{ key, items: settleAccents(words.map((w) => addFlags(w, ["tr-verse"]))) }];
    }
    return [{ key, items: mergeVerse(key, b, t) }];
  });
  const unaccented = rows.flatMap(({ key, items }) =>
    items.flatMap((w, i): MergedBook["unaccented"] =>
      w.flags.includes("accent?") ? [[refOf(key), i + 1, w.word, strongLabel(w.strong)]] : []
    )
  );
  return { rows, variants, unaccented };
}

// ---- Lexicon: data/lexicon/strongs.tsv (Dodson + Strong's, both CC0/PD) ----

/** `unquote-csv`: a CSV field without its surrounding quotes, "" read as ". */
export function unquoteCsv(field: string): string {
  const s = stringTrimBoth(field);
  const cs = Array.from(s);
  if (cs.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    return cs.slice(1, -1).join("").replaceAll('""', '"');
  }
  return s;
}

/** `read-dodson`: Strong's number → [brief, longer] (the first row for a number). */
export function readDodson(): Map<number, [string, string]> {
  const table = new Map<number, [string, string]>();
  for (const line of readLines(source("dodson/dodson.csv")).slice(1)) {
    const fields = splitTab(line).map(unquoteCsv);
    if (fields.length < 5) continue;
    const n = stringToNumber(fields[0]);
    if (n !== null && !table.has(n)) table.set(n, [fields[3], fields[4]]);
  }
  return table;
}

/**
 * `xml-text`: the plain text of an XML fragment: <strongsref strongs="N"/>
 * becomes GN, other tags are dropped, whitespace is collapsed.
 */
export function xmlText(s: string): string {
  const t = s
    .replace(/<strongsref[^>]*strongs="0*([0-9]+)"[^>]*\/>/g, "G$1")
    .replace(/<[^>]*>/g, "")
    .replaceAll("&amp;", "&");
  return stringTokenize(t).join(" ");
}

/** `read-strongs`: Strong's number → [headword, definition] (the last entry for a number). */
export function readStrongs(): Map<number, [string, string]> {
  const table = new Map<number, [string, string]>();
  const text = readLines(source("strongs/strongsgreek.xml")).join("\n");
  // POSIX regexps (Guile's) match leftmost-longest; for these patterns the
  // backtracking greedy match finds the same text: an entry cannot contain
  // "</e", and the definition runs to its entry's last </strongs_def>.
  for (const m of text.matchAll(/<entry strongs="0*([0-9]+)">(?:[^<]|<[^/]|<\/[^e])*<\/entry>/g)) {
    const entry = m[0];
    const head = /unicode="([^"]*)"/.exec(entry);
    const def = /<strongs_def>(.*)<\/strongs_def>/s.exec(entry);
    table.set(Number(m[1]), [head ? head[1].normalize("NFC") : "", def ? xmlText(def[1]) : ""]);
  }
  return table;
}

/** `lexicon-table`: the text of data/lexicon/strongs.tsv. */
export function lexiconTable(strongToLemma: Map<number, string>): string {
  const dodson = readDodson();
  const strongs = readStrongs();
  const rows: string[][] = [];
  for (let n = 1; n <= 5624; n++) {
    const d = dodson.get(n);
    const s = strongs.get(n);
    if (d === undefined && s === undefined) continue;
    const dodsonDef = d !== undefined && d[1] !== "";
    rows.push([
      strongLabel(n),
      strongToLemma.get(n) ?? (s ? s[0] : ""),
      s ? s[0] : "",
      d ? d[0] : "",
      dodsonDef ? d[1] : s ? s[1] : "",
      dodsonDef ? "dodson" : s ? "strongs" : "",
    ]);
  }
  return tsvLines(
    ["strong", "lemma", "strongs_headword", "gloss", "definition", "definition_source"],
    rows
  );
}

// ---- Main ------------------------------------------------------------------

/**
 * Parse the command line as getopt-long does for -h/--help and -c/--check:
 * the options, or the first unknown option as getopt-long names it.
 */
function parseArgs(
  args: readonly string[]
): { help: boolean; check: boolean; rest: string[] } | string {
  let help = false;
  let check = false;
  const rest: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--") {
      rest.push(...args.slice(i + 1));
      break;
    }
    if (a === "--help") help = true;
    else if (a === "--check") check = true;
    else if (a.startsWith("--")) {
      const name = a.split("=")[0];
      return name === "--help" || name === "--check"
        ? `option does not support argument: ${name}`
        : `no such option: ${name}`;
    } else if (a.startsWith("-") && a.length > 1) {
      for (const c of a.slice(1)) {
        if (c === "h") help = true;
        else if (c === "c") check = true;
        else return `no such option: -${c}`;
      }
    } else rest.push(a);
  }
  return { help, check, rest };
}

/**
 * The build's main (gsb-build.scm's `main`): run it with ARGS (the command
 * line after the program name) on the data under the current directory.
 */
export function build(args: string[]): BuildResult {
  const io: Io = { out: [], err: [] };
  const result = (code: number): BuildResult => ({
    stdout: io.out.join(""),
    stderr: io.err.join(""),
    code,
  });
  try {
    main(args, io);
    return result(0);
  } catch (e) {
    if (e instanceof Exit) return result(e.code);
    if (e instanceof Die) {
      io.err.push(`${PROGRAM}: ${e.message}\n`);
      return result(1);
    }
    throw e;
  }
}

function main(args: string[], io: Io): void {
  const options = parseArgs(args);
  if (typeof options === "string") {
    // getopt-long's own message names the script it runs in; the script here
    // is this file.
    io.err.push(`src/gsb/build.ts: ${options}\n`);
    io.err.push(`${PROGRAM}: unknown option\n\n` + usage());
    throw new Exit(2);
  }
  if (options.help) {
    io.out.push(usage());
    throw new Exit(0);
  }
  if (options.rest.length) {
    io.err.push(`${PROGRAM}: unexpected arguments (${options.rest.join(" ")})\n\n` + usage());
    throw new Exit(2);
  }
  const bad = verifySources("data/sources");
  if (bad !== null) die(bad);

  const books = readBooks();
  const ntBooks = books.filter((b) => bookField(b, "testament") === "NT");
  const otBooks = books.filter((b) => bookField(b, "testament") === "OT");
  const nestle = readNestle();
  const trBooks = ntBooks.map((b) => readTr(bookSources(b).get("tr")![0]));
  const rps = ntBooks.map((b) => readRp(bookSources(b).get("rp")!));
  const sp: Spellings = { nestle: new EqualMap(), any: new EqualMap(), proper: new Set() };
  const caseSeen = new Map<string, boolean>();
  const outputs: [string, string][] = [];
  const output = (path: string, text: string) => outputs.push([path, text]);
  const see = (s: string) => {
    indexSpelling(sp.any, foldKey(s), s);
    const k = spellingKey(s);
    caseSeen.set(k, (caseSeen.get(k) ?? true) && isCapitalized(s));
  };
  for (const verses of nestle.values()) {
    for (const { items } of verses) {
      for (const w of items) {
        indexSpelling(sp.nestle, [foldKey(w.word), w.strong], w.word);
        see(w.word);
      }
    }
  }
  for (const rp of rps) for (const words of rp.values()) words.forEach(see);
  const { strongToLemma, forms, stripped } = buildLexicon(nestle, trBooks);

  // ---------------- NT
  io.out.push("NT: merging Nestle 1904 with the Textus Receptus\n");
  for (const [k, alwaysCap] of caseSeen) if (alwaysCap) sp.proper.add(k);
  const allVariants: SchemeValue[][] = [];
  const allUnaccented: SchemeValue[][] = [];
  ntBooks.forEach((b, i) => {
    const code = bookSources(b).get("nestle")![0];
    const verses = nestle.get(code) ?? die(`Nestle1904 has no book ${code}`);
    const merged = mergeBook(bookField(b, "id"), verses, trBooks[i], rps[i], sp, strongToLemma);
    output(bookPath(b), bookTable(bookField(b, "id"), merged.rows));
    allVariants.push(...merged.variants);
    allUnaccented.push(...merged.unaccented);
  });
  output(
    "data/reports/nt-variants.tsv",
    tsvLines(["ref", "kind", "nestle1904", "tr"], allVariants)
  );
  output("data/reports/nt-unaccented.tsv", tsvLines(["ref", "n", "word", "strong"], allUnaccented));

  // ---------------- Lexicon
  output("data/lexicon/strongs.tsv", lexiconTable(strongToLemma));

  // ---------------- LXX
  const present = otBooks.filter((b) => existsSync(lxxPath(b)));
  const tagged0 = present.flatMap((b) =>
    readTranscription(lxxPath(b)).map(({ key, items }) => ({
      key: [bookField(b, "id"), key] as const,
      items: lxxVerseWords(items),
    }))
  );
  io.out.push(`LXX: ${present.length} of ${otBooks.length} books transcribed\n`);
  // Decapitalize over the whole transcribed corpus at once, so every book's
  // spellings count; sp.any already holds the NT's.
  const { verses: tagged, report: capsReport } = decapitalize(tagged0, sp.any);
  const unmatchedForms = new EqualMap<string, number>();
  const allTypes = new Set<string>();
  const allTyped = new Set<string>();
  type Coverage = [string, string, number, number, number, number, number];
  const coverage: Coverage[] = otBooks.map((b): Coverage => {
    const bid = bookField(b, "id");
    const verses = tagged
      .filter(({ key: [vid] }) => vid === bid)
      .map(({ key: [, key], items }) => ({
        key,
        items: items.map((w) => lemmatize(forms, stripped, w)),
      }));
    if (!present.includes(b)) return [bid, "not yet transcribed", 0, 0, 0, 0, 0];
    const words = verses.flatMap((v) => v.items);
    const types = new Set<string>();
    const typed = new Set<string>();
    output(bookPath(b), bookTable(bid, verses));
    for (const w of words) {
      const k = spellingKey(w.word);
      types.add(k);
      allTypes.add(k);
      if (w.lemma === "") hashInc(unmatchedForms, k);
      else {
        typed.add(k);
        allTyped.add(k);
      }
    }
    return [
      bid,
      "transcribed",
      words.length,
      words.filter((w) => w.lemma !== "").length,
      words.filter((w) => w.strong !== null).length,
      types.size,
      typed.size,
    ];
  });
  const row = ([bid, status, tokens, lemma, strong, types, typed]: Coverage): SchemeValue[] => [
    bid,
    status,
    tokens,
    lemma,
    percent(lemma, tokens),
    strong,
    percent(strong, tokens),
    types,
    typed,
    percent(typed, types),
  ];
  const sum = (i: number) => coverage.reduce((acc, r) => acc + (r[i] as number), 0);
  output(
    "data/reports/lxx-coverage.tsv",
    tsvLines(
      [
        "book",
        "status",
        "tokens",
        "with_lemma",
        "lemma_pct",
        "with_strong",
        "strong_pct",
        "types",
        "types_with_lemma",
        "type_pct",
      ],
      [
        ...coverage.map(row),
        row(["TOTAL", "", sum(2), sum(3), sum(4), allTypes.size, allTyped.size]),
      ]
    )
  );
  const top = hashToSortedAlist(unmatchedForms, byCountThenKey).slice(0, 200);
  output(
    "data/reports/lxx-unmatched-forms.tsv",
    tsvLines(
      ["rank", "form", "count"],
      top.map(([form, count], i) => [i + 1, form, count])
    )
  );
  output(
    "data/reports/lxx-capitals.tsv",
    tsvLines(
      ["ref", "n", "swete", "status", "restored"],
      capsReport.map(({ key: [bid, [ch, v]], n, capitals, status, restored }) => [
        `${bid}.${ch}.${v}`,
        n,
        capitals,
        status,
        restored,
      ])
    )
  );
  // Where B stands alone in Swete's apparatus (#217, ./witnesses.ts).
  output(B_ALONE, bAloneReport());
  // And in Brooke–McLean's notes, for Ruth and 1-4 Kingdoms (#217, ./brooke-mclean.ts).
  output(BM_B_ALONE, bmBAloneReport());
  // Swete's abbreviated readings left unresolved (#272, ./witnesses.ts).
  output(UNRESOLVED, unresolvedReport());
  // Our text, without the asterisked material (#222, ./our-text.ts).
  const greek = new Map(outputs);
  for (const [path, text] of ourTextOutputs((p) => greek.get(p) ?? "")) output(path, text);
  // Our text of Kingdoms: the Lucianic reading in the revised stretches (#222 rule 4, ./lucianic.ts).
  for (const [path, text] of lucianicBuildOutputs((p) => greek.get(p) ?? "")) output(path, text);
  // The B-alone rows outside the revised stretches, classed for the owner (#222 rule 5, ./b-alone-review.ts).
  const [review, reviewCounts] = bAloneReview((p) => greek.get(p) ?? readText(p));
  output(B_ALONE_REVIEW, review);
  output(B_ALONE_COUNTS, reviewCounts);
  writeOutputs(outputs, options.check, io);
}

/**
 * `write-outputs`: write each [path, text] that changed (nothing with
 * CHECK), remove (with CHECK, report) .tsv files in the output directories
 * the build no longer produces, and print what changed. With CHECK, any
 * difference exits 1.
 */
function writeOutputs(outputs: readonly [string, string][], check: boolean, io: Io): void {
  const expected = new Set(outputs.map(([p]) => p));
  const existing = ["data/greek", "data/reports", "data/lexicon"].flatMap((dir) =>
    existsSync(dir)
      ? readdirSync(dir)
          .filter((f) => f.endsWith(".tsv"))
          .sort()
          .map((f) => `${dir}/${f}`)
      : []
  );
  const stray = existing.filter((p) => !expected.has(p));
  const results = outputs.map(([path, text]) => [path, writeIfChanged(path, text, check)] as const);
  for (const p of stray) {
    io.out.push(`  ${p}: ${check ? "STRAY (no longer produced by the build)" : "removed"}\n`);
    if (!check) unlinkSync(p);
  }
  for (const [path, r] of results) if (r !== "unchanged") io.out.push(`  ${path}: ${r}\n`);
  const changed = stray.length + results.filter(([, r]) => r !== "unchanged").length;
  io.out.push(`${PROGRAM}: ${results.length} files, ${changed} changed\n`);
  if (check && (stray.length > 0 || results.some(([, r]) => r === "stale"))) {
    io.err.push(`${PROGRAM}: data/ output is out of date -- run \`make gsb\` to rebuild\n`);
    throw new Exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
  const { stdout, stderr, code } = build(process.argv.slice(2));
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exitCode = code;
}
