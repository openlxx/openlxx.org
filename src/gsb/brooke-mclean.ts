// Brooke–McLean's apparatus (#219, part of #217): the Larger Cambridge
// Septuagint's notes on the Greek manuscripts, transcribed as printed (less
// the versions, the Fathers and the Three, rule 21) into
// data/sources/brooke-mclean/apparatus/<book>/v<vol>p<part>-LLLL.txt, one
// line per verse entry. This module reads those files into the parsed form
// of Swete's apparatus (./swete-apparatus.ts), so its lemma matching and
// row building (`apparatusRows`) serve both. The format is in
// data/sources/brooke-mclean/README.md. Pure functions but the reader
// (`readBmLeaves`): the commands are `npm run gsb:brooke-mclean -- ...`
// (./brooke-mclean-cli.ts).

import { existsSync, readdirSync } from "node:fs";
import { readText } from "./core.js";
import type { ApparatusFile, EntryLine, Note, Reading } from "./swete-apparatus.js";
import {
  B_ALONE_HEADER,
  bAlone,
  readApparatusRows,
  type ApparatusRow,
  type Notation,
} from "./witnesses.js";

export const BM_ROOT = "data/sources/brooke-mclean";
export const BM_APPARATUS = `${BM_ROOT}/apparatus`;

/**
 * The books of the public-domain parts (`BM_SCANS`): Genesis to Ruth and 1-4
 * Kingdoms. The edition's later parts (1931-1940) and the books it never
 * reached are not covered.
 */
export const BM_BOOKS: ReadonlySet<string> = new Set(
  "gen exod lev num deut josh judg ruth 1kgdms 2kgdms 3kgdms 4kgdms".split(" ")
);

/** The public-domain parts (published 1930 or earlier) and their scans; README, "Scans". */
export const BM_SCANS: Readonly<Record<string, string>> = {
  "1.1": "p1oldtestamentin01broouoft", // Genesis, 1906
  "1.2": "p2oldtestamentin02broouoft", // Exodus and Leviticus, 1909
  "1.3": "p3oldtestamentin01broouoft", // Numbers and Deuteronomy, 1911
  "1.4": "p4oldtestamentin01broouoft", // Joshua, Judges and Ruth, 1917
  "2.1": "p2oldtestamentin01broouoft", // 1 and 2 Samuel (1-2 Kingdoms), 1927
  "2.2": "p2oldtestamentingr02broouoft", // 1 and 2 Kings (3-4 Kingdoms), 1930
};

/**
 * One siglum as printed: an uncial (a capital; Genesis' italic 𝐷 is Grabe's
 * collation of D), a minuscule (a small
 * letter, italic 𝑏 for one of the two b's, b′ for the other, italic 𝑖 beside i (3-4 Kingdoms), a subscript ₂
 * for the second alphabet: a₂ b₂ e₂), or a Holmes–Parsons number (cited in
 * ⟨ ⟩ from their edition); then its hand and doubt (`*`, `ᵃ`, `ᵇ`, `?`,
 * `ᵐᵍ`).
 */
const ONE = String.raw`(?:[A-Z𝐷][₀-₉]*′?|Δ[₀-₉]+|[a-z𝑏𝑖]₂?′?|[0-9]{1,3})(?:[*?¹²]|\p{Lm})*`;
const SIGLA_RX = new RegExp(`^(?:-?${ONE}|\\.(?=[0-9]))+$`, "u");
/** `rell` (the rest of the leaf's witnesses), `omn` (all), witnesses too. */
const ALL = new Set(["rell", "omn"]);
/**
 * The edition's Latin words that are also runs of sigla in alphabetical
 * order (`in` is i and n, `bis` b i s): sigla only as a reading's last run
 * (`pr του fin`), Latin before it (`periere in r`). A word whose letters are
 * out of order (`hab`, `lin`) is never a run (`ordered`). (ponytail: the
 * words read so far; add a new one here.)
 */
const LATIN = new Set(
  "pr bis corr add ad et ss periere in ex part def des del alt ast fin deest desunt nunc mutila non liquet".split(
    " "
  )
);
const GREEK = /\p{Script=Greek}/u;
/** Origen's signs (Genesis on; README, "Origen's signs"). */
const SIGN = /[※÷]/u;
/** One manuscript of a run with its own details, a sign among them: `G(sub ※)`, `v(mg)(sub ※)`. */
const SIGNED = new RegExp(`(${ONE})((?:\\([^()]*\\))*\\([^()]*[※÷][^()]*\\))`, "gu");

