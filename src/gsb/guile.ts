// The few Guile 3 primitives whose exact behavior the Greek Source Bible
// tooling depends on, written out for JavaScript, so that the modules ported
// from jamesaorson/ursinia's scripts/lib (core.ts, bible.ts) give the same
// output as the Guile originals. JavaScript's own string functions differ
// from Guile's in ways that matter for Greek:
//
//   - Guile's char-downcase/char-upcase (and string-downcase, which applies
//     char-downcase to each character) use Unicode's simple, one-character
//     case mappings with no context. JavaScript's toLowerCase/toUpperCase use
//     the full mappings: "ΘΕΟΣ".toLowerCase() is "θεος" (final sigma by
//     context) where Guile gives "θεοσ", and "ᾳ".toUpperCase() is "ΑΙ" where
//     Guile gives "ᾼ".
//   - Guile strings index by code point; JavaScript strings by UTF-16 unit.
//   - char-alphabetic?, char-upper-case?, char-set:whitespace and
//     char-set:graphic come from tables built into Guile, which do not match
//     any one JavaScript property escape exactly; string-trim-both with no
//     predicate trims ASCII whitespace only, where trim() trims all of it.
//
// The character functions below were compared with Guile 3.0.9 (libunistring
// 1.1, Unicode 15) on every code point (U+0000-U+10FFFF less the surrogates)
// under Node 22 (ICU 78, Unicode 17). They agree on every code point in Basic
// Latin, Latin-1, Latin Extended-A/B, Spacing Modifier Letters, Combining
// Diacritical Marks, Greek and Coptic, Greek Extended, General Punctuation
// and Supplemental Punctuation, except that charUpcase maps ƛ (U+019B) to the
// capital Unicode 16 gave it. The other differences are characters added or
// changed in Unicode after Guile's tables were made, and, for isCharUpperCase
// alone, quirks of Guile's upper-case table outside Latin and Greek (726 code
// points: two small capitals in Phonetic Extensions, Letterlike Symbols such
// as ℂ and Ω, Glagolitic, Latin Extended-C and Coptic, the mathematical
// alphanumerics, enclosed letters and tag characters). None occurs in the
// GSB's data.

const MULTI = /^.$/su;

function isOneCodePoint(s: string): boolean {
  return MULTI.test(s);
}

/**
 * Guile's `char-downcase`: Unicode's simple lowercase mapping of the one
 * character C, with no context (Σ is always σ).
 */
export function charDowncase(c: string): string {
  const l = c.toLowerCase();
  if (isOneCodePoint(l)) return l;
  // The only character whose full lowercase is longer than one: İ is i + dot.
  return c === "\u0130" ? "i" : c;
}

/**
 * Guile's `char-upcase`: Unicode's simple uppercase mapping of the one
 * character C. A lowercase Greek letter with iota subscript keeps it as a
 * prosgegrammeni (ᾳ → ᾼ, ᾀ → ᾈ) where toUpperCase writes ΑΙ.
 */
export function charUpcase(c: string): string {
  const u = c.toUpperCase();
  if (isOneCodePoint(u)) return u;
  const i = c.codePointAt(0) ?? 0;
  if (
    (i >= 0x1f80 && i <= 0x1f87) ||
    (i >= 0x1f90 && i <= 0x1f97) ||
    (i >= 0x1fa0 && i <= 0x1fa7)
  ) {
    return String.fromCodePoint(i + 8);
  }
  if (i === 0x1fb3 || i === 0x1fc3 || i === 0x1ff3) return String.fromCodePoint(i + 9);
  // Every other character with a longer full uppercase (ß, ΐ, ὐ, the
  // titlecase ᾈ...) has no simple uppercase and stays as it is.
  return c;
}

/** Guile's `string-downcase`: charDowncase on each character. */
export function stringDowncase(s: string): string {
  let out = "";
  for (const c of s) out += charDowncase(c);
  return out;
}

const LETTER = /^\p{L}$/u;
const UPPER = /^[\p{Lu}\p{Lt}]$/u;
// Uppercase or titlecase letters Guile's char-upper-case? rejects, in the
// blocks the data uses: the Latin titlecase digraphs Dž Lj Nj Dz and the
// upsilon-with-hook symbols ϒ ϓ ϔ.
const NOT_UPPER = new Set(["\u01c5", "\u01c8", "\u01cb", "\u01f2", "\u03d2", "\u03d3", "\u03d4"]);
const NONSPACING = /^\p{Mn}$/u;
const WHITESPACE = /^\p{White_Space}$/u;
const GRAPHIC_RUN = /[\p{L}\p{M}\p{N}\p{P}\p{S}]+/gu;

