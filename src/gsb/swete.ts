// The pure parts of the Swete transcription method: reading page files,
// building verse tables in the common numbering, validating a book, cutting
// the main text out of hOCR, and collating OCR readings against our own
// reading. No I/O here beyond what callers pass in; ./swete-cli.js does the
// files and ffmpeg. The page format and the method are documented in
// data/sources/swete/README.md.
//
// Ported from scripts/lib/swete.scm in jamesaorson/ursinia; every function
// keeps the Guile one's results exactly (the Guile name is in each doc
// comment). Where Guile and JavaScript differ (code-point string lengths,
// Guile's character classes, string-tokenize, string-hash, exact rationals
// in the hOCR thresholds) the code says so; ./guile.js has the primitives.
// Scheme's #f is null here, and only null and false are false: a 0 is true,
// as in Scheme.

import { diffHunks, lcsOps } from "./core.js";
import {
  EqualMap,
  isCharAlphabetic,
  isCharLowerCase,
  isCharUpperCase,
  isCharWhitespace,
  isNonspacingMark,
  stringDowncase,
  stringHash,
  stringToNumber,
  stringTokenize,
  stringTrimBoth,
  stringTrimRight,
  writeString,
} from "./guile.js";

// ---- Small helpers ---------------------------------------------------------

/** The characters (code points) of S: Guile indexes strings this way. */
function chars(s: string): string[] {
  return Array.from(s);
}

/** `string-length`: S's length in code points. */
export function cpLength(s: string): number {
  return Array.from(s).length;
}

/** The last character of S ("" for ""). */
function lastChar(s: string): string {
  const cs = chars(s);
  return cs.length ? cs[cs.length - 1] : "";
}

/** `(string-drop-right s 1)`. */
function dropLast(s: string): string {
  return chars(s).slice(0, -1).join("");
}

/** `replace-all`: S with every FROM replaced by TO. */
export function replaceAll(s: string, from: string, to: string): string {
  return s.split(from).join(to);
}

/** `squeeze`: the tokens of S joined by single spaces. */
function squeeze(s: string): string {
  return stringTokenize(s).join(" ");
}

/** `greek-char?`: Greek and Coptic, or Greek Extended. */
export function isGreekChar(c: string): boolean {
  const i = c.codePointAt(0) ?? 0;
  return (i >= 0x370 && i <= 0x3ff) || (i >= 0x1f00 && i <= 0x1fff);
}

const combining = isNonspacingMark;

/** `base-letters`: S without diacritics, lowercased, final sigma folded. */
export function baseLetters(s: string): string {
  const bare = chars(s.normalize("NFD"))
    .filter((c) => !combining(c))
    .join("");
  return stringDowncase(bare).replaceAll("ς", "σ");
}

// ---- Page files ------------------------------------------------------------
//
// A page file is `# key ...` header/comment lines and one printed line per
// text line. Markers: {C3} Swete's chapter 3, {7} Swete's verse 7, {=2:25}
// the common reference from here on, {P} a new paragraph, {S} a line of
// poetry. ¶ and § are witness marks kept as printed.

/** A `# key ...` header line's value: the words after the key; for "scan", [scan, leaf, printed page or null]. */
export type HeaderValue = (string | number | null)[];

/** `parse-page`'s result: the header alist and the printed lines (n . text). */
export interface Page {
  header: [key: string, value: HeaderValue][];
  lines: [n: number, text: string][];
}

const MARKER = /\{([^}]*)\}/g;
const SCAN_RX = /^# *([a-z0-9]+) leaf ([0-9]+)( \(printed page ([^)]*)\))?/;

/**
 * `parse-page`: the header (`# key value...` comment lines; key "scan",
 * "box", "done", ...) and the printed lines (n . text), n counting from 1.
 */
export function parsePage(text: string): Page {
  const header: [string, HeaderValue][] = [];
  const lines: [number, string][] = [];
  let n = 1;
  for (const l of text.split("\n")) {
    const t = stringTrimRight(l);
    if (stringTrimBoth(t) === "") continue;
    if (t.startsWith("#")) {
      const m = SCAN_RX.exec(t);
      const words = stringTokenize(t.slice(1));
      if (m) header.push(["scan", [m[1], Number(m[2]), m[4] ?? null]]);
      else if (words.length) header.push([words[0], words.slice(1)]);
    } else {
      lines.push([n++, t]);
    }
  }
  return { header, lines };
}

/** `page-header`: the value of PAGE's first `# KEY` line, or null. */
export function pageHeader(page: Page, key: string): HeaderValue | null {
  const e = page.header.find(([k]) => k === key);
  return e ? e[1] : null;
}

/** `page-lines` */
export function pageLines(page: Page): [number, string][] {
  return page.lines;
}

/** A chapter label: a number, or the letter of a lettered section (Esther's A-F). */
export type Chapter = number | string;

/** A parsed marker (`parse-marker`); an unknown one is {k: "bad"}. */
export type Marker =
  | { k: "chapter"; n: Chapter; skip?: true }
  | { k: "verse"; n: number; kind: "plain" | "skip" | "again" | "title" }
  | { k: "verse"; n: number; kind: "letter"; letter: string }
  | { k: "common"; c: number; v: number; part: string }
  | { k: "para" }
  | { k: "stich" }
  | { k: "bad"; s: string };

/** One piece of a printed line: text, or a marker. */
export type Item = string | Marker;

/**
 * `parse-marker`: the marker inside {...}, or null. A common reference's
 * PART is "", a half-verse letter ("a" for {=31:48a}), or the rest of a
 * combined number as printed ("-31" for {=40:30-31}, ",36" for {=36:34,36};
 * ascending).
 */
export function parseMarker(s: string): Marker | null {
  let m: RegExpExecArray | null;
  if ((m = /^C([0-9]+)$/.exec(s))) return { k: "chapter", n: Number(m[1]) };
  if ((m = /^C([0-9]+)!$/.exec(s))) return { k: "chapter", n: Number(m[1]), skip: true };
  if ((m = /^C([A-Z])$/.exec(s))) return { k: "chapter", n: m[1] };
  if ((m = /^([0-9]+)$/.exec(s))) return { k: "verse", n: Number(m[1]), kind: "plain" };
  if ((m = /^([0-9]+)!$/.exec(s))) return { k: "verse", n: Number(m[1]), kind: "skip" };
  if ((m = /^([0-9]+)!!$/.exec(s))) return { k: "verse", n: Number(m[1]), kind: "again" };
  if ((m = /^([0-9]+)([a-z])$/.exec(s))) {
    return { k: "verse", n: Number(m[1]), kind: "letter", letter: m[2] };
  }
  if ((m = /^=([0-9]+):([0-9]+)([a-z]?|[a-z]?-[0-9]+|[a-z]?(,[0-9]+[a-z]?)+)$/.exec(s))) {
    const c = Number(m[1]);
    const v = Number(m[2]);
    const part = m[3];
    if (/[0-9]/.test(part)) {
      // The combined numbers must ascend: (apply < v rest).
      const rest = part
        .replaceAll("-", ",")
        .split(",")
        .slice(1)
        .map((x) => Number(x.replace(/[a-zA-Z]+$/, "")));
      const all = [v, ...rest];
      for (let i = 1; i < all.length; i++) if (!(all[i - 1] < all[i])) return null;
    }
    return { k: "common", c, v, part };
  }
  if (s === "P") return { k: "para" };
  if (s === "S" || s === "S1" || s === "S2") return { k: "stich" };
  if (s === "T") return { k: "verse", n: 1, kind: "title" };
  return null;
}

/** `line-items`: a printed line split into strings and markers (the strings between markers, "" included). */
export function lineItems(line: string): Item[] {
  const items: Item[] = [];
  let start = 0;
  for (const m of line.matchAll(MARKER)) {
    items.push(line.slice(start, m.index));
    items.push(parseMarker(m[1]) ?? { k: "bad", s: m[0] });
    start = m.index + m[0].length;
  }
  items.push(line.slice(start));
  return items;
}

/** `strip-sigla`: S without the witness marks ¶ and §. */
function stripSigla(s: string): string {
  return s.replace(/[¶§]/g, "");
}

/** S with every {...} marker removed. */
function stripMarkers(s: string): string {
  return s.replace(MARKER, "");
}

// ---- Verse tables ----------------------------------------------------------

type Event =
  { k: "line"; leaf: number; n: number } | { k: "text"; s: string } | { k: "hyphen" } | Marker;

/** A page with its leaf number, as the tools pass pages around: (leaf . page). */
export type LeafPage = [leaf: number, page: Page];

/** `book-events`: the pages as one flat list of events, in reading order. */
function bookEvents(pages: readonly LeafPage[]): Event[] {
  const evs: Event[] = [];
  for (const [leaf, page] of pages) {
    for (const [n, line] of page.lines) {
      const clean = stringTrimRight(stripSigla(line));
      evs.push({ k: "line", leaf, n });
      for (const it of lineItems(line))
        evs.push(typeof it === "string" ? { k: "text", s: it } : it);
      if (clean.endsWith("-")) evs.push({ k: "hyphen" });
    }
  }
  return evs;
}

