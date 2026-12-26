// Brooke–McLean's apparatus (#219): `npm run gsb:brooke-mclean -- ...`.
// `fetch` downloads page images of the public-domain parts into a cache
// outside the repo ($GSB_BROOKE_MCLEAN_CACHE, default
// ~/.cache/gsb-brooke-mclean, as the Swete fetcher's); `check` reads the
// leaf files; `rows` writes a book's rows (the Swete apparatus's row
// format, ./swete-apparatus.ts) to apparatus/NN-<book>.tsv. The format is
// in data/sources/brooke-mclean/README.md.

import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { bookField, bookFileStem, readBooks } from "./translation.js";
import { BM_ROOT, BM_SCANS, readBmLeaves, readBmText, withDaggers } from "./brooke-mclean.js";
import { type ApparatusFile, apparatusRows, ROWS_HEADER } from "./swete-apparatus.js";
import { sweteVersesOf } from "./swete-cli.js";

const CMD = "npm run gsb:brooke-mclean --";

export const bmCache = (env: NodeJS.ProcessEnv = process.env): string =>
  env.GSB_BROOKE_MCLEAN_CACHE ||
  `${env.XDG_CACHE_HOME || `${env.HOME ?? ""}/.cache`}/gsb-brooke-mclean`;

const usage =
  () => `Usage: ${CMD} fetch PART LEAF...   page images into ${bmCache()}/<scan>/leaf-NNNN.jpg
       ${CMD} check BOOK|FOLDER    read every leaf file of BOOK, or of a folder of your own; fail on a problem
       ${CMD} rows BOOK            write ${BM_ROOT}/apparatus/NN-<book>.tsv

PART is ${Object.entries(BM_SCANS)
    .map(([p, s]) => `${p} (${s})`)
    .join(", ")}.
LEAF is the scan leaf (archive.org leafNum, 1-based): Genesis is part 1.1, leaves 17-170 (171: corrections);
Exodus is part 1.2, leaves 13-151 (152-162: its appendix, not transcribed); Leviticus 1.2, 163-263;
Numbers is part 1.3, leaves 13-152; Deuteronomy 1.3, 153-280 (281-282: corrections);
Joshua is part 1.4, leaves 29-137; Judges 1.4, 138-240; Ruth 1.4, 241-251;
1 Kingdoms part 2.1, 17-121; 2 Kingdoms 2.1, 122-216; 3 Kingdoms 2.2, 15-112; 4 Kingdoms 2.2, 113-203.
The leaf files are ${BM_ROOT}/apparatus/<book>/v<vol>p<part>-LLLL.txt (README, "The apparatus").
`;

/** What a run printed and its exit code. */
export interface BmResult {
  stdout: string;
  stderr: string;
  code: number;
}

/** BOOK's NN-<id> (data/books.tsv); undefined for an unknown book. */
export const bmStem = (book: string): string | undefined => {
  const b = readBooks().find((x) => bookField(x, "id") === book);
  return b && bookFileStem(b);
};

/** Verses the edition numbers otherwise than Swete's page does: his number to its. */
const BM_NUMBERS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  num: {
    "6:27": "6:24",
    "6:24": "6:25",
    "6:25": "6:26",
    "6:26": "6:27",
    "10:35": "10:34",
    "10:36": "10:35",
    "10:34": "10:36",
  },
  josh: {
    "19:48": "19:47",
    "19:48a": "19:47a",
    "19:47": "19:48",
    "19:47a": "19:48a",
    "24:31": "24:29",
    "24:29": "24:30",
    "24:30": "24:31",
    "24:30a": "24:31a",
  },
  // (Swete's page has a second 23:31 at the end of the list)
  "2kgdms": { "23:30": "23:40", "23:31#2": "23:41" },
};

/** A verse of Swete's the edition prints as two: his number, the second's and its first word (he prints `21, 22` as one, and ends 2 Kingdoms 23:29 with τοῦ Ἐφραθαίου). */
const BM_HALVED: Readonly<Record<string, readonly [ref: string, second: string, word: number]>> = {
  josh: ["12:21", "12:22", 5],
  "2kgdms": ["23:29", "23:30", 8],
};

/** BOOK's verses in our text (`sweteVersesOf`) by the edition's own numbers. */
export function bmVerses(book: string): ReturnType<typeof sweteVersesOf> {
  const { verses, common, starts } = sweteVersesOf(book);
  const own = <T>(m: ReadonlyMap<string, T>) =>
    new Map([...m].map(([ref, x]) => [BM_NUMBERS[book]?.[ref] ?? ref, x]));
  const [whole, second, word] = BM_HALVED[book] ?? [];
  const halved = <T>(m: ReadonlyMap<string, T>, part: (x: T, from: number, to?: number) => T) =>
    new Map(
      [...m].flatMap(([ref, x]): [string, T][] =>
        ref === whole && second && word
          ? [
              [ref, part(x, 0, word - 1)],
              [second, part(x, word - 1)],
            ]
          : [[ref, x]]
      )
    );
  return {
    verses: halved(own(verses), (t, from, to) => t.split(" ").slice(from, to).join(" ")),
    common: common && halved(own(common), (ws, from, to) => ws.slice(from, to)),
    starts: own(starts),
  };
}

