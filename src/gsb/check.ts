// The `make gsb/lint` command: check the Greek Source Bible translation files
// (data/translation/) against the Greek tables (data/greek/), the concordance
// (data/lexicon/glosses/) and the readable layer's avoid list
// (data/lexicon/readable-avoid.yaml); or, with --uses, list where a lemma is
// used (`make gsb/uses LEMMA=...`). The rules live in ./translation.js; the
// format is documented in data/translation/README.md.
//
// Ported from scripts/gsb-check.scm and scripts/gsb-check.sh in
// jamesaorson/ursinia; the output and exit codes must stay identical, with
// the data's directory gsb/ read as data/ and the command named as it is run
// here (npm run gsb:lint / gsb:uses) where the Guile names
// ./scripts/gsb-check.sh. It lives beside the library in src/gsb/, as each
// GSB tool will: the command and the module it runs are ported together.
// Run as `npm run gsb:lint` (`npm run gsb:uses -- ἀρχή`), or `make gsb/lint`
// (`make gsb/uses LEMMA=ἀρχή`). Like gsb-check.sh it first moves to the repo
// root, as the paths are repo-relative; `check` itself reads from the
// current directory, so a test can run it on a copy of the data.

import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { type Datum, display, equal, Sym, write } from "./sexp.js";
import {
  type Avoid,
  bookField,
  bookFileStem,
  type BookRow,
  chapterFileNumber,
  chapterFiles,
  checkAvoid,
  checkChapter,
  checkGlossFiles,
  type Glosses,
  glossFiles,
  greekTablePath,
  parseAvoid,
  parseGlosses,
  readBooks,
  readForms,
  readGreekTable,
  sortStrings,
  translationDir,
  verseUses,
} from "./translation.js";

const GLOSSES = "data/lexicon/glosses/";
const AVOID = "data/lexicon/readable-avoid.yaml";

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
    '    segment or listed in (untranslated (N "reason")); (cont N) continues',
    "    an earlier segment's word",
    "  - [supplied] words have no Greek; any other words do",
    '  - unbracketed "the"/"a"/"an" has a Greek article behind it',
    `  - each aligned word's lemma and sense are in ${GLOSSES} (a bare`,
    "    number means the first sense listed) and the segment uses its gloss",
    "  - the source's ambiguity is kept: no personal pronoun or name for a",
    "    demonstrative, no name the Greek does not say (warnings do not fail)",
    `  - the readable layer avoids the words in ${AVOID}`,
    "  - refs and word numbers exist in data/greek/; status is draft or reviewed",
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

/** `safe-read-forms`: the forms of PATH, or a string describing why it could not be read. */
function safeReadForms(path: string): Datum[] | string {
  try {
    return readForms(path);
  } catch (e) {
    // a YAML file's error names each problem with the file and the place
    if (path.endsWith(".yaml")) return (e as Error).message;
    // (Guile names the error's key, which for a file `read` rejects is read-error)
    return `${path}: cannot be read as Scheme data (read-error); check for an unbalanced parenthesis or an unescaped " inside a string`;
  }
}

/** A chapter file as book-chapters gives it: [path, chapter or false, forms or error]. */
type ChapterFile = [path: string, chapter: number | false, forms: Datum[] | string];

/** `book-chapters`: BOOK's chapter files, book.yaml included with chapter false. */
function bookChapters(book: BookRow): ChapterFile[] {
  const dir = translationDir(book);
  return chapterFiles(book).map((name) => {
    const path = dir + "/" + name;
    return [path, chapterFileNumber(name), safeReadForms(path)];
  });
}

/** `check-book` */
function checkBook(
  book: BookRow,
  glosses: Glosses,
  avoid: Avoid[],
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
        Array.isArray(x) &&
        x.length === 2 &&
        x[0] instanceof Sym &&
        x[0].name === "note" &&
        typeof x[1] === "string"
          ? []
          : [`${path}: book files hold only (note "...") forms, got ${write(x)}`]
      );
    }
    if (chapter === false) {
      return [
        `${path}: chapter files are named by three-digit chapter number (001.yaml); rename it`,
      ];
    }
    return checkChapter(path, bookField(book, "id"), chapter, forms, verses, glosses, {
      avoid,
      warn,
    });
  });
}

/** `read-checked`: [forms, errors] for an optional data file PATH checked by CHECK. */
function readChecked(path: string, check: (forms: Datum[]) => string[]): [Datum[], string[]] {
  const forms = existsSync(path) ? safeReadForms(path) : [];
  if (typeof forms === "string") return [[], [forms]];
  return [forms, check(forms).map((m) => path + ": " + m)];
}

/** `read-concordance`: [forms, errors] for the concordance files. */
function readConcordance(): [Datum[], string[]] {
  const files = glossFiles();
  const read = files.map((p): [string, Datum[] | string] => [p, safeReadForms(p)]);
  const bad = read.filter(([, f]) => typeof f === "string").map(([, f]) => f as string);
  const good = read.filter((r): r is [string, Datum[]] => typeof r[1] !== "string");
  return [
    good.flatMap(([, f]) => f),
    [
      ...bad,
      ...(files.length === 0
        ? [`${GLOSSES}: no concordance files; it should hold one .yaml file per initial letter`]
        : []),
      ...checkGlossFiles(good).map((m) => GLOSSES + ": " + m),
    ],
  ];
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
          return [[path, c, safeReadForms(path)]];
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
      ? `${lemma}: senses ${senses.map((s) => s.name.name).join(", ")} (default: ${senses[0].name.name})\n`
      : `${lemma}: not in ${GLOSSES}\n`
  );
  for (const book of books) {
    const tablePath = greekTablePath(book);
    if (!existsSync(tablePath)) continue;
    const verses = readGreekTable(tablePath);
    for (const [, chapter, forms] of usesChapters(book)) {
      if (typeof forms === "string" || forms.length === 0 || chapter === false) continue;
      const verseForms = forms.filter(
        (f): f is Datum[] => Array.isArray(f) && f.length > 0 && isVerse(f)
      );
      for (const f of forms) {
        if (!(Array.isArray(f) && f.length > 1 && isVerse(f))) continue;
        const num = f[1];
        // (the first verse form with this number stands for all of them)
        const first = verseForms.find((g) => g.length > 1 && equal(g[1], num))!;
        const form: Datum[] = [new Sym("verse"), num, ...first.slice(2)];
        const ref = `${bookField(book, "id")}.${chapter}.${display(num)}`;
        const words = verses.find(([r]) => r === ref)?.[1];
        if (!words) continue;
        for (const u of verseUses(form, words, glosses)) {
          if (u.lemma !== lemma) continue;
          found++;
          const w = words.find((w) => w.n === u.n);
          if (!w) throw new Error(`no word ${u.n} in ${ref}`);
          out.push(
            `${ref}#${u.n}\t${w.text}\t${display(u.sense)}${u.isDefault ? " (default)" : ""}\t${write(u.english)}\n`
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

const isVerse = (f: Datum[]): boolean => f[0] instanceof Sym && f[0].name === "verse";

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
  const [glossForms, glossErrors] = readConcordance();
  const [avoidForms, avoidErrors] = readChecked(AVOID, checkAvoid);
  const glosses = parseGlosses(glossErrors.length === 0 ? glossForms : []);
  const avoid = avoidErrors.length === 0 ? parseAvoid(avoidForms) : [];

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
  const errors = [
    ...glossErrors,
    ...avoidErrors,
    ...stray,
    // A broken concordance would make every chapter's lemmas look missing.
    ...(glossErrors.length === 0 ? books.flatMap((b) => checkBook(b, glosses, avoid, warn)) : []),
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
