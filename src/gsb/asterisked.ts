// The words of our text that stand under Origen's asterisk in a Greek
// manuscript (#222 rule 2), from Swete's apparatus and Holmes–Parsons' notes:
// data/reports/asterisked.tsv and its counts, written by `make gsb`
// (./build.ts). A row's `kind` is not trusted: the words the print puts under
// the sign are lined up with ours. A span is `clear` where they are our words
// and the print says which they are, else `unclear` with the reason. What rule
// 2 does with a span is in ./our-text.ts, and the rules are in data/README.md.

import { lcsOps } from "./core.js";
import { GREEK_FATHERS, sameVerse, sixtineRefs } from "./holmes-parsons.js";
import { baseLetters } from "./swete.js";
import { manuscript } from "./swete-apparatus.js";
import { type ApparatusRow, firstHand, wordSpan } from "./witnesses.js";

export type Source = "swete" | "holmes-parsons";
type Sign = "※" | "÷";
type Rows = Readonly<Record<Source, readonly ApparatusRow[]>>;

/** An apparatus entry's place: `leaf:line:note`. */
const place = (r: ApparatusRow): string => `${r.leaf}:${r.line}:${r.note}`;

// ---- What the print says of the sign -------------------------------------------

/**
 * How far the sign reaches in a reading, from the row's marks: over the
 * `whole` of it; over the words named (`part`), or from them to other words
 * (TO); `from` a word on, its end not said ("" the reading's first word); up
 * `to` a word; `after` a word; or over all `but` some words.
 */
export interface Reach {
  readonly kind: "whole" | "part" | "from" | "to" | "after" | "but";
  readonly words: string;
  readonly to?: string;
}

const GREEK = "(?:(?=[\\p{Script=Greek}])[\\p{L}\\p{M}]+[’'᾿᾽.]*)";
/** A run of Greek words, as the marks quote them (`τ. οικ.`, `και — ταφωσιν`). */
const RUN = `${GREEK}(?:(?:[,·]?\\s+|\\s*—\\s*)${GREEK})*`;

/** The stretches SIGN covers by a row's MARKS; none where the witness has no such sign. */
export function reach(marks: string, sign: Sign): Reach[] {
  const m = marks
    .replaceAll(/asterisc\p{L}*/gu, "※")
    .replaceAll(/[∸⨪]/gu, "÷")
    .replaceAll(/\((?:om|deest) [※÷]\)|sine (?:signo finali|※)|post \S+ (?=sub ※)/gu, "")
    .replaceAll(/ambiguous: [^;]*neither ※ nor ÷/gu, "");
  if (!m.includes(sign)) return [];
  // The first pattern that matches gives the reach.
  const rules: readonly (readonly [Reach["kind"], string])[] = [
    ["but", `omn\\p{L}*\\.?,? nisi (${RUN}|quæ) .*?sub ${sign}`],
    ["after", `omnibus post (${RUN}) sub ${sign}`],
    ["to", `${sign} usque ad (${RUN})`],
    ["part", `cum (${RUN}) &c\\. ad (${RUN}) inclus\\.? sub ${sign}`],
    ["part", `(?:only|the ${sign} on)(?: the first)? (${RUN}) (?:stands? under|only)`],
    ["part", `(${RUN}) (?:alone(?: stands?)?|only)(?: under|;|$)`],
    ["part", `the sign (?:covers|belongs to) (${RUN})`],
    ["part", `interpon\\p{L}+ (${RUN}) cum ${sign}`],
    ["part", `cum ${sign} signat (${RUN})`],
    ["from", `${sign} \\(from (${RUN})\\)`],
    ["from", `${sign} (?:ante|before) (${RUN})`],
    ["from", `(?:sign|${sign}) (?:stands|standing) before (?:the first )?(${RUN})`],
    ["from", `(${RUN}) (?:et seq\\.|&c\\.) (?:marg\\. )?sub ${sign}`],
    ["part", `${sign} (${RUN})\\s?[:∶]`],
    ["part", `sub ${sign} (?:adscript\\. |al\\. )?(${RUN})`],
    [
      "part",
      `(${RUN}) (?:in |(?:adscr(?:ipt)?|addit)\\. )?(?:in )?(?:marg\\. )?\\(?(?:sub|under) (?:${sign}|asterisk)`,
    ],
    ["part", `marg\\. addit\\. (${RUN})`],
    ["from", `${sign} (${RUN})`],
    [
      "from",
      `()(?:${sign} (?:\\(sic\\) )?(?:pr(?:æ|ae)\\p{L}+|apposit\\p{L}+|supra|notatur|in marg|ad latus)|(?:pr(?:æ|ae)\\p{L}+|ponit|habent|signum|cum|margo|pr) ${sign}(?! (?:sign|not))|marg\\. ${sign}|sign ${sign})`,
    ],
  ];
  for (const [kind, re] of rules) {
    const f = new RegExp(re, "u").exec(m);
    if (!f) continue;
    // (`cum καθημ. et του βασιλ. sub ※`: two stretches)
    const both = kind === "part" && new RegExp(`cum (${RUN}) et ${RUN} sub ${sign}`, "u").exec(m);
    return [
      ...(both ? [{ kind, words: both[1] }] : []),
      { kind, words: f[1], ...(f[2] ? { to: f[2] } : {}) },
    ];
  }
  return [{ kind: "whole", words: "" }];
}

