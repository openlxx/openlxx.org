// The Greek Source Bible database's command (`npm run gsb:db`, `make
// gsb/db`): build data/schema.sql's database from the text files under
// data/ (./db.ts), check that the SQLite library can, or print the SQL text
// the database is built from.
//
// Ported from scripts/gsb-db.scm and scripts/gsb-db.sh in jamesaorson/ursinia:
// the messages are the Guile's, with the data's directory gsb/ read as data/
// and the command named as it is run here. Where the Guile checks the sqlite3
// program on PATH, this checks the SQLite library the sqlite3 package bundles,
// which is what builds the file. Like gsb-db.sh it first moves to the repo
// root; `dbCli` itself works under the current directory, so a test can run
// it on a fixture tree.

import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildDatabase, sqliteProblem, writeSql } from "./db.js";

const DEFAULT_OUT = "build/gsb/gsb.sqlite";
const CMD = "npm run gsb:db --";

function usage(): string {
  return (
    `Usage: ${CMD} [OUT]       build the database (default ${DEFAULT_OUT})\n` +
    `       ${CMD} doctor    check that SQLite is new enough\n` +
    `       ${CMD} sql       print the SQL text the database is built from\n\n` +
    "Reads data/books.tsv, data/greek/, data/text/, data/lexicon/, data/literal/, data/translation/,\n" +
    "data/reports/, data/sources/*/README.md and data/sources/swete/ (verse tables, page\n" +
    "files, logs). Normally run as `make gsb/db`.\n"
  );
}

/** What a run printed and its exit code. */
export interface DbResult {
  stdout: string;
  stderr: string;
  code: number;
}

/** Run the command with ARGS; SQL text for `sql` goes to WRITE (stdout by default). */
export async function dbCli(
  args: string[],
  write: (s: string) => void = (s) => process.stdout.write(s)
): Promise<DbResult> {
  const r: DbResult = { stdout: "", stderr: "", code: 0 };
  const sqliteOk = async (): Promise<boolean> => {
    const problem = await sqliteProblem();
    if (problem) {
      r.stderr += `gsb-db: ${problem}\n`;
      r.code = 1;
    }
    return !problem;
  };
  if (args.includes("-h") || args.includes("--help")) {
    r.stdout = usage();
  } else if (args.length === 1 && args[0] === "doctor") {
    if (await sqliteOk()) r.stdout = "sqlite3: ok (JSON and FTS5 available)\n";
  } else if (args.length > 1) {
    r.stderr = usage();
    r.code = 2;
  } else if (!existsSync("data/books.tsv")) {
    r.stderr = "gsb-db: data/books.tsv not found; run from the repo root (make gsb/db)\n";
    r.code = 1;
  } else if (args.length === 1 && args[0] === "sql") {
    for (const piece of writeSql({ say: (l) => (r.stderr += l + "\n") })) write(piece);
  } else if (await sqliteOk()) {
    const out = args.length === 0 ? DEFAULT_OUT : args[0];
    await buildDatabase(out, { say: (l) => (r.stderr += l + "\n") });
    r.stdout = `GSB: ${out}\n`;
  }
  return r;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
  const { stdout, stderr, code } = await dbCli(process.argv.slice(2));
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exitCode = code;
}
