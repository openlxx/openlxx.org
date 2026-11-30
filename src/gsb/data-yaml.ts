// The Greek Source Bible's hand-edited and generated data files under data/
// are YAML, each validated against the JSON Schema for its kind in
// data/schema/ (data/README.md). This module reads them and writes them:
//
//   - `readYamlForms` parses a file with the YAML 1.2 core schema (so `no`,
//     `on` and `0123` stay strings), validates it with ajv, and gives its
//     entries as the forms the rest of the tooling works on (./datum.js:
//     lists headed by a symbol, as the data was first written).
//   - `toYaml` is the reverse mapping, and `yamlText` writes the YAML the
//     way the files are kept: names plain, English and Greek in double
//     quotes, one segment per line, a `# yaml-language-server` first line.
//
// `fromYaml(kind, toYaml(kind, forms))` gives FORMS back exactly (the
// tests check it for every kind), so the readers' results, the checks'
// findings and the database do not depend on the file format.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Ajv2020, type ValidateFunction } from "ajv/dist/2020.js";
import YAML, { isMap, isPair, isScalar, isSeq, type YAMLSeq } from "yaml";
import { type Datum, Sym } from "./datum.js";

/** The kinds of data file, each with its schema data/schema/<kind>.schema.json. */
export const KINDS = [
  "glosses",
  "readable-avoid",
  "overrides",
  "phrases",
  "literal-chapter",
  "translation",
] as const;
export type Kind = (typeof KINDS)[number];

/** The schema of each kind, by the data files' paths (repo-relative, or under a copy's root). */
const KIND_PATHS: [Kind, RegExp][] = [
  ["glosses", /(^|\/)data\/lexicon\/glosses\/[^/]+\.yaml$/],
  ["readable-avoid", /(^|\/)data\/lexicon\/readable-avoid\.yaml$/],
  ["overrides", /(^|\/)data\/literal\/overrides\/[^/]+\.yaml$/],
  ["phrases", /(^|\/)data\/literal\/phrases\.yaml$/],
  ["literal-chapter", /(^|\/)data\/literal\/\d\d-[^/]+\/[^/]+\.yaml$/],
  ["translation", /(^|\/)data\/translation\/\d\d-[^/]+\/[^/]+\.yaml$/],
];

/** The kind of the data file PATH, or undefined when no schema covers it. */
export function kindOf(path: string): Kind | undefined {
  const p = path.replaceAll("\\", "/");
  return KIND_PATHS.find(([, re]) => re.test(p))?.[0];
}

const SCHEMA_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../data/schema");

/** The schema file of KIND. */
export const schemaFile = (kind: Kind): string => join(SCHEMA_DIR, `${kind}.schema.json`);

/** The first line of a data file: where editors find its schema (relative to the file). */
export function schemaLine(path: string, kind: Kind): string {
  const p = path.replaceAll("\\", "/");
  const depth = p.slice(p.lastIndexOf("data/") + "data/".length).split("/").length - 1;
  return `# yaml-language-server: $schema=${"../".repeat(depth)}schema/${kind}.schema.json`;
}

let validators: Map<Kind, ValidateFunction> | undefined;

function validator(kind: Kind): ValidateFunction {
  if (!validators) {
    const ajv = new Ajv2020({ allErrors: true, strict: true, strictTuples: false });
    const load = (name: string): object =>
      JSON.parse(readFileSync(join(SCHEMA_DIR, name), "utf8")) as object;
    ajv.addSchema(load("segments.schema.json"), "segments.schema.json");
    validators = new Map(KINDS.map((k) => [k, ajv.compile(load(`${k}.schema.json`))]));
  }
  return validators.get(kind)!;
}

/**
 * Problems with TEXT as the data file PATH of KIND: YAML errors, or where
 * it breaks the schema (each as "PATH: where: message"); empty when valid.
 */
export function yamlProblems(path: string, text: string, kind: Kind): string[] {
  return parseChecked(path, text, kind).problems;
}

