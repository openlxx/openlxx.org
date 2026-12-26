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
import {
  type ApparatusFile,
  type CommonWord,
  type EntryLine,
  lemmaTokens,
  matchLemma,
  type Note,
  PLACE_TOKEN,
  type Reading,
  runsInto,
} from "./swete-apparatus.js";
import {
  B_ALONE_HEADER,
  bAlone,
  readApparatusRows,
  type ApparatusRow,
  type Notation,
  UNDECIDED,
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
 * `ᵐᵍ`; with a point or a raised parenthesis in it, `Sᶜ·ᵃ`, `Bᵃ⁽ᵘⁱᵈ⁾ᵇ`).
 */
const ONE = String.raw`(?:[A-ZΘ𝐷][₀-₉]*′?|Δ[₀-₉]+|[a-z𝑏𝑖]₂?′?|[0-9]{1,3})(?:[*?¹²⁽⁾]|·(?=\p{Lm})|\p{Lm})*`;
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
/** A Greek letter; Θ alone is a siglum, the Washington codex of Deuteronomy and Joshua. */
const GREEK = /(?!Θ)\p{Script=Greek}/u;
/** Origen's signs (Genesis on; README, "Origen's signs"). */
const SIGN = /[※÷]/u;
/** One manuscript of a run with its own details, a sign among them: `G(sub ※)`, `v(mg)(sub ※)`. */
const SIGNED = new RegExp(`(${ONE})((?:\\([^()]*\\))*\\([^()]*[※÷][^()]*\\))`, "gu");
/** A Holmes–Parsons number with a detail of its own: `31(κλ-)` in `31(κλ-).64`. */
const NUMBERED = /([0-9]{1,3}[*?\p{Lm}]*)((?:\([^()]*\))+)/gu;
/** A sign that names its manuscripts, after a run (`(sub ※ Mᵐᵍz)`). */
const NAMED_SIGN = /^((?:sub )?[※÷]) (\S+)$/u;

/** The base of a siglum, its manuscript: `a₂ᵃ?` a₂, `b′` b′, `N*` N, `𝐷ˢⁱˡ` D, `125` 125. */
export const bmManuscript = (w: string): string =>
  ALL.has(w)
    ? w
    : (/^(?:[0-9]+|[A-ZΔ][₀-₉]+|[A-ZΘ𝐷]|[a-z𝑏𝑖]₂?′?)/u.exec(w)?.[0] ?? w).replace("𝐷", "D");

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
  return [...s.matchAll(/([A-ZΘ𝐷][₀-₉]*|Δ[₀-₉]+)|([a-z𝑏]₂?′?)-([a-z]₂?)|([a-z𝑏]₂?′?)/gu)].flatMap(
    (m) =>
      m[2]
        ? [m[2], ...through(bmManuscript(m[2]).replace("𝑏", "b").replace("′", ""), m[3]).slice(1)]
        : [m[1]?.replace("𝐷", "D") ?? m[4]]
  );
}

/**
 * The leaf's witnesses extant on the whole page: `expandWitnesses` with those
 * printed in parentheses, extant on part of it only, left out
 * (`A(M)Na-i(m)n-q` A N a-i n-q), and so is one whose corrector alone is on
 * the page (`AFᵇMa-b₂`, `AF⁽*⁾ᵇMa-b₂`: F's first hand is lost there).
 */
export const wholeWitnesses = (s: string): string[] =>
  expandWitnesses(s.replace(/\([^()]*\)|[A-ZΘ][⁽⁾*]*\p{Lm}+/gu, ""));

/**
 * The sigla of a run as printed (`MNdefh-kmpr-vyb₂`, `N*tv*`, `18.70.128`),
 * one witness each; a range (`h-k`) is every witness of the leaf (WITNESSES,
 * `expandWitnesses`) from one to the other, but for one in parentheses, `(m)`,
 * which omits the verse, or the letters between where an end is not among them.
 */
export function splitSigla(run: string, witnesses: readonly string[]): string[] {
  if (ALL.has(run)) return [run];
  const parts = [...run.matchAll(new RegExp(`-?${ONE}`, "gu"))].map((m) => m[0]);
  return parts.flatMap((p, i) => {
    if (!p.startsWith("-")) return [p];
    const from = bmManuscript(parts[i - 1] ?? "");
    const to = p.slice(1);
    const [a, b] = [from, bmManuscript(to)].map((m) =>
      witnesses.findIndex((w) => w === m || w === `(${m})`)
    );
    const between =
      a >= 0 && b > a
        ? witnesses.slice(a + 1, b).filter((w) => !w.startsWith("("))
        : through(from, bmManuscript(to)).slice(1, -1);
    return [...between, to];
  });
}

/**
 * S's tokens, a span's dash one of them (`2°—(8)`, `(D)—νυκτος`), but not
 * the dash of a count (`ras 2—3 litt`).
 */
const tokens = (s: string): string[] =>
  splitTop(s, " ").flatMap((t) => {
    const [a, b, ...more] = splitTop(t, "—");
    return b !== undefined && more.length === 0 && (GREEK.test(b) || PLACE_TOKEN.test(b))
      ? [a, "—", b]
      : [t];
  });

/**
 * The tokens among TOKS, left over once the sigla are read, that look like
 * sigla all the same: a run the parser cannot read (`D%MSᵃ`), whose
 * manuscripts would be lost without a word. Not a remark's one capital, its
 * Roman numeral or a siglum inside its sentence (`yᵇ?,`).
 */
const unreadSigla = (toks: readonly string[]): string[] =>
  toks.filter((t) => {
    const u = unparen(t);
    return (
      !u.endsWith(",") &&
      !GREEK.test(u.replace(/⟦.*⟧|Δ[₀-₉]+/gu, "")) &&
      !/^[IVXLC0-9—°]+$/u.test(u) &&
      (/\p{Lm}|\S⟦/u.test(u) || /[A-ZΘ𝐷].+/u.test(u.replace(/[*?]+$/u, "")))
    );
  });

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
  const own = /^[0-9]/u.test(run) ? NUMBERED : SIGNED;
  const signed: readonly Signed[] = ALL.has(run)
    ? []
    : [...t.matchAll(own)].map((m) => ({ witness: m[1], marks: parens(m[2]) }));
  return {
    sigla: splitSigla(run, witnesses).filter((w) => !signed.some((x) => x.witness === w)),
    signed,
    details: parens(signed.length > 0 ? t.replace(own, "") : t),
  };
}