/** Guile's `char-alphabetic?`: a letter (general category L). */
export function isCharAlphabetic(c: string): boolean {
  return LETTER.test(c);
}

/** Guile's `char-upper-case?`: an uppercase or titlecase letter, as above. */
export function isCharUpperCase(c: string): boolean {
  return UPPER.test(c) && !NOT_UPPER.has(c);
}

/** `(eq? (char-general-category c) 'Mn)`: a nonspacing combining mark. */
export function isNonspacingMark(c: string): boolean {
  return NONSPACING.test(c);
}

/**
 * Membership in Guile's `char-set:whitespace`: Unicode White_Space except
 * U+0085 (NEXT LINE), which Guile leaves out. Unlike String.prototype.trim,
 * U+FEFF is not whitespace.
 */
export function isCharWhitespace(c: string): boolean {
  return c !== "\u0085" && WHITESPACE.test(c);
}

/**
 * Guile's `string-trim-both` with no predicate given. That trims only C
 * whitespace (space, tab, newline, vertical tab, form feed, carriage
 * return), not char-set:whitespace: a no-break space stays, unlike with
 * String.prototype.trim.
 */
export function stringTrimBoth(s: string): string {
  return s.replace(/^[ \t\n\v\f\r]+|[ \t\n\v\f\r]+$/g, "");
}

/**
 * Guile's `string-tokenize` with its default token set, `char-set:graphic`:
 * the maximal runs of letters, marks, numbers, punctuation and symbols.
 */
export function stringTokenize(s: string): string[] {
  return s.match(GRAPHIC_RUN) ?? [];
}

/**
 * Guile's `string<?`: code point order. (JavaScript's < compares UTF-16
 * units, which differs once a string holds a character beyond the BMP.)
 */
export function stringLess(a: string, b: string): boolean {
  const x = Array.from(a);
  const y = Array.from(b);
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const p = x[i].codePointAt(0) ?? 0;
    const q = y[i].codePointAt(0) ?? 0;
    if (p !== q) return p < q;
  }
  return x.length < y.length;
}

/**
 * The Scheme values the ported tables use as keys and TSV fields: strings,
 * integers, booleans, null for #f, and a two-element array for a pair
 * (cons a b), such as a (lemma . strong) entry.
 */
export type SchemeValue = string | number | boolean | null | readonly [SchemeValue, SchemeValue];

/**
 * `(format #f "~a" x)`: a string as it is, an integer in decimal, #f for
 * false or null, #t for true, a pair as (a . b). Non-integers are written by
 * String(), which may differ from Guile's printing of inexact numbers; the
 * GSB tooling only formats integers this way.
 */
export function display(x: SchemeValue): string {
  if (typeof x === "string") return x;
  if (typeof x === "number") return String(x);
  if (x === null || x === false) return "#f";
  if (x === true) return "#t";
  return `(${display(x[0])} . ${display(x[1])})`;
}

function identity(k: SchemeValue): string {
  // JSON never starts with "s", so a string's fast path cannot collide.
  return typeof k === "string" ? "s" + k : JSON.stringify(k);
}

/**
 * A Guile hash table made with make-hash-table: keys compare with equal?, so
 * two pairs with the same contents are one key (a JavaScript Map would
 * compare arrays by identity). Iteration is in insertion order; Guile's is
 * hash order, which no ported caller depends on.
 */
export class EqualMap<K extends SchemeValue, V> {
  private readonly table = new Map<string, [K, V]>();

  get size(): number {
    return this.table.size;
  }

  /** `hash-ref`: the value under KEY, or undefined for none. */
  get(key: K): V | undefined {
    return this.table.get(identity(key))?.[1];
  }

  has(key: K): boolean {
    return this.table.has(identity(key));
  }

  /** `hash-set!` */
  set(key: K, value: V): this {
    this.table.set(identity(key), [key, value]);
    return this;
  }

  delete(key: K): boolean {
    return this.table.delete(identity(key));
  }

  /** `hash-map->list cons`: the (key, value) pairs. */
  entries(): [K, V][] {
    return Array.from(this.table.values(), ([k, v]) => [k, v]);
  }

  keys(): K[] {
    return Array.from(this.table.values(), ([k]) => k);
  }
}
