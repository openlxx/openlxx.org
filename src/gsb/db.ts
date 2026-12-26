// The Greek Source Bible database (data/schema.sql): built from the text
// files under data/. The builder writes the database as SQL text, statement
// by statement (writeSql), and runs that text in one SQLite connection inside
// one transaction (buildDatabase); `npm run gsb:db -- sql` prints the text.
//
// First ported from scripts/lib/gsb-db.scm in jamesaorson/ursinia (the
// builder half). The SQL text is pinned (pinned-sql.test.ts hashes it). Function
// names are the Guile names in camelCase. Scheme's #f is `false`; SQL NULL is
// written for false and for "", and EMPTY is the empty string ''.
//
// Paths are relative to the working directory, which must hold data/ (the
// repo root, or a test fixture tree). Inputs that are missing simply load no
// rows.

import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname } from "node:path";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { bookByDisplayName, bookSlug } from "./bible.js";
import { foldKey, readLines, readText, splitTab } from "./core.js";
import { isCharAlphabetic, stringToNumber, stringTrimBoth } from "./guile.js";
import { koineAudioName, koineEspeak, koineIpa, koineKey } from "./koine.js";
import {
  type Chapter,
  chapterLess,
  chooseReadings,
  literalChapterKey,
  literalChapterPath,
  literalFiles,
  literalFormRows,
  literalOverrides,
  literalPhrases,
  loadLiteralEnv,
  type Reading,
} from "./literal.js";
import {
  isVerse,
  type LiteralVerse,
  type TranslationVerse,
  type WordOverride,
} from "./data-yaml.js";
import {
  commonVerse,
  type Page,
  pageHeader,
  pageLines,
  parsePage,
  parseVersificationRow,
  lineItems,
  type Range,
} from "./swete.js";
import {
  bookField,
  type BookRow,
  bookFileStem,
  chapterFileNumber,
  chapterFiles,
  checkGlosses,
  type Glosses,
  literalClauses,
  parseGlosses,
  readBooks,
  readGlosses,
  readBookText,
  type TableVerse,
  readableText,
  readLiteralChapter,
  readTranslation,
  type Segment,
  segmentRefs,
  segmentsText,
  segmentText,
  sortStrings,
  translationDir,
  verseUses,
  withoutFootnote,
  type WordRow,
  isContRef,
  refN,
} from "./translation.js";
import { plainText } from "../council/footnotes.js";
import { BM_APPARATUS, bmManuscript, readBmLeaves, readBmOmitted } from "./brooke-mclean.js";
import { notesFiles, rowsPath as hpRowsPath } from "./holmes-parsons.js";
import { editDistance } from "./swete-apparatus.js";
import {
  APPARATUS,
  inScope,
  readApparatusRows,
  readCollated,
  runningTexts,
  WITNESS_COLUMNS,
  witnessValues,
} from "./witnesses.js";
import { readFamilies } from "./families.js";

type F = false;

/** A lemma without its homograph's label: 'μήν (II)' is μήν. */
const unlabeled = (lemma: string): string => lemma.replace(/ \([IV]+\)$/, "");

/** `spelling`: LEMMA with what does not tell two words apart taken out: case,
 * breathings and diaeresis, a name's accents, ς, ει for ι, a doubled letter,
 * and a verb's middle -ομαι for -ω. */
function spelling(lemma: string, name: boolean): string {
  return unlabeled(lemma)
    .normalize("NFD")
    .replace(name ? /\p{M}/gu : /[\u0313\u0314\u0308]/gu, "")
    .toLowerCase()
    .replace(/ς/g, "σ")
    .replace(/ει/g, "ι")
    .replace(/(\p{L})\1/gu, "$1")
    .replace(/ομαι$/, "ω");
}

/** `spelling-variant`: whether lemmas A and B are one word spelled two ways
 * (#286): Σειών and Σιών, γένημα and γέννημα, Μωσῆς and Μωϋσῆς, not θεέ and
 * θεός. A common word's accent and vowels tell words apart (καλός, κάλος;
 * βάρος, βάρις), so it must spell the same but for one consonant more or less
 * (ἐμπίμπρημι, ἐμπίπρημι); a name, capitalized in both, may differ by a
 * letter, or by two in a longer name (Ἠλειού, Ἠλίας). A name and a common
 * word differ (Βάαλ, βάαλ). */
export function spellingVariant(a: string, b: string): boolean {
  const isName = (l: string) => l[0] !== l[0].toLowerCase();
  if (isName(a) !== isName(b)) return false;
  const [x, y] = [a, b].map((l) => Array.from(spelling(l, isName(a))));
  if (!isName(a)) {
    const [short, long] = x.length < y.length ? [x, y] : [y, x];
    const without = (i: number) => [...long.slice(0, i), ...long.slice(i + 1)].join("");
    return (
      short.join("") === long.join("") ||
      (long.length === short.length + 1 &&
        long.some((c, i) => /[^αεηιουω\p{M}]/u.test(c) && without(i) === short.join("")))
    );
  }
  return editDistance(x, y) <= (Math.min(x.length, y.length) >= 5 ? 2 : 1);
}

// ---- SQL text ----------------------------------------------------------------

/** The Guile's 'empty: the empty string, written '' (a bare "" is NULL). */
export const EMPTY = Symbol("empty");

/** A value of a row: NULL for false, null, undefined and "". */
type Value = Json | null | undefined | typeof EMPTY;

/** A value json writes. */
type Json = string | number | boolean | readonly Json[];

/** `json`: JSON text for strings, numbers, booleans and arrays. */
export function json(x: Json): string {
  if (typeof x === "string") {
    let out = '"';
    for (const c of x) {
      if (c === '"') out += '\\"';
      else if (c === "\\") out += "\\\\";
      else if (c < " ") out += "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0");
      else out += c;
    }
    return out + '"';
  }
  if (typeof x === "number") return String(x);
  if (x === true) return "true";
  if (x === false) return "false";
  return "[" + x.map(json).join(",") + "]";
}

/** `sql`: the SQL literal for X. */
export function sql(x: Value): string {
  if (x === false || x === null || x === undefined || x === "") return "NULL";
  if (x === EMPTY) return "''";
  if (typeof x === "number") return String(x);
  if (typeof x === "string") return "'" + x.replaceAll("'", "''") + "'";
  throw new TypeError(`sql: not a value: ${JSON.stringify(x)}`);
}

/** `text`: S, the empty string written as '' rather than NULL. */
const text = (s: string): string | typeof EMPTY => (s === "" ? EMPTY : s);