// ---- Words ---------------------------------------------------------------------

/**
 * A word folded: no accents, breathings or punctuation, lower case, ει as ι,
 * ν before a velar as γ, λημψ- as ληψ-, no movable ν.
 */
const key = (w: string): string =>
  baseLetters(w)
    .replace(/[^\p{L}]/gu, "")
    .replaceAll("ει", "ι")
    .replaceAll("μψ", "ψ")
    .replace(/ν(?=[γκξχ])/gu, "γ")
    .replace(/(?<=[ει])ν$/u, "");

/** The printed words of S folded (`key`): `$` ends one cut off (`θυσιας.`), `~` begins a nomen sacrum (`κ̅υ̅`). */
const tokens = (s: string): string[] =>
  s
    .replaceAll("|", "")
    .replaceAll("ϗ", "και")
    .replace(/(?<!\p{L})εμμεσω(?!\p{L})/gu, "εν μεσω")
    .split(/[\s—…]+|\.{2,}/u)
    .flatMap((w) =>
      /^(?:[Δδ][ιὶ]α|[Ἱἱι]να|[Ἀἀα]να)(?=το[ῦυ]το|τ[ίὶι]$|μ[έε]σον)/u.test(w)
        ? w.replace(/^.{3}/u, "$& ").split(" ")
        : [w]
    )
    .filter((w) => /\p{Script=Greek}/u.test(w))
    .map((w) => {
      const k = key(w);
      return w.includes("\u0305") ? `~${k}` : /\.$/u.test(w) ? `${k}$` : k;
    })
    .filter((w) => /\p{L}/u.test(w));

/** Whether two words are the same, either of them perhaps cut off or a nomen sacrum. */
const same = (a: string, b: string): boolean => {
  if (b.startsWith("~") || (b.endsWith("$") && !a.startsWith("~"))) return a === b || same2(b, a);
  return a === b || same2(a, b);
};
const same2 = (a: string, b: string): boolean =>
  a.startsWith("~")
    ? b.startsWith(a[1]) && b.endsWith(a.slice(-1))
    : a.endsWith("$") && b.startsWith(a.slice(0, -1));

/** Where NEEDLE stands in HAY, in a row: every first place. */
const places = (needle: readonly string[], hay: readonly string[]): number[] =>
  needle.length === 0
    ? []
    : hay.flatMap((_, i) =>
        i + needle.length <= hay.length && needle.every((t, k) => same(t, hay[i + k])) ? [i] : []
      );

