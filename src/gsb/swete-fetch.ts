// The Swete scan fetcher (`npm run gsb:swete:fetch -- VOLUME LEAF...`, and
// `doctor`): fetch what the transcription method reads for given scan
// leaves: the page image, archive.org's OCR layer (cut to one file per leaf)
// and a fresh Tesseract `grc` pass. Everything lands in a cache outside the
// repo ($GSB_SWETE_CACHE, default ~/.cache/gsb-swete); nothing here is
// committed. The method is in data/sources/swete/README.md.
//
// Ported from scripts/gsb-swete-fetch.sh in jamesaorson/ursinia, with the
// commands named as they are run here. curl becomes fetch() (with curl's
// --retry 3 and -f), and the awk that cuts a leaf out of the volume's hOCR
// is done in place; so `doctor` no longer checks for curl, nor for guile,
// which the TypeScript tools do not need. It still checks ffmpeg (used by
// npm run gsb:swete -- box, strips, zoom and collate), Tesseract, the pinned
// grc model and the cache. Every other message and exit code is the
// script's. Safe to run from several agents at once: every download goes to
// a private temporary name and is renamed into place.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  accessSync,
  constants,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { pathToFileURL } from "node:url";

const PROG = "gsb-swete-fetch";
const FETCH = "npm run gsb:swete:fetch --";
// Tesseract's Ancient Greek LSTM model (tessdata_best), pinned.
const GRC_URL = "https://github.com/tesseract-ocr/tessdata_best/raw/main/grc.traineddata";
const GRC_SHA256 = "dfc9bda286cd9d8755b1832e5731a5425d1cf0803393a5fa6dee078466178cf1";

/** The archive.org identifier of each volume. */
export const VOLUMES: Record<string, string> = {
  "1": "theoldtestamenti00unknuoft",
  "2": "oldtestamenting02swet",
  "3": "oldtestgreek00unknuoft",
};

/** `${GSB_SWETE_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}/gsb-swete}`: an empty variable counts as unset, as in sh. */
export function fetchCache(env: NodeJS.ProcessEnv = process.env): string {
  if (env.GSB_SWETE_CACHE) return env.GSB_SWETE_CACHE;
  return `${env.XDG_CACHE_HOME || `${env.HOME ?? ""}/.cache`}/gsb-swete`;
}

/** What a run printed and its exit code. */
export interface FetchResult {
  stdout: string;
  stderr: string;
  code: number;
}

class Exit extends Error {
  constructor(readonly code: number) {
    super(`exit ${code}`);
  }
}

export function fetchUsage(cache: string): string {
  return `Usage: ${FETCH} VOLUME LEAF...
       ${FETCH} doctor

Download page images (and OCR layers) of Swete's "The Old Testament in Greek"
from archive.org into ${cache}/<identifier>/:
  leaf-NNNN.jpg        full-resolution page image (scan leaf NNNN)
  leaf-NNNN.ia.hocr    archive.org's OCR layer for that leaf (reading A)
  leaf-NNNN.tess.hocr  fresh Tesseract pass with the grc model (reading B)
  <identifier>_hocr.html  archive.org's OCR layer for the whole volume (~85 MB, once)
The Tesseract grc model is downloaded once into ${cache}/tessdata.

VOLUME is 1 (Genesis-4 Kingdoms), 2 (1 Chronicles-Tobit) or 3 (Hosea-4 Maccabees).
LEAF is the scan leaf number (archive.org leafNum, 1-based), not the printed page;
printed page p of vol. I is leaf p+32, of vol. II leaf p+20, of vol. III leaf p+24.
data/sources/swete/leaves.tsv lists each book's leaves.

Set GSB_SWETE_CACHE to put the cache elsewhere.

Examples:
  ${FETCH} doctor          Check every prerequisite and print fixes
  ${FETCH} 1 39 40 41      Genesis printed pages 7-9
  ${FETCH} 3 522 523       Daniel 1 (Old Greek p. 498, Theodotion p. 499)
`;
}

/** `command -v NAME`: whether NAME is an executable on PATH. */
function onPath(name: string): boolean {
  for (const d of (process.env.PATH ?? "").split(":")) {
    const p = `${d || "."}/${name}`;
    try {
      if (statSync(p).isFile()) {
        accessSync(p, constants.X_OK);
        return true;
      }
    } catch {
      // not here
    }
  }
  return false;
}