/** `insert`: INSERT ROWS into TABLE, 500 rows per statement. */
function* insert(table: string, columns: readonly string[], rows: readonly Value[][]) {
  for (let i = 0; i < rows.length; i += 500) {
    const values = rows
      .slice(i, i + 500)
      .map((r) => "(" + r.map(sql).join(",") + ")")
      .join(",\n");
    yield `INSERT INTO ${table}(${columns.join(",")}) VALUES\n${values};\n`;
  }
}

// ---- Reading inputs ----------------------------------------------------------

/** `slurp`: PATH's text, or "" when it is absent. */
const slurp = (path: string): string => (existsSync(path) ? readText(path) : "");

/** `tsv-rows`: data rows of a TSV file (header dropped), each a list of fields; none if absent. */
function tsvRows(path: string): string[][] {
  return existsSync(path) ? readLines(path).slice(1).map(splitTab) : [];
}

/** `pad`: ROW cut or padded with "" to N fields. */
const pad = (row: readonly string[], n: number): string[] =>
  [...row, ...Array<string>(n).fill("")].slice(0, n);

function insertTsv(table: string, columns: readonly string[], path: string) {
  return insert(
    table,
    columns,
    tsvRows(path).map((r) => pad(r, columns.length))
  );
}

/** `dir-files`: sorted names in DIR matching RX (none if DIR is absent). */
function dirFiles(dir: string, rx: RegExp): string[] {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  return sortStrings(names.filter((f) => rx.test(f)));
}

// Anchors: the same #<book>-<chapter>-<verse> ids as the KJV and BSB pages
// wherever the book is the same book; the GSB id otherwise.
const SHARED_BOOKS: Record<string, string> = {
  gen: "Genesis",
  exod: "Exodus",
  lev: "Leviticus",
  num: "Numbers",
  deut: "Deuteronomy",
  josh: "Joshua",
  judg: "Judges",
  ruth: "Ruth",
  "1kgdms": "1 Samuel",
  "2kgdms": "2 Samuel",
  "3kgdms": "1 Kings",
  "4kgdms": "2 Kings",
  "1chr": "1 Chronicles",
  "2chr": "2 Chronicles",
  esth: "Esther",
  job: "Job",
  // Psalms keep Swete's (LXX) numbers in their refs; the shared slug is
  // safe because the site's verse ids follow verses.english_ref (Hebrew
  // psalm numbers), so #psalm-23-1 is English Psalm 23 (#67).
  ps: "Psalm",
  prov: "Proverbs",
  eccl: "Ecclesiastes",
  song: "Song of Solomon",
  isa: "Isaiah",
  jer: "Jeremiah",
  lam: "Lamentations",
  ezek: "Ezekiel",
  dan: "Daniel",
  hos: "Hosea",
  joel: "Joel",
  amos: "Amos",
  obad: "Obadiah",
  jonah: "Jonah",
  mic: "Micah",
  nah: "Nahum",
  hab: "Habakkuk",
  zeph: "Zephaniah",
  hag: "Haggai",
  zech: "Zechariah",
  mal: "Malachi",
  matt: "Matthew",
  mark: "Mark",
  luke: "Luke",
  john: "John",
  acts: "Acts",
  rom: "Romans",
  "1cor": "1 Corinthians",
  "2cor": "2 Corinthians",
  gal: "Galatians",
  eph: "Ephesians",
  phil: "Philippians",
  col: "Colossians",
  "1thess": "1 Thessalonians",
  "2thess": "2 Thessalonians",
  "1tim": "1 Timothy",
  "2tim": "2 Timothy",
  titus: "Titus",
  phlm: "Philemon",
  heb: "Hebrews",
  jas: "James",
  "1pet": "1 Peter",
  "2pet": "2 Peter",
  "1john": "1 John",
  "2john": "2 John",
  "3john": "3 John",
  jude: "Jude",
  rev: "Revelation",
};

/** `book-anchor` */
function bookAnchor(id: string): string {
  const name = Object.hasOwn(SHARED_BOOKS, id) ? SHARED_BOOKS[id] : undefined;
  if (name === undefined) return id;
  const book = bookByDisplayName(name);
  if (!book) throw new Error(`book-anchor: no book named ${name}`);
  return bookSlug(book);
}

/** `markdown-section`: the body of the `## HEADING` section of markdown TEXT, or "". */
export function markdownSection(text: string, heading: string): string {
  const start = text.indexOf("\n## " + heading);
  if (start < 0) return "";
  const nl = text.indexOf("\n", start + 1);
  const body = (nl < 0 ? text.length : nl) + 1;
  const e = text.indexOf("\n## ", body);
  const end = e < 0 ? text.length : e;
  return stringTrimBoth(text.slice(Math.min(body, end), end));
}

// ---- Swete page files: where each verse is printed, and Swete's own number ---

const SWETE = "data/sources/swete";
/** Swete's unaccented capitals with the accented form each is said by (data/audio/README.md). */
const CAPITALS = "data/audio/capitals.tsv";

/** A row of leaves.tsv: book volume scan first last step note. */
type LeavesRow = string[];

/** `swete-leaves` */
function sweteLeaves(): LeavesRow[] {
  return tsvRows(SWETE + "/leaves.tsv").map((r) => pad(r, 7));
}

/** A page file of a book (Guile: (leaf volume . page)). */
interface BookPage {
  leaf: number;
  volume: number;
  page: Page;
}

const PAGE_FILE = /^v([0-9]+)-([0-9]+)\.txt$/;

/** `book-pages`: every page file of BOOK, in file name order. */
function bookPages(book: string): BookPage[] {
  const dir = `${SWETE}/pages/${book}`;
  return dirFiles(dir, PAGE_FILE).map((f) => {
    const m = PAGE_FILE.exec(f)!;
    return { leaf: Number(m[2]), volume: Number(m[1]), page: parsePage(slurp(dir + "/" + f)) };
  });
}

/**
 * `leading-run`: the leaves of PAGES that make up the verse tables: the run
 * of done pages from the book's first leaf.
 */
function leadingRun(pages: readonly BookPage[], first: number | null, step: number): number[] {
  const acc: number[] = [];
  let want = first;
  for (const { leaf, page } of pages) {
    if (leaf === want && pageHeader(page, "done") !== null) {
      acc.push(leaf);
      want = want + step;
    } else break;
  }
  return acc;
}

/** `versification-ranges` (malformed rows are merge's to report) */
function versificationRanges(book: string): Range[] {
  return tsvRows(SWETE + "/versification.tsv").flatMap((r): Range[] => {
    const range = r[0] === book ? parseVersificationRow(r) : null;
    return range ? [range] : [];
  });
}