/** TEXT parsed (core schema) and checked as the data file PATH of KIND: its value, and its problems. */
function parseChecked(
  path: string,
  text: string,
  kind: Kind
): { data: unknown; problems: string[] } {
  const doc = YAML.parseDocument(text, { schema: "core", uniqueKeys: true });
  if (doc.errors.length > 0) {
    return { data: undefined, problems: doc.errors.map((e) => `${path}: ${e.message}`) };
  }
  const problems: string[] = [];
  const first = text.split("\n", 1)[0];
  if (first !== schemaLine(path, kind)) {
    problems.push(`${path}: line 1: should be \`${schemaLine(path, kind)}\`, so editors check it`);
  }
  const data: unknown = doc.toJS();
  const validate = validator(kind);
  if (!validate(data)) {
    // (a oneOf reports each branch's failures too: say each place once)
    for (const e of validate.errors ?? []) {
      const line = `${path}: ${e.instancePath || "/"}: ${e.message ?? e.keyword}`;
      if (!problems.includes(line)) problems.push(line);
    }
  }
  return { data, problems };
}

/** The parsed, validated contents of the data file PATH; throws naming each problem. */
export function readYaml(path: string, text = readFileSync(path, "utf8")): unknown {
  const kind = kindOf(path);
  if (!kind) throw new Error(`${path}: not a data file with a schema (data/schema/)`);
  const { data, problems } = parseChecked(path, text, kind);
  if (problems.length > 0) throw new Error(problems.join("\n"));
  return data;
}

// ---- The data files' entries, typed as their schemas (data/schema/) -------------

/**
 * A Greek word a segment renders: its number N, [N, sense], [N, sense,
 * "lemma"], or {cont: N}, a later part of word N's English.
 */
export type Ref =
  | number
  | readonly [n: number, sense: string]
  | readonly [n: number, sense: string, lemma: string]
  | { readonly cont: number };
/** ["english", ref, ...]: the English and the Greek words it renders. */
export type Segment = readonly [english: string, ...refs: Ref[]];
/** {clause: [segment, ...]}: a clause of the literal layer. */
export interface Clause {
  readonly clause: readonly Segment[];
}
export type LiteralItem = Segment | Clause;
/** A verse number, or a string for a lettered or joined verse ("35a"). */
export type VerseNumber = number | string;
export type Status = "draft" | "reviewed";

/** A concordance sense, with the generator's optional fields (data/literal/README.md). */
export interface GlossSense {
  readonly sense: string;
  readonly gloss: readonly string[];
  readonly why: string;
  readonly readable?: string;
  readonly verb?: readonly string[];
  readonly person?: true;
  readonly intransitive?: true;
  readonly apposition?: true;
  readonly dative?: string;
  readonly genitive?: string;
  readonly comparative?: string;
  readonly plural?: string;
  readonly subject?: string;
  readonly "object-case"?: string;
  readonly anarthrous?: string;
  readonly actor?: string;
  readonly middle?: string;
  readonly object?: string;
  readonly owner?: string;
  readonly voice?: string;
  readonly "with-preposition"?: readonly [lemma: string, sense: string];
  readonly "with-adjective"?: readonly [lemma: string, sense: string];
}
/** A lemma of the concordance (data/lexicon/glosses/); its first sense is the default. */
export interface GlossEntry {
  readonly lemma: string;
  readonly senses: readonly GlossSense[];
}
/** A word the readable layer avoids (data/lexicon/readable-avoid.yaml). */
export interface AvoidEntry {
  readonly avoid: string;
  readonly use: string;
  readonly why: string;
}
/** A per-word override (data/literal/overrides/). */
export interface WordOverride {
  readonly word: string;
  readonly lemma?: string;
  readonly tag?: string;
  readonly sense?: string;
  readonly english?: string;
  readonly before?: string;
  readonly after?: string;
  readonly subject?: string;
  readonly why: string;
}
/** A pinned verse (data/literal/overrides/): its literal layer as written. */
export interface PinnedVerse {
  readonly verse: string;
  readonly why: string;
  readonly literal: readonly LiteralItem[];
}
export type OverrideEntry = WordOverride | PinnedVerse;
/** A fixed phrase (data/literal/phrases.yaml). */
export interface Phrase {
  readonly lemmas: readonly string[];
  readonly senses: readonly string[];
  readonly english: string;
  readonly tag?: string;
  readonly why: string;
}
/** A verse of a generated literal chapter (data/literal/NN-<id>/). */
export interface LiteralVerse {
  readonly verse: VerseNumber;
  readonly status: Status;
  readonly literal: readonly LiteralItem[];
}
/** A note on a verse: text, or {word: N, note} on one Greek word. */
export type VerseNote = string | { readonly word: number; readonly note: string };
/** A verse of a translation chapter (data/translation/NN-<id>/). */
export interface TranslationVerse extends LiteralVerse {
  readonly readable?: string | readonly Segment[];
  readonly untranslated?: readonly { readonly word: number; readonly why: string }[];
  readonly notes?: readonly VerseNote[];
}
/** A chapter or book note (data/translation/NN-<id>/). */
export interface ChapterNote {
  readonly note: string;
}
export type TranslationEntry = ChapterNote | TranslationVerse;

