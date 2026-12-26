// The Greek Source Bible's translation files and the checks on them: reading
// the book list and the Greek tables (data/books.tsv, data/greek/*.tsv), the
// concordance (data/lexicon/glosses/*.yaml) and the chapter files
// (data/translation/NN-<id>/CCC.yaml), and checking each chapter against the
// Greek and the concordance. The format and the rules are in
// data/translation/README.md; ./check.ts is the command that runs them.
//
// The data files' entries come typed from ./data-yaml.js, already validated
// against their schemas, so the checks here are the ones a schema cannot
// make: against the Greek, the concordance and the other verses. Scheme's
// #f, where a value may be missing, is `false`. Where Guile's string
// primitives differ from JavaScript's (per-character lowercasing, character
// classes, ASCII-only trimming, code point order) this goes through
// ./guile.js, so the output stays what it was. The database builder (./db.ts)
// and the scripted literal layer (./literal-*.ts) use the readers and the
// ref accessors too. Nothing in the module renders pages.

import { existsSync, readdirSync } from "node:fs";
import { readLines, splitTab } from "./core.js";
import {
  isCharAlphabetic,
  isCharUpperCase,
  stringDowncase,
  stringLess,
  stringTrimBoth,
} from "./guile.js";
import {
  type GlossEntry,
  type GlossSense,
  isClause,
  isVerse,
  type LiteralItem,
  type LiteralVerse,
  readData,
  type FootnoteItem,
  type ReadableSegment,
  type Ref,
  type Segment,
  type TranslationEntry,
  type TranslationVerse,
} from "./data-yaml.js";
import {
  isNameSense,
  type NameException,
  type NameSense,
  namePlurals,
  transliterate,
} from "./names.js";

export type { Segment };

type F = false;

const nfc = (s: string): string => s.normalize("NFC");

/** S as a YAML (and JSON) double-quoted string, as the messages show text and fixes. */
export const quote = (s: string): string => JSON.stringify(s);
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

// ---- Our own text (#222, #452): Swete's words but for those data/text/ changes

/**
 * The books that still read Swete's text: rule 4 puts words into them that
 * have no lemma, tag or gloss yet. Take a book off to move its literal layer,
 * database and pages to our text (#452; the steps are in data/literal/README.md).
 */
export const STILL_SWETE: ReadonlySet<string> = new Set(["judg", "2kgdms", "4kgdms"]);

/** A word where our text is not Swete's: one it leaves out, one put in, or one of his it corrects. */
export interface Departure {
  readonly ref: string;
  readonly n: number;
  readonly status: "omitted" | "added" | "corrected";
  /** Swete's word there; null for a word put in. */
  readonly swete: string | null;
  /** The rule of #222 (`#222 rule 2`), and the manuscripts it rests on, as printed (`XII, 88`). */
  readonly rule: string;
  readonly witness: string;
  readonly apparatus: string;
}

/** A book's Greek: SWETE's verses (data/greek), our own VERSES, and where they differ. */
export interface BookText {
  readonly swete: TableVerse[];
  /** Every verse of Swete's, in his order; one whose every word is left out has no words. */
  readonly verses: TableVerse[];
  readonly departures: readonly Departure[];
}

/**
 * A word's number in data/text as one number: Swete's own, `3`, or for a word
 * put in, `3.1` (the first after word 3), n and k thousandths, 3.001. So the
 * numbers sort in reading order, `3.1` and `3.10` stay two words, and no
 * number of Swete's ever changes.
 */
export function textWordNumber(n: string): number {
  const [word, k = "0"] = n.split(".");
  return (Number(word) * 1000 + Number(k)) / 1000;
}

/**
 * Our verses from SWETE's: his words but for those WORDS (rows of
 * data/text/NN-<id>.words.tsv) leaves out, puts in or corrects, each with the
 * points it has in TEXTS (verse text by ref, data/text/NN-<id>.tsv).
 */
export function ourText(
  swete: TableVerse[],
  words: readonly (readonly string[])[],
  texts: ReadonlyMap<string, string>
): Omit<BookText, "swete"> {
  const byRef = new Map<string, (readonly string[])[]>();
  for (const r of words) {
    const rows = byRef.get(r[0]);
    if (rows) rows.push(r);
    else byRef.set(r[0], [r]);
  }
  const stale = (ref: string) =>
    new Error(`data/text: ${ref} does not match data/greek or its own word list; run \`make gsb\``);
  const verses = swete.map(([ref, theirs]): TableVerse => {
    const rows = (byRef.get(ref) ?? []).filter((r) => r[3] !== "omitted");
    const tokens = (texts.get(ref) ?? "").split(" ").filter(Boolean);
    if (tokens.length !== rows.length) throw stale(ref);
    return [
      ref,
      rows.map(([, at, text, status], i): WordRow => {
        const n = textWordNumber(at);
        const base = theirs.find((w) => w.n === n);
        const start = tokens[i].indexOf(text);
        if (start < 0 || (status === "added") !== (base === undefined)) throw stale(ref);
        const points = {
          pre: tokens[i].slice(0, start),
          post: tokens[i].slice(start + text.length),
        };
        return base
          ? { ...base, text, ...points }
          : { n, text, ...points, lemma: "", strong: "", morph: "", flags: [] };
      }),
    ];
  });
  const table = new Map(swete);
  const departures = words.flatMap(
    ([ref, at, text, status, , rule = "", witness = "", apparatus = ""]): Departure[] => {
      const n = textWordNumber(at);
      const printed = table.get(ref)?.find((w) => w.n === n)?.text ?? null;
      if (status === "kept" && printed === text) return [];
      if (status !== "added" && printed === null) throw stale(ref);
      const kind = status === "kept" ? "corrected" : (status as "omitted" | "added");
      return [{ ref, n, status: kind, swete: printed, rule, witness, apparatus }];
    }
  );
  return { verses, departures };
}

