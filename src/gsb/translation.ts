// The Greek Source Bible's translation files and the checks on them: reading
// the book list and the Greek tables (data/books.tsv, data/greek/*.tsv), the
// concordance (data/lexicon/glosses/*.yaml), the readable layer's avoid list
// (data/lexicon/readable-avoid.yaml) and the chapter files
// (data/translation/NN-<id>/CCC.yaml), and checking each chapter against the
// Greek and the concordance. The format and the rules are in
// data/translation/README.md; ./check.ts is the command that runs them.
//
// Ported from scripts/lib/gsb-translation.scm in jamesaorson/ursinia; the
// messages must stay identical, word for word, with the data's directory
// gsb/ read as data/. Function names are the Guile names in camelCase (each
// doc comment gives the Guile name). Scheme data comes from ./sexp.js, so a
// datum is a Sym, string, integer, boolean or list, and Scheme's #f is
// `false`: as in Scheme, "" and 0 and the empty list count as true wherever
// the Guile tests a value (or, and, if). ~s and ~a in a Guile format string
// are sexp.js's write and display. Where Guile's string primitives differ
// from JavaScript's (per-character lowercasing, character classes, ASCII-only
// trimming, code point order) this goes through ./guile.js.
//
// What a malformed datum makes the Guile code throw (a lemma that is not a
// string in a (N sense "lemma") ref, an empty (readable), a --uses verse
// whose lemma names a word the verse does not have) throws here too; the
// messages of those crashes are Guile's backtraces and are not reproduced.
//
// The whole module is ported, exports included that the checker does not
// call itself (readGlossForms, checkGlosses, the ref and verse accessors):
// the database builder (scripts/lib/gsb-db.scm) and the scripted literal
// layer (scripts/lib/gsb-literal.scm) use them, and will import them from
// here. Nothing in the module renders pages.

import { existsSync, readdirSync } from "node:fs";
import { readLines, readText, splitTab } from "./core.js";
import {
  isCharAlphabetic,
  isCharUpperCase,
  stringDowncase,
  stringLess,
  stringTrimBoth,
} from "./guile.js";
import { readYamlForms } from "./data-yaml.js";
import { type Datum, display, equal, readAll, Sym, write } from "./sexp.js";

// ---- Scheme data -------------------------------------------------------------

/** Scheme's #f, the only false value. */
type F = false;

const isSym = (x: unknown, name: string): boolean => x instanceof Sym && x.name === name;
/** `pair?`: a non-empty list. */
const isPair = (x: unknown): x is Datum[] => Array.isArray(x) && x.length > 0;
/** `integer?` */
const isInteger = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x);
/** `eqv?` between a word number and any datum. */
const eqvNumber = (n: number | F, x: unknown): boolean => typeof x === "number" && n === x;
const nfc = (s: Datum): string => {
  // string-normalize-nfc, which throws on a non-string as Guile's does
  if (typeof s !== "string") throw new TypeError(`string-normalize-nfc: not a string: ${write(s)}`);
  return s.normalize("NFC");
};
/** `(sort XS string<?)`: XS sorted in place by code point. */
export const sortStrings = (xs: string[]): string[] =>
  xs.sort((a, b) => (stringLess(a, b) ? -1 : stringLess(b, a) ? 1 : 0));

/**
 * A Guile format directive ~p: "s" unless N is 1. (~:p is the same on the
 * argument before.)
 */
const plural = (n: number): string => (n === 1 ? "" : "s");

/** The files of directory DIR, as readdir lists them less . and .. */
const listDir = (dir: string): string[] => readdirSync(dir);

// ---- Books and Greek tables --------------------------------------------------

const BOOK_COLUMNS = [
  "nn",
  "id",
  "english",
  "greek",
  "testament",
  "deuterocanonical",
  "role",
  "source",
  "notes",
  "chapters",
] as const;

/** A row of data/books.tsv: its fields by column name (a short row lacks the last). */
export type BookRow = Partial<Record<(typeof BOOK_COLUMNS)[number], string>>;

/** `read-books`: rows of data/books.tsv as records keyed by column name. */
export function readBooks(): BookRow[] {
  return readLines("data/books.tsv")
    .slice(1)
    .map((line) => {
      const row: BookRow = {};
      splitTab(line).forEach((v, i) => {
        if (i < BOOK_COLUMNS.length) row[BOOK_COLUMNS[i]] = v;
      });
      return row;
    });
}

/** `book-field`: the book's FIELD, or "" if the row has none. */
export function bookField(book: BookRow, field: keyof BookRow): string {
  return book[field] ?? "";
}

/** `book-file-stem`: NN-<id>, the stem of the book's table and directories. */
export function bookFileStem(book: BookRow): string {
  return bookField(book, "nn") + "-" + bookField(book, "id");
}

/** `greek-table-path` */
export function greekTablePath(book: BookRow): string {
  return "data/greek/" + bookFileStem(book) + ".tsv";
}

/**
 * A word row of a Greek table (Guile: the list (n pre word post lemma strong
 * morph flags), read with word-n, word-pre*, word-text* ...). N is false when
 * the column is not an integer (Guile's string->number gives #f).
 */
export interface WordRow {
  n: number | F;
  pre: string;
  text: string;
  post: string;
  lemma: string;
  strong: string;
  morph: string;
  flags: string[];
}

