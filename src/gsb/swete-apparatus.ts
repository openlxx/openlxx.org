// Swete's apparatus (#218): the variant notes at the foot of each page,
// transcribed as printed into data/sources/swete/apparatus/<book>/
// vN-LLLL.txt, one line per verse entry. This module parses those files,
// matches each note's lemma (the words before `]`) to a word span of our
// verse text, and turns every note into rows (one per witness). The format
// is in data/sources/swete/README.md ("The apparatus"). Pure functions: the
// commands are `npm run gsb:swete -- apparatus ...` (./swete-cli.ts).

import { baseLetters } from "./swete.js";

/** One reading of a note: an operator, the words printed, the witnesses that read them, and marks. */
export interface Reading {
  /** `om` (omit), `pr` (add before), `+` (add after), or "" (the words replace the lemma). */
  readonly op: "om" | "pr" | "+" | "";
  readonly words: readonly string[];
  readonly witnesses: readonly string[];
  /** Editorial words, parenthesized remarks and signs, as printed: `sup ras`, `(item 2)`, `※`. */
  readonly marks: readonly string[];
}

/** One note: the lemma as printed (or supplied by us, `{...}`), the witnesses printed with it, its readings. */
export interface Note {
  readonly lemma: readonly string[];
  /** The lemma is ours (`{...}`): Swete prints none, the reading alone. */
  readonly ours: boolean;
  /** Witnesses printed before `]`: they read the lemma (`επιστραφητι B*A]`). */
  readonly lemmaWitnesses: readonly string[];
  readonly readings: readonly Reading[];
}

/** A text line of an apparatus file: the verse entry it is (`1:11`, `inscr`, `subscr`) and its notes. */
export interface EntryLine {
  readonly line: number;
  readonly ref: string;
  readonly text: string;
  readonly notes: readonly Note[];
}

/** A parsed apparatus file: header values and the entry lines; problems instead of a throw. */
export interface ApparatusFile {
  readonly scan: string | null;
  readonly leaf: number | null;
  readonly printedPage: string | null;
  readonly box: readonly number[] | null;
  readonly done: readonly string[] | null;
  readonly lines: readonly EntryLine[];
  readonly problems: readonly string[];
}

/** A Greek witness siglum as printed: a capital (or ℵ) with its correctors and marks: A, B*, Bᵃᵇ, ℵᶜ·ᵃ, Aᵐᵍ. */
const SIGLUM = /(?:[A-Z]|ℵ)(?:[*?·¹²³⁰-⁹]|\p{Lm})*/gu;
const SIGLA = /^(?:(?:[A-Z]|ℵ)(?:[*?·¹²³⁰-⁹]|\p{Lm})*)+$/u;

/**
 * Citations of a version or of the Three, which rule 21 (data/AGENTS.md)
 * keeps out: drop them from the file and record each in the leaf's
 * decisions. A capitalized Latin word (not a siglum) or a Greek letter with
 * a prime (α′ σ′ θ′, οἱ γ′).
 */
