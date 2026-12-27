// Our Greek text of Kingdoms and Judges (#222 rule 4): inside the stretches
// the owner ruled revised (data/reports/kaige/revised.tsv), the reading of
// the unrevised Lucianic group where it differs from B and at least two of
// its manuscripts agree. In Kingdoms the group is Holmes–Parsons 19, 108, 82,
// 93 and 127, which Brooke–McLean cites as b′, 𝑏 (b = both), o, e₂ and c₂
// (their list of manuscripts, part II.1 leaves 11-12; II.2 leaf 13 keeps the
// symbols); in Judges it is Brooke–McLean's glnow with the uncials K and Z
// (Holmes–Parsons 54, 59, 75, 82; w, K and Z are not in Holmes–Parsons).
// Outside the stretches B stands. Read from the two editions' rows
// (data/sources/brooke-mclean/apparatus/, data/sources/holmes-parsons/),
// Brooke–McLean's leaf files (which manuscripts a page collates, and what a
// parenthesis beside a siglum says) and our words (data/greek/). The method
// and every judgment it embodies are in data/README.md, "Our text".
import { foldKey, graveToAcute, lcsOps, readLines, splitTab } from "./core.js";
import {
  type Dagger,
  bmManuscript,
  detailedWords,
  expandWitnesses,
  readBmLeaves,
  readBmOmitted,
  readBmText,
  splitSigla,
  splitTop,
  withDaggers,
} from "./brooke-mclean.js";
import { matchBySpelling } from "./holmes-parsons.js";
import { editDistance, matchLemma } from "./swete-apparatus.js";
import { bookField, bookFileStem, readBooks } from "./translation.js";
import { type ApparatusRow, readApparatusRows, resolveReading, wordSpan } from "./witnesses.js";

export const REVISED = "data/reports/kaige/revised.tsv";
export const LUCIANIC_REPORT = "data/reports/lucianic-kingdoms.tsv";
export const RULE_LUCIANIC = "#222 rule 4";
export const RULE_ASTERISK = "#222 rule 2";
/** A word of Swete's that stays, corrected for the words rule 4 changes beside it. */
export const RULE_BESIDE = "#448";
export const BM_ROWS = "data/sources/brooke-mclean/apparatus";
export const HP_ROWS = "data/sources/holmes-parsons";

/** The Lucianic manuscripts of Kingdoms, by their Holmes–Parsons numbers. */
export const LUCIANIC = ["19", "108", "82", "93", "127"] as const;

/** A book's Lucianic group: its manuscripts, and Brooke–McLean's sigla for them. */
export interface Group {
  readonly mss: readonly string[];
  readonly sigla: Readonly<Record<string, readonly string[]>>;
}

/** Kingdoms: b is b′ (19) and 𝑏 (108) agreeing. */
const KINGDOMS_GROUP: Group = {
  mss: LUCIANIC,
  sigla: { b: ["19", "108"], "b′": ["19"], "𝑏": ["108"], o: ["82"], "c₂": ["127"], "e₂": ["93"] },
};

/**
 * Judges: the type "shewn by the cursive manuscripts glnow", which the
 * uncial fragments K and Z share (Brooke–McLean's preface to part I.4); g
 * is Holmes–Parsons 54, l 59, n 75 and o 82 (its list of manuscripts, part
 * I.1). w (Athens 44), K and Z are not in Holmes–Parsons: their siglum is
 * their name.
 */
const JUDGES_GROUP: Group = {
  mss: ["54", "59", "75", "82", "w", "K", "Z"],
  sigla: { g: ["54"], l: ["59"], n: ["75"], o: ["82"], w: ["w"], K: ["K"], Z: ["Z"] },
};

export const groupOf = (book: string): Group => (book === "judg" ? JUDGES_GROUP : KINGDOMS_GROUP);

const msOf = (base: string, book: string): readonly string[] => {
  const g = groupOf(book);
  return g.sigla[base] ?? (g.mss.includes(base) && /^[0-9]+$/u.test(base) ? [base] : []);
};

/**
 * A place the rule cannot settle, decided by hand in data/text/decisions.tsv
 * (`read 54`): every unit that touches WORDS of REF (`3.1`: the gap after
 * word 3) is read as the manuscript READING has it, or as B. A further row in
 * the unit that names another sets only its own words.
 */
export interface Read {
  readonly book: string;
  readonly ref: string;
  readonly words: string;
  readonly reading: string;
}
/** The first and the last of `3-5` (or `3`). */
export const firstLast = (words: string): { readonly first: number; readonly last: number } => {
  const [first, last = first] = words.split("-").map(Number);
  return { first, last };
};

// ---- Revised stretches --------------------------------------------------------

export interface Stretch {
  readonly book: string;
  readonly from: string;
  readonly to: string;
}

export const readRevised = (path = REVISED): Stretch[] =>
  readLines(path)
    .slice(1)
    .filter((l) => l.trim() !== "" && !l.startsWith("#"))
    .map((l) => {
      const [book = "", from = "", to = ""] = splitTab(l);
      return { book, from, to };
    });

/** `2:35a` as a sortable key. */
const verseKey = (cv: string): [number, number, string] => {
  const m = /^([0-9]+):([0-9]+)([a-z]*)$/u.exec(cv);
  return m ? [Number(m[1]), Number(m[2]), m[3]] : [0, 0, ""];
};
const cmp = (a: string, b: string): number => {
  const [x, y] = [verseKey(a), verseKey(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]);
};

export const inStretch = (stretches: readonly Stretch[], book: string, cv: string): boolean =>
  stretches.some((s) => s.book === book && cmp(s.from, cv) <= 0 && cmp(cv, s.to) <= 0);

// ---- Words --------------------------------------------------------------------

/** A data/greek row: `ref n pre word post`. */
export interface GreekWord {
  readonly ref: string;
  readonly n: number;
  readonly pre: string;
  readonly word: string;
  readonly post: string;
}

/** The words rule 2 leaves out (./our-text.ts), by their data/greek key (`2kgdms.10.2#6`). */
export type Asterisked = ReadonlyMap<
  string,
  { readonly witness: string; readonly apparatus: string }
>;

/** The key two spellings share when they are one reading (foldKey, ει as ι but for a final -σει, no movable ν, single letters for double). */
// (οὐκ/οὐχ and an elided preposition's aspirate, ἀπ’/ἀφ’, are one word)
const ASPIRATE: Readonly<Record<string, string>> = {
  ουχ: "ουκ",
  αφ: "απ",
  εφ: "επ",
  υφ: "υπ",
  καθ: "κατ",
  μεθ: "μετ",
  ανθ: "αντ",
};
export const spelling = (w: string): string =>
  ((k) => ASPIRATE[k] ?? k)(foldKey(w).replace(/[^\p{L}]/gu, ""))
    // (at the end of a word -σει is no spelling of -σιν: ταπεινώσει, ταπείνωσιν; nor πόλει of πόλιν)
    .replace(/(?<!σ|ξ|ψ|^πολ)ει|ει(?!$)/gu, "ι")
    .replace(/ν(?=[γκξχ])/gu, "γ")
    .replace(/ν(?=[μβπφψ])/gu, "μ")
    .replace(/ν(?=[λρ])/gu, (_, i: number, w: string) => w[i + 1])
    .replace(/(\p{L})\1/gu, "$1")
    .replace(/(?<=..[ει])ν$/u, "");
const bare = (w: string): string => foldKey(w).replace(/[^\p{L}]/gu, "");
/** `spelling`, and αι as ε: the key a name's spellings share (Βηρσάβεε, Βηρσάβεαι). */
const soundKey = (w: string): string => spelling(bare(w).replaceAll("αι", "ε"));
/** `rell` or `omn`: the edition's word for manuscripts it does not name. */
const unnamed = (siglum: string): boolean => /^(?:rell|omn)$/u.test(siglum);
const barred = (w: string): boolean => /̅/u.test(w.normalize("NFD"));

/** The letters of A in order in B, with the same first and last letter (a contraction). */
const contracts = (a: string, b: string): boolean => {
  if (a === "" || a.length >= b.length || a[0] !== b[0] || a.at(-1) !== b.at(-1)) return false;
  let i = 0;
  for (const c of b) if (c === a[i]) i++;
  return i === a.length;
};
const SACRA =
  /^(?:κυρι|θε(?=[οωε])|ιησο|χριστ|πνευμα|πατ(?:ηρ|ερ|ρ)|μητ(?:ηρ|ερ|ρ)|υι(?=[οω])|σωτηρ|ανθρωπ|ουραν|ισραηλ|ιερουσαλημ|δαυ)\p{L}{0,3}$/u;

// ---- Accents ------------------------------------------------------------------

const ACUTE = "\u0301";
const CIRCUMFLEX = "\u0342";
const ACCENT = /[\u0300\u0301\u0342]/u;
const capital = (w: string): string => w[0].toUpperCase() + w.slice(1);
const uncapital = (w: string): string => {
  const d = w.normalize("NFD");
  return (d[0].toLowerCase() + d.slice(1)).normalize("NFC");
};

/** W as a lexicon has it: an acute for a grave, and no second accent from an enclitic (`οἶκόν` μου). */
export function lexical(w: string): string {
  let seen = false;
  return [...graveToAcute(w).normalize("NFD")]
    .filter((c) => {
      if (!ACCENT.test(c)) return true;
      const first = !seen;
      seen = true;
      return first;
    })
    .join("")
    .normalize("NFC");
}

const ENCLITIC =
  /^(?:μ(?:ου|οι|ε)|σ(?:ου|οι|ε)|τισ?|τιν(?:οσ|ι|α|εσ|ων|ασ)|τισιν?|ποτε|που|πωσ|γε|τε|ειμι|εστιν?|εσμεν|εστε|εισιν?|φημι|φησιν?)$/u;