/** The base of a siglum, its manuscript: `a₂ᵃ?` a₂, `b′` b′, `N*` N, `𝐷ˢⁱˡ` D, `125` 125. */
export const bmManuscript = (w: string): string =>
  ALL.has(w)
    ? w
    : (/^(?:[0-9]+|[A-ZΔ][₀-₉]+|[A-Z𝐷]|[a-z𝑏𝑖]₂?′?)/u.exec(w)?.[0] ?? w).replace("𝐷", "D");

/** Whether T, a token with its parentheses taken out, is a run of sigla; LAST: the reading's last run. */
const isSigla = (t: string, last = false): boolean =>
  ALL.has(t) || ((last || !LATIN.has(t)) && SIGLA_RX.test(t) && ordered(t));

/**
 * Whether the run T's minuscules are in the edition's order:
 * a-z and a₂-z₂ (b, b′ and 𝑏 together, i and 𝑖), never backwards; a Latin word of
 * siglum letters (`hab`, `ext`, `sup`) is not.
 */
const ordered = (t: string): boolean => {
  const at = [...t.matchAll(new RegExp(ONE, "gu"))].map((m) => {
    const b = bmManuscript(m[0]).replace(/[′𝑏𝑖]/gu, (c) => ({ "𝑏": "b", "𝑖": "i" })[c] ?? "");
    return /^[a-z]₂?$/u.test(b) ? ORDER.indexOf(b) : /^[0-9]/u.test(b) ? Infinity : -1;
  });
  // (only the minuscules: an uncial is set after them now and then, `bc₂e₂N(uid)`)
  const m = at.filter((x) => x >= 0 && x !== Infinity);
  return m.every((x, k) => k === 0 || x >= m[k - 1]);
};

/** The minuscules' order: a-z, then the second alphabet a₂-z₂. */
const LETTERS = [..."abcdefghijklmnopqrstuvwxyz"];
const ORDER: readonly string[] = [...LETTERS, ...LETTERS.map((c) => `${c}₂`)];

/** The minuscules from A to B in `ORDER`, both included; none if either is not a minuscule. */
const through = (a: string, b: string): string[] => {
  const [i, j] = [ORDER.indexOf(a), ORDER.indexOf(b)];
  return i >= 0 && j >= i ? ORDER.slice(i, j + 1) : [];
};

/**
 * The leaf's witnesses (`# witnesses AMNa-im-qstv-c₂e₂`, the Greek part of
 * the line printed above the notes): each manuscript extant on the leaf, in
 * order, ranges expanded through `ORDER` (`v-c₂` is v to z, then a₂ b₂ c₂;
 * `a-km-y` leaves l out).
 */
export function expandWitnesses(s: string): string[] {
  // (b′ and the italic 𝑏 are b's place in the order: `𝑏-e` is 𝑏, c, d, e)
  return [...s.matchAll(/([A-Z𝐷][₀-₉]*|Δ[₀-₉]+)|([a-z𝑏]₂?′?)-([a-z]₂?)|([a-z𝑏]₂?′?)/gu)].flatMap(
    (m) =>
      m[2]
        ? [m[2], ...through(bmManuscript(m[2]).replace("𝑏", "b").replace("′", ""), m[3]).slice(1)]
        : [m[1]?.replace("𝐷", "D") ?? m[4]]
  );
}

/**
 * The leaf's witnesses extant on the whole page: `expandWitnesses` with those
 * printed in parentheses, extant on part of it only, left out
 * (`A(M)Na-i(m)n-q` A N a-i n-q).
 */
export const wholeWitnesses = (s: string): string[] =>
  expandWitnesses(s.replace(/\([^()]*\)/gu, ""));

/**
 * The sigla of a run as printed (`MNdefh-kmpr-vyb₂`, `N*tv*`, `18.70.128`),
 * one witness each; a range (`h-k`) is every witness of the leaf (WITNESSES,
 * `expandWitnesses`) from one to the other, or the letters between where an
 * end is not among them.
 */