/** The entry type of each kind of data file. */
interface Entries {
  glosses: GlossEntry;
  "readable-avoid": AvoidEntry;
  overrides: OverrideEntry;
  phrases: Phrase;
  "literal-chapter": LiteralVerse;
  translation: TranslationEntry;
}

/**
 * The entries of the data file PATH, a file of KIND, parsed and validated;
 * throws naming each problem.
 */
export function readData<K extends Kind>(kind: K, path: string): readonly Entries[K][] {
  if (kindOf(path) !== kind) throw new Error(`${path}: not a ${kind} file (data/schema/)`);
  return readYaml(path) as Entries[K][];
}

/** Whether ITEM of a literal layer is a clause. */
export const isClause = (item: LiteralItem): item is Clause => !Array.isArray(item);

/** Whether a translation file's ENTRY is a verse (not a note). */
export const isVerse = (entry: TranslationEntry): entry is TranslationVerse => "verse" in entry;

/** The entries of the data file PATH as forms (see the top of this file). */
export function readYamlForms(path: string): Datum[] {
  return fromYaml(kindOf(path)!, readYaml(path));
}

// ---- The mapping between forms and YAML ----------------------------------------
//
// A form (head arg (key value ...) ...) is a YAML map {head: arg, key: value},
// its keys in the form's order. How a (key ...) item's values map is the
// key's field type:

type Field =
  | "flag" // (key) ↔ true
  | "string" // (key "s") ↔ "s"
  | "name" // (key sym) ↔ "sym"
  | "strings" // (key "a" "b") ↔ ["a", "b"]
  | "names" // (key a b) ↔ ["a", "b"]
  | "string-name" // (key "s" sym) ↔ ["s", "sym"]
  | "literal" // (key seg-or-clause ...) ↔ [seg-or-{clause: [seg ...]} ...]
  | "readable" // (key "text") ↔ "text"; (key seg ...) ↔ [seg ...]
  | "untranslated" // (key (N "why") ...) ↔ [{word: N, why: "why"} ...]
  | "note"; // repeated (note "s") / (note N "s") ↔ notes: ["s", {word: N, note: "s"}]

const SENSE: Record<string, Field> = {
  gloss: "strings",
  why: "string",
  readable: "string",
  verb: "strings",
  person: "flag",
  intransitive: "flag",
  apposition: "flag",
  dative: "string",
  genitive: "string",
  comparative: "string",
  plural: "string",
  subject: "string",
  "object-case": "string",
  anarthrous: "string",
  actor: "name",
  middle: "name",
  object: "name",
  owner: "name",
  voice: "name",
  "with-preposition": "string-name",
  "with-adjective": "string-name",
};
const AVOID: Record<string, Field> = { use: "string", why: "string" };
const WORD: Record<string, Field> = {
  lemma: "string",
  tag: "string",
  sense: "name",
  english: "string",
  before: "string",
  after: "string",
  subject: "string",
  why: "string",
};
const PIN: Record<string, Field> = { why: "string", literal: "literal" };
const PHRASE: Record<string, Field> = {
  lemmas: "strings",
  senses: "names",
  english: "string",
  tag: "string",
  why: "string",
};
const CHAPTER_VERSE: Record<string, Field> = { status: "name", literal: "literal" };
const VERSE: Record<string, Field> = {
  status: "name",
  literal: "literal",
  readable: "readable",
  untranslated: "untranslated",
  note: "note",
};