/** The signs among DETAILS (without their brackets) that name their manuscripts: each manuscript and its mark. */
const namedSigns = (details: readonly string[], witnesses: readonly string[]): Signed[] =>
  details.flatMap((d) => {
    const m = NAMED_SIGN.exec(d);
    return m && isSigla(m[2], true)
      ? splitSigla(m[2], witnesses).map((w) => ({ witness: w, marks: [`(${m[1]})`] }))
      : [];
  });

/** A variant printed inside a reading, after the word AT (counted from 1): `παρα τας (τους m) βοας`. */
interface Variant {
  readonly at: number;
  readonly op: Reading["op"];
  readonly words: readonly string[];
  readonly witnesses: readonly string[];
  /** The parenthesis as printed. */
  readonly mark: string;
}

/** The variants in the parenthesis T, `(περκον akm : om o : + και m)`; none if it is anything else. */
function variantsIn(t: string, at: number, witnesses: readonly string[]): Variant[] {
  if (!/^\([^()]*\)$/u.test(t)) return [];
  const parts = splitTop(t.slice(1, -1), " : ").map((part): Variant | null => {
    const toks = part.split(/\s+/u);
    const end = toks.map((x, i) => isSigla(x, i === toks.length - 1)).lastIndexOf(false) + 1;
    const op = (["om", "pr", "+"] as const).find((o) => toks[0] === o) ?? "";
    const words = toks.slice(op ? 1 : 0, end);
    const greek = words.every((w) => /^-?[\p{Script=Greek}\u0305|¦]+-?$/u.test(w));
    if (end === toks.length || !greek || (words.length === 0 && op !== "om")) return null;
    const names = toks.slice(end).flatMap((x) => splitSigla(x, witnesses));
    return { at, op, words, witnesses: names, mark: t };
  });
  return parts.some((x) => x === null) ? [] : (parts as Variant[]);
}

/** A word's variant in full: `-τοι` on εκλεκται is εκλεκτοι, `υμ-` on ημων υμων; null where the join is not certain. */
function inFull(v: string, word: string): string | null {
  if (!v.includes("-")) return v;
  const [start, end] = [v.endsWith("-"), v.startsWith("-")];
  const part = [...v.replaceAll("-", "")];
  if ((start && end) || /\u0305|\|/u.test(v + word)) return null;
  const letters = [...word];
  const same = (a: string, b: string) => a.replace("ς", "σ") === b.replace("ς", "σ");
  // (the join is at the letter that leaves the word nearest its own length)
  const joins = letters.flatMap((c, i) => {
    if (start) return same(c, part.at(-1)!) ? [[i, Math.abs(i + 1 - part.length)]] : [];
    return i > 0 && same(c, part[0]) ? [[i, Math.abs(letters.length - i - part.length)]] : [];
  });
  const off = Math.min(...joins.map((x) => x[1]));
  const best = joins.filter((x) => x[1] === off);
  if (best.length !== 1 || off > 1) return null;
  const at = best[0][0];
  return start
    ? [...part, ...letters.slice(at + 1)].join("")
    : [...letters.slice(0, at), ...part].join("");
}

/** WORDS as V's manuscripts read them; null where it is not certain which of the words before it V replaces. */
function applied(words: readonly string[], v: Variant): readonly string[] | null {
  const before = words[v.at - 1];
  if (before === undefined || before === "—") return null;
  const put = (from: number, to: number, xs: readonly string[]) => [
    ...words.slice(0, from),
    ...xs,
    ...words.slice(to),
  ];
  const n = v.words.length;
  if (v.op === "om") {
    if (n === 0) return put(v.at - 1, v.at, []);
    return words.slice(v.at - n, v.at).join(" ") === v.words.join(" ") && v.at >= n
      ? put(v.at - n, v.at, [])
      : null;
  }
  if (n === 1 && v.op === "") {
    const w = inFull(v.words[0], before);
    return w === null ? null : put(v.at - 1, v.at, [w]);
  }
  if (v.words.some((w) => w.includes("-"))) return null;
  if (v.op === "+") return put(v.at, v.at, v.words);
  if (v.op === "pr") return put(v.at - 1, v.at - 1, v.words);
  if (v.at === 1) return put(0, 1, v.words);
  // as many words as it has: the same ones in another order, or each like its own
  const old = words.slice(v.at - n, v.at);
  const alike =
    v.at >= n &&
    ([...old].sort().join(" ") === [...v.words].sort().join(" ") ||
      old.every((w, i) => w[0] === v.words[i][0]));
  return alike ? put(v.at - n, v.at, v.words) : null;
}

/**
 * READINGS, one reading's, with each manuscript that VARIANTS name given its
 * own words, after the others. A hand the reading does not cite so (`(τη i*)
 * fir`), or one of `rell`, is added and the siglum stays; a variant that
 * names no witness of the reading, or that cannot be placed, stays a mark.
 */