const PROCLITIC = /^(?:ο|η|οι|αι|εν|εισ|εκ|εξ|ου|ουκ|ουχ|ωσ|ει)$/u;
const ELIDED = /[’']$/u;
const accented = (w: string): boolean => ACCENT.test(w.normalize("NFD"));
const enclitic = (w: string): boolean => !accented(w) && ENCLITIC.test(bare(w));

/** A word's vowels and diphthongs, each with its marks. (No `i` flag: the iota subscript, a mark, would fold to ι.) */
const SYLLABLE = /(?:[αεοΑΕΟ][ιυ]|[υΥ]ι|[ηωΗΩ]υ)(?!\p{M}*\u0308)\p{M}*|[αεηιουωΑΕΗΙΟΥΩ]\p{M}*/gu;

/** W, as `lexical` gives it, before NEXT (null: a stop, or a word that opens a speech): its grave, or an enclitic's second accent. */
export function seat(w: string, next: string | null): string {
  const d = w.normalize("NFD");
  const syllables = [...d.matchAll(SYLLABLE)];
  const at = syllables.findIndex((m) => ACCENT.test(m[0]));
  const last = syllables.at(-1);
  if (at < 0 || !last || next === null) return w;
  const after = syllables.length - 1 - at;
  if (enclitic(next)) {
    const takes = after >= 2 || (after === 1 && syllables[at][0].includes(CIRCUMFLEX));
    // (after the vowel and its breathing, before an iota subscript)
    const end = last.index + /^.*\p{L}[\u0308\u0313\u0314]*/u.exec(last[0])![0].length;
    return takes ? (d.slice(0, end) + ACUTE + d.slice(end)).normalize("NFC") : w;
  }
  // (τίς and τί, when they ask, keep the acute)
  return after === 0 && !/^τισ?$/u.test(bare(w)) ? d.replace(ACUTE, "\u0300").normalize("NFC") : w;
}

/** Our own spellings: each bare form's most frequent accented form in our text, how often, and its distinct forms (see `lexical`). */
export function dictionary(words: Iterable<string>): Map<string, [string, number, string[]]> {
  const counts = new Map<string, Map<string, number>>();
  for (const w of words) {
    const k = bare(w);
    const m = counts.get(k) ?? new Map<string, number>();
    counts.set(k, m);
    m.set(w, (m.get(w) ?? 0) + 1);
  }
  return new Map(
    [...counts].map(([k, m]) => {
      const ranked = [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const forms = new Set([...m.keys()].map(lexical));
      return [
        k,
        [
          ranked[0][0],
          ranked.reduce((n, x) => n + x[1], 0),
          [...forms].filter((f) => f === uncapital(f) || !forms.has(uncapital(f))),
        ],
      ];
    })
  );
}
export type Dictionary = ReadonlyMap<string, readonly [string, number, readonly string[]]>;

/** A nomen sacrum (κ̅ς̅, υ̅ς̅, ι̅η̅λ̅) written out: one of THERE (our words of the verse), else our commonest such word; null if none. */
function unbar(w: string, there: readonly string[], dict: Dictionary): string | null {
  const a = bare(w);
  const near = there.find((t) => SACRA.test(bare(t)) && contracts(a, bare(t)));
  if (near) return near;
  const best = [...dict]
    .filter(([k]) => SACRA.test(k) && contracts(a, k))
    .sort((x, y) => y[1][1] - x[1][1])[0];
  return best ? best[1][0] : null;
}

// ---- Citations ----------------------------------------------------------------

type Edition = "brooke-mclean" | "holmes-parsons";

/** One manuscript's reading at one note, on our words S..E of a verse: SEQ replaces them (null: unclear, WHY). */
interface Cite {
  readonly edition: Edition;
  readonly ms: string;
  readonly verse: string;
  readonly s: number;
  readonly e: number;
  readonly seq: readonly string[] | null;
  /** SEQ as the reading has it that prints the manuscript's own words inside it (`τας (τους m)`); else SEQ. */
  readonly printed: readonly string[] | null;
  /** The one word an addition puts ahead of its lemma (`pr και`), or "". */
  readonly lead: string;
  /** Its words are moved, not changed (`post Χ`): S..E runs on to where they go. */
  readonly moved: boolean;
  readonly why: string;
  readonly place: string;
  readonly siglum: string;
  /** The slots the note speaks for: its words and the gaps either side (see `gapBefore`). */
  readonly lo: number;
  readonly hi: number;
}

/** Brooke–McLean's leaf facts: the Lucianic manuscripts each leaf collates, and each note's text. */
export interface BmLeafFacts {
  readonly extant: ReadonlySet<string>;
  /** Those the page has in part only, or in part wants. */
  readonly partly?: ReadonlySet<string>;
  readonly notes: ReadonlyMap<string, string>;
  /** By `line:note witness`, the words of the reading that prints the witness's own inside it. */
  readonly printed: ReadonlyMap<string, readonly string[]>;
  /** By `line:note manuscript`, its own words where the details of its reading give them (`detailedWords`, #455). */
  readonly own: ReadonlyMap<string, readonly string[]>;
}

export function bmLeafFacts(book: string, dir?: string): Map<number, BmLeafFacts> {
  const omitted = readBmOmitted(book, dir);
  return new Map(
    readBmLeaves(book, dir).map(([leaf, l]) => {
      // a siglum in parentheses on the line is extant on part of the page only; where
      // that is for verses the edition says it omits, it has the rest (3 Kgdms 22:41-51)
      const says = new Set(l.file.lines.flatMap((x) => omitted.get(x.ref) ?? []));
      const partial = new Set(
        [...(l.printed ?? "").matchAll(/\(([^)]*)\)/gu)]
          .flatMap((m) => expandWitnesses(m[1]))
          .filter((w) => !says.has(w))
      );
      const full = l.witnesses.filter((w) => !partial.has(w));
      const extant = new Set(full.flatMap((w) => msOf(w, book)));
      const partly = new Set(
        l.witnesses.flatMap((w) => msOf(w, book)).filter((m) => !extant.has(m))
      );
      const notes = new Map(
        l.file.lines.flatMap((x) =>
          splitTop(x.text, " | ").map((t, i) => [`${x.line}:${i + 1}`, t] as const)
        )
      );
      const printed = new Map(
        l.file.lines.flatMap((x) =>
          x.notes.flatMap((n, i) =>
            n.readings.flatMap((r) =>
              r.printed
                ? r.witnesses.map((w) => [`${x.line}:${i + 1} ${w}`, r.printed!] as const)
                : []
            )
          )
        )
      );
      const own = new Map(
        [...notes].flatMap(([at, note]) =>
          splitTop(note, "] ")
            .slice(-1)
            .flatMap((r) => splitTop(r.replace(/^\{[^}]*\}\s*/u, ""), " : "))
            .filter((r) => /[(⟦]/u.test(r))
            .flatMap((r) => [...detailedWords(r, l.witnesses)])
            .flatMap(([w, words]) => msOf(w, book).map((ms) => [`${at} ${ms}`, words] as const))
        )
      );
      return [leaf, { extant, partly, notes, printed, own }];
    })
  );
}

// Slots: the gap before our word k is 2k-2, word i is 2i-1. A change is a
// slot's new value: `-` (word left out) or the words put in the gap.
const gapBefore = (k: number) => 2 * k - 2;
const wordSlot = (i: number) => 2 * i - 1;

/** The changes SEQ makes to OURS (our words S..E), along the longest run of the same words. */
function changesOf(
  ours: readonly string[],
  s: number,
  seq: readonly string[]
): Map<number, string> {
  const ops = lcsOps(ours.map(spelling), seq.map(spelling), (a, b) => a === b);
  const out = new Map<number, string>();
  let i = 0;
  let ins: string[] = [];
  const flush = () => {
    if (ins.length > 0) out.set(gapBefore(s + i), ins.join(" "));
    ins = [];
  };
  for (const op of ops) {
    if (op[0] === "+") ins.push(seq[op[1]]);
    else {
      flush();
      if (op[0] === "-") out.set(wordSlot(s + i), "-");
      i++;
    }
  }
  flush();
  return out;
}

// (a reading moved, put elsewhere, or "so in the next verse": not one place's reading)
const UNCLEAR_HP =
  /marg|manus|m\. ?rec|emend|ambiguous|ponit|transp|adjic|habet (?:ante|post)|com\. seq|Tot\. com|Deest/iu;

/** Which X of the verse NOTE puts a word after (`post υδατα 2°`: 2), or null where it does not say. */
function placeAfter(note: string, x: readonly string[]): number | null {
  const places = [...note.matchAll(/(?<= post )([^:|\]°]+) ([0-9]+)°/gu)]
    .filter((m) => bare(m[1]) === bare(x.join(" ")))
    .map((m) => Number(m[2]));
  return new Set(places).size === 1 ? places[0] : null;
}

/** The reading a row gives our words S..E, or why it cannot be put on them. NOTE: Brooke–McLean's, as printed. */
function sequence(
  r: ApparatusRow,
  ours: readonly string[],
  verse: readonly string[],
  s: number,
  e: number,
  dict: Dictionary,
  sixtine: boolean,
  note = ""
): [number, number, readonly string[]] | string {
  const lemma = ours.slice(s - 1, e);
  if (r.kind === "agrees") return [s, e, lemma];
  const full = resolveReading(r.reading, r.matched);
  if (full === null) return `abbreviated reading ${r.reading}`;
  const raw = full.split(/\s+/u).filter((t) => t !== "");
  // a nomen sacrum written out from our words
  const toks: string[] = [];
  for (const t of raw) {
    if (t === "—" || !barred(t)) {
      toks.push(t);
      continue;
    }
    const w = unbar(t, verse, dict);
    if (w === null) return `nomen sacrum ${t}`;
    toks.push(w);
  }
  // a printed gap (`και — δαυειδ`) is our words of the lemma between its ends
  const dash = toks.indexOf("—");
  let words = toks;
  if (dash >= 0) {
    if (toks.indexOf("—", dash + 1) >= 0) return `two gaps in ${full}`;
    const [a, b] = [toks[dash - 1], toks[dash + 1]];
    if (!a || !b) return `a gap at an end of ${full}`;
    const ia = lemma.findIndex((w) => spelling(w) === spelling(a));
    const ib = lemma.map((w) => spelling(w) === spelling(b)).lastIndexOf(true);
    if (ia < 0 || ib <= ia) return `the gap in ${full} is not our words`;
    words = [...toks.slice(0, dash), ...lemma.slice(ia + 1, ib), ...toks.slice(dash + 1)];
  }
  const same = (xs: readonly string[], ys: readonly string[]) =>
    xs.length === ys.length && xs.every((x, i) => spelling(x) === spelling(ys[i]));
  if (r.op === "om") {
    if (words.length === 0 || same(words, lemma)) return [s, e, []];
    const at = lemma.flatMap((_, i) => (same(lemma.slice(i, i + words.length), words) ? [i] : []));
    if (at.length !== 1) return `om ${full}: not once among the lemma's words`;
    return [s, e, [...lemma.slice(0, at[0]), ...lemma.slice(at[0] + words.length)]];
  }
  // Holmes–Parsons' lemma is the Sixtine's: words it adds that our text has beside the lemma already are ours
  const near = (from: number) => same(verse.slice(from, from + words.length), words);
  if (sixtine && r.op === "+" && near(e)) return [s, e, lemma];
  if (sixtine && r.op === "pr" && near(s - 1 - words.length)) return [s, e, lemma];
  if (r.op === "+") return [s, e, [...lemma, ...words]];
  if (r.op === "pr") return [s, e, [...words, ...lemma]];
  if (/(^|\s)post(\s|$)/u.test(r.marks)) {
    // `lemma post X`, printed as the lemma and X (or X alone): the lemma moved after X
    const x = same(words.slice(0, lemma.length), lemma) ? words.slice(lemma.length) : words;
    if (x.length === 0) return `post with no word: ${full}`;
    const nth = placeAfter(note, x);
    const at = verse
      .flatMap((_, i) => (same(verse.slice(i, i + x.length), x) ? [i] : []))
      .filter((_, i) => nth === null || i === nth - 1);
    const after = at.filter((i) => i >= e).map((i) => i + 1);
    const before = at.filter((i) => i + x.length <= s - 1).map((i) => i + 1);
    if (after.length + before.length !== 1) return `post ${x.join(" ")}: not once in the verse`;
    if (after.length === 1) {
      const xe = after[0] + x.length - 1;
      return [s, xe, [...verse.slice(e, xe), ...lemma]];
    }
    const xs = before[0];
    const xe = xs + x.length - 1;
    return [xs, e, [...verse.slice(xs - 1, xe), ...lemma, ...verse.slice(xe, s - 1)]];
  }
  if (/(^|\s)ante(\s|$)/u.test(r.marks)) return `ante: ${full}`;
  return [s, e, words];
}

