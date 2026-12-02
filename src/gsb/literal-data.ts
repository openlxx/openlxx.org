// The scripted literal layer's data: the concordance senses with the
// generator's optional fields, the form analyses (data/literal/forms/*.tsv),
// the overrides and pinned verses (data/literal/overrides/*.yaml), the fixed
// phrases (data/literal/phrases.yaml), the New Testament readings of a form,
// and the chapter names of the generated files (see ./literal.ts for how
// the generator is split). Function names are the Guile names in camelCase
// (each doc comment gives the Guile name).
//
// Scheme's #f is `false`. The data files' entries come typed from
// ./data-yaml.js, validated against their schemas.

import { existsSync, readdirSync } from "node:fs";
import { dropThrowback, readLines, splitTab, spellingKey } from "./core.js";
import { hashTableOrder, isCharUpperCase, stringLess, stringListHash } from "./guile.js";
import {
  type GlossEntry,
  type GlossSense,
  type LiteralItem,
  type OverrideEntry,
  type Phrase,
  readData,
  type WordOverride,
} from "./data-yaml.js";
import { englishPast, englishPp, type F } from "./literal-english.js";
import {
  bookField,
  type BookRow,
  bookFileStem,
  chapterFileNumber,
  dataFileStem,
  greekTablePath,
  quote,
  readBooks,
  readGlosses,
  readGreekTable,
  sortStrings,
  type TableVerse,
} from "./translation.js";

// ---- Values ---------------------------------------------------------------------

/** `string-normalize-nfc` */
export const nfc = (s: string): string => s.normalize("NFC");

// ---- Concordance senses with the generator's fields ----------------------------
//
// - sense: name
//   gloss: [...]
//   why: "..."
//   verb: ["base", "past", "pp"]   (each optional, as plural, voice, genitive,
//   plural: "x"                     dative, subject ...: data/literal/README.md)

/** A concordance sense. */
export type Sense = GlossSense;

/** The senses table: NFC lemma → senses in order. */
export type Senses = Map<string, readonly Sense[]>;

/** `gloss-senses`: lemma → its senses. */
export function glossSenses(entries: readonly GlossEntry[]): Senses {
  return new Map(entries.map((e) => [nfc(e.lemma), e.senses]));
}

/** `field`: SENSE's field KEY, or false. */
export function field<K extends keyof Sense>(sense: Sense | F, key: K): NonNullable<Sense[K]> | F {
  return (sense && sense[key]) ?? false;
}

/** `gloss-list` */
export function glossList(sense: Sense | F): readonly string[] {
  return sense ? sense.gloss : [];
}

/** `gloss1`: the first gloss, or "". */
export function gloss1(sense: Sense | F): string {
  const g = glossList(sense);
  return g.length > 0 ? g[0] : "";
}

/**
 * `verb-base`: (head tail past pp) of a verb sense, from its (verb ...)
 * field or first gloss. (verb "come back" "came back" "come back") and the
 * older (verb "come back" "came" "come") both give the particle once.
 */
export function verbBase(sense: Sense | F): [string, string, string, string] {
  const v = field(sense, "verb");
  const phrase = v !== false && v.length > 0 ? v[0] : gloss1(sense);
  const words = phrase.split(" ");
  const head = words[0];
  const tail = words.slice(1).join(" ");
  const bare = (f: string): string => {
    return tail !== "" && f.endsWith(" " + tail)
      ? Array.from(f)
          .slice(0, Array.from(f).length - Array.from(tail).length - 1)
          .join("")
      : f;
  };
  return [
    head,
    tail,
    v !== false && v.length >= 2 ? bare(v[1]) : englishPast(head),
    v !== false && v.length >= 3 ? bare(v[2]) : englishPp(head),
  ];
}

/**
 * `active-voice?`: a passive form of SENSE rendered active: (voice active)
 * always (ὁράω appear: ὤφθη); (voice middle) only where the middle and
 * passive share their forms, the present, imperfect, perfect and pluperfect.
 */
export function isActiveVoice(sense: Sense | F, tense: string | F): boolean {
  const v = field(sense, "voice");
  if (v === "active") return true;
  if (v === "middle") return tense === "P" || tense === "I" || tense === "R" || tense === "L";
  return false;
}

