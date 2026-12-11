// The Swete transcription command (`npm run gsb:swete -- COMMAND ...`):
// the working tool for transcribing Swete's Septuagint from page scans, one
// leaf at a time, by many agents at once. Every per-leaf command reads and
// writes only that leaf's own files (data/sources/swete/pages/<book>/
// vN-LLLL.txt and .decisions.tsv) and its own work directory in the cache;
// `merge` alone writes the shared tables (NN-<id>.tsv, decisions.tsv,
// provenance.tsv). The method is in data/sources/swete/README.md.
//
// Ported from scripts/gsb-swete.scm and scripts/gsb-swete.sh in
// jamesaorson/ursinia; every file written, message and exit code must stay
// identical, with the data's directory gsb/ read as data/ and the commands
// named as they are run here (npm run gsb:swete --, npm run gsb:swete:fetch --)
// where the Guile names ./scripts/gsb-swete.sh and ./scripts/gsb-swete-fetch.sh.
// The rules live in ./swete.js. Like gsb-swete.sh it first moves to the repo
// root; `swete` itself works under the current directory, so a test can run
// it on a copy of the data. Images are made with ffmpeg, as in Guile.
//
// Concurrent agents serialize merges themselves, as in ursinia: they take
// the lock `/bin/mkdir ~/.cache/gsb-swete/merge.lock` (atomic; it fails
// while another agent holds it) before `merge` and remove it after. The
// command does not take the lock itself, so that an agent holding it can
// run merge.

import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readText } from "./core.js";
import { stringLess, stringToNumber } from "./guile.js";
import {
  type ApparatusFile,
  apparatusBand,
  apparatusRows,
  type CommonWord,
  comparable,
  editDistance,
  alephIn,
  lowerSigla,
  marginSiglum,
  NOT_GREEK_WITNESS,
  normalizeOcr,
  ownToCommon,
  ownVerses,
  parseApparatus,
  ROWS_HEADER,
  type Status,
  uncollated,
} from "./swete-apparatus.js";
import { basisGaps, compareReadings, scoreSeeds, type Seed, seedErrors } from "./swete-audit.js";
import { apparatusProblems } from "./validate-cli.js";
import {
  type Box,
  bookProblems,
  bookVerses,
  collate,
  type CollateRow,
  englishNumbering,
  hocrLines,
  indentHints,
  isTodo,
  type LeafPage,
  lineItems,
  mainTextLines,
  type OcrLine,
  ocrLineOf,
  ocrTokens,
  type Page,
  pageHeader,
  pageTokens,
  parsePage,
  parseVersificationRow,
  type Range,
  reconcile,
  rowsRevision,
  staleRows,
  type VerseRow,
  suggestBox,
  type Word,
} from "./swete.js";

const PROGRAM = "gsb-swete";
const METHOD = "swete-2";
const ROOT = "data/sources/swete";
/** How the commands are run here, where ursinia says ./scripts/gsb-swete.sh and ./scripts/gsb-swete-fetch.sh. */
const SWETE = "npm run gsb:swete --";
const FETCH = "npm run gsb:swete:fetch --";

/** What a run printed and its exit code. */
export interface SweteResult {
  stdout: string;
  stderr: string;
  code: number;
}

class Exit extends Error {
  constructor(readonly code: number) {
    super(`exit ${code}`);
  }
}

let out: string[] = [];
let err: string[] = [];

function usage(): string {
  return `Usage: ${SWETE} COMMAND ARGS...

Per leaf (BOOK is an id from ${ROOT}/leaves.tsv, e.g. gen; LEAF the
scan leaf, e.g. 39). Fetch first: ${FETCH} VOLUME LEAF...
  box BOOK LEAF [Y0 Y1 X0 X1]   create the page file / set or show the main-text box;
                                writes a preview image with the box drawn
  strips BOOK LEAF              cut the box into 5-line reading strips (PNG)
  collate BOOK LEAF             compare the page file with both OCR readings; log
                                disagreements and mandatory checks in the leaf's
                                decisions file; make zoom sheets for open rows
  decide BOOK LEAF ROWS@REV BASIS [CHOSEN]
                                settle decision rows: ROWS names each row and its
                                word, ROW=WORD (3=ἐποίησεν or 3=ἐποίησεν,5=καὶ; WORD
                                the c= collate printed, or the row's chosen word);
                                REV the rows revision the last collate printed; a
                                row that no longer holds its word is refused;
                                without CHOSEN the row records what the page says
  flag [--replace] BOOK LEAF LINE WORD BASIS
                                log a reading no OCR row covers (damaged or ambiguous
                                print): BASIS starts 'ambiguous:' or 'image:';
                                --replace amends the flag row for LINE and WORD
  unflag BOOK LEAF LINE WORD    withdraw the flag row for LINE and WORD
  zoom BOOK LEAF LINE [SCALE]   enlarged crop of one printed line (in 3 pieces);
                                LINE counts the page file's text lines, as flag and
                                decide do (the OCR's lines before the file has text)
  zoom BOOK LEAF X0 Y0 X1 Y1 [SCALE]
                                enlarged crop of any rectangle (page pixels)
  done BOOK LEAF                check the leaf and stamp it done

Coordinator:
  status BOOK [FIRST LAST]      done / wip / missing / FAIL per leaf; exit 1 on FAIL
  merge                         rebuild NN-<id>.tsv, decisions.tsv, provenance.tsv
                                from the per-leaf files (done leaves only)

Standing audit (one done leaf in twenty; the gsb-transcribe skill, "Standing audit"):
  audit blind BOOK LEAF         a packet (strips and a README, outside the repo) for
                                a blind reader
  audit compare BOOK LEAF DIR [SHA256]
                                seal the reader's reading.txt and list where it
                                differs from the page file; SHA256 the hash the
                                reader reported (refused if the file differs)
  audit seed BOOK LEAF [N]      a packet with a copy of the page with N (15) known
                                errors for a checker; the key is kept apart
  audit score BOOK LEAF DIR [SHA256]
                                seal the checker's found.txt and score it: the
                                detection rate, the seeded errors missed
  audit lint BOOK [LEAF]        decision rows whose basis does not name the change
                                they record (both OCRs agree, the chosen marks differ)

Apparatus (the notes at the foot of each leaf; ${ROOT}/README.md, "The apparatus"):
  apparatus ocr BOOK LEAF [Y0 Y1 X0 X1]
                                create the leaf's apparatus file, set or suggest the
                                band below the main text, cut reading strips and OCR
                                it (Tesseract grc); prints the OCR to start from
  apparatus flag [--replace] BOOK LEAF LINE TEXT BASIS
                                log a decision: BASIS 'image: ...', 'ambiguous: ...',
                                'supplied: ...' (a lemma we supply), 'dropped: ...'
                                (a version or the Three, rule 21), or 'continued:
                                ...' (LINE 0: TEXT is the end of a note printed at
                                this leaf's head, written whole on the leaf before);
                                LINE 0 for the leaf as a whole (a band change);
                                --replace amends the row for LINE and TEXT
  apparatus unflag BOOK LEAF LINE TEXT
                                withdraw the decision row for LINE and TEXT
  apparatus collated BOOK LEAF SIGLA
                                set the leaf's # collated line by hand: the margin
                                siglum as printed (ℵAQΓ, DE, AF; - for none), plus
                                the text's manuscript where it is not B
  apparatus check BOOK LEAF     read-only: parse every note of the leaf (done or not),
                                say why any note fails, and print the leaf's rows;
                                writes nothing (test a leaf that will not stamp)
  apparatus done BOOK LEAF      check the file parses and stamp it done
  apparatus status BOOK         done / wip / missing / FAIL per leaf, notes, and how
                                much of the OCR was corrected; exit 1 on FAIL
  apparatus rows BOOK           write ${ROOT}/apparatus/NN-<id>.tsv (one row per
                                witness) from the done leaves, and report every
                                lemma that matches no word span of its verse
  apparatus rows --check        write nothing; exit 1 if a book's table is not
                                what apparatus rows BOOK writes now
  apparatus batches [SIZE]      every book's leaves by state (done / wip / FAIL /
                                missing / no page file yet), then the leaves left
                                cut into batches of SIZE (12), one book each, a
                                line per batch agent

Images go to $GSB_SWETE_CACHE (default ~/.cache/gsb-swete)/<scan>/work/<book>-LLLL/.
Example session:
  ${FETCH} 1 39
  ${SWETE} box gen 39
  ${SWETE} strips gen 39
  (write ${ROOT}/pages/gen/v1-0039.txt from the strips)
  ${SWETE} collate gen 39
  ${SWETE} decide gen 39 4=Ἀβραάμ@k3f9 'image (3x): rough breathing' 'Ἁβραάμ'
  ${SWETE} done gen 39
`;
}

function die(msg: string): never {
  err.push(`${PROGRAM}: ${msg}\n`);
  throw new Exit(1);
}

function say(msg: string): void {
  out.push(msg + "\n");
}

const pad = (n: number, w: number) => String(n).padStart(w, "0");
/** `~Na`: S padded with spaces on the right to N characters. */
const padRight = (s: string, w: number) => s + " ".repeat(Math.max(0, w - Array.from(s).length));

// ---- Files -----------------------------------------------------------------

/** `write-file!`: write TEXT to PATH through a private temporary file, only if it changes. */
function writeFile(path: string, text: string): boolean {
  if (existsSync(path) && readText(path) === text) return false;
  const tmp = `${path}.tmp.${process.pid}`;
  writeFileSync(tmp, text);
  renameSync(tmp, path);
  return true;
}

/** `tsv-rows`: the data rows (lists of fields) of a TSV file with a header row. */
function tsvRows(path: string): string[][] {
  if (!existsSync(path)) return [];
  return readText(path)
    .split("\n")
    .slice(1)
    .filter((l) => l !== "")
    .map((l) => l.split("\t"));
}

function mkdirP(dir: string): void {
  mkdirSync(dir, { recursive: true });
}

function leafNumber(s: string): number {
  if (!/^[0-9]+$/.test(s)) die(`leaf '${s}' is not a number (see --help)`);
  return Number(s);
}

// ---- Books and leaves --------------------------------------------------------

interface Info {
  book: string;
  volume: string;
  scan: string;
  first: number | null;
  last: number | null;
  step: number;
}

function books(): Info[] {
  return tsvRows(`${ROOT}/leaves.tsv`).map((r) => {
    if (r.length < 6) throw new Error(`match: no matching pattern: ${r.join("\t")}`);
    const [book, volume, scan, first, last, step] = r;
    return {
      book,
      volume,
      scan,
      first: stringToNumber(first),
      last: stringToNumber(last),
      step: stringToNumber(step) as number,
    };
  });
}

function bookInfo(book: string): Info {
  const bs = books();
  return (
    bs.find((b) => b.book === book) ??
    die(
      `unknown book '${book}'. Known: ${bs.map((b) => b.book).join(", ")}\n  (add a row to ${ROOT}/leaves.tsv for a new book)`
    )
  );
}

/** The cache directory; a variable set to "" counts as set, as Guile's getenv has it. */
function cacheDir(): string {
  const env = process.env;
  if (env.GSB_SWETE_CACHE !== undefined) return env.GSB_SWETE_CACHE;
  return `${env.XDG_CACHE_HOME !== undefined ? env.XDG_CACHE_HOME : `${env.HOME ?? ""}/.cache`}/gsb-swete`;
}

const leafName = (info: Info, leaf: number) => `v${info.volume}-${pad(leaf, 4)}`;
const pageDir = (info: Info) => `${ROOT}/pages/${info.book}`;
const pagePath = (info: Info, leaf: number) => `${pageDir(info)}/${leafName(info, leaf)}.txt`;
const decisionsPath = (info: Info, leaf: number) =>
  `${pageDir(info)}/${leafName(info, leaf)}.decisions.tsv`;
const scanFile = (info: Info, leaf: number, ext: string) =>
  `${cacheDir()}/${info.scan}/leaf-${pad(leaf, 4)}.${ext}`;

function workDir(info: Info, leaf: number): string {
  const d = `${cacheDir()}/${info.scan}/work/${info.book}-${pad(leaf, 4)}`;
  mkdirP(d);
  return d;
}

const fetchHint = (info: Info, leaf: number) => `run ${FETCH} ${info.volume} ${leaf} first`;

function needFile(path: string, info: Info, leaf: number): string {
  if (!existsSync(path)) die(`${path} is missing: ${fetchHint(info, leaf)}`);
  return path;
}

function hocrOf(info: Info, leaf: number, ext: string): OcrLine[] | null {
  const path = scanFile(info, leaf, ext);
  return existsSync(path) ? hocrLines(readText(path)) : null;
}

