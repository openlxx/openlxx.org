// The scripted literal layer's command (`npm run gsb:literal -- COMMAND ...`,
// `make gsb/literal`, `make gsb/literal/check`): generate the hyper-literal
// English of the Old Testament (data/literal/NN-<id>/CCC.yaml) from the Greek
// tables, the form analyses, the concordance, the fixed phrases and the
// overrides; list the data a chapter still needs (todo); check the data and
// lint the output (check); explain one verse word by word; count what is
// unanalyzed per book (stats); compare with the hand drafts (compare); show
// a chapter as text (show); list the form rows that carry a sense
// (form-senses). The rules live in ./literal.js; the formats and rules are
// documented in data/literal/README.md.
//
// First ported from scripts/gsb-literal.scm in jamesaorson/ursinia. The
// generated chapters and the check's output are pinned (pinned*.test.ts);
// a suggested fix is printed as the YAML to paste into a data file. The
// command first moves to the repo root; `literal` itself works under the
// current directory, so a test can run it on a copy of the data.

import { fork } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism, totalmem } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { writeIfChanged } from "./core.js";
import { stringDowncase, stringToNumber } from "./guile.js";
import {
  bookField,
  type BookRow,
  bookFileStem,
  type Chapter,
  chapterArg,
  chapterLess,
  chooseReadings,
  droppedSupplied,
  type Env,
  explainVerse,
  formKey,
  isSentenceEnd,
  isSuspiciousSpelling,
  literalChapterKey,
  literalChapterPath,
  literalFormRows,
  literalOverrides,
  loadLiteralEnv,
  normalizeForCompare,
  renderVerse,
  segmentsToYaml,
  verbHeads,
  verseProblems,
  verseWarnings,
  writeChapter,
} from "./literal.js";
import { isVerse, type LiteralItem, type VerseNumber } from "./data-yaml.js";
import {
  applyFindings,
  chapterGroups,
  type Finding,
  findingChapter,
  findingsTsv,
  redundancy,
} from "./literal-redundant.js";
import {
  checkChapter,
  checkGlossFiles,
  glossFiles,
  greekTablePath,
  literalSegments,
  parseGlosses,
  quote,
  readBooks,
  readGlossFile,
  readGlosses,
  readBookText,
  readLiteralChapter,
  readTranslation,
  segmentsText,
  sortStrings,
  type Glosses,
  type TableVerse,
  type WordRow,
} from "./translation.js";

const CMD = "npm run gsb:literal --";
const OUT = "data/literal";
const GLOSSES = "data/lexicon/glosses/";

/** What a run printed and its exit code. */
export interface LiteralResult {
  stdout: string;
  stderr: string;
  code: number;
}

class Exit extends Error {
  constructor(readonly code: number) {
    super(`exit ${code}`);
  }
}

interface Io {
  out: string[];
  err: string[];
}

function usage(): string {
  return [
    `Usage: ${CMD} COMMAND [BOOK [CHAPTER ...]]`,
    "",
    "Commands (BOOK is an id from data/books.tsv, e.g. gen, exod):",
    "  generate [BOOK CHAPTER ...]  write data/literal/NN-<id>/CCC.yaml; with no BOOK,",
    "                               regenerate every chapter already there (make gsb/literal)",
    "  todo BOOK [CHAPTER ...]      list forms with no analysis and lemmas not in the",
    "                               concordance, with a context line, as TSV to fill in",
    "  check [BOOK CHAPTER ...]     check the data behind the chapters (unknown forms,",
    "                               lemmas/senses missing, article-noun disagreement)",
    "                               and lint the generated text (make gsb/literal/check)",
    "                               Whole OT: about 85 s in one process (--jobs 1)",
    "  compare BOOK CHAPTER         verse-by-verse against the hand draft in data/translation/",
    "  stats BOOK ...               distinct forms and lemmas still unanalyzed per book",
    "  explain REF                  each word of one verse (gen.1.1): reading, sense, role",
    "  show BOOK CHAPTER [--greek]  the generated chapter as plain text (with the Greek)",
    "  form-senses                  every form row that carries a sense (file, form, lemma, tag,",
    "                               sense), to audit: the sense applies in every book",
    "  redundant [BOOK ...] [--why REGEX] [--readings] [--apply]",
    "                               the overrides, fields and pins whose removal leaves the",
    "                               generated chapter unchanged (TSV: status redundant, needed,",
    "                               keep for tag/lemma/open-form, masked inside a pin); --why",
    "                               tries only entries whose why matches; --readings also tries",
    "                               tag/lemma fields, redundant when every word's reading stays",
    "                               the same too; --apply deletes the redundant ones from the",
    "                               files (then run make gsb/literal and again until none is",
    "                               left). Whole OT: about 10 minutes in one process (--jobs 1)",
    "",
    "Option of check and redundant:",
    "  --jobs N                     split the work by book over N worker processes (default:",
    "                               one per CPU, at most one per 2 GB of memory and one per",
    "                               book); the output is the same as with --jobs 1, which",
    "                               runs in this process. Each worker loads the data itself",
    "                               (up to about 1 GB each)",
    "",
    "Data: data/literal/forms/NN-<id>.tsv (form analyses), data/literal/overrides/NN-<id>.yaml,",
    "data/literal/phrases.yaml, data/lexicon/glosses/*.yaml. Formats: data/literal/README.md.",
    "",
  ].join("\n");
}