const formsOf = (ws: readonly GreekWord[] | undefined): readonly string[] =>
  (ws ?? []).map((w) => w.word);

/**
 * (#457) Where our verse has a Brooke–McLean lemma that is not our text word
 * for word: as printed, in the verse of that number (the rows go by Swete's
 * page, which may divide there otherwise); by its spelling (`ηθελησεν`, our
 * ἐθέλησεν), also as one word we write as two; or without an article we lack.
 * Null where that is not one place, or for a word too short to know so.
 */
function placeOfLemma(lemma: string, ours: readonly string[]): readonly [number, number] | null {
  const as = (text: string): readonly [number, number] | null => {
    const m = matchLemma(text.split(/\s+/u), ours);
    return "fail" in m || m.spans.length !== 1 ? null : m.spans[0];
  };
  const exact = as(lemma);
  if (exact || lemma.length < 5) return exact;
  // (one letter apart, wherever it stands: σεθθει, our Ἐθθεί)
  const near = (text: string) => editDistance([...spelling(text)], [...spelling(lemma)]) <= 1;
  const runs = ours.flatMap((w, i) => [
    ...(near(w) ? [[i + 1, i + 1] as const] : []),
    ...(i + 1 < ours.length && near(w + ours[i + 1]) ? [[i + 1, i + 2] as const] : []),
  ]);
  return (
    matchBySpelling(lemma, ours) ??
    (runs.length === 1 ? runs[0] : as(lemma.replace(/^(?:ο|η|οι|αι|τ\p{L}{1,2}) /u, "")))
  );
}

/** (#459) Words the edition prints that are not ours (`text.txt`), in place of our words S..E (E = S-1: put in before S). */
interface Printed {
  readonly s: number;
  readonly e: number;
  readonly words: readonly string[];
}
/** A verse as the edition prints it: each word with our word's number, or the `Printed` it is of. */
type PrintedVerse = readonly { readonly word: string; readonly at: number | Printed }[];

/** The verses of DAGGERS as the edition prints them (`withDaggers`, which marks its own words with †). */
function printedVerses(
  daggers: readonly Dagger[],
  verses: ReadonlyMap<string, readonly GreekWord[]>
): ReadonlyMap<string, PrintedVerse> {
  const text = new Map([...verses].map(([cv, ws]) => [cv, formsOf(ws).join(" ")]));
  const t = withDaggers(daggers, text, null);
  if (t.problems.length > 0) throw new Error(t.problems.join("\n"));
  return new Map(
    [...new Set(daggers.map((d) => d.ref))].map((cv) => {
      const words = (t.verses.get(cv) ?? "").split(" ");
      const number = (i: number) => t.common?.get(cv)?.[i]?.[1] ?? 0;
      const own = (i: number) => words[i]?.startsWith("†") ?? false;
      const at = words.map((_, i): number | Printed => {
        if (!own(i)) return number(i);
        const from = words
          .slice(0, i)
          .map((_, k) => own(k))
          .lastIndexOf(false);
        const to = words.findIndex((_, k) => k > i && !own(k));
        return {
          s: from < 0 ? 1 : number(from) + 1,
          e: (to < 0 ? formsOf(verses.get(cv)).length + 1 : number(to)) - 1,
          words: words.slice(from + 1, to < 0 ? undefined : to).map((w) => w.slice(1)),
        };
      });
      return [cv, words.map((word, i) => ({ word, at: at[i] }))];
    })
  );
}

/** A row on words of the edition that are not ours: put on ours, with those BEFORE and AFTER its lemma that it leaves, and the places it speaks for. */
interface OnPrinted {
  readonly row: ApparatusRow;
  readonly before: readonly string[];
  readonly after: readonly string[];
  readonly places: readonly number[];
}
function onPrinted(r: ApparatusRow, verse: PrintedVerse | undefined): OnPrinted | null {
  // (words added to the edition's leave the edition's: such a manuscript has both)
  if (!verse || r.status !== "unmatched" || !/^(?:substitution|omission)$/u.test(r.kind))
    return null;
  const m = matchLemma(
    r.lemma.split(/\s+/u),
    verse.map((w) => w.word)
  );
  if ("fail" in m || m.spans.length !== 1) return null;
  const [first, last] = m.spans[0];
  const lemma = verse.slice(first - 1, last);
  const s = lemma[0].at;
  const e = lemma[lemma.length - 1].at;
  const printed = lemma.flatMap(({ at }) => (typeof at === "number" ? [] : [at.s]));
  if (printed.length === 0) return null;
  const rest = (ws: PrintedVerse, of: number | Printed) =>
    typeof of === "number"
      ? []
      : ws.flatMap(({ word, at }) =>
          typeof at !== "number" && at.s === of.s ? [word.slice(1)] : []
        );
  const span = [typeof s === "number" ? s : s.s, typeof e === "number" ? e : e.e];
  return {
    row: {
      ...r,
      common: r.ref,
      words: span.join("-"),
      matched: "",
      status: "ok",
      ...(r.op === "om" ? { reading: "" } : {}),
    },
    before: rest(verse.slice(0, first - 1), s),
    after: rest(verse.slice(last), e),
    places: [...new Set(printed)],
  };
}

/** A Brooke–McLean row whose lemma is not our text word for word, on our words where they are found (`placeOfLemma`). */
function onOurWords(
  r: ApparatusRow,
  verses: ReadonlyMap<string, readonly GreekWord[]>
): ApparatusRow {
  if (r.status !== "unmatched") return r;
  const ours = formsOf(verses.get(r.ref));
  const at = placeOfLemma(r.lemma, ours);
  return at
    ? {
        ...r,
        common: r.ref,
        words: `${at[0]}-${at[1]}`,
        matched: ours.slice(at[0] - 1, at[1]).join(" "),
        status: "ok",
      }
    : r;
}

/**
 * (#457) A row on the end of one verse and the start of the next, as a row in
 * each: the reading whole in the verse the note stands under, the lemma's
 * words left out of the other. (An omission over two verses is a gap in
 * the manuscript, a copyist's slip as a rule, and no reading: it stays
 * unplaced.)
 */
function splitVerses(
  r: ApparatusRow,
  verses: ReadonlyMap<string, readonly GreekWord[]>
): readonly ApparatusRow[] {
  const [s, next, e] = wordSpan(r.words) ?? [0, null, 0];
  if (next === null || r.kind !== "substitution") return [r];
  const refs = [...verses.keys()];
  if (refs.indexOf(next) !== refs.indexOf(r.common) + 1) return [r];
  const part = (common: string, first: number, last: number): ApparatusRow => {
    const own = common === (r.ref === next ? next : r.common);
    return {
      ...r,
      common,
      words: `${first}-${last}`,
      matched: formsOf(verses.get(common))
        .slice(first - 1, last)
        .join(" "),
      ...(own ? {} : { kind: "omission", op: "om", reading: "", marks: "" }),
    };
  };
  return [part(r.common, s, formsOf(verses.get(r.common)).length), part(next, 1, e)];
}

/** Whether Brooke–McLean collates a manuscript in a verse: on every leaf ROWS has a note to the verse on, and it does not lack the verse. */
function collates(
  rows: readonly ApparatusRow[],
  leaves: ReadonlyMap<number, BmLeafFacts>,
  lacking: ReadonlySet<string>
): (cv: string, ms: string) => boolean {
  const leavesOf = new Map<string, Set<number>>();
  for (const r of rows) {
    const cv = r.common || r.ref;
    if (!cv) continue;
    const set = leavesOf.get(cv) ?? new Set<number>();
    leavesOf.set(cv, set);
    set.add(Number(r.leaf));
  }
  return (cv, ms) => {
    const ls = [...(leavesOf.get(cv) ?? [])];
    return (
      !lacking.has(`${cv} ${ms}`) &&
      ls.length > 0 &&
      ls.every((l) => leaves.get(l)?.extant.has(ms) ?? false)
    );
  };
}

/**
 * Every Lucianic citation in BOOK's rows of one edition, on verses in a
 * revised stretch; and the rows that cannot be placed. DAGGERS: where
 * Brooke–McLean's text has other words than ours (`text.txt`); a manuscript it
 * collates and does not note there reads those (#459).
 */
