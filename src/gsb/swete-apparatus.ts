// Swete's apparatus (#218): the variant notes at the foot of each page,
// transcribed as printed into data/sources/swete/apparatus/<book>/
// vN-LLLL.txt, one line per verse entry. This module parses those files,
// matches each note's lemma (the words before `]`) to a word span of our
// verse text, and turns every note into rows (one per witness). The format
// is in data/sources/swete/README.md ("The apparatus"). Pure functions: the
// commands are `npm run gsb:swete -- apparatus ...` (./swete-cli.ts).

import { type Box, baseLetters, type OcrLine } from "./swete.js";

/** One reading of a note: an operator, the words printed, the witnesses that read them, and marks. */
export interface Reading {
  /** `om` (omit), `pr` (add before), `+` (add after), or "" (the words replace the lemma). */
  readonly op: "om" | "pr" | "+" | "";
  readonly words: readonly string[];
  readonly witnesses: readonly string[];
  /** Editorial words, parenthesized remarks and signs, as printed: `sup ras`, `(item 2)`, `※`. */
  readonly marks: readonly string[];
  /**
   * A reading printed inside the lemma (`πιειν (πειν B*) και φαγειν]`):
   * the index of the printed lemma word it stands for.
   */
  readonly at?: number;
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

/**
 * A Greek witness siglum as printed, with its correctors and marks (A, B*,
 * Bᵃᵇ, ℵᶜ·ᵃ, Aᵐᵍ, Dˢⁱˡ, 87ᵛⁱᵈ). Swete's lists of sigla (vol. I leaf 32, vol.
 * II leaf 20, vol. III leaf 24) and the leaves print: a Latin capital (A B C
 * D E F G ... O Q R T U V Z), ℵ, the Greek capitals Γ Δ Θ Λ Π that are not
 * Latin look-alikes, and a number of two or three digits (87, Chisianus, in
 * Daniel). Swete's italic capitals (𝐷, Grabe's readings of the lost parts of
 * Cotton Genesis, beside the roman D of its fragments) are the mathematical
 * italic letters 𝐴-𝑍. The Psalms of Solomon have lower-case sigla (c h i l m p r v):
 * `parseApparatus(text, { lowerSigla: true })`.
 */
const UPPER = String.raw`(?:[A-Z𝐴-𝑍]|ℵ|[ΓΔΘΛΠ]|[0-9]{2,3})`;
const LOWER = String.raw`(?:[A-Z𝐴-𝑍]|ℵ|[ΓΔΘΛΠ]|[0-9]{2,3}|[chilmprv])`;
// A comma joins two correctors of one manuscript: ℵᶜ·ᵃ,ᶜ·ᵇ (Isa leaf 150).
const MOD = String.raw`(?:[*?·¹²³⁰-⁹]|\p{Lm}|,(?=\p{Lm}))*`;
const siglumRx = (lower: boolean) => new RegExp(`${lower ? LOWER : UPPER}${MOD}`, "gu");
const siglaRx = (lower: boolean) => new RegExp(`^(?:${lower ? LOWER : UPPER}${MOD})+$`, "u");

/**
 * Citations of a version or of the Three, which rule 21 (data/AGENTS.md)
 * keeps out: drop them from the file and record each in the leaf's
 * decisions. A capitalized Latin word (Syr, Syrᵛⁱᵈ, Syr-hex, Aq, Arm), not a
 * siglum, or a Greek letter with a prime (α′ σ′ θ′, οἱ γ′), but not ο′,
 * the Seventy (`κατα τους ο′ 87`, Daniel's title).
 */
export const NOT_GREEK_WITNESS =
  /^(?:[A-Z][a-z]+(?:-[a-z]+)?\.?(?:[*?]|\p{Lm})*|(?!ο′$)\p{Script=Greek}{1,2}[′'ʹ])$/u;

const GREEK = /\p{Script=Greek}/u;

/** How the sigla of one book are read. */
interface Sigla {
  readonly is: (t: string) => boolean;
  readonly split: (t: string) => string[];
}
const siglaOf = (lower: boolean): Sigla => {
  const one = siglumRx(lower);
  const all = siglaRx(lower);
  return {
    is: (t) => all.test(t) && !NOT_GREEK_WITNESS.test(t),
    split: (t) => t.match(one) ?? [],
  };
};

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
function readings(
  toks: readonly string[],
  where: string,
  problems: string[],
  sg: Sigla
): Reading[] {
  const out: { op: Reading["op"]; words: string[]; witnesses: string[]; marks: string[] }[] = [];
  let cur: (typeof out)[number] | null = null;
  const fresh = (op: Reading["op"]) => {
    cur = { op, words: [], witnesses: [], marks: [] };
    out.push(cur);
    return cur;
  };
  toks.forEach((t, i) => {
    const ended = cur !== null && (cur as (typeof out)[number]).witnesses.length > 0;
    if (citesWitness(t, sg)) {
      // `(τις BᵃᵇA)`: the readings of other witnesses, in parentheses. Sigla
      // printed after it go with the reading before it: `πολις ℵ* (-λεις
      // ℵᶜ·ᵇ) Q*` is πολις in ℵ* and Q* (Isa leaf 150).
      const before = cur;
      out.push(
        ...readings(tokens(t.slice(1, -1)), where, problems, sg).map((r) => ({
          op: r.op,
          words: [...r.words],
          witnesses: [...r.witnesses],
          marks: [...r.marks],
        }))
      );
      cur = before ?? out[out.length - 1];
    } else if (/^\(.+\)$/u.test(t) && sg.is(t.slice(1, -1))) {
      // `(Dᵛⁱᵈ)`: more witnesses for the reading, in parentheses
      (cur ?? fresh("")).witnesses.push(...sg.split(t.slice(1, -1)));
    } else if (t === "om" || t === "pr" || t === "+") {
      fresh(t);
    } else if (t.startsWith("+") && GREEK.test(t)) {
      // `+και` printed without a space
      fresh("+").words.push(t.slice(1));
    } else if (sg.is(t) && !/^lit/.test(toks[i + 1] ?? "")) {
      // (`seq ras 10 litt`: a count, not the siglum 10)
      (cur ?? fresh("")).witnesses.push(...sg.split(t));
    } else if (NOT_GREEK_WITNESS.test(t)) {
      problems.push(
        `${where}: ${t} is not a Greek manuscript: drop the citation (rule 21) and record it with apparatus flag ... 'dropped: ...'`
      );
    } else if (GREEK.test(t) && !t.startsWith("(")) {
      (ended || cur === null ? fresh("") : cur).words.push(t);
    } else {
      (cur ?? fresh("")).marks.push(t);
    }
  });
  for (const r of out) {
    if (r.witnesses.length === 0)
      problems.push(`${where}: a reading with no witness: ${r.words.join(" ")}`);
  }
  return out;
}

/** A parenthesized remark that gives other witnesses' readings: `(τις BᵃᵇA)`, `(εγκ. Bᵇ)`. */
const citesWitness = (t: string, sg: Sigla) =>
  t.startsWith("(") && GREEK.test(t) && tokens(t.slice(1, -1)).some(sg.is);

/** Parse one entry line's notes (the text after its ref). */
function parseNotes(text: string, where: string, problems: string[], sg: Sigla): Note[] {
  return text.split(/\s+\|\s+|\s*\|\s*$/).flatMap((raw, i): Note[] => {
    const s = raw.trim();
    if (s === "") return [];
    const at = `${where} note ${i + 1}`;
    if (s.startsWith("["))
      problems.push(
        `${at}: a bracketed note (${s}): write it without the brackets and flag it 'ambiguous: format: ...'`
      );
    const ours = /^\{([^}]+)\}\s*(.*)$/.exec(s);
    if (ours) {
      if (ours[2].includes("]")) problems.push(`${at}: a supplied {lemma} with a printed lemma]`);
      return [
        {
          lemma: tokens(ours[1]),
          ours: true,
          lemmaWitnesses: [],
          readings: readings(tokens(ours[2]), at, problems, sg),
        },
      ];
    }
    const k = s.indexOf("]");
    if (k >= 0) {
      const left = tokens(s.slice(0, k));
      let n = left.length;
      while (n > 0 && sg.is(left[n - 1])) n--;
      if (n === 0) problems.push(`${at}: no lemma before ]`);
      const lemma = left.slice(0, n);
      // `πιειν (πειν B*) και φαγειν]`: a reading inside the lemma stands for
      // the lemma word before it (its index among the printed words).
      const inner = lemma.flatMap((t, j) =>
        citesWitness(t, sg)
          ? readings([t], at, problems, sg).map((r) => ({
              ...r,
              at: lemma.slice(0, j).filter((x) => !x.startsWith("(")).length - 1,
            }))
          : []
      );
      return [
        {
          lemma,
          ours: false,
          lemmaWitnesses: left.slice(n).flatMap(sg.split),
          readings: [...readings(tokens(s.slice(k + 1)), at, problems, sg), ...inner],
        },
      ];
    }
    const rs = readings(tokens(s), at, problems, sg);
    // `om X A`: the omitted words are the lemma.
    const om = rs.length > 0 && rs[0].op === "om" && rs[0].words.length > 0;
    // `om αυτη 1° A`: the occurrence goes with the lemma.
    const occ = om ? rs[0].marks.filter((m) => /^[0-9]+°$/.test(m)) : [];
    return [
      { lemma: om ? [...rs[0].words, ...occ] : [], ours: false, lemmaWitnesses: [], readings: rs },
    ];
  });
}

/**
 * Parse an apparatus file. LOWERSIGLA: the book's sigla are lower-case
 * letters too (the Psalms of Solomon's c h i l m p r v).
 */
export function parseApparatus(text: string, opts: { lowerSigla?: boolean } = {}): ApparatusFile {
  const sg = siglaOf(opts.lowerSigla === true);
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
    lines.push({ line: n, ref: m[1], text: m[2], notes: parseNotes(m[2], where, problems, sg) });
  }
  if (scan === null) problems.push("no `# <scan> leaf LLLL (printed page N)` header line");
  if (box === null) problems.push("no `# box Y0 Y1 X0 X1` header line");
  return { scan, leaf, printedPage, box, done, lines, problems };
}

/** Whether BOOK's sigla include lower-case letters (the Psalms of Solomon). */
export const lowerSigla = (book: string) => book === "pssol";

// ---- Matching ----------------------------------------------------------------

/** A word compared as Swete's apparatus prints it: no accents or breathings, no punctuation. */
const bare = (w: string) => baseLetters(w).replace(/[^\p{L}]/gu, "");

/** A or B written with an abbreviation mark: an overline (κ̅ς̅) or a macron (Δᾱδ). */
const barred = (w: string) => /[̄̅]/u.test(w.normalize("NFD"));

/** The letters of A in order in B, with the same first and last letter. */
function contracts(a: string, b: string): boolean {
  if (a === "" || a.length >= b.length || a[0] !== b[0] || a.at(-1) !== b.at(-1)) return false;
  let i = 0;
  for (const c of b) if (c === a[i]) i++;
  return i === a.length;
}

/**
 * The words Greek scribes write as nomina sacra (κ̅ς̅ κύριος, θ̅ς̅ θεός,
 * π̅ρ̅ς̅ πατρός, ι̅η̅λ̅ Ἰσραήλ ...), by their first letters. Swete sometimes
 * prints the short form without its bar (`κς (2°) sup ras B?ᵛⁱᵈ`).
 */
const SACRA =
  /^(?:κυρι|θε[οωε]|ιησο|χριστ|πνευμ|πατ[ηερ]|μητ|υι[οω]|σωτ|ανθρωπ|ουραν|ισραηλ|ιερουσαλ)/u;

/** Whether short form A (barred or not) is the nomen sacrum of word B. */
const sacrum = (a: string, b: string) => SACRA.test(bare(b)) && contracts(bare(a), bare(b));

/** Whether lemma word L (as printed) can stand for verse word W: where a note applies. */
function wordMatches(l: string, w: string): boolean {
  const b = bare(w);
  if (l.endsWith(".")) return b.startsWith(bare(l)) && bare(l) !== ""; // θυγ. = θυγατέρες
  // Any abbreviation with a bar (κ̅ς̅, Δᾱδ = Δαυειδ), or a nomen sacrum without one (κς).
  if (barred(l) || sacrum(l, w)) return contracts(bare(l), b);
  return bare(l) === b;
}

/**
 * Whether reading word R gives lemma word L (what the note says): the same
 * letters, or L's nomen sacrum. Another abbreviation is a different form
 * (Δᾱδ for Δαυειδ is a substitution, not agreement).
 */
const sameWord = (r: string, l: string) =>
  bare(r) === bare(l) ||
  sacrum(r, l) ||
  sacrum(l, r) ||
  // `(ευθ. Rᵃ)`: an abbreviation with its point
  (r.endsWith(".") && bare(r) !== "" && bare(l).startsWith(bare(r)));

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
  "book\tref\tleaf\tline\tnote\tlemma\tcommon\twords\tmatched\twitness\tkind\top\treading\tmarks\tstatus";

/** Each note's kind: what the reading does to the lemma. */
export type Kind = "substitution" | "omission" | "addition" | "transposition" | "agrees";

const GAP = new Set(["—", "...", "…"]);

/** The printed words of a lemma: no occurrence, gap or remark. */
const lemmaWords = (lemma: readonly string[]) =>
  lemma.filter((t) => !/^[0-9]+°$/.test(t) && !t.startsWith("(") && !GAP.has(t));

function kindOf(lemma: readonly string[], read: Reading): Kind {
  // A gap in the reading, spaced or not (`αυτους...βασιλεια`), as in the lemma.
  const r: Reading = {
    ...read,
    words: read.words.flatMap((w) => w.split(/\.\.\.|…/u)).filter((w) => w !== ""),
  };
  if (r.op === "om") return "omission";
  if (r.op === "pr" || r.op === "+") return "addition";
  // Witnesses with no words after `]` (`επιστραφητι B*A]`) read the lemma.
  if (r.words.length === 0) return "agrees";
  // Swete cites witnesses for the text itself (`θυγατηρ BA`), a nomen sacrum
  // perhaps without its bar (`κς (2°) sup ras B?ᵛⁱᵈ`).
  // Over an erasure Swete may print only the letters written there: the
  // start of the last word (`τον τοπον οπου κοι sup ras`), or, for a lemma
  // of one word, any of its letters (`εποιησαν] α sup ras Aᵃ`).
  const ras = r.marks.some((m) => /\bras\b/.test(m));
  const last = (w: string, l: string, i: number) =>
    ras &&
    i === lemma.length - 1 &&
    ((bare(w).length >= 3 && bare(l).startsWith(bare(w))) ||
      (lemma.length === 1 && bare(w) !== "" && bare(l).includes(bare(w))));
  if (
    r.words.length === lemma.length &&
    r.words.every((w, i) => sameWord(w, lemma[i]) || last(w, lemma[i], i))
  )
    return "agrees";
  // The same words in another order (κ̅ς̅ μοι for μοι Κύριος).
  if (lemma.length > 1 && lemma.length === r.words.length) {
    const left = [...lemma];
    const same = r.words.every((w) => {
      const i = left.findIndex((l) => sameWord(w, l) || wordMatches(w, l) || wordMatches(l, w));
      return i >= 0 && left.splice(i, 1).length === 1;
    });
    if (same) return "transposition";
  }
  return "substitution";
}

/**
 * The words of SPAN a reading inside the lemma stands for: as many as it has
 * words (at least one), ending at lemma word AT (`τον δευτερον (του δευτερου
 * B*) του ιλαστηριου]`: τον δευτερον).
 */
function inner(span: [number, number], at: number, n: number): [number, number] {
  const end = span[0] + at;
  return [Math.max(span[0], end - Math.max(1, n) + 1), end];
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

/** A word of Swete's own verse as the common numbering has it: its verse and its number there. */
export type CommonWord = readonly [ref: string, n: number];

/**
 * Swete's own `c:v` -> its text, and the common place of each of its words:
 * built from the same page files twice, once by his own numbers (`{=c:v}`
 * removed) and once by the common ones (versification.tsv applied), so the
 * two word streams are the same words. Null where they are not (a page with
 * text before Swete's first own verse number).
 */
export function ownToCommon(
  own: readonly (readonly [string, string])[],
  common: readonly (readonly [string, string])[]
): Map<string, readonly CommonWord[]> | null {
  const split = (t: string) => t.split(" ").filter((w) => w !== "");
  const stream = common.flatMap(([ref, t]) => split(t).map((_, i): CommonWord => [ref, i + 1]));
  const out = new Map<string, CommonWord[]>();
  let k = 0;
  for (const [ref, t] of own) {
    const ws = split(t);
    out.set(ref, [...(out.get(ref) ?? []), ...stream.slice(k, k + ws.length)]);
    k += ws.length;
  }
  return k === stream.length ? out : null;
}

/** A span's common place: its verse and `n`, `n-m`, or `n-c:v#m` across two verses. */
function commonPlace(
  ref: string,
  span: [number, number],
  places: readonly CommonWord[] | undefined
): [string, string] {
  const [a, b] = span;
  if (!places || !places[a - 1] || !places[b - 1]) return [ref, a === b ? String(a) : `${a}-${b}`];
  const [r1, n1] = places[a - 1];
  const [r2, n2] = places[b - 1];
  if (r1 !== r2) return [r1, `${n1}-${r2}#${n2}`];
  return [r1, n1 === n2 ? String(n1) : `${n1}-${n2}`];
}

/**
 * The rows of one book's apparatus: one per witness of each reading (and
 * one `agrees` row per witness printed with the lemma). VERSES maps Swete's
 * own `c:v` to the verse text; LEAVES are the parsed files with their leaf;
 * COMMON (from `ownToCommon`) gives each word's place in the common
 * numbering (`data/greek/`), the same as Swete's own where it is absent.
 */
export function apparatusRows(
  book: string,
  leaves: readonly [number, ApparatusFile][],
  verses: ReadonlyMap<string, string>,
  common: ReadonlyMap<string, readonly CommonWord[]> | null = null
): { rows: string[][]; status: Status[] } {
  const rows: string[][] = [];
  const status: Status[] = [];
  /** The verses of REF, a verse or a range in one chapter (`3:91-92`). */
  const refs = (ref: string) => {
    if (!ref.includes("-")) return [ref];
    const [c, vs] = ref.split(":");
    const [a, b] = vs.split("-").map(Number);
    return Array.from({ length: b - a + 1 }, (_, k) => `${c}:${a + k}`);
  };
  for (const [leaf, file] of leaves) {
    for (const e of file.lines) {
      e.notes.forEach((note, i) => {
        const emit = (ref: string, witness: string, kind: Kind, r: Reading | null) => {
          const words = ref.includes("-")
            ? refs(ref)
                .map((x) => verses.get(x) ?? "")
                .join(" ")
            : verses.get(ref);
          const ws = words === undefined ? [] : words.split(" ").filter((w) => w !== "");
          const places = common ? refs(ref).flatMap((x) => common.get(x) ?? []) : undefined;
          const bis =
            note.lemma.includes("(bis)") || note.readings.some((x) => x.marks.includes("(bis)"));
          const row = (st: Status, span: [number, number] | null) => {
            const [cref, cwords] = span === null ? ["", ""] : commonPlace(ref, span, places);
            rows.push([
              book,
              ref,
              String(leaf),
              String(e.line),
              String(i + 1),
              note.ours ? "{" + note.lemma.join(" ") + "}" : note.lemma.join(" "),
              cref,
              cwords,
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
          for (const span of m.spans) {
            // A reading inside the lemma stands for its own word of the span
            // (ponytail: only where the lemma has no gap; with one, the whole span).
            const gapless = !note.lemma.some((t) => t === "—" || t === "..." || t === "…");
            row("ok", r?.at !== undefined && gapless ? inner(span, r.at, r.words.length) : span);
          }
        };
        const lemma = lemmaWords(note.lemma);
        for (const w of note.lemmaWitnesses) emit(e.ref, w, "agrees", null);
        for (const r of note.readings) {
          const part =
            r.at === undefined ? null : inner([0, lemma.length - 1], r.at, r.words.length);
          const kind = kindOf(part === null ? lemma : lemma.slice(part[0], part[1] + 1), r);
          for (const ref of [e.ref, ...itemRefs(e.ref, r)]) {
            for (const w of r.witnesses) emit(ref, w, kind, r);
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

// ---- OCR cleanup ---------------------------------------------------------------

/** Greek capitals Tesseract reads for Latin sigla, and the Latin they stand for. */
const LOOKALIKE: Readonly<Record<string, string>> = {
  Α: "A",
  Β: "B",
  Ε: "E",
  Ζ: "Z",
  Η: "H",
  Ι: "I",
  Κ: "K",
  Μ: "M",
  Ν: "N",
  Ο: "O",
  Ρ: "P",
  Τ: "T",
  Υ: "Y",
  Χ: "X",
};
const CAPS = /^[A-ZℵΑ-Ω]+$/u;

/**
 * Tesseract's misreadings of Swete's Latin apparatus words, by token (after
 * the accents are stripped), found on the Ruth pilot (#218). Kept small and
 * exact: a wrong guess here costs the transcriber more than none.
 */
const TOKENS: Readonly<Record<string, string>> = {
  // om
  οιη: "om",
  οη: "om",
  οπι: "om",
  οπλ: "om",
  οηλ: "om",
  οια: "om",
  οιαη: "om",
  οιχ: "om",
  ΟΙ: "om",
  // pr
  ΡΥ: "pr",
  ΡΓ: "pr",
  ΡΟΥ: "pr",
  ΤΥ: "pr",
  ΟΓ: "pr",
  // the separator
  "[": "|",
  "||": "|",
  "|[": "|",
  "[|": "|",
  "[||": "|",
  "!": "|",
  // +
  "-": "+",
};

/** Roman chapter numerals, as Tesseract gives them (Ι for I). */
const ROMAN = /^[ΙIVXΧ]+$/u;

/**
 * The OCR of an apparatus band made ready to correct: the accents and
 * breathings Tesseract adds to Swete's unaccented apparatus stripped, Greek
 * look-alike capitals in a siglum mapped to Latin (Α → A), the common
 * misreadings of `om`, `pr`, `+`, `|`, `1°` and `(item N)` fixed, words
 * hyphenated at a line end joined, and the margin siglum (the manuscript
 * Swete prints beside the first line, outside the notes) dropped; ALEPH
 * (volumes II and III, which cite ℵ) maps its misreadings. Returns
 * the text and what it dropped, for the transcriber to check.
 */
export function normalizeOcr(
  raw: string,
  opts: { aleph?: boolean } = {}
): { text: string; dropped: string[] } {
  const dropped: string[] = [];
  const pre = raw
    .normalize("NFC")
    .replace(/(\p{L})-\n(\S+) ?/gu, "$1$2\n")
    // Before the accents go: `Ἔ`/`Ἐ` is `+`, `ἃ` is A, `Β᾽` is B*.
    .replace(/(?<!\S)-?[ἜἘ](?!\S)/gu, "+")
    .replace(/(?<!\S)[ἃἅ](?!\S)/gu, "A")
    // Daniel (leaves 522, 524): ※ read as ΑΧ', Syr as ϑγυ7η, ογυ1, ϑυγιβ, Θγγε.
    .replace(/(?<!\S)[“"]?ΑΧ['᾽’](?!\S)/gu, "※")
    .replace(/(?<!\S)(?:ϑγ|ϑυγ|ογ[γυ]|Θγγ)\S*/gu, "Syr")
    .replace(/(?<=(?<!\S)[ΑΒA-Z])[᾽'΄’"ʼ](?!\S)/gu, "*");
  const stripped = Array.from(pre.normalize("NFD"))
    .filter((c) => !/[̀-̃̆-ͯ᾽᾿῾΄´`’ʼ]/u.test(c))
    .join("")
    .normalize("NFC");
  const fixed = stripped
    .replace(/\][-7]+(?!\S)/gu, "] +")
    .replace(/\]\)/gu, "]")
    .replace(/(?<=\S)\}(?=\s|$)/gu, "]")
    .replace(/\(\[*[^\s()]{2,6}\s+([0-9]{1,2})[)}\]]/gu, "(item $1)")
    .replace(/(?<!\S)([123])(?:9[57]?|7|ο)(?=[\])])/gu, "$1°")
    .replace(/\(([123])(?:9|7)\)/gu, "($1°)")
    .replace(/(?<!\S)5\S{0,3}\s+[ΓγτΤ]{1,2}α[5β](?!\S)/gu, "sup ras")
    .replace(/(?<!\S)56\S\s+τ\S{1,3}(?!\S)/gu, "seq ras")
    .replace(/([A-ZΑ-Ωℵ])[[|]([A-ZΑ-Ωℵ])/gu, "$1 | $2")
    // B's correctors ᵃᵇ read as capitals: ΒΑΡΑ, Β8Ρ, ΒΡ (Bᵃᵇ, then A).
    .replace(/(?<!\S)Β[ΑΔ8]?[ΡΟ](?=[ΑA]?(?:\s|$|\)))/gmu, "Bᵃᵇ")
    .replace(/\(\S{1,2} [ΡρP]ε[Υγ]βου\)/gu, "(superscr)")
    // A doubled vowel from an accent read as a letter (θυγατηηρ, αυυτον).
    .replace(/ηη/gu, "η")
    .replace(/υυ/gu, "υ");
  const lines = fixed.split("\n").map((line) =>
    line
      .split(/\s+/)
      .filter((t) => t !== "")
      .flatMap((t): string[] => {
        if (t in TOKENS) return [TOKENS[t]];
        // ℵ (volumes II and III) is read as δ, ℵᶜ·ᵃ as δες, δεο, δοα (Ps leaf 240).
        if (opts.aleph && t === "δ") return ["ℵ"];
        if (opts.aleph && /^δ(?:ες|εο|οα)\S{0,2}$/u.test(t)) return ["ℵᶜ·ᵃ"];
        if (/^\[\p{L}/u.test(t)) return ["|", t.slice(1)];
        if (ROMAN.test(t) && t.length > 1) return [t.replaceAll("Ι", "I").replaceAll("Χ", "X")];
        // A siglum cluster, perhaps with a `|` (or `Ι`) run on: ΑΙ, ΒΑ, Α|.
        const m = /^(.+?)([|Ι!]?)$/u.exec(t) as RegExpExecArray;
        const body = m[1].replace(/[*?]+$/u, "");
        if (!CAPS.test(body) || !/[ΑΒΕΖΗΚΜΝΟΡΤΥΧ]/u.test(body) || body.length > 4) return [t];
        const latin = Array.from(m[1], (c) => LOOKALIKE[c] ?? c).join("");
        return m[2] === "" ? [latin] : [latin, "|"];
      })
  );
  // The margin siglum: alone before the first verse number (left, even
  // pages), or after the last note of the first line (right, odd pages).
  const first = lines.findIndex((l) => l.length > 0);
  if (first >= 0) {
    const l = lines[first];
    const lone = (t: string | undefined) =>
      t !== undefined && /^(?:[A-Zℵ]{1,3}|[^\s0-9]{1,2})$/u.test(t) && !/^[|+]$/.test(t);
    if (l.length > 1 && lone(l[0]) && /^(?:[0-9]+\.?|[IVX]+)$/.test(l[1])) {
      dropped.push(`the margin siglum ${l[0]} before the first note`);
      l.shift();
    }
    const n = l.length;
    if (n > 1 && /^[A-Zℵ]{1,3}$/.test(l[n - 1]) && (l[n - 2] === "|" || /\]$/.test(l[n - 2]))) {
      dropped.push(`the margin siglum ${l[n - 1]} after the first line's last note`);
      l.pop();
    }
  }
  return { text: lines.map((l) => l.join(" ")).join("\n"), dropped };
}

/**
 * The apparatus band of a leaf from its OCR LINES (page pixels): every line
 * below the main text (the lowest of MAINS, the main-text boxes of every
 * book on the leaf, so a leaf shared by two books has one band below both),
 * less the page number. Its left and right edges are the measure of the
 * notes' lines after the first, so the margin siglum beside the first line
 * stays out; null when there is no line below the text.
 */
export function apparatusBand(lines: readonly OcrLine[], mains: readonly Box[]): Box | null {
  const bottom = Math.max(...mains.map((b) => b[1]));
  const centre = (mains[0][2] + mains[0][3]) / 2;
  // The page number: digits, or one short word centered below the notes
  // (Tesseract grc reads 60 as οο).
  const folio = ([, , ws]: OcrLine) =>
    ws.every(([, , , , t]) => /^[0-9]+$/.test(t)) ||
    (ws.length === 1 &&
      ws[0][2] - ws[0][0] < 150 &&
      Math.abs((ws[0][0] + ws[0][2]) / 2 - centre) < 150);
  const band = lines.filter((l) => l[0] > bottom + 10 && !folio(l));
  if (band.length === 0) return null;
  const rest = band.slice(1).flatMap(([, , ws]) => ws);
  const main = mains[0];
  return [
    Math.min(...band.map(([y0]) => y0)) - 12,
    Math.max(...band.map(([, y1]) => y1)) + 12,
    // ponytail: the measure from the OCR's word boxes; a junk word in the
    // margin widens it (set the band by hand), and one line of notes falls
    // back on the main box.
    rest.length ? Math.min(...rest.map(([x0]) => x0)) - 15 : main[2] - 25,
    rest.length ? Math.max(...rest.map(([, , x1]) => x1)) + 15 : main[3] + 70,
  ];
}