/** `page-size`: image width and height from the fresh hOCR's ocr_page bbox. */
function pageSize(info: Info, leaf: number): [number, number] {
  const text = readText(needFile(scanFile(info, leaf, "tess.hocr"), info, leaf));
  const m = /ocr_page[^>]*bbox 0 0 ([0-9]+) ([0-9]+)/.exec(text);
  if (!m) {
    die(
      `cannot read the page size from ${scanFile(info, leaf, "tess.hocr")}: delete it and ${fetchHint(info, leaf)}`
    );
  }
  return [Number(m[1]), Number(m[2])];
}

/** `page-numbers`: [leaf, printed page] from archive.org's page_numbers.json (if fetched). */
function pageNumbers(info: Info): [number, string][] {
  // The JSON counts the scan's "Delete" leaves, which /page/nK (our leaf
  // numbering) skips: vol. II drops jp2 0510-0511 (blank), so its JSON leaf
  // N >= 512 is our leaf N-2.
  const json = `${cacheDir()}/${info.scan}/${info.scan}_page_numbers.json`;
  const leaf = (n: number) => (info.scan === "oldtestamenting02swet" && n >= 512 ? n - 2 : n);
  if (!existsSync(json)) return [];
  return Array.from(
    readText(json).matchAll(/"leafNum": ([0-9]+),[^}]*"pageNumber": "([^"]+)"/g),
    (m): [number, string] => [leaf(Number(m[1])), m[2]]
  );
}

const assv = <V>(alist: readonly [number, V][], key: number): V | null => {
  const e = alist.find(([k]) => k === key);
  return e ? e[1] : null;
};

/**
 * `printed-page`: LEAF's printed page; where archive.org gives none, one
 * more than the leaf before or one less than the leaf after, when that is a
 * number.
 */
function printedPage(info: Info, leaf: number): string {
  const pages = pageNumbers(info);
  const near = (l: number, d: number) => {
    const n = stringToNumber(assv(pages, l) ?? "");
    return n !== null && n + d > 0 ? String(n + d) : null;
  };
  const p = assv(pages, leaf);
  return (p !== null && p !== "" ? p : null) ?? near(leaf + 1, -1) ?? near(leaf - 1, 1) ?? "?";
}

function loadPage(info: Info, leaf: number): Page {
  const path = pagePath(info, leaf);
  if (!existsSync(path)) die(`${path} does not exist: run ${SWETE} box ${info.book} ${leaf} first`);
  return parsePage(readText(path));
}

function pageBox(info: Info, leaf: number, page: Page): Box {
  const h = pageHeader(page, "box");
  if (h && h.length === 4) {
    const ns = h.map((x) => (typeof x === "string" ? stringToNumber(x) : null));
    if (ns.every((n) => n !== null)) return ns as Box;
  }
  return die(
    `${pagePath(info, leaf)} has no \`# box Y0 Y1 X0 X1\` line: run ${SWETE} box ${info.book} ${leaf}`
  );
}

/**
 * `set-header-line`: TEXT with its `# KEY ...` line replaced by LINE, or
 * LINE inserted after the tool-written header (scan and box lines).
 */
function setHeaderLine(text: string, key: string, line: string): string {
  const ls = text.split("\n");
  const isKey = (l: string) => `${l} `.startsWith(`# ${key} `);
  if (ls.some(isKey)) return ls.map((l) => (isKey(l) ? line : l)).join("\n");
  let k = 0;
  while (k < ls.length && (/^# *[a-z0-9]+ leaf [0-9]/.test(ls[k]) || ls[k].startsWith("# box ")))
    k++;
  return [...ls.slice(0, k), line, ...ls.slice(k)].join("\n");
}

/** `main-lines`: main-text lines of the fresh OCR (reading B), else archive.org's (A). */
function mainLines(info: Info, leaf: number, box: Box): OcrLine[] {
  const b = hocrOf(info, leaf, "tess.hocr");
  const a = hocrOf(info, leaf, "ia.hocr");
  if (b !== null) return mainTextLines(b, box);
  if (a !== null) return mainTextLines(a, box);
  return die(`no OCR for leaf ${leaf}: ${fetchHint(info, leaf)}`);
}

// ---- ffmpeg ------------------------------------------------------------------

function ffmpeg(...args: string[]): void {
  const r = spawnSync("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", ...args], {
    encoding: "utf8",
  });
  if (r.stdout) out.push(r.stdout);
  if (r.stderr) err.push(r.stderr);
  if (r.status !== 0) die(`ffmpeg failed (${args.join(" ")}): run ${FETCH} doctor`);
}

const cropFilter = (x0: number, y0: number, x1: number, y1: number, scale: number) =>
  `crop=${x1 - x0}:${y1 - y0}:${x0}:${y0},scale=iw*${scale}:ih*${scale}:flags=lanczos`;

const quotient = (a: number, b: number) => Math.trunc(a / b);

function listDir(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

function deletePrefixed(dir: string, prefix: string): void {
  for (const f of listDir(dir)) if (f.startsWith(prefix)) unlinkSync(`${dir}/${f}`);
}

// ---- box, strips, zoom -------------------------------------------------------

function cmdBox(book: string, leafS: string, coords: string[]): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  const img = needFile(scanFile(info, leaf, "jpg"), info, leaf);
  const path = pagePath(info, leaf);
  const [w, h] = pageSize(info, leaf);
  mkdirP(pageDir(info));
  if (!existsSync(path)) {
    writeFile(
      path,
      `# ${info.scan} leaf ${pad(leaf, 4)} (printed page ${printedPage(info, leaf)})\n`
    );
    say(`created ${path}`);
  }
  const page = parsePage(readText(path));
  let box: Box;
  if (coords.length === 4) {
    box = coords.map(
      (s) => stringToNumber(s) ?? die("box values must be numbers: Y0 Y1 X0 X1")
    ) as Box;
  } else if (coords.length === 0) {
    box =
      pageHeader(page, "box") === null
        ? (suggestBox(hocrOf(info, leaf, "tess.hocr") ?? [], w, h) ??
          die(
            `found no main text on leaf ${leaf}: give the box by hand, Y0 Y1 X0 X1 in page pixels (${w}x${h})`
          ))
        : pageBox(info, leaf, page);
  } else {
    die("box takes BOOK LEAF, optionally followed by all four of Y0 Y1 X0 X1");
  }
  const [y0, y1, x0, x1] = box;
  writeFile(path, setHeaderLine(readText(path), "box", `# box ${y0} ${y1} ${x0} ${x1}`));
  const preview = `${workDir(info, leaf)}/box.png`;
  ffmpeg(
    "-i",
    img,
    "-vf",
    `drawbox=x=${x0}:y=${y0}:w=${x1 - x0}:h=${y1 - y0}:color=red@0.8:t=5,scale=1000:-1`,
    preview
  );
  say(`box ${y0} ${y1} ${x0} ${x1} (y0 y1 x0 x1, page ${w}x${h}) in ${path}`);
  say(`preview: ${preview}`);
  say("Check the red box: all main-text lines inside; running head, margin numbers/sigla and the");
  say(`apparatus outside. To change it: ${SWETE} box ${book} ${leaf} Y0 Y1 X0 X1`);
  say(`Main-text lines the OCR finds in it: ${mainLines(info, leaf, box).length}`);
}

function cmdStrips(book: string, leafS: string): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  const lines = writeStrips(info, leaf, workDir(info, leaf));
  say(`${lines} main-text lines found by OCR. Line numbers are the OCR's; the image is the truth:`);
  say(
    "a line the OCR missed still shows in the strips (they overlap), so read every line you see."
  );
}

/** `write-strips`: the leaf's box cut into 5-line strips in DIR; the number of OCR lines. */
function writeStrips(info: Info, leaf: number, dir: string): number {
  const book = info.book;
  const img = needFile(scanFile(info, leaf, "jpg"), info, leaf);
  const page = loadPage(info, leaf);
  const box = pageBox(info, leaf, page);
  const lines = mainLines(info, leaf, box);
  deletePrefixed(dir, "strip-");
  const [Y0, Y1, X0, X1] = box;
  const groups: OcrLine[][] = [];
  for (let i = 0; i < lines.length; i += 5) groups.push(lines.slice(i, i + 5));
  const n = groups.length;
  if (n === 0) {
    die(`the OCR finds no main-text lines in the box: check it with ${SWETE} box ${book} ${leaf}`);
  }
  // Strip k runs from the gap above its first line to the gap below its
  // last, plus a margin, so consecutive strips overlap and miss nothing.
  groups.forEach((g, k) => {
    const top = k === 0 ? Y0 : quotient(groups[k - 1][groups[k - 1].length - 1][1] + g[0][0], 2);
    const bot = k === n - 1 ? Y1 : quotient(g[g.length - 1][1] + groups[k + 1][0][0], 2);
    const file = `${dir}/strip-${pad(k + 1, 2)}.png`;
    ffmpeg(
      "-i",
      img,
      "-vf",
      cropFilter(Math.max(0, X0 - 10), Math.max(0, top - 25), X1 + 10, bot + 25, 1),
      file
    );
    say(`${file}  lines ${1 + 5 * k}-${5 * k + g.length}`);
  });
  return lines.length;
}

function cmdZoom(book: string, leafS: string, args: string[]): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  const img = needFile(scanFile(info, leaf, "jpg"), info, leaf);
  const dir = workDir(info, leaf);
  const nums = args.map(
    (s) => stringToNumber(s) ?? die("zoom arguments must be numbers (see --help)")
  );
  if (nums.length >= 1 && nums.length <= 2) {
    const [line, ...rest] = nums;
    const page = loadPage(info, leaf);
    const box = pageBox(info, leaf, page);
    const lines = mainLines(info, leaf, box);
    const scale = rest.length ? rest[0] : 2;
    // LINE is the page file's printed line once it has text, mapped to the
    // OCR line its words align to; before that, the OCR's own line.
    let k: number;
    if (page.lines.length === 0) {
      k = line - 1;
    } else {
      if (!page.lines.some(([n]) => n === line))
        die(`${pagePath(info, leaf)} has no printed line ${line}`);
      k =
        ocrLineOf(pageTokens(page), ocrTokens(lines), line) ??
        die(`page line ${line} matches no OCR line: use the rectangle form X0 Y0 X1 Y1 instead`);
    }
    if (!(-1 < k && k < lines.length)) {
      die(
        `line ${line}: the OCR finds ${lines.length} main-text lines; use the rectangle form X0 Y0 X1 Y1 instead`
      );
    }
    const [y0, y1] = lines[k];
    const [, , X0, X1] = box;
    const third = quotient(X1 - X0, 3);
    const file = `${dir}/line-${pad(line, 2)}.png`;
    // equal widths (vstack needs them), overlapping by 80 px
    const piece = (p: number) => {
      const x = Math.max(0, X0 + p * third - 40);
      return `[0]${cropFilter(x, Math.max(0, y0 - 40), x + third + 80, y1 + 25, scale)}[p${p}]`;
    };
    ffmpeg(
      "-i",
      img,
      "-filter_complex",
      `${piece(0)};${piece(1)};${piece(2)};[p0][p1][p2]vstack=inputs=3`,
      file
    );
    const pl = page.lines.find(([n]) => n === line);
    say(
      `${file}  (${pl ? `page line ${line} = OCR line ${k + 1}: ${pl[1]}` : `OCR line ${line} (the page file has no text yet)`} in three overlapping pieces, ${scale}x)`
    );
  } else if (nums.length >= 4) {
    const [w, h] = pageSize(info, leaf);
    // Clip to the page, so a rectangle that runs off the edge still crops.
    const x0 = Math.max(0, nums[0]);
    const y0 = Math.max(0, nums[1]);
    const x1 = Math.min(w, nums[2]);
    const y1 = Math.min(h, nums[3]);
    // Named after the rectangle as given: in Guile the name is bound in the same `let` as the clipped values.
    const file = `${dir}/zoom-${nums[0]}-${nums[1]}.png`;
    if (!(x0 < x1 && y0 < y1)) {
      die(
        `the rectangle ${x0} ${y0} ${x1} ${y1} lies outside the page (${w}x${h}): give X0 Y0 X1 Y1 within it`
      );
    }
    ffmpeg("-i", img, "-vf", cropFilter(x0, y0, x1, y1, nums.length > 4 ? nums[4] : 3), file);
    say(file);
  } else {
    die("zoom takes BOOK LEAF LINE [SCALE] or BOOK LEAF X0 Y0 X1 Y1 [SCALE]");
  }
}

// ---- collate, decide, done ---------------------------------------------------