function assign(cited: readonly Reading[], printed: readonly Variant[]): Reading[] {
  // (b is b′ and 𝑏 agreeing: not where a variant is of one of them)
  const apart = printed.some((v) => v.witnesses.some((w) => /^(?:b′|𝑏)$/u.test(bmManuscript(w))));
  const parted = <T extends { readonly witnesses: readonly string[] }>(xs: readonly T[]): T[] =>
    xs.map((x) =>
      apart ? { ...x, witnesses: x.witnesses.flatMap((w) => (w === "b" ? ["b′", "𝑏"] : [w])) } : x
    );
  const readings = parted(cited);
  const variants = parted(printed);
  const names = [...new Set(variants.flatMap((v) => v.witnesses))];
  const cites = (r: Reading, f: (w: string) => boolean) => r.witnesses.some(f);
  const own = names.flatMap((w): Reading[] => {
    const from =
      readings.find((r) => cites(r, (x) => x === w)) ??
      readings.find((r) => cites(r, (x) => bmManuscript(x) === bmManuscript(w))) ??
      readings.find((r) => cites(r, (x) => ALL.has(x)));
    if (!from) return [];
    // (from the last place to the first, so the places before stay right)
    const mine = variants
      .filter((v) => v.witnesses.includes(w))
      .sort((a, b) => b.at - a.at || Number(b.op === "+") - Number(a.op === "+"));
    const { words, left } = mine.reduce<{ words: readonly string[]; left: readonly string[] }>(
      (acc, v) => {
        const next = applied(acc.words, v);
        return next ? { ...acc, words: next } : { ...acc, left: [...acc.left, v.mark] };
      },
      { words: from.words, left: [] }
    );
    if (left.length === mine.length) return [];
    const done = new Set(mine.map((v) => v.mark).filter((m) => !left.includes(m)));
    const marks = from.marks.filter((m) => !done.has(m));
    return [{ ...from, words, witnesses: [w], marks, printed: from.words }];
  });
  const moved = new Set(own.map((r) => r.witnesses[0]));
  const rest = readings
    .map((r) => ({ ...r, witnesses: r.witnesses.filter((w) => !moved.has(w)) }))
    .filter((r, i) => r.witnesses.length > 0 || readings[i].witnesses.length === 0);
  return [...rest, ...own];
}

/** The variants in a parenthesis after AT words (`variantsIn`). */
type VariantsOf = (t: string, at: number) => readonly Variant[];

/** TOKS with a variant printed against its word (`ημων(υμ- o*)`) as a token of its own. */
const apart = (toks: readonly string[], variantsOf: VariantsOf): string[] =>
  toks.flatMap((t) => {
    const m = /^([^()]*\p{Script=Greek}[^()]*)((?:\([^()]*\))+)$/u.exec(t);
    return m && parens(m[2]).every((x) => variantsOf(x, 0).length > 0)
      ? [m[1], ...parens(m[2])]
      : [t];
  });

/** The words among TOKS (not an occurrence, a place or a parenthesis), and the variants between them. */
function wordsAndVariants(
  toks: readonly string[],
  variantsOf: VariantsOf
): { words: readonly string[]; variants: readonly Variant[] } {
  return toks.reduce<{ words: readonly string[]; variants: readonly Variant[] }>(
    (acc, t) => {
      const vs = variantsOf(t, acc.words.length);
      if (vs.length > 0) return { ...acc, variants: [...acc.variants, ...vs] };
      return isWord(t) && !isOccurrence(t)
        ? { ...acc, words: [...acc.words, ...lemmaTokens(t).filter((x) => !isOccurrence(x))] }
        : acc;
    },
    { words: [], variants: [] }
  );
}

/** TOKS less the variants among them. */
const withoutVariants = (toks: readonly string[], variantsOf: VariantsOf): string[] =>
  toks.filter((t) => variantsOf(t, 0).length === 0);

/** An occurrence, `3°`: it places the lemma and is not a word read. */
const isOccurrence = (t: string): boolean => /^[0-9]+°$/u.test(t);
const isWord = (t: string): boolean => (GREEK.test(t) && !t.startsWith("(")) || t === "—";