/** An english.tsv range: Swete's first and last c:v, and the English book.c.v of the first ("" when none). */
type EnglishRange = readonly [
  from: readonly [Chapter, number],
  to: readonly [Chapter, number],
  english: readonly [string, number, number] | null,
];

/** `sweteCv`: "c:v" as (chapter verse), the chapter a number or a section's letter; null when it is not one. */
function sweteCv(s: string): [Chapter, number] | null {
  const m = /^([0-9]+|[A-Z]):([0-9]+)$/.exec(s);
  return m ? [/^[0-9]+$/.test(m[1]) ? Number(m[1]) : m[1], Number(m[2])] : null;
}

/** `english-ranges`: BOOK's rows of data/sources/swete/english.tsv. */
export function englishRanges(book: string): EnglishRange[] {
  return tsvRows(SWETE + "/english.tsv").flatMap((r): EnglishRange[] => {
    if (r[0] !== book) return [];
    const [from, to] = [sweteCv(r[1] ?? ""), sweteCv(r[2] ?? "")];
    const e = /^([a-z0-9-]+)\.([0-9]+)\.([0-9]+)$/.exec(r[3] ?? "");
    if (!from || !to || (r[3] !== "" && r[3] !== undefined && !e)) {
      throw new Error(
        `${SWETE}/english.tsv: bad row ${r.join(" ")} (FROM and TO are Swete's c:v, ENGLISH is <slug>.<chapter>.<verse> or empty)`
      );
    }
    return [[from, to, e ? [e[1], Number(e[2]), Number(e[3])] : null]];
  });
}

/** (chapter verse) A is before or at B: numbered chapters in order, a lettered section only against itself. */
function cvAtMost(a: readonly [Chapter, number], b: readonly [Chapter, number]): boolean {
  if (typeof a[0] === "number" && typeof b[0] === "number")
    return a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]);
  return a[0] === b[0] && a[1] <= b[1];
}

/**
 * `english-ref`: a verse's traditional English chapter:verse as
 * `<slug>.<chapter>.<verse>` (data/schema.sql, verses.english_ref): by the
 * english.tsv range holding Swete's own number SWETE (its chapter and verse
 * shifted alike), null where the range has no English; else the verse's own
 * REF under the book's SLUG, which is already the common numbering.
 */
export function englishRef(
  ranges: readonly EnglishRange[],
  slug: string,
  ref: string,
  swete: string | null
): string | null {
  const cv = swete === null ? null : sweteCv(swete);
  const range =
    cv === null ? undefined : ranges.find(([from, to]) => cvAtMost(from, cv) && cvAtMost(cv, to));
  if (range === undefined || cv === null) return `${slug}.${ref.split(".").slice(1).join(".")}`;
  const [from, , english] = range;
  if (english === null) return null;
  const [book, ec, ev] = english;
  const chapter = typeof cv[0] === "number" ? ec + cv[0] - (from[0] as number) : ec;
  return `${book}.${chapter}.${ev + cv[1] - from[1]}`;
}

/** Where a verse is printed: swete-ref leaf-first line-first leaf-last line-last. */
type Loc = [string, number, number, number, number];

const show = (x: Chapter | number | F): string => (x === false ? "#f" : String(x));

/** A printed line's kind: `S` at the poetry's left edge, `S1` indented, `T` a psalm title line. */
export type LineKind = "S" | "S1" | "T";

/**
 * `verse-locations`: "chapter.verse" (common numbering) -> where it is
 * printed, from the page files of the leaves in RUN; and with it each
 * verse's printed lines: [n, kind] for its first word and every word that
 * starts a `{S}`, `{S1}` or `{T}` line (a turned-over `{S2}` line runs on
 * with the line before it; a word hyphenated across lines belongs to the
 * first), with the verse's word count to check them against.
 */
function verseLocations(book: string, pages: readonly BookPage[], run: readonly number[]) {
  type Ref = [c: Chapter, v: number, part: string];
  const hits: [Chapter, number | string, [string, number, number]][] = [];
  type Lines = { c: Chapter; v: number | string; words: number; starts: [number, LineKind][] };
  const lines = new Map<string, Lines>();
  let ch: Chapter | F = false;
  let sv: number | F = false;
  let ref: Ref | F = false;
  let kind: LineKind | F = false;
  let joined = false;
  for (const { leaf, page } of pages) {
    if (!run.includes(leaf)) continue;
    for (const [n, line] of pageLines(page)) {
      const marked = /\{(S1|S2|S|T)\}/.exec(line)?.[1];
      const starts = marked !== undefined && marked !== "S2";
      if (starts) kind = marked as LineKind;
      let fresh = starts;
      for (const it of lineItems(line)) {
        if (typeof it === "string") {
          if (ref !== false && Array.from(it).some(isCharAlphabetic)) {
            const [c, v, part] = ref;
            const label = part === "" ? v : String(v) + part;
            hits.push([c, label, [`${show(ch)}:${show(sv)}`, leaf, n]]);
            if (kind !== false) {
              const key = `${c}.${label}`;
              const verse = lines.get(key) ?? { c, v: label, words: 0, starts: [] };
              lines.set(key, verse);
              const tokens = it.replace(/[¶§]/g, "").split(/\s+/).filter(Boolean);
              for (let i = 0; i < tokens.length; i++) {
                if (joined) {
                  joined = false;
                  continue;
                }
                verse.words++;
                if (verse.words === 1 || fresh) verse.starts.push([verse.words, kind]);
                fresh = false;
              }
            }
          }
        } else if (it.k === "chapter") ch = it.n;
        else if (it.k === "verse") {
          // A title line continuing the title under way (Ps 50: the title runs on into verse 2).
          if (it.kind === "title" && ref !== false && ref[0] === ch) continue;
          sv = it.n;
          ref = ch !== false ? [ch, it.n, ""] : false;
        } else if (it.k === "common") ref = [it.c, it.v, it.part];
      }
      joined = line.replace(/[¶§]/g, "").trimEnd().endsWith("-");
    }
  }
  // english-numbering (the payloads are not text, so no rows are joined)
  const ranges = versificationRanges(book);
  const english = (c0: Chapter, v0: number | string): string =>
    commonVerse(c0, v0, ranges).join(".");
  const table = new Map<string, Loc>();
  for (const [c, v, [swete, leaf, n]] of hits) {
    const key = english(c, v);
    const old = table.get(key);
    table.set(key, old ? [old[0], old[1], old[2], leaf, n] : [swete, leaf, n, leaf, n]);
  }
  const verseLines = new Map([...lines.values()].map((l) => [english(l.c, l.v), l]));
  return { table, verseLines };
}