export function cites(
  edition: Edition,
  book: string,
  printedRows: readonly ApparatusRow[],
  verses: ReadonlyMap<string, readonly GreekWord[]>,
  stretches: readonly Stretch[],
  dict: Dictionary,
  leaves: ReadonlyMap<number, BmLeafFacts> = new Map(),
  daggers: readonly Dagger[] = []
): { cites: Cite[]; unplaced: ApparatusRow[]; lacking: ReadonlySet<string> } {
  const printed = printedVerses(daggers, verses);
  const noted = new Map<ApparatusRow, OnPrinted>();
  const rows = printedRows
    .map((r) => {
      if (edition !== "brooke-mclean") return r;
      const on = onPrinted(r, printed.get(r.ref));
      if (!on) return onOurWords(r, verses);
      noted.set(on.row, on);
      return on.row;
    })
    .flatMap((r) => splitVerses(r, verses));
  const out: Cite[] = [];
  // the places of the edition's own words a manuscript has a note on: `9:24 3 54`
  const spoken = new Set<string>();
  const unplaced: ApparatusRow[] = [];
  // the manuscripts each Brooke–McLean note names, for `rell` and `omn`
  const named = new Map<string, Set<string>>();
  const placeOf = (r: ApparatusRow) => `${r.leaf}:${r.line}:${r.note}`;
  if (edition === "brooke-mclean")
    for (const r of rows) {
      const k = placeOf(r);
      const set = named.get(k) ?? new Set<string>();
      named.set(k, set);
      for (const m of msOf(bmManuscript(r.witness), book)) set.add(m);
    }
  /** The group's manuscripts a Brooke–McLean row speaks for: `rell` and `omn` are those of the leaf its note does not name. */
  const speaksFor = (r: ApparatusRow): readonly string[] => {
    const base = bmManuscript(r.witness);
    if (base !== "rell" && base !== "omn") return msOf(base, book);
    const others = named.get(placeOf(r)) ?? new Set<string>();
    const extant = leaves.get(Number(r.leaf))?.extant;
    return groupOf(book).mss.filter(
      (m) => (extant?.has(m) ?? false) && (base === "omn" || !others.has(m))
    );
  };
  /** Whether it is the manuscript's own text: not a corrector's or a margin's. */
  const firstHand = (r: ApparatusRow) =>
    /^[*?]*$/u.test(r.witness.slice(bmManuscript(r.witness).length));
  // the verses a manuscript leaves out (`22:41-51 om boc₂e₂`): it is no witness there
  const lacking = new Set<string>();
  const range = (ref: string): [string, string] | null => {
    const m = /^([0-9]+):([0-9]+[a-z]?)(?:-(?:([0-9]+):)?([0-9]+[a-z]?))?$/u.exec(ref);
    return m ? [`${m[1]}:${m[2]}`, `${m[3] ?? m[1]}:${m[4] ?? m[2]}`] : null;
  };
  // the edition's numbers for each verse of ours, by its notes on our words (its
  // 22:52 is our 22:51); a verse with no note goes by its own number
  const theirs = new Map<string, Set<string>>();
  for (const r of rows)
    if (r.status === "ok" && r.common)
      theirs.set(r.common, (theirs.get(r.common) ?? new Set()).add(r.ref));
  const versesOf = ([from, to]: readonly [string, string]): string[] =>
    [...verses.keys()].filter((cv) =>
      [...(theirs.get(cv) ?? [cv])].every((ref) => cmp(from, ref) <= 0 && cmp(ref, to) <= 0)
    );
  // by note, the whole verses it says are left out, and by which of the group
  const omitted = new Map<string, { leaf: number; verses: string[]; mss: Set<string> }>();
  if (edition === "brooke-mclean")
    for (const r of rows) {
      const vr = r.status === "verse" && r.kind === "omission" ? range(r.ref) : null;
      if (!vr || !firstHand(r)) continue;
      const at = omitted.get(placeOf(r)) ?? {
        leaf: Number(r.leaf),
        verses: versesOf(vr),
        mss: new Set<string>(),
      };
      for (const m of speaksFor(r)) {
        for (const cv of at.verses) lacking.add(`${cv} ${m}`);
        // (a space left for the words, or a doubt, is no reading)
        if (/^(?:totum comma)?$/u.test(r.marks)) at.mss.add(m);
      }
      omitted.set(placeOf(r), at);
    }
  // left out by every manuscript of the group the leaf has, even in part: the group's reading (#452)
  const agreed = new Set(
    [...omitted]
      .filter(([, { leaf, mss }]) => {
        const { extant, partly } = leaves.get(leaf) ?? {};
        return mss.size > 1 && extant && [...extant, ...(partly ?? [])].every((m) => mss.has(m));
      })
      .map(([k]) => k)
  );
  for (const r of rows) {
    const cv = r.common || r.ref;
    const vr = range(cv);
    if (
      !inStretch(stretches, book, cv) &&
      !(vr && (inStretch(stretches, book, vr[0]) || inStretch(stretches, book, vr[1])))
    )
      continue;
    let mss: readonly string[];
    let siglum = r.witness;
    if (edition === "holmes-parsons") {
      mss = msOf(r.witness, book);
      if (mss.length === 0) continue;
      if (/marg|manus|m\. ?rec|emend/iu.test(r.marks)) continue; // not the first hand's text
      // The vol. II Addenda's chapter 1 specimens of 127 were collated against
      // Grabe's edition, not the Sixtine, so 127's silence there is not the
      // lemma's reading: kept out of the rule until the owner rules (#220).
      if (r.marks.startsWith("Addenda")) continue;
    } else {
      const base = bmManuscript(r.witness);
      if (base === "rell" || base === "omn") siglum = base;
      mss = speaksFor(r).filter((m) => r.status === "verse" || !lacking.has(`${cv} ${m}`));
      if (mss.length === 0 || !firstHand(r)) continue;
    }
    const gone = edition === "brooke-mclean" && r.kind === "omission" && r.status === "verse";
    if (gone && agreed.has(placeOf(r))) {
      for (const verse of omitted.get(placeOf(r))!.verses)
        for (const ms of inStretch(stretches, book, verse) ? mss : [])
          out.push({
            edition,
            ms,
            verse,
            s: 1,
            e: verses.get(verse)!.length,
            seq: [],
            printed: [],
            lead: "",
            moved: false,
            why: "",
            place: placeOf(r),
            siglum,
            lo: gapBefore(1),
            hi: gapBefore(verses.get(verse)!.length + 1),
          });
      continue;
    }
    if (
      r.status !== "ok" ||
      !["substitution", "omission", "addition", "transposition", "agrees"].includes(r.kind)
    ) {
      if (r.kind !== "agrees" && r.kind !== "remark" && r.status !== "title") unplaced.push(r);
      continue;
    }
    const span = wordSpan(r.words);
    const verse = verses.get(r.common);
    if (!span || !verse) {
      unplaced.push(r);
      continue;
    }
    if (span[1] !== null) {
      unplaced.push({ ...r, status: "spans two verses" });
      continue;
    }
    const ours = verse.map((w) => w.word);
    // `Ἀννὼν &c. ad fin. com.`: the lemma runs to the end of the verse
    if (edition === "holmes-parsons" && /&c\.(?: usque)? ad fin\. com/u.test(r.lemma))
      span[2] = ours.length;
    let why = "";
    if (edition === "holmes-parsons" && UNCLEAR_HP.test(`${r.lemma} ${r.marks}`))
      why = `${r.lemma}: ${r.marks}`;
    if (edition === "brooke-mclean") why = bmDetail(r, leaves);
    const note = leaves.get(Number(r.leaf))?.notes.get(`${r.line}:${r.note}`);
    const on = noted.get(r);
    const put = (row: ApparatusRow): ReturnType<typeof sequence> => {
      const seq = sequence(
        row,
        ours,
        ours,
        span[0],
        span[2]!,
        dict,
        edition === "holmes-parsons",
        note
      );
      return on && typeof seq !== "string"
        ? [seq[0], seq[1], [...on.before, ...seq[2], ...on.after]]
        : seq;
    };
    const got = put(r);
    const inside =
      edition === "brooke-mclean" && r.op !== "om"
        ? leaves.get(Number(r.leaf))?.printed.get(`${r.line}:${r.note} ${r.witness}`)
        : undefined;
    const whole = inside ? put({ ...r, kind: "substitution", reading: inside.join(" ") }) : got;
    const own = edition === "brooke-mclean" ? leaves.get(Number(r.leaf))?.own : undefined;
    for (const ms of mss) {
      for (const place of on?.places ?? []) spoken.add(`${r.common} ${place} ${ms}`);
      const detailed = r.op === "om" ? undefined : own?.get(`${r.line}:${r.note} ${ms}`);
      const unclear = why || (typeof got === "string" ? got : "");
      const mine = detailed ? put({ ...r, reading: detailed.join(" ") }) : got;
      const [s, e, seq] =
        typeof got === "string" ? [span[0], span[2], null] : typeof mine === "string" ? got : mine;
      out.push({
        edition,
        ms,
        verse: r.common,
        s,
        e,
        seq: unclear ? null : seq,
        printed: unclear
          ? null
          : typeof whole === "string" || whole[0] !== s || whole[1] !== e
            ? seq
            : whole[2],
        // (a longer `pr` is a phrase, which may end the clause before as well as begin the next)
        lead: r.op === "pr" && seq && seq.length - (e - s + 1) === 1 ? seq[0] : "",
        moved: /(^|\s)post(\s|$)/u.test(r.marks) && r.kind === "transposition",
        why: unclear,
        place: placeOf(r),
        siglum,
        lo: gapBefore(s),
        hi: gapBefore(e + 1),
      });
    }
  }
  const collated = collates(printedRows, leaves, lacking);
  const silent = [...printed].flatMap(([verse, ws]) =>
    !inStretch(stretches, book, verse)
      ? []
      : [...new Map(ws.flatMap(({ at }) => (typeof at === "number" ? [] : [[at.s, at]])))].flatMap(
          ([, { s, e, words }]) =>
            groupOf(book)
              .mss.filter(
                (ms) =>
                  collated(verse, ms) &&
                  !spoken.has(`${verse} ${s} ${ms}`) &&
                  !out.some((c) => c.verse === verse && c.ms === ms && c.s <= e && s <= c.e)
              )
              .map((ms): Cite => ({
                edition,
                ms,
                verse,
                s,
                e,
                seq: words,
                printed: words,
                lead: "",
                moved: false,
                why: "",
                place: "text.txt",
                siglum: "silent",
                lo: gapBefore(s),
                hi: gapBefore(e + 1),
              }))
        )
  );
  return { cites: [...out, ...silent], unplaced, lacking };
}

const unparen = (t: string): string => t.replace(/\([^()]*\)/gu, "");

/** Why a Brooke–McLean row's witness reads otherwise than its row says: a parenthesis beside its siglum, or naming it; "" if none. */
function bmDetail(r: ApparatusRow, leaves: ReadonlyMap<number, BmLeafFacts>): string {
  const base = bmManuscript(r.witness);
  // the edition's details of a long reading, `⟦εγενετο b | om και 2°—αυτον 2° o⟧`
  for (const d of r.marks.matchAll(/⟦([^⟧]*)⟧/gu))
    for (const part of d[1].split(/ \| | : /u)) {
      const last = part.trim().split(/\s+/u).at(-1) ?? "";
      if (splitSigla(unparen(last), []).some((x) => bmManuscript(x) === base))
        return `⟦${part.trim()}⟧`;
    }
  const named = namedIn(r.marks, base);
  if (named) return named;
  const note = leaves.get(Number(r.leaf))?.notes.get(`${r.line}:${r.note}`);
  if (note === undefined) return "";
  // the reading this row comes from: the one that names the siglum
  const readings = splitTop(note.replace(/^[^\]]*\]\s*/u, ""), " : ");
  const esc = r.witness.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const sig = new RegExp(`(?<![\\p{L}′₂])${esc}(?![′₂*\\p{Lm}])\\(([^()]*)\\)`, "u");
  for (const rd of readings) {
    const own = sig.exec(rd);
    if (own && /mg/u.test(own[1])) return `${r.witness}(${own[1]}): a margin`;
    if (own && (/\p{Script=Greek}/u.test(own[1]) || /^(om|\+|pr)\b/u.test(own[1])))
      return `${r.witness}(${own[1]})`;
  }
  return "";
}

/** A parenthesis in S that gives BASE's own words: `(om b)`, `(-θη b)`, `(εμοι c₂)`; "" if none. */
function namedIn(s: string, base: string): string {
  for (const m of s.matchAll(/\(([^()]*)\)/gu)) {
    const toks = m[1].trim().split(/\s+/u);
    const last = toks.at(-1) ?? "";
    if (toks.length < 2 || !/\p{Script=Greek}|^om$|^\+$|^-/u.test(toks[0])) continue;
    if (splitSigla(unparen(last), []).some((x) => bmManuscript(x) === base)) return `(${m[1]})`;
  }
  return "";
}

// ---- Variant units and the group's reading ----------------------------------

/** One manuscript's verse as one edition gives it: its changes to our words, and where it cannot be read. */
interface Witnessed {
  readonly changes: ReadonlyMap<number, string>;
  /** Slot ranges with an unclear citation, and why. */
  readonly unclear: readonly (readonly [number, number, string])[];
  /** The slot ranges its citations speak for. */
  readonly spoken: readonly (readonly [number, number])[];
}

