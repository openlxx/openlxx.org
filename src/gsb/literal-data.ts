// The scripted literal layer's data: the concordance senses with the
// generator's optional fields, the form analyses (data/literal/forms/*.tsv),
// the overrides and pinned verses (data/literal/overrides/*.yaml), the fixed
// phrases (data/literal/phrases.yaml), the New Testament readings of a form,
// and the chapter names of the generated files. Part of the port of
// scripts/lib/gsb-literal.scm in jamesaorson/ursinia (see ./literal.ts for how
// the port is split); messages must stay identical, with the data's
// directory gsb/ read as data/. Function names are the Guile names in
// camelCase (each doc comment gives the Guile name).
//
// Scheme's #f is `false`. A sense name is a Scheme symbol; it is held as its
// name, a JavaScript string. A sense written as anything but a symbol (an
// override's (sense "x")) is kept as an Opaque datum, which, like the Guile
// value, is eq? to no symbol: it names no sense and is written back as it was.

import { existsSync, readdirSync } from "node:fs";
import { dropThrowback, readLines, splitTab, spellingKey } from "./core.js";
import {
  hashTableOrder,
  isCharUpperCase,
  stringLess,
  stringListHash,
  writeString,
} from "./guile.js";
import { englishPast, englishPp, type F } from "./literal-english.js";
import { type Datum, equal, Sym, write } from "./datum.js";
import { readYamlForms as readForms } from "./data-yaml.js";
import {
  bookField,
  type BookRow,
  bookFileStem,
  chapterFileNumber,
  dataFileStem,
  greekTablePath,
  readBooks,
  glossFiles,
  readGreekTable,
  sortStrings,
  type TableVerse,
} from "./translation.js";

// ---- Scheme values -------------------------------------------------------------

/** A datum used where a symbol is expected but that is not one. */
export class Opaque {
  constructor(readonly datum: Datum) {}
}

/** A sense name: a symbol's name, or an Opaque non-symbol. */
export type SenseVal = string | Opaque;

/** A datum as a sense name. */
export function toSenseVal(d: Datum): SenseVal {
  return d instanceof Sym ? d.name : new Opaque(d);
}

/** A sense name as Scheme data, for writing. */
export function senseDatum(s: SenseVal): Datum {
  return typeof s === "string" ? new Sym(s) : s.datum;
}

/** `~a` of a sense name. */
export function senseDisplay(s: SenseVal): string {
  if (typeof s === "string") return s;
  const d = s.datum;
  return typeof d === "string" ? d : write(d);
}

/** `eq?` on sense names (symbols by name; anything else by identity). */
export const senseEq = (a: SenseVal | F, b: SenseVal | F): boolean => a === b;

export const isSym = (x: unknown, name: string): boolean => x instanceof Sym && x.name === name;
export const isPair = (x: unknown): x is Datum[] => Array.isArray(x) && x.length > 0;

/** `assq` over a list of items: the first (KEY ...) item. Throws on a non-pair item, as Guile does. */
export function assq(items: readonly Datum[], key: string): Datum[] | F {
  for (const it of items) {
    if (!isPair(it)) throw new TypeError(`assq: not an association list: ${write([...items])}`);
    if (isSym(it[0], key)) return it;
  }
  return false;
}

/** `cadr`: throws on a list too short, as Guile does. */
export function cadr(xs: readonly Datum[]): Datum {
  if (xs.length < 2) throw new TypeError(`cadr: list too short: ${write([...xs])}`);
  return xs[1];
}

/** `string-normalize-nfc`, which throws on a non-string. */
export function nfc(s: unknown): string {
  if (typeof s !== "string")
    throw new TypeError(`string-normalize-nfc: not a string: ${String(s)}`);
  return s.normalize("NFC");
}

// ---- Concordance senses with the generator's fields ----------------------------
//
// (sense name (gloss ...) (why ...) [(verb "base" ["past" "pp"])] [(plural "x")]
//        [(voice active)] [(genitive "over")] [(dative "on")] [(subject "it")])

/** A concordance sense (Guile: (name . fields)): FIELDS are its items as (key, rest). */
export interface Sense {
  name: SenseVal;
  fields: [string, Datum[]][];
}