// ---- Readings and the environment ----------------------------------------------

/**
 * A reading of a word (Guile: the list (lemma tag sense) with an optional
 * fourth element person-unsure). TAG is false for none.
 */
export interface Reading {
  lemma: string;
  tag: string | F;
  sense: string | F;
  unsure: boolean;
  /** made by the generator, the first singular or third plural twin of a listed reading */
  twin?: boolean;
}

/** `equal?` on readings. */
export function readingEq(a: Reading, b: Reading): boolean {
  return a.lemma === b.lemma && a.tag === b.tag && a.sense === b.sense && a.unsure === b.unsure;
}

/**
 * The generator's data (Guile: the list made by make-env, read with
 * env-forms, env-nt, env-senses, env-phrases, env-overrides, env-pins).
 * forms: form key → readings of the form rows; nt: form key → the New
 * Testament's readings, most frequent first; overrides: "ref#n" → the
 * word's override; pins: "ref" → the pinned verse's literal layer.
 */
export interface Env {
  forms: Map<string, Reading[]>;
  nt: Map<string, Reading[]>;
  senses: Senses;
  phrases: readonly Phrase[];
  overrides: Map<string, WordOverride>;
  pins: Map<string, readonly LiteralItem[]>;
  /** [first, last] refs of verses not generated yet (PendingVerses). */
  pending: readonly (readonly [string, string])[];
}

/** `make-env` */
export function makeEnv(
  forms: Map<string, Reading[]>,
  nt: Map<string, Reading[]>,
  senses: Senses,
  phrases: readonly Phrase[],
  overrides: Map<string, WordOverride>,
  pins: Map<string, readonly LiteralItem[]>,
  pending: readonly (readonly [string, string])[] = []
): Env {
  return { forms, nt, senses, phrases, overrides, pins, pending };
}

/**
 * `form-key`: how forms are matched: NFC, lowercase, grave as acute, an
 * enclitic's thrown back accent dropped (σπέρματός = σπέρματος).
 */
export function formKey(s: string): string {
  return dropThrowback(spellingKey(s.normalize("NFC")));
}

/** `sense-of`: LEMMA's sense NAME (false = the default, the first), or false. */
export function senseOf(env: Env, lemma: string | F, name: string | F): Sense | F {
  // (a lemma "" is a key like any other; #f finds nothing)
  const all = lemma === false ? undefined : env.senses.get(lemma);
  if (!all || all.length === 0) return false;
  if (name === false) return all[0];
  return all.find((s) => s.sense === name) ?? false;
}

/**
 * `verb-heads`: the English head word of every concordance sense of a Greek
 * verb (a lemma in -ω, -μι, -μαι).
 */
export function verbHeads(env: Env): Set<string> {
  const h = new Set<string>();
  for (const [lemma, senses] of env.senses) {
    if (!["ω", "ώ", "μι", "μαι"].some((e) => lemma.endsWith(e))) continue;
    for (const s of senses) {
      const g = verbBase(s)[0];
      if (g !== "") h.add(g);
    }
  }
  return h;
}

// ---- The data files (data/literal/README.md) ------------------------------------

const LITERAL_DIR = "data/literal";

/** `literal-files`: sorted paths of data/literal/SUB/*SUFFIX. */
export function literalFiles(sub: string, suffix: string): string[] {
  const dir = LITERAL_DIR + "/" + sub;
  if (!existsSync(dir)) return [];
  return sortStrings(readdirSync(dir).filter((f) => f.endsWith(suffix))).map((f) => dir + "/" + f);
}

/** A form row: [path, form, lemma, tag, sense, note]. */
export type FormRow = [string, string, string, string, string, string];

/**
 * `literal-form-rows`: every data row of data/literal/forms/*.tsv as [path,
 * form, lemma, tag, sense, note], and problems (short or long rows, a
 * reading repeated in one file).
 */