export function splitSigla(run: string, witnesses: readonly string[]): string[] {
  if (ALL.has(run)) return [run];
  const parts = [...run.matchAll(new RegExp(`-?${ONE}`, "gu"))].map((m) => m[0]);
  return parts.flatMap((p, i) => {
    if (!p.startsWith("-")) return [p];
    const from = bmManuscript(parts[i - 1] ?? "");
    const to = p.slice(1);
    const [a, b] = [witnesses.indexOf(from), witnesses.indexOf(bmManuscript(to))];
    const between =
      a >= 0 && b > a ? witnesses.slice(a + 1, b) : through(from, bmManuscript(to)).slice(1, -1);
    return [...between, to];
  });
}

/** T's parenthesized details, outermost (`ow(ponit post (11) ...)`: one). */
const parens = (t: string): string[] => {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === "(" && depth++ === 0) from = i;
    else if (t[i] === ")" && depth > 0 && --depth === 0) out.push(t.slice(from, i + 1));
  }
  return out;
};

/** T with its parenthesized details taken out, nested ones too. */
const unparen = (t: string): string => {
  const u = t.replace(/\([^()]*\)/gu, "");
  return u === t ? t : unparen(u);
};

/** A manuscript with a sign of its own, and its details as marks. */
interface Signed {
  readonly witness: string;
  readonly marks: readonly string[];
}

/** The token T (`aG(sub ※)bc(mg)`): its sigla, the manuscripts with signs of their own, and the others' details. */
function runOf(t: string, witnesses: readonly string[]) {
  const run = unparen(t);
  // (`rell(hab sub ※ v-mg)`: the sign is another manuscript's, a plain detail)
  const signed: readonly Signed[] = ALL.has(run)
    ? []
    : [...t.matchAll(SIGNED)].map((m) => ({ witness: m[1], marks: parens(m[2]) }));
  return {
    sigla: splitSigla(run, witnesses).filter((w) => !signed.some((x) => x.witness === w)),
    signed,
    details: parens(signed.length > 0 ? t.replace(SIGNED, "") : t),
  };
}

/** Split S at SEP outside every bracket: ( ) ⟨ ⟩ ⟦ ⟧ { }, and a fragment's restored letters `[ηλ]`. */
export function splitTop(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let square = 0;
  let from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "[") square++;
    else if (c === "]" && square > 0) square--;
    else if (square > 0) continue;
    else if ("(⟨⟦{".includes(c)) depth++;
    else if (")⟩⟧}".includes(c)) depth = Math.max(0, depth - 1);
    else if (depth === 0 && s.startsWith(sep, i)) {
      out.push(s.slice(from, i));
      from = i + sep.length;
      i += sep.length - 1;
    }
  }
  return [...out, s.slice(from)].map((x) => x.trim()).filter((x) => x !== "");
}

/** `⟨...⟩` taken off: the inside and whether it was there (a Holmes–Parsons citation). */
const unwrapHp = (s: string): [string, boolean] =>
  /^⟨[^⟨⟩]*⟩$/u.test(s) ? [s.slice(1, -1).trim(), true] : [s, false];

/**
 * One reading: `[om|pr|+] words... [Latin...] sigla... [(remark)]`, with
 * `⟦...⟧` (the edition's details of a long reading) and parenthesized
 * remarks kept as marks. The sigla are the tokens at its end. A manuscript
 * with a sign of its own (`aG(sub ※)bc`) comes out as a reading of its own,
 * after the others, so the sign is not laid to them.
 */