/** A reference (c v part . flags): the common verse text is filed under. */
interface Ref {
  c: Chapter;
  v: number;
  part: string;
  explicit?: boolean;
  extra?: boolean;
}

/** A verse table's verse: a number, or a string like "48a", "4-5", "34,36b". */
export type VerseLabel = number | string;

/** A verse table row (chapter verse text). */
export type VerseRow = [chapter: Chapter, verse: VerseLabel, text: string];

/** `ref-key`: (chapter verse) of a reference. */
function refKey(ref: Ref): [Chapter, VerseLabel] {
  return ref.part === "" ? [ref.c, ref.v] : [ref.c, `${ref.v}${ref.part}`];
}

/** A problem: (leaf line severity message). */
export type Problem = [leaf: number, line: number, severity: "fail" | "warn", message: string];

/**
 * `book-verses`: rows (chapter verse text) in the common numbering, from
 * PAGES ((leaf . page) in order). Swete's own verse {N} sets the reference
 * to his chapter:N; {=c:v} (or {=c:va}, a half verse) overrides it until his
 * next verse marker. Consecutive text under one reference is one row; rows
 * stay in printed order. Hyphenated line ends are joined; ¶ § and markers
 * are dropped. Returns [rows, problems].
 */
export function bookVerses(pages: readonly LeafPage[]): [VerseRow[], Problem[]] {
  const rows: VerseRow[] = [];
  const problems: Problem[] = [];
  let ch: Chapter | null = null;
  let ref: [Chapter, number, string] | null = null;
  let text = "";
  let join = false;
  let where: [number, number] = [0, 0];
  const flush = () => {
    const t = squeeze(text);
    // Text is only gathered under a reference, so REF is set when T is not empty.
    if (t === "" || ref === null) return;
    const key = refKey({ c: ref[0], v: ref[1], part: ref[2] });
    const top = rows[rows.length - 1];
    if (top && top[0] === key[0] && top[1] === key[1]) top[2] = `${top[2]} ${t}`;
    else rows.push([key[0], key[1], t]);
  };
  for (const ev of bookEvents(pages)) {
    switch (ev.k) {
      case "line":
        where = [ev.leaf, ev.n];
        break;
      case "hyphen":
        join = true;
        break;
      case "text": {
        const s = squeeze(stripSigla(ev.s));
        if (s === "") break;
        if (!ref) {
          join = false;
          problems.push([
            where[0],
            where[1],
            "fail",
            `text before any verse marker: ${writeString(s)} (a page that starts mid-verse needs the page before it)`,
          ]);
          break;
        }
        if (text === "") text = s;
        else if (join) text = dropLast(stringTrimRight(text)) + s;
        else text = `${text} ${s}`;
        join = false;
        break;
      }
      case "chapter":
        ch = ev.n;
        break;
      case "verse":
        // A title line continuing the title already under way.
        if (ev.kind === "title" && ch !== null && ref && ref[0] === ch) break;
        if (ch !== null) {
          flush();
          ref = [ch, ev.n, ev.kind === "letter" ? ev.letter : ""];
          text = "";
          join = false;
        } else {
          problems.push([
            where[0],
            where[1],
            "fail",
            `verse {${ev.n}} before any {C<n>} chapter marker`,
          ]);
        }
        break;
      case "common":
        flush();
        ref = [ev.c, ev.v, ev.part];
        text = "";
        join = false;
        break;
      default:
        break;
    }
  }
  flush();
  return [rows.map(([c, v, t]) => [c, v, t.normalize("NFC")]), problems];
}

/**
 * A versification.tsv range: Swete's chapter (or a lettered section's
 * letter), first and last verse, the common chapter and first verse, and
 * whether the common verse is lettered (`1:1a`: the range becomes our
 * lettered verses 1:1a, 1:1b ... after 1:1, as Esther's additions).
 */
export type Range = [
  chapter: Chapter,
  from: number,
  to: number,
  englishChapter: number,
  englishFirst: number,
  lettered?: boolean,
];

/**
 * `parse-versification-row`: a versification.tsv row (book from to english)
 * as a Range, or null when it is malformed. FROM and TO are c:v in one
 * chapter (or one lettered section, `A:1`), ENGLISH is c:v or c:va.
 */
export function parseVersificationRow(row: readonly string[]): Range | null {
  const [, from, to, english] = row;
  const f = /^([0-9]+|[A-Z]):([0-9]+)$/.exec(from ?? "");
  const t = /^([0-9]+|[A-Z]):([0-9]+)$/.exec(to ?? "");
  const e = /^([0-9]+):([0-9]+)(a?)$/.exec(english ?? "");
  if (!f || !t || !e || f[1] !== t[1] || Number(f[2]) > Number(t[2])) return null;
  const c = /^[0-9]+$/.test(f[1]) ? Number(f[1]) : f[1];
  return e[3] === "a"
    ? [c, Number(f[2]), Number(t[2]), Number(e[1]), Number(e[2]), true]
    : [c, Number(f[2]), Number(t[2]), Number(e[1]), Number(e[2])];
}

/** `verse-letters`: our letters for the Ith lettered verse: a ... z, then aa, bb ... (Esth 4:17aa). */
export function verseLetters(i: number): string {
  return String.fromCharCode(97 + (i % 26)).repeat(Math.floor(i / 26) + 1);
}

/**
 * `common-verse`: chapter C verse V of Swete's as the common reference
 * RANGES give it (unchanged outside them). Every number in a verse ("48a",
 * "4-5") shifts by the same amount; a lettered range gives our letters.
 */
export function commonVerse(
  c: Chapter,
  v: VerseLabel,
  ranges: readonly Range[]
): [Chapter, VerseLabel] {
  const n = typeof v === "number" ? v : Number(/^[0-9]+/.exec(v)?.[0]);
  const range = ranges.find(([rc, from, to]) => rc === c && from <= n && n <= to);
  if (!range) return [c, v];
  const [, from, , ec, ev, lettered] = range;
  if (lettered) return [ec, `${ev}${verseLetters(n - from)}`];
  const shift = ev - from;
  return [
    ec,
    typeof v === "number" ? v + shift : v.replace(/[0-9]+/g, (d) => String(Number(d) + shift)),
  ];
}

/**
 * `english-numbering`: ROWS with the verses that fall in RANGES renumbered
 * to the English chapter division. Every number in a verse ("48a", "4-5")
 * shifts by the same amount. Consecutive rows that land on one English
 * verse are joined (Hebrew Num 25:19 + 26:1 = English 26:1).
 */
export function englishNumbering(rows: readonly VerseRow[], ranges: readonly Range[]): VerseRow[] {
  const mapped: VerseRow[] = rows.map((r) => {
    const [c, v, text] = r;
    const [ec, ev] = commonVerse(c, v, ranges);
    return [ec, ev, text];
  });
  // fold-right: from the end, a row joins the one after it on the same verse.
  const out: VerseRow[] = [];
  for (let i = mapped.length - 1; i >= 0; i--) {
    const r = mapped[i];
    const head = out[out.length - 1];
    if (head && head[0] === r[0] && head[1] === r[1]) {
      out[out.length - 1] = [head[0], head[1], `${r[2]} ${head[2]}`];
    } else {
      out.push(r);
    }
  }
  return out.reverse();
}

// ---- Validation ------------------------------------------------------------

const ALLOWED_PUNCT = new Set(chars(".,·;:᾽()[]¶§- "));
const KERAIA = "ʹ"; // what NFC makes of U+0374 GREEK NUMERAL SIGN: ιβʹ = 12

/**
 * `bad-chars`: the characters of S that are neither Greek letters or
 * diacritics nor allowed punctuation, each once. The keraia is allowed only
 * right after a Greek letter.
 */
function badChars(s: string): string[] {
  const cs = chars(s);
  const out: string[] = [];
  cs.forEach((c, i) => {
    const prev = i > 0 ? cs[i - 1] : null;
    const ok =
      ALLOWED_PUNCT.has(c) ||
      (isGreekChar(c) && c !== ";" && c !== "·" && c !== "΄") ||
      combining(c) ||
      (c === KERAIA && prev !== null && isGreekChar(prev) && isCharAlphabetic(prev));
    if (!ok && !out.includes(c)) out.push(c);
  });
  return out;
}

function isNumbered(ref: Ref): boolean {
  return typeof ref.c === "number";
}

function refLess(a: Ref, b: Ref): boolean {
  return (a.c as number) < (b.c as number) || ((a.c as number) === (b.c as number) && a.v < b.v);
}

function refText(ref: Ref): string {
  const [c, v] = refKey(ref);
  return `${c}:${v}`;
}

function isDone(page: Page): boolean {
  return pageHeader(page, "done") !== null;
}