/** `die`: the message on stderr, exit 1. */
function die(io: Io, msg: string): never {
  io.err.push("gsb-literal: " + msg + "\n");
  throw new Exit(1);
}

/** `dir-files`: DIR's files ending in SUFFIX, sorted, as paths. */
function dirFiles(dir: string, suffix: string): string[] {
  if (!existsSync(dir)) return [];
  return sortStrings(readdirSync(dir).filter((f) => f.endsWith(suffix))).map((f) => dir + "/" + f);
}

// ---- Loading the data ------------------------------------------------------------

/** `load-env`: the environment, or die naming the broken data. */
function loadEnv(io: Io): Env {
  if (!existsSync("data/greek")) die(io, "Greek tables missing (data/greek/); run `make gsb`");
  const errors = checkGlossFiles(glossFiles().map((p) => [p, readGlossFile(p)]));
  if (errors.length > 0) {
    for (const e of errors) io.err.push(`error\t${e}\n`);
    die(io, "fix the concordance above (data/lexicon/glosses/; `make gsb/lint` checks it)");
  }
  const { env, problems } = loadLiteralEnv();
  if (problems.length > 0) {
    for (const p of problems) io.err.push(p + "\n");
    die(io, "fix the data files above (formats: data/literal/README.md)");
  }
  return env;
}

/** `find-book` */
function findBook(io: Io, id: string): BookRow {
  return (
    readBooks().find((b) => bookField(b, "id") === id) ??
    die(io, `no book ${quote(id)} in data/books.tsv; use its id column (gen, exod, ...)`)
  );
}

/** `chapter-verses`: the verses of chapter CHAPTER of book ID. */
function chapterVerses(verses: TableVerse[], id: string, chapter: Chapter): TableVerse[] {
  const prefix = `${id}.${chapter}.`;
  return verses.filter(([ref]) => ref.startsWith(prefix));
}

/**
 * The verses of CHAPTER the generator writes and checks: all but those our
 * text leaves out whole (#452: no words, so no English) and those an
 * override marks pending (env.pending: first and last ref, in table order).
 * `todo` still lists the pending verses' forms.
 */
function generatedVerses(
  env: Env,
  verses: TableVerse[],
  id: string,
  chapter: Chapter
): TableVerse[] {
  const vs = chapterVerses(verses, id, chapter);
  const refs = vs.map(([ref]) => ref);
  const skip = new Set(
    env.pending.flatMap(([first, last]) => {
      const [i, j] = [refs.indexOf(first), refs.indexOf(last)];
      return i < 0 || j < i ? [] : refs.slice(i, j + 1);
    })
  );
  return vs.filter(([ref, words]) => words.length > 0 && !skip.has(ref));
}

/** `verse-number`: a ref's verse, a number where it reads as one. */
function verseNumber(ref: string): number | string {
  const parts = ref.split(".");
  const s = parts[parts.length - 1];
  const n = stringToNumber(s);
  return n !== null ? n : s;
}

/** `book-verses`: BOOK's Greek as we have it (our text, #452), or die. */
function bookVerses(io: Io, book: BookRow): TableVerse[] {
  const p = greekTablePath(book);
  if (!existsSync(p))
    die(io, `no Greek table ${p}; the book is not transcribed yet (or run \`make gsb\`)`);
  return readBookText(book).verses;
}

/** `parse-chapters`: a number, or the capital letter of a lettered addition (Esther A-F). */
function parseChapters(io: Io, args: string[]): Chapter[] {
  return args.map((a) => {
    const c = chapterArg(a);
    return c !== false
      ? c
      : die(
          io,
          `chapter ${quote(a)} is not a positive number or a capital letter (Esther's additions: A-F)`
        );
  });
}

// ---- Generating ----------------------------------------------------------------------

/** `table-lemmas`: word number → the table's lemma. */
function tableLemmas(words: WordRow[]): Map<number | false, string> {
  const h = new Map<number | false, string>();
  for (const w of words) h.set(w.n, w.lemma);
  return h;
}

/** `chapter-text`: the verses of a chapter as (number, segments), pinned verses as written. */
function chapterText(
  env: Env,
  book: BookRow,
  chapter: Chapter,
  verses: TableVerse[]
): [VerseNumber, readonly LiteralItem[]][] {
  const acc: [VerseNumber, readonly LiteralItem[]][] = [];
  let stop = true;
  let prev: WordRow[] = [];
  for (const [ref, words] of generatedVerses(env, verses, bookField(book, "id"), chapter)) {
    const pin = env.pins.get(ref);
    if (pin) {
      // (the verse after a pin starts a sentence only if the pin's Greek ends one)
      stop = words.length > 0 && isSentenceEnd(words[words.length - 1].post);
      acc.push([verseNumber(ref), pin]);
    } else {
      // ponytail: the verse before (prev) gives a pronoun only a thing
      // antecedent, and only when neither verse names a person
      const [segs, fullStop] = renderVerse(env, ref, words, stop, prev);
      stop = fullStop;
      acc.push([verseNumber(ref), segmentsToYaml(env, segs, tableLemmas(words))]);
    }
    prev = words;
  }
  return acc;
}

