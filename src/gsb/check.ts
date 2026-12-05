// The `make gsb/lint` command: check the Greek Source Bible translation files
// (data/translation/) against the Greek tables (data/greek/), the concordance
// (data/lexicon/glosses/) and the readable layer's avoid list
// (data/lexicon/readable-avoid.yaml); or, with --uses, list where a lemma is
// used (`make gsb/uses LEMMA=...`). The rules live in ./translation.js; the
// format is documented in data/translation/README.md.
//
// First ported from scripts/gsb-check.scm in jamesaorson/ursinia; its output
// on the real data is pinned (check.test.ts), and a fix is printed as the
// YAML to paste into a data file. Run as `npm run gsb:lint` (`npm run gsb:uses -- ἀρχή`), or `make gsb/lint`
// (`make gsb/uses LEMMA=ἀρχή`). Like gsb-check.sh it first moves to the repo
// root, as the paths are repo-relative; `check` itself reads from the
// current directory, so a test can run it on a copy of the data.

import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readLines, splitTab } from "./core.js";
import { type AvoidEntry, type GlossEntry, isVerse, type TranslationEntry } from "./data-yaml.js";
import { literalFormRows, literalOverrides, literalPhrases } from "./literal-data.js";
import {
  bookField,
  bookFileStem,
  type BookRow,
  chapterFileNumber,
  chapterFiles,
  checkChapter,
  checkGlossFiles,
  glossOrderProblems,
  checkGreekOnly,
  checkLoanwords,
  checkNames,
  type Glosses,
  glossFiles,
  glossReasoning,
  greekTablePath,
  parseGlosses,
  quote,
  type Reasoning,
  readAvoid,
  readBooks,
  readGlossFile,
  readGreekTable,
  readLiteralChapter,
  readNameExceptions,
  readTranslation,
  sortStrings,
  translationDir,
  translationReasoning,
  verseUses,
} from "./translation.js";

const GLOSSES = "data/lexicon/glosses/";
const AVOID = "data/lexicon/readable-avoid.yaml";
const GREEK_ONLY_BASELINE = "data/greek-only-baseline.tsv";
const NAME_EXCEPTIONS = "data/name-exceptions.tsv";
const LOANWORD_EXCEPTIONS = "data/loanword-exceptions.tsv";

/** The lemmas the literal data tags N-OI, in a form row or a word override that names its lemma. */
function indeclinableLemmas(): Set<string> {
  return new Set([
    ...literalFormRows()
      .rows.filter((r) => r[3] === "N-OI")
      .map((r) => r[2].normalize("NFC")),
    ...literalOverrides().flatMap(([, e]) =>
      "tag" in e && e.tag === "N-OI" && "lemma" in e && e.lemma !== undefined
        ? [e.lemma.normalize("NFC")]
        : []
    ),
  ]);
}

/** What a run printed and its exit code. */
export interface CheckResult {
  stdout: string;
  stderr: string;
  code: number;
}

class Exit extends Error {
  constructor(readonly code: number) {
    super(`exit ${code}`);
  }
}

function usage(): string {
  return [
    "Usage: npm run gsb:lint [-- -h|--help]",
    "       npm run gsb:uses -- LEMMA",
    "",
    "With no arguments, check every Greek Source Bible translation file in",
    "data/translation/:",
    "  - every Greek word of a translated verse is aligned to exactly one literal",
    '    segment or listed in untranslated: [{word: N, why: "reason"}]; {cont: N} continues',
    "    an earlier segment's word",
    "  - [supplied] words have no Greek; any other words do",
    '  - unbracketed "the"/"a"/"an" has a Greek article behind it',
    `  - each aligned word's lemma and sense are in ${GLOSSES} (a bare`,
    "    number means the first sense listed) and the segment uses its gloss",
    "  - the source's ambiguity is kept: no personal pronoun or name for a",
    "    demonstrative, no name the Greek does not say (warnings do not fail)",
    `  - the readable layer avoids the words in ${AVOID}`,
    "  - refs and word numbers exist in data/greek/; status is draft or reviewed",
    "  - reasoning (concordance whys, translation notes, literal override and",
    "    phrase whys) does not appeal to the Hebrew, the Latin or other",
    `    translations (data/AGENTS.md rule 21), beyond the hits in ${GREEK_ONLY_BASELINE}`,
    "  - each proper name's gloss is its lemma transliterated by the #182 scheme",
    `    (data/AGENTS.md rule 8), with its possessive and Greek plural, unless ${NAME_EXCEPTIONS} lists it`,
    "  - a foreign word the Greek keeps in its own letters (a lowercase lemma the",
    "    literal data tags N-OI, or a sense marked transliterated: true) has its",
    "    lemma transliterated by the same scheme,",
    `    lowercase, as its gloss (#215), unless ${LOANWORD_EXCEPTIONS} lists it`,
    "Exits 1 and names file, verse and fix for each problem. Run as `make gsb/lint`.",
    "",
    "--uses LEMMA lists every literal-layer use of LEMMA (as in data/greek/ and",
    "the concordance, e.g. ἀρχή) with its sense and English: review them after",
    "adding a sense. It reads the generated chapters in data/literal/ and the hand",
    "drafts of chapters not generated. Run as `make gsb/uses LEMMA=ἀρχή`.",
    "",
    "Format and worked examples: data/translation/README.md.",
    "",
  ].join("\n");
}