const sym = (x: Datum, name?: string): x is Sym =>
  x instanceof Sym && (name === undefined || x.name === name);
const isList = (x: unknown): x is Datum[] => Array.isArray(x);
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x);
type Obj = Record<string, unknown>;

function bad(what: string, x: unknown): never {
  throw new Error(
    `cannot map ${what} to YAML: ${JSON.stringify(x, (_, v: unknown) => (v instanceof Sym ? `'${v.name}` : v))}`
  );
}

function refToYaml(r: Datum): unknown {
  if (isInt(r)) return r;
  if (isList(r) && r.length === 2 && sym(r[0], "cont") && isInt(r[1])) return { cont: r[1] };
  if (
    isList(r) &&
    isInt(r[0]) &&
    sym(r[1]) &&
    (r.length === 2 || (r.length === 3 && typeof r[2] === "string"))
  ) {
    return r.length === 2 ? [r[0], r[1].name] : [r[0], r[1].name, r[2]];
  }
  return bad("ref", r);
}

function refFromYaml(r: unknown): Datum {
  if (isInt(r)) return r;
  if (Array.isArray(r))
    return [r[0] as number, new Sym(r[1] as string), ...(r.slice(2) as string[])];
  return [new Sym("cont"), (r as Obj).cont as number];
}

function segmentToYaml(s: Datum): unknown {
  if (!(isList(s) && typeof s[0] === "string")) return bad("segment", s);
  return [s[0], ...s.slice(1).map(refToYaml)];
}

const segmentFromYaml = (s: unknown): Datum => {
  const [text, ...refs] = s as unknown[];
  return [text as string, ...refs.map(refFromYaml)];
};

function literalItemToYaml(x: Datum): unknown {
  if (isList(x) && sym(x[0], "clause")) return { clause: x.slice(1).map(segmentToYaml) };
  return segmentToYaml(x);
}

const literalItemFromYaml = (x: unknown): Datum =>
  Array.isArray(x)
    ? segmentFromYaml(x)
    : [new Sym("clause"), ...((x as Obj).clause as unknown[]).map(segmentFromYaml)];

function valueToYaml(field: Field, args: Datum[], key: string): unknown {
  const all = (p: (x: Datum) => boolean) => args.every(p);
  const str = (x: Datum) => typeof x === "string";
  switch (field) {
    case "flag":
      if (args.length === 0) return true;
      break;
    case "string":
      if (args.length === 1 && str(args[0])) return args[0];
      break;
    case "name":
      if (args.length === 1 && sym(args[0])) return args[0].name;
      break;
    case "strings":
      if (all(str)) return [...args];
      break;
    case "names":
      if (all((x) => sym(x))) return args.map((x) => (x as Sym).name);
      break;
    case "string-name":
      if (args.length === 2 && str(args[0]) && sym(args[1])) return [args[0], args[1].name];
      break;
    case "literal":
      return args.map(literalItemToYaml);
    case "readable":
      if (args.length === 1 && str(args[0])) return args[0];
      return args.map(segmentToYaml);
    case "untranslated":
      return args.map((x) =>
        isList(x) && x.length === 2 && isInt(x[0]) && str(x[1])
          ? { word: x[0], why: x[1] }
          : bad("untranslated word", x)
      );
    case "note":
      if (args.length === 1 && str(args[0])) return args[0];
      if (args.length === 2 && isInt(args[0]) && str(args[1]))
        return { word: args[0], note: args[1] };
      break;
  }
  return bad(`(${key} ...)`, args);
}

function valueFromYaml(field: Field, v: unknown): Datum[] {
  switch (field) {
    case "flag":
      return [];
    case "string":
      return [v as string];
    case "name":
      return [new Sym(v as string)];
    case "strings":
      return [...(v as string[])];
    case "names":
      return (v as string[]).map((x) => new Sym(x));
    case "string-name":
      return [(v as string[])[0], new Sym((v as string[])[1])];
    case "literal":
      return (v as unknown[]).map(literalItemFromYaml);
    case "readable":
      return typeof v === "string" ? [v] : (v as unknown[]).map(segmentFromYaml);
    case "untranslated":
      return (v as Obj[]).map((x) => [x.word as number, x.why as string]);
    case "note": {
      const n = v as string | Obj;
      return typeof n === "string" ? [n] : [n.word as number, n.note as string];
    }
  }
}