/** A ref's first three fields as `(take ref 3)` compares them. */
function sameRef3(a: Ref, b: Ref): boolean {
  return a.c === b.c && a.v === b.v && a.part === b.part;
}

/** Display of a value the Guile code formats with ~a (a symbol, a number, a string, #f). */
function show(x: string | number | null): string {
  return x === null ? "#f" : String(x);
}

/**
 * `book-problems`: problems in PAGES ((leaf . page), in order) as (leaf
 * line severity message), sorted by leaf and line. Sequence checks restart
 * after a gap in the leaves. FIRST-LEAF / LAST-LEAF (or null) say whether
 * the book's opening and end are present.
 */
export function bookProblems(
  pages: readonly LeafPage[],
  firstLeaf: number | null,
  lastLeaf: number | null,
  step: number
): Problem[] {
  const lineProblems = (leaf: number, page: Page): Problem[] =>
    page.lines.flatMap(([n, line]): Problem[] => {
      const text = stripMarkers(line);
      const out: Problem[] = [];
      if (line !== line.normalize("NFC")) {
        out.push([leaf, n, "fail", "not NFC: rewrite the line in composed (NFC) form"]);
      }
      const cs = badChars(text);
      if (cs.length) {
        out.push([
          leaf,
          n,
          "fail",
          `non-Greek character${cs.length > 1 ? "s" : ""} ${cs
            .map((c) => `${c} (U+${(c.codePointAt(0) ?? 0).toString(16).toUpperCase()})`)
            .join(
              ", "
            )}: read the image again (Latin look-alikes, stray digits?; a numeral's keraia is ʹ U+02B9, right after its letters)`,
        ]);
      }
      for (const it of lineItems(line)) {
        if (typeof it !== "string" && it.k === "bad") {
          out.push([
            leaf,
            n,
            "fail",
            `unknown marker ${it.s} (use {C3} {CA} {7} {7!} {7!!} {7a} {=2:25} {=31:48a} {=40:30-31} {=36:34,36} {P} {S} {S1} {S2} {T}; combined numbers ascend)`,
          ]);
        }
      }
      return out;
    });

  const headerProblems = (leaf: number, page: Page): Problem[] => {
    const out: Problem[] = [];
    const scan = pageHeader(page, "scan");
    if (scan && scan.length >= 2) {
      if (scan[1] !== leaf) {
        out.push([
          leaf,
          0,
          "fail",
          `header says leaf ${show(scan[1])} but the file is leaf ${leaf}`,
        ]);
      }
    } else {
      out.push([
        leaf,
        0,
        "fail",
        "missing the first header line `# <scan> leaf NNNN (printed page P)`",
      ]);
    }
    const box = pageHeader(page, "box");
    if (!(
      box &&
      box.length === 4 &&
      box.every((x) => typeof x === "string" && stringToNumber(x) !== null)
    )) {
      out.push([leaf, 0, "fail", "missing `# box Y0 Y1 X0 X1`: run npm run gsb:swete -- box"]);
    }
    if (page.lines.length === 0) out.push([leaf, 0, "fail", "no text lines"]);
    return out;
  };

  // The duplicate checks span the whole book, so a verse given twice is
  // caught even across a missing or unfinished leaf.
  // (c v) -> ((part leaf line) ...): common references that have text
  const seen = new EqualMap<readonly [Chapter, number | string], [string, [number, number]][]>();
  // (chapter verse) -> (leaf line): Swete's own numbers met
  const sweteSeen = new EqualMap<readonly [Chapter, number | string], [number, number]>();

  // Sequence checks over the events of one run of consecutive leaves.
  const runProblems = (run: readonly LeafPage[]): Problem[] => {
    const opens = firstLeaf !== null && run[0][0] === firstLeaf;
    const ends = lastLeaf !== null && run[run.length - 1][0] === lastLeaf;
    let lastLetter: string | null = null;
    let numbered: [Chapter, V] | null = null;
    let inTitle = false;
    // a {T} title inside a chapter (Odes IVb): its verse number must follow on its line
    let sectionTitle = false;

    type V = number | "after-chapter" | "after-title" | null;
    let where: [number, number] = [0, 0];
    let ch: Chapter | null = null;
    let v: V = null;
    let ref: Ref | null = null;
    let lastRef: Ref | null = null;
    let pendingText = false;
    let depth: number | null = opens ? 0 : null;
    let hyphen = false;
    let reopened = false;
    const acc: Problem[] = [];
    const add = (sev: "fail" | "warn", msg: string) => acc.push([where[0], where[1], sev, msg]);
    const seq = (msg: string) => add("fail", msg);

    const duplicate = (r: Ref, at: [number, number]): string | null => {
      const { c, v: rv, part } = r;
      let li = 0;
      const pcs = chars(part);
      while (li < pcs.length && isCharAlphabetic(pcs[li])) li++;
      const lead = pcs.slice(0, li).join("");
      const rest = pcs.slice(li).join("");
      let members: [number | string, string][];
      if (r.extra) {
        members = [[`${rv}${part}`, ""]];
      } else if (rest.startsWith("-")) {
        const to = Number(rest.slice(1));
        members = [[rv, lead]];
        for (let n = rv + 1; n < rv + 1 + (to - rv); n++) members.push([n, ""]);
      } else if (rest.startsWith(",")) {
        members = [
          [rv, lead],
          ...rest
            .split(",")
            .slice(1)
            .map((x): [number, string] => {
              const n = x.replace(/[a-zA-Z]+$/, "");
              return [Number(n), x.slice(n.length)];
            }),
        ];
      } else {
        members = [[rv, part]];
      }
      const clashes: [number | string, [string, [number, number]]][] = [];
      for (const [m, letter] of members) {
        const before = seen.get([c, m]) ?? [];
        const clash = before.find(([l]) => l === letter || l === "" || letter === "");
        seen.set([c, m], [[letter, at], ...before]);
        if (clash) clashes.push([m, clash]);
      }
      if (clashes.length === 0) return null;
      const [m, [, [cl, cn]]] = clashes[0];
      return `common reference ${refText(r)} again (${c}:${m} already at leaf ${cl} line ${cn}): each common verse or half verse is given once per book; a {=c:v} marker is wrong, or Swete prints the number twice and the halves need letters ({=${c}:${m}a} ... {=${c}:${m}b})`;
    };

    for (const ev of bookEvents(run)) {
      switch (ev.k) {
        case "line":
          where = [ev.leaf, ev.n];
          hyphen = false;
          break;
        case "stich":
          inTitle = false;
          break;
        case "hyphen":
          hyphen = true;
          break;
        case "chapter": {
          if (typeof ev.n === "string") {
            // A lettered section {CA}..{CF}: letters run A, B, C ...; the
            // numbered chapter and its last verse are kept for a resume.
            const l = ev.n;
            const want =
              lastLetter !== null
                ? String.fromCodePoint((lastLetter.codePointAt(0) ?? 0) + 1)
                : opens
                  ? "A"
                  : l;
            if (typeof ch === "number") numbered = [ch, v];
            lastLetter = l;
            ch = l;
            v = "after-chapter";
            if (l !== want) {
              seq(
                `lettered section {C${l}} where {C${want}} is expected (Swete's sections run A, B, C ...)`
              );
            }
          } else {
            const n = ev.n;
            reopened = ev.skip === true;
            const base: Chapter | null =
              typeof ch === "string" ? (numbered ? numbered[0] : null) : ch;
            if (
              (typeof ch === "string" && numbered && n === numbered[0]) ||
              (ch === null && !opens && pendingText)
            ) {
              v = ch !== null ? (numbered as [Chapter, V])[1] : null;
              ch = n;
            } else {
              const old = ch;
              ch = n;
              v = "after-chapter";
              if (ev.skip && base !== null && n === (base as number) + 1) {
                seq(
                  `{C${n}!} marks Swete's chapter as out of sequence, but it follows ${base}: write {C${n}}`
                );
              } else if (!ev.skip && base !== null && n !== (base as number) + 1) {
                seq(
                  `Swete chapter {C${n}} after chapter ${base}${typeof old === "string" ? ` (a chapter resumed after section ${old} is {C${base}})` : ""}`
                );
              } else if (base === null && old === null && opens && n !== 1) {
                add("fail", `book opens with {C${n}}, expected {C1}`);
              }
            }
          }
          break;
        }
        case "verse": {
          const n = ev.n;
          if (ev.kind === "title") {
            // {T}, a psalm title: right after {Cn} it starts verse 1; later
            // lines of the title (or a leaf that starts in one) continue it.
            if (v === "after-chapter") {
              inTitle = true;
              v = "after-title";
              ref = { c: ch as Chapter, v: 1, part: "" };
            } else if (v === "after-title" || v === null || inTitle) {
              inTitle = true;
            } else {
              // A title inside a chapter (Swete's Ode IVb): it opens the
              // verse whose number follows it on the line ({T}{9!!}).
              inTitle = true;
              sectionTitle = true;
            }
          } else if (ev.kind === "letter") {
            sectionTitle = false;
            // Swete's own lettered verse {42a}: only after his {42} (or
            // another letter of it); V stays 42, so {43} runs on.
            const l = ev.letter;
            const key = [ch as Chapter, `${n}${l}`] as const;
            const again = ch !== null ? (sweteSeen.get(key) ?? null) : null;
            if (ch !== null) sweteSeen.set(key, where);
            ref = ch !== null ? { c: ch, v: n, part: l, explicit: true, extra: true } : null;
            if (again) {
              seq(
                `Swete verse {${n}${l}} again in chapter ${show(ch)} (already at leaf ${again[0]} line ${again[1]}): misread letter?`
              );
            } else if (v !== null && v !== n) {
              seq(
                `Swete verse {${n}${l}} after {${v}}: a lettered verse follows its own number ({${n}} ... {${n}${l}})`
              );
            }
          } else if (ev.kind === "again") {
            sectionTitle = false;
            // {31!!}: a number Swete prints a second time in this chapter.
            const before = ch !== null ? (sweteSeen.get([ch, n]) ?? null) : null;
            v = n;
            ref = ch !== null ? { c: ch, v: n, part: "", explicit: true } : null;
            // A chapter reopened out of sequence ({C36!}) may resume a number
            // printed before, on a leaf this run need not hold (Sirach 36:16b).
            if (!(before || ch === null || reopened)) {
              seq(
                `{${n}!!} marks a number Swete prints a second time, but chapter ${show(ch)} has no {${n}} before it`
              );
            }
          } else {
            sectionTitle = false;
            const skip = ev.kind === "skip";
            const again = ch !== null ? (sweteSeen.get([ch, n]) ?? null) : null;
            // after a title, {1} opens the chapter and {2} follows it
            const pv: V = v === "after-title" ? (n === 1 ? "after-chapter" : 1) : v;
            if (ch !== null) sweteSeen.set([ch, n], where);
            v = n;
            ref =
              ch !== null
                ? skip
                  ? { c: ch, v: n, part: "", explicit: true }
                  : { c: ch, v: n, part: "" }
                : null;
            if (again) {
              seq(
                `Swete verse {${n}} again in chapter ${show(ch)} (already at leaf ${again[0]} line ${again[1]}): misread number?`
              );
            } else if (pv === "after-chapter") {
              if (n === 1 && skip) {
                seq(
                  `{1!} marks Swete's number as out of sequence, but it opens chapter ${show(ch)}: write {1}`
                );
              } else if (!(n === 1 || skip)) {
                seq(
                  `Swete chapter ${show(ch)} starts with verse {${n}}, expected {1} (if Swete really prints ${n} first, write {${n}!})`
                );
              }
            } else if (typeof pv === "number" && skip && n === pv + 1) {
              seq(
                `{${n}!} marks Swete's number as out of sequence, but it follows {${pv}}: write {${n}}`
              );
            } else if (typeof pv === "number" && !skip && n !== pv + 1) {
              seq(
                `Swete verse {${n}} after {${pv}}: misread number or missing marker (if Swete really prints ${n} here, skipping or out of order, write {${n}!})`
              );
            }
          }
          break;
        }
        case "common":
          ref = { c: ev.c, v: ev.v, part: ev.part, explicit: true };
          break;
        case "text": {
          const s = squeeze(stripSigla(ev.s));
          if (s === "") break;
          if (sectionTitle) {
            sectionTitle = false;
            seq(
              `{T} (a title) after verse {${show(v)}}: a title stands right after its {C${show(ch)}}, or, inside a chapter, before the number of the verse it opens on the same line ({T}{9!!})`
            );
          }
          if (!ref || (lastRef && sameRef3(ref, lastRef))) {
            // the same reference running on
          } else {
            const msg = duplicate(ref, where);
            if (msg !== null) {
              add("fail", msg);
            } else if (!(isNumbered(ref) && (!lastRef || isNumbered(lastRef)))) {
              // Into, out of or inside a lettered section: no order warnings.
            } else if (
              !ref.explicit &&
              lastRef &&
              lastRef.explicit &&
              ref.c !== lastRef.c &&
              ref.v !== 1
            ) {
              add(
                "warn",
                `Swete's verse ${refText(ref)} has no {=c:v}, so it falls back to his own number, after common ${refText(lastRef)}: if the margin prints no parenthesized number beside it, run it on ({=${refText(lastRef)}})`
              );
            } else if (ref.explicit || (lastRef && lastRef.explicit)) {
              // An explicit {=c:v} may go anywhere.
            } else if (lastRef && !refLess(lastRef, ref)) {
              add(
                "warn",
                `common reference ${refText(ref)} comes after ${refText(lastRef)}: a {=c:v} marker is wrong or missing?`
              );
            } else if (lastRef && ref.c === lastRef.c && ref.v > 1 + lastRef.v) {
              add(
                "warn",
                `common reference jumps from ${lastRef.c}:${lastRef.v} to ${ref.c}:${ref.v}: check the margin for a parenthesized number`
              );
            } else if (lastRef && (ref.c as number) > (lastRef.c as number) && ref.v !== 1) {
              add(
                "warn",
                `common chapter ${ref.c} starts at verse ${ref.v}: check the margin for a parenthesized number`
              );
            }
          }
          for (const b of chars(s)) {
            if (b === "[") {
              if (depth !== null && depth > 0) {
                depth += 1;
                acc.push([
                  where[0],
                  where[1],
                  "fail",
                  "[ inside [ ]: brackets do not nest in Swete",
                ]);
              } else {
                depth = 1;
              }
            } else if (b === "]") {
              if (depth === null)
                depth = 0; // opened on a page before this run
              else if (depth === 0)
                acc.push([where[0], where[1], "fail", "] without an opening ["]);
              else depth -= 1;
            }
          }
          lastRef = ref ?? lastRef;
          pendingText = true;
          break;
        }
        default:
          break;
      }
    }
    if (ends && hyphen) acc.push([where[0], where[1], "fail", "book ends in a hyphen"]);
    if (ends && depth !== null && depth > 0)
      acc.push([where[0], where[1], "fail", "a [ is never closed"]);
    return acc;
  };

  // Split into runs of consecutive leaves (leaf, leaf+step, ...). A leaf
  // not yet done ends its run: its text may be partial.
  const runs: LeafPage[][] = [];
  for (let i = pages.length - 1; i >= 0; i--) {
    const p = pages[i];
    const first = runs[0];
    if (first && p[0] + step === first[0][0] && isDone(p[1])) first.unshift(p);
    else runs.unshift([p]);
  }

  const all: Problem[] = [
    ...pages.flatMap(([leaf, page]) => [
      ...headerProblems(leaf, page),
      ...lineProblems(leaf, page),
    ]),
    ...runs.flatMap(runProblems),
    // Say where the order checks were cut short.
    ...pages.slice(0, -1).flatMap(([pl, pp], i): Problem[] => {
      const q = pages[i + 1];
      return pl + step === q[0] && !isDone(pp)
        ? [
            [
              q[0],
              0,
              "warn",
              `order checks against earlier leaves skipped: leaf ${pl} is unfinished (they run once it is done)`,
            ],
          ]
        : [];
    }),
    // Text before the first marker is only an error when the book's opening is here.
    ...(pages.length && firstLeaf !== null && pages[0][0] === firstLeaf
      ? bookVerses(pages)[1]
      : []),
  ];
  return all.sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
}

