// Where a comment thread (#120) sits in a verse, shared by the server, which
// checks a new thread's words, and the review pages, which mark them.
// web/src bundles it too, so it imports only what is as plain as itself.
//
// Each layer is cut into units, and a thread stores the numbers of its first
// and last unit (db/migrations, threads):
//   greek     one unit per word, numbered by the word's n (<ref>#<n>).
//   literal   one unit per segment, numbered by the Greek words it
//             translates; a supplied word with no Greek behind it has none,
//             so a range can't start or end on it.
//   readable  one unit per word of a version's text, numbered from 1, with
//             its footnote markup stripped (#259): a footnote never shifts one.

import { plainText } from "./footnotes.js";

export type Layer = "verse" | "greek" | "literal" | "readable";

export const LAYERS: readonly Layer[] = ["verse", "greek", "literal", "readable"];

/** A verse as much as anchors need of it (StudyVerse in web/src/page.ts). */
export interface AnchorVerse {
  readonly words: readonly { readonly n: number; readonly word: string }[];
  readonly segments: readonly { readonly text: string; readonly ns: readonly number[] }[];
}

export interface Unit {
  readonly text: string;
  readonly ns: readonly number[];
}

/** A version's words, as a readable range counts them: footnote markup stripped. */
export const readableWords = (text: string): string[] =>
  plainText(text).split(/\s+/).filter(Boolean);

/** The layer's units in reading order; READABLE is the version's text. */
export function units(layer: Layer, verse: AnchorVerse, readable = ""): readonly Unit[] {
  switch (layer) {
    case "greek":
      return verse.words.map((w) => ({ text: w.word, ns: [w.n] }));
    case "literal":
      return verse.segments;
    case "readable":
      return readableWords(readable).map((text, i) => ({ text, ns: [i + 1] }));
    case "verse":
      return [];
  }
}

/** A range in a layer: its first and last unit (from 0) and its words. */
export interface Located {
  readonly start: number;
  readonly end: number;
  readonly quote: string;
}

/**
 * Where FIRST..LAST is in the layer's text, or null when it is not there:
 * a unit gone, or the range ending before it starts.
 */
export function locate(
  layer: Layer,
  verse: AnchorVerse,
  first: number,
  last: number,
  readable = ""
): Located | null {
  const all = units(layer, verse, readable);
  const start = all.findIndex((u) => u.ns.includes(first));
  const end = all.findIndex((u) => u.ns.includes(last));
  if (start < 0 || end < start) return null;
  return {
    start,
    end,
    quote: all
      .slice(start, end + 1)
      .map((u) => u.text)
      .join(" "),
  };
}

/** A new thread's anchor as stored: FIRST in the first unit, LAST in the last. */
export interface Anchor {
  readonly first: number | null;
  readonly last: number | null;
  readonly quote: string;
}

/** The anchor for a range picked from START to END, or why it can't be one. */
export function anchor(
  layer: Layer,
  verse: AnchorVerse,
  start: number,
  end: number,
  readable = ""
): Anchor | string {
  if (layer === "verse") return { first: null, last: null, quote: "" };
  const at = locate(layer, verse, start, end, readable);
  if (!at)
    return "Choose a first and a last word from this verse, the last no earlier than the first.";
  const all = units(layer, verse, readable);
  return { first: all[at.start]!.ns[0]!, last: all[at.end]!.ns.at(-1)!, quote: at.quote };
}