// ---- Translation files -------------------------------------------------------

/** A word's use in the literal layer: lemma, sense, whether the sense is the default. */
type Use = [lemma: string, sense: string | F, isDefault: boolean];

/** A translated verse, ready to insert (Guile: the alist translation-rows makes). */
interface TranslationRows {
  ref: string;
  status: string;
  literal: string;
  readable: string;
  /** The readable layer's own status: `reviewed` once exported from the council (#126). */
  readableStatus: string;
  segments: Value[][];
  aligned: Value[][];
  untranslated: Value[][];
  notes: Value[][];
  uses: Map<number, Use>;
  source?: string;
}

/** `translation-rows`: the rows of one VERSE of BOOK-ID's CHAPTER. */
function translationRows(
  bookId: string,
  chapter: Chapter,
  verse: TranslationVerse,
  words: WordRow[],
  glosses: Glosses
): TranslationRows {
  const ref = `${bookId}.${chapter}.${verse.verse}`;
  const uses = new Map<number, Use>();
  for (const u of verseUses(verse, words, glosses)) {
    if (!uses.has(u.n)) uses.set(u.n, [u.lemma, u.sense, u.isDefault]);
  }
  const readable = verse.readable ?? "";
  const literal = literalClauses(verse.literal ?? []);
  const segments: Value[][] = [];
  const alignedRows: Value[][] = [];
  let seg = 0;
  const addSegment = (layer: string, clause: number | F, s: Segment) => {
    seg++;
    const refs = segmentRefs(s);
    segments.push([ref, layer, seg, clause, text(segmentText(s)), refs.length === 0 ? 1 : 0]);
    refs.forEach((r, i) => {
      const n = refN(r);
      const cont = isContRef(r);
      const use = layer === "literal" && !cont ? uses.get(n) : undefined;
      alignedRows.push([
        ref,
        layer,
        seg,
        i + 1,
        n,
        cont ? 1 : 0,
        use ? use[0] : false,
        use ? use[1] : false,
        layer === "literal" && !cont ? (use && use[2] ? 1 : 0) : false,
      ]);
    });
  };
  for (const [clause, segs] of literal) for (const s of segs) addSegment("literal", clause, s);
  seg = 0;
  if (typeof readable !== "string")
    for (const s of readable) addSegment("readable", false, withoutFootnote(s));
  return {
    ref,
    status: verse.status,
    literal: segmentsText(literal.flatMap(([, segs]) => segs)),
    // A footnoted segment as its markup, [english](note) (#259): the site parses it.
    readable: typeof readable === "string" ? readable : readableText(readable),
    readableStatus: verse.status,
    segments,
    aligned: alignedRows,
    untranslated: (verse.untranslated ?? []).map((x) => [ref, x.word, x.why]),
    notes: (verse.notes ?? []).map((x) =>
      typeof x === "string"
        ? [bookId, chapter, ref, false, x]
        : [bookId, chapter, ref, x.word, x.note]
    ),
    uses,
  };
}

/** `generated-chapters`: chapters with a generated literal layer in data/literal/NN-<id>/. */
function generatedChapters(book: BookRow): Chapter[] {
  return literalFiles(bookFileStem(book), ".yaml").flatMap((p) => {
    const k = literalChapterKey(p.slice(p.lastIndexOf("/") + 1));
    return k === false ? [] : [k];
  });
}

/**
 * `merge-verse` (rule 16a): the generated verse's status and literal layer,
 * the hand verse's readable layer and notes. The readable layer keeps the
 * hand verse's status (rowsOf).
 */
function mergeVerse(generated: LiteralVerse, hand: TranslationVerse | undefined): TranslationVerse {
  return {
    verse: generated.verse,
    status: generated.status,
    literal: generated.literal,
    ...(hand?.readable !== undefined ? { readable: hand.readable } : {}),
    ...(hand?.notes !== undefined ? { notes: hand.notes } : {}),
  };
}

/**
 * `book-translation`: BOOK's translated verses, and its book and chapter
 * notes as notes rows. A chapter generated in data/literal/ takes its
 * literal layer from there and its readable layer and notes from
 * data/translation/.
 */
function bookTranslation(
  book: BookRow,
  greek: Map<string, WordRow[]>,
  glosses: Glosses
): [TranslationRows[], Value[][]] {
  const id = bookField(book, "id");
  const dir = translationDir(book);
  const bookNotes: Value[][] = existsSync(dir + "/book.yaml")
    ? readTranslation(dir + "/book.yaml").flatMap((f) =>
        isVerse(f) ? [] : [[id, false, false, false, f.note]]
      )
    : [];
  const hand = chapterFiles(book).flatMap((f) => {
    const n = chapterFileNumber(f);
    return n === false ? [] : [n];
  });
  const gen = generatedChapters(book);
  const chapters: Chapter[] = [...hand];
  for (const c of gen) if (!chapters.includes(c)) chapters.push(c);
  chapters.sort((a, b) => (chapterLess(a, b) ? -1 : chapterLess(b, a) ? 1 : 0));
  const verses: TranslationRows[] = [];
  const notes: Value[][] = [];
  for (const chapter of chapters) {
    const handPath =
      typeof chapter === "number"
        ? `${dir}/${String(chapter).padStart(3, "0")}.yaml`
        : `${dir}/${chapter}.yaml`;
    const handEntries = existsSync(handPath) ? readTranslation(handPath) : [];
    const handVerses = handEntries.filter(isVerse);
    for (const f of handEntries) {
      if (!isVerse(f)) notes.push([id, chapter, false, false, f.note]);
    }
    const genVerses = gen.includes(chapter)
      ? readLiteralChapter(literalChapterPath(book, chapter))
      : false;
    const rowsOf = (verse: TranslationVerse, readableStatus: string, source: string) => ({
      ...translationRows(
        id,
        chapter,
        verse,
        greek.get(`${id}.${chapter}.${verse.verse}`) ?? [],
        glosses
      ),
      readableStatus,
      source,
    });
    if (genVerses !== false) {
      for (const verse of genVerses) {
        const hand = handVerses.find((h) => h.verse === verse.verse);
        verses.push(rowsOf(mergeVerse(verse, hand), hand?.status ?? verse.status, "generated"));
      }
    } else {
      for (const verse of handVerses) {
        if (!verse.literal) {
          throw new Error(
            `${handPath}: verse ${verse.verse} has no literal layer and data/literal/ does not generate the chapter; run make gsb/lint`
          );
        }
        verses.push(rowsOf(verse, verse.status, "hand"));
      }
    }
  }
  return [verses, [...bookNotes, ...notes]];
}