/** A verse of a Greek table: its ref ("gen.1.1") and its words in order. */
export type TableVerse = [ref: string, words: WordRow[]];

/**
 * `read-greek-table`: the verses of a data/greek table in order. Rows of one
 * ref that are not consecutive make two verses, as in Guile.
 */
export function readGreekTable(path: string): TableVerse[] {
  const out: TableVerse[] = [];
  let current: TableVerse | null = null;
  for (const line of readLines(path).slice(1)) {
    const f = splitTab(line);
    if (f.length < 8) throw new Error(`malformed row in ${path} ${line}`);
    const [r, n, pre, text, post, lemma, strong, morph] = f;
    const flags = f.length < 9 || f[8] === "" ? [] : f[8].split(",");
    const row: WordRow = {
      n: /^[+-]?\d+$/.test(n) ? Number(n) : false,
      pre,
      text,
      post,
      lemma,
      strong,
      morph,
      flags,
    };
    if (current && current[0] === r) current[1].push(row);
    else {
      current = [r, [row]];
      out.push(current);
    }
  }
  return out;
}

// ---- Reading Scheme data files -----------------------------------------------

/**
 * `read-forms`: every top-level form in PATH, in order: a YAML data file's
 * entries as ./data-yaml.js maps them, or a Scheme file's forms. Throws when
 * the file is not valid YAML for its schema, or not Scheme data the reader
 * takes (Guile's read-error).
 */
export function readForms(path: string): Datum[] {
  return path.endsWith(".yaml") ? readYamlForms(path) : readAll(readText(path), path);
}

// ---- Concordance: data/lexicon/glosses/ --------------------------------------
//
// (lemma "λόγος" (sense word (gloss "word" "words") (why "...")) ...)
// A sense may add (readable "word"): the readable layer's word where it
// differs from the literal gloss (shown in the concordance, not checked).
// Parsed into a map: lemma -> its senses; the first sense is the lemma's
// default, what a bare word number means.

/** A sense of the parsed concordance (Guile: the list (name glosses why)). */
export interface Sense {
  name: Sym;
  glosses: string[];
  why: string;
}

/** The parsed concordance: NFC lemma -> its senses in order. */
export type Glosses = Map<string, Sense[]>;

/** `sense-field`: the rest of SENSE's (KEY ...) item, or false. */
function senseField(sense: Datum[], key: string): Datum[] | F {
  const f = sense.slice(2).find((x) => isPair(x) && isSym(x[0], key));
  return f ? (f as Datum[]).slice(1) : false;
}

const GLOSSES_DIR = "data/lexicon/glosses";

/**
 * `gloss-files`: the concordance files, data/lexicon/glosses/*.yaml in name
 * order (one per initial letter).
 */
export function glossFiles(): string[] {
  if (!existsSync(GLOSSES_DIR)) return [];
  return sortStrings(listDir(GLOSSES_DIR).filter((f) => f.endsWith(".yaml"))).map(
    (f) => GLOSSES_DIR + "/" + f
  );
}

/** `read-gloss-forms`: every (lemma ...) form of the concordance, file by file. */
export function readGlossForms(): Datum[] {
  return glossFiles().flatMap(readForms);
}

/**
 * `check-gloss-files`: checkGlosses over FILES, a list of [path, forms],
 * naming the files of a lemma listed twice.
 */
export function checkGlossFiles(files: [string, Datum[]][]): string[] {
  return checkGlosses(
    files.flatMap(([, forms]) => forms),
    files.flatMap(([path, forms]) => forms.map(() => path))
  );
}

/**
 * `check-glosses`: problems with the concordance forms, as strings (empty
 * when it is valid). PATHS, when given, is each form's file, for naming a
 * duplicate's files.
 */
export function checkGlosses(forms: Datum[], paths?: string[]): string[] {
  const seen = new Map<string, string | true>();
  return forms.flatMap((form, i) => {
    const path = paths ? paths[i] : false;
    if (!(isPair(form) && isSym(form[0], "lemma") && typeof form[1] === "string")) {
      return [`expected (lemma "<greek>" (sense ...) ...), got ${write(form)}`];
    }
    const lemma = form[1];
    const senses = form.slice(2);
    const key = nfc(lemma);
    const dup = seen.get(key);
    if (dup === undefined) seen.set(key, path === false ? true : path);
    const out: string[] = [];
    if (dup !== undefined) {
      out.push(
        path !== false
          ? `lemma ${lemma} is listed twice: ${dup === true ? "#t" : dup} and ${path}; merge its senses into the first entry`
          : `lemma ${lemma} is listed twice; merge its senses into the first entry`
      );
    }
    if (senses.length === 0) {
      out.push(`lemma ${lemma} has no senses; add (sense <name> (gloss "...") (why "..."))`);
    }
    // (filter-map: a sense whose name is #f is not counted)
    const names = senses.flatMap((s) =>
      isPair(s) && s.length > 1 && s[1] !== false ? [s[1]] : []
    );
    const distinct = names.filter((x, j) => names.findIndex((y) => equal(x, y)) === j);
    if (names.length !== distinct.length) {
      out.push(`lemma ${lemma}: two senses share a name; sense names must be unique per lemma`);
    }
    for (const s of senses) {
      if (!(isPair(s) && isSym(s[0], "sense") && s.length > 1 && s[1] instanceof Sym)) {
        out.push(`lemma ${lemma}: expected (sense <name> (gloss ...) (why ...)), got ${write(s)}`);
        continue;
      }
      const name = s[1].name;
      const gloss = senseField(s, "gloss");
      const why = senseField(s, "why");
      const readable = senseField(s, "readable");
      if (!(
        readable === false ||
        (readable.length === 1 &&
          typeof readable[0] === "string" &&
          stringTrimBoth(readable[0]) !== "")
      )) {
        out.push(
          `lemma ${lemma} sense ${name}: (readable ...) takes one string, the readable layer's word: (readable "moving")`
        );
      }
      if (!(gloss !== false && gloss.length > 0 && gloss.every((g) => typeof g === "string"))) {
        out.push(
          `lemma ${lemma} sense ${name}: needs (gloss "english" "other form" ...); use (gloss "") for a word English leaves unrendered`
        );
      }
      if (!(
        why !== false &&
        why.length > 0 &&
        typeof why[0] === "string" &&
        stringTrimBoth(why[0]) !== ""
      )) {
        out.push(`lemma ${lemma} sense ${name}: needs (why "the reasoning for this gloss")`);
      }
    }
    return out;
  });
}

