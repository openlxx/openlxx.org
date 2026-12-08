// Our Greek text (#222): Swete's text with the material a Hexaplaric Greek
// manuscript marks as added from the Hebrew left out (#222 rule 2: Origen's
// asterisk, ※ ... ↙, in the manuscript's own apparatus entries). Obelized
// material (÷, and ∸ by the owner's ruling of 2026-12-07) is kept. Written by
// `make gsb` (./build.ts) from data/greek/NN-<id>.tsv, Swete's apparatus rows
// (data/sources/swete/apparatus/NN-<id>.tsv) and data/text/decisions.tsv;
// formats in data/README.md, "Our text". Evidence only for now: the literal
// layer and the site still read Swete's text.

import { readLines, splitTab } from "./core.js";
import { manuscript } from "./swete-apparatus.js";
import { bookField, bookFileStem, readBooks } from "./translation.js";
import { APPARATUS, type ApparatusRow, readApparatusRows, wordSpan } from "./witnesses.js";

export const OUR_TEXT = "data/text";
export const DECISIONS = `${OUR_TEXT}/decisions.tsv`;

/** The books with our text, and the Hexaplaric manuscript whose asterisks rule 2 reads in each. */
export const HEXAPLARIC: Readonly<Record<string, string>> = { dan: "87" };

export const RULE_ASTERISK = "#222 rule 2";

/** An apparatus entry's place: `leaf:line:note`. */
export const place = (r: Readonly<Record<string, string>>): string =>
  `${r.leaf ?? ""}:${r.line ?? ""}:${r.note ?? ""}`;

/** A recorded decision: an asterisk entry (`book`, `place`) left in our text (`hold`), with why. */
export interface Decision {
  readonly book: string;
  readonly place: string;
  readonly decision: "hold";
  readonly why: string;
}

/** The rows of data/text/decisions.tsv: `book leaf line note decision why`. */
export function readDecisions(path = DECISIONS): Decision[] {
  return readLines(path)
    .slice(1)
    .filter((l) => !l.startsWith("#"))
    .map((l) => {
      const [book = "", leaf = "", line = "", note = "", decision = "", why = ""] = splitTab(l);
      if (decision !== "hold") throw new Error(`${path}: ${l}: decision must be hold`);
      return { book, place: place({ leaf, line, note }), decision, why };
    });
}

/** The entries where WITNESS (its first hand, or `ᵛⁱᵈ`) prints an asterisk before the words: not `(om ※)`, the sign lacking. */
export const asterisked = (rows: readonly ApparatusRow[], witness: string): ApparatusRow[] =>
  rows.filter((r) => manuscript(r.witness) === witness && /^※/u.test(r.marks));

/** A data/greek row: `ref n pre word post ...`. */
export interface GreekWord {
  readonly ref: string;
  readonly n: number;
  readonly pre: string;
  readonly word: string;
  readonly post: string;
}

/** `1:2` and word N in BOOK: the data/greek key `dan.1.2#N`. */
const key = (book: string, cv: string, n: number) => `${book}.${cv.replace(":", ".")}#${n}`;

/** Our text of BOOK: the verse table (`chapter verse text`) and the word provenance table. */
export function ourText(
  book: string,
  words: readonly GreekWord[],
  rows: readonly ApparatusRow[],
  decisions: readonly Decision[]
): { verses: string; provenance: string } {
  const held = new Set(decisions.filter((d) => d.book === book).map((d) => d.place));
  const marked = asterisked(rows, HEXAPLARIC[book] ?? "");
  for (const d of decisions.filter((d) => d.book === book))
    if (!marked.some((r) => place(r) === d.place))
      throw new Error(
        `${DECISIONS}: ${book} ${d.place} is no asterisk entry of ${HEXAPLARIC[book]}`
      );
  const index = new Map(words.map((w, i) => [`${w.ref}#${w.n}`, i]));
  const omitted = new Map<number, ApparatusRow>();
  for (const r of marked.filter((r) => !held.has(place(r)))) {
    const span = wordSpan(r.words);
    const first = span && index.get(key(book, r.common, span[0]));
    const last = span && index.get(key(book, span[1] ?? r.common, span[2]));
    if (first === undefined || first === null || last === undefined || last === null)
      throw new Error(`${book} ${r.ref} (${place(r)}): no words for ${r.common}#${r.words}`);
    for (let i = first; i <= last; i++) omitted.set(i, r);
  }
  // A left-out span's closing point (`σκεύη·`) passes to the word before it
  // in the verse where that word has none, so the sentence still ends.
  const post = words.map((w, i) => {
    if (w.post || omitted.has(i) || !omitted.has(i + 1) || words[i + 1]?.ref !== w.ref)
      return w.post;
    let j = i + 1;
    while (omitted.has(j + 1) && words[j + 1]?.ref === w.ref) j++;
    return words[j]?.post ?? "";
  });
  const verses = new Map<string, string[]>();
  const provenance = words.map((w, i) => {
    const r = omitted.get(i);
    const text = verses.get(w.ref) ?? [];
    verses.set(w.ref, text);
    if (!r) text.push(w.pre + w.word + post[i]);
    return [
      w.ref,
      w.n,
      w.word,
      r ? "omitted" : "kept",
      "swete",
      r ? RULE_ASTERISK : "",
      r?.witness ?? "",
      r ? place(r) : "",
    ];
  });
  const lines = (header: string, rs: readonly (readonly (string | number)[])[]) =>
    [header, ...rs.map((r) => r.join("\t"))].map((l) => l + "\n").join("");
  return {
    verses: lines(
      "chapter\tverse\ttext",
      [...verses].map(([ref, text]) => [...ref.split(".").slice(1), text.join(" ")])
    ),
    provenance: lines("ref\tn\tword\tstatus\tsource\trule\twitness\tapparatus", provenance),
  };
}

/** Every [path, text] of our text, for ./build.ts, from GREEK: a data/greek table's text by its path (the build's own, before it writes them). */
export function ourTextOutputs(greek: (path: string) => string): [string, string][] {
  const decisions = readDecisions();
  return readBooks()
    .filter((b) => bookField(b, "id") in HEXAPLARIC)
    .flatMap((b) => {
      const stem = bookFileStem(b);
      const words = greek(`data/greek/${stem}.tsv`)
        .split("\n")
        .slice(1)
        .filter((l) => l !== "")
        .map((l) => {
          const [ref = "", n = "", pre = "", word = "", post = ""] = splitTab(l);
          return { ref, n: Number(n), pre, word, post };
        });
      const { verses, provenance } = ourText(
        bookField(b, "id"),
        words,
        readApparatusRows(`${APPARATUS}/${stem}.tsv`),
        decisions
      );
      return [
        [`${OUR_TEXT}/${stem}.tsv`, verses],
        [`${OUR_TEXT}/${stem}.words.tsv`, provenance],
      ] as [string, string][];
    });
}