// ---- Building ----------------------------------------------------------------

/**
 * `decision-rows`: decisions.tsv's rows, compacted as
 * transcription_decision_rows stores them, and the transcription_bases rows.
 */
function decisionRows(tsv: string[][], leaves: LeavesRow[]): [Value[][], Value[][]] {
  const bases = new Map<string, number>();
  const order: Value[][] = [];
  const basisId = (s: string): number | F => {
    if (s === "") return false;
    let i = bases.get(s);
    if (i === undefined) {
      i = order.length + 1;
      bases.set(s, i);
      order.push([i, s]);
    }
    return i;
  };
  const rows = tsv.map((r, k): Value[] => {
    const [book, scan, leaf, line, a, b, c, chosen, basis] = pad(r, 9);
    const reading = (x: string): Value => (x === "" ? EMPTY : x === chosen ? false : x);
    const l = leaves.find((x) => x[0] === book);
    const own = l ? l[2] : false;
    return [
      book,
      leaf,
      line,
      k + 1,
      scan !== own && scan,
      reading(a),
      reading(b),
      reading(c),
      chosen,
      basisId(basis),
    ];
  });
  return [rows, order];
}

const CC0 =
  "To the extent possible under law, the authors have dedicated all copyright and related rights in the Greek Source Bible (the translation, the transcription, the notes and all of its data) to the public domain worldwide under CC0 1.0 (https://creativecommons.org/publicdomain/zero/1.0/). No permission or attribution is needed.";

const DESCRIPTION =
  "The Greek Source Bible: an English translation of the whole Bible from Greek (the Old Testament from the Septuagint in our own transcription of Swete's edition, the New Testament from Nestle 1904 with the longer Textus Receptus readings restored and marked), with every Greek word tagged and every translation and transcription decision recorded.";

/** Options of writeSql. */
export interface WriteOptions {
  /** Called with each line of a problem that stops the build (Guile: to stderr). */
  say?: (line: string) => void;
}