/** `parse-glosses`: lemma -> senses from already-checked FORMS. */
export function parseGlosses(forms: Datum[]): Glosses {
  const table: Glosses = new Map();
  for (const form of forms) {
    const f = form as Datum[];
    table.set(
      nfc(f[1]),
      f.slice(2).map((s) => {
        const sense = s as Datum[];
        return {
          name: sense[1] as Sym,
          glosses: senseField(sense, "gloss") as string[],
          why: (senseField(sense, "why") as string[])[0],
        };
      })
    );
  }
  return table;
}

// ---- Translation files: data/translation/NN-<id>/CCC.yaml ---------------------

/** `translation-dir` */
export function translationDir(book: BookRow): string {
  return "data/translation/" + bookFileStem(book);
}

/** A data file's name less its extension (.yaml, or .scm while any remain), or false. */
export function dataFileStem(name: string): string | F {
  const m = /\.(yaml|scm)$/.exec(name);
  return m ? name.slice(0, m.index) : false;
}

/** `chapter-file-number`: the chapter number of a chapter file name like 001.yaml, or false. */
export function chapterFileNumber(name: string): number | F {
  const stem = dataFileStem(name);
  const digits = stem === false ? [] : Array.from(stem);
  if (digits.length !== 3) return false;
  // char-numeric? is any decimal digit; string->number reads only ASCII ones
  if (!digits.every((c) => /^\p{Nd}$/u.test(c))) return false;
  return digits.every((c) => c >= "0" && c <= "9") ? Number(digits.join("")) : false;
}

/** `chapter-files`: sorted chapter file names in BOOK's translation directory (none if absent). */
export function chapterFiles(book: BookRow): string[] {
  const dir = translationDir(book);
  return existsSync(dir) ? sortStrings(listDir(dir).filter((f) => f.endsWith(".yaml"))) : [];
}

// Segments: ("english text" ref ...). A ref is N, (N sense), (N sense "lemma"),
// or (cont N): the segment continues Greek word N, whose own ref sits in an
// earlier segment ("sent" 2) ("him" 3) ("out" (cont 2)).

/** A segment: a list whose first element is its English. */
export type Segment = [string, ...Datum[]];

/** `segment-text` */
export const segmentText = (s: Segment): string => s[0];
/** `segment-refs` */
export const segmentRefs = (s: Segment): Datum[] => s.slice(1);
/** `cont-ref?` */
export const isContRef = (r: Datum): boolean => isPair(r) && isSym(r[0], "cont");

/** `ref-n`: the word number a ref names (any datum, as written), or false for a bare (cont). */
export function refN(r: Datum): Datum {
  if (isContRef(r)) return (r as Datum[]).length > 1 ? (r as Datum[])[1] : false;
  if (isPair(r)) return r[0];
  return r;
}

/** `ref-sense`: the sense a ref names, or false. */
export function refSense(r: Datum): Datum {
  return isPair(r) && !isContRef(r) && r.length > 1 ? r[1] : false;
}

/** `ref-lemma`: the lemma a ref names, or false. */
export function refLemma(r: Datum): Datum {
  return isPair(r) && !isContRef(r) && r.length > 2 ? r[2] : false;
}

/** A verse form (verse N item ...). */
export type VerseForm = Datum[];

/** `verse-fields`: every (KEY ...) item of a (verse N item ...) form, without the key. */
export function verseFields(verse: VerseForm, key: string): Datum[][] {
  return verse
    .slice(2)
    .filter((x): x is Datum[] => isPair(x) && isSym(x[0], key))
    .map((x) => x.slice(1));
}

/** `verse-field`: the first (KEY ...) item without the key, or false. */
export function verseField(verse: VerseForm, key: string): Datum[] | F {
  const all = verseFields(verse, key);
  return all.length > 0 ? all[0] : false;
}

/** `literal-clauses`: the literal layer as a list of [clause index or false, segments]. */
export function literalClauses(items: Datum[]): [number | F, Datum[]][] {
  const out: [number | F, Datum[]][] = [];
  let i = 0;
  for (const item of items) {
    if (isPair(item) && isSym(item[0], "clause")) {
      out.push([i, item.slice(1)]);
      i++;
    } else out.push([false, [item]]);
  }
  return out;
}