// ---- hOCR ------------------------------------------------------------------
// A word is (x0 y0 x1 y1 text); a line is (y0 y1 words).

export type Word = [x0: number, y0: number, x1: number, y1: number, text: string];
export type OcrLine = [y0: number, y1: number, words: Word[]];

const LINE_RX =
  /class=['"]ocr_(line|textfloat|header|caption)['"][^>]*title=['"]bbox ([0-9]+) ([0-9]+) ([0-9]+) ([0-9]+)/g;
const WORD_RX =
  /class=['"]ocrx_word['"][^>]*title=['"]bbox ([0-9]+) ([0-9]+) ([0-9]+) ([0-9]+)[^>]*>/g;
const TAG_RX = /<[^>]*>/g;

function unescape(s: string): string {
  const pairs: [string, string][] = [
    ["&lt;", "<"],
    ["&gt;", ">"],
    ["&quot;", '"'],
    ["&#39;", "'"],
    ["&apos;", "'"],
    ["&amp;", "&"],
  ];
  return pairs.reduce((t, [a, b]) => replaceAll(t, a, b), s);
}

function hocrWords(chunk: string): Word[] {
  const out: Word[] = [];
  for (const m of chunk.matchAll(WORD_RX)) {
    const start = m.index + m[0].length;
    const e = chunk.indexOf("</span>", start);
    const end = e === -1 ? chunk.length : e;
    const text = stringTrimBoth(unescape(chunk.slice(start, end).replace(TAG_RX, "")));
    if (text !== "") out.push([Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), text]);
  }
  return out;
}