const NOT_GREEK_WITNESS = /^(?:[A-Z][a-z]+\.?|\p{Script=Greek}{1,2}[′'ʹ])$/u;

const GREEK = /\p{Script=Greek}/u;
const isSigla = (t: string) => SIGLA.test(t) && !NOT_GREEK_WITNESS.test(t);
const sigla = (t: string) => t.match(SIGLUM) ?? [];

/** The tokens of a note: words, with a parenthesized remark `(item 2)` kept whole. */
function tokens(s: string): string[] {
  return s.match(/\([^)]*\)|\S+/g) ?? [];
}

const REF = /^(?:[0-9A-Z]+:[0-9]+[a-z]*(?:-[0-9]+[a-z]*)?|inscr|subscr)$/;

/**
 * The note parts of NOTE's tokens after `]` (or the whole note without one):
 * groups of words ended by their witnesses. A group starts at `om`, `pr` or
 * `+`, or at a Greek word after witnesses; editorial words and remarks go
 * with the group they stand in.
 */
function readings(toks: readonly string[], where: string, problems: string[]): Reading[] {
  const out: { op: Reading["op"]; words: string[]; witnesses: string[]; marks: string[] }[] = [];
  let cur: (typeof out)[number] | null = null;
  const fresh = (op: Reading["op"]) => {
    cur = { op, words: [], witnesses: [], marks: [] };
    out.push(cur);
    return cur;
  };
  for (const t of toks) {
    const ended = cur !== null && (cur as (typeof out)[number]).witnesses.length > 0;
    if (citesWitness(t)) {
      // `(τις BᵃᵇA)`: the readings of other witnesses, in parentheses
      out.push(
        ...readings(tokens(t.slice(1, -1)), where, problems).map((r) => ({
          op: r.op,
          words: [...r.words],
          witnesses: [...r.witnesses],
          marks: [...r.marks],
        }))
      );
      cur = out[out.length - 1];
    } else if (t === "om" || t === "pr" || t === "+") {
      fresh(t);
    } else if (t.startsWith("+") && GREEK.test(t)) {
      // `+και` printed without a space
      fresh("+").words.push(t.slice(1));
    } else if (isSigla(t)) {
      (cur ?? fresh("")).witnesses.push(...sigla(t));
    } else if (NOT_GREEK_WITNESS.test(t)) {
      problems.push(
        `${where}: ${t} is not a Greek manuscript: drop the citation (rule 21) and record it with apparatus flag ... 'dropped: ...'`
      );
    } else if (GREEK.test(t) && !t.startsWith("(")) {
      (ended || cur === null ? fresh("") : cur).words.push(t);
    } else {
      (cur ?? fresh("")).marks.push(t);
    }
  }
  for (const r of out) {
    if (r.witnesses.length === 0)
      problems.push(`${where}: a reading with no witness: ${r.words.join(" ")}`);
  }
  return out;
}

/** A parenthesized remark that gives other witnesses' readings: `(τις BᵃᵇA)`, `(εγκ. Bᵇ)`. */
const citesWitness = (t: string) =>
  t.startsWith("(") && GREEK.test(t) && tokens(t.slice(1, -1)).some(isSigla);

/** Parse one entry line's notes (the text after its ref). */
function parseNotes(text: string, where: string, problems: string[]): Note[] {
  return text.split(/\s+\|\s+|\s*\|\s*$/).flatMap((raw, i): Note[] => {
    const s = raw.trim();
    if (s === "") return [];
    const at = `${where} note ${i + 1}`;
    const ours = /^\{([^}]+)\}\s*(.*)$/.exec(s);
    if (ours) {
      if (ours[2].includes("]")) problems.push(`${at}: a supplied {lemma} with a printed lemma]`);
      return [
        {
          lemma: tokens(ours[1]),
          ours: true,
          lemmaWitnesses: [],
          readings: readings(tokens(ours[2]), at, problems),
        },
      ];
    }
    const k = s.indexOf("]");
    if (k >= 0) {
      const left = tokens(s.slice(0, k));
      let n = left.length;
      while (n > 0 && isSigla(left[n - 1])) n--;
      if (n === 0) problems.push(`${at}: no lemma before ]`);
      return [
        {
          lemma: left.slice(0, n),
          ours: false,
          lemmaWitnesses: left.slice(n).flatMap(sigla),
          readings: [
            ...readings(tokens(s.slice(k + 1)), at, problems),
            ...readings(left.slice(0, n).filter(citesWitness), at, problems),
          ],
        },
      ];
    }
    const rs = readings(tokens(s), at, problems);
    // `om X A`: the omitted words are the lemma.
    const om = rs.length > 0 && rs[0].op === "om" && rs[0].words.length > 0;
    // `om αυτη 1° A`: the occurrence goes with the lemma.
    const occ = om ? rs[0].marks.filter((m) => /^[0-9]+°$/.test(m)) : [];
    return [
      { lemma: om ? [...rs[0].words, ...occ] : [], ours: false, lemmaWitnesses: [], readings: rs },
    ];
  });
}

/** Parse an apparatus file. */
export function parseApparatus(text: string): ApparatusFile {
  const problems: string[] = [];
  let scan: string | null = null;
  let leaf: number | null = null;
  let printedPage: string | null = null;
  let box: number[] | null = null;
  let done: string[] | null = null;
  const lines: EntryLine[] = [];
  let n = 0;
  if (text !== text.normalize("NFC")) problems.push("not NFC: write the file with the edit tools");
  for (const raw of text.normalize("NFC").split("\n")) {
    if (raw.startsWith("#")) {
      const h = /^# (\S+) leaf ([0-9]+) \(printed page ([^)]*)\)$/.exec(raw);
      const b = /^# box ([0-9]+) ([0-9]+) ([0-9]+) ([0-9]+)$/.exec(raw);
      const d = /^# done (\S+) (\S+)$/.exec(raw);
      if (h) [scan, leaf, printedPage] = [h[1], Number(h[2]), h[3]];
      else if (b) box = b.slice(1).map(Number);
      else if (d) done = [d[1], d[2]];
      continue;
    }
    if (raw.trim() === "") continue;
    n++;
    const where = `line ${n}`;
    const m = /^(\S+) (.+)$/.exec(raw);
    if (!m || !REF.test(m[1])) {
      problems.push(
        `${where}: start with the verse, 1:11 (or inscr, subscr), then the notes: ${raw}`
      );
      continue;
    }
    if (/\s$/.test(raw) || /\s\s/.test(raw)) problems.push(`${where}: extra spaces`);
    lines.push({ line: n, ref: m[1], text: m[2], notes: parseNotes(m[2], where, problems) });
  }
  if (scan === null) problems.push("no `# <scan> leaf LLLL (printed page N)` header line");
  if (box === null) problems.push("no `# box Y0 Y1 X0 X1` header line");
  return { scan, leaf, printedPage, box, done, lines, problems };
}