const DECISIONS_HEADER =
  "book\tscan\tleaf\tline\treading_a\treading_b\treading_c_first\tchosen\tbasis";

function rowBasis(r: CollateRow): string {
  if (r.basis !== null) return r.basis;
  const desc = {
    H1: "breathing on a capital (OCR misreads rough/smooth)",
    H2: "accent before an enclitic",
    H3: "acute or grave before a capitalized word",
  };
  const open = ["OPEN", "DIA", "DROP"];
  return `TODO zoom: ${[
    ...r.hazards.map((h) => desc[h]),
    ...(r.classA === "R0" && r.classB === "R0"
      ? ["no OCR reading at all"]
      : open.includes(r.classA) || open.includes(r.classB)
        ? [`A ${r.classA}, B ${r.classB}`]
        : []),
  ].join("; ")}`;
}

type Row = CollateRow & { decision: number };

/**
 * `collation`: collate the leaf: [rows, decisions, problems], ROWS each with
 * the matched decision index, DECISIONS the sidecar rows after adding the
 * new ones.
 */
function collation(info: Info, leaf: number): [Row[], string[][], string[]] {
  const page = loadPage(info, leaf);
  const box = pageBox(info, leaf, page);
  const a = hocrOf(info, leaf, "ia.hocr");
  const b = hocrOf(info, leaf, "tess.hocr");
  if (a === null || b === null)
    die(`OCR files for leaf ${leaf} are missing: ${fetchHint(info, leaf)}`);
  const aLines = mainTextLines(a, box);
  const bLines = mainTextLines(b, box);
  const toks = pageTokens(page);
  const rows = collate(toks, ocrTokens(aLines), ocrTokens(bLines));
  const old = tsvRows(decisionsPath(info, leaf)).filter((d) => d.length >= 9);
  const cLines = page.lines.length;
  const [matches, slots, orphans] = reconcile(rows, old);
  const outRows: Row[] = rows.map((r, k) => ({ ...r, decision: matches[k] }));
  const fresh = (r: CollateRow) => [
    info.book,
    info.scan,
    String(leaf),
    String(r.line),
    r.a,
    r.b,
    r.c,
    r.c,
    rowBasis(r),
  ];
  // SLOTS holds null for rows still to be created; fill them in.
  const decisions = slots.map((d, i) => d ?? fresh(rows[matches.indexOf(i)]));
  const problems = [
    ...(cLines === bLines.length
      ? []
      : [
          `the page file has ${cLines} lines, the OCR finds ${bLines.length} in the box: a missed or doubled line? (OCR line counts can be off where lines are short)`,
        ]),
    ...outRows.flatMap((r) => {
      const row = decisions[r.decision];
      return row[7] !== r.c
        ? [
            `row #${r.decision + 1} (line ${r.line}): the decision chose ${row[7]} but the page now says ${r.c}: fix one of them`,
          ]
        : [];
    }),
    // A settled row whose chosen word has left its line is open again.
    ...staleRows(decisions, orphans, toks).map((i) => {
      const d = decisions[i];
      return `row #${i + 1} (line ${d[3]}): its reading ${d[7]} is no longer on that line (open until settled again): check the page; if the page is right, ${SWETE} decide ${info.book} ${leaf} ${i + 1}=${d[6]}@${rowsRevision(decisions)} 'image: ...' WORD-ON-THE-PAGE`;
    }),
  ];
  return [outRows, decisions, problems];
}

const isStale = (problem: string) => problem.includes("no longer on that line");

function decisionsText(rows: readonly (readonly string[])[]): string {
  return DECISIONS_HEADER + "\n" + rows.map((r) => r.join("\t") + "\n").join("");
}

function paragraphHints(info: Info, leaf: number, page: Page): string[] {
  return indentHints(mainLines(info, leaf, pageBox(info, leaf, page)), page);
}

/** `make-sheets`: zoom crops for the rows whose decision is TODO, four per sheet: [row number, sheet label]. */
function makeSheets(
  info: Info,
  leaf: number,
  rows: readonly Row[],
  decisions: readonly string[][]
): [number, string][] {
  const img = scanFile(info, leaf, "jpg");
  const dir = workDir(info, leaf);
  const page = loadPage(info, leaf);
  const box = pageBox(info, leaf, page);
  const lines = mainLines(info, leaf, box);
  const todo = rows.filter((r) => isTodo(decisions[r.decision]));
  deletePrefixed(dir, "sheet-");
  const toks = pageTokens(page);
  const oToks = ocrTokens(lines);
  const lineOf = new Map<number, number | null>();
  const ocrLine = (n: number) => {
    if (!lineOf.has(n)) lineOf.set(n, ocrLineOf(toks, oToks, n));
    return lineOf.get(n) ?? null;
  };
  // Word box (with the next word for an enclitic), else the whole line. A
  // word whose middle lies off the OCR line the page line aligns to was
  // aligned across a drifted line break: crop the whole line instead.
  const rect = (r: Row): [number, number, number, number] | null => {
    const k = ocrLine(r.line);
    const l = k === null ? null : lines[k];
    const onLine = (w: Word) =>
      l === null || (l[0] <= (w[1] + w[3]) / 2 && (w[1] + w[3]) / 2 <= l[1]);
    const w = r.word;
    const nw = r.nextWord ?? w;
    if (w && nw && onLine(w) && onLine(nw)) return [w[0], w[1], nw[2], Math.max(w[3], nw[3])];
    return l === null ? null : [box[2], l[0], box[3], l[1]];
  };
  const half = (x0: number, x1: number) => Math.max(260, 60 + quotient(x1 - x0, 2));
  // Rows with no crop are left out up front, so ffmpeg labels [c0]..[cN-1]
  // stay contiguous and each "#i" matches its place on the sheet.
  let rs = todo.filter((r) => rect(r) !== null);
  let k = 1;
  const acc: [number, string][] = [];
  while (rs.length) {
    const group = rs.slice(0, 4);
    const file = `${dir}/sheet-${pad(k, 2)}.png`;
    const parts = group.flatMap((r, i) => {
      const rc = rect(r);
      if (!rc) return [];
      const [x0, y0, x1, y1] = rc;
      const cx = quotient(x0 + x1, 2);
      const hf = half(x0, x1);
      const cx0 = Math.max(0, cx - hf);
      const cy0 = Math.max(0, y0 - 45);
      return [
        `[0]crop=${2 * hf}:${y1 - y0 + 75}:${cx0}:${cy0},drawbox=x=${x0 - cx0}:y=${y1 - cy0 + 6}:w=${x1 - x0}:h=3:color=red@0.7:t=fill,scale=iw*3:ih*3:flags=lanczos,pad=${3 * 2 * hf}:ih+24:0:12:white[c${i}]`,
      ];
    });
    if (parts.length === 0) {
      rs = rs.slice(group.length);
      continue;
    }
    const n = parts.length;
    // vstack needs equal widths: pad all to the widest.
    const width =
      6 *
      Math.max(
        ...group.map((r) => {
          const rc = rect(r);
          return rc ? half(rc[0], rc[2]) : 0;
        })
      );
    const padded = parts.map((p) => p.replace(/pad=[0-9]+:/g, `pad=${width}:`));
    const labels = padded.map((_, i) => `[c${i}]`);
    ffmpeg(
      "-i",
      img,
      "-filter_complex",
      padded.join(";") + (n === 1 ? ";[c0]null" : `;${labels.join("")}vstack=inputs=${n}`),
      file
    );
    group.forEach((r, i) => {
      if (rect(r)) acc.push([r.decision + 1, `sheet-${pad(k, 2)}.png #${i + 1}`]);
    });
    rs = rs.slice(group.length);
    k++;
  }
  return acc;
}

function cmdCollate(book: string, leafS: string): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  const page = loadPage(info, leaf);
  const [rows, decisions, problems] = collation(info, leaf);
  if (writeFile(decisionsPath(info, leaf), decisionsText(decisions)))
    say(`wrote ${decisionsPath(info, leaf)}`);
  const sheets = makeSheets(info, leaf, rows, decisions);
  const todo = rows.filter((r) => isTodo(decisions[r.decision]));
  // Every TODO decision belongs to a current row (reconcile drops stale
  // ones); with the settled rows whose word left its line, this count is
  // the one done checks.
  say(
    `${rows.length} tokens differ or need a check; ${rows.length - todo.length} settled, ${decisions.filter(isTodo).length + problems.filter(isStale).length} open.`
  );
  for (const r of todo) {
    const n = r.decision + 1;
    const sheet = assv(sheets, n);
    say(
      `#${n} L${r.line} ${r.kind} c=${r.c} a=${r.a} b=${r.b}  ${decisions[n - 1][8]}${sheet === null ? "  [no crop: use zoom]" : `  -> ${sheet}`}`
    );
  }
  if (sheets.length)
    say(
      `zoom sheets in ${workDir(info, leaf)} (rows top to bottom; the word is underlined in red)`
    );
  for (const p of [...problems, ...paragraphHints(info, leaf, page)]) say(`NOTE ${p}`);
  const rev = rowsRevision(decisions);
  say(
    `Rows revision ${rev}. Settle each open row: ${SWETE} decide ${book} ${leaf} ROW=WORD,...@${rev} 'image (3x): ...' [CHOSEN] (WORD the row's c=)`
  );
}

const badBasis = (basis: string, extra = "") =>
  basis.startsWith("TODO") ||
  /[\t\n]/.test(extra + basis) ||
  basis.replace(/^[ \t\n\v\f\r]+/, "") === "";

/**
 * ROWS as decide takes it, `3=ἐποίησεν,5=καὶ`: [row, word (NFC)] pairs, or
 * null if a row has no word. A word may end in a comma (`κυρίῳ,,5=καὶ`).
 */
export function parseRowWords(s: string): [number, string][] | null {
  const pairs = s.split(/,(?=[0-9]+(?:=|,|$))/).map((part) => {
    const m = /^([0-9]+)=(.+)$/s.exec(part);
    return m ? ([Number(m[1]), m[2].normalize("NFC")] as [number, string]) : null;
  });
  return pairs.every((x) => x !== null) ? (pairs as [number, string][]) : null;
}

function cmdDecide(
  book: string,
  leafS: string,
  rowsS: string,
  basis: string,
  chosen: string[]
): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  const path = decisionsPath(info, leaf);
  const rows = tsvRows(path);
  const parts = rowsS.split("@");
  if (parts.length !== 2) {
    die(
      `give ROWS with the revision collate printed, e.g. 3=ἐποίησεν,5=καὶ@k3f9: run ${SWETE} collate ${book} ${leaf} to list the rows`
    );
  }
  const [named, rev] = parts;
  const pairs =
    parseRowWords(named) ??
    die(
      `name each row's word as well as its number, ROW=WORD (e.g. 3=ἐποίησεν or 3=ἐποίησεν,5=καὶ@REV), WORD the c= that ${SWETE} collate ${book} ${leaf} prints for the row (or its chosen=), so a renumbered row is never settled by mistake`
    );
  const picks = pairs.map(([p]) => p);
  if (rows.length === 0) die(`${path} has no rows: run ${SWETE} collate ${book} ${leaf} first`);
  if (rev !== rowsRevision(rows)) {
    die(
      `rows were renumbered by the last collate (revision ${rev} is not the current one): list them again with ${SWETE} collate ${book} ${leaf} and use the new numbers and revision`
    );
  }
  if (badBasis(basis)) {
    die(
      "BASIS must say what the image shows (no tabs, not TODO), e.g. 'image (3x): rough breathing'"
    );
  }
  for (const p of picks)
    if (!(1 <= p && p <= rows.length)) die(`row ${p}: ${path} has rows 1-${rows.length}`);
  // The word guard (#69): a row number from an older collate can name
  // another word under a fresh revision (1 Kingdoms leaf 600, #110).
  for (const [p, word] of pairs) {
    const r = rows[p - 1];
    if (word !== r[6].normalize("NFC") && word !== r[7].normalize("NFC")) {
      die(
        `row ${p} (line ${r[3]}) holds ${r[6]}${r[7] === r[6] ? "" : ` (chosen ${r[7]})`}, not ${word}: the rows changed since you read them. Run ${SWETE} collate ${book} ${leaf} again and settle each row by the number, c= word and revision it prints now`
      );
    }
  }
  // row number -> the page file's reading now (reading C)
  let current: [number, string][] = [];
  if (chosen.length === 0) {
    const [crows, decisions] = collation(info, leaf);
    if (rowsRevision(decisions) !== rowsRevision(rows)) {
      die(
        `the page file changed since the last collate: run ${SWETE} collate ${book} ${leaf} and use the new row numbers and revision`
      );
    }
    current = crows.map((r) => [r.decision + 1, r.c]);
  }
  const fresh = rows.map((r, i) =>
    picks.includes(i + 1)
      ? [
          ...r.slice(0, 7),
          chosen.length ? chosen[0].normalize("NFC") : (assv(current, i + 1) ?? r[7]),
          basis,
        ]
      : r
  );
  writeFile(path, decisionsText(fresh));
  for (const p of picks) {
    const r = fresh[p - 1];
    const old = rows[p - 1];
    say(`#${p} L${r[3]} chosen=${r[7]}  ${r[8]}`);
    const gaps = basisGaps(r);
    if (gaps.length)
      say(
        `   NOTE both OCRs read ${r[4]}: the basis does not say what the image shows for the ${gaps.join(" and ")}; decide again with a basis that does`
      );
    if (!(
      isTodo(old) ||
      (old.length === r.length && old.slice(7).join("\t") === r.slice(7).join("\t"))
    )) {
      say(`   replaced the settled decision: chosen=${old[7]}  ${old[8]}`);
    }
  }
  if (chosen.length) {
    const c = chosen[0].normalize("NFC");
    const lines = picks
      .map((p) => Number(fresh[p - 1][3]))
      .filter((l, i, xs) => xs.indexOf(l) === i);
    const toks = pageTokens(loadPage(info, leaf));
    const todo = lines.filter((l) => !toks.some((t) => t[1] === l && t[0] === c));
    if (todo.length === 0) say(`The page already reads ${c} there.`);
    else
      say(
        `Now make line ${todo.join(",")} of ${pagePath(info, leaf)} read ${c} (collate checks they agree).`
      );
  }
}