function reading(given: string, witnesses: readonly string[], problems: string[]): Reading[] {
  const [s, hp] = unwrapHp(given.trim());
  const marks: string[] = hp ? ["⟨HP⟩"] : [];
  const detail = /\s*(⟦.*⟧)\s*$/u.exec(s);
  const body = detail ? s.slice(0, detail.index) : s;
  if (detail) marks.push(detail[1]);
  // (a Holmes–Parsons number set against the sigla, `c₂e₂⟨246⟩`, is a run of its own)
  const toks = splitTop(body.replace(/([^\s(])⟨/gu, "$1 ⟨"), " ");
  // the sigla run(s) at the end, parentheses printed against them as marks
  let k = toks.length;
  const sigla: string[] = [];
  const tail: string[] = [];
  const signed: Signed[] = [];
  while (k > 0) {
    const t = toks[k - 1];
    const paren = /^\(.*\)$/u.test(t);
    // Holmes–Parsons numbers beside the edition's own sigla: `rell ⟨236.241⟩`
    const hpRun = /^⟨([0-9.*?\p{Lm}]+)\s*(\([^()]*\))?⟩$/u.exec(t);
    const bare = unparen(t);
    // (a doubt or hand spaced after the sigla, `⟨κατελιπεν 18 uid⟩`, `64 txt`, is a mark)
    if (paren || (["uid", "txt", "mg"].includes(t) && k === toks.length)) {
      if (SIGN.test(t))
        problems.push(`a sign set apart from its manuscript, write G(sub ※): ${given}`);
      tail.unshift(t);
    } else if (hpRun && SIGN.test(hpRun[2] ?? "")) {
      const run = splitSigla(hpRun[1], witnesses);
      sigla.unshift(...run.slice(0, -1));
      signed.unshift({ witness: run.at(-1) ?? "", marks: ["⟨HP⟩", hpRun[2]] });
      if (run.length > 1) marks.push("⟨HP⟩");
    } else if (hpRun) {
      sigla.unshift(...splitSigla(hpRun[1], witnesses));
      if (hpRun[2]) tail.unshift(hpRun[2]);
      if (!marks.includes("⟨HP⟩")) marks.push("⟨HP⟩");
    } else if (bare !== "" && isSigla(bare, sigla.length + signed.length === 0)) {
      const run = runOf(t, witnesses);
      sigla.unshift(...run.sigla);
      signed.unshift(...run.signed);
      tail.unshift(...run.details);
    } else break;
    k--;
  }
  const head = toks.slice(0, k);
  const op = (["om", "pr", "+"] as const).find((o) => head[0] === o) ?? "";
  const rest = op ? head.slice(1) : head;
  // (an occurrence, `και 3° sup ras q`, places the lemma: not a word read)
  // (and a parenthesis inside a reading, `και (+ του Δ₁₀) πιειν`, a remark)
  const occ = (t: string) => /^[0-9]+°$/u.test(t);
  const word = (t: string) => (GREEK.test(t) && !t.startsWith("(")) || t === "—";
  const words = lemmaTokens(rest.filter(word).join(" ")).filter((t) => !occ(t));
  marks.push(...rest.filter((t) => !word(t) && !occ(t)));
  if (sigla.length + signed.length === 0) problems.push(`a reading with no witness: ${given}`);
  const all: Reading = { op, words, witnesses: sigla, marks: [...marks, ...tail] };
  return [
    ...(sigla.length > 0 || signed.length === 0 ? [all] : []),
    ...signed.map((x) => ({ ...all, witnesses: [x.witness], marks: [...marks, ...x.marks] })),
  ];
}

/** A lemma's tokens, a dash between two words its own token (`τω—κριτας`: τω — κριτας). */
const lemmaTokens = (s: string) =>
  s
    .replace(/—/gu, " — ")
    .split(/\s+/u)
    .filter((t) => t !== "");

/** One note: `lemma [sigla]] readings` (`:` between readings), `{ours} readings`, `om words sigla`, or `words remark sigla`. */
function note(given: string, witnesses: readonly string[], problems: string[]): Note[] {
  const [s, hp] = unwrapHp(given);
  const read = (x: string): Reading[] =>
    reading(x, witnesses, problems).map((r) => (hp ? { ...r, marks: ["⟨HP⟩", ...r.marks] } : r));
  const ours = /^\{([^}]*)\}\s*(.*)$/u.exec(s);
  const close = splitTop(s, "] ");
  if (ours) {
    return [
      {
        lemma: lemmaTokens(ours[1]),
        ours: true,
        lemmaWitnesses: [],
        readings: splitTop(ours[2], " : ").flatMap(read),
      },
    ];
  }
  if (close.length === 2 || s.endsWith("]")) {
    const [l, r = ""] = s.endsWith("]") ? [s.slice(0, -1), ""] : close;
    const toks = splitTop(l, " ");
    let k = toks.length;
    while (k > 0 && isSigla(unparen(toks[k - 1]), k === toks.length)) k--;
    const runs = toks.slice(k).map((t) => runOf(t, witnesses));
    // (a manuscript of the lemma with a sign of its own: it reads the lemma, under the sign)
    const signed = runs
      .flatMap((x) => x.signed)
      .map((x): Reading => ({ op: "", words: [], witnesses: [x.witness], marks: x.marks }));
    return [
      {
        lemma: lemmaTokens(toks.slice(0, k).join(" ")),
        ours: false,
        lemmaWitnesses: runs.flatMap((x) => x.sigla),
        readings: [...signed, ...splitTop(r, " : ").flatMap(read)],
      },
    ];
  }
  // readings with no lemma (`subscr ρουθ BM(uid)Nafhrx : ρουθ τελος i : ...`)
  const several = splitTop(s, " : ");
  if (several.length > 1)
    return [
      {
        lemma: [],
        ours: false,
        lemmaWitnesses: [],
        readings: several.flatMap(read),
      },
    ];
  // no lemma printed: the words omitted, or the words remarked on (those
  // before the first Latin word: `τη δευτερα ρουθ periere in r`)
  const toks = splitTop(s, " ");
  const from = toks[0] === "om" ? 1 : 0;
  // (a numbered fragment, `Δ₉`, is a siglum, not a Greek word)
  const end = toks.findIndex(
    (t, i) => i >= from && !GREEK.test(t.replace(/Δ[₀-₉]+/gu, "")) && !/^[0-9]+°$/u.test(t)
  );
  const lemma = lemmaTokens(toks.slice(from, end < 0 ? toks.length : end).join(" "));
  return [{ lemma, ours: false, lemmaWitnesses: [], readings: read(s) }];
}