/** What stands before a verse's own number (`post 18 AF`, `post xvii 31 h`, `om 55, 56 cx`, `hab 55—XVIII 5 A`), not a manuscript's. */
const BEFORE_VERSE = /(?:^|\s)(?:post(?: [ivxl]+)?|[0-9]+,|[0-9]+—[IVXL]+)$/u;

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
function reading(
  given: string,
  witnesses: readonly string[],
  problems: string[],
  variantsOf: VariantsOf
): Reading[] {
  const [s, hp] = unwrapHp(given.trim());
  const marks: string[] = hp ? ["⟨HP⟩"] : [];
  const detail = /\s*⟦(.*)⟧\s*$/u.exec(s);
  const body = detail ? s.slice(0, detail.index) : s;
  // (`c₂(sub ※ Mᵐᵍz)`, `c₂ ⟦sub ※ Gvᵐᵍ | τους Gox⟧`: the sign is of the manuscripts it names)
  const details = detail ? splitTop(detail[1], " | ") : [];
  const plain = details.filter((d) => namedSigns([d], witnesses).length === 0);
  const named = namedSigns(details, witnesses);
  if (plain.length > 0) marks.push(`⟦${plain.join(" | ")}⟧`);
  // (a Holmes–Parsons number set against the sigla, `c₂e₂⟨246⟩`, is a run of its own)
  const toks = tokens(body.replace(/([^\s(])⟨/gu, "$1 ⟨"));
  // the sigla run(s) at the end, parentheses printed against them as marks
  let k = toks.length;
  const sigla: string[] = [];
  const tail: string[] = [];
  const signed: Signed[] = [];
  let runs = "";
  while (k > 0) {
    const t = toks[k - 1];
    if (/^[0-9]+[a-z]?$/u.test(t) && BEFORE_VERSE.test(toks.slice(0, k - 1).join(" "))) break;
    const paren = /^\(.*\)$/u.test(t);
    // (`εν γη (τη i*) fir`: a variant of the word before it, not a detail of the sigla)
    if (
      paren &&
      k > 1 &&
      isWord(toks[k - 2]) &&
      !isSigla(unparen(toks[k - 2]), true) &&
      variantsOf(t, 0).length > 0
    )
      break;
    // Holmes–Parsons numbers beside the edition's own sigla: `rell ⟨236.241⟩`
    const hpRun = /^⟨([0-9][^⟨⟩]*)⟩$/u.exec(t)?.[1].replaceAll(" (", "(");
    const bare = unparen(t);
    // (a doubt or hand spaced after the sigla, `⟨κατελιπεν 18 uid⟩`, `64 txt`, is a mark)
    if (paren || (["uid", "txt", "mg"].includes(t) && k === toks.length)) {
      if (SIGN.test(t))
        problems.push(`a sign set apart from its manuscript, write G(sub ※): ${given}`);
      tail.unshift(t);
    } else if (hpRun && /^[0-9.*?\p{Lm}]+$/u.test(unparen(hpRun))) {
      const run = runOf(hpRun, witnesses);
      sigla.unshift(...run.sigla);
      signed.unshift(...run.signed.map((x) => ({ ...x, marks: ["⟨HP⟩", ...x.marks] })));
      tail.unshift(...run.details);
      if (run.sigla.length > 0 && !marks.includes("⟨HP⟩")) marks.push("⟨HP⟩");
    } else if (bare !== "" && isSigla(bare, sigla.length + signed.length === 0)) {
      const last = parens(t).at(-1) ?? "";
      const names = t.endsWith(last) ? namedSigns([last.slice(1, -1)], witnesses) : [];
      named.push(...names);
      const text = names.length > 0 ? t.slice(0, -last.length) : t;
      runs = text + runs;
      const run = runOf(text, witnesses);
      sigla.unshift(...run.sigla);
      signed.unshift(...run.signed);
      tail.unshift(...run.details);
    } else break;
    k--;
  }
  for (const x of named) {
    const i = [
      sigla.indexOf(x.witness),
      sigla.findIndex((w) => bmManuscript(w) === bmManuscript(x.witness)),
    ].find((j) => j >= 0);
    const rest = sigla.some((w) => ALL.has(w));
    if (i === undefined && !rest) {
      problems.push(`a sign for ${x.witness}, not a witness of its reading: ${given}`);
      continue;
    }
    const witness = i === undefined ? x.witness : sigla.splice(i, 1)[0];
    // (its other details, `M(mg)...(sub ※ Mᵐᵍ)`, go with it)
    const at = runs.indexOf(`${witness}(`);
    const own =
      at < 0 ? "" : (/^(?:\([^()]*\))+/u.exec(runs.slice(at + witness.length))?.[0] ?? "");
    signed.push({ witness, marks: [...parens(own), ...x.marks] });
  }
  const head = toks.slice(0, k);
  const op = (["om", "pr", "+"] as const).find((o) => head[0] === o) ?? "";
  // (the verse a span ends in, `και 2° — (8) στερεωμα`, places the lemma)
  const rest = apart(op ? head.slice(1) : head, variantsOf).filter(
    (t, i, all) => !(PLACE_TOKEN.test(t) && all[i - 1] === "—")
  );
  // (`παρα τας (τους m) βοας`: a mark of the reading, and m's own words)
  const { words, variants } = wordsAndVariants(rest, variantsOf);
  marks.push(...rest.filter((t) => !isWord(t) && !isOccurrence(t)));
  for (const t of unreadSigla(rest)) problems.push(`sigla not read, \`${t}\`: ${given}`);
  if (sigla.length + signed.length === 0) problems.push(`a reading with no witness: ${given}`);
  const all: Reading = { op, words, witnesses: sigla, marks: [...marks, ...tail] };
  const readings = [
    ...(sigla.length > 0 || signed.length === 0 ? [all] : []),
    ...signed.map((x) => ({
      ...all,
      witnesses: [x.witness],
      marks: [...marks, ...x.marks.filter((m) => m !== "⟨HP⟩" || !marks.includes(m))],
    })),
  ];
  // (inside words left out, `om παντα (παν 𝑏) οσα`, a variant is of the text, not of the reading)
  return op === "om" ? readings : assign(readings, variants);
}

/** One note: `lemma [sigla]] readings` (`:` between readings), `{ours} readings`, `om words sigla`, or `words remark sigla`. */
function note(
  given: string,
  witnesses: readonly string[],
  problems: string[],
  variantsOf: VariantsOf
): Note[] {
  // (`⟨lemma] reading 74⟩ : ⟨reading 75⟩`: the lemma is every reading's, out of the first ⟨ ⟩)
  const [s, hp] = unwrapHp(
    given.replace(/^⟨([^⟨⟩]*?\]|\{[^}]*\}) ([^⟨⟩]*⟩ : )/u, (_, lemma, rest) => `${lemma} ⟨${rest}`)
  );
  const read = (x: string): Reading[] =>
    reading(x, witnesses, problems, variantsOf).map((r) =>
      hp ? { ...r, marks: ["⟨HP⟩", ...r.marks] } : r
    );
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
    // (`σαλα bis]`: the word at both its places, not b, i and s)
    while (k > 0 && toks[k - 1] !== "bis" && isSigla(unparen(toks[k - 1]), k === toks.length)) k--;
    for (const t of unreadSigla(toks.slice(0, k))) problems.push(`sigla not read, \`${t}\`: ${l}`);
    const runs = toks.slice(k).map((t) => runOf(t, witnesses));
    // (a manuscript of the lemma with a sign of its own: it reads the lemma, under the sign)
    const signed = runs
      .flatMap((x) => x.signed)
      .map((x): Reading => ({ op: "", words: [], witnesses: [x.witness], marks: x.marks }));
    // (a variant of the lemma, `βασιλειων (-λεων c₂*) δ′ BAc₂]`: a reading of its own if the
    // lemma's witnesses have it, a mark of the note's readings if not, `εκλεκτας (-τους f)]`)
    const head = apart(toks.slice(0, k), variantsOf);
    const { words, variants } = wordsAndVariants(head, variantsOf);
    const cited = runs.flatMap((x) => x.sigla);
    const base: Reading = { op: "", words, witnesses: cited, marks: [] };
    // (its own words alone count for it: the lemma's are not the reading of a group)
    const own = assign([base], variants)
      .filter((x) => x.words !== words)
      .map((x): Reading => ({ ...x, printed: undefined }));
    const taken = new Set(own.map((x) => x.witnesses[0]));
    const marks = [
      ...new Set(
        variants.filter((v) => !v.witnesses.every((w) => taken.has(w))).map((v) => v.mark)
      ),
    ];
    const readings = splitTop(r, " : ").flatMap(read);
    return [
      {
        lemma: lemmaTokens(withoutVariants(head, variantsOf).join(" ")),
        ours: false,
        lemmaWitnesses: cited.filter((w) => !taken.has(w)),
        readings: [
          ...signed,
          ...own,
          ...readings.map((x) => (marks.length > 0 ? { ...x, marks: [...x.marks, ...marks] } : x)),
        ],
      },
    ];
  }
  // readings with no lemma (`subscr ρουθ BM(uid)Nafhrx : ρουθ τελος i : ...`)
  const several = splitTop(s, " : ");
  // (`κυριω—σου 2° post εστιν Nb : om τω θεω σου m`: the words moved are the lemma of them all)
  const moved = /^(\p{Script=Greek}.*?) post \p{Script=Greek}/u.exec(several[0]);
  if (several.length > 1)
    return [
      {
        lemma: moved ? lemmaTokens(moved[1]) : [],
        ours: false,
        lemmaWitnesses: [],
        readings: several.flatMap(read),
      },
    ];
  // no lemma printed: the words omitted, or the words remarked on (those
  // before the first Latin word: `τη δευτερα ρουθ periere in r`)
  const toks = tokens(s);
  const from = toks[0] === "om" ? 1 : 0;
  // (a numbered fragment, `Δ₉`, is a siglum, not a Greek word)
  const end = toks.findIndex(
    (t, i) =>
      i >= from &&
      // (nor a detail against sigla, `gi(hab ωδε iᵃ)`)
      !GREEK.test((unparen(t) || t).replace(/Δ[₀-₉]+/gu, "")) &&
      !/^(?:[0-9]+°|—)$/u.test(t) &&
      !(PLACE_TOKEN.test(t) && toks[i - 1] === "—")
  );
  const lemma = lemmaTokens(
    withoutVariants(
      apart(toks.slice(from, end < 0 ? toks.length : end), variantsOf),
      variantsOf
    ).join(" ")
  );
  return [{ lemma, ours: false, lemmaWitnesses: [], readings: read(s) }];
}