/** The entries READ gives, or a string describing why the file could not be read. */
function safeRead<T>(read: () => T): T | string {
  try {
    return read();
  } catch (e) {
    // the error names each problem with the file and the place
    return (e as Error).message;
  }
}

/** A chapter file as book-chapters gives it: [path, chapter or false, entries or error]. */
type ChapterFile = [
  path: string,
  chapter: number | false,
  entries: readonly TranslationEntry[] | string,
];

/** `book-chapters`: BOOK's chapter files, book.yaml included with chapter false. */
function bookChapters(book: BookRow): ChapterFile[] {
  const dir = translationDir(book);
  return chapterFiles(book).map((name) => {
    const path = dir + "/" + name;
    return [path, chapterFileNumber(name), safeRead(() => readTranslation(path))];
  });
}

/** `check-book` */
function checkBook(
  book: BookRow,
  glosses: Glosses,
  avoid: readonly AvoidEntry[],
  warn: (w: string) => void
): string[] {
  const dir = translationDir(book);
  const tablePath = greekTablePath(book);
  const files = bookChapters(book);
  const verses = existsSync(tablePath) ? readGreekTable(tablePath) : false;
  if (files.length === 0) return [];
  if (verses === false) {
    return [
      `${dir}: no Greek table ${tablePath}; run \`make gsb\` (or wait until the book is transcribed) before translating it`,
    ];
  }
  return files.flatMap(([path, chapter, forms]) => {
    if (typeof forms === "string") return [forms];
    if (path.endsWith("/book.yaml")) {
      return forms.flatMap((x) =>
        isVerse(x)
          ? [
              `${path}: book files hold only notes (- note: "..."), got - verse: ${quote(String(x.verse))}`,
            ]
          : []
      );
    }
    if (chapter === false) {
      return [
        `${path}: chapter files are named by three-digit chapter number (001.yaml); rename it`,
      ];
    }
    return checkChapter(
      path,
      bookField(book, "id"),
      chapter,
      withGeneratedLiteral(book, path, forms),
      verses,
      glosses,
      { avoid, warn }
    );
  });
}

/**
 * ENTRIES with the generated literal layer (data/literal/, rule 16a) given to
 * each verse that leaves its own out, as an exported verse does (#126), so its
 * readable layer is checked against the literal layer the site shows.
 */
function withGeneratedLiteral(
  book: BookRow,
  path: string,
  entries: readonly TranslationEntry[]
): readonly TranslationEntry[] {
  const generated = `data/literal/${bookFileStem(book)}/${path.slice(path.lastIndexOf("/") + 1)}`;
  if (!entries.some((e) => isVerse(e) && !e.literal) || !existsSync(generated)) return entries;
  const literal = readLiteralChapter(generated);
  return entries.map((e) =>
    isVerse(e) && !e.literal
      ? { ...e, ...(literal.find((v) => v.verse === e.verse) ?? {}), status: e.status }
      : e
  );
}

/** [entries, errors] for the optional avoid list. */
function readAvoidList(): [readonly AvoidEntry[], string[]] {
  const entries = existsSync(AVOID) ? safeRead(() => readAvoid(AVOID)) : [];
  return typeof entries === "string" ? [[], [entries]] : [entries, []];
}

