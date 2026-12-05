// Witness readings (#217): the other Greek manuscripts' readings, for now
// from Swete's apparatus (#218, data/sources/swete/apparatus/NN-<id>.tsv),
// as rows of gsb.sqlite's witness_readings table (src/gsb/db.ts), and the
// report of every place where B, the manuscript Swete prints, stands alone
// or nearly alone against the other witnesses he cites
// (data/reports/swete-b-alone.tsv, written by `make gsb`, ./build.ts).
// Pure functions but the readers.

import { existsSync, readdirSync } from "node:fs";
import { readLines, readText, splitTab } from "./core.js";
import { manuscript, ROWS_HEADER } from "./swete-apparatus.js";
import { baseLetters } from "./swete.js";
import { bookField, bookFileStem, type BookRow, readBooks } from "./translation.js";

export const APPARATUS = "data/sources/swete/apparatus";
export const B_ALONE = "data/reports/swete-b-alone.tsv";

const COLUMNS = ROWS_HEADER.split("\t");

/** A row of an apparatus rows file (`ROWS_HEADER`), by column name. */
export type ApparatusRow = Readonly<Record<(typeof COLUMNS)[number], string>>;

/** The rows of PATH (an apparatus/NN-<id>.tsv), none if it is absent. */
export function readApparatusRows(path: string): ApparatusRow[] {
  if (!existsSync(path)) return [];
  return readLines(path)
    .slice(1)
    .map((l) => {
      const f = splitTab(l);
      return Object.fromEntries(COLUMNS.map((c, i) => [c, f[i] ?? ""]));
    });
}

/**
 * Whether a row is in this work's scope: not Psalm 151, which is
 * deuterocanonical though it stands in Psalms (the deuterocanonical books
 * themselves are left out by the caller, from books.tsv).
 */
export const inScope = (r: ApparatusRow): boolean =>
  !(r.book === "ps" && /^151:/.test(r.common || r.ref));

/**
 * A row's word span (the `words` column): `5`, `3-5`, or across verses
 * `16-1:7#2` (word 16 of its verse to word 2 of 1:7): first, the last
 * word's verse where it is another (`c:v`), last. Null where there is none.
 */
