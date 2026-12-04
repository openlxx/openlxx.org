// Suggestions from the council's accepted verses (#201, epic #198): how a
// verse's Greek words and phrases were rendered before. The server looks up
// the verse's phrases by lemma sequence (ListRenderings, through the
// alignment_groups lemmas index) and this file matches them back; the review
// page shows them. Bundled by web/src like alignment.ts.
//
// Only the council's own accepted, aligned verses feed it: no other
// translation, no Hebrew (rule 1, rule 21, #174).

import { formKey, type GreekWord, lemmaKey } from "./alignment.js";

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