/** The word as page-tokens has it: markers and witness marks stripped, NFC. */
const flagWord = (w: string) =>
  w
    .replace(/\{[^}]*\}/g, "")
    .replace(/[¶§]/g, "")
    .normalize("NFC");

const isFlagRow = (r: readonly string[]) => r[4] === "-" && r[5] === "-";

/** The index of `flag`'s row (no OCR reading) for LINE and WORD, or -1. */
const flagRowIndex = (rows: readonly (readonly string[])[], line: number, word: string) =>
  rows.findIndex((r) => isFlagRow(r) && r[3] === String(line) && r[6] === word);

function cmdFlag(
  book: string,
  leafS: string,
  lineS: string,
  wordArg: string,
  basis: string,
  replace: boolean
): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  const page = loadPage(info, leaf);
  const line = stringToNumber(lineS) ?? die("LINE must be a number");
  const path = decisionsPath(info, leaf);
  const word = flagWord(wordArg);
  if (!page.lines.some(([n]) => n === line))
    die(`${pagePath(info, leaf)} has no printed line ${line}`);
  const toks = pageTokens(page);
  if (!toks.some((t) => t[1] === line && t[0] === word)) {
    die(
      `line ${line} of ${pagePath(info, leaf)} has no word ${word} (give the word as on the page, with its punctuation; ¶ § and {...} markers may be left out): ${toks
        .filter((t) => t[1] === line)
        .map((t) => t[0])
        .join(" ")}`
    );
  }
  if (badBasis(basis, word)) {
    die(
      "BASIS must say what the image shows (no tabs, not TODO), e.g. 'ambiguous: ink blot over the accent; read acute'"
    );
  }
  const row = [book, info.scan, String(leaf), String(line), "-", "-", word, word, basis];
  const old = tsvRows(path);
  if (replace) {
    // in place, so the rows keep the order collate gives them
    const i = flagRowIndex(old, line, word);
    if (i < 0) die(`${path} has no flag row for line ${line} ${word}: flag it without --replace`);
    writeFile(path, decisionsText(old.map((r, j) => (j === i ? row : r))));
    say(`replaced row #${i + 1} in ${path}: L${line} ${word}  ${basis}\n   was: ${old[i][8]}`);
    return;
  }
  const rows = [...old, row];
  writeFile(path, decisionsText(rows));
  say(`logged row #${rows.length} in ${path}: L${line} ${word}  ${basis}`);
}

/** `unflag`: withdraw `flag`'s row for LINE and WORD (the word need not be on the page now). */
function cmdUnflag(book: string, leafS: string, lineS: string, wordArg: string): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  const line = stringToNumber(lineS) ?? die("LINE must be a number");
  const path = decisionsPath(info, leaf);
  const word = flagWord(wordArg);
  const rows = tsvRows(path);
  const i = flagRowIndex(rows, line, word);
  if (i < 0)
    die(
      `${path} has no flag row for line ${line} ${word}; its flag rows: ${
        rows
          .filter(isFlagRow)
          .map((r) => `${r[3]} ${r[6]}`)
          .join(", ") || "none"
      }`
    );
  writeFile(path, decisionsText(rows.filter((_, j) => j !== i)));
  say(`withdrew row #${i + 1} from ${path}: L${line} ${word}  ${rows[i][8]}`);
}

const isCurrent = (path: string, decisions: readonly (readonly string[])[]) =>
  decisionsText(decisions) === (existsSync(path) ? readText(path) : "");

/**
 * Whether a done leaf's decision file is out of date with its page and OCR
 * (done would refuse it now); false for a pilot leaf or when the OCR is
 * not in the cache.
 */
function staleDone(info: Info, leaf: number, page: Page): boolean {
  // Pilot leaves (another method) keep the pilot's OCR extraction on purpose.
  if (pageHeader(page, "done")?.[1] !== METHOD || pageHeader(page, "box")?.length !== 4)
    return false;
  if (
    !existsSync(scanFile(info, leaf, "ia.hocr")) ||
    !existsSync(scanFile(info, leaf, "tess.hocr"))
  )
    return false;
  return !isCurrent(decisionsPath(info, leaf), collation(info, leaf)[1]);
}

/** `leaf-problems`: everything that keeps one leaf from being done. */
function leafProblems(info: Info, leaf: number): string[] {
  const page = loadPage(info, leaf);
  const own = bookProblems([[leaf, page]], null, null, info.step);
  const [, decisions, problems] = collation(info, leaf);
  const p = decisionsPath(info, leaf);
  const todo = decisions.filter(isTodo).length;
  return [
    ...own.map(([, n, sev, msg]) => `${sev} line ${n}: ${msg}`),
    // Failures the rest of the book shows: this leaf's order after a done
    // leaf before it, and a verse this leaf shares with another page file.
    // Seen as status will see it once this leaf is stamped: a run-on into a
    // done leaf after it is then one row, not a duplicate (1 Esdras leaf 173).
    ...bookProblems(
      presentPages(info).map(([l, pg]): LeafPage =>
        l === leaf
          ? [l, parsePage(setHeaderLine(readText(pagePath(info, l)), "done", "# done"))]
          : [l, pg]
      ),
      info.first,
      info.last,
      info.step
    ).flatMap(([l, n, sev, msg]) =>
      sev === "fail" &&
      (msg.includes("already at leaf")
        ? (l === leaf) !== msg.includes(`already at leaf ${leaf} line`)
        : l === leaf && !own.some((o) => o[1] === n && o[3] === msg))
        ? [`fail: leaf ${l} line ${n}: ${msg}`]
        : []
    ),
    // The same reconciliation collate writes: done never disagrees with it.
    ...(isCurrent(p, decisions)
      ? []
      : [
          `fail: ${p} is out of date with the page and OCR: run ${SWETE} collate ${info.book} ${leaf}`,
        ]),
    ...(todo === 0
      ? []
      : [`fail: ${todo} decision rows still TODO: settle them (collate lists them)`]),
    ...problems.map((q) => (q.includes("chose") || isStale(q) ? "fail: " : "note: ") + q),
  ];
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}`;
}

function cmdDone(book: string, leafS: string): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  const problems = leafProblems(info, leaf);
  const fails = problems.filter((p) => !p.startsWith("note"));
  for (const p of problems) say(p);
  if (fails.length) die(`leaf ${leaf} is not done: fix the lines above and rerun`);
  const path = pagePath(info, leaf);
  writeFile(path, setHeaderLine(readText(path), "done", `# done ${today()} ${METHOD}`));
  say(`${path} stamped done. Next: ${SWETE} status ${book}`);
}

// ---- audit -------------------------------------------------------------------
// The standing audit (gsb-transcribe skill, "Standing audit"). A packet is a
// folder outside the repository holding only a leaf's strips and a README:
// the reader or checker given it never sees the page file, the decisions or
// the repository. What they write there is sealed (SHA-256, read-only) the
// first time it is compared, so it cannot be changed to agree afterwards.

const auditDir = () => `${cacheDir()}/audit`;
const keyPath = (id: string) => `${auditDir()}/keys/${id}.tsv`;

const BLIND_README = `Read the images strip-01.png, strip-02.png, ... in this folder: overlapping
strips, top to bottom, of one page of a printed Greek book. Write the main text
to reading.txt in this folder.

- One printed line per line, in order. The strips overlap: write each line once.
- Every letter, breathing, accent, iota subscript and punctuation mark exactly
  as printed, misprints included. Unicode NFC; the raised point is · (U+00B7).
  Keep a hyphen at a line end.
- Leave out the small raised verse numbers, the margins, the running head and
  the notes below the text.
- Where the print is unclear, write your best reading.
- Read only these images. Do not open any other file or look the text up
  anywhere: this reading must be independent.

When reading.txt is written, run \`shasum -a 256 reading.txt\` in this folder
and end your reply with the line it prints.
`;

const SEED_README = `check.txt is a transcription of the page in the images strip-01.png,
strip-02.png, ... (overlapping strips, top to bottom). It has errors. Compare it
with the images word by word, letters, breathings, accents and punctuation, and
write every word you find wrong to found.txt in this folder, one per line:

LINE WORD

LINE is the line number in check.txt (counting from 1) and WORD the word
exactly as check.txt has it. Ignore the {...} and ¶ marks (verse and paragraph
marks). Read only these images and check.txt; do not look the text up anywhere.

When found.txt is written, run \`shasum -a 256 found.txt\` in this folder and
end your reply with the line it prints.
`;

/** A new packet folder for BOOK LEAF with the leaf's strips: [id, dir]. */
function newPacket(info: Info, leaf: number, readme: string): [string, string] {
  const id = randomBytes(4).toString("hex");
  const dir = `${auditDir()}/${id}`;
  mkdirP(dir);
  writeStrips(info, leaf, dir);
  writeFileSync(`${dir}/README.txt`, readme);
  return [id, dir];
}

/**
 * Seal FILE in DIR the first time (its SHA-256 in FILE.sha256, both
 * read-only); die if it changed since, or if it is not what the reader
 * reported (REPORTED, its SHA-256), so nobody changed it in between.
 */
function seal(dir: string, file: string, reported: string | undefined): string {
  const path = `${dir}/${file}`;
  if (!existsSync(path)) die(`${path} does not exist yet: the reader writes it first`);
  const hash = createHash("sha256").update(readFileSync(path)).digest("hex");
  if (reported !== undefined && reported.toLowerCase() !== hash) {
    die(
      `${path} has sha256 ${hash}, not the ${reported} the reader reported: it changed after the reader wrote it; the audit is void, start a new packet`
    );
  }
  const sealPath = `${path}.sha256`;
  if (existsSync(sealPath)) {
    const was = readText(sealPath).split(/\s/)[0];
    if (was !== hash)
      die(`${path} changed after it was sealed (${was}): the audit is void, start a new packet`);
  } else {
    writeFileSync(sealPath, `${hash}  ${file}  sealed ${new Date().toISOString()}\n`);
    chmodSync(path, 0o444);
    chmodSync(sealPath, 0o444);
  }
  return hash;
}

const minutes = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 60000);

function cmdAuditBlind(book: string, leafS: string): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  const [, dir] = newPacket(info, leaf, BLIND_README);
  say(`blind packet: ${dir}`);
  say(
    `Give a fresh reader only this folder (no repository path, no decisions): "Follow ${dir}/README.txt."`
  );
  say(`Then: ${SWETE} audit compare ${book} ${leaf} ${dir}`);
}

/** What to say when the reader's own hash was not given. */
const unproven = (file: string, cmd: string) =>
  `NOTE no hash given: nothing shows ${file} is what the reader wrote. Run ${SWETE} audit ${cmd} again with the sha256 line the reader ended its reply with.`;