const HEADER = [
  "# GENERATED by make gsb/literal (npm run gsb:literal -- generate): do not edit.",
  "# Change the data instead (data/literal/forms, data/literal/overrides,",
  "# data/literal/phrases.yaml, data/lexicon/glosses/) and regenerate.",
  "# Segment format: data/translation/README.md. Rules: data/literal/README.md.",
];

/** A chapter's generated file text (Guile: what `generate` writes). */
export function generatedChapter(
  env: Env,
  book: BookRow,
  chapter: Chapter,
  verses: TableVerse[]
): string {
  return writeChapter(
    literalChapterPath(book, chapter),
    HEADER,
    chapterText(env, book, chapter, verses)
  );
}

/** `generate`: write each chapter's file, saying whether it changed. */
function generate(io: Io, env: Env, book: BookRow, chapters: Chapter[]): void {
  const verses = bookVerses(io, book);
  for (const c of chapters) {
    const vs = chapterText(env, book, c, verses);
    if (vs.length === 0)
      die(io, `${bookField(book, "id")} has no chapter ${c} in ${greekTablePath(book)}`);
    const path = literalChapterPath(book, c);
    const status = writeIfChanged(path, writeChapter(path, HEADER, vs), false);
    io.out.push(`${status === "wrote" ? "wrote" : "unchanged"} ${path}\n`);
  }
}

/** `existing-chapters`: [book, chapters] for every chapter file already in data/literal/. */
export function existingChapters(): [BookRow, Chapter[]][] {
  return readBooks().flatMap((b): [BookRow, Chapter[]][] => {
    const cs = dirFiles(OUT + "/" + bookFileStem(b), ".yaml").flatMap((p) => {
      const k = literalChapterKey(basename(p));
      return k === false ? [] : [k];
    });
    return cs.length > 0 ? [[b, stableSort(cs, chapterLess)]] : [];
  });
}

function stableSort<T>(xs: T[], less: (a: T, b: T) => boolean): T[] {
  return [...xs].sort((a, b) => (less(a, b) ? -1 : less(b, a) ? 1 : 0));
}

/** `targets`: the chapters a command works on: every generated one, or BOOK CHAPTER .... */
function targets(io: Io, args: string[]): [BookRow, Chapter[]][] {
  if (args.length === 0) {
    const ex = existingChapters();
    if (ex.length === 0) {
      die(io, `nothing generated yet; run ${CMD} generate gen 1 (a book id and chapters)`);
    }
    return ex;
  }
  if (args.length === 1) die(io, `give the chapters too: ${CMD} <command> ${args[0]} 1 2 3`);
  const b = findBook(io, args[0]);
  return [[b, parseChapters(io, args.slice(1))]];
}

// ---- todo / check ------------------------------------------------------------------------

/** `verse-text`: the verse's Greek with its punctuation. */
function verseText(words: WordRow[]): string {
  return words.map((w) => w.pre + w.text + w.post).join(" ");
}

/** `todo`: the forms and lemmas the chapters still need, with a context line, as TSV. */
function todo(io: Io, env: Env, book: BookRow, chapters: Chapter[]): void {
  const verses = bookVerses(io, book);
  const seen = new Map<string, number>();
  const order: [string, string, string, string, string, string][] = [];
  for (const c of chapters) {
    for (const [ref, words] of chapterVerses(verses, bookField(book, "id"), c)) {
      for (const [kind, at, greek, detail] of verseProblems(env, ref, words)) {
        if (!["unknown-form", "lemma-not-in-glosses", "no-such-sense"].includes(kind)) continue;
        const k = JSON.stringify([kind, formKey(greek), detail]);
        if (!seen.has(k)) order.push([k, kind, at, greek, detail, verseText(words)]);
        seen.set(k, 1 + (seen.get(k) ?? 0));
      }
    }
  }
  io.out.push("kind\tform\tcount\ttable-lemma\tfirst\tcontext\n");
  for (const [k, kind, at, greek, detail, ctx] of order) {
    io.out.push(`${kind}\t${greek}\t${seen.get(k)}\t${detail}\t${at}\t${ctx}\n`);
  }
}

/**
 * `lint-generated`: check-chapter errors for a generated chapter; GLOSSES and
 * VERSES are read once by the caller.
 */
function lintGenerated(
  glosses: Glosses,
  verses: TableVerse[],
  book: BookRow,
  chapter: Chapter
): string[] {
  const path = literalChapterPath(book, chapter);
  const generated = readLiteralChapter(path);
  return checkChapter(path, bookField(book, "id"), chapter, generated, verses, glosses);
}

type EnglishProblem = [
  level: "error" | "warning",
  kind: string,
  ref: string,
  text: string,
  detail: string,
];

/**
 * `english-problems`: a word doubled inside one segment ("came back back")
 * is an error; a suspicious -ing/-ed spelling a warning.
 */
