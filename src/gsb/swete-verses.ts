// The Swete verse-table preview (`npm run gsb:swete:verses -- PAGE-DIR
// [OUT.tsv]`): turn one book's page files (one printed line per text line)
// into a verse table (chapter<TAB>verse<TAB>text) in the common numbering.
// A preview: `npm run gsb:swete -- merge` builds the committed tables (done
// pages only). The page format is in data/sources/swete/README.md.
//
// Ported from scripts/gsb-swete-verses.scm and scripts/gsb-swete-verses.sh
// in jamesaorson/ursinia; the output and exit codes must stay identical,
// with gsb/ read as data/ and the commands named as they are run here. Like
// the .sh it first moves to the repo root, so PAGE-DIR and OUT.tsv are
// relative to it.

import { existsSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readText } from "./core.js";
import { stringLess, stringToNumber } from "./guile.js";
import { bookVerses, type LeafPage, parsePage, type VerseRow } from "./swete.js";

const PROGRAM = "gsb-swete-verses";
const VERSES = "npm run gsb:swete:verses --";

/** What a run printed and its exit code. */
export interface VersesResult {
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
  return `Usage: ${VERSES} PAGE-DIR [OUT.tsv]

Join the page files in PAGE-DIR (sorted by name) into one row per verse,
chapter<TAB>verse<TAB>text, in the common numbering: Swete's {N} gives his
chapter:N, a {=c:v} marker (his parenthesized margin number) overrides it.
Without OUT.tsv the table goes to stdout; with it, OUT.tsv is written only if
it changes. Every page in the directory is used, done or not, so a gap in
the pages glues text across it; npm run gsb:swete -- merge does not.

Examples:
  ${VERSES} data/sources/swete/pages/gen | less
  ${VERSES} data/sources/swete/pages/dan-th /tmp/dan-th.tsv
`;
}

/** `render`: the verse table's text. */
export function renderVerses(rows: readonly VerseRow[]): string {
  return "chapter\tverse\ttext\n" + rows.map((r) => `${r[0]}\t${r[1]}\t${r[2]}\n`).join("");
}

/** Run the preview with ARGS under the current directory: what it printed and its exit code. */
export function sweteVerses(args: string[]): VersesResult {
  const out: string[] = [];
  const err: string[] = [];
  const die = (msg: string): never => {
    err.push(`${PROGRAM}: ${msg}\n`);
    throw new Exit(1);
  };
  const pages = (dir: string): LeafPage[] => {
    if (!(existsSync(dir) && statSync(dir).isDirectory())) {
      die(
        `no page directory ${dir}\n  transcribe pages there first (see .claude/skills/gsb-transcribe/SKILL.md)`
      );
    }
    const names = readdirSync(dir)
      .filter((f) => f.endsWith(".txt"))
      .sort((a, b) => (stringLess(a, b) ? -1 : stringLess(b, a) ? 1 : 0));
    if (names.length === 0) die(`${dir} has no *.txt page files\n  transcribe pages there first`);
    return names.map((f): LeafPage => {
      const stem = Array.from(basename(f, ".txt"));
      if (stem.length < 4) throw new Error(`string-take-right: argument out of range: ${f}`);
      return [stringToNumber(stem.slice(-4).join("")) ?? 0, parsePage(readText(`${dir}/${f}`))];
    });
  };
  try {
    if (args.length === 0 || (args.length === 1 && (args[0] === "-h" || args[0] === "--help"))) {
      (args.length === 0 ? err : out).push(usage());
      throw new Exit(args.length === 0 ? 2 : 0);
    }
    const [dir, ...rest] = args;
    if (rest.length > 1) {
      err.push(usage());
      throw new Exit(2);
    }
    const [rows, problems] = bookVerses(pages(dir));
    for (const [leaf, line, , msg] of problems)
      err.push(`${PROGRAM}: leaf ${leaf} line ${line}: ${msg}\n`);
    if (problems.length) die("fix the page files above, then rerun");
    const text = renderVerses(rows);
    if (rest.length === 0) {
      out.push(text);
    } else {
      const path = rest[0];
      if (!(existsSync(path) && readText(path) === text)) {
        writeFileSync(path, text);
        err.push(`${PROGRAM}: wrote ${path}\n`);
      }
    }
    return { stdout: out.join(""), stderr: err.join(""), code: 0 };
  } catch (e) {
    if (!(e instanceof Exit)) throw e;
    return { stdout: out.join(""), stderr: err.join(""), code: e.code };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
  const { stdout, stderr, code } = sweteVerses(process.argv.slice(2));
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exitCode = code;
}