/** BOOK's Greek as its literal layer and pages have it: our text, or Swete's in a book with no data/text file or in STILL (STILL_SWETE). */
export function readBookText(book: BookRow, still = STILL_SWETE): BookText {
  const path = greekTablePath(book);
  const swete = existsSync(path) ? readGreekTable(path) : [];
  const stem = `data/text/${bookFileStem(book)}`;
  if (still.has(bookField(book, "id")) || !existsSync(`${stem}.words.tsv`))
    return { swete, verses: swete, departures: [] };
  const rows = (p: string) => readLines(p).slice(1).map(splitTab);
  const texts = rows(`${stem}.tsv`).map(
    ([c, v, text = ""]) => [`${bookField(book, "id")}.${c}.${v}`, text] as const
  );
  return { swete, ...ourText(swete, rows(`${stem}.words.tsv`), new Map(texts)) };
}

// ---- Concordance: data/lexicon/glosses/ --------------------------------------
//
// - lemma: "λόγος"
//   senses:
//     - sense: word
//       gloss: ["word", "words"]
//       why: "..."
// Parsed into a map: lemma -> its senses; the first sense is the lemma's
// default, what a bare word number means.

/** The parsed concordance: NFC lemma -> its senses in order. */
export type Glosses = Map<string, readonly GlossSense[]>;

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

/** The entries of one concordance file. */
export const readGlossFile = (path: string): readonly GlossEntry[] => readData("glosses", path);

/** Every lemma of the concordance, file by file. */
export function readGlosses(): GlossEntry[] {
  return glossFiles().flatMap(readGlossFile);
}

/**
 * `check-gloss-files`: checkGlosses over FILES, a list of [path, entries],
 * naming the files of a lemma listed twice.
 */
export function checkGlossFiles(files: [string, readonly GlossEntry[]][]): string[] {
  return checkGlosses(
    files.flatMap(([, entries]) => entries),
    files.flatMap(([path, entries]) => entries.map(() => path))
  );
}

/**
 * `check-glosses`: problems with the concordance (empty when it is valid)
 * that its schema cannot see: a lemma listed twice, two senses of a lemma
 * with one name. PATHS, when given, is each entry's file, for naming a
 * duplicate's files.
 */
export function checkGlosses(entries: readonly GlossEntry[], paths?: string[]): string[] {
  const seen = new Map<string, string | true>();
  return entries.flatMap(({ lemma, senses }, i) => {
    const path = paths ? paths[i] : false;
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
    const names = senses.map((s) => s.sense);
    if (new Set(names).size !== names.length) {
      out.push(`lemma ${lemma}: two senses share a name; sense names must be unique per lemma`);
    }
    return out;
  });
}

/** A lemma's place in its letter file: accents, breathings and case ignored, final sigma as sigma. */
export const glossOrderKey = (lemma: string): string =>
  lemma
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .toLowerCase()
    .replace(/ς/g, "σ");

/**
 * The entries of each concordance file out of alphabetical order (#84): an
 * entry whose key sorts before the one above it, named with where it goes.
 */
export function glossOrderProblems(files: [string, readonly GlossEntry[]][]): string[] {
  return files.flatMap(([path, entries]) =>
    entries.flatMap(({ lemma }, i) => {
      if (i === 0 || glossOrderKey(entries[i - 1].lemma) <= glossOrderKey(lemma)) return [];
      const after = [...entries]
        .reverse()
        .find((e) => e !== entries[i] && glossOrderKey(e.lemma) <= glossOrderKey(lemma));
      return [
        `${path}: lemma ${lemma} is out of alphabetical order (after ${entries[i - 1].lemma}); move it ${after ? `after ${after.lemma}` : "to the top"}`,
      ];
    })
  );
}

/** `parse-glosses`: lemma -> senses from already-checked ENTRIES. */
export function parseGlosses(entries: readonly GlossEntry[]): Glosses {
  return new Map(entries.map((e) => [nfc(e.lemma), e.senses]));
}

