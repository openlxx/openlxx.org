// Export an accepted book from the council database to the repo (#126):
//
//   npm run council:export -- obad      write data/translation/39-obad/
//   npm run council:export -- status    the exported books, and which need it again
//
// The logic is in export.ts.

import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { councilPool, isUnavailable, START_HINT } from "./db.js";
import { exportBook, type ExportResult } from "./export.js";
import { listExports } from "./queries/exports_sql.js";

const USAGE = `Usage: npm run council:export -- <book> | status

Commands:
  <book>   write the book's accepted readable text into data/translation/
           (the id from data/books.tsv: obad, ruth, gen ...), with status:
           reviewed and the council's notes, and record the export. Refuses,
           naming them, while any verse has no accepted version.
  status   list the exported books, and those with an acceptance since their
           export, which need exporting again

Then check the files (make gsb/lint check/data), build (make gsb/db) and open a
pull request. Uses the local database from compose.yaml unless
DB_CONNECTION_STRING is set (see \`npm run council:db -- --help\`).`;

/** What to print for RESULT, and the exit code. */
function report(id: string, result: ExportResult): [string, number] {
  switch (result.kind) {
    case "unknown":
      return [
        `No book "${id}" in data/books.tsv. Use one of its ids: ${result.ids.join(", ")}.`,
        2,
      ];
    case "untranscribed":
      return [
        `${id} has no Greek table (${result.table}): run \`make gsb\`, or transcribe it first.`,
        1,
      ];
    case "missing":
      return [
        `${id} is not fully accepted: ${result.refs.length} of its ${result.verses} verses have no accepted version, so nothing was written.\n` +
          `Accept these on /review/ first: ${result.refs.join(", ")}`,
        1,
      ];
    case "ungenerated":
      return [
        `${id} chapters ${result.chapters.join(", ")} have no generated literal layer in data/literal/: run \`make gsb/literal\` (the gsb-translate skill) first.`,
        1,
      ];
    case "exported":
      return [
        `Exported ${result.verses} verses of ${id}:\n${result.files.map((f) => `  ${f}`).join("\n")}\n` +
          "Next: make gsb/lint check/data, make gsb/db, then open a pull request. The owner prunes the council notes not worth keeping there.",
        0,
      ];
  }
}

async function offerCheck(): Promise<void> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question("Check the files now (make gsb/lint check/data)? [Y/n] ");
  rl.close();
  if (/^(y|yes)?$/i.test(answer.trim())) {
    spawnSync("make", ["gsb/lint", "check/data"], { stdio: "inherit" });
  }
}

async function main(argv: readonly string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (command === undefined || command === "-h" || command === "--help" || rest.length) {
    console.log(USAGE);
    return command === undefined || rest.length ? 2 : 0;
  }
  const pool = councilPool();
  try {
    if (command === "status") {
      const rows = await listExports(pool);
      if (!rows.length) console.log("No book has been exported yet.");
      for (const r of rows) {
        const when = r.exportedAt.toISOString().slice(0, 10);
        console.log(
          r.newer
            ? `${r.book}: exported ${when}; ${r.newer} acceptance(s) since: run \`npm run council:export -- ${r.book}\` again`
            : `${r.book}: exported ${when}, up to date`
        );
      }
      return 0;
    }
    const [text, code] = report(command, await exportBook(pool, command));
    (code ? console.error : console.log)(text);
    if (code === 0) await offerCheck();
    return code;
  } catch (error) {
    if (!isUnavailable(error)) throw error;
    console.error(
      `The council database is not available (${(error as Error).message}).\n` +
        (process.env.DB_CONNECTION_STRING
          ? "Run `npm run council:db -- doctor` with the same settings for the fix."
          : `To start it, ${START_HINT}.`)
    );
    return 1;
  } finally {
    await pool.end();
  }
}

process.exitCode = await main(process.argv.slice(2));