function sha256(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

const nonEmpty = (path: string) => existsSync(path) && statSync(path).size > 0;

function hasGrc(tessdata: string): boolean {
  const p = `${tessdata}/grc.traineddata`;
  return nonEmpty(p) && sha256(p) === GRC_SHA256;
}

/** `doctor`: every prerequisite, with its fix; exit 1 if one is missing. */
function doctor(cache: string, out: string[]): number {
  let bad = 0;
  const check = (n: string, fix: string) => {
    if (onPath(n)) out.push(`ok    ${n}\n`);
    else {
      out.push(`FAIL  ${n} not found. Fix: ${fix}\n`);
      bad = 1;
    }
  };
  check("ffmpeg", "brew install ffmpeg");
  check("tesseract", "brew install tesseract (5.x; no language packs needed)");
  if (onPath("tesseract")) {
    const first = (spawnSync("tesseract", ["--version"], { encoding: "utf8" }).stdout ?? "").split(
      "\n"
    )[0];
    if (!first.includes("tesseract 5"))
      out.push(`WARN  ${first}: the method was measured with tesseract 5.x\n`);
  }
  const tessdata = `${cache}/tessdata`;
  if (hasGrc(tessdata)) out.push(`ok    grc model (${tessdata}/grc.traineddata)\n`);
  else {
    out.push(
      `FAIL  grc model missing or not the pinned one. Fix: ${FETCH} 1 33   (downloads it)\n`
    );
    bad = 1;
  }
  let writable: boolean;
  try {
    mkdirSync(cache, { recursive: true });
    accessSync(cache, constants.W_OK);
    writable = true;
  } catch {
    writable = false;
  }
  if (writable) out.push(`ok    cache ${cache}\n`);
  else {
    out.push(
      `FAIL  cache ${cache} is not writable. Fix: set GSB_SWETE_CACHE to a writable directory\n`
    );
    bad = 1;
  }
  out.push(
    bad === 0
      ? "All prerequisites present.\n"
      : `Fix the FAIL lines above, then rerun: ${FETCH} doctor\n`
  );
  return bad;
}

/** `curl -fsSL --retry 3 URL`: the body, or null on failure. */
async function get(url: string): Promise<Buffer | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const r = await fetch(url);
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      // curl --retry retries a timeout or a 408, 429 or 5xx answer only.
      if (!(r.status === 408 || r.status === 429 || r.status >= 500)) return null;
    } catch {
      // retried
    }
  }
  return null;
}

/** `download URL DEST`: fetch to a private temp file, rename into place. */
async function download(url: string, dest: string): Promise<boolean> {
  const tmp = `${dest}.part.${process.pid}`;
  const body = await get(url);
  if (body === null) {
    rmSync(tmp, { force: true });
    return false;
  }
  writeFileSync(tmp, body);
  renameSync(tmp, dest);
  return true;
}

/**
 * The awk that cuts leaf JP2's page out of the volume hOCR: from the line
 * with the ocr_page whose image is ..._NNNN.jp2 up to the next ocr_page
 * line, each line with its newline.
 */
export function cutLeaf(hocr: string, jp2: number): string {
  const key = `_${String(jp2).padStart(4, "0")}.jp2`;
  const lines = hocr.split("\n");
  if (hocr.endsWith("\n")) lines.pop();
  let p = false;
  let out = "";
  for (const l of lines) {
    if (l.includes('class="ocr_page"')) p = l.includes(key);
    if (p) out += l + "\n";
  }
  return out;
}

/** The last capture of RX on each line of TEXT, joined by newlines (sed -n 's/.*X\(...\)Y.*\/\1/p'). */
function sedCapture(text: string, rx: RegExp): string {
  return text
    .split("\n")
    .flatMap((l) => {
      const m = rx.exec(l);
      return m ? [m[1]] : [];
    })
    .join("\n");
}