/** A word of our text: its verse (`14:14`), number and form. */
export interface OurWord {
  readonly cv: string;
  readonly n: number;
  readonly word: string;
}

/** A book's words with the lookups `signed` needs. */
export interface Text {
  readonly words: readonly OurWord[];
  readonly keys: readonly string[];
  readonly index: ReadonlyMap<string, number>;
}
export const bookText = (words: readonly OurWord[]): Text => ({
  words,
  keys: words.map((w) => key(w.word)),
  index: new Map(words.map((w, i) => [`${w.cv}#${w.n}`, i])),
});

type Span = readonly [first: number, last: number];

/** Our words of the verses REFS. */
const versesSpan = (t: Text, refs: readonly string[]): Span | null => {
  const own = t.words.flatMap((w, i) => (refs.some((v) => sameVerse(w.cv, v)) ? [i] : []));
  return own.length === 0 ? null : [own[0], own[own.length - 1]];
};
/** The last word of the verse (or, by BY, the chapter) of word I. */
const endOf = (t: Text, i: number, by = (cv: string) => cv): number => {
  const next = t.words.findIndex((w, j) => j > i && by(w.cv) !== by(t.words[i].cv));
  return next < 0 ? t.words.length - 1 : next - 1;
};

/** A lemma that names a passage by its ends (`Παιδείαν &c. ad fin. com.`, `καὶ μὴ — σαββάτων in com. seq.`). */
const PASSAGE = /&c\.|sqq\.|seqq\.|in com\.|ad fin/u;

/**
 * Entries whose verse is numbered so differently in the Sixtine that neither
 * the rows nor `sixtineRefs` find it: our words, read by hand.
 */
const BY_HAND: Readonly<Record<string, readonly [first: string, last: string]>> = {
  // 1 Esdras 8:40 of the Sixtine: Ἐκ τῶν υἱῶν Βαναὶ ... ἄνδρες ἑβδομήκοντα, `habet totum comma sub ※`
  "1esd holmes-parsons:34:11:1": ["8:42#22", "8:42#32"],
};

/**
 * Where a row's lemma stands in our words. The rows' own match is taken; a
 * passage named by its ends, and a lemma the rows left unmatched (`ult.`, an
 * abbreviation), is looked for here. WHY says what is unsure of the place.
 */