/** `read-concordance`: [entries, errors, reasoning] for the concordance files. */
function readConcordance(): [GlossEntry[], string[], Reasoning[]] {
  const files = glossFiles();
  const read = files.map((p): [string, readonly GlossEntry[] | string] => [
    p,
    safeRead(() => readGlossFile(p)),
  ]);
  const bad = read.filter(([, f]) => typeof f === "string").map(([, f]) => f as string);
  const good = read.filter((r): r is [string, readonly GlossEntry[]] => typeof r[1] !== "string");
  return [
    good.flatMap(([, f]) => f),
    [
      ...bad,
      ...(files.length === 0
        ? [`${GLOSSES}: no concordance files; it should hold one .yaml file per initial letter`]
        : []),
      ...checkGlossFiles(good).map((m) => GLOSSES + ": " + m),
      ...glossOrderProblems(good),
    ],
    good.flatMap(([p, f]) => glossReasoning(p, f)),
  ];
}

/**
 * Every piece of reasoning outside the concordance: translation notes and
 * untranslated whys, literal overrides' and phrases' whys.
 */
function otherReasoning(books: BookRow[]): Reasoning[] {
  return [
    ...books.flatMap((b) =>
      bookChapters(b).flatMap(([path, , forms]) =>
        typeof forms === "string" ? [] : translationReasoning(path, forms)
      )
    ),
    ...literalOverrides().map(([path, e]) => ({
      where: `${path}: ${"word" in e ? e.word : "pending" in e ? e.pending : e.verse}`,
      text: e.why,
    })),
    ...literalPhrases().map((p) => ({
      where: `data/literal/phrases.yaml: ${p.lemmas.join(" ")}`,
      text: p.why,
    })),
  ];
}

/** data/greek-only-baseline.tsv: location -> its allowed terms. */
function readGreekOnlyBaseline(): Map<string, string> {
  if (!existsSync(GREEK_ONLY_BASELINE)) return new Map();
  return new Map(
    readLines(GREEK_ONLY_BASELINE)
      .filter((l) => !l.startsWith("#"))
      .map((l): [string, string] => {
        const [where, terms] = splitTab(l);
        return [where, terms ?? ""];
      })
  );
}

/**
 * `uses-chapters`: the chapter files holding BOOK's literal layer: the
 * generated chapters in data/literal/ (the literal layer of every book,
 * data/AGENTS.md rule 16a), then the hand drafts of chapters not generated.
 */
function usesChapters(book: BookRow): ChapterFile[] {
  const dir = "data/literal/" + bookFileStem(book);
  const generated: ChapterFile[] = existsSync(dir)
    ? sortStrings(readdirSync(dir).filter((f) => f.endsWith(".yaml"))).flatMap(
        (name): ChapterFile[] => {
          const c = chapterFileNumber(name);
          if (c === false) return [];
          const path = dir + "/" + name;
          return [[path, c, safeRead(() => readLiteralChapter(path))]];
        }
      )
    : [];
  const done = new Set(generated.map(([, c]) => c));
  return [...generated, ...bookChapters(book).filter(([, c]) => !(c !== false && done.has(c)))];
}

/** `uses`: every literal-layer use of LEMMA; exit 1 if there is none. */
function uses(
  books: BookRow[],
  glosses: Glosses,
  lemmaArg: string,
  out: string[],
  err: string[]
): void {
  const lemma = lemmaArg.normalize("NFC");
  const senses = glosses.get(lemma);
  let found = 0;
  out.push(
    senses
      ? `${lemma}: senses ${senses.map((s) => s.sense).join(", ")} (default: ${senses[0].sense})\n`
      : `${lemma}: not in ${GLOSSES}\n`
  );
  for (const book of books) {
    const tablePath = greekTablePath(book);
    if (!existsSync(tablePath)) continue;
    const verses = readGreekTable(tablePath);
    for (const [, chapter, forms] of usesChapters(book)) {
      if (typeof forms === "string" || forms.length === 0 || chapter === false) continue;
      const vs = forms.filter(isVerse);
      for (const f of vs) {
        // (the first verse with this number stands for all of them)
        const form = vs.find((g) => g.verse === f.verse)!;
        const ref = `${bookField(book, "id")}.${chapter}.${f.verse}`;
        const words = verses.find(([r]) => r === ref)?.[1];
        if (!words) continue;
        for (const u of verseUses(form, words, glosses)) {
          if (u.lemma !== lemma) continue;
          found++;
          const w = words.find((w) => w.n === u.n);
          if (!w) throw new Error(`no word ${u.n} in ${ref}`);
          out.push(
            `${ref}#${u.n}\t${w.text}\t${u.sense === false ? "#f" : u.sense}${u.isDefault ? " (default)" : ""}\t${quote(u.english)}\n`
          );
        }
      }
    }
  }
  if (found === 0) {
    err.push(
      `gsb-check: no literal-layer use of ${lemma}; check the spelling against the lemma column of data/greek/ or ${GLOSSES}\n`
    );
    throw new Exit(1);
  }
}

