// Suggestions from the council's accepted verses (#201, epic #198): how a
// verse's Greek words and phrases were rendered before. The server looks up
// the verse's phrases by lemma sequence (ListRenderings, through the
// alignment_groups lemmas index) and this file matches them back; the review
// page shows them. Bundled by web/src like alignment.ts.
//
// Only the council's own accepted, aligned verses feed it: no other
// translation, no Hebrew (rule 1, rule 21, #174).

import { formKey, type GreekWord, type Group, lemmaKey, literalAlignment } from "./alignment.js";
import { readableWords } from "./anchors.js";

/** A run of the verse's Greek words, from word START to END (indices, inclusive). */
export interface Phrase {
  readonly start: number;
  readonly end: number;
  /** Its lemmas and forms, as alignment_groups stores a group's (alignment.ts StoredGroup). */
  readonly key: string;
  readonly forms: string;
}

// ponytail: every contiguous run, O(n²) keys (about 5,000 for a 100-word
// verse); a discontiguous group elsewhere matches only where its words stand together here.
/** Every contiguous run of WORDS, the longest first. */
export function phrases(words: readonly GreekWord[]): Phrase[] {
  return words
    .flatMap((_, start) =>
      words.slice(start).map((__, k) => {
        const run = words.slice(start, start + k + 1);
        return {
          start,
          end: start + k,
          key: run.map(lemmaKey).join(" "),
          forms: run.map(formKey).join(" "),
        };
      })
    )
    .sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
}

/** A verse an earlier rendering came from. */
export interface Source {
  readonly ref: string;
  readonly title: string;
  readonly href: string;
}

/** One way the council rendered a phrase: in USES accepted verses, the first few SOURCES. */
export interface Rendering {
  readonly english: string;
  readonly uses: number;
  readonly sources: readonly Source[];
  /** The same Greek forms, not only the same lemmas. */
  readonly exact: boolean;
}

/** A phrase of the verse with its earlier renderings, exact forms first, then the most used. */
export interface Precedent {
  readonly start: number;
  readonly end: number;
  /** The Greek words' n. */
  readonly ns: readonly number[];
  readonly greek: string;
  readonly renderings: readonly Rendering[];
}

/** A rendering as ListRenderings answers it. */
export interface RenderingRow {
  readonly lemmas: string;
  readonly forms: string;
  readonly english: string;
  readonly uses: number;
  readonly refs: readonly string[];
}

/**
 * WORDS' phrases with the renderings ROWS give them, the longest first. A
 * group is matched only as a whole (a whole-verse group only where the whole
 * Greek recurs, #198); LINK names and links each source verse.
 */
export function precedents(
  words: readonly GreekWord[],
  rows: readonly RenderingRow[],
  link: (ref: string) => Source
): Precedent[] {
  const byKey = rows.reduce<ReadonlyMap<string, readonly RenderingRow[]>>(
    (m, r) => new Map([...m, [r.lemmas, [...(m.get(r.lemmas) ?? []), r]]]),
    new Map()
  );
  return phrases(words).flatMap((p) => {
    const found = byKey.get(p.key);
    if (!found) return [];
    const run = words.slice(p.start, p.end + 1);
    return [
      {
        start: p.start,
        end: p.end,
        ns: run.map((w) => w.n),
        greek: run.map((w) => w.word).join(" "),
        renderings: found
          .map((r) => ({
            english: r.english,
            uses: r.uses,
            sources: r.refs.map(link),
            exact: r.forms === p.forms,
          }))
          .sort((a, b) => Number(b.exact) - Number(a.exact) || b.uses - a.uses),
      },
    ];
  });
}

/** A piece of a suggested verse: its English, the Greek words (n) behind it, and where it came from (null: the literal). */
export interface Piece {
  readonly text: string;
  readonly ns: readonly number[];
  readonly source: Source | null;
}

/** A suggested readable verse (#202): its pieces in Greek order, its text and alignment. */
export interface Suggestion {
  readonly pieces: readonly Piece[];
  readonly text: string;
  readonly groups: readonly Group[];
}

/**
 * A first version of the verse built from PRECEDENTS (#202): the longest
 * phrases' most fitting renderings cover what they can, without overlapping,
 * and the literal SEGMENTS (their supplied words and brackets dropped) the rest, each piece in the
 * order of its first Greek word, for the member to put into English order.
 * A literal segment some of whose Greek a precedent covers still gives its
 * whole English, aligned to the rest. Null when there is no precedent.
 */
export function suggestVerse(
  precedents: readonly Precedent[],
  segments: readonly { readonly text: string; readonly ns: readonly number[] }[]
): Suggestion | null {
  const chosen = precedents.reduce<{ pieces: readonly Piece[]; covered: ReadonlySet<number> }>(
    (acc, p) =>
      p.ns.some((n) => acc.covered.has(n)) || !p.renderings[0]
        ? acc
        : {
            pieces: [
              ...acc.pieces,
              { text: p.renderings[0].english, ns: p.ns, source: p.renderings[0].sources[0]! },
            ],
            covered: new Set([...acc.covered, ...p.ns]),
          },
    { pieces: [], covered: new Set() }
  );
  if (!chosen.pieces.length) return null;
  // The literal's groups: a {cont: N} piece joins its word's segment; supplied words are dropped.
  const lit = literalAlignment(segments);
  const english = readableWords(lit.text);
  const literal = lit.groups.reduce<{ pieces: readonly Piece[]; covered: ReadonlySet<number> }>(
    (acc, g) => {
      const ns = g.greek.filter((n) => !acc.covered.has(n));
      const text = g.readable
        .map((i) => english[i - 1])
        .join(" ")
        .replace(/[[\]]/g, "");
      return ns.length && text
        ? {
            pieces: [...acc.pieces, { text, ns, source: null }],
            covered: new Set([...acc.covered, ...ns]),
          }
        : acc;
    },
    chosen
  );
  const pieces = [...literal.pieces].sort((a, b) => Math.min(...a.ns) - Math.min(...b.ns));
  const words = pieces.map((p) => readableWords(p.text).length);
  const groups = pieces.map((p, k) => {
    const start = words.slice(0, k).reduce((a, b) => a + b, 0);
    return { greek: p.ns, readable: Array.from({ length: words[k]! }, (_, i) => start + i + 1) };
  });
  const text = pieces.map((p) => p.text).join(" ");
  return { pieces, text: text.charAt(0).toUpperCase() + text.slice(1), groups };
}