/** Where LEMMA (`του βααλ`, `επι 2°`, `απηλθαν—ιη̅λ`) stands once among WORDS, `[from, to)`, or null. */
function within(words: readonly string[], lemma: string): readonly [number, number] | null {
  const toks = lemmaTokens(lemma);
  const span = toks.indexOf("—");
  if (span >= 0) {
    const [a, b] = [toks.slice(0, span), toks.slice(span + 1)].map((t) =>
      within(words, t.join(" "))
    );
    return a && b && a[0] <= b[0] ? [a[0], b[1]] : null;
  }
  const nth = Number(toks.find(isOccurrence)?.slice(0, -1) ?? 0);
  const xs = toks.filter((t) => !isOccurrence(t));
  const at = words.flatMap((_, i) =>
    xs.length > 0 && xs.every((x, j) => words[i + j] === x) ? [i] : []
  );
  const from = nth > 0 ? at[nth - 1] : at.length === 1 ? at[0] : undefined;
  return from === undefined ? null : [from, from + xs.length];
}

/** The one word of WORDS most like W, printed without its lemma (`αυτας`), by the letters they begin with: `[from, to)`, or null. */
function likeOne(words: readonly string[], w: string): readonly [number, number] | null {
  const alike = words.map((x) => {
    const differs = [...w].findIndex((c, i) => c !== [...x][i]);
    return differs < 0 ? w.length : differs;
  });
  const most = Math.max(...alike);
  const at = alike.indexOf(most);
  return most >= 2 && alike.lastIndexOf(most) === at ? [at, at + 1] : null;
}

/**
 * The words of the manuscripts that the details of a reading, GIVEN as
 * printed, name with words of their own (#455): `απηλθαν οι υιοι omn ⟦απηλθαν]
 * απηλθον glnwx⟧` (each detail a note on the reading's words), `αφηκαν rell (+
 * εκειθεν dglnptw)`. By manuscript, b as b′ and 𝑏; a corrector's or a
 * margin's word is not the manuscript's text, and a detail that cannot be put
 * on the words is passed over.
 */
export function detailedWords(
  given: string,
  witnesses: readonly string[]
): ReadonlyMap<string, readonly string[]> {
  const variantsOf: VariantsOf = (t, at) => variantsIn(t, at, witnesses);
  const { op, words } = reading(given, witnesses, [], variantsOf)[0];
  const detail = /\s*⟦(.*)⟧\s*$/u.exec(given);
  const toks = tokens(detail ? given.slice(0, detail.index) : given);
  const details: readonly (readonly [lemma: string | null, readings: string])[] = [
    // (after the sigla: a parenthesis after a word is that word's, `assign`)
    ...toks
      .filter((t, i) => /^\(.*\)$/u.test(t) && isSigla(unparen(toks[i - 1] ?? ""), true))
      .map((t) => [null, t.slice(1, -1)] as const),
    ...splitTop(detail?.[1] ?? "", " | ").map((d) => {
      const [lemma, rest] = splitTop(d, "] ");
      return rest === undefined ? ([null, lemma] as const) : ([lemma, rest] as const);
    }),
  ];
  const edits = details.flatMap(([printed, readings]) =>
    splitTop(readings, " : ").flatMap((r) => {
      const plain = unparen(r).replace(/\s+/gu, " ").trim();
      // (`om οι 2°—δαν d`: the words left out are the lemma)
      const out = /^om (.*[\p{Script=Greek}\u0305°]) (\P{Script=Greek}+)$/u.exec(plain);
      const lemma = out ? out[1] : printed;
      return variantsOf(`(${out ? `om ${out[2]}` : plain})`, 0).flatMap((v) => {
        const at =
          lemma !== null
            ? within(words, lemma)
            : v.op !== "" || words.length === v.words.length
              ? ([0, words.length] as const)
              : v.words.length === 1
                ? likeOne(words, v.words[0])
                : null;
        if (!at) return [];
        const put = v.words.map((w, i) => inFull(w, words[at[0] + i] ?? ""));
        if (put.some((w) => w === null)) return [];
        const [from, to] = v.op === "+" ? [at[1], at[1]] : v.op === "pr" ? [at[0], at[0]] : at;
        return v.witnesses
          .filter((w) => /^[*?]*$/u.test(w.slice(bmManuscript(w).length)))
          .flatMap((w) => (bmManuscript(w) === "b" ? ["b′", "𝑏"] : [bmManuscript(w)]))
          .map((w) => ({ w, from, to, put: put.filter((x) => x !== null) }));
      });
    })
  );
  return op === "om"
    ? new Map()
    : new Map(
        [...new Set(edits.map((e) => e.w))].map((w) => [
          w,
          edits
            .filter((e) => e.w === w)
            .sort((a, b) => b.from - a.from || b.to - a.to)
            .reduce<readonly string[]>(
              (xs, e) => [...xs.slice(0, e.from), ...e.put, ...xs.slice(e.to)],
              words
            ),
        ])
      );
}