// ---- Translation files: data/translation/NN-<id>/CCC.yaml ---------------------

/** `translation-dir` */
export function translationDir(book: BookRow): string {
  return "data/translation/" + bookFileStem(book);
}

/** The entries of a translation chapter or book file. */
export const readTranslation = (path: string): readonly TranslationEntry[] =>
  readData("translation", path);

/** The verses of a generated literal chapter. */
export const readLiteralChapter = (path: string): readonly LiteralVerse[] =>
  readData("literal-chapter", path);

/** A data file's name less its extension .yaml, or false. */
export function dataFileStem(name: string): string | F {
  return name.endsWith(".yaml") ? name.slice(0, -".yaml".length) : false;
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

// Segments: ["english text", ref, ...]. A ref is N, [N, sense], [N, sense,
// "lemma"], or {cont: N}: the segment continues Greek word N, whose own ref
// sits in an earlier segment: ["sent", 2], ["him", 3], ["out", {cont: 2}].

/** `segment-text` */
export const segmentText = (s: Segment): string => s[0];
/** `segment-refs` */
export const segmentRefs = (s: Segment): readonly Ref[] => s.slice(1) as Ref[];
/** `cont-ref?` */
export const isContRef = (r: Ref): r is { readonly cont: number } =>
  typeof r === "object" && "cont" in r;

/** `ref-n`: the word number a ref names. */
export function refN(r: Ref): number {
  if (typeof r === "number") return r;
  return "cont" in r ? r.cont : r[0];
}

/** `ref-sense`: the sense a ref names, or false. */
export function refSense(r: Ref): string | F {
  return typeof r === "object" && !("cont" in r) ? r[1] : false;
}

/** `ref-lemma`: the lemma a ref names, or false. */
export function refLemma(r: Ref): string | F {
  return typeof r === "object" && !("cont" in r) ? (r[2] ?? false) : false;
}

/** `literal-clauses`: the literal layer as a list of [clause index or false, segments]. */
export function literalClauses(items: readonly LiteralItem[]): [number | F, readonly Segment[]][] {
  let i = 0;
  return items.map((item) => (isClause(item) ? [i++, item.clause] : [false, [item]]));
}

/** `literal-segments`: the literal layer's segments in order, clauses flattened. */
export function literalSegments(items: readonly LiteralItem[]): Segment[] {
  return literalClauses(items).flatMap(([, segs]) => segs);
}

/** `segments-text`: the segments' English joined with single spaces. */
export function segmentsText(segs: readonly Segment[]): string {
  return segs.map(segmentText).join(" ");
}

const isFootnoteItem = (x: Ref | FootnoteItem): x is FootnoteItem =>
  typeof x === "object" && "footnote" in x;
const segmentItems = (s: ReadableSegment) => s.slice(1) as (Ref | FootnoteItem)[];

/** A readable segment's footnote (#259), if it has one. */
export const segmentFootnote = (s: ReadableSegment): string | undefined =>
  segmentItems(s).find(isFootnoteItem)?.footnote;

/** A readable segment as a plain segment: its footnote left out. */
export const withoutFootnote = (s: ReadableSegment): Segment => [
  s[0],
  ...segmentItems(s).filter((x): x is Ref => !isFootnoteItem(x)),
];

/**
 * The readable layer's text, a footnoted segment written as its markup,
 * `[english](note)` (#259, src/council/footnotes.ts).
 */
export const readableText = (segs: readonly ReadableSegment[]): string =>
  segs
    .map((s) => {
      const note = segmentFootnote(s);
      return note === undefined ? s[0] : `[${s[0]}](${note})`;
    })
    .join(" ");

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

/** `primary-refs`: word number -> the first ref in SEGS that aligns it (not a {cont: N}). */
function primaryRefs(segs: readonly Segment[]): Map<number, Ref> {
  const h = new Map<number, Ref>();
  for (const s of segs) {
    for (const r of segmentRefs(s)) {
      const n = refN(r);
      if (!isContRef(r) && !h.has(n)) h.set(n, r);
    }
  }
  return h;
}

const findWord = (words: WordRow[], n: number): WordRow | undefined => words.find((w) => w.n === n);

/**
 * `word-lemma-resolver`: word number -> its lemma (NFC): the lemma written
 * in the word's literal ref when there is one, else the table's; false for a
 * word the verse does not have.
 */
function wordLemmaResolver(words: WordRow[], segs: readonly Segment[]): (n: number) => string | F {
  const prim = primaryRefs(segs);
  return (n) => {
    const w = findWord(words, n);
    if (!w) return false;
    const r = prim.get(n);
    const l = r !== undefined ? refLemma(r) : false;
    return nfc(l !== false ? l : w.lemma);
  };
}

/** `default-sense`: the first sense listed for LEMMA in the concordance: what a bare ref means. */
export function defaultSense(glosses: Glosses, lemma: string | F): string | F {
  const senses = lemma === false ? undefined : glosses.get(lemma);
  return senses && senses.length > 0 ? senses[0].sense : false;
}

/** One use of a word in a verse's literal layer. */
export interface VerseUse {
  n: number;
  lemma: string;
  /** The sense named, or the lemma's default (false when the lemma has no senses). */
  sense: string | F;
  /** Whether the ref is bare, so the sense is the default. */
  isDefault: boolean;
  /** The word's segment joined to its {cont: n} segments by " … ". */
  english: string;
}

/** `verse-uses`: each Greek word aligned in a verse's literal layer, in English order. */
export function verseUses(verse: TranslationVerse, words: WordRow[], glosses: Glosses): VerseUse[] {
  const segs = literalSegments(verse.literal ?? []);
  const lemmaOf = wordLemmaResolver(words, segs);
  return segs.flatMap((s) =>
    segmentRefs(s).flatMap((r): VerseUse[] => {
      if (isContRef(r)) return [];
      const n = refN(r);
      const l = refLemma(r);
      const lemma = l !== false ? nfc(l) : lemmaOf(n);
      if (lemma === false) return [];
      const sense = refSense(r);
      const conts = segs.filter((s2) =>
        segmentRefs(s2).some((r2) => isContRef(r2) && r2.cont === n)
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
 * still a name; ἐγώ "I" is not), plus "God" (κύριος "lord" is a common
 * word, #130). Sorted by name, each
 * name's lemmas sorted, a lemma listed once per gloss that gives the name.
 */
function nameTable(glosses: Glosses): NameEntry[] {
  const byName = new Map<string, string[]>();
  for (const [lemma, senses] of glosses) {
    const capitalLemma = lemma !== "" && isCharUpperCase(Array.from(lemma)[0]);
    for (const { sense, gloss } of senses) {
      for (const g of gloss) {
        const isName =
          g === "God" ||
          ((sense === "name" || capitalLemma) && g !== "" && isCharUpperCase(Array.from(g)[0]));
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

// ---- From the Greek alone (data/AGENTS.md rule 21) ---------------------------
//
// Reasoning text (a concordance why, a translation note or untranslated why,
// a literal override's or phrase's why) may not appeal to the Hebrew, a
// Latin translation or another translation, nor cite the Three (Aquila,
// Symmachus, Theodotion) or their sigla α′ σ′ θ′ οἱ γ′ (#221). Bare "Latin" is not flagged: an
// English gloss's Latin etymology ("senate", from senex) is not a Latin
// translation (owner, 2026-12-02, #177). The hits found when the rule was made are
// listed in data/greek-only-baseline.tsv (#177 works them off); any
// other hit fails, and so does a baseline line that no longer matches.

/** A piece of reasoning text and where it is: "path: lemma sense", "path: gen.1.2#9". */
export interface Reasoning {
  readonly where: string;
  readonly text: string;
}

// Case-sensitive and whole-word, so "Hebrews" (the book) and "mt" pass.
const OTHER_SOURCE =
  /(?<![\p{L}\p{N}])(?:Hebrew|Heb\.|Hebraisms?|Masoretic|MT|Aramaic|Targums?|Peshitta|Vulgate|Old Latin|Vetus Latina|Itala|KJV|AV|NKJV|RSV|NRSV|ESV|NASB|NIV|NETS|NAB|NJB|JPS|Brenton|Douay|English Bibles?|Aquila|Symmachus|Theodotion|(?:οἱ γ|[ασθ])[′ʹ'])(?![\p{L}\p{N}])/gu;

/** The terms TEXT appeals to, sorted and each once. */
export const otherSourceTerms = (text: string): string[] =>
  sortStrings([...new Set(text.match(OTHER_SOURCE) ?? [])]);

/** The reasoning of concordance ENTRIES in PATH: each sense's why. */
export const glossReasoning = (path: string, entries: readonly GlossEntry[]): Reasoning[] =>
  entries.flatMap(({ lemma, senses }) =>
    senses.map((s) => ({ where: `${path}: ${lemma} ${s.sense}`, text: s.why }))
  );

/** The reasoning of translation file PATH: its notes and untranslated whys. */
export const translationReasoning = (
  path: string,
  entries: readonly TranslationEntry[]
): Reasoning[] =>
  entries.flatMap((e, i): Reasoning[] =>
    !isVerse(e)
      ? [{ where: `${path}: note ${i + 1}`, text: e.note }]
      : [
          ...(e.notes ?? []).map((n, j) => ({
            where: `${path}: verse ${e.verse} note ${j + 1}`,
            text: typeof n === "string" ? n : n.note,
          })),
          ...(e.untranslated ?? []).map((u) => ({
            where: `${path}: verse ${e.verse} untranslated ${u.word}`,
            text: u.why,
          })),
        ]
  );

/**
 * `check-greek-only`: problems with REASONING against BASELINE (location ->
 * the terms it was allowed when the rule was made, comma-joined).
 */
export function checkGreekOnly(
  reasoning: readonly Reasoning[],
  baseline: ReadonlyMap<string, string>,
  baselinePath = "data/greek-only-baseline.tsv"
): string[] {
  const found = new Map(
    reasoning.flatMap(({ where, text }): [string, string[]][] => {
      const terms = otherSourceTerms(text);
      return terms.length === 0 ? [] : [[where, terms]];
    })
  );
  const appeals = [...found].flatMap(([where, terms]) => {
    const allowed = (baseline.get(where) ?? "").split(",");
    const added = terms.filter((t) => !allowed.includes(t));
    if (added.length > 0) {
      return [
        `${where}: reasoning appeals to ${added.map(quote).join(", ")}; the GSB is rendered from the Greek alone (data/AGENTS.md rule 21): rest it on Greek usage and our own Greek data, and drop the appeal to the Hebrew or other translations`,
      ];
    }
    return terms.join(",") === baseline.get(where)
      ? []
      : [
          `${baselinePath}: ${where}: now appeals only to ${terms.join(",")}; change its terms column to that`,
        ];
  });
  const stale = [...baseline.keys()]
    .filter((where) => !found.has(where))
    .map(
      (where) =>
        `${baselinePath}: ${where}: no longer appeals to the Hebrew or other translations (or is gone); delete its line`
    );
  return [...appeals, ...stale];
}

// ---- Proper names from the Greek (data/AGENTS.md rule 8, #182) ---------------
//
// Every name gloss is the lemma transliterated by the owner's scheme
// (./names.ts), with its possessive and Greek plural, unless
// data/name-exceptions.tsv lists the sense as rendered by hand.

/** data/name-exceptions.tsv: lemma, sense and why per line, # comments. */
export const readNameExceptions = (path: string): NameException[] =>
  existsSync(path)
    ? readLines(path)
        .filter((l) => l !== "" && !l.startsWith("#") && !l.startsWith("lemma\t"))
        .map((l) => {
          const [lemma, sense] = splitTab(l);
          return { lemma: nfc(lemma), sense: sense ?? "" };
        })
    : [];

/**
 * `check-names`: problems with the name glosses of ENTRIES: each must follow
 * the #182 scheme unless EXCEPTIONS lists it, and every exception must still
 * name a name sense. EXCEPTIONS_PATH names the list in the messages.
 */
export function checkNames(
  entries: readonly { readonly lemma: string; readonly senses: readonly NameSense[] }[],
  exceptions: readonly NameException[],
  exceptionsPath = "data/name-exceptions.tsv"
): string[] {
  const listed = new Set(exceptions.map((x) => `${x.lemma}\t${x.sense}`));
  const seen = new Set<string>();
  const problems = entries.flatMap(({ lemma, senses }) =>
    senses.flatMap((s): string[] => {
      // a name's marks only on a name, a title's only on a common noun
      const marks = isNameSense(lemma, s)
        ? s.apposition !== undefined
          ? [`lemma ${lemma} sense ${s.sense}: apposition marks a title, not a name; remove it`]
          : s.place !== undefined && (s.person !== undefined || s.female !== undefined)
            ? [
                `lemma ${lemma} sense ${s.sense}: place and ${s.person !== undefined ? "person" : "female"} contradict; a place is no person, so keep the one the Greek shows`,
              ]
            : []
        : (["female", "gentilic", "place"] as const)
            .filter((k) => s[k] !== undefined)
            .map(
              (k) =>
                `lemma ${lemma} sense ${s.sense}: ${k} marks a name (a capitalized lemma and gloss); remove it`
            );
      if (!isNameSense(lemma, s)) return marks;
      if (marks.length > 0) return marks;
      const key = `${lemma}\t${s.sense}`;
      if (listed.has(key)) {
        seen.add(key);
        return [];
      }
      const t = transliterate(lemma);
      const plurals = namePlurals(lemma);
      const allowed = new Set([t, `${t}'s`, ...plurals.flatMap((p) => [p, `${p}'s`, `${p}'`])]);
      const where = `lemma ${lemma} sense ${s.sense}`;
      const fix = `; render it from the Greek by the #182 scheme (src/gsb/names.ts), or list it in ${exceptionsPath} with a why`;
      const first =
        s.gloss[0] === t
          ? []
          : [`${where}: gloss ${quote(s.gloss[0])} should be ${quote(t)}${fix}`];
      const others = s.gloss
        .slice(1)
        .filter((g) => isCharUpperCase(Array.from(g)[0]) && !allowed.has(g))
        .map(
          (g) =>
            `${where}: gloss ${quote(g)} is not a form of ${quote(t)} (expected one of ${[...allowed].map(quote).join(", ")})${fix}`
        );
      const plural =
        s.plural === undefined || plurals.includes(s.plural)
          ? []
          : [
              `${where}: plural ${quote(s.plural)} should be ${plurals.map(quote).join(" or ")}, the Greek plural${fix}`,
            ];
      return [...first, ...others, ...plural];
    })
  );
  const stale = exceptions
    .filter((x) => !seen.has(`${x.lemma}\t${x.sense}`))
    .map(
      (x) =>
        `${exceptionsPath}: ${x.lemma} ${x.sense} is not a name sense in the concordance (or is listed twice); delete its line`
    );
  return [...problems, ...stale];
}

// ---- Foreign words kept in Greek letters (#177, #215) ------------------------
//
// A lowercase lemma the literal data tags N-OI (an indeclinable noun) is a
// foreign word the Greek keeps in its own letters: every one of its glosses
// is the lemma transliterated by the #182 scheme, lowercase (ἁβειρά habeira,
// εἵν hein), and its plural, if any, the Greek plural or the same word,
// unless data/loanword-exceptions.tsv lists the sense (same format as the
// name exceptions). A declined loanword (σάββατον sabbaton, σίκλος siklos)
// carries no N-OI tag: its sense is marked `transliterated: true` in the
// concordance instead, and checked the same way.

/**
 * `check-loanwords`: problems with the glosses of ENTRIES whose lemma is in
 * FOREIGN (lowercase, tagged N-OI), and of each sense marked transliterated:
 * each such sense's first gloss must be the lemma transliterated, lowercase,
 * unless EXCEPTIONS lists it; every
 * exception must still name such a sense.
 */
export function checkLoanwords(
  entries: readonly { readonly lemma: string; readonly senses: readonly NameSense[] }[],
  foreign: ReadonlySet<string>,
  exceptions: readonly NameException[],
  exceptionsPath = "data/loanword-exceptions.tsv"
): string[] {
  const listed = new Set(exceptions.map((x) => `${x.lemma}\t${x.sense}`));
  const seen = new Set<string>();
  const problems = entries
    .filter(({ lemma }) => !/^\p{Lu}/u.test(lemma))
    .flatMap(({ lemma, senses }) =>
      senses.flatMap((s): string[] => {
        if (!foreign.has(lemma) && s.transliterated !== true) return [];
        const key = `${lemma}\t${s.sense}`;
        if (listed.has(key)) {
          seen.add(key);
          return [];
        }
        const t = transliterate(lemma).toLowerCase();
        const plurals = namePlurals(lemma).map((p) => p.toLowerCase());
        const where = `lemma ${lemma} sense ${s.sense}`;
        const fix = `; a foreign word the Greek keeps in its own letters (tagged N-OI, or marked transliterated: true) is rendered from the Greek by the #182 scheme (src/gsb/names.ts), lowercase, or list it in ${exceptionsPath} with a why`;
        const first =
          s.gloss[0] === t
            ? []
            : [`${where}: gloss ${quote(s.gloss[0])} should be ${quote(t)}${fix}`];
        const plural =
          s.plural === undefined || plurals.includes(s.plural)
            ? []
            : [
                `${where}: plural ${quote(s.plural)} should be ${plurals.map(quote).join(" or ")}${fix}`,
              ];
        return [...first, ...plural];
      })
    );
  const stale = exceptions
    .filter((x) => !seen.has(`${x.lemma}\t${x.sense}`))
    .map(
      (x) =>
        `${exceptionsPath}: ${x.lemma} ${x.sense} is not a sense of a lowercase N-OI lemma or a transliterated sense in the concordance (or is listed twice); delete its line`
    );
  return [...problems, ...stale];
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
    for (const { sense, gloss } of senses) {
      if (sense === "name") continue;
      for (const g of gloss) for (const w of g.match(LETTER_TOKEN) ?? []) h.add(w);
    }
  }
  return h;
}

// (built once per glosses table: the checker lints hundreds of chapters)
const glossTables = new WeakMap<Glosses, [NameEntry[], Set<string>]>();

/**
 * `check-chapter`: problems in one chapter file, as strings naming FILE and
 * the verse. ENTRIES is the file's entries (validated against its schema),
 * VERSES the book's Greek table (see readGreekTable), GLOSSES the parsed
 * concordance.
 */
export function checkChapter(
  file: string,
  bookId: string,
  chapter: number | string,
  entries: readonly TranslationEntry[],
  verses: TableVerse[],
  glosses: Glosses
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

  function checkVerse(verse: TranslationVerse): string[] {
    const ref = `${bookId}.${chapter}.${verse.verse}`;
    const found = table.get(ref);
    const e = (msg: string): string => err(ref, msg);
    if (!found) {
      return [
        e(
          'no such verse in the Greek table data/greek/; check the verse number (lettered verses are strings: verse: "35a")'
        ),
      ];
    }
    if (seen.has(ref)) return [e("verse appears twice; merge the two - verse: entries")];
    seen.add(ref);
    if (!verse.literal) {
      return [
        e(
          "missing literal: [...]; only a chapter that data/literal/ generates may leave it out (make gsb/literal)"
        ),
      ];
    }
    const words: WordRow[] = found;

    const wordAt = (n: number): WordRow | undefined => findWord(words, n);
    const { readable } = verse;
    const used = new Set<number>();
    const segs = literalSegments(verse.literal);
    const lemmaOf = wordLemmaResolver(words, segs);
    const contTexts = new Map<number, string[]>();
    const contTextsOf = (n: number): string[] => contTexts.get(n) ?? [];

    const refLemmaStar = (r: Ref): string | F => {
      const l = refLemma(r);
      return l !== false ? nfc(l) : lemmaOf(refN(r));
    };
    const greek = (n: number): string => wordAt(n)?.text ?? "?";
    const use = (n: number, what: string): string[] => {
      if (!wordAt(n)) {
        return [
          e(
            `${what} refers to Greek word ${n}, which this verse does not have (${words.length === 0 ? "our text leaves the whole verse out" : `words ${words[0].n}-${words[words.length - 1].n}`})`
          ),
        ];
      }
      if (used.has(n)) {
        return [
          e(
            `Greek word ${n} (${greek(n)}) is aligned twice; give each Greek word to exactly one segment (a later part of its English takes {cont: ${n}})`
          ),
        ];
      }
      used.add(n);
      return [];
    };

    // {cont: N} must come after the segment that aligns N. Also fills
    // contTexts (N -> the continuing segments' text), which checkRef reads,
    // so this runs first.
    function checkConts(): string[] {
      const first = new Map<number, number>();
      const errs: string[] = [];
      segs.forEach((s, i) => {
        for (const r of segmentRefs(s)) {
          const n = refN(r);
          const text = segmentText(s);
          if (!isContRef(r)) {
            if (!first.has(n)) first.set(n, i);
          } else if (!wordAt(n)) {
            errs.push(
              e(
                `segment ${quote(text)} continues Greek word ${n}, which this verse does not have (${words.length === 0 ? "our text leaves the whole verse out" : `words ${words[0].n}-${words[words.length - 1].n}`})`
              )
            );
          } else if (!first.has(n)) {
            errs.push(
              e(
                `segment ${quote(text)} has {cont: ${n}}, but no earlier segment aligns word ${n} (${greek(n)}); put ${n} (with its sense) in the segment where its English starts and {cont: ${n}} in the later part`
              )
            );
          } else if (first.get(n) === i) {
            errs.push(
              e(`segment ${quote(text)} both aligns and continues word ${n}; drop the {cont: ${n}}`)
            );
          } else {
            contTexts.set(n, [...(contTexts.get(n) ?? []), text]);
          }
        }
      });
      return errs;
    }

    function checkRef(seg: Segment, r: Ref): string[] {
      const n = refN(r);
      const w = wordAt(n);
      if (!w) return [];
      const l = refLemma(r);
      const lemma = nfc(l !== false ? l : w.lemma);
      const senses = glosses.get(lemma);
      const conts = contTextsOf(n).map(stripSupplied);
      const text = [stripSupplied(segmentText(seg)), ...conts].join(" ");
      if (lemma === "") {
        return [
          e(
            `Greek word ${n} (${w.text}) has no lemma in the table; write [${n}, <sense>, "<lemma>"]`
          ),
        ];
      }
      if (!senses) {
        return [
          e(
            `lemma ${lemma} (word ${n}, ${w.text}) is not in the concordance; add - {lemma: ${quote(lemma)}, senses: [{sense: <name>, gloss: ["..."], why: "..."}]}`
          ),
        ];
      }
      const named = refSense(r);
      const sense = named !== false ? senses.find((s) => s.sense === named) : senses[0];
      if (!sense) {
        return [
          e(
            `lemma ${lemma} has no sense ${named} (it has ${senses.map((s) => s.sense).join(", ")}); fix the name or add the sense to data/lexicon/glosses/`
          ),
        ];
      }
      const textWords = wordsOf(text);
      // (a negation inside a multi-word gloss: "are not next of kin" holds
      // "are next of kin", "is not amazed" "is amazed")
      // (and a question's subject: "Is he/she/it about", "are you overjoyed")
      const noNot = (t: string): string =>
        t.replace(/ (not|i|you|he|she|it|we|they)(?= )/g, "").replaceAll(" he/she/it ", " ");
      if (
        sense.gloss.includes("") ||
        // (a gloss's own supplied letters, as in the segment: μάν "man[na]", #215)
        sense.gloss.map(stripSupplied).some(
          (g) =>
            textWords.includes(wordsOf(g)) ||
            (wordsOf(g).trim().includes(" ") && noNot(textWords).includes(noNot(wordsOf(g)))) ||
            // (a gloss's last preposition dropped where it has no object,
            // literal round 12: "will not have mercy" for "have mercy on")
            (/ \S+ (on|at|to|of|from|with) $/.test(wordsOf(g)) &&
              noNot(textWords).includes(noNot(wordsOf(g).replace(/ \S+ $/, " "))))
        )
      ) {
        return [];
      }
      const contPart =
        conts.length === 0
          ? ""
          : ` with its {cont: ${n}} part${plural(conts.length)} ${quote(conts.join(" … "))}`;
      return [
        e(
          `segment ${quote(segmentText(seg))}${contPart} renders ${lemma} (word ${n}) but holds none of its glosses for sense ${sense.sense}${named !== false ? "" : " (the default: first listed)"} (gloss: [${sense.gloss.map(quote).join(", ")}]); use the concordance gloss, name another sense [${n}, <sense>], or add a form/sense in data/lexicon/glosses/`
        ),
      ];
    }

    function checkSegment(seg: Segment): string[] {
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
            `segment ${quote(text)} has unbalanced or nested brackets; write each supplied word or phrase as [word]`
          )
        );
      } else if (isSuppliedOnly(text)) {
        if (refs.length > 0) {
          out.push(
            e(
              `segment ${quote(text)} is all [supplied] but has Greek words; a supplied word has no Greek behind it, so drop the numbers or take the translated words out of the brackets`
            )
          );
        }
      } else if (refs.length === 0) {
        out.push(
          e(
            `segment ${quote(text)} has no Greek words; add the word numbers it translates or bracket it as [supplied]`
          )
        );
      } else {
        if (hasWord(bare, "the") && !lemmas.includes("ὁ")) {
          out.push(
            e(`segment ${quote(text)} has "the" but no Greek article behind it; bracket it: [the]`)
          );
        }
        if (hasAnyWord(bare, ["a", "an"]) && !lemmas.some((l) => l === "τις" || l === "εἷς")) {
          out.push(
            e(
              `segment ${quote(text)} has an indefinite article Greek does not have; bracket it: [a]`
            )
          );
        }
      }
      for (const r of primaries) out.push(...use(refN(r), `segment ${quote(text)}`));
      for (const r of primaries) out.push(...checkRef(seg, r));
      return out;
    }

    // Keep the source's ambiguity: per aligned segment.
    function ambiguity(layer: string, seg: Segment): string[] {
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
      const ownGlosses = lemmas.flatMap((l) => (glosses.get(l) ?? []).flatMap((s) => s.gloss));
      const tokens = text.match(NAME_TOKEN) ?? [];
      const firstWord = tokens.length > 0 ? tokens[0] : false;
      // (the segment's words counted once, not per name: the name list has
      // thousands of entries)
      const tokenCount = nameCounter(text);
      const segNames = names.filter(([name]) => {
        // (the cheap test first: lowercasing every name for every segment
        // was most of the time `make gsb/literal/check` took)
        if (tokenCount(name) === 0) return false;
        const low = stringDowncase(name);
        return (
          !ownGlosses.includes(low) &&
          !(firstWord === name && tokenCount(name) === 1 && commonWords.has(low))
        );
      });
      const out: string[] = [];
      // A demonstrative's English is its segment plus, in the literal layer,
      // its {cont: N} parts.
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
              `${layer} segment ${quote(text)} renders the demonstrative ${refLemmaStar(r) as string} (word ${n}, ${greek(n)}) as a personal pronoun or name; keep it a demonstrative ("this [one]", "that [one]") so the referent stays as open as in the Greek (data/AGENTS.md rule 9)`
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
            `${layer} segment ${quote(text)} says ${quote(name)}, but its Greek (${behind}) has no ${nameLemmas.join(" or ")}; a name the Greek does not say resolves an open referent: keep the Greek's pronoun or demonstrative, or align the name to the word that says it (data/AGENTS.md rule 9)`
          )
        );
      }
      return out;
    }

    function checkReadable(): string[] {
      // The council writes the readable layer (data/AGENTS.md rule 17): a hand
      // draft has none until its book is exported.
      // Only its alignment is checked; its wording is the council's.
      if (readable === undefined || typeof readable === "string") return [];
      return readable.flatMap((rs) =>
        segmentRefs(withoutFootnote(rs)).flatMap((r) =>
          wordAt(refN(r))
            ? []
            : [
                e(
                  `readable segment refers to Greek word ${refN(r)}, which this verse does not have`
                ),
              ]
        )
      );
    }

    const out = checkConts();
    out.push(...segs.flatMap(checkSegment));
    out.push(...segs.flatMap((s) => ambiguity("literal", s)));
    for (const x of verse.untranslated ?? []) out.push(...use(x.word, "untranslated"));
    for (const w of words) {
      if (!(w.n !== false && used.has(w.n))) {
        out.push(
          e(
            `Greek word ${w.n} (${w.text}) is not translated; add it to a literal segment or to untranslated: [{word: ${w.n}, why: "reason"}]`
          )
        );
      }
    }
    out.push(...checkReadable());
    for (const x of verse.notes ?? []) {
      if (typeof x !== "string" && !wordAt(x.word)) {
        out.push(e(`note on Greek word ${x.word}, which this verse does not have`));
      }
    }
    return out;
  }

  return entries.flatMap((entry) => (isVerse(entry) ? checkVerse(entry) : []));
}