// ---- Matching ----------------------------------------------------------------

/** A word compared as Swete's apparatus prints it: no accents or breathings, no punctuation. */
const bare = (w: string) => baseLetters(w).replace(/[^\p{L}]/gu, "");

/** Whether lemma word L (as printed) can stand for verse word W. */
function wordMatches(l: string, w: string, sacrum = false): boolean {
  const b = bare(w);
  if (l.endsWith(".")) return b.startsWith(bare(l)) && bare(l) !== ""; // θυγ. = θυγατέρες
  // A nomen sacrum (overlined, κ̅ς̅ = κύριος): its letters in order, the same first and last.
  // ponytail: an unbarred short form counts as a nomen sacrum only when it
  // starts as one does (κς θς ις χς πρς ...) and is at least 3 letters shorter;
  // list the forms if a book needs more.
  const unbarred =
    sacrum && /^[κθιχπσυδ]/.test(bare(l)) && bare(l).length <= 4 && b.length - bare(l).length >= 3;
  if (l.includes("̅") || unbarred) {
    const a = bare(l);
    let i = 0;
    for (const c of b) if (c === a[i]) i++;
    return i === a.length && b[0] === a[0] && b.at(-1) === a.at(-1);
  }
  return bare(l) === b;
}

/**
 * Where LEMMA (printed tokens, perhaps with an occurrence `2°` at its end,
 * a gap `—` or `...` inside, and a parenthesized remark, which is skipped)
 * matches WORDS: the 1-based [first, last] word of each place, TIMES places
 * (2 for a note marked `(bis)`), or why it does not.
 */
export function matchLemma(
  lemma: readonly string[],
  words: readonly string[],
  times = 1
): { spans: [number, number][] } | { fail: "unmatched" | "ambiguous"; candidates: number } {
  const printed = lemma.filter((t) => !t.startsWith("("));
  const occ = /^([0-9]+)°$/.exec(printed.at(-1) ?? "");
  const toks = occ ? printed.slice(0, -1) : printed;
  const gap = toks.findIndex((t) => t === "—" || t === "..." || t === "…");
  const head = gap < 0 ? toks : toks.slice(0, gap);
  const tail = gap < 0 ? [] : toks.slice(gap + 1);
  const at = (part: readonly string[], i: number) =>
    part.length > 0 &&
    i + part.length <= words.length &&
    part.every((l, k) => wordMatches(l, words[i + k]));
  const spans: [number, number][] = [];
  for (let i = 0; i < words.length; i++) {
    if (!at(head, i)) continue;
    if (gap < 0) {
      spans.push([i + 1, i + head.length]);
      continue;
    }
    // The nearest end after the head.
    for (let j = i + head.length; j < words.length; j++) {
      if (at(tail, j)) {
        spans.push([i + 1, j + tail.length]);
        break;
      }
    }
  }
  const n = occ ? Number(occ[1]) : null;
  if (n !== null)
    return n <= spans.length
      ? { spans: [spans[n - 1]] }
      : { fail: "unmatched", candidates: spans.length };
  if (spans.length === times) return { spans };
  return { fail: spans.length < times ? "unmatched" : "ambiguous", candidates: spans.length };
}

// ---- Rows --------------------------------------------------------------------

export const ROWS_HEADER =
  "book\tref\tleaf\tline\tnote\tlemma\twords\tmatched\twitness\tkind\top\treading\tmarks\tstatus";

/** Each note's kind: what the reading does to the lemma. */
export type Kind = "substitution" | "omission" | "addition" | "transposition" | "agrees";