function lemmaSpan(t: Text, r: ApparatusRow, source: Source): { span: Span; why: string } | null {
  const hand = BY_HAND[`${r.book} ${source}:${place(r)}`]?.map((w) => t.index.get(w));
  if (hand?.[0] !== undefined && hand[1] !== undefined)
    return { span: [hand[0], hand[1]], why: "" };
  const s = r.common ? wordSpan(r.words) : null;
  const first = s ? t.index.get(`${r.common}#${s[0]}`) : undefined;
  const last = s ? t.index.get(`${s[1] ?? r.common}#${s[2]}`) : undefined;
  const matched: Span | null = first !== undefined && last !== undefined ? [first, last] : null;
  if (matched && !PASSAGE.test(r.lemma)) return { span: matched, why: "" };

  const [chapter, vs] = r.ref.split(":");
  const [v0, v1 = v0] = (vs ?? "").split("-").map(Number);
  const refs = Array.from({ length: Math.max(1, v1 - v0 + 1) }, (_, i) => `${chapter}:${v0 + i}`);
  const own = matched
    ? ([matched[0], endOf(t, matched[1])] as const)
    : versesSpan(
        t,
        refs.flatMap((ref) => (source === "swete" ? [ref] : (sixtineRefs(r.book, ref) ?? [ref])))
      );
  if (!own) return null;
  if (!r.lemma) return { span: own, why: "" };
  // The transcription gives a passage over several verses as a row for each.
  const split = r.marks.includes("split at");
  const [head, tail = ""] = r.lemma.split(/\s*(?:—|&c\.|cum s(?:e)?qq\.)\s*/u);
  const at = matched
    ? [0]
    : places(tokens(head), t.keys.slice(own[0], own[1] + 1)).slice(/ ult\.$/u.test(head) ? -1 : 0);
  if (at.length === 0 && !(split && PASSAGE.test(r.lemma + r.marks))) return null;
  const nth = (s: string): number => Number(/([0-9]+)°/u.exec(s)?.[1] ?? 0);
  if (at.length > 1 && at[nth(head) - 1] === undefined)
    return {
      span: [own[0] + at[0], own[0] + at[0] + tokens(head).length - 1],
      why: "the words stand more than once in the verse",
    };
  const from = own[0] + (at[at.length > 1 ? nth(head) - 1 : 0] ?? 0);
  // (`ἐν ἀνάγκῃ &c. ... at 36:19: split at the verse`: the passage began before
  // this verse, so its first words are the verse's, whatever ours are)
  const inside = / at [0-9]+:[0-9]+.*split at/u.test(r.marks);
  const lost = at.length === 0 && !inside ? "the passage begins with words our text lacks" : "";
  if (!PASSAGE.test(r.lemma) && !r.lemma.includes("—"))
    return { span: [from, from + tokens(head).length - 1], why: "" };
  const ofChapter = (cv: string) => cv.split(":")[0];
  // The verse the passage ends in.
  const to = /(?:com\.|fin\.) ?(?:(seq)|([0-9]+))/u.exec(tail);
  const verse =
    split || !to
      ? own[1]
      : to[1]
        ? endOf(t, own[1] + 1)
        : (versesSpan(t, [`${chapter}:${to[2]}`])?.[1] ?? own[1]);
  if (/fin\.? ?cap/iu.test(tail) && !split)
    return { span: [from, endOf(t, from, ofChapter)], why: lost };
  const end = tokens(tail);
  if (end.length === 0) return { span: [from, verse], why: lost };
  // Its last words: in that verse, or run over into the next as ours are divided.
  for (const stop of [verse, endOf(t, Math.min(verse + 1, t.words.length - 1))]) {
    const start = to && !split ? t.words.findIndex((w) => w.cv === t.words[stop].cv) : from;
    const ends = places(end, t.keys.slice(start, stop + 1));
    const e = nth(tail) > 0 ? ends[nth(tail) - 1] : ends.at(-1);
    if (e !== undefined) return { span: [from, start + e + end.length - 1], why: lost };
  }
  return {
    span: [from, verse],
    why: lost || (inside ? "" : "the passage ends with words our text lacks"),
  };
}

// ---- Lining the signed words up with ours ---------------------------------------

/** A span of our words (indexes into the book) under a witness's sign; UNCLEAR says why it is not sure. */
export interface Hit {
  readonly first: number;
  readonly last: number;
  readonly unclear: string;
}

/** Why a sign on our own words is still not `clear`, or "". */
function doubt(r: ApparatusRow, c: Reach, source: Source): string {
  const witness = manuscript(r.witness);
  const later = source === "swete" && ["B", "ℵ", "A"].includes(witness);
  const remark = source === "swete" && (r.kind === "remark" || /totum loc/u.test(r.marks));
  const mark = /ambiguous: (?!split here by verse)([^;]*)/u.exec(r.marks)?.[1];
  return [
    later ? `${LATER}, in a manuscript that is not Hexaplaric (${witness})` : "",
    remark ? "Swete remarks on the sign and does not say whose words it covers" : "",
    mark ? `the transcription marks the print doubtful: ${mark}` : "",
    / forte |exciso| exc /u.test(r.marks)
      ? "the editor's remark leaves the sign's place in doubt"
      : "",
    c.kind === "from" ? "the print shows where the sign begins, not where it ends" : "",
  ]
    .filter(Boolean)
    .join("; ");
}
const LATER = "the sign is a later hand's";
/** The doubts that are not about which words the sign covers. */
const sureOfWords = (unclear: string): boolean =>
  unclear.split("; ").every((why) => why === "" || why.startsWith(LATER));