/** ITEMS, (key value ...) lists, as map entries in order; a repeated `note` gathers into `notes`. */
function itemsToYaml(items: Datum[], fields: Record<string, Field>, into: Obj): Obj {
  for (const item of items) {
    if (!(isList(item) && sym(item[0]) && item[0].name in fields)) bad("item", item);
    const key = (item[0] as Sym).name;
    const field = fields[key];
    const v = valueToYaml(field, item.slice(1), key);
    if (field === "note") {
      // notes must be one run, so their order against the other items is kept
      if (into.notes !== undefined && Object.keys(into).at(-1) !== "notes")
        bad("notes apart", items);
      into.notes = [...((into.notes as unknown[] | undefined) ?? []), v];
    } else if (key in into) bad(`a second (${key} ...)`, items);
    else into[key] = v;
  }
  return into;
}

function itemsFromYaml(o: Obj, fields: Record<string, Field>, skip: string): Datum[] {
  return Object.entries(o).flatMap(([key, v]): Datum[] => {
    if (key === skip) return [];
    if (key === "notes")
      return (v as unknown[]).map((n) => [new Sym("note"), ...valueFromYaml("note", n)]);
    return [[new Sym(key), ...valueFromYaml(fields[key], v)]];
  });
}

/** A form (HEAD arg item ...) as a map {HEAD: arg, ...items}. */
function headed(
  form: Datum,
  head: string,
  arg: (x: Datum) => boolean,
  fields: Record<string, Field>
): Obj {
  if (!(isList(form) && sym(form[0], head) && form.length >= 2 && arg(form[1])))
    bad(`(${head} ...)`, form);
  return itemsToYaml(form.slice(2), fields, { [head]: form[1] });
}

const unheaded = (o: Obj, head: string, fields: Record<string, Field>): Datum => [
  new Sym(head),
  o[head] as Datum,
  ...itemsFromYaml(o, fields, head),
];

const isString = (x: Datum) => typeof x === "string";
const isVerseNumber = (x: Datum) => isInt(x) || typeof x === "string";

/** FORMS, a data file's entries, as the YAML value of a file of KIND. */
export function toYaml(kind: Kind, forms: Datum[]): unknown[] {
  return forms.map((f): unknown => {
    switch (kind) {
      case "glosses": {
        if (!(isList(f) && sym(f[0], "lemma") && typeof f[1] === "string"))
          return bad("(lemma ...)", f);
        return {
          lemma: f[1],
          senses: f.slice(2).map((s) => {
            if (!(isList(s) && sym(s[0], "sense") && sym(s[1]))) return bad("(sense ...)", s);
            return itemsToYaml(s.slice(2), SENSE, { sense: s[1].name });
          }),
        };
      }
      case "readable-avoid":
        return headed(f, "avoid", isString, AVOID);
      case "overrides":
        return isList(f) && sym(f[0], "verse")
          ? headed(f, "verse", isString, PIN)
          : headed(f, "word", isString, WORD);
      case "phrases":
        if (!(isList(f) && sym(f[0], "phrase"))) return bad("(phrase ...)", f);
        return itemsToYaml(f.slice(1), PHRASE, {});
      case "literal-chapter":
        return headed(f, "verse", isVerseNumber, CHAPTER_VERSE);
      case "translation":
        if (isList(f) && sym(f[0], "note") && f.length === 2 && isString(f[1]))
          return { note: f[1] };
        return headed(f, "verse", isVerseNumber, VERSE);
    }
  });
}

/** The YAML value of a (validated) file of KIND as its entries' forms; the inverse of toYaml. */
export function fromYaml(kind: Kind, data: unknown): Datum[] {
  return (data as Obj[]).map((o): Datum => {
    switch (kind) {
      case "glosses":
        return [
          new Sym("lemma"),
          o.lemma as string,
          ...(o.senses as Obj[]).map((s): Datum => [
            new Sym("sense"),
            new Sym(s.sense as string),
            ...itemsFromYaml(s, SENSE, "sense"),
          ]),
        ];
      case "readable-avoid":
        return unheaded(o, "avoid", AVOID);
      case "overrides":
        return "verse" in o ? unheaded(o, "verse", PIN) : unheaded(o, "word", WORD);
      case "phrases":
        return [new Sym("phrase"), ...itemsFromYaml(o, PHRASE, "")];
      case "literal-chapter":
        return unheaded(o, "verse", CHAPTER_VERSE);
      case "translation":
        return "note" in o ? [new Sym("note"), o.note as string] : unheaded(o, "verse", VERSE);
    }
  });
}