export function literalFormRows(): { rows: FormRow[]; problems: string[] } {
  const seenReadings = new Map<string, string>();
  const problems: string[] = [];
  const rows: FormRow[] = [];
  for (const path of literalFiles("forms", ".tsv")) {
    const lines = readLines(path);
    if (lines.length === 0) throw new TypeError(`${path}: empty file`);
    for (const line of lines.slice(1)) {
      const cols = splitTab(line);
      if (line.startsWith("#") || cols[0] === "form") continue;
      if (cols.length < 3) {
        problems.push(`${path}: row ${quote(line)} needs at least form, lemma, tag`);
        continue;
      }
      // (an extra tab would silently drop the note or shift it)
      if (cols.length > 5) {
        problems.push(
          `${path}: row ${quote(line)} has ${cols.length} columns; the columns are form, lemma, tag, sense, note (remove the extra tab)`
        );
        continue;
      }
      // One reading (form, lemma, tag and sense alike) twice in one file is
      // an error. The same reading in a later book's file is dropped, so
      // books can be analyzed in parallel; a form's readings may span
      // files, earliest file first.
      const k = formKey(cols[0]);
      const reading = JSON.stringify([k, cols[1].normalize("NFC"), cols[2], cols[3] ?? ""]);
      const first = seenReadings.get(reading);
      if (first === path) {
        problems.push(
          `${path}: row ${quote(line)} repeats a reading of ${cols[0]} already listed in this file; delete one`
        );
      }
      if (first !== undefined) continue;
      seenReadings.set(reading, path);
      const c = [...cols, "", "", ""].slice(0, 5);
      rows.push([path, c[0], c[1], c[2], c[3], c[4]]);
    }
  }
  return { rows, problems };
}

/** `literal-override-forms`: every entry of data/literal/overrides/*.yaml as [path, entry]. */
export function literalOverrides(): [string, OverrideEntry][] {
  return literalFiles("overrides", ".yaml").flatMap((path) =>
    readData("overrides", path).map((e): [string, OverrideEntry] => [path, e])
  );
}

/** `literal-phrase-forms`: the entries of data/literal/phrases.yaml (none if absent). */
export function literalPhrases(): readonly Phrase[] {
  const p = LITERAL_DIR + "/phrases.yaml";
  return existsSync(p) ? readData("phrases", p) : [];
}

/**
 * `index-forms-rows`: ROWS, lists [form, lemma, tag, sense?, ...] from
 * data/literal/forms/*.tsv, as form key → readings in row order.
 */
export function indexFormsRows(rows: readonly (readonly string[])[]): Map<string, Reading[]> {
  const h = new Map<string, Reading[]>();
  for (const [form, lemma, tag, sense] of rows) {
    const k = formKey(form);
    const r: Reading = {
      lemma: lemma.normalize("NFC"),
      tag,
      sense: sense !== undefined && sense !== "" ? sense : false,
      unsure: false,
    };
    h.set(k, [...(h.get(k) ?? []), r]);
  }
  return h;
}

/**
 * `index-nt-verses`: TABLES, the verses of New Testament books, as form key →
 * (lemma tag) readings, most frequent first, ties by tag in code point order.
 * Readings with the same count and tag (three in the corpus: σμύρναν,
 * στάχυν, προσαιτῶν, each with two lemmas once) keep the order of Guile's
 * hash table, which the stable sort starts from (hash-map->list): the
 * order is computed as Guile's (guile.js hashTableOrder), so the first
 * reading of σμύρναν is Σμύρνα, as in ursinia.
 */
export function indexNtVerses(tables: readonly TableVerse[][]): Map<string, Reading[]> {
  const counts = new Map<string, Map<string, [string, string, number]>>();
  for (const verses of tables) {
    for (const [, words] of verses) {
      for (const w of words) {
        if (w.morph === "") continue;
        const k = formKey(w.text);
        let h = counts.get(k);
        if (!h) counts.set(k, (h = new Map()));
        const rk = w.lemma + "\u0000" + w.morph;
        const e = h.get(rk);
        if (e) e[2]++;
        else h.set(rk, [w.lemma, w.morph, 1]);
      }
    }
  }
  const out = new Map<string, Reading[]>();
  for (const [k, h] of counts) {
    const sorted = hashTableOrder([...h.values()], ([l, t]) => stringListHash([l, t])).sort(
      (a, b) =>
        a[2] !== b[2] ? b[2] - a[2] : stringLess(a[1], b[1]) ? -1 : stringLess(b[1], a[1]) ? 1 : 0
    );
    out.set(
      k,
      sorted.map(([lemma, tag]) => ({ lemma, tag, sense: false, unsure: false }))
    );
  }
  return out;
}