function englishProblems(heads: Set<string>, book: BookRow, chapter: Chapter): EnglishProblem[] {
  return readLiteralChapter(literalChapterPath(book, chapter)).flatMap((v): EnglishProblem[] => {
    const ref = `${bookField(book, "id")}.${chapter}.${v.verse}`;
    return literalSegments(v.literal).flatMap((s): EnglishProblem[] => {
      const text = s[0];
      const ws = Array.from(stringDowncaseLetters(text));
      let doubled: string | false = false;
      for (let k = 0; k + 1 < ws.length; k++) {
        if (ws[k] === ws[k + 1]) {
          doubled = ws[k];
          break;
        }
      }
      return [
        ...(doubled !== false
          ? [
              [
                "error",
                "doubled-word",
                ref,
                text,
                `${quote(doubled)} twice in one segment; write each form of a sense's verb: [...] once (data/literal/README.md)`,
              ] as EnglishProblem,
            ]
          : []),
        ...ws
          .filter((w) => isSuspiciousSpelling(heads, w))
          .map((w): EnglishProblem => [
            "warning",
            "spelling",
            ref,
            text,
            `${quote(w)}: a longer verb ending consonant-vowel-consonant; if its stress is final add it to DOUBLE, else to STRESS_INITIAL (src/gsb/literal-english.ts)`,
          ]),
      ];
    });
  });
}

/** `(string-tokenize (string-downcase text) char-set:letter)` */
function stringDowncaseLetters(text: string): string[] {
  return stringDowncase(text).match(/\p{L}+/gu) ?? [];
}

/** What `check` counted. */
interface Counts {
  readonly problems: number;
  readonly warnings: number;
}

/**
 * The overrides and pins of BOOK's CHAPTERS, or of a chapter it does not
 * have, that name a word or a verse our text does not have (#452): they would
 * do nothing, silently.
 */
export function danglingOverrides(
  env: Env,
  id: string,
  verses: readonly TableVerse[],
  chapters: readonly Chapter[]
): string[] {
  const words = new Map(verses.map(([ref, ws]) => [ref, new Set(ws.map((w) => w.n))]));
  const all = new Set(verses.map(([ref]) => ref.split(".")[1]));
  const ours = (ref: string) => {
    const [book, c] = ref.split(".");
    return book === id && (chapters.some((x) => String(x) === c) || !all.has(c));
  };
  const why = (ref: string) =>
    !words.has(ref)
      ? "no such verse"
      : words.get(ref)!.size === 0
        ? "our text leaves the whole verse out"
        : null;
  const fix = "update or delete the entry in data/literal/overrides/";
  return [
    ...[...env.overrides.keys()].flatMap((at) => {
      const [ref, n] = at.split("#");
      const no = why(ref) ?? (words.get(ref)!.has(Number(n)) ? null : "our text has no such word");
      return ours(ref) && no ? [`dangling-override\t${at}\t\t${no}; ${fix}`] : [];
    }),
    ...[...env.pins.keys(), ...env.pending.flat()].flatMap((ref) => {
      const no = why(ref);
      return ours(ref) && no ? [`dangling-override\t${ref}\t\t${no}; ${fix}`] : [];
    }),
  ];
}

/** `check`: errors fail; warnings are listed. */
function check(io: Io, env: Env, tgts: [BookRow, Chapter[]][]): void {
  const heads = verbHeads(env);
  const glosses = parseGlosses(readGlosses());
  checkSummary(
    io,
    tgts.map(([book, chapters]) => checkBook(io, env, heads, glosses, book, chapters))
  );
}

/** `check` of one book's CHAPTERS: its lines on io.out, and their counts. */
function checkBook(
  io: Io,
  env: Env,
  heads: Set<string>,
  glosses: Glosses,
  book: BookRow,
  chapters: Chapter[]
): Counts {
  let problems = 0;
  let warnings = 0;
  const problem = (line: string) => {
    problems++;
    io.out.push("error\t" + line + "\n");
  };
  const warning = (line: string) => {
    warnings++;
    io.out.push("warning\t" + line + "\n");
  };
  const verses = bookVerses(io, book);
  for (const d of danglingOverrides(env, bookField(book, "id"), verses, chapters)) problem(d);
  for (const c of chapters) {
    let prev: WordRow[] = [];
    for (const [ref, words] of generatedVerses(env, verses, bookField(book, "id"), c)) {
      if (env.pins.get(ref)) {
        warning(
          `pinned-verse\t${ref}\t\tcheck it still matches the rules (data/literal/overrides)`
        );
      } else {
        for (const [kind, at, greek, detail] of verseProblems(env, ref, words)) {
          problem(`${kind}\t${at}\t${greek}\t${detail}`);
        }
        for (const [kind, at, greek, detail] of verseWarnings(env, ref, words, prev)) {
          warning(`${kind}\t${at}\t${greek}\t${detail}`);
        }
        for (const [kind, at, greek, detail] of droppedSupplied(env, ref, words, prev)) {
          problem(`${kind}\t${at}\t${greek}\t${detail}`);
        }
      }
      prev = words;
    }
    const path = literalChapterPath(book, c);
    if (existsSync(path)) {
      for (const e of lintGenerated(glosses, verses, book, c)) problem(`lint\t${e}`);
      for (const [level, kind, ref, text, detail] of englishProblems(heads, book, c)) {
        (level === "error" ? problem : warning)(`${kind}\t${ref}\t${quote(text)}\t${detail}`);
      }
    } else {
      problem(`not-generated\t${path}\trun ${CMD} generate ${bookField(book, "id")} ${c}`);
    }
  }
  return { problems, warnings };
}