/**
 * CITES (one manuscript, one edition, one verse) applied to OURS: the verse as
 * the manuscript reads it, aligned with ours as a whole (so the same text
 * gives the same changes, wherever a note printed it). Overlapping citations
 * that differ are unclear.
 */
function witnessed(ours: readonly string[], cs: readonly Cite[], prefer?: Edition): Witnessed {
  const unclear: [number, number, string][] = [];
  let placed: Cite[] = [];
  const tell = (c: Cite, why: string) =>
    unclear.push([c.lo, c.hi, `${c.siglum} ${c.edition} ${c.place}: ${why}`]);
  const same = (a: readonly string[], b: readonly string[]) =>
    a.map(spelling).join(" ") === b.map(spelling).join(" ");
  // `rell` and `omn` are of the manuscripts that have the words: not of one that
  // another note names as leaving them out (Judg 18:3)
  const gone = (c: Cite) =>
    unnamed(c.siglum) &&
    cs.some(
      (p) =>
        p.edition === c.edition &&
        !unnamed(p.siglum) &&
        p.seq?.length === 0 &&
        p.s <= c.s &&
        c.e <= p.e
    );
  for (const c of cs.filter((c) => !gone(c)).sort((a, b) => a.s - b.s || b.e - a.e)) {
    if (c.seq === null) {
      tell(c, c.why);
      continue;
    }
    const clashes = placed.filter((p) => c.s <= p.e && p.s <= c.e);
    if (clashes.length === 0) {
      placed.push(c);
      continue;
    }
    // an agreeing citation inside a changed one says nothing new
    if (same(c.seq, ours.slice(c.s - 1, c.e))) continue;
    // a note inside another that says the same of its words is no clash
    const clash = clashes[0];
    const inner = ours.slice(clash.s - 1, c.s - 1).concat(c.seq, ours.slice(c.e, clash.e));
    if (clashes.length === 1 && c.s >= clash.s && c.e <= clash.e && same(inner, clash.seq!))
      continue;
    // where the editions differ, PREFER's word stands
    if (prefer && clashes.every((p) => p.edition !== c.edition)) {
      if (c.edition !== prefer) continue;
      placed = [...placed.filter((p) => !clashes.includes(p)), c];
      continue;
    }
    tell(c, "two readings of one place");
    for (const p of clashes) tell(p, "two readings of one place");
  }
  const text: string[] = [];
  let i = 1;
  // (words put in before a word stand before what that word is read as)
  for (const c of placed.sort((a, b) => a.s - b.s || a.e - b.e)) {
    text.push(...ours.slice(i - 1, c.s - 1), ...c.seq!);
    i = c.e + 1;
  }
  text.push(...ours.slice(i - 1));
  return {
    changes: changesOf(ours, 1, text),
    unclear,
    spoken: cs.filter((c) => c.seq !== null).map((c) => [c.lo, c.hi] as const),
  };
}

/** The key a unit's text is grouped by: `spelling`, and ω as ο, αι as ε (the minuscules' spellings of one word, Ιεζωνιας and Ιεζονιας). */
const keyOf = (
  v: ReadonlyMap<number, string>,
  lo: number,
  hi: number,
  ours: readonly string[]
): string =>
  textOf(v, lo, hi, ours)
    .map((w) => spelling(w).replaceAll("ω", "ο").replaceAll("αι", "ε"))
    .join(" ");

/** Our words in slots LO..HI. */
const oursIn = (ours: readonly string[], lo: number, hi: number): string[] =>
  ours.slice(Math.ceil((lo + 1) / 2) - 1, Math.floor((hi + 1) / 2));

/** The text of slots LO..HI under V. */
const textOf = (
  v: ReadonlyMap<number, string>,
  lo: number,
  hi: number,
  ours: readonly string[]
): string[] => {
  const out: string[] = [];
  for (let k = lo; k <= hi; k++) {
    const c = v.get(k);
    if (k % 2 === 1) {
      if (c !== "-") out.push(ours[(k + 1) / 2 - 1]);
    } else if (c) out.push(...c.split(" "));
  }
  return out;
};

const overlaps = (
  a: readonly [number, number] | readonly [number, number, string],
  lo: number,
  hi: number
) => a[0] <= hi && a[1] >= lo;

export interface Unit {
  readonly book: string;
  readonly verse: string;
  readonly lo: number;
  readonly hi: number;
  readonly adopted: ReadonlyMap<number, string> | null;
  /** By gap, the word put in there ahead of the next one (`pr και`): a closing point stays before it. */
  readonly leads: ReadonlyMap<number, string>;
  readonly result: string;
  readonly why: string;
  readonly reading: string;
  readonly ours: string;
  readonly support: string;
  readonly withB: string;
  readonly others: string;
  readonly unclear: string;
  readonly apparatus: string;
}

/** How many words CHANGES put in, less those they leave out. */
const lengthened = (changes: ReadonlyMap<number, string>): number =>
  [...changes].reduce(
    (n, [slot, words]) => n + (words === "-" ? 0 : words.split(" ").length) - (slot % 2),
    0
  );

/**
 * The variant units of one verse and the group's reading in each. EXTANT:
 * whether Brooke–McLean collates a manuscript here (where it does and is
 * silent, the manuscript reads B: the edition is a full collation of its
 * manuscripts; where the edition's own text is not ours, CITED has its words
 * for them). Holmes–Parsons' silence says nothing (its text is the Sixtine),
 * so it speaks only where it cites a manuscript.
 */