export function wordSpan(words: string): [number, string | null, number] | null {
  const m = /^([0-9]+)(?:-(?:([^#]+)#)?([0-9]+))?$/.exec(words);
  if (!m) return null;
  return [Number(m[1]), m[2] ?? null, Number(m[3] ?? m[1])];
}

export const WITNESS_COLUMNS = [
  "source",
  "book",
  "ref",
  "first",
  "last_ref",
  "last",
  "source_ref",
  "leaf",
  "line",
  "note",
  "lemma",
  "witness",
  "manuscript",
  "kind",
  "op",
  "reading",
  "marks",
  "status",
] as const;

/** A Swete apparatus row as a witness_readings row (`WITNESS_COLUMNS`); "" is NULL. */
export function witnessValues(r: ApparatusRow): (string | number)[] {
  const s = r.common ? wordSpan(r.words) : null;
  const ref = (cv: string) => `${r.book}.${cv.replace(":", ".")}`;
  return [
    "swete",
    r.book,
    r.common ? ref(r.common) : "",
    s ? s[0] : "",
    s && s[1] ? ref(s[1]) : "",
    s ? s[2] : "",
    r.ref,
    Number(r.leaf),
    Number(r.line),
    Number(r.note),
    r.lemma,
    r.witness,
    r.witness ? manuscript(r.witness) : "",
    r.kind,
    r.op,
    r.reading,
    r.marks,
    r.status,
  ];
}

// ---- Where B stands alone ------------------------------------------------------

/** What a reading does that differs from our text (`agrees`, `remark` and `punctuation` do not). */
const DIFFERS = new Set(["substitution", "omission", "addition", "transposition"]);

/**
 * Where Swete's text is not B (c * 1000 + v, inclusive): Genesis to 46:28
 * (A) and Psalms 105:27-137:6 (ℵ), as `textMs` in swete-apparatus.ts.
 * Daniel's text is 87 and is left out whole.
 */
const NOT_B: Readonly<Record<string, readonly [number, number]>> = {
  gen: [0, 46028],
  ps: [105027, 137006],
};

const at = (cv: string): number => {
  const m = /^([0-9]+):([0-9]+)/.exec(cv);
  return m ? Number(m[1]) * 1000 + Number(m[2]) : 0;
};

/** The manuscript Swete prints as his text at BOOK's SWETE_REF (`c:v`): B, A or ℵ (`NOT_B`), 87 in Daniel. */
export function textManuscript(book: string, sweteRef: string): string {
  if (book === "dan") return "87";
  const gap = NOT_B[book];
  const a = at(sweteRef);
  return gap && a >= gap[0] && a <= gap[1] ? (book === "gen" ? "A" : "ℵ") : "B";
}

/**
 * Whether a siglum is a manuscript's first hand: no corrector, perhaps
 * starred or doubtful (`A`, `A*`, `A*ᵛⁱᵈ`, `A?`), not `Aᵃ`, `A¹`, `Aᵐᵍ`.
 */
export function firstHand(w: string): boolean {
  const base = /^(?:[0-9]{2,3}|.)/u.exec(w)?.[0] ?? "";
  return w.slice(base.length).replace(/ᵛⁱᵈ|[*?⁽⁾\s]/gu, "") === "";
}

/** The manuscripts of a `# collated` line (`ℵAQΓ`; `-` none). */
export const collatedManuscripts = (s: string): string[] =>
  s === "-" ? [] : [...s.matchAll(/[0-9]{2,3}|./gu)].map((m) => m[0]);

/** A leaf's `# collated` line, by `book:leaf`; null where the leaf has none. BOOK: that book's leaves only. */
export function readCollated(dir = APPARATUS, only?: string): Map<string, string | null> {
  const m = new Map<string, string | null>();
  if (!existsSync(dir)) return m;
  for (const book of readdirSync(dir, { withFileTypes: true })) {
    if (!book.isDirectory() || (only !== undefined && book.name !== only)) continue;
    for (const f of readdirSync(`${dir}/${book.name}`)) {
      const leaf = /^v[0-9]+-([0-9]+)\.txt$/.exec(f)?.[1];
      if (leaf === undefined) continue;
      const line = /^# collated (.+)$/mu.exec(readText(`${dir}/${book.name}/${f}`));
      m.set(`${book.name}:${Number(leaf)}`, line ? line[1].trim() : null);
    }
  }
  return m;
}

export const B_ALONE_HEADER = [
  "ref",
  "words",
  "matched",
  "leaf",
  "line",
  "note",
  "b",
  "with",
  "against",
  "spelling",
  "collated",
  "basis",
] as const;

/**
 * A phrase folded for comparing spellings: no accents, breathings or
 * punctuation, lower case, ει as ι, ν before a velar as γ, no final ν.
 * (ponytail: catches itacism and assimilation only; other spelling-only
 * differences, αι/ε, doubled letters, count as readings.)
 */
export const spellingKey = (s: string): string =>
  baseLetters(s)
    .toLowerCase()
    .replace(/[^\p{L}\s]/gu, "")
    .split(/\s+/u)
    .map((w) =>
      w
        .replaceAll("ει", "ι")
        .replace(/ν(?=[γκξχ])/gu, "γ")
        .replace(/ν$/u, "")
    )
    .join(" ")
    .trim();

/** A reading in Swete's notation: `om`, `pr X`, `+ X`, or X. */
const notation = (r: ApparatusRow): string =>
  r.op === "om" ? "om" : r.op ? `${r.op} ${r.reading}` : r.reading;

/**
 * Every note where B stands alone, or nearly alone, against the other
 * witnesses Swete cites there: report rows (`B_ALONE_HEADER`).
 *
 * In a note, a manuscript differs when its first hand has a reading that is
 * not our text (a corrector's does not count). It stands with B when it is
 * extant on the leaf and does not differ (Swete's apparatus is negative: a
 * manuscript he collates and does not cite reads the text), or when its
 * first hand is cited as reading the lemma. The leaf's extant manuscripts
 * are its `# collated` margin siglum (basis `margin`), or where that line is
 * not written yet, every manuscript cited anywhere on the leaf (basis
 * `cited`, which can miss a manuscript never cited there and so overstate
 * how alone B is). B is **alone** where two or more differ and none stands
 * with it, **nearly alone** where one stands with it against three or more.
 * `spelling` is `yes` where every differing reading is only our words spelled
 * otherwise (`spellingKey`). Left out: notes where B's first hand differs from our text or is
 * remarked on, notes on no word of our text, Daniel (Swete's text is 87),
 * and where Swete's text is not B (`NOT_B`).
 */
export function bAlone(
  rows: readonly ApparatusRow[],
  collated: ReadonlyMap<string, string | null>
): string[][] {
  const notes = new Map<string, ApparatusRow[]>();
  const cited = new Map<string, Set<string>>();
  for (const r of rows) {
    const k = `${r.book}\t${r.leaf}\t${r.line}\t${r.note}`;
    notes.set(k, [...(notes.get(k) ?? []), r]);
    const leaf = `${r.book}:${Number(r.leaf)}`;
    if (r.witness && r.witness !== "codd" && manuscript(r.witness) !== "B")
      cited.set(leaf, (cited.get(leaf) ?? new Set()).add(manuscript(r.witness)));
  }
  return [...notes.values()].flatMap((note): string[][] => {
    const r0 = note.find((r) => r.status === "ok");
    if (!r0 || r0.book === "dan") return [];
    const gap = NOT_B[r0.book];
    const a = at(r0.common);
    if (gap && a >= gap[0] && a <= gap[1]) return [];
    const hands = note.filter((r) => r.witness && r.witness !== "codd" && firstHand(r.witness));
    const differing = hands.filter((r) => DIFFERS.has(r.kind));
    const differ = new Set(differing.map((r) => manuscript(r.witness)));
    const bRemarked = note.some((r) => r.kind === "remark" && manuscript(r.witness) === "B");
    if (differ.has("B") || bRemarked) return [];
    const leaf = `${r0.book}:${Number(r0.leaf)}`;
    const margin = collated.get(leaf) ?? null;
    const extant = margin === null ? [...(cited.get(leaf) ?? [])] : collatedManuscripts(margin);
    const agree = hands.filter((r) => r.kind === "agrees").map((r) => manuscript(r.witness));
    const withB = [...new Set([...extant, ...agree])].filter((m) => m !== "B" && !differ.has(m));
    const b =
      differ.size >= 2 && withB.length === 0
        ? "alone"
        : differ.size >= 3 && withB.length === 1
          ? "nearly alone"
          : null;
    if (b === null) return [];
    // The differing readings, each with its witnesses: `Βηθλεεμ A F | om C`.
    const readings = new Map<string, string[]>();
    for (const r of differing)
      readings.set(notation(r), [...(readings.get(notation(r)) ?? []), r.witness]);
    return [
      [
        `${r0.book}.${r0.common.replace(":", ".")}`,
        r0.words,
        r0.matched,
        r0.leaf,
        r0.line,
        r0.note,
        b,
        withB.join(" "),
        [...readings].map(([t, ws]) => `${t} ${ws.join(" ")}`).join(" | "),
        // `yes` where every differing reading is our words spelled otherwise
        differing.every(
          (r) =>
            r.kind === "substitution" &&
            !r.reading.includes(".") &&
            spellingKey(r.reading) === spellingKey(r0.matched)
        )
          ? "yes"
          : "",
        margin ?? [...(cited.get(leaf) ?? [])].join(""),
        margin === null ? "cited" : "margin",
      ],
    ];
  });
}

/** The Old Testament books outside the deuterocanon, whose apparatus rows are used. */
export const witnessBooks = (): BookRow[] =>
  readBooks().filter(
    (b) => bookField(b, "testament") === "OT" && bookField(b, "deuterocanonical") !== "yes"
  );

/** The text of data/reports/swete-b-alone.tsv, from the committed apparatus rows, book by book. */
export function bAloneReport(): string {
  const collated = readCollated();
  const lines = witnessBooks().flatMap((b) =>
    bAlone(readApparatusRows(`${APPARATUS}/${bookFileStem(b)}.tsv`).filter(inScope), collated)
  );
  return [B_ALONE_HEADER, ...lines].map((l) => l.join("\t") + "\n").join("");
}