function cmdAuditCompare(book: string, leafS: string, dir: string, reported?: string): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  const hash = seal(dir, "reading.txt", reported);
  const page = loadPage(info, leaf);
  const reading = parsePage(readText(`${dir}/reading.txt`));
  const diffs = compareReadings(page, reading);
  const words = pageTokens(page).length;
  const made = statSync(`${dir}/README.txt`).mtime;
  const read = statSync(`${dir}/reading.txt`).mtime;
  say(
    `reading.txt sha256 ${hash} (sealed, read-only${reported ? "; the hash the reader reported" : ""})`
  );
  if (!reported) say(unproven("reading.txt", `compare ${book} ${leaf} ${dir} SHA256`));
  say(
    `packet made ${made.toISOString()}, reading written ${read.toISOString()} (${minutes(made, read)} min later)`
  );
  say(`${words} words on the page, ${diffs.length} places where the blind reading differs:`);
  for (const [n, p, r] of diffs)
    say(`  line ${n}: page ${p || "(nothing)"} | reader ${r || "(nothing)"}`);
  if (diffs.length === 0)
    say(
      "WARNING the blind reading matches the page file word for word: independence is not shown (a blind reading of a whole page normally differs in a few marks). Check that the reader saw only the packet."
    );
  say(
    `Zoom each place (${SWETE} zoom ${book} ${leaf} LINE 6); a page error is fixed with collate/decide; report the hash, counts and page errors in the audit issue.`
  );
}

function cmdAuditSeed(book: string, leafS: string, countS: string | undefined): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  const count = countS === undefined ? 15 : (stringToNumber(countS) ?? die("N must be a number"));
  const page = loadPage(info, leaf);
  const [id, dir] = newPacket(info, leaf, SEED_README);
  const seed = randomBytes(4).readUInt32LE();
  const [lines, key] = seedErrors(page.lines, count, seed);
  writeFileSync(`${dir}/check.txt`, lines.map(([, t]) => t + "\n").join(""));
  mkdirP(`${auditDir()}/keys`);
  writeFileSync(
    keyPath(id),
    `line\tseeded\toriginal\n${key.map((k) => k.join("\t") + "\n").join("")}`
  );
  say(`seeded ${key.length} errors (seed ${seed}); packet: ${dir}`);
  say(`the key is kept apart, in ${keyPath(id)}: do not show it to the checker`);
  say(`Give a fresh checker only this folder: "Follow ${dir}/README.txt."`);
  say(`Then: ${SWETE} audit score ${book} ${leaf} ${dir}`);
}

function cmdAuditScore(book: string, leafS: string, dir: string, reported?: string): void {
  bookInfo(book);
  leafNumber(leafS);
  const id = dir.replace(/\/+$/, "").split("/").pop() ?? "";
  if (!existsSync(keyPath(id))) die(`no key ${keyPath(id)}: is ${dir} a packet from audit seed?`);
  const hash = seal(dir, "found.txt", reported);
  const key = tsvRows(keyPath(id)).map(([n, s, o]): Seed => [Number(n), s, o]);
  const found = readText(`${dir}/found.txt`)
    .split("\n")
    .map((l) => /^\s*([0-9]+)\s+(\S+)/.exec(l))
    .flatMap((m): [number, string][] => (m ? [[Number(m[1]), m[2].normalize("NFC")]] : []));
  const { hits, missed, other } = scoreSeeds(key, found);
  say(
    `found.txt sha256 ${hash} (sealed, read-only${reported ? "; the hash the checker reported" : ""})`
  );
  if (!reported) say(unproven("found.txt", `score ${book} ${leafS} ${dir} SHA256`));
  say(
    `detected ${hits.length} of ${key.length} seeded errors (${key.length ? Math.round((100 * hits.length) / key.length) : 0}%)`
  );
  for (const [n, s, o] of missed) say(`  missed line ${n}: ${s} (page has ${o})`);
  for (const [n, w] of other)
    say(`  not seeded, line ${n}: ${w}: check it against the image; it may be a real page error`);
}

function cmdAuditLint(book: string, leafS: string | undefined): void {
  const info = bookInfo(book);
  const leaves = leafS === undefined ? presentPages(info).map(([l]) => l) : [leafNumber(leafS)];
  let n = 0;
  for (const leaf of leaves) {
    tsvRows(decisionsPath(info, leaf)).forEach((d, i) => {
      const gaps = d.length >= 9 ? basisGaps(d) : [];
      if (!gaps.length) return;
      n++;
      say(
        `${leafName(info, leaf)} #${i + 1} L${d[3]} OCR ${d[4]} -> ${d[7]}: basis names no ${gaps.join(" or ")}: ${d[8]}`
      );
    });
  }
  say(`${n} rows whose basis does not name the change they record`);
}

// ---- status, merge -----------------------------------------------------------

/** `present-pages`: (leaf . page) for every page file of the book, by leaf. */
function presentPages(info: Info): LeafPage[] {
  const dir = pageDir(info);
  if (!existsSync(dir)) return [];
  const names = listDir(dir).sort((a, b) => (stringLess(a, b) ? -1 : stringLess(b, a) ? 1 : 0));
  return names.flatMap((f): LeafPage[] => {
    const m = /^v[0-9]+-([0-9]+)\.txt$/.exec(f);
    if (!m) return [];
    const leaf = Number(m[1]);
    return [[leaf, parsePage(readText(pagePath(info, leaf)))]];
  });
}

function cmdStatus(book: string, range: string[]): void {
  const info = bookInfo(book);
  const pages = presentPages(info);
  const step = info.step;
  const firstLeaf = range.length === 2 ? leafNumber(range[0]) : (info.first as number);
  const lastLeaf =
    range.length === 2
      ? leafNumber(range[1])
      : (info.last ?? pages.reduce((a, [l]) => Math.max(a, l), firstLeaf));
  const problems = bookProblems(pages, info.first, info.last, step);
  const counts = new Map<string, number>();
  const numbers = pageNumbers(info);
  say(
    `${book}: leaves ${firstLeaf}-${lastLeaf}${step === 1 ? "" : ` every ${step}`} (${info.scan})`
  );
  for (let leaf = firstLeaf; leaf <= lastLeaf; leaf += step) {
    const page = assv(pages, leaf);
    const mine = problems.filter((p) => p[0] === leaf);
    const todo = tsvRows(decisionsPath(info, leaf)).filter(isTodo).length;
    const stale = page !== null && staleDone(info, leaf, page);
    const fail =
      mine.some((p) => p[2] === "fail") ||
      stale ||
      (page !== null && pageHeader(page, "done") !== null && todo > 0);
    const state =
      page === null
        ? "missing"
        : fail
          ? "FAIL"
          : pageHeader(page, "done") !== null
            ? "done"
            : "wip";
    counts.set(state, (counts.get(state) ?? 0) + 1);
    // Scheme truth: an empty printed page "" still counts; only #f falls through.
    const scan = page && pageHeader(page, "scan");
    const printed = (scan ? (scan[2] as string | null) : null) ?? assv(numbers, leaf) ?? "?";
    say(
      `${leafName(info, leaf)}  p.${padRight(printed, 4)} ${padRight(state, 7)}${todo > 0 ? `  ${todo} TODO decisions` : ""}`
    );
    if (stale)
      say(
        `    fail: ${decisionsPath(info, leaf)} is out of date with the page and OCR: run ${SWETE} collate ${book} ${leaf}, settle any open rows, then ${SWETE} done ${book} ${leaf}`
      );
    for (const [, n, sev, msg] of mine) say(`    ${sev} line ${n}: ${msg}`);
  }
  say(["done", "wip", "FAIL", "missing"].map((s) => `${counts.get(s) ?? 0} ${s}`).join(", "));
  throw new Exit((counts.get("FAIL") ?? 0) > 0 ? 1 : 0);
}

/** `leaves-text`: 33,34,35 -> 33-35; with a STEP other than 1 (Daniel's alternate leaves) a plain list. */
function leavesText(leaves: readonly number[], step: number): string {
  if (step !== 1) return leaves.join(",");
  const runs: number[][] = [];
  for (const l of leaves) {
    const run = runs[runs.length - 1];
    if (run && l === run[run.length - 1] + step) run.push(l);
    else runs.push([l]);
  }
  return runs.map((r) => (r.length === 1 ? String(r[0]) : `${r[0]}-${r[r.length - 1]}`)).join(",");
}

function nnOf(book: string): string {
  for (const r of tsvRows("data/books.tsv")) {
    if (r.length < 2) throw new Error(`second: wrong type argument: ${r.join("\t")}`);
    if (r[1] === book) return r[0];
  }
  return die(`book '${book}' is not in data/books.tsv`);
}

/** `versification`: BOOK's rows of versification.tsv as (chapter from to english-chapter english-first). */
function versification(book: string): Range[] {
  return tsvRows(`${ROOT}/versification.tsv`).flatMap((row): Range[] => {
    if (row.length < 4) die(`${ROOT}/versification.tsv: a row needs 4 columns: ${row.join(" ")}`);
    if (row[0] !== book) return [];
    const range = parseVersificationRow(row);
    return range
      ? [range]
      : die(
          `${ROOT}/versification.tsv: bad row ${row.join(" ")} (FROM and TO are c:v in one chapter or lettered section, ENGLISH is c:v, or c:va for our lettered verses)`
        );
  });
}

function cmdMerge(): void {
  let decisions: string[][] = [];
  let prov: string[][] = [];
  for (const info of books()) {
    const book = info.book;
    const step = info.step;
    const pages = presentPages(info);
    // The leading run of done pages from the book's first leaf.
    const run: LeafPage[] = [];
    let want = info.first;
    for (const p of pages) {
      if (p[0] === want && pageHeader(p[1], "done") !== null) {
        run.push(p);
        want = (want as number) + step;
      } else break;
    }
    if (pages.length && run.length < pages.length) {
      say(
        `${book}: table stops before leaf ${(run.length === 0 ? (info.first as number) - step : run[run.length - 1][0]) + step} (missing or not done); ${pages.length - run.length} later page files left out`
      );
    }
    const [printed, problems] = bookVerses(run);
    const rows = englishNumbering(printed, versification(book));
    if (problems.length) {
      const [l, n, , msg] = problems[0];
      die(`${book}: leaf ${l} line ${n}: ${msg}\n  fix the page, then rerun merge`);
    }
    const keys = new Set(rows.map((r) => JSON.stringify([r[0], r[1]])));
    if (keys.size !== rows.length) {
      die(
        `${book}: two rows share a reference after applying ${ROOT}/versification.tsv: check its rows for ${book}`
      );
    }
    if (run.length) {
      const file = `${ROOT}/${nnOf(book)}-${book}.tsv`;
      if (
        writeFile(
          file,
          "chapter\tverse\ttext\n" + rows.map((r) => `${r[0]}\t${r[1]}\t${r[2]}\n`).join("")
        )
      ) {
        say(`wrote ${file}`);
      }
    }
    decisions = [...decisions, ...run.flatMap((p) => tsvRows(decisionsPath(info, p[0])))];
    prov = [...prov, ...provenance(info, run)];
  }
  if (writeFile(`${ROOT}/decisions.tsv`, decisionsText(decisions)))
    say(`wrote ${ROOT}/decisions.tsv`);
  if (
    writeFile(
      `${ROOT}/provenance.tsv`,
      "book\tchapter\tscan\tleaves\tprinted_pages\tdate\tmethod\n" +
        prov.map((r) => r.join("\t") + "\n").join("")
    )
  ) {
    say(`wrote ${ROOT}/provenance.tsv`);
  }
}

/** `provenance`: rows (book chapter scan leaves pages dates methods) per Swete chapter. */
function provenance(info: Info, run: readonly LeafPage[]): string[][] {
  // (chapter . leaf) for each chapter with text on each page.
  const byChapter: [string | number, number][] = [];
  let ch: string | number | null = null;
  for (const [leaf, page] of run) {
    const starts = page.lines.flatMap(([, l]) =>
      lineItems(l).flatMap((it) => (typeof it !== "string" && it.k === "chapter" ? [it.n] : []))
    );
    const textFirst = page.lines.length > 0 && !page.lines[0][1].startsWith("{C");
    const chs = [...(ch !== null && textFirst ? [ch] : []), ...starts];
    if (starts.length) ch = starts[starts.length - 1];
    for (const c of chs) byChapter.push([c, leaf]);
  }
  const uniq = <T>(xs: T[]) => xs.filter((x, i) => xs.indexOf(x) === i);
  const chapters = uniq(byChapter.map((p) => p[0]));
  return chapters.map((c) => {
    const leaves = uniq(byChapter.filter((p) => p[0] === c).map((p) => p[1]));
    const pages = leaves.map((l) => assv(run, l) as Page);
    const field = (k: 0 | 1) =>
      uniq(
        pages.flatMap((p) => {
          const d = pageHeader(p, "done");
          return d && d.length >= 2 ? [String(d[k])] : [];
        })
      ).join(",");
    const ns = pages.map((p) => {
      const scan = pageHeader(p, "scan");
      const printed = scan ? (scan[2] as string | null) : null;
      return printed === null ? null : stringToNumber(printed);
    });
    return [
      info.book,
      String(c),
      info.scan,
      leavesText(leaves, info.step),
      ns.every((n) => n !== null) ? leavesText(ns as number[], info.step) : "?",
      field(0),
      field(1),
    ];
  });
}