/** A Brooke–McLean leaf file: its header, entry lines and the leaf's witnesses; problems instead of a throw. */
export interface BmLeaf {
  readonly file: ApparatusFile;
  /** The `# witnesses` line, expanded (`expandWitnesses`); empty where it is missing. */
  readonly witnesses: readonly string[];
  readonly printed: string | null;
  /** Whether a second, independent reading has been settled into it (`# proofread`). */
  readonly proofread: boolean;
  /** Its `# dagger` comments. */
  readonly daggers: readonly Dagger[];
}

/** Words the edition prints between daggers, which are not B's (README, "Daggers in the text"). */
export interface Dagger {
  readonly ref: string;
  /** The words between the daggers; none for `††`. */
  readonly printed: readonly string[];
  /** B's words in their place; none where B lacks them. */
  readonly b: readonly string[];
  /** The word before them and its occurrence, none at the verse's start; null where not given. */
  readonly after: readonly string[] | null;
}

/**
 * The dagger comment S on REF: `WORDS (om B) after WORD 2°` (or `at the
 * start`), `WORDS (WORDS B)` or `†† (+ WORDS B)`, these two with a place or
 * without. None for a verse B lacks; null where S does not say enough.
 */
function dagger(ref: string, s: string): Dagger[] | null {
  const m = /^([^()]+) \(([^()]+)\)(?: (at the start)| after (\S+(?: [0-9]+°)?))?$/u.exec(
    // (the place may stand before the parenthesis too, `†† after αυριον (+ αυριον B)`)
    s.replace(/^(.+?)( (?:at the start|after \S+(?: [0-9]+°)?))( \(.*\))$/u, "$1$3$2")
  );
  if (!m) return null;
  const [, printed, given, start, after] = m;
  const b = given.split(" ").filter((w) => !w.startsWith("B"));
  if (b.length === given.split(" ").length || b.length === 0) return null;
  if (printed === "totum comma" && b[0] === "om") return [];
  if (/[—°]/u.test(printed + b.join("")) || (printed === "††") !== (b[0] === "+")) return null;
  const om = b[0] === "om";
  if (om && (b.length > 1 || (!start && !after))) return null;
  return [
    {
      ref,
      printed: printed === "††" ? [] : printed.split(" "),
      b: om ? [] : b.filter((w) => w !== "+"),
      after: start ? [] : (after?.split(" ") ?? null),
    },
  ];
}

/**
 * Our text (VERSES, and each word's place, COMMON) with the words of DAGGERS
 * as the edition prints them, so an occurrence counts alike: its own words
 * put in with a † before each (`apparatusRows` lays no note to them), B's
 * that it leaves out taken away, the other words' places kept. Nothing where
 * our text has the edition's words already (Exod 2:24).
 */
export function withDaggers(
  daggers: readonly Dagger[],
  verses: ReadonlyMap<string, string>,
  common: ReadonlyMap<string, readonly CommonWord[]> | null
): {
  readonly verses: ReadonlyMap<string, string>;
  readonly common: ReadonlyMap<string, readonly CommonWord[]> | null;
  readonly problems: readonly string[];
} {
  if (daggers.length === 0) return { verses, common, problems: [] };
  const wordsOf = (t: string) => t.split(" ").filter((w) => w !== "");
  const text = new Map(verses);
  const place = new Map(
    common ??
      [...verses].map(([ref, t]) => [ref, wordsOf(t).map((_, i): CommonWord => [ref, i + 1])])
  );
  const problems: string[] = [];
  for (const d of daggers) {
    const words = wordsOf(text.get(d.ref) ?? "");
    const places = place.get(d.ref) ?? [];
    // (a verse our text lacks)
    if (words.length === 0) continue;
    const problem = (s: string) => problems.push(`dagger ${d.ref}: ${s}`);
    const find = (xs: readonly string[]) => matchLemma(xs, words);
    const has = (xs: readonly string[]) => {
      const m = xs.length > 0 ? find(xs) : null;
      return m !== null && !("fail" in m && m.fail === "unmatched");
    };
    const put = (from: number, n: number) => {
      const near = places[from - 1] ?? places[from];
      text.set(
        d.ref,
        [...words.slice(0, from), ...d.printed.map((w) => `†${w}`), ...words.slice(from + n)].join(
          " "
        )
      );
      place.set(d.ref, [
        ...places.slice(0, from),
        ...d.printed.map(() => near),
        ...places.slice(from + n),
      ]);
    };
    if (d.after === null) {
      const m = find(d.b);
      if ("fail" in m ? has(d.b) || !has(d.printed) : has(d.printed))
        problem(
          "add `after` the word before the daggers: our text has both readings, neither, or one of them twice"
        );
      else if (!("fail" in m)) put(m.spans[0][0] - 1, d.b.length);
      continue;
    }
    const before = d.after.length > 0 ? find(d.after) : { spans: [[0, 0]] };
    if ("fail" in before) {
      problem(`our text has no single \`${d.after.join(" ")}\` to put the words after`);
      continue;
    }
    const from = before.spans[0][1];
    const next = (xs: readonly string[]) =>
      xs.length > 0 && !("fail" in matchLemma(xs, words.slice(from, from + xs.length)));
    if (next(d.printed)) continue;
    if (d.b.length === 0 || next(d.b)) put(from, d.b.length);
    else if (d.printed.length > 0)
      problem(`our text has neither reading after \`${d.after.join(" ") || "its start"}\``);
  }
  return { verses: text, common: place, problems };
}

/** The books of parts I.2 to I.4, whose b is 19 and 108 together (I.2 leaf 9). */
const B_OF_TWO: ReadonlySet<string> = new Set("exod lev num deut josh judg ruth".split(" "));

/** W, a siglum of a leaf of BOOK: b's hands from I.2 on are those of b′, 19 ("denoted by b* bᵃ bᵇ", I.2 leaf 9; Judges 18:6 cites `bᵃ` beside 𝑏). */
const handOf19 = (w: string, book: string): string =>
  B_OF_TWO.has(book) ? w.replace(/^b(?=[*ᵃᵇᶜ])/u, "b′") : w;