/** The part of a reading R under the sign, by C: its first and last word; null where R has no such words. */
function stretch(c: Reach, R: readonly string[]): Span | null {
  const named = tokens(c.words);
  if (named.length === 0) return R.length === 0 ? null : [0, R.length - 1];
  const x = places(named, R)[0];
  if (x === undefined) return null;
  const end = x + named.length - 1;
  if (c.kind === "from") return [x, R.length - 1];
  if (c.kind === "to") return [0, end];
  if (c.kind === "after") return end + 1 < R.length ? [end + 1, R.length - 1] : null;
  const to = c.to === undefined ? undefined : places(tokens(c.to), R.slice(x))[0];
  return [x, to === undefined ? end : x + to + tokens(c.to ?? "").length - 1];
}

/** Our words under SIGN by one row, a hit for each stretch: none where it puts the sign on words not ours. */
export function signed(t: Text, r: ApparatusRow, source: Source, sign: Sign = "※"): Hit[] {
  // (Swete's `om A sub ※ Qᵃ`: A only lacks the words)
  if (source === "swete" && r.op === "om" && firstHand(r.witness) && manuscript(r.witness) !== "Q")
    return [];
  const empty = !r.reading;
  // (Swete's `pr ※`: the sign stands before the lemma)
  const reaches = reach(r.marks, sign).map((c) =>
    r.op === "pr" && empty ? { ...c, kind: "from" as const, words: "" } : c
  );
  if (reaches.length === 0) return [];
  const reading = tokens(r.reading.replace(/\s*(?:&c\.|cum s(?:e)?qq\.).*$/u, ""));
  const place = lemmaSpan(t, r, source);

  // A lemma our text lacks: the reading may still be ours, whole, in its verse.
  if (!place) {
    const own = versesSpan(
      t,
      source === "swete" ? [r.ref] : (sixtineRefs(r.book, r.ref) ?? [r.ref])
    );
    if (!own) return [];
    return reaches.flatMap((c) => {
      const s = c.kind === "but" ? null : stretch(c, reading);
      const x = s ? reading.slice(s[0], s[1] + 1) : [];
      const at = x.length > 1 ? places(x, t.keys.slice(own[0], own[1] + 1)) : [];
      return at.length === 1
        ? [
            {
              first: own[0] + at[0],
              last: own[0] + at[0] + x.length - 1,
              unclear: "our words, but the note is on words our text lacks",
            },
          ]
        : [];
    });
  }

  const [first, last] = place.span;
  const ours = t.keys.slice(first, last + 1);
  const lemma = tokens(r.lemma.replace(/\s*(?:&c\.|cum s(?:e)?qq\.).*$/u, ""));
  const added = (r.op === "+" || r.op === "pr") && reading.length > 0;
  const isLemma =
    !added &&
    (empty ||
      r.op === "om" ||
      (reading.length === lemma.length && reading.every((x, i) => same(x, lemma[i]))));

  // The reading R, and the word of ours that each of its words is.
  const window = r.op === "+" ? last + 1 : first - reading.length;
  const aligned = (): { R: readonly string[]; mine: ReadonlyMap<number, number> } => {
    if (isLemma) return { R: ours, mine: new Map(ours.map((_, i) => [i, first + i])) };
    // An added reading is ours only where our text has it at that very place.
    if (added)
      return {
        R: reading,
        mine: new Map(
          places(reading, t.keys.slice(Math.max(0, window), window + reading.length))[0] === 0
            ? reading.map((_, i) => [i, window + i])
            : []
        ),
      };
    // (`τοτε συνηχθησαν ... ο βασιλευς`: all of ours between the first and last word)
    const elided =
      /—|\.{3}|…/u.test(r.reading) &&
      same(reading[0], ours[0]) &&
      same(reading.at(-1)!, ours.at(-1)!);
    const R = elided ? ours : reading;
    return {
      R,
      mine: new Map(
        lcsOps(R, ours, same).flatMap((o) => (o[0] === "=" ? [[o[1], first + o[2]] as const] : []))
      ),
    };
  };
  const { R, mine } = aligned();

  return reaches.flatMap((c): Hit[] => {
    const hit = (a: number, z: number, unclear = ""): Hit[] => [
      { first: a, last: z, unclear: unclear || place.why || doubt(r, c, source) },
    ];
    if (c.kind === "but") {
      const x = stretch({ ...c, kind: "part" }, R);
      const rest = [...mine].filter(([i]) => x && (i < x[0] || i > x[1])).map(([, j]) => j);
      return rest.length === 0 ? [] : hit(Math.min(...rest), Math.max(...rest), PARTLY);
    }
    const x = stretch(c, R);
    if (!x) {
      if (added || c.kind === "after") return [];
      // Words the reading lacks: the margin's (`επι της γης`, `addit. ζωντων in marg. sub ※`).
      const i = places(tokens(c.words), ours)[0];
      const j = places(tokens(c.words), lemma)[0];
      const n = tokens(c.words).length;
      if (i !== undefined) return hit(first + i, first + i + n - 1);
      if (j !== undefined && lemma.length === ours.length) return hit(first + j, first + j + n - 1);
      return isLemma && r.op !== "om"
        ? hit(first, last, "the print puts the sign inside the words, or on words not in the lemma")
        : [];
    }
    const n = x[1] - x[0] + 1;
    const js = [...mine].filter(([i]) => i >= x[0] && i <= x[1]).map(([, j]) => j);
    // The same words in another order.
    if (n === R.length && !added && [...R].sort().join() === [...ours].sort().join())
      return hit(first, last);
    const [a, z] = [Math.min(...js), Math.max(...js)];
    if (js.length === n) return hit(a, z, z - a + 1 === n ? "" : PARTLY);
    // An added phrase that only shares a καί, an article or the like with ours is not ours.
    if (js.length * 2 < n || !js.some((j) => t.keys[j].length > 3)) return [];
    return hit(
      a,
      z,
      c.kind === "whole"
        ? js.length === ours.length
          ? ADDS
          : DIFFERS
        : c.kind === "from"
          ? BEGINS
          : PARTLY
    );
  });
}
const ADDS =
  "the reading adds words to ours, and the print does not say which of them the sign is for";