// ---- apparatus (#218) ----------------------------------------------------------
// Swete's notes at the foot of each leaf, one file per leaf beside the page
// files: apparatus/<book>/vN-LLLL.txt and its .decisions.tsv. Format and
// method in data/sources/swete/README.md ("The apparatus").

const APPARATUS_METHOD = "swete-apparatus-1";
const APPARATUS_DECISIONS_HEADER = "book\tscan\tleaf\tline\ttext\tbasis";
const apparatusDir = (info: Info) => `${ROOT}/apparatus/${info.book}`;
const apparatusPath = (info: Info, leaf: number) =>
  `${apparatusDir(info)}/${leafName(info, leaf)}.txt`;
const apparatusDecisionsPath = (info: Info, leaf: number) =>
  `${apparatusDir(info)}/${leafName(info, leaf)}.decisions.tsv`;
const apparatusOcrPath = (info: Info, leaf: number) =>
  `${cacheDir()}/${info.scan}/work/${info.book}-${pad(leaf, 4)}/apparatus.ocr.txt`;

function loadApparatus(info: Info, leaf: number): ApparatusFile {
  const path = apparatusPath(info, leaf);
  if (!existsSync(path))
    die(`${path} does not exist: run ${SWETE} apparatus ocr ${info.book} ${leaf} first`);
  return parseApparatus(readText(path), { lowerSigla: lowerSigla(info.book) });
}

/**
 * The suggested band: the OCR lines below the main text of every book on
 * the leaf (a leaf shared by two books has both page files), measured as in
 * `apparatusBand`.
 */
function suggestBand(info: Info, leaf: number): Box {
  const mains = books()
    .filter(
      (b) =>
        b.scan === info.scan &&
        b.first !== null &&
        b.last !== null &&
        b.first <= leaf &&
        leaf <= b.last &&
        existsSync(pagePath(b, leaf))
    )
    .map((b) => pageBox(b, leaf, loadPage(b, leaf)));
  return (
    apparatusBand(hocrOf(info, leaf, "tess.hocr") ?? [], [
      pageBox(info, leaf, loadPage(info, leaf)),
      ...mains,
    ]) ??
    die(
      `the OCR finds no lines below the main text: give the band by hand, Y0 Y1 X0 X1 in page pixels`
    )
  );
}

/** Books other than INFO's whose leaves include LEAF (a leaf two books share). */
function sharers(info: Info, leaf: number): string[] {
  return books()
    .filter(
      (b) =>
        b.book !== info.book &&
        b.scan === info.scan &&
        b.first !== null &&
        b.last !== null &&
        b.first <= leaf &&
        leaf <= b.last &&
        (leaf - b.first) % b.step === 0
    )
    .map((b) => b.book);
}

function cmdApparatusOcr(book: string, leafS: string, coords: string[]): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  const img = needFile(scanFile(info, leaf, "jpg"), info, leaf);
  const path = apparatusPath(info, leaf);
  if (coords.length !== 0 && coords.length !== 4)
    die("apparatus ocr takes BOOK LEAF, optionally followed by all four of Y0 Y1 X0 X1");
  mkdirP(apparatusDir(info));
  if (!existsSync(path)) {
    writeFile(
      path,
      `# ${info.scan} leaf ${pad(leaf, 4)} (printed page ${printedPage(info, leaf)})\n`
    );
    say(`created ${path}`);
  }
  const box: Box =
    coords.length === 4
      ? (coords.map(
          (s) => stringToNumber(s) ?? die("box values must be numbers: Y0 Y1 X0 X1")
        ) as Box)
      : ((loadApparatus(info, leaf).box as Box | null) ?? suggestBand(info, leaf));
  const [y0, y1, x0, x1] = box;
  writeFile(path, setHeaderLine(readText(path), "box", `# box ${y0} ${y1} ${x0} ${x1}`));
  const dir = workDir(info, leaf);
  ffmpeg(
    "-i",
    img,
    "-vf",
    `drawbox=x=${x0}:y=${y0}:w=${x1 - x0}:h=${y1 - y0}:color=red@0.8:t=5,scale=1000:-1`,
    `${dir}/apparatus-box.png`
  );
  // Strips of about three lines at full size, overlapping, for reading.
  deletePrefixed(dir, "apparatus-strip-");
  const step = 150;
  for (let top = y0, k = 1; top < y1; top += step, k++) {
    const file = `${dir}/apparatus-strip-${pad(k, 2)}.png`;
    ffmpeg(
      "-i",
      img,
      "-vf",
      cropFilter(x0, Math.max(0, top - 20), x1, Math.min(y1, top + step + 20), 1),
      file
    );
    // Its place on the page, for zoom (page pixels; the strip is at 1x).
    say(`${file}  (x ${x0}-${x1}, y ${Math.max(0, top - 20)}-${Math.min(y1, top + step + 20)})`);
  }
  // Tesseract grc on the band at 2x (reads the small type better than 1x).
  const band = `${dir}/apparatus-band.png`;
  ffmpeg("-i", img, "-vf", cropFilter(x0, y0, x1, y1, 2), band);
  const tess = spawnSync("tesseract", [band, "-", "-l", "grc", "--psm", "6"], {
    encoding: "utf8",
    env: { ...process.env, TESSDATA_PREFIX: `${cacheDir()}/tessdata` },
  });
  if (tess.status !== 0)
    die(`tesseract failed on the apparatus of leaf ${leaf}: run make gsb/swete/doctor`);
  writeFileSync(apparatusOcrPath(info, leaf), tess.stdout);
  say(`box ${y0} ${y1} ${x0} ${x1} in ${path}; preview ${dir}/apparatus-box.png`);
  const had = loadApparatus(info, leaf).collated;
  if (had === null) {
    const m = readMargin(img, box);
    if (m === null)
      say(
        `the OCR reads no margin siglum beside the first apparatus line: read it on the preview and set it, ${SWETE} apparatus collated ${book} ${leaf} SIGLA (as printed, ℵAQΓ, AF; - for none)`
      );
    else {
      writeFile(path, setHeaderLine(readText(path), "collated", `# collated ${m}`));
      say(
        `# collated ${m}: the margin siglum as the OCR reads it; check it on the preview (ℵ is read S, R or N) and correct it with ${SWETE} apparatus collated ${book} ${leaf} SIGLA`
      );
    }
  } else say(`# collated ${had} (to change it: ${SWETE} apparatus collated ${book} ${leaf} SIGLA)`);
  const clean = normalizeOcr(tess.stdout, ocrOpts(info, leaf));
  say(
    `OCR (Tesseract grc, ${apparatusOcrPath(info, leaf)}), cleaned: accents stripped, Α -> A, om/pr/+/|/1° fixed (check every word against the strips):`
  );
  say(clean.text);
  for (const d of clean.dropped) say(`dropped ${d}: check the first line against the image`);
  const versions = threeHints(clean.text);
  if (versions.length)
    say(
      `rule 21: ${versions.join(" ")} may be a version or the Three: leave each such citation out of the file and record it with ${SWETE} apparatus flag ${book} ${leaf} LINE TEXT 'dropped: ...'`
    );
  // (a book whose notes are filed here, as tob-s's under tob, is no sharer)
  for (const other of sharers(info, leaf).filter((b) => APPARATUS_IN[b] !== book))
    say(
      `leaf ${leaf} is shared with ${other}: write only ${book}'s notes here; ${other}'s go in its own file`
    );
  say(
    `Check the preview (every apparatus line of this book, no page number), read the strips, and write the notes below the header: one line per verse, 1:11 NOTE | NOTE ... (data/sources/swete/README.md, "The apparatus"). To change the band: ${SWETE} apparatus ocr ${book} ${leaf} Y0 Y1 X0 X1`
  );
}

/**
 * The margin siglum beside the band's first line, read by Tesseract's
 * English model (Latin capitals) left of the band, then right of it; null
 * where it reads none or English is not installed.
 */
function readMargin(img: string, [y0, , x0, x1]: Box): string | null {
  const read = (crop: string) => {
    const png = spawnSync(
      "ffmpeg",
      [
        "-loglevel",
        "error",
        "-i",
        img,
        "-vf",
        `${crop},scale=iw*2:-1`,
        "-f",
        "image2pipe",
        "-vcodec",
        "png",
        "-",
      ],
      { maxBuffer: 1 << 26 }
    );
    if (png.status !== 0) return null;
    const t = spawnSync("tesseract", ["stdin", "-", "--psm", "7", "-l", "eng"], {
      input: png.stdout,
      encoding: "utf8",
    });
    return t.status === 0 ? marginSiglum(t.stdout) : null;
  };
  const top = Math.max(0, y0 - 15);
  return (
    (x0 > 10 ? read(`crop=${x0 - 3}:90:0:${top}`) : null) ??
    read(`crop=iw-${x1 + 3}:90:${x1 + 3}:${top}`)
  );
}

function cmdApparatusCollated(book: string, leafS: string, sigla: string): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  const path = apparatusPath(info, leaf);
  loadApparatus(info, leaf);
  const text = setHeaderLine(readText(path), "collated", `# collated ${sigla.normalize("NFC")}`);
  const file = parseApparatus(text, { lowerSigla: lowerSigla(book) });
  const bad = file.problems.filter((p) => p.startsWith("# collated"));
  if (bad.length) die(bad.join("\n"));
  writeFile(path, text);
  say(`# collated ${sigla} in ${path}`);
  for (const p of uncollated(book, file)) say(`warning: ${p}`);
}

/** The words of cleaned OCR that may cite a version or the Three (rule 21), `(Ακ.` too. */
const threeHints = (text: string) =>
  text
    .split(/\s+/)
    .map((t) => t.replace(/^[([]+|[)\]]+$/gu, ""))
    .filter((t) => NOT_GREEK_WITNESS.test(t));

function cmdApparatusFlag(
  book: string,
  leafS: string,
  lineS: string,
  text: string,
  basis: string,
  replace: boolean
): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  const file = loadApparatus(info, leaf);
  const line = stringToNumber(lineS) ?? die("LINE must be a number");
  if (
    !/^(image( \([0-9]+x\))?|ambiguous|dropped|supplied|continued):/.test(basis) ||
    /[\t\n]/.test(basis + text)
  )
    die(
      "BASIS starts 'image:', 'ambiguous:', 'supplied:' (a lemma we supply), 'dropped:' (a version or the Three, rule 21) or 'continued:' (the end of a note begun on the leaf before), with no tabs"
    );
  // A note printed across two leaves is written whole on the leaf where it
  // begins; the next leaf logs what it prints of it (LINE 0), verbatim as
  // written there, so the OCR measure counts it with that leaf.
  if (basis.startsWith("continued:")) {
    const before = leaf - info.step;
    const prev = existsSync(apparatusPath(info, before))
      ? readText(apparatusPath(info, before))
      : "";
    if (line !== 0)
      die("a continued note is logged with LINE 0 (no verse line of this leaf has it)");
    if (!noteText(prev).includes(text.normalize("NFC")))
      die(
        `leaf ${before}'s file has no ${text}: give the end of its last note exactly as written there (the part printed at the head of leaf ${leaf})`
      );
  }
  // LINE 0: the leaf as a whole (a band change, before any verse line is
  // written), or a dropped citation whose verse has no note left.
  const dropped = basis.startsWith("dropped:") || basis.startsWith("continued:");
  const e =
    line === 0
      ? null
      : (file.lines.find((l) => l.line === line) ??
        die(
          `${apparatusPath(info, leaf)} has no line ${line}: give the verse line's number (comment lines not counted), or LINE 0 for the leaf as a whole (a band change, or a dropped citation whose verse has no note left)`
        ));
  if (e && !dropped && !e.text.includes(text.normalize("NFC")))
    die(`line ${line} has no ${text}: ${e.ref} ${e.text}`);
  const path = apparatusDecisionsPath(info, leaf);
  const row = [book, info.scan, String(leaf), String(line), text.normalize("NFC"), basis];
  const old = tsvRows(path);
  const i = replace ? apparatusFlagIndex(old, line, row[4]) : old.length;
  if (i < 0) die(`${path} has no row for line ${line} ${text}: flag it without --replace`);
  writeFile(path, apparatusDecisionsText([...old.slice(0, i), row, ...old.slice(i + 1)]));
  say(
    replace
      ? `replaced in ${path}: line ${line} ${text}  ${basis}\n   was: ${old[i][5]}`
      : `logged in ${path}: line ${line} ${text}  ${basis}`
  );
}