/** A Brooke–McLean leaf file: its header, entry lines and the leaf's witnesses; problems instead of a throw. */
export interface BmLeaf {
  readonly file: ApparatusFile;
  /** The `# witnesses` line, expanded (`expandWitnesses`); empty where it is missing. */
  readonly witnesses: readonly string[];
  readonly printed: string | null;
  /** Whether a second, independent reading has been settled into it (`# proofread`). */
  readonly proofread: boolean;
}

/** `inscr`, `subscr`, a verse (lettered in 3 Kingdoms: `2:35a`) or a range (`2:17-18`, `3:16-4:12`). */
const REF = /^(?:inscr|subscr|[0-9]+:[0-9]+[a-z]?(?:-(?:[0-9]+:)?[0-9]+[a-z]?)?)$/u;

/** Parse a leaf file (format: data/sources/brooke-mclean/README.md, "The apparatus"). */
export function parseBmLeaf(text: string): BmLeaf {
  const problems: string[] = [];
  let scan: string | null = null;
  let leaf: number | null = null;
  let printedPage: string | null = null;
  let done: string[] | null = null;
  let printed: string | null = null;
  const lines: EntryLine[] = [];
  let n = 0;
  for (const raw of text.normalize("NFC").split("\n")) {
    const h = /^# (\S+) leaf ([0-9]+) \(printed page ([^)]*)\)$/u.exec(raw);
    const w = /^# witnesses (\S+)$/u.exec(raw);
    const d = /^# done (\S+) (\S+)$/u.exec(raw);
    if (h) [scan, leaf, printedPage] = [h[1], Number(h[2]), h[3]];
    if (w) printed = w[1];
    if (d) done = [d[1], d[2]];
    if (raw.startsWith("#") || raw.trim() === "") continue;
    n++;
    const m = /^(\S+) (.+)$/u.exec(raw);
    if (!m || !REF.test(m[1])) {
      problems.push(
        `line ${n}: start with the verse (1:11, inscr or subscr), then the notes: ${raw}`
      );
      continue;
    }
    const witnesses = printed === null ? [] : expandWitnesses(printed);
    const local: string[] = [];
    const notes = splitTop(m[2], " | ").flatMap((x) => note(x, witnesses, local));
    // a word of Greek and Latin (or Cyrillic) letters at once: a slip of the keyboard
    const mixed = m[2]
      .split(/[\s()⟨⟩⟦⟧{}[\]|:—,.;¦-]+/u)
      .map((w) => w.replace(/Δ[₀-₉]+/gu, ""))
      .filter((w) => GREEK.test(w) && /[A-Za-z\u0400-\u04FF]/u.test(w));
    if (mixed.length > 0) local.push(`Greek and Latin letters in one word: ${mixed.join(" ")}`);
    // a minuscule not extant on the leaf: a misread siglum, or a Latin word
    // of siglum letters taken for sigla (add it to LATIN)
    const stray = new Set(
      notes
        .flatMap((x) => [...x.lemmaWitnesses, ...x.readings.flatMap((r) => r.witnesses)])
        .map(bmManuscript)
        .filter((w) => /^[a-z]₂?$/u.test(w) && !witnesses.includes(w))
    );
    if (printed !== null && stray.size > 0)
      local.push(`minuscules not in # witnesses: ${[...stray].join(" ")}`);
    problems.push(...local.map((p) => `line ${n}: ${p}`));
    lines.push({ line: n, ref: m[1], text: m[2], notes });
  }
  if (scan === null) problems.push("no `# <scan> leaf LLLL (printed page N)` header line");
  if (printed === null)
    problems.push("no `# witnesses` line (the Greek sigla printed above the notes)");
  return {
    file: {
      scan,
      leaf,
      printedPage,
      box: null,
      done,
      collated: printed,
      misprints: [],
      lines,
      problems,
    },
    witnesses: printed === null ? [] : expandWitnesses(printed),
    printed,
    proofread: /^# proofread \S+ \S+$/mu.test(text),
  };
}