/** `hocr-lines`: the text lines of a one-page hOCR document. */
export function hocrLines(str: string): OcrLine[] {
  const ms = Array.from(str.matchAll(LINE_RX));
  const out: OcrLine[] = [];
  ms.forEach((m, i) => {
    const end = i + 1 < ms.length ? ms[i + 1].index : str.length;
    const words = hocrWords(str.slice(m.index + m[0].length, end));
    if (words.length) out.push([Number(m[3]), Number(m[5]), words]);
  });
  return out;
}

const wtext = (w: Word) => w[4];

function lineText(l: OcrLine): string {
  return l[2].map(wtext).join(" ");
}

function count<T>(xs: readonly T[], pred: (x: T) => boolean): number {
  let n = 0;
  for (const x of xs) if (pred(x)) n++;
  return n;
}

function greekCount(s: string): number {
  return count(chars(s), isGreekChar);
}

/** `greek-line?`: enough Greek to be text rather than accent-row junk or Latin apparatus. */
function isGreekLine(text: string): boolean {
  const cs = chars(text);
  const g = count(cs, isGreekChar);
  // (>= g (* 3/4 ...)) and (* 3/5 ...) are exact in Guile: compared as integers.
  return (
    g >= 5 &&
    4 * g >= 3 * Math.max(1, count(cs, isCharAlphabetic)) &&
    5 * g >= 3 * count(cs, (c) => !isCharWhitespace(c))
  );
}

/** The main-text box (y0 y1 x0 x1) in page pixels. */
export type Box = [y0: number, y1: number, x0: number, x1: number];

function minOf(xs: readonly number[]): number {
  return xs.reduce((a, b) => (b < a ? b : a));
}
function maxOf(xs: readonly number[]): number {
  return xs.reduce((a, b) => (b > a ? b : a));
}

/**
 * `main-text-lines`: the main-text lines of hOCR LINES inside BOX, top to
 * bottom: words whose left edge is in [x0, x1) and whose middle is in
 * [y0, y1], lines with too little Greek dropped, lines that overlap
 * vertically by more than half the shorter one's height merged (the
 * Greek-richer line's words win, the other's fill horizontal gaps).
 */
export function mainTextLines(lines: readonly OcrLine[], box: Box): OcrLine[] {
  const [Y0, Y1, X0, X1] = box;
  const inside = (w: Word) =>
    X0 <= w[0] && w[0] < X1 && 2 * Y0 <= w[1] + w[3] && w[1] + w[3] <= 2 * Y1;
  const kept: OcrLine[] = [];
  for (const l of lines) {
    const ws = l[2].filter(inside);
    if (ws.length && isGreekLine(ws.map(wtext).join(" "))) {
      kept.push([minOf(ws.map((w) => w[1])), maxOf(ws.map((w) => w[3])), ws]);
    }
  }
  const mid = (l: OcrLine) => l[0] + l[1];
  const sorted = [...kept].sort((a, b) => mid(a) - mid(b));
  const acc: OcrLine[] = [];
  for (const l of sorted) {
    const prev = acc[acc.length - 1];
    if (
      prev &&
      2 * (Math.min(l[1], prev[1]) - Math.max(l[0], prev[0])) >
        Math.min(l[1] - l[0], prev[1] - prev[0])
    ) {
      const rich = greekCount(lineText(prev)) >= greekCount(lineText(l)) ? prev : l;
      const poor = rich === prev ? l : prev;
      const fill = poor[2].filter((w) => rich[2].every((v) => w[2] <= v[0] || w[0] >= v[2]));
      acc[acc.length - 1] = [rich[0], rich[1], [...rich[2], ...fill]];
    } else {
      acc.push(l);
    }
  }
  return acc.map((l) => [l[0], l[1], [...l[2]].sort((a, b) => a[0] - b[0])]);
}

function percentile(xs: readonly number[], p: number): number {
  const v = [...xs].sort((a, b) => a - b);
  if (v.length === 0) throw new Error("vector-ref: index out of range (percentile of nothing)");
  return v[Math.min(v.length - 1, Math.floor(p * v.length))];
}

/**
 * `suggest-box`: a first guess at the main-text box (y0 y1 x0 x1) from all
 * hOCR LINES of a page, or null. The core is the Greek lines of five or
 * more words, mostly accented and without the apparatus's lemma brackets,
 * from the first such line to the end of the longest run of them; it then
 * grows to neighbors at the normal line spacing that are at least 40%
 * accented, and to a mostly accented line after a paragraph gap. The left
 * edge comes from words of three or more Greek letters, a little loose;
 * the right from the longest such lowercase word's line. Always check it
 * by eye.
 */
export function suggestBox(lines: readonly OcrLine[], width: number, height: number): Box | null {
  const accented = (w: Word) => chars(wtext(w).normalize("NFD")).some(combining);
  const greekWords = (l: OcrLine) => l[2].filter((w) => greekCount(wtext(w)) >= 2);
  const apparatus = (l: OcrLine) => count(chars(lineText(l)), (c) => c === "]") >= 2;
  const caps = (l: OcrLine) => greekWords(l).every((w) => !chars(wtext(w)).some(isCharLowerCase));
  const all = mainTextLines(lines, [0, height, 0, width]);
  const good = all.filter(
    (l) =>
      l[2].length >= 5 &&
      isGreekLine(lineText(l)) &&
      4 * count(l[2], accented) >= 3 * l[2].length &&
      !apparatus(l)
  );
  if (good.length < 2) return null;
  const pitch = percentile(
    good.slice(0, -1).map((a, i) => good[i + 1][0] - a[0]),
    0.5
  );
  // Runs of good lines no more than six lines apart.
  const runs: OcrLine[][] = [];
  for (let i = good.length - 1; i >= 0; i--) {
    const l = good[i];
    if (runs.length && runs[0][0][0] - l[0] < 6 * pitch) runs[0].unshift(l);
    else runs.unshift([l]);
  }
  let longest = runs[0];
  for (const r of runs) if (r.length > longest.length) longest = r;
  const core = runs.slice(0, runs.indexOf(longest) + 1).flat();
  const isText = (l: OcrLine) =>
    greekWords(l).length > 0 &&
    isGreekLine(lineText(l)) &&
    !apparatus(l) &&
    !caps(l) &&
    5 * count(l[2], accented) >= 2 * l[2].length;
  // A line two-thirds accented may stand further off, after a paragraph
  // gap; the apparatus below is mostly unaccented.
  const isMain = (l: OcrLine) =>
    l[2].length >= 5 &&
    isText(l) &&
    3 * count(l[2], accented) >= 2 * l[2].length &&
    !lineText(l).includes("]");
  const near = (gap: number, l: OcrLine) =>
    gap < 0.45 * pitch ? isText(l) : gap < 1.3 * pitch && isMain(l);
  let top = minOf(core.map((l) => l[0]));
  let bot = maxOf(core.map((l) => l[1]));
  for (;;) {
    const above = all.find((l) => l[1] < top && near(top - l[1], l));
    const below = all.find((l) => l[0] > bot && near(l[0] - bot, l));
    if (!above && !below) break;
    if (above) top = above[0];
    if (below) bot = below[1];
  }
  const lefts: number[] = [];
  const rights: number[] = [];
  // A right edge is a real word's: lowercase, at least 10 px a letter (not
  // a chapter numeral in the margin, nor gutter specks read as letters).
  const isWord = (w: Word) => /\p{Ll}/u.test(wtext(w)) && w[2] - w[0] >= 10 * greekCount(wtext(w));
  for (const l of all) {
    const ws = l[2].filter((w) => greekCount(wtext(w)) >= 3);
    if (ws.length && l[0] >= top && l[1] <= bot) {
      lefts.push(minOf(ws.map((w) => w[0])));
      rights.push(...ws.filter(isWord).map((w) => w[2]));
    }
  }
  // The longest line sets the right edge (poetry has few full lines).
  return [
    Math.max(0, top - 25),
    Math.min(height, bot + 25),
    Math.max(0, percentile(lefts, 0.1) - 25),
    rights.length ? Math.min(width, maxOf(rights) + 20) : width,
  ];
}

// ---- Indentation hints -----------------------------------------------------

/** `verse-line?`: a poetry line ({S} {S1} {S2}) or a psalm title line ({T}). */
function isVerseLine(line: string): boolean {
  return /\{(S[12]?|T)\}/.test(line);
}

/**
 * `indent-hints`: notes on lines the scan indents (a paragraph) without
 * {P}, or {P} lines it does not indent, from OCR main-text LINES, when their
 * count matches PAGE's.
 */