/** `literal-segments`: the literal layer's segments in order, clauses flattened. */
export function literalSegments(items: Datum[]): Datum[] {
  return literalClauses(items).flatMap(([, segs]) => segs);
}

/** `segment?` */
export const isSegment = (s: Datum): s is Segment => isPair(s) && typeof s[0] === "string";

/** `segments-text`: the segments' English joined with single spaces. */
export function segmentsText(segs: Segment[]): string {
  return segs.map(segmentText).join(" ");
}

const WORD_TOKEN = /[\p{L}'-]+/gu;
const NAME_TOKEN = /[\p{L}-]+/gu;
const LETTER_TOKEN = /\p{L}+/gu;

/**
 * `words-of`: lowercased English words of TEXT, padded with spaces for
 * whole-word search; a possessive "'s" or plural "'" is dropped ("Lot's"
 * holds the gloss "Lot", "shepherds'" the gloss "shepherds").
 */
function wordsOf(text: string): string {
  const tokens = stringDowncase(text).match(WORD_TOKEN) ?? [];
  const words = tokens.map((t) =>
    t.endsWith("'s") ? t.slice(0, -2) : t.endsWith("'") ? t.slice(0, -1) : t
  );
  return " " + words.join(" ") + " ";
}

const hasWord = (text: string, w: string): boolean => wordsOf(text).includes(wordsOf(w));
const hasAnyWord = (text: string, ws: readonly string[]): boolean =>
  ws.some((w) => hasWord(text, w));

/** `strip-supplied`: TEXT without its [supplied] parts. */
export function stripSupplied(text: string): string {
  let out = "";
  let inside = false;
  for (const c of text) {
    if (c === "[") inside = true;
    else if (c === "]") inside = false;
    else if (!inside) out += c;
  }
  return out;
}

/** `brackets-ok?`: each [ is closed by a ] before the next [, and no ] is stray. */
function bracketsOk(text: string): boolean {
  let inside = false;
  for (const c of text) {
    if (c === "[") {
      if (inside) return false;
      inside = true;
    } else if (c === "]") {
      if (!inside) return false;
      inside = false;
    }
  }
  return !inside;
}

/** `supplied-only?`: whether every word of TEXT is [supplied]; punctuation may stand outside. */
function isSuppliedOnly(text: string): boolean {
  return !Array.from(stripSupplied(text)).some(isCharAlphabetic);
}

/** `primary-refs`: word number -> the first ref in SEGS that aligns it (not a (cont N)). */
function primaryRefs(segs: Datum[]): Map<number, Datum> {
  const h = new Map<number, Datum>();
  for (const s of segs) {
    if (!isSegment(s)) continue;
    for (const r of segmentRefs(s)) {
      const n = refN(r);
      if (isInteger(n) && !isContRef(r) && !h.has(n)) h.set(n, r);
    }
  }
  return h;
}

const findWord = (words: WordRow[], n: Datum): WordRow | undefined =>
  words.find((w) => eqvNumber(w.n, n));

/**
 * `word-lemma-resolver`: word number -> its lemma (NFC): the lemma written
 * in the word's literal ref when there is one, else the table's; false for a
 * word the verse does not have.
 */
function wordLemmaResolver(words: WordRow[], segs: Datum[]): (n: Datum) => string | F {
  const prim = primaryRefs(segs);
  return (n) => {
    const w = isInteger(n) ? findWord(words, n) : undefined;
    if (!w) return false;
    const r = prim.get(n as number);
    const l = r !== undefined ? refLemma(r) : false;
    return nfc(l !== false ? l : w.lemma);
  };
}

/** `default-sense`: the first sense listed for LEMMA in the concordance: what a bare ref means. */
export function defaultSense(glosses: Glosses, lemma: string | F): Sym | F {
  const senses = lemma === false ? undefined : glosses.get(lemma);
  return senses && senses.length > 0 ? senses[0].name : false;
}

/** One use of a word in a verse's literal layer (Guile: (n lemma sense default? english)). */
export interface VerseUse {
  n: number;
  lemma: string;
  /** The sense named, or the lemma's default (false when the lemma has no senses). */
  sense: Datum;
  /** Whether the ref is bare, so the sense is the default. */
  isDefault: boolean;
  /** The word's segment joined to its (cont n) segments by " … ". */
  english: string;
}

/** `verse-uses`: each Greek word aligned in a verse's literal layer, in English order. */
export function verseUses(form: VerseForm, words: WordRow[], glosses: Glosses): VerseUse[] {
  const literal = verseField(form, "literal");
  const segs = literalSegments(literal === false ? [] : literal).filter(isSegment);
  const lemmaOf = wordLemmaResolver(words, segs);
  return segs.flatMap((s) =>
    segmentRefs(s).flatMap((r): VerseUse[] => {
      const n = refN(r);
      if (!isInteger(n) || isContRef(r)) return [];
      const l = refLemma(r);
      const lemma = l !== false ? nfc(l) : lemmaOf(n);
      if (lemma === false) return [];
      const sense = refSense(r);
      const conts = segs.filter((s2) =>
        segmentRefs(s2).some((r2) => isContRef(r2) && eqvNumber(n, refN(r2)))
      );
      return [
        {
          n,
          lemma,
          sense: sense !== false ? sense : defaultSense(glosses, lemma),
          isDefault: sense === false,
          english: [segmentText(s), ...conts.map(segmentText)].join(" … "),
        },
      ];
    })
  );
}

// ---- Keeping the source's ambiguity (data/AGENTS.md, rule 9) -----------------

const DEMONSTRATIVES = ["οὗτος", "ἐκεῖνος", "ὅδε"];
const POINTING = ["this", "that", "these", "those"];
const PERSONAL = [
  "he",
  "him",
  "his",
  "himself",
  "she",
  "her",
  "hers",
  "herself",
  "it",
  "its",
  "itself",
  "they",
  "them",
  "their",
  "theirs",
  "themselves",
];

/** A proper name and the lemmas that may stand behind it, sorted. */
type NameEntry = [name: string, lemmas: string[]];

/**
 * `name-table`: proper name -> the lemmas that may stand behind it: every
 * capitalized gloss of a sense named `name`, or of any sense of a
 * capitalized lemma (a name's second sense, Θαμνά `timnah` "Timnah", is
 * still a name; ἐγώ "I" is not), plus "God" and "Lord". Sorted by name, each
 * name's lemmas sorted, a lemma listed once per gloss that gives the name.
 */
function nameTable(glosses: Glosses): NameEntry[] {
  const byName = new Map<string, string[]>();
  for (const [lemma, senses] of glosses) {
    const capitalLemma = lemma !== "" && isCharUpperCase(Array.from(lemma)[0]);
    for (const { name, glosses: gs } of senses) {
      for (const g of gs) {
        const isName =
          g === "God" ||
          g === "Lord" ||
          ((name.name === "name" || capitalLemma) && g !== "" && isCharUpperCase(Array.from(g)[0]));
        if (isName) {
          const list = byName.get(g);
          if (list) list.push(lemma);
          else byName.set(g, [lemma]);
        }
      }
    }
  }
  return sortStrings([...byName.keys()]).map((g) => [g, sortStrings(byName.get(g)!)]);
}

/**
 * `count-name`, with TEXT tokenized once: NAME -> how often it occurs in
 * TEXT as a whole word, case-sensitive. A hyphenated name is one word
 * ("Baal-peor" is not "Baal").
 */
function nameCounter(text: string): (name: string) => number {
  const h = new Map<string, number>();
  for (const t of text.match(NAME_TOKEN) ?? []) h.set(t, (h.get(t) ?? 0) + 1);
  return (name) => h.get(name) ?? 0;
}

// ---- Words the readable layer avoids: data/lexicon/readable-avoid.yaml -------
//
// (avoid "borne" (use "moving") (why "..."))

/** An entry of the avoid list (Guile: (word use why)). */
export interface Avoid {
  word: string;
  use: Datum | F;
  why: Datum | F;
}

/** `avoid-field`: the value of ITEMS' (KEY value ...) item, or false. */
function avoidField(items: Datum[], key: string): Datum | F {
  const x = items.find((i) => isPair(i) && isSym(i[0], key) && i.length > 1);
  return x ? (x as Datum[])[1] : false;
}

/** `check-avoid`: problems with the readable-avoid forms, as strings (empty when valid). */
export function checkAvoid(forms: Datum[]): string[] {
  return forms.flatMap((x) => {
    if (!(isPair(x) && isSym(x[0], "avoid") && typeof x[1] === "string")) {
      return [`expected (avoid "word" (use "replacement") (why "reason")), got ${write(x)}`];
    }
    const w = x[1];
    const use = avoidField(x.slice(2), "use");
    const why = avoidField(x.slice(2), "why");
    const ok =
      typeof use === "string" &&
      typeof why === "string" &&
      stringTrimBoth(why) !== "" &&
      stringTrimBoth(w) !== "";
    return ok ? [] : [`avoid ${write(w)}: needs a word, (use "replacement") and (why "reason")`];
  });
}

/** `parse-avoid`: the entries of already-checked FORMS. */
export function parseAvoid(forms: Datum[]): Avoid[] {
  return forms.map((x) => {
    const f = x as Datum[];
    return {
      word: f[1] as string,
      use: avoidField(f.slice(2), "use"),
      why: avoidField(f.slice(2), "why"),
    };
  });
}

// ---- The chapter checker -----------------------------------------------------

/**
 * `common-gloss-words`: every word of a gloss that is not a name: a name
 * spelled like one (Ὤν "On") at the start of a segment is that word
 * capitalized.
 */
function commonGlossWords(glosses: Glosses): Set<string> {
  const h = new Set<string>();
  for (const senses of glosses.values()) {
    for (const { name, glosses: gs } of senses) {
      if (name.name === "name") continue;
      for (const g of gs) for (const w of g.match(LETTER_TOKEN) ?? []) h.add(w);
    }
  }
  return h;
}

// (built once per glosses table: the checker lints hundreds of chapters)
const glossTables = new WeakMap<Glosses, [NameEntry[], Set<string>]>();

/** Options of checkChapter. */
export interface CheckOptions {
  /** The parsed readable-avoid list. */
  avoid?: Avoid[];
  /** Called with each warning (same form as an error; it does not fail the check). */
  warn?: (warning: string) => void;
}

/**
 * `check-chapter`: problems in one chapter file, as strings naming FILE and
 * the verse. FORMS is the file's top-level forms, VERSES the book's Greek
 * table (see readGreekTable), GLOSSES the parsed concordance.
 */
export function checkChapter(
  file: string,
  bookId: string,
  chapter: number | string,
  forms: Datum[],
  verses: TableVerse[],
  glosses: Glosses,
  { avoid = [], warn = () => {} }: CheckOptions = {}
): string[] {
  const table = new Map<string, WordRow[]>(verses);
  const seen = new Set<string>();
  let cached = glossTables.get(glosses);
  if (!cached) {
    cached = [nameTable(glosses), commonGlossWords(glosses)];
    glossTables.set(glosses, cached);
  }
  const [names, commonWords] = cached;
  const err = (where: string, msg: string): string => file + ": " + where + ": " + msg;

  function checkVerse(form: VerseForm): string[] {
    const num = form[1];
    const ref = `${bookId}.${chapter}.${display(num)}`;
    const found = table.get(ref);
    const e = (msg: string): string => err(ref, msg);
    if (!found) {
      return [
        e(
          'no such verse in the Greek table data/greek/; check the verse number (lettered verses are strings: (verse "35a" ...))'
        ),
      ];
    }
    if (seen.has(ref)) return [e("verse appears twice; merge the two (verse ...) forms")];
    seen.add(ref);
    const words: WordRow[] = found;

    const wordAt = (n: Datum): WordRow | undefined => findWord(words, n);
    const status = verseField(form, "status");
    const literal = verseField(form, "literal");
    const readable = verseField(form, "readable");
    const untranslatedField = verseField(form, "untranslated");
    const untranslated = untranslatedField === false ? [] : untranslatedField;
    const used = new Set<number>();
    const known = ["status", "literal", "readable", "untranslated", "note"];
    const segs = literal !== false ? literalSegments(literal) : [];
    const lemmaOf = wordLemmaResolver(words, segs);
    const contTexts = new Map<Datum, string[]>();
    const contTextsOf = (n: Datum): string[] => (isInteger(n) ? (contTexts.get(n) ?? []) : []);

    const refLemmaStar = (r: Datum): string | F => {
      const l = refLemma(r);
      return l !== false ? nfc(l) : lemmaOf(refN(r));
    };
    const greek = (n: Datum): string => wordAt(n)?.text ?? "?";
    const use = (n: Datum, what: string): string[] => {
      if (!(isInteger(n) && wordAt(n))) {
        return [
          e(
            `${what} refers to Greek word ${write(n)}, which this verse does not have (words 1-${words.length})`
          ),
        ];
      }
      if (used.has(n)) {
        return [
          e(
            `Greek word ${n} (${greek(n)}) is aligned twice; give each Greek word to exactly one segment (a later part of its English takes (cont ${n}))`
          ),
        ];
      }
      used.add(n);
      return [];
    };

    // (cont N) must come after the segment that aligns N. Also fills
    // contTexts (N -> the continuing segments' text), which checkRef reads,
    // so this runs first.
    function checkConts(): string[] {
      const first = new Map<number, number>();
      const errs: string[] = [];
      segs.forEach((s, i) => {
        if (!isSegment(s)) return;
        for (const r of segmentRefs(s)) {
          const n = refN(r);
          const text = segmentText(s);
          if (!isContRef(r)) {
            if (isInteger(n) && !first.has(n)) first.set(n, i);
          } else if (!(isInteger(n) && wordAt(n))) {
            errs.push(
              e(
                `segment ${write(text)} continues Greek word ${write(n)}, which this verse does not have (words 1-${words.length})`
              )
            );
          } else if (!first.has(n)) {
            errs.push(
              e(
                `segment ${write(text)} has (cont ${n}), but no earlier segment aligns word ${n} (${greek(n)}); put ${n} (with its sense) in the segment where its English starts and (cont ${n}) in the later part`
              )
            );
          } else if (first.get(n) === i) {
            errs.push(
              e(`segment ${write(text)} both aligns and continues word ${n}; drop the (cont ${n})`)
            );
          } else {
            contTexts.set(n, [...(contTexts.get(n) ?? []), text]);
          }
        }
      });
      return errs;
    }

    function checkRef(seg: Segment, r: Datum): string[] {
      const n = refN(r);
      const w = isInteger(n) ? wordAt(n) : undefined;
      if (!w) return [];
      const l = refLemma(r);
      const lemma = nfc(l !== false ? l : w.lemma);
      const senses = glosses.get(lemma);
      const conts = contTextsOf(n).map(stripSupplied);
      const text = [stripSupplied(segmentText(seg)), ...conts].join(" ");
      if (lemma === "") {
        return [
          e(
            `Greek word ${display(n)} (${w.text}) has no lemma in the table; write (${display(n)} <sense> "<lemma>")`
          ),
        ];
      }
      if (!senses) {
        return [
          e(
            `lemma ${lemma} (word ${display(n)}, ${w.text}) is not in the concordance; add (lemma "${lemma}" (sense <name> (gloss "...") (why "...")))`
          ),
        ];
      }
      const named = refSense(r);
      const sense =
        named !== false
          ? senses.find((s) => named instanceof Sym && s.name.name === named.name)
          : senses[0];
      if (!sense) {
        return [
          e(
            `lemma ${lemma} has no sense ${display(named)} (it has ${senses.map((s) => s.name.name).join(", ")}); fix the name or add the sense to data/lexicon/glosses/`
          ),
        ];
      }
      const textWords = wordsOf(text);
      if (sense.glosses.includes("") || sense.glosses.some((g) => textWords.includes(wordsOf(g)))) {
        return [];
      }
      const contPart =
        conts.length === 0
          ? ""
          : ` with its (cont ${display(n)}) part${plural(conts.length)} ${write(conts.join(" … "))}`;
      return [
        e(
          `segment ${write(segmentText(seg))}${contPart} renders ${lemma} (word ${display(n)}) but holds none of its glosses for sense ${sense.name.name}${named !== false ? "" : " (the default: first listed)"} (${sense.glosses.map(write).join(", ")}); use the concordance gloss, name another sense (${display(n)} <sense>), or add a form/sense in data/lexicon/glosses/`
        ),
      ];
    }

    function checkSegment(seg: Datum): string[] {
      if (!isSegment(seg)) {
        return [e(`malformed literal segment ${write(seg)}; expected ("english" word-number ...)`)];
      }
      const text = segmentText(seg);
      const refs = segmentRefs(seg);
      const primaries = refs.filter((r) => !isContRef(r));
      const lemmas = refs.map(refLemmaStar).filter((l): l is string => l !== false);
      const bare = stripSupplied(text);
      const out: string[] = [];
      if (stringTrimBoth(text) === "") out.push(e("empty segment; remove it"));
      else if (!bracketsOk(text)) {
        out.push(
          e(
            `segment ${write(text)} has unbalanced or nested brackets; write each supplied word or phrase as [word]`
          )
        );
      } else if (isSuppliedOnly(text)) {
        if (refs.length > 0) {
          out.push(
            e(
              `segment ${write(text)} is all [supplied] but has Greek words; a supplied word has no Greek behind it, so drop the numbers or take the translated words out of the brackets`
            )
          );
        }
      } else if (refs.length === 0) {
        out.push(
          e(
            `segment ${write(text)} has no Greek words; add the word numbers it translates or bracket it as [supplied]`
          )
        );
      } else {
        if (hasWord(bare, "the") && !lemmas.includes("ὁ")) {
          out.push(
            e(`segment ${write(text)} has "the" but no Greek article behind it; bracket it: [the]`)
          );
        }
        if (hasAnyWord(bare, ["a", "an"]) && !lemmas.some((l) => l === "τις" || l === "εἷς")) {
          out.push(
            e(
              `segment ${write(text)} has an indefinite article Greek does not have; bracket it: [a]`
            )
          );
        }
      }
      for (const r of primaries) out.push(...use(refN(r), `segment ${write(text)}`));
      for (const r of primaries) out.push(...checkRef(seg, r));
      return out;
    }

    // Keep the source's ambiguity: per aligned segment.
    function ambiguity(layer: string, seg: Datum): string[] {
      if (!isSegment(seg)) return [];
      const text = segmentText(seg);
      const refs = segmentRefs(seg);
      const lemmas = refs.map(refLemmaStar).filter((l): l is string => l !== false);
      const demos = refs.filter((r) => {
        if (isContRef(r)) return false;
        const l = refLemmaStar(r);
        return l !== false && DEMONSTRATIVES.includes(l);
      });
      // (a capitalized ordinary word is not a name: Θὲς ... "Put" at the
      // start of speech is the gloss of τίθημι, not Φούδ; nor an ordinary
      // word opening the segment: "On which" is ᾗ with its case helper, not Ὤν)
      const ownGlosses = lemmas.flatMap((l) => (glosses.get(l) ?? []).flatMap((s) => s.glosses));
      const tokens = text.match(NAME_TOKEN) ?? [];
      const firstWord = tokens.length > 0 ? tokens[0] : false;
      // (the segment's words counted once, not per name: the name list has
      // thousands of entries)
      const tokenCount = nameCounter(text);
      const segNames = names.filter(([name]) => {
        const low = stringDowncase(name);
        return (
          tokenCount(name) > 0 &&
          !ownGlosses.includes(low) &&
          !(firstWord === name && tokenCount(name) === 1 && commonWords.has(low))
        );
      });
      const out: string[] = [];
      // A demonstrative's English is its segment plus, in the literal layer,
      // its (cont N) parts.
      for (const r of demos) {
        const n = refN(r);
        const all = [text, ...(layer === "literal" ? contTextsOf(n) : [])].join(" ");
        const allCount = nameCounter(all);
        if (
          (hasAnyWord(all, PERSONAL) || names.some(([name]) => allCount(name) > 0)) &&
          !hasAnyWord(all, POINTING)
        ) {
          out.push(
            e(
              `${layer} segment ${write(text)} renders the demonstrative ${display(refLemmaStar(r))} (word ${display(n)}, ${greek(n)}) as a personal pronoun or name; keep it a demonstrative ("this [one]", "that [one]") so the referent stays as open as in the Greek (data/AGENTS.md rule 9)`
            )
          );
        }
      }
      for (const [name, nameLemmas] of segNames) {
        if (lemmas.some((l) => nameLemmas.includes(l))) continue;
        const behind =
          refs.length === 0
            ? "none: the segment is supplied"
            : refs.map((r) => greek(refN(r))).join(" ");
        out.push(
          e(
            `${layer} segment ${write(text)} says ${write(name)}, but its Greek (${behind}) has no ${nameLemmas.join(" or ")}; a name the Greek does not say resolves an open referent: keep the Greek's pronoun or demonstrative, or align the name to the word that says it (data/AGENTS.md rule 9)`
          )
        );
      }
      return out;
    }

    // A plain-string readable layer, against the literal layer.
    function readableAmbiguity(text: string): string[] {
      const literalSegs = segs.filter(isSegment);
      const lit = literalSegs.map(segmentText).join(" ");
      const isDemo = (r: Datum): boolean => {
        const l = refLemmaStar(r);
        return l !== false && DEMONSTRATIVES.includes(l);
      };
      const pointer = literalSegs.find(
        (s) => hasAnyWord(segmentText(s), POINTING) && segmentRefs(s).some(isDemo)
      );
      if (pointer && !hasAnyWord(text, POINTING)) {
        const r = segmentRefs(pointer).find(isDemo)!;
        warn(
          e(
            `warning: the literal layer points with ${write(segmentText(pointer))} (${greek(refN(r))}, word ${display(refN(r))}) but the readable layer has no this/that/these/those; check that it kept the demonstrative rather than a pronoun or name`
          )
        );
      }
      const rCount = nameCounter(text);
      const lCount = nameCounter(lit);
      return names.flatMap(([name]) => {
        const r = rCount(name);
        const l = lCount(name);
        return r > l
          ? [
              e(
                `readable layer says ${write(name)} ${r} time${plural(r)}, the literal layer ${l}; a name the Greek does not say resolves an open referent: use the pronoun or demonstrative the Greek has (data/AGENTS.md rule 9)`
              ),
            ]
          : [];
      });
    }

    const avoidErrors = (text: string): string[] =>
      avoid.flatMap(({ word, use, why }) =>
        hasWord(text, word)
          ? [
              e(
                `readable layer uses ${write(word)}; write ${write(use)} instead (${display(why)}; data/lexicon/readable-avoid.yaml)`
              ),
            ]
          : []
      );

    function checkReadable(): string[] {
      if (readable === false) return [e('missing (readable "...")')];
      if (readable.length === 1 && typeof readable[0] === "string") {
        const text = readable[0];
        return [...readableAmbiguity(text), ...avoidErrors(text)];
      }
      if (readable.length === 0) {
        // Guile's match has no clause for an empty (readable) and throws
        throw new Error(`match: no matching pattern: ${write(readable)}`);
      }
      return [
        ...readable.flatMap((rs) =>
          isSegment(rs)
            ? segmentRefs(rs).flatMap((r) =>
                wordAt(refN(r))
                  ? []
                  : [
                      e(
                        `readable segment refers to Greek word ${write(refN(r))}, which this verse does not have`
                      ),
                    ]
              )
            : [e(`malformed readable segment ${write(rs)}`)]
        ),
        ...readable.flatMap((s) => ambiguity("readable", s)),
        ...avoidErrors(segmentsText(readable.filter(isSegment))),
      ];
    }

    const contErrors = checkConts();
    const out: string[] = [];
    for (const x of form.slice(2)) {
      if (!(isPair(x) && x[0] instanceof Sym && known.includes(x[0].name))) {
        out.push(
          e(
            `unknown item ${write(x)}; a verse holds only ${known.map((k) => `(${k} ...)`).join(" ")}`
          )
        );
      }
    }
    if (status === false) out.push(e("missing (status draft)"));
    else if (!(
      status.length === 1 &&
      (isSym(status[0], "draft") || isSym(status[0], "reviewed"))
    )) {
      out.push(
        e(
          `status must be (status draft) or (status reviewed), got ${write([new Sym("status"), ...status])}`
        )
      );
    }
    out.push(...contErrors);
    if (literal !== false) out.push(...segs.flatMap(checkSegment));
    else out.push(e("missing (literal ...)"));
    out.push(...segs.flatMap((s) => ambiguity("literal", s)));
    for (const x of untranslated) {
      if (Array.isArray(x) && x.length === 2 && isInteger(x[0]) && typeof x[1] === "string") {
        out.push(...use(x[0], "untranslated"));
        if (stringTrimBoth(x[1]) === "") out.push(e(`untranslated word ${x[0]} needs a reason`));
      } else {
        out.push(e(`untranslated entry ${write(x)} should be (word-number "reason")`));
      }
    }
    if (literal !== false) {
      for (const w of words) {
        if (!(w.n !== false && used.has(w.n))) {
          out.push(
            e(
              `Greek word ${display(w.n)} (${w.text}) is not translated; add it to a literal segment or to (untranslated (${display(w.n)} "reason"))`
            )
          );
        }
      }
    }
    out.push(...checkReadable());
    for (const x of verseFields(form, "note")) {
      if (x.length === 1 && typeof x[0] === "string") continue;
      if (x.length === 2 && isInteger(x[0]) && typeof x[1] === "string") {
        if (!wordAt(x[0]))
          out.push(e(`note on Greek word ${x[0]}, which this verse does not have`));
        continue;
      }
      out.push(
        e(
          `note should be (note "text") or (note word-number "text"), got ${write([new Sym("note"), ...x])}`
        )
      );
    }
    return out;
  }

  return forms.flatMap((form) => {
    if (
      isPair(form) &&
      isSym(form[0], "note") &&
      form.length === 2 &&
      typeof form[1] === "string"
    ) {
      return [];
    }
    if (
      isPair(form) &&
      isSym(form[0], "verse") &&
      form.length > 1 &&
      (isInteger(form[1]) || typeof form[1] === "string")
    ) {
      return checkVerse(form);
    }
    return [err("top level", `expected (note "...") or (verse N ...), got ${write(form)}`)];
  });
}