/** BOOK's leaf files (`BM_APPARATUS/<book>/v<vol>p<part>-LLLL.txt`), parsed, by leaf; none if there are none. */
export function readBmLeaves(book: string, dir = BM_APPARATUS): [number, BmLeaf][] {
  const d = `${dir}/${book}`;
  if (!existsSync(d)) return [];
  return readdirSync(d)
    .flatMap((f) => {
      const m = /^v[0-9]+p[0-9]+-([0-9]+)\.txt$/u.exec(f);
      return m ? [[Number(m[1]), parseBmLeaf(readText(`${d}/${f}`))] as [number, BmLeaf]] : [];
    })
    .sort((a, b) => a[0] - b[0]);
}

/** Where B stands alone in Brooke–McLean's notes (#217, #222 rule 5), beside Swete's report. */
export const BM_B_ALONE = "data/reports/brooke-mclean-b-alone.tsv";

/** Brooke–McLean's sigla for `bAlone`: `c₂*` is c₂'s first hand, `c₂ᵃ` a corrector. */
const BM_NOTATION: Notation = {
  manuscript: bmManuscript,
  firstHand: (w) => /^[*?]*$/u.test(w.slice(bmManuscript(w).length)),
  extantOn: wholeWitnesses,
};

/**
 * `bAlone` on Brooke–McLean's rows, with PAGES each leaf's printed list of
 * manuscripts (`book:leaf`). Its `rell` is every manuscript on the whole
 * page the note doesn't name, `omn` every one; B, whose text is the
 * lemma, is in neither.
 */
export function bmBAlone(
  rows: readonly ApparatusRow[],
  pages: ReadonlyMap<string, string | null>
): string[][] {
  const notes = new Map<string, ApparatusRow[]>();
  for (const r of rows) {
    const k = `${r.book}\t${r.leaf}\t${r.line}\t${r.note}`;
    notes.set(k, [...(notes.get(k) ?? []), r]);
  }
  const expanded = [...notes.values()].flatMap((note) => {
    // (b is b′ and 𝑏 together: naming either takes b out of `rell`)
    const named = new Set(
      note
        .filter((r) => !ALL.has(r.witness))
        .map((r) => bmManuscript(r.witness).replace(/^(?:b′|𝑏)$/u, "b"))
    );
    return note.flatMap((r) => {
      if (!ALL.has(r.witness)) return [r];
      const extant = wholeWitnesses(pages.get(`${r.book}:${Number(r.leaf)}`) ?? "");
      return extant
        .filter((m) => m !== "B" && (r.witness === "omn" || !named.has(m)))
        .map((m) => ({ ...r, witness: m }));
    });
  });
  return bAlone(expanded, pages, BM_NOTATION);
}

/** The text of BM_B_ALONE, from the committed rows and leaf files, book by book. */
export function bmBAloneReport(): string {
  const lines = readdirSync(BM_APPARATUS)
    .filter((f) => /^[0-9]+-.+\.tsv$/u.test(f))
    .sort()
    .flatMap((f) => {
      const book = f.replace(/^[0-9]+-|\.tsv$/gu, "");
      const pages = new Map(
        readBmLeaves(book).map(([leaf, l]): [string, string | null] => [
          `${book}:${leaf}`,
          l.printed,
        ])
      );
      return bmBAlone(readApparatusRows(`${BM_APPARATUS}/${f}`), pages);
    });
  return [B_ALONE_HEADER, ...lines].map((l) => l.join("\t") + "\n").join("");
}