export function indentHints(lines: readonly OcrLine[], page: Page): string[] {
  const plines = page.lines;
  if (lines.length === 0 || lines.length !== plines.length) return [];
  const firstWord = (l: OcrLine) => l[2].find((w) => greekCount(wtext(w)) >= 2) ?? l[2][0];
  const x0s = lines.map((l) => firstWord(l)[0]);
  const left = percentile(x0s, 0.25);
  const em =
    1.4 *
    percentile(
      lines.map((l) => l[1] - l[0]),
      0.5
    );
  const letters = (s: string) => chars(baseLetters(s)).filter(isCharAlphabetic).join("");
  const toks = pageTokens(page);
  const ours = (n: number) => toks.find((t) => t[1] === n)?.[0] ?? null;
  const sameStart = (l: OcrLine, n: number) => {
    const o = letters(wtext(firstWord(l)));
    const t = ours(n);
    const c = t === null ? null : letters(t);
    return c !== null && c !== "" && o !== "" && (o.endsWith(c) || c.endsWith(o));
  };
  const out: string[] = [];
  lines.forEach((l, i) => {
    const x = x0s[i];
    const pl = plines[i];
    const xAbove = i > 0 ? x0s[i - 1] : null;
    const xBelow = i + 1 < x0s.length ? x0s[i + 1] : null;
    const plAbove = i > 0 ? plines[i - 1] : null;
    const plBelow = i + 1 < plines.length ? plines[i + 1] : null;
    const indented =
      x - left > em && ![xAbove, xBelow].some((n) => n !== null && Math.abs(x - n) < em / 2);
    const para = pl[1].includes("{P}");
    const stich = isVerseLine(pl[1]);
    const proseNbrs: number[] = [];
    for (const [n, p] of [
      [xAbove, plAbove],
      [xBelow, plBelow],
    ] as const) {
      if (n !== null && p !== null && !isVerseLine(p[1])) proseNbrs.push(n);
    }
    const flushP = proseNbrs.length > 0 && x - minOf(proseNbrs) <= em / 2;
    if (
      indented &&
      !(para || stich) &&
      pl[0] > 1 &&
      sameStart(l, pl[0]) &&
      !/^\{[0-9]+!?\}/.test(pl[1])
    ) {
      out.push(
        `line ${pl[0]} looks indented in the scan: a new paragraph? (add {P} at its start, or {S} for a line of poetry)`
      );
    } else if (para && !stich && flushP) {
      out.push(`line ${pl[0]} has {P} but does not look indented: check the image`);
    }
  });
  return out;
}

// ---- Collation -------------------------------------------------------------

// Spacing breathings/accents OCR writes before a capital, as combining marks.
const BREATHING: Record<string, string> = {
  "᾿": "̓",
  "’": "̓",
  "'": "̓",
  "῾": "̔",
  "‘": "̔",
  "῎": "̓́",
  "῍": "̓̀",
  "῏": "̓͂",
  "῞": "̔́",
  "῝": "̔̀",
  "῟": "̔͂",
};

/**
 * `ocr-normalize`: NFC, with a spacing breathing before a capital put on
 * the capital (᾿Α -> Ἀ) and an apostrophe-like mark ending a word made the
 * elision mark ᾽.
 */
export function ocrNormalize(s: string): string {
  const cs = chars(s.normalize("NFD"));
  const acc: string[] = [];
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    const next = cs[i + 1];
    const marks = BREATHING[c];
    if (marks !== undefined && next !== undefined && isGreekChar(next) && isCharUpperCase(next)) {
      acc.push(next, ...chars(marks));
      i++;
    } else {
      acc.push(c);
    }
  }
  const t = acc.join("").normalize("NFC");
  const last = lastChar(t);
  return cpLength(t) > 1 && (last === "’" || last === "'" || last === "᾿") ? dropLast(t) + "᾽" : t;
}

/** A token of our reading: (text line at-verse?). */
export type PageToken = [text: string, line: number, atVerse: boolean];

/**
 * `page-tokens`: our reading as tokens (text line at-verse?): markers and
 * ¶ § removed; AT-VERSE? when a verse marker stands right before the token.
 */
export function pageTokens(page: Page): PageToken[] {
  const out: PageToken[] = [];
  for (const [n, line] of page.lines) {
    let atVerse = false;
    for (const it of lineItems(line)) {
      if (typeof it === "string") {
        const stripped = stripSigla(it);
        stringTokenize(stripped.normalize("NFC")).forEach((t, i) => {
          out.push([t, n, atVerse && i === 0 && !isCharWhitespace(chars(stripped)[0])]);
        });
        atVerse = false;
      } else if (it.k === "verse" || it.k === "chapter") {
        atVerse = true;
      }
    }
  }
  return out;
}

/** An OCR token: (text word line-index). */
export type OcrToken = [text: string, word: Word | null, line: number];

/**
 * `ocr-tokens`: OCR main-text LINES as tokens (text word line-index). A
 * lone `;` joins the word before it on its line: Swete sets a thin space
 * before the question mark, which OCR reads as a word break.
 */
export function ocrTokens(lines: readonly OcrLine[]): OcrToken[] {
  const out: OcrToken[] = [];
  lines.forEach((l, k) => {
    const lineToks: OcrToken[] = [];
    for (const w of l[2]) {
      for (const t of stringTokenize(wtext(w))) {
        const tok: OcrToken = [ocrNormalize(t), w, k];
        const top = lineToks[lineToks.length - 1];
        if (tok[0] === ";" && top && isGreekChar(lastChar(top[0]))) top[0] = top[0] + ";";
        else lineToks.push(tok);
      }
    }
    out.push(...lineToks);
  });
  return out;
}

/** An alignment entry: the OCR tokens a token reads as (main) and those inserted after it (extra). */
type Entry = [main: number[], extra: number[]];

/** `align`: map each token of C to the tokens of O it reads as. */
function align(c: readonly string[], o: readonly string[]): Entry[] {
  const m: Entry[] = c.map(() => [[], []]);
  const ops = lcsOps(c, o, (x, y) => x === y);
  for (const op of ops) if (op[0] === "=") m[op[1]] = [[op[2]], []];
  for (const [after, dels, ins] of diffHunks(ops)) {
    if (dels.length === 0) {
      if (after >= 0) m[after] = [m[after][0], [...m[after][1], ...ins]];
    } else {
      const n = dels.length;
      dels.forEach((i, k) => {
        m[i] =
          k >= ins.length
            ? [[], []]
            : k < n - 1
              ? [[ins[k]], []]
              : // the last one takes the rest as extras
                [[ins[k]], ins.slice(k + 1)];
      });
    }
  }
  return m;
}

/** `reading`: display string of an alignment ENTRY: words, `∅` when none, ` +x` for extras. */
function reading(oTexts: readonly string[], entry: Entry): string {
  const main = entry[0].map((j) => oTexts[j]);
  const extra = entry[1].map((j) => oTexts[j]);
  return (main.length ? main.join(" ") : "∅") + (extra.length ? ` +${extra.join(" ")}` : "");
}

function stripBrackets(s: string): string {
  return s.replace(/[[\] ]/g, "");
}
const ANO_GLYPHS = new Set(['"', ":", "᾽", "'", "’", "-", "·", "."]);

/** `marks-of`: per base letter, its combining marks (NFD). */
function marksOf(s: string): [base: string, marks: string[]][] {
  const acc: [string, string[]][] = [];
  for (const c of chars(s.normalize("NFD"))) {
    if (combining(c) && acc.length) acc[acc.length - 1][1].push(c);
    else acc.push([c, []]);
  }
  return acc;
}

/** A collation class: same, R0-R5 (known OCR failures), DROP, DIA or OPEN. */
export type Klass = "same" | "R0" | "R1" | "R2" | "R3" | "R4" | "R5" | "DROP" | "DIA" | "OPEN";

/**
 * `classify`: the class of one OCR reading MAIN (null when OCR has nothing)
 * against our token C (EXTRAS: OCR words after it that match nothing of ours).
 */
export function classify(
  c: string,
  main: string | null,
  extras: readonly string[],
  atVerse: boolean
): Klass {
  const anoFix = (s: string) => {
    if (c.endsWith("·") && s !== "" && ANO_GLYPHS.has(lastChar(s))) return dropLast(s) + "·";
    if (c.endsWith("᾽") && s === dropLast(c)) return c;
    return s;
  };
  if (main === null) return "R0";
  if (main === c) return extras.length ? "R3" : "same";
  if (/[[\]]/.test(c) && stripBrackets([main, ...extras].join("")) === stripBrackets(c))
    return "R4";
  if (anoFix(main) === c) return "R2";
  if (atVerse && anoFix(main).endsWith(c) && cpLength(main) - cpLength(c) <= 3) return "R1";
  if (/[a-zA-Z]/.test(main)) return "R5";
  if (baseLetters(main) === baseLetters(c)) {
    const mo = marksOf(main);
    const mc = marksOf(c);
    return mo.length === mc.length && mo.every((a, i) => a[1].every((x) => mc[i][1].includes(x)))
      ? "DROP"
      : "DIA";
  }
  return "OPEN";
}