/** `check`'s last line, and its exit: the books' COUNTS summed. */
function checkSummary(io: Io, counts: readonly Counts[]): void {
  const problems = counts.reduce((n, c) => n + c.problems, 0);
  const warnings = counts.reduce((n, c) => n + c.warnings, 0);
  if (problems > 0) {
    io.err.push(
      `gsb-literal: ${problems} error(s), ${warnings} warning(s); add analyses with \`todo\`, glosses to ${GLOSSES}, or overrides (data/literal/README.md)\n`
    );
    throw new Exit(1);
  }
  io.out.push(
    `gsb-literal: data and generated text pass (${warnings} warning${warnings === 1 ? "" : "s"} above; review them)\n`
  );
}

// ---- compare -------------------------------------------------------------------------------

/** `literal-text`: a verse's literal layer as plain text. */
function literalText(items: readonly LiteralItem[]): string {
  return segmentsText(literalSegments(items));
}

/** `compare`: verse by verse against the hand draft in data/translation/. */
function compare(io: Io, book: BookRow, chapter: Chapter): void {
  const stem = typeof chapter === "number" ? String(chapter).padStart(3, "0") : chapter;
  const handPath = `data/translation/${bookFileStem(book)}/${stem}.yaml`;
  const genPath = literalChapterPath(book, chapter);
  if (!existsSync(handPath)) die(io, `no hand draft ${handPath} to compare with`);
  if (!existsSync(genPath)) {
    die(io, `${genPath} not generated; run ${CMD} generate ${bookField(book, "id")} ${chapter}`);
  }
  const hand = readTranslation(handPath)
    .filter(isVerse)
    .map((v): [VerseNumber, string] => [v.verse, literalText(v.literal ?? [])]);
  const gen = readLiteralChapter(genPath).map((v): [VerseNumber, string] => [
    v.verse,
    literalText(v.literal),
  ]);
  const counts = new Map<string, number>();
  for (const [n, g] of gen) {
    const found = hand.find(([m]) => m === n);
    const h = found ? found[1] : "";
    const kind =
      g === h
        ? "identical"
        : normalizeForCompare(g, false) === normalizeForCompare(h, false)
          ? "punctuation-brackets"
          : normalizeForCompare(g, true) === normalizeForCompare(h, true)
            ? "supplied-words"
            : "differs";
    counts.set(kind, 1 + (counts.get(kind) ?? 0));
    io.out.push(`${chapter}:${n} ${kind}\n  hand: ${h}\n  gen:  ${g}\n`);
  }
  io.out.push(
    `\nsummary ${bookField(book, "id")} ${chapter}: ${[
      "identical",
      "punctuation-brackets",
      "supplied-words",
      "differs",
    ]
      .map((k) => `${counts.get(k) ?? 0} ${k}`)
      .join(", ")}\n`
  );
}

// ---- stats ----------------------------------------------------------------------------------

/** `stats`: distinct forms and lemmas still unanalyzed per book. */
function stats(io: Io, env: Env, ids: string[]): void {
  for (const id of ids) {
    const book = findBook(io, id);
    const verses = bookVerses(io, book);
    const forms = new Set<string>();
    const lemmas = new Set<string>();
    let tokens = 0;
    let unknown = 0;
    for (const [ref, words] of verses) {
      for (const [kind, , greek, detail] of verseProblems(env, ref, words)) {
        if (kind === "unknown-form") {
          unknown++;
          forms.add(formKey(greek));
        } else if (kind === "lemma-not-in-glosses") lemmas.add(detail);
      }
      tokens += words.length;
    }
    io.out.push(
      `${id}\ttokens ${tokens}\tunanalyzed tokens ${unknown}\tdistinct unanalyzed forms ${forms.size}\tlemmas not in glosses ${lemmas.size}\n`
    );
  }
}

// ---- main -----------------------------------------------------------------------------------

/**
 * The command's main: run it with ARGS (the command line after the program
 * name) on the data under the current directory.
 */
export function literal(args: string[]): LiteralResult {
  const io: Io = { out: [], err: [] };
  const result = (code: number): LiteralResult => ({
    stdout: io.out.join(""),
    stderr: io.err.join(""),
    code,
  });
  try {
    main(io, args);
    return result(0);
  } catch (e) {
    if (e instanceof Exit) return result(e.code);
    throw e;
  }
}