/** `inscr`, `subscr`, a verse (lettered in 3 Kingdoms: `2:35a`) or a range (`2:17-18`, `3:16-4:12`). */
const REF = /^(?:inscr|subscr|[0-9]+:[0-9]+[a-z]?(?:-(?:[0-9]+:)?[0-9]+[a-z]?)?)$/u;

/** The manuscripts that lack the whole of a verse, by the page's number for it. */
export interface Omitted {
  readonly get: (ref: string) => readonly string[] | undefined;
}

/** REF's first and last verse (`2:35a`, `3:16-4:12`) as numbers in their order; NaN for `inscr`. */
function endsOf(ref: string): readonly [number, number] {
  const [, c, v, a, c2, v2, b] =
    /^([0-9]+):([0-9]+)([a-z]?)(?:-(?:([0-9]+):)?([0-9]+)([a-z]?))?$/u.exec(ref) ?? [];
  const at = (chapter: string, verse: string, letter = "") =>
    Number(chapter) * 1e6 + Number(verse) * 100 + (letter ? letter.charCodeAt(0) - 96 : 0);
  return [at(c, v, a), v2 ? at(c2 ?? c, v2, b) : at(c, v, a)];
}

/** A half, a text, a margin or a doubt: the omission is not that of the manuscript as a whole. */
const QUALIFIED = /^\((?:½|txt|mg|uid)\)$/u;

/**
 * The verses the notes say a manuscript omits whole: those of a line with no
 * words (`17:8-19:16 om h`, `3:22 om totum comma L`), and those strictly
 * inside a passage (`40:1 om και—(17) σκηνην k`: 40:2 to 40:16; `6:14 om
 * και—(xviii 11) σου f`; `3:16-4:12 om η—ταυτης w`). The edition's ranges
 * and its `rell` pass the manuscript over there (40:14 `d-gi-nps` is without
 * k). A hand (`y*`) or a qualified siglum (`z(txt)`, `d₂(½)`) is no such
 * omission. (ponytail: the details of a run are its reading's, so in `cz(txt)`
 * c does not count either: four verses so far.)
 */
function omittedIn(leaves: readonly BmLeaf[]): Omitted {
  const wordsOf = (xs: readonly string[]) =>
    xs.filter((t) => !isOccurrence(t) && !PLACE_TOKEN.test(t)).join(" ");
  const all = leaves.flatMap(({ file, printed }) =>
    file.lines.flatMap(({ ref, notes }) =>
      notes.flatMap(({ lemma, lemmaWitnesses, readings }) => {
        // (2 Kgdms 23:40-41 `Bha₂] om AMNvᵇ rell`)
        const rest = () => {
          const named = new Set(
            [...lemmaWitnesses, ...readings.flatMap((r) => r.witnesses)].map(bmManuscript)
          );
          return wholeWitnesses(printed ?? "").filter((w) => !named.has(w));
        };
        const [first, last] = endsOf(ref);
        const to = lemma.length === 0 ? null : (runsInto(lemma, ref)?.to ?? null);
        const end = to === null ? last : endsOf(to)[0];
        const omits = (x: number, y: number) =>
          lemma.length === 0 ? first <= x && y <= end : first < x && y < end;
        return readings
          .filter(
            (r) =>
              r.op === "om" &&
              // (`X—(17) Y] om Z k` omits Z alone)
              (r.words.length === 0 || wordsOf(r.words) === wordsOf(lemma)) &&
              !r.marks.some((m) => QUALIFIED.test(m))
          )
          .flatMap((r) => r.witnesses.flatMap((w) => (w === "rell" ? rest() : w)))
          .filter((w) => w === bmManuscript(w))
          .map((w) => ({ w, omits }));
      })
    )
  );
  const seen = new Map<string, readonly string[]>();
  return {
    get: (ref) => {
      const known = seen.get(ref);
      if (known) return known;
      const [x, y] = endsOf(ref);
      const found = [...new Set(all.filter((o) => o.omits(x, y)).map((o) => o.w))];
      seen.set(ref, found);
      return found;
    },
  };
}

/**
 * Parse a leaf file of BOOK (format: data/sources/brooke-mclean/README.md,
 * "The apparatus"); a range in a verse counts none of the manuscripts OMITTED
 * has there.
 */
export function parseBmLeaf(text: string, book = "", omitted: Omitted = new Map()): BmLeaf {
  const problems: string[] = [];
  let scan: string | null = null;
  let leaf: number | null = null;
  let printedPage: string | null = null;
  let done: string[] | null = null;
  let printed: string | null = null;
  const lines: EntryLine[] = [];
  const daggers: Dagger[] = [];
  let n = 0;
  for (const raw of text.normalize("NFC").split("\n")) {
    const h = /^# (\S+) leaf ([0-9]+) \(printed page ([^)]*)\)$/u.exec(raw);
    const w = /^# witnesses (\S+)$/u.exec(raw);
    const d = /^# done (\S+) (\S+)$/u.exec(raw);
    if (h) [scan, leaf, printedPage] = [h[1], Number(h[2]), h[3]];
    if (w) printed = w[1];
    if (d) done = [d[1], d[2]];
    const g = /^# dagger (\S+): (.+)$/u.exec(raw);
    if (g) {
      const read = dagger(g[1], g[2]);
      if (read) daggers.push(...read);
      else
        problems.push(
          `dagger ${g[1]}: give every word between the daggers and where they stand, \`WORDS (om B) after WORD 2°\` (or \`at the start\`), \`WORDS (WORDS B)\` or \`†† (+ WORDS B)\`: ${g[2]}`
        );
    }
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
    const absent = omitted.get(m[1]) ?? [];
    const inRanges = witnesses.map((w) => (absent.includes(w) ? `(${w})` : w));
    const variantsOf: VariantsOf = (t, at) => variantsIn(t, at, inRanges);
    const local: string[] = [];
    // (a hand's hyphen, `Fᵇ⁻ᵐᵍ`, is printed or not: read as `Fᵇᵐᵍ`)
    const printedNotes = m[2].replace(/(?<=\p{Lm})⁻(?=\p{Lm})/gu, "");
    const notes = splitTop(printedNotes, " | ")
      .flatMap((x) => {
        const read = note(x, inRanges, local, variantsOf);
        // (a note that the whole verse is omitted counts the manuscripts that omit it)
        return read.some((y) => y.lemma.length === 0) && absent.length > 0
          ? note(x, witnesses, [], variantsOf)
          : read;
      })
      .map((x) => ({
        ...x,
        lemmaWitnesses: x.lemmaWitnesses.map((s) => handOf19(s, book)),
        readings: x.readings.map((r) => ({
          ...r,
          witnesses: r.witnesses.map((s) => handOf19(s, book)),
        })),
      }));
    // a divider with a space missing joins two notes; a bar straight after a
    // Greek letter is a manuscript's own line end (`οι|δε`, `μεζοο| 𝐷`)
    for (const [near] of m[2].matchAll(
      /.{0,12}(?:(?<= )\|(?! )|(?<=Θ)\||(?<![ .\p{Script=Greek}\p{M}])\||(?<=[.\p{Script=Greek}\p{M}])\|(?![ .\p{Script=Greek}]|$)).{0,12}/gu
    ))
      local.push(`a divider needs a space on each side: ${near}`);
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
    daggers,
  };
}