/** `write-sql`: the whole database as SQL text, from the files under data/, in pieces of whole statements. */
export function* writeSql(options: WriteOptions = {}): Generator<string> {
  const say = options.say ?? ((l: string) => process.stderr.write(l + "\n"));
  const glossEntries = readGlosses();
  const errors = checkGlosses(glossEntries);
  if (errors.length > 0) {
    for (const e of errors) say(`data/lexicon/glosses/: ${e}`);
    throw new Error("fix the concordance first (see `make gsb/lint`)");
  }
  const glosses = parseGlosses(glossEntries);
  // The scripted literal layer's data: its readings give LXX words their
  // grammar tag (words.morph).
  const { env, problems } = loadLiteralEnv();
  if (problems.length > 0) {
    for (const p of problems) say(p);
    throw new Error("fix data/literal/ first (see `make gsb/literal/check`)");
  }
  // A word whose lemma the literal layer changes (#286) keeps the table's
  // Strong's number when its lemma is only a spelling of the table's (or of
  // that number's headword); else it takes its new lemma's number, matched by
  // lemma or headword, or none.
  const strongsByLemma = new Map<string, readonly string[]>();
  const lemmasByStrong = new Map<string, readonly string[]>();
  for (const [strong, lemma, headword] of tsvRows("data/lexicon/strongs.tsv")) {
    const keys = [...new Set([lemma, headword].map(unlabeled))];
    lemmasByStrong.set(strong, keys);
    for (const key of keys) strongsByLemma.set(key, [...(strongsByLemma.get(key) ?? []), strong]);
  }
  const strongFor = (lemma: string, tableLemma: string, table: string): Value => {
    const spelt = [tableLemma, ...(lemmasByStrong.get(table) ?? [])];
    if (spelt.some((l) => spellingVariant(lemma, l))) return table;
    const numbers = strongsByLemma.get(lemma) ?? [];
    if (numbers.includes(table)) return table;
    return numbers.length === 1 ? numbers[0] : false;
  };
  const books = readBooks();
  const leaves = sweteLeaves();
  const pages = new Map(books.map((b) => [bookField(b, "id"), bookPages(bookField(b, "id"))]));
  const runs = new Map(
    books.map((b) => {
      const id = bookField(b, "id");
      const l = leaves.find((x) => x[0] === id);
      return [
        id,
        l ? leadingRun(pages.get(id)!, stringToNumber(l[3]), stringToNumber(l[5]) ?? 1) : [],
      ];
    })
  );
  let verseId = 0;
  const otSpellings = new Set<string>();
  // Swete's unaccented capitals (flag caps) and the accented form each is said by.
  const capitalsRows = tsvRows(CAPITALS).map((r) => pad(r, 5));
  const capitalsByWord = new Map(capitalsRows.map((r) => [`${r[0]}#${r[1]}`, r]));
  const spokenAs = new Map<string, string>();
  const allNotes: Value[][] = [];
  const schema = slurp("data/schema.sql");

  yield schema;
  yield "BEGIN;\n";

  // meta and sources
  const dates = [...pages.values()].flatMap((ps) =>
    ps.flatMap(({ page }) => {
      const done = pageHeader(page, "done");
      return done !== null ? [done[0] as string] : [];
    })
  );
  const readme = slurp("data/README.md");
  yield* insert(
    "meta",
    ["key", "value"],
    (
      [
        ["name", "Greek Source Bible"],
        ["short_name", "GSB"],
        ["description", DESCRIPTION],
        ["homepage", "https://openlxx.org/"],
        ["license", "CC0-1.0"],
        ["license_statement", CC0],
        ["updated", dates.length === 0 ? "" : sortStrings(dates).at(-1)!],
        ["schema", schema],
        ["resource_gaps", markdownSection(readme, "Known gaps in open resources")],
        ["readme_greek", readme],
        ["readme_translation", slurp("data/translation/README.md")],
      ] as [string, string][]
    ).map(([k, v]) => [k, text(v)])
  );
  yield* insert(
    "sources",
    ["name", "readme"],
    dirFiles("data/sources", /^[a-z0-9-]+$/).flatMap((d) => {
      const p = `data/sources/${d}/README.md`;
      return existsSync(p) ? [[d, slurp(p)]] : [];
    })
  );

  // books
  yield* insert(
    "books",
    [
      "ord",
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
      "slug",
    ],
    books.map((b, i) => [
      i + 1,
      bookField(b, "nn"),
      bookField(b, "id"),
      bookField(b, "english"),
      bookField(b, "greek"),
      bookField(b, "testament"),
      bookField(b, "deuterocanonical") === "yes" ? 1 : 0,
      bookField(b, "role"),
      bookField(b, "source"),
      bookField(b, "notes"),
      stringToNumber(bookField(b, "chapters")),
      bookAnchor(bookField(b, "id")),
    ])
  );

  // verses, words, translation, search: one book at a time
  for (const book of books) {
    const id = bookField(book, "id");
    // our text (#452); SWETE is his, for what is his: the witnesses' running
    // texts and the pronunciations
    const { swete, verses, departures } = readBookText(book);
    const greek = new Map<string, WordRow[]>();
    for (const [r, ws] of verses) greek.set(r, ws);
    const printed = new Map<string, string>();
    for (const r of tsvRows(`${SWETE}/${bookFileStem(book)}.tsv`)) {
      if (r.length >= 3) printed.set(r[0] + "." + r[1], r[2]);
    }
    const { table: where, verseLines } = verseLocations(id, pages.get(id)!, runs.get(id)!);
    const slug = bookAnchor(id);
    const english = englishRanges(id);
    const [tr, otherNotes] = bookTranslation(book, greek, glosses);
    const translated = new Map(tr.map((t) => [t.ref, t]));
    const start = verseId;
    allNotes.push(...otherNotes);
    yield* insert(
      "verses",
      [
        "id",
        "ref",
        "book",
        "chapter",
        "verse",
        "swete_ref",
        "english_ref",
        "leaf_first",
        "line_first",
        "leaf_last",
        "line_last",
        "printed",
        "greek",
      ],
      verses.map(([ref, ws]) => {
        const parts = ref.split(".");
        const cv = parts.slice(1).join(".");
        const loc: Value[] = where.get(cv) ?? [false, false, false, false, false];
        verseId++;
        const t = ws.map((w) => w.pre + w.text + w.post).join(" ");
        const asPrinted = printed.get(cv);
        // printed only where it differs from the published text
        return [
          verseId,
          ref,
          id,
          stringToNumber(parts[1]) ?? parts[1],
          parts[2],
          loc[0],
          englishRef(english, slug, ref, typeof loc[0] === "string" ? loc[0] : null),
          ...loc.slice(1),
          asPrinted !== undefined && asPrinted !== t ? asPrinted : false,
          text(t),
        ];
      })
    );
    yield* insert(
      "text_departures",
      ["ref", "n", "status", "swete", "rule", "witness", "apparatus"],
      departures.map((d) => [d.ref, d.n, d.status, d.swete, d.rule, d.witness, d.apparatus])
    );
    const ot = bookField(book, "testament") === "OT";
    const rowsOf = ([ref, ws]: TableVerse) => {
      // LXX: lemma and tag of the reading the literal layer chooses, where it has a tag.
      const readings: (Reading | F)[] = ot ? chooseReadings(env, ref, ws) : ws.map(() => false);
      return ws.map((w, i): Value[] => {
        const r = readings[i];
        const tagged = r !== false && r.tag !== false && w.morph === "" ? r : false;
        return [
          ref,
          w.n,
          id,
          w.pre,
          w.text,
          w.post,
          tagged ? tagged.lemma : w.lemma,
          tagged && tagged.lemma !== w.lemma && w.lemma !== ""
            ? strongFor(tagged.lemma, w.lemma, w.strong)
            : w.strong,
          tagged ? tagged.tag : w.morph,
          w.flags.length > 0 ? json(w.flags) : false,
        ];
      });
    };
    const wordRows = verses.flatMap(rowsOf);
    // the Septuagint's words and lemmas as printed, for the pronunciations
    // tables: ours, and the verses of Swete's that ours departs from. A word still in Swete's unaccented capitals (flag caps) is said
    // by the accented form recorded for it in data/audio/capitals.tsv.
    if (ot) {
      const departed = new Set(departures.map((d) => d.ref));
      const printedRows = swete.filter(([ref]) => departed.has(ref)).flatMap(rowsOf);
      for (const r of [...wordRows, ...printedRows]) {
        const note = (s: Value) => {
          if (typeof s === "string" && s !== "") otSpellings.add(s);
        };
        const flags = r[9];
        if (typeof flags === "string" && flags.includes('"caps"')) {
          const [ref, n, text] = [String(r[0]), String(r[1]), String(r[4])];
          const c = capitalsByWord.get(`${ref}#${n}`);
          if (c === undefined || c[2] !== text) {
            throw new Error(
              `${ref}#${n} ${text} is in Swete's capitals; add its spoken form to ${CAPITALS}:\n` +
                `${ref}\t${n}\t${text}\t<accented form>\t<basis: the same form elsewhere in Swete, lemma and morphology>`
            );
          }
          const before = spokenAs.get(text);
          if (before !== undefined && before !== c[3]) {
            throw new Error(`${CAPITALS}: ${text} is said as both ${before} and ${c[3]}`);
          }
          // an empty spoken form leaves the word without audio; its basis says why
          if (c[3] !== "") {
            spokenAs.set(text, c[3]);
            note(text);
          }
        } else note(r[4]);
        note(r[6]);
      }
    }
    yield* insert(
      "words",
      ["ref", "n", "book", "pre", "word", "post", "lemma", "strong", "morph", "flags"],
      wordRows
    );
    // Other manuscripts' readings (#217), from Swete's apparatus: the Old
    // Testament outside the deuterocanon.
    if (ot && bookField(book, "deuterocanonical") !== "yes") {
      const sweteRows = readApparatusRows(`${APPARATUS}/${bookFileStem(book)}.tsv`).filter(inScope);
      yield* insert(
        "witness_readings",
        WITNESS_COLUMNS,
        sweteRows.map((r) => witnessValues(r))
      );
      const collated = readCollated(APPARATUS, id);
      yield* insert(
        "witness_leaves",
        ["source", "book", "leaf", "collated"],
        [...collated].map(([k, c]) => ["swete", id, Number(k.split(":")[1]), c])
      );
      // Each collated manuscript's running text, verse by verse (#217).
      yield* insert(
        "witness_texts",
        ["source", "manuscript", "ref", "text", "status"],
        runningTexts(
          swete.flatMap(([ref, ws]) => {
            const [sweteRef, leafFirst, , leafLast] =
              where.get(ref.split(".").slice(1).join(".")) ?? [];
            return typeof sweteRef === "string" &&
              typeof leafFirst === "number" &&
              typeof leafLast === "number"
              ? [
                  {
                    ref,
                    sweteRef,
                    words: ws.map((w) => w.text),
                    leaves: Array.from(
                      { length: leafLast - leafFirst + 1 },
                      (_, i) => leafFirst + i
                    ),
                  },
                ]
              : [];
          }),
          sweteRows,
          collated
        )
      );
      // The other editions' Greek manuscripts, in the same row format:
      // Brooke–McLean (#219; `collated` is the leaf's `# witnesses` line)
      // and Holmes–Parsons (#220; its witness is its manuscript number),
      // with the rows it credits to an interpreter (status `interpreter`).
      const editions = [
        {
          source: "brooke-mclean",
          rows: `${BM_APPARATUS}/${bookFileStem(book)}.tsv`,
          ms: bmManuscript,
          leaves: readBmLeaves(id).map(([leaf, l]) => [leaf, l.printed] as const),
        },
        {
          source: "holmes-parsons",
          rows: hpRowsPath(book),
          ms: (w: string) => w,
          leaves: notesFiles(id).map((f) => [f.leaf, null] as const),
        },
      ];
      for (const e of editions) {
        yield* insert(
          "witness_readings",
          WITNESS_COLUMNS,
          readApparatusRows(e.rows, true).map((r) => witnessValues(r, e.source, e.ms))
        );
        yield* insert(
          "witness_leaves",
          ["source", "book", "leaf", "collated"],
          e.leaves.map(([leaf, c]) => [e.source, id, leaf, c])
        );
      }
      const omitted = readBmOmitted(id);
      const refs = readApparatusRows(`${BM_APPARATUS}/${bookFileStem(book)}.tsv`, true).map(
        (r) => r.ref
      );
      yield* insert(
        "witness_omissions",
        ["source", "book", "source_ref", "omitted"],
        [...new Set(refs)].flatMap((ref) => {
          const ms = omitted.get(ref) ?? [];
          return ms.length ? [["brooke-mclean", id, ref, ms.join(" ")]] : [];
        })
      );
    }
    // ponytail: Psalms only, the one book the site sets as poetry lines (#88);
    // Proverbs, Job and the rest have the markers too, add them here to show theirs.
    if (id === "ps") {
      const lineRows = verses.flatMap(([ref, ws]) => {
        const l = verseLines.get(ref.split(".").slice(1).join("."));
        if (!l) return [];
        if (l.words !== ws.length) {
          throw new Error(
            `${ref}: ${l.words} words on its printed lines but ${ws.length} in data/greek; check the page file's line markers and hyphens`
          );
        }
        return l.starts.map(([n, kind]): Value[] => [ref, n, kind]);
      });
      yield* insert("verse_lines", ["ref", "n", "kind"], lineRows);
    }
    for (const t of tr) {
      if (!greek.has(t.ref)) {
        throw new Error(
          `translated verse has no Greek row in data/greek (run make gsb/lint): ${t.ref}`
        );
      }
    }
    yield* insert(
      "translation",
      ["ref", "layer", "status", "text", "source"],
      tr.flatMap((t) => [
        [t.ref, "literal", t.status, text(t.literal), t.source],
        ...(t.readable === "" ? [] : [[t.ref, "readable", t.readableStatus, t.readable, "hand"]]),
      ])
    );
    yield* insert(
      "translation_segments",
      ["ref", "layer", "seg", "clause", "text", "supplied"],
      tr.flatMap((t) => t.segments)
    );
    yield* insert(
      "translation_words",
      ["ref", "layer", "seg", "pos", "n", "cont", "lemma", "sense", "default_sense"],
      tr.flatMap((t) => t.aligned)
    );
    yield* insert(
      "untranslated",
      ["ref", "n", "reason"],
      tr.flatMap((t) => t.untranslated)
    );
    allNotes.push(...tr.flatMap((t) => t.notes));
    yield* insert(
      "search",
      ["rowid", "greek", "greek_plain", "lemmas", "english"],
      verses.map(([ref, ws], i) => {
        const t = translated.get(ref);
        const lemmas = ws.flatMap((w) => {
          const use = t && typeof w.n === "number" ? t.uses.get(w.n) : undefined;
          const l = use ? use[0] : w.lemma;
          return l !== "" ? [l] : [];
        });
        return [
          start + i + 1,
          ws.map((w) => w.text).join(" "),
          ws.map((w) => foldKey(w.text)).join(" "),
          lemmas.join(" "),
          // The readable layer only once approved (#161): drafts are not searched.
          t ? t.literal + " " + (t.readableStatus === "reviewed" ? plainText(t.readable) : "") : "",
        ];
      })
    );
  }

  // notes (book, chapter, verse and word notes, in file order per book)
  yield* insert(
    "notes",
    ["id", "book", "chapter", "ref", "n", "markdown"],
    allNotes.map((r, i) => [i + 1, ...r])
  );

  // concordance
  yield* insert(
    "glosses",
    ["lemma", "sense", "ord", "gloss", "forms", "why"],
    glossEntries.flatMap((entry) =>
      entry.senses.map((s, i): Value[] => [
        entry.lemma.normalize("NFC"),
        s.sense,
        i + 1,
        // '' is a gloss (unrendered), not NULL: written as ''''.
        text(s.gloss[0]),
        json(s.gloss),
        s.why,
      ])
    )
  );
  yield* insertTsv(
    "lexicon",
    ["strong", "lemma", "strongs_headword", "gloss", "definition", "definition_source"],
    "data/lexicon/strongs.tsv"
  );

  // transcription
  yield* insert(
    "transcription_pages",
    [
      "book",
      "leaf",
      "scan",
      "volume",
      "printed_page",
      "box",
      "done_date",
      "method",
      "status",
      "in_tables",
      "text",
    ],
    [...pages].flatMap(([book, ps]) =>
      ps.map(({ leaf, volume, page }) => {
        const scan = pageHeader(page, "scan");
        const done = pageHeader(page, "done");
        const box = pageHeader(page, "box");
        const path = `${SWETE}/pages/${book}/v${volume}-${String(leaf).padStart(4, "0")}.txt`;
        return [
          book,
          leaf,
          scan !== null ? scan[0] : "",
          volume,
          scan !== null ? scan[2] : false,
          box !== null ? box.join(" ") : false,
          done !== null ? done[0] : false,
          done !== null && done.length > 1 ? done[1] : false,
          done !== null ? "done" : "in progress",
          runs.get(book)!.includes(leaf) ? 1 : 0,
          slurp(path),
        ];
      })
    )
  );
  const [decisions, bases] = decisionRows(tsvRows(SWETE + "/decisions.tsv"), leaves);
  yield* insert(
    "transcription_decision_rows",
    [
      "book",
      "leaf",
      "line",
      "id",
      "scan",
      "reading_a",
      "reading_b",
      "reading_c",
      "chosen",
      "basis",
    ],
    decisions
  );
  yield* insert("transcription_bases", ["id", "basis"], bases);
  yield* insertTsv(
    "transcription_provenance",
    ["book", "chapter", "scan", "leaves", "printed_pages", "date", "method"],
    SWETE + "/provenance.tsv"
  );
  yield* insert(
    "transcription_leaves",
    ["book", "volume", "scan", "first_leaf", "last_leaf", "step", "note"],
    leaves
  );
  yield* insertTsv(
    "versification",
    ["book", "hebrew_from", "hebrew_to", "english"],
    SWETE + "/versification.tsv"
  );
  // Each witness's family (#217, rule 21; ./families.ts).
  yield* insert(
    "witness_families",
    ["source", "manuscript", "book", "first", "last", "family", "basis"],
    readFamilies().map((f) => [f.source, f.manuscript, f.book, f.from, f.to, f.family, f.basis])
  );

  // reports
  yield* insertTsv(
    "nt_variants",
    ["ref", "kind", "nestle1904", "tr"],
    "data/reports/nt-variants.tsv"
  );
  yield* insertTsv(
    "lxx_coverage",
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
    "data/reports/lxx-coverage.tsv"
  );
  yield* insertTsv(
    "lxx_unmatched_forms",
    ["rank", "form", "count"],
    "data/reports/lxx-unmatched-forms.tsv"
  );
  yield* insertTsv(
    "lxx_capitals",
    ["ref", "n", "swete", "status", "restored"],
    "data/reports/lxx-capitals.tsv"
  );
  yield* insertTsv(
    "nt_unaccented",
    ["ref", "n", "word", "strong"],
    "data/reports/nt-unaccented.tsv"
  );

  // The scripted literal layer's data (data/literal/README.md).
  yield* insert(
    "form_analyses",
    ["form", "ord", "lemma", "tag", "sense", "note", "file"],
    literalFormRows().rows.map(([path, form, lemma, tag, sense, note], i) => [
      form,
      i + 1,
      lemma,
      tag,
      sense,
      note,
      path,
    ])
  );
  yield* insert(
    "literal_overrides",
    [
      "ord",
      "ref",
      "n",
      "kind",
      "lemma",
      "tag",
      "sense",
      "english",
      "before",
      "after",
      "subject",
      "through",
      "why",
      "file",
    ],
    literalOverrides().map(([path, o], k): Value[] => {
      if ("pending" in o) {
        return [
          k + 1,
          o.pending,
          false,
          "pending",
          ...Array<F>(7).fill(false),
          o.through,
          o.why,
          path,
        ];
      }
      if ("word" in o) {
        const parts = o.word.split("#");
        const item = (key: Exclude<keyof WordOverride, "word">): Value => {
          const v = o[key];
          return v === undefined ? false : v === "" ? EMPTY : v;
        };
        return [
          k + 1,
          parts[0],
          stringToNumber(parts[1]),
          "word",
          item("lemma"),
          item("tag"),
          item("sense"),
          item("english"),
          item("before"),
          item("after"),
          item("subject"),
          false,
          item("why"),
          path,
        ];
      }
      return [
        k + 1,
        o.verse,
        false,
        "verse",
        false,
        false,
        false,
        false,
        false,
        false,
        false,
        false,
        o.why,
        path,
      ];
    })
  );
  const phrases = literalPhrases();
  yield* insert(
    "literal_phrases",
    ["ord", "lemmas", "senses", "english", "tag", "why"],
    phrases.map((p, i) => [i + 1, json(p.lemmas), json(p.senses), p.english, p.tag ?? false, p.why])
  );
  // pronunciations of the Septuagint's words and lemmas (./koine.ts)
  const keyOf = (t: string) => koineKey(spokenAs.get(t) ?? t);
  const texts = sortStrings([...otSpellings]).filter((t) => keyOf(t) !== null);
  const keys = sortStrings([...new Set(texts.map((t) => keyOf(t)!))]);
  yield* insert(
    "pronunciations",
    ["spelling", "ipa", "espeak", "audio"],
    keys.map((k) => [k, koineIpa(k), koineEspeak(k), koineAudioName(k)])
  );
  yield* insert(
    "pronunciation_keys",
    ["text", "spelling"],
    texts.map((t) => [t, keyOf(t)])
  );
  yield* insert(
    "spoken_capitals",
    ["ref", "n", "capitals", "spoken", "basis"],
    capitalsRows.map(([ref, n, capitals, spoken, basis]) => [
      ref,
      stringToNumber(n) ?? n,
      capitals,
      spoken,
      basis,
    ])
  );

  yield "INSERT INTO search(search) VALUES('optimize');\nCOMMIT;\nVACUUM;\n";
}