function main(io: Io, args: string[]): void {
  const [cmd, ...given] = args;
  // (--jobs only splits the work, in literalJobs: here it runs in one process)
  const rest = cmd === "check" || cmd === "redundant" ? takeJobs(io, given).rest : given;
  if (args.length === 0 || ["-h", "--help", "help"].includes(cmd)) {
    io.out.push(usage());
    throw new Exit(args.length === 0 ? 2 : 0);
  }
  switch (cmd) {
    case "generate": {
      const env = loadEnv(io);
      for (const [b, cs] of targets(io, rest)) generate(io, env, b, cs);
      return;
    }
    case "todo": {
      if (rest.length === 0) die(io, `todo needs a book: ${CMD} todo gen 4`);
      const b = findBook(io, rest[0]);
      const env = loadEnv(io);
      const cs =
        rest.length === 1
          ? dedupe(
              bookVerses(io, b).flatMap(([ref]) => {
                const c = chapterArg(ref.split(".")[1]);
                return c === false ? [] : [c];
              })
            )
          : parseChapters(io, rest.slice(1));
      todo(io, env, b, cs);
      return;
    }
    case "check":
      check(io, loadEnv(io), targets(io, rest));
      return;
    case "compare":
      if (rest.length !== 2) die(io, `compare needs a book and one chapter: ${CMD} compare gen 1`);
      {
        loadEnv(io);
        const b = findBook(io, rest[0]);
        compare(io, b, parseChapters(io, [rest[1]])[0]);
      }
      return;
    case "stats":
      if (rest.length > 0) {
        stats(io, loadEnv(io), rest);
        return;
      }
      break;
    case "form-senses":
      if (rest.length === 0) {
        const { rows } = literalFormRows();
        io.out.push("file\tform\tlemma\ttag\tsense\n");
        for (const [path, form, lemma, tag, sense] of rows) {
          if (sense !== "") io.out.push(`${basename(path)}\t${form}\t${lemma}\t${tag}\t${sense}\n`);
        }
        return;
      }
      break;
    case "redundant": {
      const flags = parseRedundantArgs(io, rest);
      for (const id of flags.books) findBook(io, id);
      const env = loadEnv(io);
      const findings = redundancy(
        env,
        literalOverrides(),
        chapterGenerator(io, flags.readings),
        new Set(flags.books),
        flags.why,
        flags.readings
      );
      redundantReport(io, findings, flags.apply, rest);
      return;
    }
    case "explain": {
      if (rest.length !== 1) die(io, `explain needs one verse reference: ${CMD} explain gen.1.1`);
      const ref = rest[0];
      const id = ref.split(".")[0];
      const found = bookVerses(io, findBook(io, id)).find(([r]) => r === ref);
      const words = found ? found[1] : die(io, `no verse ${ref} in the Greek table`);
      io.out.push("n\tgreek\tlemma\ttag\tsense\trole\thelper\n");
      for (const l of explainVerse(loadEnv(io), ref, words)) io.out.push(l + "\n");
      return;
    }
    case "show": {
      if (rest.length < 2) die(io, `show needs a book and chapter: ${CMD} show gen 5 [--greek]`);
      const [id, c, ...flags] = rest;
      const book = findBook(io, id);
      const chapter = parseChapters(io, [c])[0];
      const path = literalChapterPath(book, chapter);
      const verses = bookVerses(io, book);
      if (!existsSync(path)) die(io, `${path} not generated; run ${CMD} generate ${id} ${chapter}`);
      for (const f of readLiteralChapter(path)) {
        const n = String(f.verse);
        if (flags.includes("--greek")) {
          const v = verses.find(([r]) => r === `${id}.${chapter}.${n}`);
          io.out.push(`${chapter}:${n} ${verseText(v ? v[1] : [])}\n`);
        }
        io.out.push(`${chapter}:${n} ${literalText(f.literal)}\n`);
      }
      return;
    }
  }
  io.err.push(`gsb-literal: unknown command ${quote(cmd)}\n\n`);
  io.err.push(usage());
  throw new Exit(2);
}

/**
 * `redundant`'s chapter renderer: the generated file text of chapter CH of
 * book ID with an env (with READINGS, each word's reading too), or false
 * when that chapter is not generated.
 */
function chapterGenerator(
  io: Io,
  readings: boolean
): (e: Env, id: string, ch: string) => string | false {
  const chapters = new Map(existingChapters().map(([b, cs]) => [bookField(b, "id"), { b, cs }]));
  const verses = new Map<string, TableVerse[]>();
  return (e, id, ch) => {
    const entry = chapters.get(id);
    const c = entry?.cs.find((x) => String(x) === ch);
    if (!entry || c === undefined) return false;
    if (!verses.has(id)) verses.set(id, bookVerses(io, entry.b));
    const vs = verses.get(id) ?? [];
    const text = generatedChapter(e, entry.b, c, vs);
    if (!readings) return text;
    // each word's chosen lemma and tag too: a tag or lemma override is
    // redundant only when the parsing it sets is the default anyway
    const rs = chapterVerses(vs, id, c).map(([ref, ws]) =>
      chooseReadings(e, ref, ws)
        .map((r) => (r === false ? "-" : `${r.lemma} ${String(r.tag)}`))
        .join("|")
    );
    return [text, ...rs].join("\n");
  };
}