/** The senses table: NFC lemma → senses in order. */
export type Senses = Map<string, Sense[]>;

/** `gloss-senses`: lemma → its senses, each with every item of the sense as a field. */
export function glossSenses(forms: Datum[]): Senses {
  const h: Senses = new Map();
  for (const f of forms) {
    if (!(isPair(f) && isSym(f[0], "lemma") && f.length >= 2)) continue;
    h.set(
      nfc(f[1]),
      f.slice(2).flatMap((s): Sense[] => {
        if (!(isPair(s) && isSym(s[0], "sense") && s.length >= 2)) return [];
        return [
          {
            name: toSenseVal(s[1]),
            fields: s
              .slice(2)
              .flatMap((i): [string, Datum[]][] =>
                isPair(i) && i[0] instanceof Sym ? [[i[0].name, i.slice(1)]] : []
              ),
          },
        ];
      })
    );
  }
  return h;
}

/** `field`: the rest of SENSE's (KEY ...) item, or false. An empty rest is still true. */
export function field(sense: Sense | F, key: string): Datum[] | F {
  if (!sense) return false;
  const f = sense.fields.find(([k]) => k === key);
  return f ? f[1] : false;
}

/** `field1`: the first value of SENSE's (KEY ...) item, or false. */
export function field1(sense: Sense | F, key: string): Datum | F {
  const f = field(sense, key);
  return f !== false && f.length > 0 ? f[0] : false;
}

/** `gloss-list` */
export function glossList(sense: Sense | F): Datum[] {
  const g = field(sense, "gloss");
  return g === false ? [] : g;
}

/** `gloss1`: the first gloss, or "". */
export function gloss1(sense: Sense | F): string {
  const g = glossList(sense);
  return g.length > 0 ? (g[0] as string) : "";
}

/** A symbol-valued field's name, or false. */
export function symField1(sense: Sense | F, key: string): string | F {
  const v = field1(sense, key);
  return v instanceof Sym ? v.name : false;
}

/**
 * `verb-base`: (head tail past pp) of a verb sense, from its (verb ...)
 * field or first gloss. (verb "come back" "came back" "come back") and the
 * older (verb "come back" "came" "come") both give the particle once.
 */
