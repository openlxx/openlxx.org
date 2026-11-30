// The `make gsb/fetch` command: download the Greek Source Bible's source
// texts into data/sources/, each pinned to an upstream commit so that a fetch
// is reproducible, and check them against data/sources/SHA256SUMS. The files
// are data: they are only ever parsed by the build (./build.js), never
// executed. To move a pin, edit its commit below, run with --update-sums, and
// review the diff of data/sources/SHA256SUMS.
//
// Ported from scripts/gsb-fetch.sh in jamesaorson/ursinia (curl and shasum
// become fetch and node:crypto), with gsb/ read as data/ and the command
// named as it is run here (npm run gsb:fetch). The sources are committed, so
// a build never needs the network; what the build does need is to know it is
// reading the pinned files, and verifySources, which it calls first, is the
// same check this command ends with. Run as `npm run gsb:fetch`
// (`-- --update-sums`) or `make gsb/fetch`.

import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** One pinned upstream repository and the files taken from it, [upstream path, local path]. */
export interface Pin {
  name: string;
  title: string;
  repo: string;
  commit: string;
  files: [upstream: string, local: string][];
}

const TR_BOOKS =
  "MT MR LU JOH AC RO 1CO 2CO GA EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JO 2JO 3JO JUDE RE".split(
    " "
  );
const RP_BOOKS =
  "MAT MAR LUK JOH PA ACT ACT24 ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAM 1PE 2PE 1JO 2JO 3JO JUD REV".split(
    " "
  );

/** The pinned sources, in the order gsb-fetch.sh downloads them. */
export const PINS: Pin[] = [
  {
    name: "nestle1904",
    title: "Nestle 1904",
    repo: "biblicalhumanities/Nestle1904",
    commit: "713f28a3b7d4d66132f5aa809fa223fe79762e5d",
    files: [
      ["morph/Nestle1904.csv", "nestle1904/Nestle1904.csv"],
      ["morph/README.md", "nestle1904/morph-README.md"],
      ["morph/parsing.txt", "nestle1904/parsing.txt"],
    ],
  },
  {
    name: "tr",
    title: "Textus Receptus",
    repo: "byztxt/greektext-textus-receptus",
    commit: "33af6e9361f8db0afd353714d05c75f44e5555b9",
    files: TR_BOOKS.map((b) => [`parsed/${b}.UTR`, `tr/${b}.UTR`]),
  },
  {
    name: "rp",
    title: "Robinson-Pierpont",
    repo: "byztxt/byzantine-majority-text",
    commit: "788ffe7c909e4d9c564ebed7083e93dd13d10b7c",
    files: [
      ["LICENSE", "rp/LICENSE"],
      ...RP_BOOKS.map((b): [string, string] => [
        `csv-unicode/ccat/with-variants/${b}.csv`,
        `rp/${b}.csv`,
      ]),
    ],
  },
  {
    name: "dodson",
    title: "Dodson lexicon",
    repo: "biblicalhumanities/Dodson-Greek-Lexicon",
    commit: "74f70358d4acfaf2f980bf2feb58ab7115cbbcbc",
    files: [
      ["dodson.csv", "dodson/dodson.csv"],
      ["LICENSE", "dodson/LICENSE"],
    ],
  },
  {
    name: "strongs",
    title: "Strong's dictionary",
    repo: "morphgnt/strongs-dictionary-xml",
    commit: "dd6758b82f46b620804a8ea677d715844679eea1",
    files: [["strongsgreek.xml", "strongs/strongsgreek.xml"]],
  },
];

/** The SHA-256 of a file, in hex. */
export function sha256File(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

/** The [hash, path] lines of a SHA256SUMS file (shasum's "HASH  PATH" format). */
export function readSums(path: string): [hash: string, file: string][] {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => {
      const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(l);
      if (!m) throw new Error(`${path}: not a checksum line: ${JSON.stringify(l)}`);
      return [m[1], m[2]];
    });
}

/**
 * The build's source check: null when every file listed in DIR/SHA256SUMS
 * that is present has its pinned checksum, else the message to fail with.
 * A missing file is left to the reader that needs it, which names it.
 */
export function verifySources(dir: string): string | null {
  const sums = join(dir, "SHA256SUMS");
  if (!existsSync(sums)) {
    return `${sums} missing; run \`make gsb/fetch\` to download the pinned sources`;
  }
  const bad = readSums(sums)
    .filter(([hash, file]) => existsSync(join(dir, file)) && sha256File(join(dir, file)) !== hash)
    .map(([, file]) => `${dir}/${file}`);
  if (bad.length === 0) return null;
  return (
    `source checksum mismatch against ${sums}: ${bad.join(" ")}\n` +
    "  run `make gsb/fetch` to restore the pinned sources (after moving a pin on purpose, `npm run gsb:fetch -- --update-sums`)"
  );
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = `${dir}/${f}`;
    return statSync(p).isDirectory() ? filesUnder(p) : [p];
  });
}