/**
 * The checker's main: run it with ARGS (the command line after the program
 * name) on the data under the current directory.
 */
export function check(args: string[]): CheckResult {
  const out: string[] = [];
  const err: string[] = [];
  const result = (code: number): CheckResult => ({
    stdout: out.join(""),
    stderr: err.join(""),
    code,
  });
  try {
    main(args, out, err);
    return result(0);
  } catch (e) {
    if (e instanceof Exit) return result(e.code);
    throw e;
  }
}

function main(args: string[], out: string[], err: string[]): void {
  if (args.includes("-h") || args.includes("--help")) {
    out.push(usage());
    throw new Exit(0);
  }
  if (!existsSync("data/greek")) {
    err.push("gsb-check: Greek tables missing (data/greek/); run `make gsb`\n");
    throw new Exit(1);
  }
  const books = readBooks();
  const [glossEntries, glossErrors, glossWhys] = readConcordance();
  const [avoid, avoidErrors] = readAvoidList();
  const glosses = parseGlosses(glossErrors.length === 0 ? glossEntries : []);

  if (args.length === 2 && args[0] === "--uses") {
    uses(books, glosses, args[1], out, err);
    throw new Exit(0);
  }
  if (args.length === 1 && args[0] === "--uses") {
    err.push(
      "gsb-check: --uses needs a lemma, e.g. npm run gsb:uses -- ἀρχή (or make gsb/uses LEMMA=ἀρχή)\n"
    );
    throw new Exit(2);
  }
  if (args.length !== 0) {
    err.push(usage());
    throw new Exit(2);
  }

  const stems = books.map(bookFileStem);
  const warnings: string[] = [];
  const warn = (w: string) => warnings.push(w);
  const stray = sortStrings(readdirSync("data/translation"))
    .filter((d) => !(d === "README.md" || stems.includes(d)))
    .map(
      (d) =>
        `data/translation/${d}: not a book directory; book directories are named NN-<id> from data/books.tsv`
    );
  // (the baseline is checked whole, so not over a concordance that did not read)
  const other = safeRead(() => otherReasoning(books));
  const greekOnly =
    typeof other === "string"
      ? [other]
      : glossErrors.length === 0
        ? checkGreekOnly([...glossWhys, ...other], readGreekOnlyBaseline())
        : [];
  const errors = [
    ...glossErrors,
    ...avoidErrors,
    ...stray,
    // A broken concordance would make every chapter's lemmas look missing.
    ...(glossErrors.length === 0 ? books.flatMap((b) => checkBook(b, glosses, avoid, warn)) : []),
    ...greekOnly,
    ...(glossErrors.length === 0
      ? checkNames(glossEntries, readNameExceptions(NAME_EXCEPTIONS)).map((m) => GLOSSES + ": " + m)
      : []),
    ...(glossErrors.length === 0
      ? checkLoanwords(
          glossEntries,
          indeclinableLemmas(),
          readNameExceptions(LOANWORD_EXCEPTIONS)
        ).map((m) => GLOSSES + ": " + m)
      : []),
  ];
  const chapters = books
    .map((b) => chapterFiles(b).filter((f) => chapterFileNumber(f) !== false).length)
    .reduce((a, b) => a + b, 0);
  for (const w of warnings) err.push(w + "\n");
  for (const e of errors) err.push(e + "\n");
  if (errors.length === 0) {
    const n = warnings.length;
    out.push(
      `gsb-check: ${chapters} chapter file(s), the concordance and the avoid list pass${n === 0 ? "" : ` (${n} warning${n === 1 ? "" : "s"} above; review them)`}\n`
    );
  } else {
    err.push(`gsb-check: ${errors.length} problem(s); fix them and rerun \`make gsb/lint\`\n`);
    throw new Exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
  const { stdout, stderr, code } = check(process.argv.slice(2));
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exitCode = code;
}