export function verbBase(sense: Sense | F): [string, string, string, string] {
  const v = field(sense, "verb");
  const phrase = v !== false && v.length > 0 ? v[0] : gloss1(sense);
  if (typeof phrase !== "string") throw new TypeError("verb-base: (verb ...) needs strings");
  const words = phrase.split(" ");
  const head = words[0];
  const tail = words.slice(1).join(" ");
  const bare = (f: Datum): string => {
    if (typeof f !== "string") throw new TypeError("verb-base: (verb ...) needs strings");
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
  const v = field1(sense, "voice");
  if (isSym(v, "active")) return true;
  if (isSym(v, "middle")) return tense === "P" || tense === "I" || tense === "R" || tense === "L";
  return false;
}

// ---- Readings and the environment ----------------------------------------------

/**
 * A reading of a word (Guile: the list (lemma tag sense) with an optional
 * fourth element person-unsure). LEMMA and TAG are as written in the data
 * (an override's may be any datum); TAG is false for none.
 */
export interface Reading {
  lemma: Datum;
  tag: Datum | F;
  sense: SenseVal | F;
  unsure: boolean;
}

const datumEq = (a: Datum | F, b: Datum | F): boolean =>
  a === false || b === false ? a === b : equal(a, b);

/** `equal?` on readings. */
export function readingEq(a: Reading, b: Reading): boolean {
  return (
    datumEq(a.lemma, b.lemma) &&
    datumEq(a.tag, b.tag) &&
    senseEq(a.sense, b.sense) &&
    a.unsure === b.unsure
  );
}

/**
 * The generator's data (Guile: the list made by make-env, read with
 * env-forms, env-nt, env-senses, env-phrases, env-overrides, env-pins).
 * forms: form key → readings of the form rows; nt: form key → the New
 * Testament's readings, most frequent first; overrides: "ref#n" → the
 * override's items; pins: "ref" → the pinned verse's segments.
 */
export interface Env {
  forms: Map<string, Reading[]>;
  nt: Map<string, Reading[]>;
  senses: Senses;
  phrases: Datum[];
  overrides: Map<string, Datum[]>;
  pins: Map<string, Datum[]>;
}

/** `make-env` */
export function makeEnv(
  forms: Map<string, Reading[]>,
  nt: Map<string, Reading[]>,
  senses: Senses,
  phrases: Datum[],
  overrides: Map<string, Datum[]>,
  pins: Map<string, Datum[]>
): Env {
  return { forms, nt, senses, phrases, overrides, pins };
}

/**
 * `form-key`: how forms are matched: NFC, lowercase, grave as acute, an
 * enclitic's thrown back accent dropped (σπέρματός = σπέρματος).
 */
export function formKey(s: string): string {
  return dropThrowback(spellingKey(s.normalize("NFC")));
}

/** `sense-of`: LEMMA's sense NAME (false = the default, the first), or false. */
export function senseOf(env: Env, lemma: unknown, name: SenseVal | F): Sense | F {
  // (a lemma "" is a key like any other; #f and non-strings find nothing)
  const all = typeof lemma === "string" ? env.senses.get(lemma) : undefined;
  if (!all || all.length === 0) return false;
  if (name === false) return all[0];
  return all.find((s) => senseEq(s.name, name)) ?? false;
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
        problems.push(`${path}: row ${writeString(line)} needs at least form, lemma, tag`);
        continue;
      }
      // (an extra tab would silently drop the note or shift it)
      if (cols.length > 5) {
        problems.push(
          `${path}: row ${writeString(line)} has ${cols.length} columns; the columns are form, lemma, tag, sense, note (remove the extra tab)`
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
          `${path}: row ${writeString(line)} repeats a reading of ${cols[0]} already listed in this file; delete one`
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

/**
 * `literal-override-forms`: every entry of data/literal/overrides/*.yaml as
 * [path, form], and problems with their shape.
 */
export function literalOverrideForms(): { forms: [string, Datum[]][]; problems: string[] } {
  const problems: string[] = [];
  const forms: [string, Datum[]][] = [];
  for (const path of literalFiles("overrides", ".yaml")) {
    for (const f of readForms(path)) {
      if (isPair(f) && isSym(f[0], "word") && f.length >= 2 && typeof f[1] === "string") {
        forms.push([path, f]);
      } else if (isPair(f) && isSym(f[0], "verse") && f.length >= 2 && typeof f[1] === "string") {
        const items = f.slice(2);
        if (assq(items, "literal") && assq(items, "why")) forms.push([path, f]);
        else {
          problems.push(`${path}: pinned verse ${f[1]} needs (literal seg ...) and (why "reason")`);
        }
      } else {
        problems.push(`${path}: expected (word "ref#n" ...) or (verse "ref" ...), got ${write(f)}`);
      }
    }
  }
  return { forms, problems };
}

/** `literal-phrase-forms`: the entries of data/literal/phrases.yaml (none if absent). */
export function literalPhraseForms(): Datum[] {
  const p = LITERAL_DIR + "/phrases.yaml";
  return existsSync(p) ? readForms(p) : [];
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
  const { forms: ovs, problems: p2 } = literalOverrideForms();
  const words = new Map<string, Datum[]>();
  const pins = new Map<string, Datum[]>();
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
  for (const [path, f] of ovs) {
    const at = f[1] as string;
    const items = f.slice(2);
    if (isSym(f[0], "word")) {
      if (words.has(at)) {
        dups.push(
          `${path}: two (word ${writeString(at)} ...) overrides; merge their items into one`
        );
      }
      words.set(at, items);
    } else {
      if (pins.has(at)) dups.push(`${path}: verse ${at} is pinned twice; keep one`);
      pins.set(at, (assq(items, "literal") as Datum[]).slice(1));
    }
  }
  return {
    env: makeEnv(
      indexFormsRows(rows.map((r) => r.slice(1))),
      nt,
      glossSenses(glossFiles().flatMap(readForms)),
      literalPhraseForms(),
      words,
      pins
    ),
    problems: [...p1, ...p2, ...dups],
  };
}

// ---- Chapters: numbers, or a capital letter for Esther's Greek additions ---------
// (refs esth.A.1 ... esth.F.11): the generated file is 001.yaml, or A.yaml.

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