/**
 * `load-literal-env`: the environment from data/literal/, the concordance
 * and the New Testament tables (NT_TABLES, read from data/greek when not
 * given), and the problems found in the data files.
 */
export function loadLiteralEnv(ntTables?: TableVerse[][]): { env: Env; problems: string[] } {
  const { rows, problems: p1 } = literalFormRows();
  const words = new Map<string, WordOverride>();
  const pins = new Map<string, readonly LiteralItem[]>();
  const nt = indexNtVerses(
    ntTables ??
      readBooks().flatMap((b) =>
        bookField(b, "testament") === "NT" && existsSync(greekTablePath(b))
          ? [readGreekTable(greekTablePath(b))]
          : []
      )
  );
  // Two overrides of one word (or two pins of one verse) would silently
  // replace each other: a problem.
  const dups: string[] = [];
  const pending: [string, string][] = [];
  for (const [path, o] of literalOverrides()) {
    if ("pending" in o) {
      pending.push([o.pending, o.through]);
    } else if ("word" in o) {
      if (words.has(o.word)) {
        dups.push(
          `${path}: two overrides of - word: ${quote(o.word)}; merge their fields into one`
        );
      }
      words.set(o.word, o);
    } else {
      if (pins.has(o.verse)) dups.push(`${path}: verse ${o.verse} is pinned twice; keep one`);
      pins.set(o.verse, o.literal);
    }
  }
  return {
    env: makeEnv(
      indexFormsRows(rows.map((r) => r.slice(1))),
      nt,
      glossSenses(readGlosses()),
      literalPhrases(),
      words,
      pins,
      pending
    ),
    problems: [...p1, ...dups],
  };
}

// ---- Chapters: numbers, or a capital letter for a lettered chapter ---------------
// (none at present: Esther's additions are lettered verses, esth.1.1a, since
// #67): the generated file is 001.yaml, or A.yaml.

/** A chapter: a positive number, or a capital letter. */
export type Chapter = number | string;

function chapterFileStem(chapter: Chapter): string {
  return typeof chapter === "number" ? String(chapter).padStart(3, "0") : chapter;
}

/** `literal-chapter-path` */
export function literalChapterPath(book: BookRow, chapter: Chapter): string {
  return `${LITERAL_DIR}/${bookFileStem(book)}/${chapterFileStem(chapter)}.yaml`;
}

/** `literal-chapter-key`: the chapter of a generated file name: 001.yaml → 1, A.yaml → "A", else false. */
export function literalChapterKey(name: string): Chapter | F {
  const n = chapterFileNumber(name);
  if (n !== false) return n;
  const stem = dataFileStem(name);
  const cs = stem === false ? [] : Array.from(stem);
  if (cs.length === 1 && isCharUpperCase(cs[0]) && cs[0] >= "A" && cs[0] <= "Z") {
    return cs[0];
  }
  return false;
}

/** Guile's string->number, as far as its result is an exact integer, or false. */
function exactInteger(s: string): number | F {
  if (/^[+-]?\d+$/.test(s)) return Number(s);
  const m = /^([+-]?\d+)\/(\d+)$/.exec(s);
  if (m && Number(m[2]) !== 0 && Number(m[1]) % Number(m[2]) === 0) {
    return Number(m[1]) / Number(m[2]);
  }
  return false;
}

/**
 * `chapter-arg`: a chapter as given on the command line or in a ref: a
 * positive number, or one capital letter (Esther A-F); false otherwise.
 */
export function chapterArg(s: string): Chapter | F {
  const n = exactInteger(s);
  if (n !== false && n > 0) return n;
  const cs = Array.from(s);
  if (cs.length === 1 && cs[0] >= "A" && cs[0] <= "Z") return s;
  return false;
}

/** `chapter<?`: numbered chapters in order, then lettered ones alphabetically. */
export function chapterLess(a: Chapter, b: Chapter): boolean {
  if (typeof a === "number" && typeof b === "number") return a < b;
  if (typeof a === "number") return true;
  if (typeof b === "number") return false;
  return stringLess(a, b);
}

export { bookField, bookFileStem, type BookRow };