/** BOOK's leaf files (`BM_APPARATUS/<book>/v<vol>p<part>-LLLL.txt`), parsed, by leaf; none if there are none. */
export function readBmLeaves(book: string, dir = BM_APPARATUS): [number, BmLeaf][] {
  const { leaves, omitted } = leavesOf(book, dir);
  return leaves.map(({ n, text, leaf }) => [
    n,
    leaf.file.lines.some((l) => omitted.get(l.ref)?.length)
      ? parseBmLeaf(text, book, omitted)
      : leaf,
  ]);
}

/** The manuscripts that omit each verse of BOOK (`omittedIn`). */
export const readBmOmitted = (book: string, dir = BM_APPARATUS): Omitted =>
  leavesOf(book, dir).omitted;

/** BOOK's leaf files in DIR, parsed with every range whole, and the verses they say are omitted. */
function leavesOf(book: string, dir: string) {
  const d = `${dir}/${book}`;
  const leaves = (existsSync(d) ? readdirSync(d) : [])
    .flatMap((f) => {
      const m = /^v[0-9]+p[0-9]+-([0-9]+)\.txt$/u.exec(f);
      return m ? [[Number(m[1]), readText(`${d}/${f}`)] as const] : [];
    })
    .sort((a, b) => a[0] - b[0])
    .map(([n, text]) => ({ n, text, leaf: parseBmLeaf(text, book) }));
  return { leaves, omitted: omittedIn(leaves.map((l) => l.leaf)) };
}

/**
 * BOOK's `text.txt`: the words of the edition's own text that are not ours,
 * where it prints a corrector's reading and Swete keeps B*'s (Exodus,
 * Leviticus), each line as in a `# dagger` comment; none if there is no file.
 */
export function readBmText(
  book: string,
  dir = BM_APPARATUS
): { readonly daggers: readonly Dagger[]; readonly problems: readonly string[] } {
  const f = `${dir}/${book}/text.txt`;
  const read = (existsSync(f) ? readText(f) : "")
    .normalize("NFC")
    .split("\n")
    .filter((l) => l.trim() !== "" && !l.startsWith("#"))
    .map((l) => ({ l, d: dagger(l.slice(0, l.indexOf(": ")), l.slice(l.indexOf(": ") + 2)) }));
  return {
    daggers: read.flatMap(({ d }) => d ?? []),
    problems: read.flatMap(({ l, d }) => (d ? [] : [`text.txt: not read: ${l}`])),
  };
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
 * manuscripts (`book:leaf`). Its `rell` is every cursive on the whole page
 * the note doesn't name, `omn` every one. The uncials are named beside them,
 * and "if any are omitted it is because their evidence is not decisive for or
 * against the particular variant" (I.1 leaf 10): such an uncial's row is
 * `UNDECIDED`. B, whose text is the lemma, is in neither, and a manuscript
 * that OMITS the note's verse whole, unless the note names it, is `UNDECIDED`.
 */
export function bmBAlone(
  rows: readonly ApparatusRow[],
  pages: ReadonlyMap<string, string | null>,
  omits: (book: string, ref: string) => readonly string[] = () => []
): string[][] {
  const notes = new Map<string, ApparatusRow[]>();
  for (const r of rows) {
    const k = `${r.book}\t${r.leaf}\t${r.line}\t${r.note}`;
    notes.set(k, [...(notes.get(k) ?? []), r]);
  }
  const expanded = [...notes.values()].flatMap((note) => {
    const named = new Set(
      note.filter((r) => !ALL.has(r.witness)).map((r) => bmManuscript(r.witness))
    );
    const absent = omits(note[0].book, note[0].ref).filter((m) => !named.has(m));
    // (b is b′ and 𝑏 together: where one is named, or omits the verse, b as a whole reads neither text)
    const split = !named.has("b") && ["b′", "𝑏"].some((m) => named.has(m) || absent.includes(m));
    const undecided = absent.map((m) => ({ ...note[0], witness: m, kind: UNDECIDED }));
    const cited = note.flatMap((r) => {
      if (!ALL.has(r.witness)) return [r];
      const extant = wholeWitnesses(pages.get(`${r.book}:${Number(r.leaf)}`) ?? "");
      return extant
        .filter((m) => m !== "B" && !absent.includes(m) && (r.witness === "omn" || !named.has(m)))
        .flatMap((m) => {
          if (m === "b" && split) return [{ ...r, witness: m, kind: UNDECIDED }];
          if (!/^\p{Lu}/u.test(m)) return [{ ...r, witness: m }];
          return named.has(m) ? [] : [{ ...r, witness: m, kind: UNDECIDED }];
        });
    });
    return [...cited, ...undecided];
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
      const omitted = readBmOmitted(book);
      return bmBAlone(
        readApparatusRows(`${BM_APPARATUS}/${f}`),
        pages,
        (_, ref) => omitted.get(ref) ?? []
      );
    });
  return [B_ALONE_HEADER, ...lines].map((l) => l.join("\t") + "\n").join("");
}