const DIFFERS = "the manuscript's words under the sign differ in part from ours";
const PARTLY = "only some of the words under the sign are ours";
const BEGINS = "the sign begins at words not ours, and the print does not show where it ends";

// ---- The spans ----------------------------------------------------------------

/** A Greek manuscript, not a Father. */
const isManuscript = (w: string): boolean => w !== "" && w !== "codd" && !GREEK_FATHERS.has(w);

/** A reading credited to the Three: never shown (rule 21 in data/AGENTS.md). */
const OF_THE_THREE = /with the interpreters|the Three|[ΑΣΘ]\. ?[ΣΘ]\./u;

interface Found extends Hit {
  readonly witness: string;
  readonly source: Source;
  readonly marks: string;
  readonly place: string;
  readonly margin: boolean;
}

/**
 * A sign Swete gives in brackets after another reading of the same manuscript
 * in the note (`φωνη] + αυτης Q (sub ※ Q?)`) is on that reading, though the
 * rows file it under the lemma's own words: R with that reading.
 */
function onItsReading(r: ApparatusRow, rows: readonly ApparatusRow[]): ApparatusRow {
  if (r.kind !== "agrees" || r.reading) return r;
  const base = rows
    .filter(
      (x) =>
        x.reading !== "" &&
        x.op !== "om" &&
        place(x) === place(r) &&
        manuscript(x.witness) === manuscript(r.witness)
    )
    .at(-1);
  return base ? { ...r, op: base.op, reading: base.reading } : r;
}