/** `redundant`'s output: the TSV, the summary, and with APPLY the files rewritten. */
function redundantReport(
  io: Io,
  findings: readonly Finding[],
  apply: boolean,
  rest: readonly string[]
): void {
  io.out.push(findingsTsv(findings));
  const count = (kind: string, status: string) =>
    findings.filter((f) => f.kind === kind && f.status === status).length;
  io.err.push(
    `gsb-literal: redundant: ${count("word", "redundant")} word override(s), ${count("field", "redundant")} field(s), ${count("pin", "redundant")} pin(s); ${count("word", "masked")} masked in pins, ${count("word", "keep")} kept (tag/lemma/open form)\n`
  );
  if (apply) {
    for (const p of applyFindings(findings)) io.err.push(`rewrote ${p}\n`);
    io.err.push(
      `now run make gsb/literal (git diff data/literal/ must show no chapter change) and ${CMD} redundant again\n`
    );
  } else if (findings.some((f) => f.status === "redundant")) {
    io.err.push(`delete them with ${[CMD, "redundant", ...rest, "--apply"].join(" ")}\n`);
  }
}

// (each worker loads the whole data set, about 1 GB at its peak; allow two per worker)
const WORKER_BYTES = 2 * 1024 ** 3;

/** The default `--jobs`: one worker per CPU, but no more than memory allows. */
const defaultJobs = (): number =>
  Math.max(1, Math.min(availableParallelism(), Math.floor(totalmem() / WORKER_BYTES)));

/** `--jobs N` out of ARGS: N (default: defaultJobs) and the other arguments. */
function takeJobs(io: Io, args: readonly string[]): { jobs: number; rest: string[] } {
  const i = args.indexOf("--jobs");
  if (i < 0) return { jobs: defaultJobs(), rest: [...args] };
  const n = Number(args[i + 1]);
  if (!Number.isInteger(n) || n < 1)
    die(io, `--jobs needs a positive whole number of worker processes: --jobs 4 (1: no workers)`);
  return { jobs: n, rest: [...args.slice(0, i), ...args.slice(i + 2)] };
}

/** `redundant`'s arguments: book ids, --why REGEX, --apply. */
function parseRedundantArgs(
  io: Io,
  args: string[]
): { books: string[]; why?: RegExp; apply: boolean; readings: boolean } {
  const books: string[] = [];
  let why: RegExp | undefined;
  let apply = false;
  let readings = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--apply") apply = true;
    else if (a === "--readings") readings = true;
    else if (a === "--why") {
      const r = args[++i];
      if (r === undefined)
        die(io, `--why needs a pattern: ${CMD} redundant gen --why "rule fault"`);
      try {
        why = new RegExp(r, "u");
      } catch {
        die(io, `--why ${quote(r)} is not a regular expression`);
      }
    } else if (a.startsWith("-")) die(io, `unknown option ${quote(a)}; see ${CMD} --help`);
    else books.push(a);
  }
  return { books, why, apply, readings };
}

function dedupe<T>(xs: T[]): T[] {
  const out: T[] = [];
  for (const x of xs) if (!out.includes(x)) out.push(x);
  return out;
}

// ---- Workers (--jobs) -------------------------------------------------------------------

/** A book's work, sent to a worker: `check` of its chapters, or `redundant` (ARGS its flags). */
type Task =
  | { readonly cmd: "check"; readonly book: string; readonly chapters: Chapter[] }
  | { readonly cmd: "redundant"; readonly book: string; readonly args: string[] };

/** A worker's answer: what the book's run printed, its exit code, and its counts or findings. */
interface TaskResult extends LiteralResult {
  readonly counts?: Counts;
  readonly findings?: Finding[];
}

/**
 * Run TASKS on up to JOBS worker processes (this file, forked; each loads
 * the data once), a book at a time to whichever is free, the heaviest
 * (WEIGHT) first; the results in task order.
 */
function runWorkers(
  tasks: readonly Task[],
  jobs: number,
  weight: (t: Task) => number
): Promise<TaskResult[]> {
  const order = tasks.map((_, i) => i).sort((a, b) => weight(tasks[b]) - weight(tasks[a]));
  return new Promise((resolve, reject) => {
    // ponytail: mutable pool bookkeeping, filled as the workers answer
    const results: TaskResult[] = [];
    let next = 0;
    let done = 0;
    const workers = Array.from({ length: Math.min(jobs, tasks.length) }, () =>
      fork(fileURLToPath(import.meta.url), [], {
        // (tsx from here, not from the working directory, which a test may have moved)
        execArgv: ["--import", pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href],
        env: { ...process.env, GSB_LITERAL_WORKER: "1" },
        stdio: ["ignore", "ignore", "inherit", "ipc"],
      })
    );
    const fail = (e: Error) => {
      for (const w of workers) w.kill();
      reject(e);
    };
    for (const w of workers) {
      let current = -1;
      const feed = () => {
        if (next < tasks.length) {
          current = order[next++];
          w.send(tasks[current]);
        } else w.disconnect();
      };
      w.on("message", (r: TaskResult) => {
        results[current] = r;
        if (++done === tasks.length) resolve(results);
        feed();
      });
      w.on("error", fail);
      w.on("exit", (code) => {
        if (current >= 0 && results[current] === undefined)
          fail(new Error(`a gsb-literal worker exited (${code}) during ${tasks[current].book}`));
      });
      feed();
    }
  });
}