const KNOWN: readonly Klass[] = ["same", "R0", "R1", "R2", "R3", "R4", "R5"];

/** `class-basis`: the decision basis for an automatically settled row, or null if it needs a zoom. */
export function classBasis(ca: Klass, cb: Klass): string | null {
  const desc: Partial<Record<Klass, string>> = {
    R0: "OCR lost the word in extraction",
    R1: "OCR fused/misread the superscript verse number into the word",
    R2: 'OCR renders the ano teleia (·) as " : or apostrophe, or drops the elision mark',
    R3: "OCR appended accent-row or margin junk",
    R4: "OCR dropped Swete's [ ] brackets",
    R5: "Latin-letter substitution in OCR",
  };
  const uniq = <T>(xs: T[]) => xs.filter((x, i) => xs.indexOf(x) === i);
  if (ca === "R0" && cb === "R0") return null;
  if (KNOWN.includes(ca) && KNOWN.includes(cb)) {
    return `class ${uniq([ca, cb].filter((k) => k !== "same")).join("+")}: ${uniq([ca, cb])
      .map((k) => desc[k])
      .filter((d) => d !== undefined)
      .join("; ")}; c read from the image strip`;
  }
  if (
    (ca === "same" && (cb === "OPEN" || cb === "DROP")) ||
    (cb === "same" && (ca === "OPEN" || ca === "DROP"))
  ) {
    return `class ${ca === "DROP" || cb === "DROP" ? "R7 (OCR dropped diacritics)" : "R6 (OCR letters differ)"}: the other OCR reading agrees with c`;
  }
  const dropKnown = (k: Klass) => k === "DROP" || KNOWN.includes(k);
  if (dropKnown(ca) && dropKnown(cb) && (ca === "same" || cb === "same")) {
    return "class R7: OCR dropped diacritics; the other OCR reading agrees with c";
  }
  return null;
}

const ENCLITICS = [
  "μου",
  "μοι",
  "με",
  "σου",
  "σοι",
  "σε",
  "τις",
  "τι",
  "τινος",
  "τινι",
  "τινα",
  "τινες",
  "τινων",
  "τισι",
  "τισιν",
  "τινας",
  "πως",
  "που",
  "ποτε",
  "πω",
  "γε",
  "τε",
  "τοι",
  "περ",
  "ειμι",
  "εισι",
  "εισιν",
  "εστι",
  "εστιν",
  "εσμεν",
  "εστε",
  "φημι",
  "φησι",
  "φησιν",
  "φασι",
  "φασιν",
].map(baseLetters);

// Articles, prepositions and particles: Swete's grave before a capital is not in doubt.
const GRAVE_WORDS = [
  "ο",
  "η",
  "το",
  "οι",
  "αι",
  "τα",
  "του",
  "της",
  "των",
  "τω",
  "τη",
  "τον",
  "την",
  "τοις",
  "ταις",
  "τους",
  "τας",
  "προς",
  "επι",
  "απο",
  "υπο",
  "δια",
  "κατα",
  "μετα",
  "παρα",
  "περι",
  "ανα",
  "αντι",
  "υπερ",
  "εν",
  "εκ",
  "εις",
  "δε",
  "και",
  "μεν",
  "γαρ",
  "ουδε",
  "μηδε",
  "αλλα",
  "ουν",
  "ητοι",
  "ως",
  "ουκ",
  "ουχ",
  "μη",
  "ου",
].map(baseLetters);

const CORE_TRIM = new Set(chars(".,·;:[]()¶§-"));

/** `word-core`: T without leading and trailing punctuation. */
function wordCore(t: string): string {
  const cs = chars(t);
  let a = 0;
  let b = cs.length;
  while (a < b && CORE_TRIM.has(cs[a])) a++;
  while (b > a && CORE_TRIM.has(cs[b - 1])) b--;
  return cs.slice(a, b).join("");
}

/** `capital-breathing?`: a breathing on a capital, or on the ι/υ of a capitalized diphthong (Εὑ, Αὐ). */
function isCapitalBreathing(t: string): boolean {
  const breathing = (l: [string, string[]]) => l[1].some((c) => c === "̓" || c === "̔");
  const ms = marksOf(t);
  if (ms.length === 0) return false;
  const [first, second] = ms;
  if (!(isGreekChar(first[0]) && isCharUpperCase(first[0]))) return false;
  return (
    breathing(first) ||
    (second !== undefined && (second[0] === "ι" || second[0] === "υ") && breathing(second))
  );
}

const ACCENTS = new Set(["́", "̀", "͂"]);
const VOWELS = new Set(chars("αεηιουωΑΕΗΙΟΥΩ"));

function accents(t: string): string[] {
  return chars(t.normalize("NFD")).filter((c) => ACCENTS.has(c));
}

/** `vowel-groups-after-accent`: vowel groups after the last accented vowel's group (0 = on the last syllable). */
function vowelGroupsAfterAccent(t: string): number {
  const cs = chars(wordCore(t).normalize("NFD"));
  let k = cs.length;
  while (k > 0 && !ACCENTS.has(cs[k - 1])) k--;
  let inGroup = true;
  let n = 0;
  for (const c of cs.slice(k)) {
    if (combining(c)) continue;
    if (VOWELS.has(c)) {
      if (!inGroup) n++;
      inGroup = true;
    } else {
      inGroup = false;
    }
  }
  return n;
}

/** `oxytone?`: acute or grave with no vowel after it. */
function isOxytone(t: string): boolean {
  const cs = chars(wordCore(t).normalize("NFD"));
  const ag = (c: string) => c === "́" || c === "̀";
  let k = cs.length;
  while (k > 0 && !ag(cs[k - 1])) k--;
  if (k === 0) return false;
  return !cs.slice(k).some((c) => VOWELS.has(c));
}

/** `hazards`: the mandatory zoom checks for our token I: H1, H2, H3. */
function hazards(toks: readonly PageToken[], i: number): ("H1" | "H2" | "H3")[] {
  const t = toks[i][0];
  const next = i + 1 < toks.length ? toks[i + 1][0] : null;
  const core = wordCore(t);
  const endsSentence = t !== "" && [".", "·", ";"].includes(lastChar(t));
  const nextCore = next === null ? null : wordCore(next);
  const out: ("H1" | "H2" | "H3")[] = [];
  if (isCapitalBreathing(core)) out.push("H1");
  if (
    nextCore !== null &&
    ENCLITICS.includes(baseLetters(nextCore)) &&
    accents(nextCore).length === 0 &&
    (isOxytone(core) ||
      accents(core).length >= 2 ||
      vowelGroupsAfterAccent(core) >= 2 ||
      (accents(core).length === 1 && accents(core)[0] === "͂" && vowelGroupsAfterAccent(core) === 1))
  ) {
    out.push("H2");
  }
  if (nextCore !== null && nextCore !== "") {
    const f = chars(nextCore)[0];
    if (
      !endsSentence &&
      isGreekChar(f) &&
      isCharUpperCase(f) &&
      isOxytone(core) &&
      !GRAVE_WORDS.includes(baseLetters(core))
    ) {
      out.push("H3");
    }
  }
  return out;
}

/** A collate row (`collate`'s alist). */
export interface CollateRow {
  i: number;
  line: number;
  kind: string;
  c: string;
  a: string;
  b: string;
  classA: Klass;
  classB: Klass;
  hazards: ("H1" | "H2" | "H3")[];
  basis: string | null;
  word: Word | null;
  nextWord: Word | null;
}

// Latin letters OCR reads for Greek ones (`Kal` for καὶ), folded back so a
// word still resembles itself.
const LATIN_LOOKS: Readonly<Record<string, string>> = {
  a: "α",
  b: "β",
  e: "ε",
  h: "η",
  i: "ι",
  k: "κ",
  l: "ι",
  m: "μ",
  n: "η",
  o: "ο",
  p: "ρ",
  t: "τ",
  u: "υ",
  v: "ν",
  x: "χ",
  y: "υ",
  z: "ζ",
};

/** A token's letters only: base letters, Latin look-alikes as Greek, no digits or punctuation. */
function letters(s: string): string[] {
  return chars(baseLetters(s))
    .map((ch) => LATIN_LOOKS[ch] ?? ch)
    .filter((ch) => /\p{L}/u.test(ch));
}

/** How much of the longer of A and B their common letters make up (0 to 1). */
function likeness(a: readonly string[], b: readonly string[]): number {
  const n = Math.max(a.length, b.length);
  return n === 0
    ? 0
    : count(
        lcsOps(a, b, (x, y) => x === y),
        (op) => op[0] === "="
      ) / n;
}

/**
 * `collate`: rows for every token of our reading C-TOKS that either OCR
 * reading (A-TOKS, B-TOKS) gets differently, or that a mandatory check
 * covers.
 */