/** BOOK's rows (ROWS_HEADER's columns) and each one's status. */
export function bmRows(book: string): { rows: string[][]; status: string[] } {
  const leaves = readBmLeaves(book)
    .filter(([, l]) => l.file.done !== null)
    .map(([n, l]): [number, ApparatusFile] => [n, l.file]);
  const { verses, common } = bmText(book);
  return apparatusRows(book, leaves, verses, common, bmVerses(book).starts);
}

/** BOOK's text with the edition's own words, from its `text.txt` and its daggers (`withDaggers`). */
function bmText(book: string): ReturnType<typeof withDaggers> {
  const text = readBmText(book);
  const daggers = [...text.daggers, ...readBmLeaves(book).flatMap(([, l]) => l.daggers)];
  const { verses, common } = bmVerses(book);
  const t = withDaggers(daggers, verses, common);
  return { ...t, problems: [...text.problems, ...t.problems] };
}

async function fetchLeaves(part: string, leaves: readonly number[], r: BmResult): Promise<void> {
  const scan = BM_SCANS[part];
  const dir = `${bmCache()}/${scan}`;
  mkdirSync(dir, { recursive: true });
  for (const leaf of leaves) {
    const path = `${dir}/leaf-${String(leaf).padStart(4, "0")}.jpg`;
    if (existsSync(path)) continue;
    const url = `https://archive.org/download/${scan}/page/n${leaf - 1}.jpg`;
    const res = await fetch(url);
    if (!res.ok) {
      r.stderr += `could not fetch ${url} (${res.status}); check the leaf number and your connection, then run again\n`;
      r.code = 1;
      continue;
    }
    // (a private name renamed into place: safe with several agents at once)
    const tmp = `${path}.tmp.${process.pid}`;
    writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
    renameSync(tmp, path);
    r.stdout += `${path}\n`;
  }
}

export async function bmCli(args: readonly string[]): Promise<BmResult> {
  const r: BmResult = { stdout: "", stderr: "", code: 0 };
  const [cmd, ...rest] = args;
  if (cmd === undefined || cmd === "-h" || cmd === "--help") {
    r.stdout = usage();
    return r;
  }
  if (
    cmd === "fetch" &&
    rest.length >= 2 &&
    BM_SCANS[rest[0]] &&
    rest.slice(1).every((x) => /^[0-9]+$/u.test(x))
  ) {
    await fetchLeaves(rest[0], rest.slice(1).map(Number), r);
    return r;
  }
  if ((cmd === "check" || cmd === "rows") && rest.length === 1) {
    const book = rest[0];
    const stem = bmStem(book);
    // (a second reader's own folder, outside the repo: a path, not a book's id)
    const folder = cmd === "check" && stem === undefined && existsSync(book) ? resolve(book) : null;
    if (stem === undefined && folder === null)
      return {
        ...r,
        stderr: `unknown book '${book}': use its id in data/books.tsv (judg, ruth, 1kgdms, 3kgdms)${cmd === "check" ? ", or a folder of leaf files" : ""}\n`,
        code: 2,
      };
    const leaves =
      folder === null ? readBmLeaves(book) : readBmLeaves(basename(folder), dirname(folder));
    if (leaves.length === 0)
      return {
        ...r,
        stderr: `no leaf files in ${folder ?? `${BM_ROOT}/apparatus/${book}/`}: transcribe one first (README, "The apparatus")\n`,
        code: 1,
      };
    for (const [n, l] of leaves)
      for (const p of l.file.problems) {
        r.stderr += `leaf ${n}: ${p}\n`;
        r.code = 1;
      }
    if (folder === null)
      for (const p of bmText(book).problems) {
        r.stderr += `${p}\n`;
        r.code = 1;
      }
    if (cmd === "check" || r.code !== 0) {
      r.stdout += `${leaves.length} leaves, ${leaves.reduce((k, [, l]) => k + l.file.lines.reduce((m, e) => m + e.notes.length, 0), 0)} notes${r.code ? "" : ", no problems"}\n`;
      return r;
    }
    const { rows, status } = bmRows(book);
    const path = `${BM_ROOT}/apparatus/${stem}.tsv`;
    writeFileSync(path, ROWS_HEADER + "\n" + rows.map((x) => x.join("\t") + "\n").join(""));
    const count = (s: string) => status.filter((x) => x === s).length;
    const seen = new Set<string>();
    for (const [i, x] of rows.entries()) {
      const key = `${x[2]}:${x[3]}:${x[4]}`;
      if (["ok", "title", "verse"].includes(status[i]) || seen.has(key)) continue;
      seen.add(key);
      r.stdout += `${status[i]}  ${x[1]} leaf ${x[2]} line ${x[3]} note ${x[4]}: ${x[5] || "(no lemma)"}\n`;
    }
    r.stdout += `wrote ${path}: ${rows.length} rows; ${count("ok")} matched, ${count("unmatched")} unmatched, ${count("ambiguous")} ambiguous, ${count("title")} title rows\n`;
    return r;
  }
  return {
    ...r,
    stderr: `${CMD.split(" ")[2]}: unknown command or wrong arguments: ${args.join(" ")}\n\n${usage()}`,
    code: 2,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
  const { stdout, stderr, code } = await bmCli(process.argv.slice(2));
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exitCode = code;
}