const apparatusDecisionsText = (rows: readonly (readonly string[])[]) =>
  APPARATUS_DECISIONS_HEADER + "\n" + rows.map((r) => r.join("\t") + "\n").join("");

const apparatusFlagIndex = (rows: readonly (readonly string[])[], line: number, text: string) =>
  rows.findIndex((r) => r[3] === String(line) && r[4] === text);

/** `apparatus unflag`: withdraw the decision row for LINE and TEXT. */
function cmdApparatusUnflag(book: string, leafS: string, lineS: string, text: string): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  const line = stringToNumber(lineS) ?? die("LINE must be a number");
  const path = apparatusDecisionsPath(info, leaf);
  const rows = tsvRows(path);
  const i = apparatusFlagIndex(rows, line, text.normalize("NFC"));
  if (i < 0)
    die(
      `${path} has no row for line ${line} ${text}; its rows: ${
        rows.map((r) => `${r[3]} ${r[4]}`).join(", ") || "none"
      }`
    );
  writeFile(path, apparatusDecisionsText(rows.filter((_, j) => j !== i)));
  say(`withdrew from ${path}: line ${line} ${text}  ${rows[i][5]}`);
}

function cmdApparatusDone(book: string, leafS: string): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  // (round 7) precomposed, as the format wants (ι̅ ῡ and the like)
  const raw = existsSync(apparatusPath(info, leaf)) ? readText(apparatusPath(info, leaf)) : "";
  if (raw !== raw.normalize("NFC")) {
    writeFile(apparatusPath(info, leaf), raw.normalize("NFC"));
    say(`wrote ${apparatusPath(info, leaf)} NFC (combining marks precomposed)`);
  }
  const file = loadApparatus(info, leaf);
  // (round 7) what check/data runs: the parse, then the schema (1 Chr 12:40,
  // a `]` misprinted for `)`, parsed to a reading with no words or witness)
  // (round 8: and the collated check, so done refuses what check/data does, ps 319)
  const schema = file.problems.length ? [] : apparatusProblems([apparatusPath(info, leaf)]);
  for (const p of file.problems) say(`fail: ${p}`);
  for (const p of schema) say(`fail: ${p}`);
  // A leaf whose every note rule 21 dropped (logged `dropped:`) has no notes and is done (#66).
  const empty = file.lines.length === 0 && droppedText(info, leaf) === "";
  if (empty) say("fail: no notes yet: write them below the header");
  if (file.problems.length || schema.length || empty)
    die(`leaf ${leaf} is not done: fix the lines above and rerun`);
  const path = apparatusPath(info, leaf);
  // Rule 21: the OCR showed a version or the Three, and nothing is logged dropped.
  const ocr = apparatusOcrPath(info, leaf);
  const hints = existsSync(ocr)
    ? threeHints(normalizeOcr(readText(ocr), ocrOpts(info, leaf)).text)
    : [];
  if (hints.length && droppedText(info, leaf) === "")
    say(
      `warning: the OCR shows ${hints.join(" ")} but no citation is logged 'dropped:': if any is a version or the Three, log it (rule 21); if all are misreadings, nothing to do`
    );
  if (file.collated === null)
    say(
      `warning: no # collated line: read the margin siglum beside the first apparatus line and set it, ${SWETE} apparatus collated ${book} ${leaf} SIGLA`
    );
  writeFile(path, setHeaderLine(readText(path), "done", `# done ${today()} ${APPARATUS_METHOD}`));
  say(`${path} stamped done. Next: ${SWETE} apparatus status ${book}`);
}

/**
 * How `normalizeOcr` reads LEAF: whether it collates ℵ (the leaf's
 * `# collated` line, or where none is written Sinaiticus's coverage,
 * `alephIn`: vols. II-III read it δ; vol. I's fragments Ν, Δ, Ξ, δα);
 * in vol. I, which of E and F the leaf collates (the `# collated` line;
 * without one, Swete's lists, vol. I leaf 32: E in Genesis before 31:15,
 * F from there to Joshua 12:12); where both or neither, null (their
 * misreadings are left).
 */
function ocrOpts(info: Info, leaf: number): Parameters<typeof normalizeOcr>[1] {
  // The chapters on the leaf: the last {Cn} before it, and the last on it.
  const chapters = (upTo: number) => {
    let c = 0;
    for (let l = info.first as number; l <= upTo; l += info.step)
      if (existsSync(pagePath(info, l)))
        for (const m of readText(pagePath(info, l)).matchAll(/\{C([0-9]+)\}/g)) c = Number(m[1]);
    return c;
  };
  const [from, to] = [chapters(leaf - info.step) || 1, chapters(leaf)];
  const verses = existsSync(pagePath(info, leaf))
    ? [...readText(pagePath(info, leaf)).matchAll(/\{(C?)([0-9]+)\}/g)]
    : [];
  const refs = verses.reduce<[number, number][]>(
    (rs, m) =>
      m[1] === "C" ? [...rs, [Number(m[2]), 1]] : [...rs, [rs.at(-1)?.[0] ?? from, Number(m[2])]],
    [[from, 1]]
  );
  const at = (c: number, v: number) => c * 1000 + v;
  // (from the first verse that begins on the leaf)
  const [lo, hi] = [at(...(refs[1] ?? refs[0])), at(...(refs.at(-1) as [number, number]))];
  const collated = existsSync(apparatusPath(info, leaf))
    ? parseApparatus(readText(apparatusPath(info, leaf))).collated
    : null;
  const aleph = collated !== null ? collated.includes("ℵ") : alephIn(info.book, lo, hi);
  if (info.volume !== "1") return { aleph };
  const ef =
    collated !== null
      ? collated.includes("E") !== collated.includes("F")
        ? collated.includes("E")
          ? "E"
          : "F"
        : null
      : info.book === "gen"
        ? // (E is collated to 31:15: a leaf whose first verse is before it, wave 5)
          to < 31 || lo < at(31, 15)
          ? "E"
          : null
        : ["exod", "lev", "num", "deut"].includes(info.book) || (info.book === "josh" && from <= 12)
          ? "F"
          : null;
  return { ef, italicD: info.book === "gen", alephI: aleph };
}

/** The text of LEAF's `dropped:` decisions, one per line under a dummy ref (for the OCR measure). */
function droppedText(info: Info, leaf: number, kind = "dropped:"): string {
  return tsvRows(apparatusDecisionsPath(info, leaf))
    .filter((r) => (r[5] ?? "").startsWith(kind))
    .map((r) => `x ${r[4].replace(/^[0-9A-Z]+:[0-9]+\S* /, "")}`)
    .join("\n");
}

/** An apparatus file's notes, without its header lines. */
const noteText = (file: string) =>
  file
    .normalize("NFC")
    .split("\n")
    .filter((l) => !l.startsWith("#"))
    .join("\n");

/**
 * What the OCR of LEAF read, as the file has it: its notes, what rule 21
 * dropped, and the head of a note begun on the leaf before (`continued:`,
 * written there), less the end of its own last note printed on the next
 * leaf (logged `continued:` there).
 */
function readAsFile(info: Info, leaf: number): string {
  const own = readText(apparatusPath(info, leaf));
  const tails = tsvRows(apparatusDecisionsPath(info, leaf + info.step))
    .filter((r) => (r[5] ?? "").startsWith("continued:"))
    .map((r) => r[4].normalize("NFC"));
  const less = tails.reduce((t, tail) => {
    const k = t.lastIndexOf(tail);
    return k < 0 ? t : t.slice(0, k) + t.slice(k + tail.length);
  }, own.normalize("NFC"));
  // (the head of the leaf first, where it is printed)
  return [droppedText(info, leaf, "continued:"), less, droppedText(info, leaf)].join("\n");
}

function cmdApparatusStatus(book: string): void {
  const info = bookInfo(book);
  let fails = 0;
  let chars = 0;
  let edits = 0;
  let cleanEdits = 0;
  const counts = new Map<string, number>();
  const pct = (d: number, n: number) => `${((100 * d) / n).toFixed(1)}%`;
  say(`${book} apparatus: leaves ${info.first}-${info.last}`);
  for (let leaf = info.first as number; leaf <= (info.last as number); leaf += info.step) {
    const path = apparatusPath(info, leaf);
    const file = existsSync(path)
      ? parseApparatus(readText(path), { lowerSigla: lowerSigla(info.book) })
      : null;
    const off = file === null ? [] : uncollated(book, file);
    const state =
      file === null
        ? "missing"
        : file.problems.length || off.length
          ? "FAIL"
          : file.done
            ? "done"
            : "wip";
    counts.set(state, (counts.get(state) ?? 0) + 1);
    if (state === "FAIL") fails++;
    const ocr = apparatusOcrPath(info, leaf);
    let quality = "";
    if (file?.done && existsSync(ocr)) {
      const raw = readText(ocr);
      // What rule 21 dropped was read too: count it with the file (and a
      // note across two leaves with the leaf that prints each part).
      const b = comparable(readAsFile(info, leaf), true);
      const d = editDistance(comparable(raw, false), b);
      const c = editDistance(comparable(normalizeOcr(raw, ocrOpts(info, leaf)).text, false), b);
      chars += b.length;
      edits += d;
      cleanEdits += c;
      quality = `  OCR ${d}/${b.length} characters corrected (${pct(d, b.length)}), ${c} after cleanup (${pct(c, b.length)})`;
    }
    const notes = file ? file.lines.reduce((n, l) => n + l.notes.length, 0) : 0;
    say(`${leafName(info, leaf)}  ${padRight(state, 7)}${file ? ` ${notes} notes` : ""}${quality}`);
    for (const p of [...(file?.problems ?? []), ...off]) say(`    fail: ${p}`);
  }
  say(["done", "wip", "FAIL", "missing"].map((s) => `${counts.get(s) ?? 0} ${s}`).join(", "));
  if (chars)
    say(
      `OCR: ${edits} of ${chars} characters corrected (${pct(edits, chars)}); ${cleanEdits} after the cleanup the ocr command prints (${pct(cleanEdits, chars)})`
    );
  throw new Exit(fails > 0 ? 1 : 0);
}

/**
 * Swete's own `c:v` -> verse text, from the book's page files (his numbers,
 * not the common ones), and each of its words' place in the common
 * numbering (the verse tables and data/greek/, versification.tsv applied).
 */
function sweteVerses(info: Info): {
  verses: Map<string, string>;
  common: Map<string, readonly CommonWord[]> | null;
  starts: Map<string, number[]>;
} {
  const pages = presentPages(info);
  const own = pages.map(([leaf, page]): LeafPage => [
    leaf,
    {
      ...page,
      lines: page.lines.map(([n, t]): [number, string] => [n, t.replace(/\{=[^}]*\}/g, "")]),
    },
  ]);
  const pairs = (rows: readonly VerseRow[]) =>
    rows.map(([c, v, t]): [string, string] => [`${c}:${v}`, t]);
  // (a number Swete prints twice keyed apart, its second printing c:v#2)
  const { rows: ownRows, starts } = ownVerses(own);
  const commonRows = pairs(englishNumbering(bookVerses(pages)[0], versification(info.book)));
  return { verses: new Map(ownRows), common: ownToCommon(ownRows, commonRows), starts };
}

/** `sweteVerses` of BOOK, for another edition's apparatus on our text (Brooke–McLean, #219). */
export const sweteVersesOf = (book: string) => sweteVerses(bookInfo(book));

/** A book's apparatus table (NN-<id>.tsv): its done leaves, rows and text. */
function apparatusTable(info: Info, warn: boolean) {
  const leaves = listDir(apparatusDir(info))
    .flatMap((f) => {
      const m = /^v[0-9]+-([0-9]+)\.txt$/.exec(f);
      return m ? [Number(m[1])] : [];
    })
    .sort((a, b) => a - b)
    .map((leaf): [number, ApparatusFile] => [leaf, loadApparatus(info, leaf)])
    .filter(([, f]) => f.done !== null);
  const { verses, common, starts } = sweteVerses(info);
  if (common === null && warn)
    say(
      `warning: ${info.book}'s words do not line up between Swete's own numbers and the common ones; the common column repeats his own`
    );
  const { rows, status } = apparatusRows(info.book, leaves, verses, common, starts);
  const file = `${ROOT}/apparatus/${nnOf(info.book)}-${info.book}.tsv`;
  const text = ROWS_HEADER + "\n" + rows.map((r) => r.join("\t") + "\n").join("");
  return { leaves, rows, status, file, text };
}