// ---- Writing --------------------------------------------------------------------------

/** Keys whose string values (or list items) are names, written plain. */
const NAME_KEYS = new Set([
  "sense",
  "senses",
  "status",
  "actor",
  "middle",
  "object",
  "owner",
  "voice",
]);
/** Keys whose lists are written on one line. */
const FLOW_KEYS = new Set([
  "gloss",
  "verb",
  "lemmas",
  "senses",
  "with-preposition",
  "with-adjective",
]);
const SEGMENT_KEYS = new Set(["literal", "readable", "clause"]);

function quoted(n: unknown): void {
  if (isScalar(n) && typeof n.value === "string") {
    n.type = n.value.includes("\n") ? "BLOCK_LITERAL" : "QUOTE_DOUBLE";
  }
}

function plain(n: unknown): void {
  if (isScalar(n)) n.type = "PLAIN";
}

/** Style a segment node: one line, the English quoted, a ref's sense plain and lemma quoted. */
function styleSegment(seg: unknown): void {
  if (!isSeq(seg)) return;
  seg.flow = true;
  seg.items.forEach((r, i) => {
    if (i === 0) return quoted(r);
    if (isSeq(r)) {
      r.flow = true;
      plain(r.items[1]);
      quoted(r.items[2]);
    } else if (isMap(r)) r.flow = true;
  });
}

function style(node: unknown, key?: string): void {
  if (isScalar(node)) {
    if (key !== undefined && NAME_KEYS.has(key)) plain(node);
    else quoted(node);
  } else if (isSeq(node)) {
    if (key !== undefined && SEGMENT_KEYS.has(key)) {
      for (const x of node.items) {
        if (isMap(x)) style(x);
        else styleSegment(x);
      }
      return;
    }
    if (key !== undefined && FLOW_KEYS.has(key) && node.items.every(isScalar)) node.flow = true;
    for (const x of node.items) style(x, isScalar(x) ? key : undefined);
  } else if (isMap(node)) {
    for (const p of node.items) {
      if (isPair(p)) style(p.value, isScalar(p.key) ? String(p.key.value) : undefined);
    }
  }
}

/** Options for a data file's text: no line folding, no padding in [flow, lists]. */
const WRITE_OPTIONS = {
  lineWidth: 0,
  flowCollectionPadding: false,
  defaultKeyType: "PLAIN",
} as const;

/**
 * A YAML document of DATA (toYaml's value for a file of KIND) styled as the
 * data files are written. Comments and blank lines can be set on its nodes
 * before yamlText writes it.
 */
export function yamlDocument(data: unknown[]): YAML.Document<YAMLSeq> {
  const doc = new YAML.Document(data) as YAML.Document<YAMLSeq>;
  style(doc.contents);
  return doc;
}

/** A comment's text for the yaml package: an empty line would print blank, " " prints "#". */
export const commentLine = (text: string): string => (text === "" ? " " : text);

/**
 * The text of the data file PATH holding DOC: its schema line first, then
 * HEADER, comment lines as they are written ("# text", "#"; "" for a blank line).
 */
export function yamlText(path: string, doc: YAML.Document, header: string[] = []): string {
  const kind = kindOf(path);
  if (!kind) throw new Error(`${path}: not a data file with a schema (data/schema/)`);
  doc.commentBefore = [schemaLine(path, kind), ...header]
    .map((l) => (l === "" ? "" : commentLine(l.slice(1))))
    .join("\n");
  return doc.toString(WRITE_OPTIONS);
}

/** Every data file with a schema under DIR (data/), sorted. */
export function dataFiles(dir = "data"): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = d + "/" + e.name;
      if (e.isDirectory()) walk(p);
      else if (kindOf(p)) out.push(p);
    }
  };
  walk(dir);
  return out.sort();
}