/** Every span of a book's words under SIGN, for each row that has it. */
function found(t: Text, rows: Rows, sign: Sign): Found[] {
  return (["swete", "holmes-parsons"] as const).flatMap((source) =>
    rows[source]
      .filter(
        (r) =>
          reach(r.marks, sign).length > 0 &&
          r.status !== "misprint" &&
          isManuscript(r.witness) &&
          !OF_THE_THREE.test(r.marks)
      )
      .map((r) => (source === "swete" ? onItsReading(r, rows.swete) : r))
      .flatMap((r) =>
        signed(t, r, source, sign).map((h) => ({
          ...h,
          witness: r.witness,
          source,
          marks: r.marks,
          place: `${source}:${place(r)}`,
          margin: r.op === "om" || /marg/u.test(r.marks) || r.witness.includes("ᵐᵍ"),
        }))
      )
  );
}

/** A span's row in the report, without its `outcome` (./our-text.ts). */
export const ASTERISKED_HEADER = [
  "book",
  "ref",
  "words",
  "text",
  "witnesses",
  "source",
  "obelus",
  "sign",
  "exact",
  "class",
  "reason",
  "places",
] as const;

export const uniq = (xs: readonly string[]): string[] => [...new Set(xs)];

/** One span of our words under the sign: its row in the report, and what rule 2 needs of it. */
export interface AsteriskedSpan extends Omit<Hit, "unclear"> {
  readonly row: readonly string[];
  readonly clear: boolean;
  readonly witnesses: readonly string[];
  readonly places: readonly string[];
  /** The stretches of its words that a witness has under an obelus. */
  readonly obeli: readonly (Omit<Hit, "unclear"> & { readonly witness: string })[];
}

/** The spans of BOOK's words under the asterisk, in the text's order. */
export function asteriskedSpans(book: string, t: Text, rows: Rows): AsteriskedSpan[] {
  const obeli = found(t, rows, "÷");
  const all = found(t, rows, "※");
  const spans = new Map(
    all.map((f) => [
      `${f.first}-${f.last}`,
      all.filter((g) => g.first === f.first && g.last === f.last),
    ])
  );
  return [...spans.values()]
    .sort((a, b) => a[0].first - b[0].first || a[0].last - b[0].last)
    .map((fs) => {
      const [{ first, last }] = fs;
      const clear = fs.filter((f) => !f.unclear);
      const best = clear.length > 0 ? clear : fs;
      const others = uniq(fs.filter((f) => !best.includes(f)).map((f) => f.witness));
      const [a, z] = [t.words[first], t.words[last]];
      const reason =
        clear.length === 0
          ? uniq(best.map((f) => f.unclear)).join("; ")
          : `our words${best.every((f) => f.margin) ? ", in the margin," : ""} under the sign`;
      const witnesses = uniq(best.map((f) => f.witness));
      const at = uniq(best.map((f) => f.place));
      const signs = obeli.filter((o) => o.first <= last && o.last >= first);
      const row = [
        book,
        a.cv,
        first === last ? `${a.n}` : a.cv === z.cv ? `${a.n}-${z.n}` : `${a.n}-${z.cv}#${z.n}`,
        t.words
          .slice(first, last + 1)
          .map((w) => w.word)
          .join(" "),
        witnesses.join(", "),
        uniq(best.map((f) => f.source)).join(", "),
        uniq(signs.map((o) => o.witness)).join(", "),
        uniq(best.map((f) => f.marks)).join(" | "),
        best.some((f) => sureOfWords(f.unclear)) ? "yes" : "no",
        clear.length > 0 ? "clear" : "unclear",
        reason + (others.length > 0 ? `; less surely also ${others.join(", ")}` : ""),
        at.join(", "),
      ];
      return { first, last, row, clear: clear.length > 0, witnesses, places: at, obeli: signs };
    });
}