/**
 * `apparatus rows --check`: fail if a committed apparatus table is not what
 * `apparatus rows BOOK` writes now (#352: a page file changed after the
 * table was written), or a book with done leaves has none. Writes nothing.
 */
function cmdApparatusRowsCheck(): void {
  const stale = books().flatMap((info) => {
    if (!listDir(apparatusDir(info)).some((f) => f.endsWith(".txt"))) return [];
    const { file, text } = apparatusTable(info, false);
    const committed = existsSync(file) ? readText(file) : null;
    if (committed === text) return [];
    say(
      `  ${file}: ${committed === null ? "missing" : "stale"} -- run ${SWETE} apparatus rows ${info.book}`
    );
    return [file];
  });
  say(`apparatus rows: ${stale.length} tables out of date`);
  if (stale.length > 0) throw new Exit(1);
}

function cmdApparatusRows(book: string): void {
  if (book === "--check") return cmdApparatusRowsCheck();
  const { leaves, rows, status, file, text } = apparatusTable(bookInfo(book), true);
  if (writeFile(file, text)) say(`wrote ${file}`);
  const notes = leaves.reduce((n, [, f]) => n + f.lines.reduce((k, l) => k + l.notes.length, 0), 0);
  // One line per note in the report (a note's rows share its status).
  const seen = new Set<string>();
  for (const [i, r] of rows.entries()) {
    const key = `${r[2]}:${r[3]}:${r[4]}:${r[1]}`;
    if (status[i] === "ok" || status[i] === "title" || status[i] === "verse" || seen.has(key))
      continue;
    seen.add(key);
    say(`${status[i]}  ${r[1]} leaf ${r[2]} line ${r[3]} note ${r[4]}: ${r[5] || "(no lemma)"}`);
  }
  const by = (s: Status) => status.filter((x) => x === s).length;
  const lemmaRows = rows.length - by("no-lemma") - by("title") - by("verse");
  say(
    `${leaves.length} done leaves, ${notes} notes, ${rows.length} rows; lemma matched in ${by("ok")} of ${lemmaRows} rows with a lemma (${lemmaRows ? ((100 * by("ok")) / lemmaRows).toFixed(1) : "0"}%): ${by("unmatched")} unmatched, ${by("ambiguous")} ambiguous, ${by("no-verse")} no such verse, ${by("unattributed")} with no witness printed, ${by("misprint")} with a misprinted siglum; ${by("no-lemma")} rows with no lemma, ${by("verse")} on whole verses, ${by("title")} title rows`
  );
}

/**
 * A dry run of one leaf, stamped or not: every note the parser reads gives
 * its rows, a note it cannot read is reported with the reason (and gives
 * the rows it can, if any). Writes nothing: batch agents test a leaf that
 * will not stamp with this, never by editing the print.
 */
function cmdApparatusCheck(book: string, leafS: string): void {
  const info = bookInfo(book);
  const leaf = leafNumber(leafS);
  const file = loadApparatus(info, leaf);
  const { verses, common, starts } = sweteVerses(info);
  const { rows, status } = apparatusRows(book, [[leaf, file]], verses, common, starts);
  say(ROWS_HEADER);
  for (const r of rows) say(r.join("\t"));
  const schema = file.problems.length ? [] : apparatusProblems([apparatusPath(info, leaf)]);
  for (const p of [...file.problems, ...schema]) say(`fail: ${p}`);
  const off = status.filter((s) => s === "unmatched" || s === "ambiguous" || s === "no-verse");
  say(
    `${leafName(info, leaf)}: ${file.lines.length} lines, ${rows.length} rows, ${off.length} not matched, ${file.problems.length + schema.length} problems (nothing written)${file.problems.length + schema.length ? `: fix the print reading or flag it 'ambiguous: format: ...'` : file.done ? "" : `; next: ${SWETE} apparatus done ${book} ${leaf}`}`
  );
  throw new Exit(file.problems.length + schema.length > 0 ? 1 : 0);
}

/**
 * Every book's apparatus leaves (leaves.tsv order) with their state, and
 * the leaves still to do cut into batches of SIZE, one book per batch, for
 * the coordinator to hand to batch agents (the gsb-transcribe skill, "Batch
 * agent"). A leaf whose page file is not done yet is left out of the
 * batches: `apparatus ocr` needs its main-text box.
 */
function cmdApparatusBatches(sizeS: string | undefined): void {
  const size = sizeS === undefined ? 12 : (stringToNumber(sizeS) ?? 0);
  if (!Number.isInteger(size) || size < 1) die("SIZE must be a whole number of leaves, e.g. 12");
  const totals = new Map<string, number>();
  const todo: [Info, number[]][] = [];
  say("book     leaves        done  wip  FAIL  missing  no-page");
  for (const info of books()) {
    if (info.first === null || info.last === null || info.book in APPARATUS_IN) continue;
    const by = new Map<string, number[]>();
    for (let leaf = info.first; leaf <= info.last; leaf += info.step) {
      const path = apparatusPath(info, leaf);
      const page = pagePath(info, leaf);
      const file = existsSync(path)
        ? parseApparatus(readText(path), { lowerSigla: lowerSigla(info.book) })
        : null;
      const state = file
        ? file.problems.length
          ? "FAIL"
          : file.done
            ? "done"
            : "wip"
        : existsSync(page) && pageHeader(parsePage(readText(page)), "done") !== null
          ? "missing"
          : "no-page";
      by.set(state, [...(by.get(state) ?? []), leaf]);
      totals.set(state, (totals.get(state) ?? 0) + 1);
    }
    const n = (k: string) => String(by.get(k)?.length ?? 0);
    say(
      `${padRight(info.book, 9)}${padRight(`${info.first}-${info.last}${info.step === 1 ? "" : ` /${info.step}`}`, 14)}${padRight(n("done"), 6)}${padRight(n("wip"), 5)}${padRight(n("FAIL"), 6)}${padRight(n("missing"), 9)}${n("no-page")}`
    );
    // wip and FAIL leaves go back out with the missing ones, in leaf order.
    const left = [
      ...(by.get("wip") ?? []),
      ...(by.get("FAIL") ?? []),
      ...(by.get("missing") ?? []),
    ];
    if (left.length) todo.push([info, left.sort((a, b) => a - b)]);
  }
  const t = (k: string) => totals.get(k) ?? 0;
  const all = [...totals.values()].reduce((a, b) => a + b, 0);
  say(
    `total    ${all} leaves: ${t("done")} done, ${t("wip")} wip, ${t("FAIL")} FAIL, ${t("missing")} missing, ${t("no-page")} without a done page file`
  );
  // A book's leaves in near-equal batches (15 leaves at 12 are 8 + 7, not 12 + 3).
  const batches = todo.flatMap(([info, leaves]) => {
    const k = Math.ceil(leaves.length / size);
    const cut = (i: number) => Math.round((i * leaves.length) / k);
    return Array.from(
      { length: k },
      (_, i) => `${info.book} ${leavesText(leaves.slice(cut(i), cut(i + 1)), info.step)}`
    );
  });
  say(
    `\n${batches.length} batches of up to ${size} leaves (one per batch agent: put the line in its brief, "Follow the batch agent section of the gsb-transcribe skill for BOOK LEAVES"):`
  );
  batches.forEach((b, i) => say(`${pad(i + 1, 3)}  ${b}`));
}

/**
 * Books whose notes Swete prints in another book's apparatus, and that book:
 * Tobit's ℵ text stands under the B text on the same pages, with one
 * apparatus for both, filed under `tob` (ℵ's readings are witnesses there).
 */
const APPARATUS_IN: Readonly<Record<string, string>> = { "tob-s": "tob" };

function cmdApparatus(args: string[]): void {
  const [sub, ...r] = args;
  const n = r.length;
  const host = sub !== "batches" ? APPARATUS_IN[r[0]] : undefined;
  if (host !== undefined) {
    die(
      `${r[0]} has no apparatus files of its own: Swete prints one apparatus for it and ${host}, filed under ${host}: run ${SWETE} apparatus ${sub} ${host}${n > 1 ? ` ${r.slice(1).join(" ")}` : ""}`
    );
  }
  if (sub === "ocr" && n >= 2) return cmdApparatusOcr(r[0], r[1], r.slice(2));
  if (sub === "flag" && n === 5) return cmdApparatusFlag(r[0], r[1], r[2], r[3], r[4], false);
  if (sub === "flag" && n === 6 && r[0] === "--replace")
    return cmdApparatusFlag(r[1], r[2], r[3], r[4], r[5], true);
  if (sub === "unflag" && n === 4) return cmdApparatusUnflag(r[0], r[1], r[2], r[3]);
  if (sub === "check" && n === 2) return cmdApparatusCheck(r[0], r[1]);
  if (sub === "collated" && n === 3) return cmdApparatusCollated(r[0], r[1], r[2]);
  if (sub === "done" && n === 2) return cmdApparatusDone(r[0], r[1]);
  if (sub === "status" && n === 1) return cmdApparatusStatus(r[0]);
  if (sub === "rows" && n === 1) return cmdApparatusRows(r[0]);
  if (sub === "batches" && n <= 1) return cmdApparatusBatches(r[0]);
  err.push(`${PROGRAM}: unknown apparatus command or wrong arguments: ${args.join(" ")}\n\n`);
  err.push(usage());
  throw new Exit(2);
}

// ---- main ----------------------------------------------------------------------

function main(args: string[]): void {
  const [cmd, ...rest] = args;
  if (args.length === 0 || (args.length === 1 && ["-h", "--help", "help"].includes(cmd))) {
    (args.length === 0 ? err : out).push(usage());
    throw new Exit(args.length === 0 ? 2 : 0);
  }
  const n = rest.length;
  if (cmd === "box" && n >= 2) return cmdBox(rest[0], rest[1], rest.slice(2));
  if (cmd === "strips" && n === 2) return cmdStrips(rest[0], rest[1]);
  if (cmd === "collate" && n === 2) return cmdCollate(rest[0], rest[1]);
  if (cmd === "decide" && n >= 4) {
    if (n > 5) die("decide takes BOOK LEAF ROWS@REV BASIS [CHOSEN]; quote BASIS");
    return cmdDecide(rest[0], rest[1], rest[2], rest[3], rest.slice(4));
  }
  if (cmd === "flag" && n === 5) return cmdFlag(rest[0], rest[1], rest[2], rest[3], rest[4], false);
  if (cmd === "flag" && n === 6 && rest[0] === "--replace")
    return cmdFlag(rest[1], rest[2], rest[3], rest[4], rest[5], true);
  if (cmd === "unflag" && n === 4) return cmdUnflag(rest[0], rest[1], rest[2], rest[3]);
  if (cmd === "zoom" && n >= 2) return cmdZoom(rest[0], rest[1], rest.slice(2));
  if (cmd === "done" && n === 2) return cmdDone(rest[0], rest[1]);
  if (cmd === "status" && n >= 1) {
    if (n !== 1 && n !== 3) die("status takes BOOK, or BOOK FIRST LAST");
    return cmdStatus(rest[0], rest.slice(1));
  }
  if (cmd === "merge" && n === 0) return cmdMerge();
  if (cmd === "apparatus") return cmdApparatus(rest);
  if (cmd === "audit" && rest[0] === "blind" && n === 3) return cmdAuditBlind(rest[1], rest[2]);
  if (cmd === "audit" && rest[0] === "compare" && (n === 4 || n === 5))
    return cmdAuditCompare(rest[1], rest[2], rest[3], rest[4]);
  if (cmd === "audit" && rest[0] === "seed" && (n === 3 || n === 4))
    return cmdAuditSeed(rest[1], rest[2], rest[3]);
  if (cmd === "audit" && rest[0] === "score" && (n === 4 || n === 5))
    return cmdAuditScore(rest[1], rest[2], rest[3], rest[4]);
  if (cmd === "audit" && rest[0] === "lint" && (n === 2 || n === 3))
    return cmdAuditLint(rest[1], rest[2]);
  err.push(`${PROGRAM}: unknown command or wrong arguments: ${args.join(" ")}\n\n`);
  err.push(usage());
  throw new Exit(2);
}

/**
 * Run the command with ARGS (as given after `npm run gsb:swete --`) under
 * the current directory: what it printed and its exit code.
 */
export function swete(args: string[]): SweteResult {
  out = [];
  err = [];
  let code = 0;
  try {
    main(args);
  } catch (e) {
    if (!(e instanceof Exit)) throw e;
    code = e.code;
  }
  return { stdout: out.join(""), stderr: err.join(""), code };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
  const { stdout, stderr, code } = swete(process.argv.slice(2));
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exitCode = code;
}
