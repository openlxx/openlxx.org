// The Greek Source Bible's hand-edited and generated data files under data/
// are YAML, each validated against the JSON Schema for its kind in
// data/schema/ (data/README.md). This module reads them and writes them:
//
//   - `readData` parses a file with the YAML 1.2 core schema (so `no`, `on`
//     and `0123` stay strings), validates it with ajv, and gives its entries
//     typed as the schema describes them (GlossEntry, TranslationVerse ...).
//   - `yamlDocument` and `yamlText` write entries the way the files are kept:
//     names plain, English and Greek in double quotes, one segment per line,
//     a `# yaml-language-server` first line.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Ajv2020, type ValidateFunction } from "ajv/dist/2020.js";
import YAML, { isMap, isPair, isScalar, isSeq, type YAMLSeq } from "yaml";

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
  readonly female?: true;
  readonly place?: true;
  readonly gentilic?: true;
  readonly intransitive?: true;
  /** a declined foreign word kept in Greek letters: the loanword check applies (#215) */
  readonly transliterated?: true;
  readonly apposition?: true | "person";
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
  readonly helper?: string;
  readonly why: string;
}
/** A pinned verse (data/literal/overrides/): its literal layer as written. */
export interface PinnedVerse {
  readonly verse: string;
  readonly why: string;
  readonly literal: readonly LiteralItem[];
}
/**
 * Verses not generated yet (data/literal/overrides/): PENDING through
 * THROUGH in the Greek table's order, left out of the chapter file until
 * their words are analyzed (Dan 3:24-90, #67).
 */
export interface PendingVerses {
  readonly pending: string;
  readonly through: string;
  readonly why: string;
}
export type OverrideEntry = WordOverride | PinnedVerse | PendingVerses;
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
/**
 * A verse of a translation chapter (data/translation/NN-<id>/). Its literal
 * layer may be left out where data/literal/ generates the chapter.
 */
export interface TranslationVerse extends Omit<LiteralVerse, "literal"> {
  readonly literal?: readonly LiteralItem[];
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