// ---- The database file ---------------------------------------------------------

/** The SQLite library's version, and what is missing for the database (null when nothing). */
export async function sqliteProblem(): Promise<string | null> {
  const db = await sqlite.open({ filename: ":memory:", driver: sqlite3.Database });
  try {
    const { v } = (await db.get<{ v: string }>("SELECT sqlite_version() AS v"))!;
    const [major, minor] = v.split(".").map(Number);
    if (major < 3 || (major === 3 && minor < 38)) {
      return `SQLite ${v} is too old (JSON functions need 3.38); reinstall the sqlite3 package (npm ci)`;
    }
    try {
      await db.exec("CREATE VIRTUAL TABLE t USING fts5(x);");
    } catch {
      return `this SQLite (${v}) has no FTS5 full-text search; reinstall the sqlite3 package (npm ci)`;
    }
    return null;
  } finally {
    await db.close();
  }
}

/**
 * `build-database!`: build the database file OUT from data/ (replacing it).
 * The SQL runs in pieces of about 16 MB, each of whole statements.
 */
export async function buildDatabase(out: string, options: WriteOptions = {}): Promise<void> {
  // The pid keeps two builds running at once from writing the same temporary file.
  const tmp = `${out}.tmp.${process.pid}`;
  rmSync(tmp, { force: true });
  mkdirSync(dirname(out), { recursive: true });
  const db = await sqlite.open({ filename: tmp, driver: sqlite3.Database });
  try {
    let chunk: string[] = [];
    let size = 0;
    for (const piece of writeSql(options)) {
      chunk.push(piece);
      size += piece.length;
      if (size > 16_000_000) {
        await db.exec(chunk.join(""));
        chunk = [];
        size = 0;
      }
    }
    await db.exec(chunk.join(""));
  } catch (e) {
    await db.close();
    rmSync(tmp, { force: true });
    throw e;
  }
  await db.close();
  if (!statSync(tmp).isFile()) throw new Error(`SQLite failed while building ${out}`);
  renameSync(tmp, out);
}