function kindOf(note: Note, r: Reading): Kind {
  if (r.op === "om") return "omission";
  if (r.op === "pr" || r.op === "+") return "addition";
  // Witnesses with no words after `]` (`επικρ. μοι] A + σφοδρα A`) read the lemma.
  if (r.words.length === 0) return "agrees";
  const lemma = note.lemma.filter((t) => !/^[0-9]+°$/.test(t) && !t.startsWith("("));
  // Swete cites witnesses for the text itself (`θυγατηρ BA`); a short word may be
  // a nomen sacrum printed without its bar (`κς (2°) sup ras B?ᵛⁱᵈ`).
  if (
    r.op === "" &&
    r.words.length === lemma.length &&
    r.words.every((w, i) => wordMatches(w, lemma[i], true))
  )
    return "agrees";
  // The same words in another order (κ̅ς̅ μοι for μοι Κύριος).
  if (lemma.length > 1 && lemma.length === r.words.length) {
    const left = [...lemma];
    const same = r.words.every((w) => {
      const i = left.findIndex((l) => wordMatches(w, l) || wordMatches(l, w));
      return i >= 0 && left.splice(i, 1).length === 1;
    });
    if (same && !r.words.every((w, i) => bare(w) === bare(lemma[i]))) return "transposition";
  }
  return "substitution";
}

/** The verses a note applies to: its own, and any `(item N)` (`(item 2)` = the same chapter's verse 2). */
function itemRefs(ref: string, r: Reading): string[] {
  const c = ref.split(":")[0];
  return r.marks.flatMap((m) => {
    const x = /^\(item ([0-9]+(?::[0-9]+)?)\)$/.exec(m);
    return x ? [x[1].includes(":") ? x[1] : `${c}:${x[1]}`] : [];
  });
}

/** A row's status: matched, or why not. */
export type Status = "ok" | "unmatched" | "ambiguous" | "no-lemma" | "title" | "no-verse";

/**
 * The rows of one book's apparatus: one per witness of each reading (and
 * one `agrees` row per witness printed with the lemma). VERSES maps Swete's
 * own `c:v` to the verse text; LEAVES are the parsed files with their leaf.
 */
export function apparatusRows(
  book: string,
  leaves: readonly [number, ApparatusFile][],
  verses: ReadonlyMap<string, string>
): { rows: string[][]; status: Status[] } {
  const rows: string[][] = [];
  const status: Status[] = [];
  for (const [leaf, file] of leaves) {
    for (const e of file.lines) {
      e.notes.forEach((note, i) => {
        const emit = (ref: string, witness: string, kind: Kind, r: Reading | null) => {
          const words = ref.includes("-")
            ? (() => {
                const [c, vs] = ref.split(":");
                const [a, b] = vs.split("-").map(Number);
                return Array.from(
                  { length: b - a + 1 },
                  (_, k) => verses.get(`${c}:${a + k}`) ?? ""
                ).join(" ");
              })()
            : verses.get(ref);
          const ws = words === undefined ? [] : words.split(" ").filter((w) => w !== "");
          const bis = note.readings.some((x) => x.marks.includes("(bis)"));
          const row = (st: Status, span: [number, number] | null) => {
            rows.push([
              book,
              ref,
              String(leaf),
              String(e.line),
              String(i + 1),
              note.ours ? "{" + note.lemma.join(" ") + "}" : note.lemma.join(" "),
              span === null ? "" : span[0] === span[1] ? String(span[0]) : `${span[0]}-${span[1]}`,
              span === null ? "" : ws.slice(span[0] - 1, span[1]).join(" "),
              witness,
              kind,
              r?.op ?? "",
              r?.words.join(" ") ?? "",
              r?.marks.join(" ") ?? "",
              st,
            ]);
            status.push(st);
          };
          if (ref === "inscr" || ref === "subscr") return row("title", null);
          if (words === undefined || ws.length === 0) return row("no-verse", null);
          if (note.lemma.length === 0) return row("no-lemma", null);
          const m = matchLemma(note.lemma, ws, bis ? 2 : 1);
          if ("fail" in m) return row(m.fail, null);
          for (const span of m.spans) row("ok", span);
        };
        for (const w of note.lemmaWitnesses) emit(e.ref, w, "agrees", null);
        for (const r of note.readings) {
          for (const ref of [e.ref, ...itemRefs(e.ref, r)]) {
            for (const w of r.witnesses) emit(ref, w, kindOf(note, r), r);
          }
        }
      });
    }
  }
  return { rows, status };
}

// ---- OCR quality -------------------------------------------------------------

/** The characters an edit-distance comparison counts: no spaces, digits, refs or supplied lemmas. */
export function comparable(s: string, isFile: boolean): string[] {
  const t = s
    .normalize("NFC")
    .split("\n")
    .filter((l) => !l.startsWith("#"))
    .map((l) => (isFile ? l.replace(/^\S+ /, "").replace(/\{[^}]*\}\s*/g, "") : l))
    .join("");
  return Array.from(t.replace(/[\s0-9:-]/g, ""));
}

/** Levenshtein distance between two arrays of characters. */
export function editDistance(a: readonly string[], b: readonly string[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row.push(
        Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      );
    prev = row;
  }
  return prev[b.length];
}