/** A worker: answer each task its parent sends; the data is loaded once, on the first. */
function worker(): void {
  // ponytail: per-process cache of what every task reads
  let loaded:
    | {
        env: Env;
        heads: Set<string>;
        glosses: Glosses;
        entries: ReturnType<typeof literalOverrides>;
      }
    | undefined;
  process.on("message", (t: Task) => {
    const io: Io = { out: [], err: [] };
    const answer = (code: number, more: Partial<TaskResult> = {}): TaskResult => ({
      stdout: io.out.join(""),
      stderr: io.err.join(""),
      code,
      ...more,
    });
    const run = (): TaskResult => {
      if (!loaded) {
        const env = loadEnv(io);
        loaded = {
          env,
          heads: verbHeads(env),
          glosses: parseGlosses(readGlosses()),
          entries: literalOverrides(),
        };
      }
      const { env, heads, glosses, entries } = loaded;
      const book = findBook(io, t.book);
      if (t.cmd === "check") {
        return answer(0, { counts: checkBook(io, env, heads, glosses, book, t.chapters) });
      }
      const flags = parseRedundantArgs(io, t.args);
      const findings = redundancy(
        env,
        entries,
        chapterGenerator(io, flags.readings),
        new Set([t.book]),
        flags.why,
        flags.readings
      );
      return answer(0, { findings });
    };
    try {
      process.send?.(run());
    } catch (e) {
      if (!(e instanceof Exit)) throw e;
      process.send?.(answer(e.code));
    }
  });
}

/**
 * The results of TASKS in order, as one run would print them: up to the
 * first that failed (its output, then its exit), else all of them.
 */
function joinResults(io: Io, results: readonly TaskResult[]): void {
  for (const r of results) {
    io.out.push(r.stdout);
    io.err.push(r.stderr);
    if (r.code !== 0) throw new Exit(r.code);
  }
}

/**
 * `check` or `redundant` over several books split across worker processes
 * (--jobs, default the CPU count); false, having printed nothing, when the
 * run is one book or --jobs 1 and the caller runs it in-process.
 */
async function parallel(io: Io, cmd: string, given: string[]): Promise<boolean> {
  if (cmd !== "check" && cmd !== "redundant") return false;
  const { jobs, rest } = takeJobs(io, given);
  if (jobs < 2) return false;
  if (cmd === "check") {
    const tgts = rest.length === 0 ? existingChapters() : [];
    if (tgts.length < 2) return false;
    const results = await runWorkers(
      tgts.map(([b, cs]): Task => ({ cmd, book: bookField(b, "id"), chapters: cs })),
      jobs,
      (t) => (t.cmd === "check" ? t.chapters.length : 0)
    );
    joinResults(io, results);
    checkSummary(
      io,
      results.map((r) => r.counts ?? { problems: 0, warnings: 0 })
    );
    return true;
  }
  const flags = parseRedundantArgs(io, rest);
  for (const id of flags.books) findBook(io, id);
  const grouped = chapterGroups(literalOverrides(), new Set(flags.books), flags.why);
  const groups = [...grouped.keys()];
  const books = dedupe(groups.map((g) => g.split(".")[0]));
  if (books.length < 2) return false;
  const entries = (book: string) =>
    groups
      .filter((g) => g.startsWith(book + "."))
      .reduce((n, g) => n + (grouped.get(g)?.length ?? 0), 0);
  const results = await runWorkers(
    books.map((book): Task => ({ cmd, book, args: rest })),
    jobs,
    (t) => entries(t.book)
  );
  joinResults(io, results);
  // the findings in the one-process order: by chapter, chapters in entry order
  const byChapter = new Map<string, Finding[]>();
  for (const f of results.flatMap((r) => r.findings ?? [])) {
    byChapter.set(findingChapter(f), [...(byChapter.get(findingChapter(f)) ?? []), f]);
  }
  const findings = groups.flatMap((g) => byChapter.get(g) ?? []);
  redundantReport(io, findings, flags.apply, rest);
  return true;
}

/**
 * `literal`, with `check` and `redundant` split across worker processes
 * (`--jobs N`); the same output, exit code and file changes as `literal`.
 */
export async function literalJobs(args: string[]): Promise<LiteralResult> {
  const io: Io = { out: [], err: [] };
  const [cmd, ...given] = args;
  try {
    if (!(await parallel(io, cmd, given))) return literal(args);
    return { stdout: io.out.join(""), stderr: io.err.join(""), code: 0 };
  } catch (e) {
    if (!(e instanceof Exit)) throw e;
    return { stdout: io.out.join(""), stderr: io.err.join(""), code: e.code };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // (a worker stays in its parent's directory, which a test may have set)
  if (process.env.GSB_LITERAL_WORKER) worker();
  else {
    process.chdir(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
    const { stdout, stderr, code } = await literalJobs(process.argv.slice(2));
    process.stdout.write(stdout);
    process.stderr.write(stderr);
    process.exitCode = code;
  }
}