export function decide(
  book: string,
  verse: string,
  words: readonly GreekWord[],
  cited: readonly Cite[],
  extant: (ms: string) => boolean,
  reads: readonly Read[] = []
): Unit[] {
  const ours = words.map((w) => w.word);
  const slotsOf = (r: Read): readonly [from: number, to: number] => {
    const { first, last } = firstLast(r.words);
    // (`3.1` names the gap after word 3, where the group puts words in)
    const slot = (n: number) => (Number.isInteger(n) ? wordSlot(n) : 2 * Math.floor(n));
    // (words put in after the verse's last word have no word to name but it)
    return [slot(first), slot(last) + (last === ours.length ? 1 : 0)];
  };
  const touches = (r: Read, lo: number, hi: number): boolean => {
    const [from, to] = slotsOf(r);
    return from <= hi && lo <= to;
  };
  // `rell` is not of a manuscript that another note names for a wider stretch
  // (2 Kgdms 23:18), but it is of one that only moves words past these (18:11)
  const all = cited.filter(
    (c) =>
      !unnamed(c.siglum) ||
      !cited.some(
        (p) =>
          p.ms === c.ms &&
          p.edition === c.edition &&
          !unnamed(p.siglum) &&
          !p.moved &&
          p.seq !== null &&
          p.s <= c.s &&
          c.e <= p.e &&
          p.e - p.s > c.e - c.s
      )
  );
  const read = new Map<string, Witnessed>();
  for (const ms of groupOf(book).mss) {
    const bm = all.filter((c) => c.ms === ms && c.edition === "brooke-mclean");
    const hp = all.filter((c) => c.ms === ms && c.edition === "holmes-parsons");
    if (bm.length > 0 || extant(ms)) {
      read.set(`${ms} brooke-mclean`, witnessed(ours, bm));
      read.set(
        `${ms} printed`,
        witnessed(
          ours,
          bm.map((c) => ({ ...c, seq: c.printed }))
        )
      );
    }
    if (hp.length > 0) read.set(`${ms} holmes-parsons`, witnessed(ours, hp));
    if (hp.length > 0 && (bm.length > 0 || extant(ms))) {
      read.set(`${ms} bm-first`, witnessed(ours, [...bm, ...hp], "brooke-mclean"));
      read.set(`${ms} hp-first`, witnessed(ours, [...bm, ...hp], "holmes-parsons"));
    }
  }
  // units: runs of changed slots (a word's slot and the gap after it; words
  // left out one after another), overlapping runs joined; and unclear places
  const spans: [number, number][] = [];
  for (const w of read.values()) {
    for (const k of w.changes.keys()) spans.push([k, k]);
    for (const u of w.unclear) spans.push([Math.max(u[0], 1), Math.min(u[1], 2 * ours.length - 1)]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const units: [number, number][] = [];
  for (const sp of spans) {
    const last = units.at(-1);
    // (k and k+1 are neighbors; so are two words, k and k+2, with nothing put between)
    if (last && sp[0] <= last[1] + (sp[0] % 2 === 1 && last[1] % 2 === 1 ? 2 : 1))
      last[1] = Math.max(last[1], sp[1]);
    else units.push([...sp]);
  }
  for (const r of reads)
    if (!units.some(([lo, hi]) => touches(r, lo, hi)))
      throw new Error(`${book} ${verse} ${r.words}: a decision to read ${r.reading}, but no unit`);
  return units.map(([lo, hi]) => {
    // each manuscript's own words, and those it is counted for: a variant printed
    // inside a reading is of a witness of that reading
    const own = new Map<string, ReadonlyMap<number, string>>();
    const vectors = new Map<string, ReadonlyMap<number, string>>();
    const alt = new Map<string, ReadonlyMap<number, string>>();
    const unclear: string[] = [];
    const disagree: string[] = [];
    // the text each manuscript Brooke–McLean collates has there (null: unclear)
    const collated = new Map<string, string | null>();
    for (const ms of groupOf(book).mss) {
      const state = (ed: string): ReadonlyMap<number, string> | string | null => {
        const w = read.get(`${ms} ${ed}`);
        if (!w) return null;
        const bad = w.unclear.find((u) => overlaps(u, lo, hi));
        if (bad) return bad[2];
        if (ed === "holmes-parsons" && !w.spoken.some((s) => overlaps(s, lo, hi))) return null;
        return w.changes;
      };
      const bm = state("brooke-mclean");
      const hp = state("holmes-parsons");
      if (typeof bm === "string") collated.set(ms, null);
      if (bm === null || typeof bm === "string") {
        if (hp !== null && typeof hp !== "string") {
          own.set(ms, hp);
          vectors.set(ms, hp);
        } else if (typeof bm === "string" || typeof hp === "string")
          unclear.push(`${ms}: ${typeof bm === "string" ? bm : hp}`);
        continue;
      }
      own.set(ms, bm);
      const printed = state("printed");
      const of = (v: ReadonlyMap<number, string>) => keyOf(v, lo, hi, ours);
      // (its own words count where they are more or fewer in the verse than those printed
      // and the printed leave ours here: 2 Kgdms 24:17)
      const counted =
        printed === null ||
        typeof printed === "string" ||
        (of(printed) === of(new Map()) && lengthened(bm) !== lengthened(printed))
          ? bm
          : printed;
      vectors.set(ms, counted);
      collated.set(ms, keyOf(counted, lo, hi, ours));
      if (hp === null || typeof hp === "string") continue;
      // where Holmes–Parsons adds to Brooke–McLean or contradicts it here
      const text = (v: ReadonlyMap<number, string>) => keyOf(v, lo, hi, ours);
      const bmFirst = read.get(`${ms} bm-first`)!;
      const hpFirst = read.get(`${ms} hp-first`)!;
      if (
        bmFirst.unclear.some((u) => overlaps(u, lo, hi)) ||
        text(bmFirst.changes) !== text(bm) ||
        text(hpFirst.changes) !== text(bm)
      ) {
        disagree.push(ms);
        alt.set(ms, hpFirst.changes);
      }
    }
    const bKey = keyOf(new Map(), lo, hi, ours);
    const verdict = (vs: ReadonlyMap<string, ReadonlyMap<number, string>>) => {
      const groups = new Map<string, string[]>();
      for (const [ms, v] of vs) {
        const k = keyOf(v, lo, hi, ours);
        groups.set(k, [...(groups.get(k) ?? []), ms]);
      }
      const ranked = [...groups].sort((a, b) => b[1].length - a[1].length);
      const [top, next] = ranked;
      return { groups, top, tie: !!top && !!next && next[1].length === top[1].length };
    };
    const { groups, top, tie } = verdict(vectors);
    const other = alt.size > 0 ? verdict(new Map([...vectors, ...alt])) : null;
    const mine = oursIn(ours, lo, hi);
    const variant = [...groups]
      .filter(([k]) => k !== bKey)
      .sort((a, b) => b[1].length - a[1].length)[0];
    const show = variant ?? top;
    // the group's words and spelling: those most of its manuscripts have, or, of
    // several as common, the ones the edition prints as the reading
    const wordsOf = (ms: string, by: (w: string) => string, of: typeof own = own) =>
      textOf(of.get(ms)!, lo, hi, ours).map(by).join(" ");
    const common = (ms: string) =>
      show[1].filter((m) => wordsOf(m, spelling) === wordsOf(ms, spelling)).length;
    const asPrinted = (ms: string) => Number(wordsOf(ms, bare) === wordsOf(ms, bare, vectors));
    const pick = show
      ? [...show[1]].sort((a, b) => common(b) - common(a) || asPrinted(b) - asPrinted(a))[0]
      : undefined;
    const rep = pick ? own.get(pick) : undefined;
    const reading = rep ? textOf(rep, lo, hi, ours).join(" ") : "";
    // in each gap, the word the reading puts in ahead of a lemma (`pr και`)
    const leadsOf = (ms: string | undefined): ReadonlyMap<number, string> =>
      new Map(
        all
          .filter((c) => c.ms === ms && c.seq !== null && c.lead && c.lo >= lo && c.lo <= hi)
          .map((c) => [c.lo, c.lead])
      );
    const others = [
      ...[...groups].filter(([k]) => k !== bKey && k !== show?.[0]).map(([, ms]) => ms),
      // (a witness of the reading with words of its own in it)
      ...(show?.[1] ?? [])
        .filter((m) => keyOf(own.get(m)!, lo, hi, ours) !== keyOf(rep!, lo, hi, ours))
        .map((m) => [m]),
    ]
      .map(
        (ms) => `${ms.join(" ")}: ${textOf(own.get(ms[0])!, lo, hi, ours).join(" ") || "(nothing)"}`
      )
      .join("; ");
    const apparatus = [
      ...new Set(
        all
          .filter((c) => c.lo <= hi && c.hi >= lo)
          .map((c) => `${c.edition} ${c.place} ${c.siglum}`)
      ),
    ].join("; ");
    // (βηρσαβεαι is Βηρσάβεε again: αι as ε makes a double letter `spelling` has not seen)
    const single = (k: string): string => k.replaceAll("εε", "ε");
    // what a verdict comes to: the reading adopted (its key), or why none is
    const outcome = (v: ReturnType<typeof verdict>): [string | null, string] =>
      !v.top
        ? [null, "no manuscript of the group can be read here"]
        : v.tie
          ? [null, "the group is divided evenly"]
          : v.top[0] === bKey
            ? [
                null,
                [...v.groups.keys()].some((k) => k !== bKey)
                  ? "most of the group reads B"
                  : "spelling only",
              ]
            : single(v.top[0]) === single(bKey)
              ? [null, "spelling only"]
              : v.top[1].length < 2
                ? [null, "fewer than two manuscripts agree"]
                : [v.top[0], ""];
    const [chosen, because] = outcome({ groups, top, tie });
    // every manuscript Brooke–McLean can be read for has it: Holmes–Parsons, which
    // notes them in part, does not hold it back (#455)
    const agreed =
      chosen !== null && collated.size > 1 && [...collated.values()].every((k) => k === chosen);
    const differ = !agreed && other !== null && outcome(other)[0] !== chosen;
    const result = chosen !== null && !differ ? "adopted" : "not applied";
    const why = differ
      ? `the two editions disagree on ${disagree.join(" ")}`
      : agreed && other !== null && outcome(other)[0] !== chosen
        ? `the editions differ on ${disagree.join(" ")}; Brooke–McLean's agreed reading stands`
        : chosen !== null && disagree.length > 0
          ? `the editions differ on ${disagree.join(" ")}, but not in the outcome`
          : because;
    const unit = {
      book,
      verse,
      lo,
      hi,
      adopted: result === "adopted" ? (rep ?? null) : null,
      leads: leadsOf(pick),
      result,
      why,
      reading: reading || "(nothing)",
      ours: mine.join(" ") || "(between words)",
      support: show ? show[1].join(" ") : "",
      withB: groups.get(bKey)?.join(" ") ?? "",
      others,
      unclear: unclear.join("; "),
      apparatus,
    };
    const [read1, ...more] = reads.filter((r) => touches(r, lo, hi));
    if (!read1) return unit;
    const decided = `${because || why}; decided in text/decisions.tsv`;
    if (read1.reading === "B")
      return { ...unit, adopted: null, result: "not applied", why: decided };
    // (Holmes–Parsons' where Brooke–McLean's note could not be put on our words, and
    // left the manuscript with B's: Judg 7:1)
    const printed = own.get(read1.reading);
    const whole =
      printed && keyOf(printed, lo, hi, ours) === bKey
        ? (alt.get(read1.reading) ?? printed)
        : printed;
    if (!whole) throw new Error(`${book} ${verse} ${read1.words}: no reading of ${read1.reading}`);
    // (the words of a further row, and the gap after them, as its own manuscript has
    // them: Judg 1:14, where 54 has a slip in the last two)
    const also = more.filter((r) => r.reading !== read1.reading);
    const mix = <T>(first: ReadonlyMap<number, T>, of: (ms: string) => ReadonlyMap<number, T>) =>
      also.reduce((v, r) => {
        const [from, to] = slotsOf(r);
        const inside = ([k]: readonly [number, T]) =>
          k >= from && k <= (to % 2 === 1 ? to + 1 : to);
        return new Map([...[...v].filter((c) => !inside(c)), ...[...of(r.reading)].filter(inside)]);
      }, first);
    // (words left out side by side have what stands for them in one place, after the last)
    for (const r of also) {
      const [from, to] = slotsOf(r);
      const run = (a: number, b: number) => whole.get(a) === "-" && whole.get(b) === "-";
      if (run(from - 2, from) || run(to, to + 2))
        throw new Error(
          `${book} ${verse} ${r.words}: cuts a run of words ${read1.reading} replaces`
        );
    }
    const theirs = mix(whole, (ms) => {
      const v = ms === "B" ? new Map<number, string>() : own.get(ms);
      if (!v) throw new Error(`${book} ${verse}: no reading of ${ms}`);
      return v;
    });
    const key = keyOf(theirs, lo, hi, ours);
    const like = [
      ...new Set([
        ...(theirs === printed ? [] : [read1.reading]),
        ...also.map((r) => r.reading).filter((ms) => ms !== "B"),
        ...[...own].filter(([, v]) => keyOf(v, lo, hi, ours) === key).map(([ms]) => ms),
      ]),
    ];
    return {
      ...unit,
      adopted: key === bKey ? null : theirs,
      leads: mix(leadsOf(read1.reading), leadsOf),
      result: key === bKey ? "not applied" : "adopted",
      why: decided,
      reading: textOf(theirs, lo, hi, ours).join(" ") || "(nothing)",
      support: like.join(" "),
      others: [...own]
        .filter(([ms]) => !like.includes(ms))
        .map(([ms, v]) => `${ms}: ${textOf(v, lo, hi, ours).join(" ") || "(nothing)"}`)
        .join("; "),
    };
  });
}

// ---- Our text and the report ----------------------------------------------------

/**
 * The accented forms decided by hand in data/text/accents.tsv, by the adopted
 * word's bare letters and its place: everywhere (`η`), in one verse
 * (`η 2kgdms.19.42`) or for one word of it (`η 2kgdms.19.42 32.8`); and, by
 * its number (`ο judg.20.9 5`), the form of a word of Swete's that stays.
 */
export type Accents = ReadonlyMap<string, string>;
export const accentKey = (word: string, ref = "", n = ""): string =>
  // (one word's row may spell it otherwise than the apparatus: παιδεία for παιδια)
  [n ? soundKey(word) : bare(word), ref, n].join(" ").trim();
/** The key ACCENTS has for the word at REF and N alone. */
const placeKey = (accents: Accents, w: string, ref: string, n: string): string | undefined =>
  [accentKey(w, ref, n), accentKey(w, ref)].find((k) => accents.has(k));

/** W as `lexical` gives it, with a small letter where only its place in the sentence gave it a capital. */
const small = (w: string, dict: Dictionary): string => {
  const f = uncapital(lexical(w));
  return dict.get(bare(w))?.[2].includes(f) ? f : lexical(w);
};

/** What data/text/decisions.tsv sets for one word of our text, by its place: `2kgdms.11.17#5`, or `...#5.1` for a word put in. */
export interface ByHand {
  /** Its closing point (`point ,`; `point none`: ""). */
  readonly points: ReadonlyMap<string, string>;
  /** Our word, and the reading's that it is put in for (`read αἴρω for ερω`). */
  readonly words: ReadonlyMap<string, readonly [ours: string, theirs: string]>;
}
export const NOTHING_BY_HAND: ByHand = { points: new Map(), words: new Map() };

/**
 * Our spelling of the name W, where W differs from ours only in spelling
 * (#448): that of the verse's own words (VERSE), else the commonest of the
 * book's (BOOK), else the commonest of our text (DICT), but for a spelling our
 * text has too; null if W is no name of ours.
 */
function nameSpeller(
  book: readonly GreekWord[],
  dict: Dictionary
): (w: string, verse: readonly GreekWord[]) => string | null {
  const isName = (w: string): boolean =>
    dict.get(bare(w))?.[2].every((f) => /^\p{Lu}/u.test(f)) ?? false;
  /** The commonest of each key's names. */
  const commonest = (counted: Iterable<readonly [w: string, count: number]>) =>
    new Map(
      [...counted]
        .filter(([w]) => isName(w))
        .sort((a, b) => a[1] - b[1])
        .map(([w]) => [soundKey(w), w] as const)
    );
  const counts = new Map<string, number>();
  for (const w of book.map((x) => lexical(x.word))) counts.set(w, (counts.get(w) ?? 0) + 1);
  const inBook = commonest(counts);
  const anywhere = commonest([...dict.values()].map(([w, n]) => [lexical(w), n]));
  return (w, verse) => {
    if (dict.has(bare(w)) && !isName(w)) return null;
    const here = verse.map((v) => v.word).filter((v) => isName(v) && soundKey(v) === soundKey(w));
    const one = here.find((v) => bare(v) === bare(w)) ?? here[0];
    if (one) return lexical(one);
    return (
      inBook.get(soundKey(w)) ?? (dict.has(bare(w)) ? null : anywhere.get(soundKey(w))) ?? null
    );
  };
}

/** One adopted word's form: decided for its place; our word it repeats; decided for its letters; our spelling of the name it is (NAME); our one accented form of its letters; or as printed. */
function form(
  w: string,
  place: string | undefined,
  deleted: readonly string[],
  dict: Dictionary,
  accents: Accents,
  name: string | null
): [string, "table" | "ours" | "name" | "corpus" | "printed"] {
  if (place) return [accents.get(place)!, "table"];
  const mine =
    deleted.find((d) => bare(d) === bare(w)) ?? deleted.find((d) => spelling(d) === spelling(w));
  if (mine) return [small(mine, dict), "ours"];
  const decided = accents.get(accentKey(w));
  if (decided) return [decided, "table"];
  if (name && bare(name) !== bare(w)) return [name, "name"];
  const known = dict.get(bare(w))?.[2] ?? [];
  return known.length === 1 ? [known[0], "corpus"] : [w, "printed"];
}

/** κύριος: Swete's text has Κύριος where no article stands before it, but κύριέ μου of a man. */
const LORD = /^κυρι(?:οσ|ου|ω|ον|ε)$/u;

/** Words no point follows: they lead the next (articles, relatives, prepositions, conjunctions, οὐ). */
const LEADING =
  /^(?:και|ουδε|αλλα?|οτι|διοτι|οτε|οπωσ|εωσ|ει|εαν|ουκ?|ουχ|ο|η|το|του|τησ|τω|τη|τον|την|οι|αι|τα|των|τοισ|ταισ|τουσ|τασ|οσ|α|ουσ|ασ|οισ|εν|εισ|εκ|εξ|επι?|εφ|απο?|αφ|προσ|δια|υπερ|μετα)$/u;

/** Pronouns no point stands before: they go with the word before them. */
const LEANING = /^(?:μου|μοι|με|σου|σοι|σε|ημων|υμων|αυτ(?:ου|ησ|ων|ω|ον|ην|οισ|ουσ|ασ))$/u;

/** Whether W's capital only opens a sentence or a speech. */
const opening = (w: string, dict: Dictionary): boolean =>
  /^\p{Lu}/u.test(w) && !LORD.test(bare(w)) && /^\p{Ll}/u.test(small(w, dict));

/**
 * What WORD's accent is set for: a stop (its POINT) or an opening (null), or the
 * NEXT word (a word that leads the next stands before no opening: ἐπὶ Σίκιμα,
 * where σίκιμα is also a noun).
 */
const before = (
  word: string,
  point: string,
  next: string | undefined,
  dict: Dictionary
): string | null =>
  !next || point || (opening(next, dict) && !LEADING.test(bare(word))) ? null : next;

/**
 * The form of a word of Swete's that stays, with the POINT and the NEXT word it
 * now has, and SWETES_NEXT the word he prints after it; and what set it: a row
 * of ACCENTS (ROW), its neighbors, or nothing. Set for what follows only where
 * that is of another kind (a stop, an enclitic or another word) than in Swete:
 * his own accent stays where nothing beside it calls for another.
 */
export function keptForm(
  { word, post }: Pick<GreekWord, "word" | "post">,
  point: string,
  next: string | undefined,
  swetesNext: string | undefined,
  row: string | undefined,
  dict: Dictionary
): readonly [form: string, how: "table" | "seat" | ""] {
  const kind = (x: string | null) => (x === null ? "stop" : enclitic(x) ? "enclitic" : "word");
  const now = before(word, point, next, dict);
  const f =
    row !== undefined || kind(now) !== kind(before(word, post, swetesNext, dict))
      ? seat(lexical(row ?? word), now)
      : word;
  return [f, f === word ? "" : row === undefined ? "seat" : "table"];
}

/** The closing point of each of OUT, our text's words at REF, as POINTS sets it (ByHand). */
export function pointsAt(
  ref: string,
  out: readonly { readonly n: string | number; readonly word: string; readonly post: string }[],
  points: ByHand["points"]
): string[] {
  for (const key of points.keys())
    if (key.startsWith(`${ref}#`) && !out.some((o) => `${ref}#${o.n}` === key))
      throw new Error(`${key}: no such word in our text to set a point after`);
  return out.map(({ n, word, post }) => {
    const point = points.get(`${ref}#${n}`);
    if (point === post)
      throw new Error(`${ref}#${n}: ${word} already has ${point ? `the point ${point}` : "none"}`);
    return point ?? post;
  });
}

/** Fails where BYHAND names a verse of BOOK that is not one of REFS. */
export function checkVerses(book: string, byHand: ByHand, refs: ReadonlySet<string>): void {
  const lost = [...byHand.points.keys(), ...byHand.words.keys()].find(
    (k) => k.startsWith(`${book}.`) && !refs.has(k.split("#")[0])
  );
  if (lost) throw new Error(`${lost}: no such verse to set a word of by hand`);
}

export const PROVENANCE_HEADER = "ref\tn\tword\tstatus\tsource\trule\twitness\tapparatus\tform";

/**
 * Our text of one book: the verse table and the provenance rows, with the
 * units' adopted readings applied, and the ASTERISKED words that still stand
 * after them left out. A word of Swete's that stays is set for what now
 * follows it, where that is of another kind than what followed it in Swete,
 * and corrected by ACCENTS; BYHAND is set last (#448).
 */
export function applyUnits(
  book: string,
  words: readonly GreekWord[],
  units: readonly Unit[],
  dict: Dictionary,
  asterisked: Asterisked = new Map(),
  accents: Accents = new Map(),
  byHand: ByHand = NOTHING_BY_HAND
): { verses: string; provenance: string } {
  const byVerse = new Map<string, GreekWord[]>();
  for (const w of words) byVerse.set(w.ref, [...(byVerse.get(w.ref) ?? []), w]);
  const adopted = new Map<string, Unit[]>();
  for (const u of units.filter((u) => u.adopted))
    adopted.set(u.verse, [...(adopted.get(u.verse) ?? []), u]);
  const vlines: string[] = ["chapter\tverse\ttext"];
  const plines: string[] = [PROVENANCE_HEADER];
  checkVerses(book, byHand, new Set(byVerse.keys()));
  const ourName = nameSpeller(words, dict);
  for (const [ref, ws] of byVerse) {
    const cv = ref.split(".").slice(1).join(":");
    const us = adopted.get(cv) ?? [];
    const unitAt = (k: number) => us.find((u) => u.lo <= k && k <= u.hi);
    // passed: its closing point came from a word left out after it
    const out: {
      n: string;
      pre: string;
      word: string;
      post: string;
      passed?: boolean;
      added?: boolean;
      /** Its form is decided for its own place. */
      placed?: boolean;
      /** What settled its form, for the provenance. */
      how: string;
      /** A word of Swete's that stays. */
      ours?: GreekWord;
    }[] = [];
    // each word's provenance: a word of the text has its own once its neighbors are known
    const rows: (readonly (string | number)[] | (typeof out)[number])[] = [];
    let pendingPre = "";
    let pendingCapital = false;
    const prov = (u: Unit | undefined) =>
      u ? [RULE_LUCIANIC, u.support, u.apparatus] : ["", "", ""];
    /** O's row: a word put in, or one of Swete's, with what he prints where it is corrected. */
    const provenanceOf = ({ n, word, how, ours }: (typeof out)[number]): (string | number)[] => {
      if (!ours) {
        const u = unitAt(2 * Number(n.split(".")[0]));
        return [ref, n, word, "added", "lucianic", ...prov(u), how];
      }
      const why = how ? [RULE_BESIDE, "", `swete ${ours.word}`] : ["", "", ""];
      return [ref, n, word, "kept", "swete", ...why, how];
    };
    for (let k = 0; k <= 2 * ws.length; k++) {
      const u = unitAt(k);
      if (k % 2 === 0) {
        const ins = u?.adopted?.get(k);
        if (!ins || !u) continue;
        const deleted = ws
          .filter(
            (w) =>
              u.adopted!.get(wordSlot(w.n)) === "-" &&
              u.lo <= wordSlot(w.n) &&
              wordSlot(w.n) <= u.hi
          )
          .map((w) => w.word);
        const items = ins.split(" ");
        // a sentence's closing point after the word before goes to the last word put in
        // that does not lead the next word (`pr και`); if every one does, it stays
        const prev = out.at(-1);
        const ahead = spelling(items.at(-1) ?? "") === spelling(u.leads.get(k) ?? "-");
        const last = items.length - 1 - (ahead ? 1 : 0);
        const moved =
          prev && k > 0 && last >= 0 && (u.adopted?.get(k - 1) !== "-" || prev.passed)
            ? prev.post
            : "";
        if (prev && moved) {
          prev.post = "";
          prev.passed = false;
        }
        items.forEach((t, j) => {
          const n = `${k / 2}.${j + 1}`; // (after our word k / 2)
          const name = ourName(t, ws);
          const place =
            placeKey(accents, t, ref, n) ??
            (name === null ? undefined : placeKey(accents, name, ref, n));
          const read = byHand.words.get(`${ref}#${n}`);
          if (read && bare(read[1]) !== bare(t))
            throw new Error(`${ref}#${n}: the word put in is ${t}, not ${read[1]}`);
          const [f, how] = read
            ? [read[0], `for ${read[1]}`]
            : form(t, place, deleted, dict, accents, name);
          out.push({
            n,
            pre: j === 0 ? pendingPre : "",
            word: pendingCapital && !place && !read ? capital(f) : f,
            post: j === last ? moved : "",
            added: true,
            placed: place !== undefined,
            how,
          });
          pendingPre = "";
          pendingCapital = false;
          rows.push(out.at(-1)!);
        });
        continue;
      }
      const w = ws[(k + 1) / 2 - 1];
      const changed = u?.adopted?.get(k) === "-";
      const marked = asterisked.get(`${ref}#${w.n}`);
      if (changed || marked) {
        // its punctuation passes to the word before (closing) or after (opening)
        const prev = out.at(-1);
        // (after a καί, whose point goes back before it, the last left out: 4 Kgdms 10:21)
        if (w.post && prev && (!prev.post || (prev.passed && bare(prev.word) === "και"))) {
          prev.post = w.post;
          prev.passed = true;
        }
        pendingPre += w.pre;
        pendingCapital ||= opening(w.word, dict);
        const why =
          changed || !marked ? prov(u) : [RULE_ASTERISK, marked.witness, marked.apparatus];
        rows.push([ref, w.n, w.word, "omitted", "swete", ...why, ""]);
        continue;
      }
      const n = String(w.n);
      const corrected = accents.get(accentKey(w.word, ref, n));
      out.push({
        n,
        pre: pendingPre + w.pre,
        word: corrected ?? w.word,
        post: w.post,
        how: corrected ? "table" : "",
        ours: w,
      });
      pendingPre = "";
      pendingCapital = false;
      rows.push(out.at(-1)!);
    }
    // a point moved onto a word that leads the next goes back before it (`βασιλέως, καὶ
    // ἑξακόσιοι`); it is dropped before a pronoun (`κυρίου μου`), after a word that opens a speech, and
    // after a word of ours but καί
    for (let i = out.length - 2; i >= 0; i--) {
      const [o, back] = [out[i], out[i - 1]];
      if (!o.post || !(o.added || o.passed)) continue;
      if (LEANING.test(bare(out[i + 1].word))) o.post = "";
      if (!LEADING.test(bare(o.word)) && !ELIDED.test(o.word)) continue;
      const goesBack = bare(o.word) === "και" || (o.added && !opening(o.word, dict));
      if (goesBack && back && !back.post) {
        back.post = o.post;
        back.passed = true;
      }
      o.post = "";
    }
    for (const key of byHand.words.keys())
      if (key.startsWith(`${ref}#`) && !out.some((o) => o.added && `${ref}#${o.n}` === key))
        throw new Error(`${key}: no such word put in`);
    pointsAt(ref, out, byHand.points).forEach((point, i) => {
      out[i].post = point;
    });
    out.forEach((o, i) => {
      const next = out[i + 1];
      if (o.ours) {
        const row = o.how === "table" ? o.word : undefined;
        [o.word, o.how] = keptForm(o.ours, o.post, next?.word, ws[o.ours.n]?.word, row, dict);
        return;
      }
      if (
        !o.placed &&
        LORD.test(bare(o.word)) &&
        !/^(?:ο|του|τω|τον)$/u.test(bare(out[i - 1]?.word ?? "")) &&
        !/^(?:μου|ημων)$/u.test(bare(next?.word ?? ""))
      )
        o.word = capital(o.word);
      o.word = seat(o.word, before(o.word, o.post, next?.word, dict));
    });
    for (const r of rows) plines.push(("how" in r ? provenanceOf(r) : r).join("\t"));
    vlines.push([...cv.split(":"), out.map((o) => o.pre + o.word + o.post).join(" ")].join("\t"));
  }
  return {
    verses: vlines.map((l) => l + "\n").join(""),
    provenance: plines.map((l) => l + "\n").join(""),
  };
}

export const REPORT_HEADER = [
  "book",
  "ref",
  "ours",
  "reading",
  "result",
  "why",
  "for",
  "with_b",
  "others",
  "unclear",
  "apparatus",
] as const;

/** Every Lucianic candidate in the revised stretches of BOOKS, decided, with our text of each book. */
export function lucianicOutputs(
  greek: (path: string) => string,
  books: readonly { id: string; stem: string }[],
  stretches: readonly Stretch[],
  dict: Dictionary,
  source: {
    bm: (stem: string) => readonly ApparatusRow[];
    hp: (stem: string) => readonly ApparatusRow[];
    leaves: (book: string) => ReadonlyMap<number, BmLeafFacts>;
    /** Where Brooke–McLean's own text of the book has other words than ours. */
    text?: (book: string) => readonly Dagger[];
  },
  reportPath: string = LUCIANIC_REPORT,
  asterisked: Asterisked = new Map(),
  reads: readonly Read[] = [],
  accents: Accents = new Map(),
  byHand: ByHand = NOTHING_BY_HAND
): [string, string][] {
  const report: string[] = [REPORT_HEADER.join("\t")];
  const files: [string, string][] = [];
  for (const { id, stem } of books) {
    const words = greek(`data/greek/${stem}.tsv`)
      .split("\n")
      .slice(1)
      .filter((l) => l !== "")
      .map((l) => {
        const [ref = "", n = "", pre = "", word = "", post = ""] = splitTab(l);
        return { ref, n: Number(n), pre, word, post };
      });
    const verses = new Map<string, GreekWord[]>();
    for (const w of words) {
      const cv = w.ref.split(".").slice(1).join(":");
      verses.set(cv, [...(verses.get(cv) ?? []), w]);
    }
    const leaves = source.leaves(id);
    const bmRows = source.bm(stem);
    const text = source.text?.(id);
    const bm = cites("brooke-mclean", id, bmRows, verses, stretches, dict, leaves, text);
    const hp = cites("holmes-parsons", id, source.hp(stem), verses, stretches, dict);
    const all = [...bm.cites, ...hp.cites];
    const collated = collates(bmRows, leaves, bm.lacking);
    const units: Unit[] = [];
    const decided = reads.filter((r) => r.book === id);
    const lost = decided.find((r) => !all.some((c) => c.verse === r.ref));
    if (lost) throw new Error(`${id} ${lost.ref}: a decision to read ${lost.reading}, but no unit`);
    for (const [cv, ws] of verses) {
      const here = all.filter((c) => c.verse === cv);
      if (here.length === 0) continue;
      const extant = (ms: string) => collated(cv, ms);
      const mine = decided.filter((r) => r.ref === cv);
      units.push(...decide(id, cv, ws, here, extant, mine));
    }
    files.push(
      ...Object.entries(applyUnits(id, words, units, dict, asterisked, accents, byHand)).map(
        ([k, text]) =>
          [`data/text/${stem}${k === "verses" ? "" : ".words"}.tsv`, text] as [string, string]
      )
    );
    for (const u of units)
      report.push(
        [
          id,
          u.verse,
          u.ours,
          u.reading,
          u.result,
          u.why,
          u.support,
          u.withB,
          u.others,
          u.unclear,
          u.apparatus,
        ].join("\t")
      );
    // the rows that cannot be put on our words: one line a note
    const seen = new Set<string>();
    for (const [ed, rs] of [
      ["brooke-mclean", bm.unplaced],
      ["holmes-parsons", hp.unplaced],
    ] as const)
      for (const r of rs) {
        const k = `${ed} ${r.leaf}:${r.line}:${r.note} ${r.op} ${r.reading}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const who = rs
          .filter((x) => `${ed} ${x.leaf}:${x.line}:${x.note} ${x.op} ${x.reading}` === k)
          .map((x) => x.witness);
        report.push(
          [
            id,
            r.common || r.ref,
            r.lemma,
            `${r.op ? r.op + " " : ""}${r.reading}`.trim() || "(nothing)",
            "not applied",
            `cannot be put on our words (${r.status}${r.kind ? `, ${r.kind}` : ""})`,
            [...new Set(who)].join(" "),
            "",
            "",
            "",
            `${ed} ${r.leaf}:${r.line}:${r.note}`,
          ].join("\t")
        );
      }
  }
  return [...files, [reportPath, report.map((l) => l.replaceAll("\n", " ") + "\n").join("")]];
}

/**
 * What is wrong with the accents of the adopted words in PROVENANCE (each
 * book's word table), a line each: a word our text does not settle and
 * ACCENTS lacks, one without an accent that is not an enclitic, a proclitic
 * or elided, and a row of ACCENTS that no word uses (one for a word of
 * Swete's that is left out, or that the row does not change, included).
 */
export function unsettled(provenance: readonly string[], accents: Accents): string[] {
  const settled = provenance.flatMap((t) =>
    t
      .split("\n")
      .slice(1)
      .map(splitTab)
      .map(([ref, n, word, , , rule, , , how]) => ({
        ref,
        n,
        word,
        // (rule 2's own books have no such column: they only correct words of Swete's)
        how:
          how ??
          (rule !== RULE_BESIDE ? "" : accents.has(accentKey(word, ref, n)) ? "table" : "seat"),
      }))
      .filter((w) => w.how)
  );
  const used = new Set(
    settled
      .filter((w) => w.how === "table")
      .map((w) => placeKey(accents, w.word, w.ref, w.n) ?? accentKey(w.word))
  );
  return [
    ...settled
      .filter((w) => w.how === "printed")
      .map((w) => `${w.word} (${w.ref} ${w.n}): our text does not settle its accent; add its form`),
    ...settled
      .filter(
        (w) =>
          w.how !== "printed" &&
          !accented(w.word) &&
          !ENCLITIC.test(bare(w.word)) &&
          !PROCLITIC.test(bare(w.word)) &&
          !ELIDED.test(w.word)
      )
      .map((w) => `${w.word} (${w.ref} ${w.n}): no accent; add its form`),
    ...[...accents.keys()]
      .filter((k) => !used.has(k))
      .map((k) => `${accents.get(k)} (${k}): no word takes this row; take it out`),
  ];
}

/** The books rule 4 reads, by report: Kingdoms and Judges, where both editions' witness data are. */
export const KINGDOMS = ["1kgdms", "2kgdms", "3kgdms", "4kgdms"] as const;
export const LUCIANIC_JUDGES_REPORT = "data/reports/lucianic-judges.tsv";
const RULE_4_BOOKS: readonly { books: readonly string[]; report: string }[] = [
  { books: KINGDOMS, report: LUCIANIC_REPORT },
  { books: ["judg"], report: LUCIANIC_JUDGES_REPORT },
];

/** The `dictionary` of our whole Old Testament, from GREEK: a data/greek table's text by its path. */
export const ourForms = (greek: (path: string) => string): Dictionary =>
  dictionary(
    readBooks()
      .filter((b) => bookField(b, "testament") === "OT")
      .flatMap((b) =>
        greek(`data/greek/${bookFileStem(b)}.tsv`)
          .split("\n")
          .slice(1)
          .filter((l) => l !== "")
          .map((l) => splitTab(l)[3] ?? "")
      )
  );

/** Every [path, text] of rule 4, from GREEK: a data/greek table's text by its path; DICT: its `ourForms`, which accent an adopted word; ASTERISKED: the words rule 2 leaves out; READS: the places decided by hand. */
export function lucianicBuildOutputs(
  greek: (path: string) => string,
  dict: Dictionary,
  asterisked: Asterisked = new Map(),
  reads: readonly Read[] = [],
  accents: Accents = new Map(),
  byHand: ByHand = NOTHING_BY_HAND
): [string, string][] {
  const stretches = readRevised();
  const all = readBooks()
    .filter((b) => bookField(b, "testament") === "OT")
    .map((b) => ({ id: bookField(b, "id"), stem: bookFileStem(b) }));
  return RULE_4_BOOKS.flatMap(({ books, report }) =>
    lucianicOutputs(
      greek,
      all.filter((b) => books.includes(b.id) && stretches.some((s) => s.book === b.id)),
      stretches,
      dict,
      {
        bm: (stem) => readApparatusRows(`${BM_ROWS}/${stem}.tsv`),
        hp: (stem) => readApparatusRows(`${HP_ROWS}/${stem}.tsv`),
        leaves: (book) => bmLeafFacts(book),
        text: (book) => readBmText(book).daggers,
      },
      report,
      asterisked,
      reads,
      accents,
      byHand
    )
  );
}