/**
 * The text of SHA256SUMS for the pinned sources' files under the current
 * directory (every file of their directories except README.md), as
 * `find ... | LC_ALL=C sort | xargs shasum -a 256` writes it.
 */
export function sumsText(): string {
  return PINS.flatMap((p) => filesUnder(p.name))
    .filter((f) => !f.endsWith("/README.md"))
    .sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
    .map((f) => `${sha256File(f)}  ${f}\n`)
    .join("");
}

function usage(): string {
  return `Usage: npm run gsb:fetch [-- OPTIONS]

Download the pinned GSB source texts into data/sources/ and verify their
checksums against data/sources/SHA256SUMS.

Options:
  -h, --help       Show this help
  --update-sums    Rewrite data/sources/SHA256SUMS from the downloaded files
                   (use after moving a pinned commit; review the diff)

Sources (all public domain or CC0; see each data/sources/*/README.md):
  nestle1904  biblicalhumanities/Nestle1904        (NT base text, CC0 morphology)
  tr          byztxt/greektext-textus-receptus     (Robinson's parsed TR)
  rp          byztxt/byzantine-majority-text       (Robinson-Pierpont, accents only)
  dodson      biblicalhumanities/Dodson-Greek-Lexicon (glosses)
  strongs     morphgnt/strongs-dictionary-xml      (Strong's dictionary)

The LXX text is our own transcription of Swete in data/sources/swete/; it is
not downloaded.

Examples:
  make gsb/fetch     Download everything
  make gsb           Then build data/greek/ from the downloads
`;
}

async function get(repo: string, commit: string, upstream: string, local: string): Promise<void> {
  mkdirSync(dirname(local), { recursive: true });
  console.log(`  ${local}`);
  const url = `https://raw.githubusercontent.com/${repo}/${commit}/${upstream}`;
  let body: Buffer | null = null;
  for (let attempt = 0; attempt < 4 && body === null; attempt++) {
    try {
      const r = await fetch(url);
      if (r.ok) body = Buffer.from(await r.arrayBuffer());
      else if (r.status < 500) break;
    } catch {
      // retried, as curl --retry 3
    }
  }
  if (body === null) {
    rmSync(`${local}.part`, { force: true });
    console.error(
      `gsb-fetch: download failed: ${repo}@${commit} ${upstream} -- check your network connection and re-run`
    );
    process.exit(1);
  }
  writeFileSync(`${local}.part`, body);
  renameSync(`${local}.part`, local);
}

async function main(args: string[]): Promise<number> {
  let updateSums = false;
  for (const arg of args) {
    if (arg === "-h" || arg === "--help") {
      process.stdout.write(usage());
      return 0;
    } else if (arg === "--update-sums") {
      updateSums = true;
    } else {
      console.error(`gsb-fetch: unknown argument '${arg}'`);
      process.stderr.write(usage());
      return 2;
    }
  }
  process.chdir("data/sources");
  for (const p of PINS) {
    console.log(`Fetching ${p.title} (${p.repo}@${p.commit})`);
    for (const [upstream, local] of p.files) await get(p.repo, p.commit, upstream, local);
  }
  if (updateSums) {
    writeFileSync("SHA256SUMS", sumsText());
    console.log("Wrote data/sources/SHA256SUMS -- review 'git diff data/sources/SHA256SUMS'");
  } else if (existsSync("SHA256SUMS")) {
    const bad = readSums("SHA256SUMS").filter(
      ([hash, file]) => !existsSync(file) || sha256File(file) !== hash
    );
    for (const [, file] of bad) console.log(`${file}: FAILED`);
    if (bad.length) {
      console.error(
        "gsb-fetch: checksum mismatch against data/sources/SHA256SUMS; if you moved a pin on purpose run 'npm run gsb:fetch -- --update-sums'"
      );
      return 1;
    }
    console.log("Checksums OK");
  } else {
    console.error(
      "gsb-fetch: data/sources/SHA256SUMS missing; run 'npm run gsb:fetch -- --update-sums' to create it"
    );
    return 1;
  }
  console.log("Done. Next: make gsb");
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
  process.exitCode = await main(process.argv.slice(2));
}