export function collate(
  cToks: readonly PageToken[],
  aToks: readonly OcrToken[],
  bToks: readonly OcrToken[]
): CollateRow[] {
  const ctexts = cToks.map((t) => t[0]);
  const atexts = aToks.map((t) => t[0]);
  const btexts = bToks.map((t) => t[0]);
  const am = align(ctexts, atexts);
  const bm = align(ctexts, btexts);
  const main = (texts: readonly string[], e: Entry) =>
    e[0].length ? e[0].map((j) => texts[j]).join(" ") : null;
  const wordOf = (i: number): Word | null => {
    // The OCR word the token was read as, for its crop: the aligned OCR
    // token (B, then A) that shares most of its letters. Where the
    // alignment drifted (an OCR lost or split a word, so the token was
    // paired with its neighbor's word), look among the words aligned to
    // the two tokens either side. A word sharing no more than half the
    // letters is not this word: null, and the crop shows the whole line.
    if (!(i >= 0 && i < cToks.length)) return null;
    const c = letters(cToks[i][0]);
    const near = (k: number) => k !== i && k >= 0 && k < cToks.length;
    const candidates = (m: Entry[], v: readonly OcrToken[], ks: readonly number[]) =>
      ks.flatMap((k) =>
        [...m[k][0], ...m[k][1]]
          // an exact match to its own token is that token's word, not ours
          .filter((j) => k === i || v[j][0] !== cToks[k][0])
          .map((j) => v[j])
      );
    const best = (toks: readonly OcrToken[]): Word | null => {
      let pick: OcrToken | null = null;
      let score = 0.5;
      for (const t of toks) {
        const s = likeness(c, letters(t[0]));
        if (t[1] && s > score) [pick, score] = [t, s];
      }
      return pick?.[1] ?? null;
    };
    const around = [i - 2, i - 1, i + 1, i + 2].filter(near);
    return (
      best([...candidates(bm, bToks, [i]), ...candidates(am, aToks, [i])]) ??
      best([...candidates(bm, bToks, around), ...candidates(am, aToks, around)])
    );
  };
  const rows: CollateRow[] = [];
  cToks.forEach(([c, line, atVerse], i) => {
    const ae = am[i];
    const be = bm[i];
    const ca = classify(
      c,
      main(atexts, ae),
      ae[1].map((j) => atexts[j]),
      atVerse
    );
    const cb = classify(
      c,
      main(btexts, be),
      be[1].map((j) => btexts[j]),
      atVerse
    );
    const hz = hazards(cToks, i);
    const a = reading(atexts, ae);
    const b = reading(btexts, be);
    if (!(hz.length || !(ca === "same" && cb === "same"))) return;
    rows.push({
      i,
      line,
      kind:
        a === c && b === c
          ? "A=B=C"
          : a === b
            ? "A=B≠C"
            : b === c
              ? "A≠C"
              : a === c
                ? "B≠C"
                : "ALL≠",
      c,
      a,
      b,
      classA: ca,
      classB: cb,
      hazards: hz,
      basis: hz.length === 0 ? classBasis(ca, cb) : null,
      word: wordOf(i),
      nextWord: hz.includes("H2") ? wordOf(i + 1) : null,
    });
  });
  return rows;
}

// ---- Decision rows ---------------------------------------------------------
// A decision row: book scan leaf line reading_a reading_b reading_c_first chosen basis.

/** `todo?` */
export function isTodo(d: readonly string[]): boolean {
  if (d.length < 9) throw new Error(`a decision row needs 9 columns: ${d.join("\t")}`);
  return d[8].startsWith("TODO");
}

function isFlag(d: readonly string[]): boolean {
  return d[4] === "-" && d[5] === "-";
}

/**
 * `stale-rows`: the ORPHANS (indexes into DECISIONS: settled rows and flags
 * no collate row matches) whose chosen word is no longer on the page at
 * their line, unless a later row settles the same letters with a word that
 * is on its own line, at most 2 lines away.
 */
export function staleRows(
  decisions: readonly (readonly string[])[],
  orphans: readonly number[],
  toks: readonly PageToken[]
): number[] {
  const word = (d: readonly string[]) => stripSigla(stripMarkers(d[7]));
  const line = (d: readonly string[]) => Number(d[3]);
  const present = (d: readonly string[]) => toks.some((t) => t[1] === line(d) && t[0] === word(d));
  return orphans.filter((i) => {
    const d = decisions[i];
    return !(
      present(d) ||
      decisions
        .slice(i + 1)
        .some(
          (e) =>
            Math.abs(line(e) - line(d)) <= 2 &&
            !isTodo(e) &&
            present(e) &&
            baseLetters(word(e)) === baseLetters(word(d))
        )
    );
  });
}

/**
 * `rows-revision`: a short token for the numbering of DECISIONS: it changes
 * when collate renumbers or rereads rows, not when decide settles one or
 * flag appends one. Guile's string-hash (./guile.js) in base 36.
 */
export function rowsRevision(decisions: readonly (readonly string[])[]): string {
  const ids: string[] = [];
  decisions.forEach((d, i) => {
    if (!isFlag(d)) ids.push([String(i + 1), ...take7(d)].join("\t"));
  });
  return stringHash(ids.join("\n"), 0x1000000).toString(36);
}

function take7(d: readonly string[]): readonly string[] {
  if (d.length < 7) throw new Error(`a decision row needs 9 columns: ${d.join("\t")}`);
  return d.slice(0, 7);
}

/**
 * `ocr-line-of`: the 0-based index of the OCR line that most tokens of our
 * printed line N align to in O-TOKS, or null.
 */
export function ocrLineOf(
  cToks: readonly PageToken[],
  oToks: readonly OcrToken[],
  n: number
): number | null {
  const ks: number[] = [];
  for (const op of lcsOps(
    cToks.map((t) => t[0]),
    oToks.map((t) => t[0]),
    (x, y) => x === y
  )) {
    if (op[0] === "=" && cToks[op[1]][1] === n) ks.push(oToks[op[2]][2]);
  }
  if (!ks.length) return null;
  const cnt = (k: number) => count(ks, (x) => x === k);
  let best = ks[0];
  for (const k of ks) if (cnt(k) > cnt(best)) best = k;
  return best;
}

/** The part of a collate row reconcile reads. */
export interface ReconcileRow {
  line: number;
  a: string;
  b: string;
  c: string;
}

/**
 * `reconcile`: match collate ROWS to the OLD decision rows. Returns
 * [matches, decisions, orphans]: MATCHES the decision index of each row;
 * DECISIONS the new decision list, with null where a row needs a new
 * decision; ORPHANS the indexes of settled decisions and flags no row
 * matches. A TODO row that matches nothing is dropped; a settled decision
 * or a flag never is.
 */
export function reconcile(
  rows: readonly ReconcileRow[],
  old: readonly (readonly string[])[]
): [matches: number[], decisions: (string[] | null)[], orphans: number[]] {
  const ov: string[][] = old.map((d) => [...d]);
  const n = ov.length;
  const used: boolean[] = ov.map(() => false);
  const m: (number | null)[] = rows.map(() => null);
  const lineOf = (r: ReconcileRow) => String(r.line);
  const settled = (d: readonly string[]) => !isTodo(d);
  const claim = (k: number, pred: (d: string[], r: ReconcileRow) => boolean) => {
    if (m[k] !== null) return;
    let i = -1;
    for (let j = 0; j < n; j++) {
      if (!used[j] && pred(ov[j], rows[k])) {
        i = j;
        break;
      }
    }
    if (i < 0) return;
    used[i] = true;
    m[k] = i;
    const d = ov[i];
    const r = rows[k];
    // Nobody chose a TODO row's reading: it follows the page.
    ov[i] = [
      ...d.slice(0, 3),
      lineOf(r),
      r.a,
      r.b,
      ...(isTodo(d) ? [d[6], r.c, d[8]] : d.slice(6)),
    ];
  };
  const sameToken = (d: string[], r: ReconcileRow) =>
    settled(d) && !isFlag(d) && (r.c === d[6] || r.c === d[7]);
  rows.forEach((_, k) => claim(k, (d, r) => d[3] === lineOf(r) && d[4] === r.a && d[5] === r.b));
  rows.forEach((_, k) => claim(k, (d, r) => sameToken(d, r) && d[4] === r.a && d[5] === r.b));
  rows.forEach((_, k) => claim(k, (d, r) => sameToken(d, r) && d[3] === lineOf(r)));
  const kept: number[] = [];
  for (let i = 0; i < n; i++) if (used[i] || settled(ov[i])) kept.push(i);
  const pos = new Map(kept.map((i, p) => [i, p]));
  const unmatched = rows.map((_, k) => k).filter((k) => m[k] === null);
  const newPos = new Map(unmatched.map((k, p) => [k, kept.length + p]));
  return [
    rows.map((_, k) => (m[k] !== null ? (pos.get(m[k]) as number) : (newPos.get(k) as number))),
    [...kept.map((i) => ov[i]), ...unmatched.map(() => null)],
    kept.filter((i) => !used[i]).map((i) => pos.get(i) as number),
  ];
}