/** Run the fetcher with ARGS: what it printed and its exit code. */
export async function sweteFetch(args: string[]): Promise<FetchResult> {
  const out: string[] = [];
  const err: string[] = [];
  const cache = fetchCache();
  const tessdata = `${cache}/tessdata`;
  const die = (msg: string): never => {
    err.push(`${PROG}: ${msg}\n`);
    throw new Exit(1);
  };
  try {
    const [vol, ...leaves] = args;
    if (vol === undefined || vol === "") {
      err.push(fetchUsage(cache));
      throw new Exit(2);
    }
    if (vol === "-h" || vol === "--help") {
      out.push(fetchUsage(cache));
      throw new Exit(0);
    }
    if (vol === "doctor") throw new Exit(doctor(cache, out));
    const id = VOLUMES[vol] ?? die(`unknown volume '${vol}': use 1, 2 or 3 (see --help)`);
    if (leaves.length === 0) die(`no leaves given: e.g. ${FETCH} 1 39 40 (see --help)`);
    for (const leaf of leaves)
      if (!/^[0-9]+$/.test(leaf)) die(`leaf '${leaf}' is not a number (see --help)`);
    for (const t of ["ffmpeg", "tesseract"]) {
      if (!onPath(t)) die(`${t} not found: run ${FETCH} doctor for the fix`);
    }

    mkdirSync(tessdata, { recursive: true });
    if (!hasGrc(tessdata)) {
      err.push(`${PROG}: downloading the Tesseract grc model\n`);
      if (!(await download(GRC_URL, `${tessdata}/grc.traineddata`))) {
        die("grc model download failed: check the network, then rerun");
      }
      if (!hasGrc(tessdata))
        die(`grc model checksum mismatch: delete ${tessdata}/grc.traineddata and rerun`);
    }

    const dir = `${cache}/${id}`;
    mkdirSync(dir, { recursive: true });

    // Volume files. archive.org/download/ may redirect to a mirror that
    // stalls on the 85 MB hOCR, so ask the metadata API for the item's
    // primary server instead.
    let base: string | null = null;
    for (const f of ["page_numbers.json", "hocr.html"]) {
      if (nonEmpty(`${dir}/${id}_${f}`)) continue;
      if (base === null) {
        base = `https://archive.org/download/${id}`;
        const meta = (await get(`https://archive.org/metadata/${id}`))?.toString("utf8") ?? "";
        const d1 = sedCapture(meta, /.*"d1":"([^"]*)".*/);
        const idir = sedCapture(meta, /.*"dir":"([^"]*)".*/);
        if (d1 !== "" && idir !== "") base = `https://${d1}${idir}`;
      }
      err.push(`${PROG}: downloading ${id}_${f}\n`);
      if (!(await download(`${base}/${id}_${f}`, `${dir}/${id}_${f}`))) {
        die(`download of ${id}_${f} failed: check the network, then rerun`);
      }
    }

    let hocr: string | null = null;
    for (const leafS of leaves) {
      const leaf = Number(leafS);
      const n = String(leaf).padStart(4, "0");
      const img = `${dir}/leaf-${n}.jpg`;
      if (!nonEmpty(img)) {
        // /page/nK is 0-based: leaf L is n(L-1).
        if (!(await download(`https://archive.org/download/${id}/page/n${leaf - 1}.jpg`, img))) {
          die(
            `download of leaf ${leaf} failed: check the leaf against data/sources/swete/leaves.tsv`
          );
        }
      }
      if (!nonEmpty(`${dir}/leaf-${n}.ia.hocr`)) {
        // Leaf L is the volume hOCR's ocr_page whose image is ..._LLLL.jp2,
        // except that the scan's own "Delete" leaves (scandata.xml) are in
        // the hOCR but not in /page/nK: vol. II skips jp2 0510-0511 (blank),
        // so leaf L >= 510 is jp2 L+2.
        const jp2 = id === "oldtestamenting02swet" && leaf >= 510 ? leaf + 2 : leaf;
        hocr ??= readFileSync(`${dir}/${id}_hocr.html`, "utf8");
        const tmp = `${dir}/leaf-${n}.ia.hocr.${process.pid}`;
        const page = cutLeaf(hocr, jp2);
        writeFileSync(tmp, page);
        if (page === "") err.push(`${PROG}: archive OCR has no page for leaf ${leaf}\n`);
        renameSync(tmp, `${dir}/leaf-${n}.ia.hocr`);
      }
      if (!nonEmpty(`${dir}/leaf-${n}.tess.hocr`)) {
        const stem = `${dir}/leaf-${n}.tess.${process.pid}`;
        const r = spawnSync(
          "tesseract",
          [
            img,
            stem,
            "-l",
            "grc",
            "--psm",
            "3",
            "-c",
            "tessedit_create_hocr=1",
            "-c",
            "tessedit_create_txt=0",
          ],
          { env: { ...process.env, TESSDATA_PREFIX: tessdata }, stdio: "ignore" }
        );
        let ok = r.status === 0;
        if (ok) {
          try {
            renameSync(`${stem}.hocr`, `${dir}/leaf-${n}.tess.hocr`);
          } catch {
            ok = false;
          }
        }
        if (!ok) err.push(`${PROG}: tesseract failed on leaf ${leaf}; run ${FETCH} doctor\n`);
      }
      out.push(`${img}\n`);
    }
    return { stdout: out.join(""), stderr: err.join(""), code: 0 };
  } catch (e) {
    if (!(e instanceof Exit)) throw e;
    return { stdout: out.join(""), stderr: err.join(""), code: e.code };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { stdout, stderr, code } = await sweteFetch(process.argv.slice(2));
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exitCode = code;
}
