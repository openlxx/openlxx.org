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

// ---- Added for the Swete tools (./swete.ts) ---------------------------------

// Guile's char-set:lower-case is not Unicode's Ll. Below U+2000 it adds the
// combining ypogegrammeni (U+0345) and other small combining letters, and
// leaves out the Latin small capitals, ϼ (U+03FC) and some phonetic letters.
// Both lists were taken from Guile 3.0.9 on every code point below U+2000;
// above it Ll is used as it is (Guile differs there too, in scripts the GSB
// does not use).
const LOWER_PLUS = new Set(
  (
    "345 363 364 365 366 367 368 369 36a 36b 36c 36d 36e 36f 1930 1931 1932 1933 1934 1935 1936 " +
    "1937 1938 1abf 1ac0 1acc 1acd 1ace 1d62 1d63 1d64 1d65 1d66 1d67 1d68 1d69 1d6a 1dca 1dd3 " +
    "1dd4 1dd5 1dd6 1dd7 1dd8 1dd9 1dda 1ddc 1ddd 1de0 1de3 1de4 1de5 1de6 1de7 1de8 1de9 1dea " +
    "1deb 1dec 1ded 1dee 1def 1df0 1df1 1df2 1df3 1df4"
  )
    .split(" ")
    .map((h) => parseInt(h, 16))
);
const LOWER_MINUS = new Set(
  (
    "1aa 1be 262 274 276 281 28f 296 297 298 299 29b 29c 29f 2a1 2a2 2ac 2ad 3fc 1c8a 1d00 1d01 " +
    "1d03 1d04 1d05 1d06 1d07 1d0a 1d0b 1d0c 1d0d 1d0e 1d0f 1d10 1d15 1d18 1d19 1d1a 1d1b 1d1c " +
    "1d20 1d21 1d22 1d23 1d24 1d25 1d26 1d27 1d28 1d29 1d2a 1d2b 1d7b 1d7e"
  )
    .split(" ")
    .map((h) => parseInt(h, 16))
);
const LOWER = /^\p{Ll}$/u;

/** Guile's `char-lower-case?`, as above. */
export function isCharLowerCase(c: string): boolean {
  const i = c.codePointAt(0) ?? 0;
  if (LOWER_PLUS.has(i)) return true;
  if (LOWER_MINUS.has(i)) return false;
  return LOWER.test(c);
}

const GRAPHIC = /^[\p{L}\p{M}\p{N}\p{P}\p{S}]$/u;
const NAMED_ESCAPES: Record<string, string> = {
  "\u0007": "\\a",
  "\b": "\\b",
  "\t": "\\t",
  "\n": "\\n",
  "\v": "\\v",
  "\f": "\\f",
  "\r": "\\r",
  '"': '\\"',
  "\\": "\\\\",
};

/**
 * `(format #f "~s" s)` for a string S, as Guile 3 writes it: in double
 * quotes, with \" \\ and \a \b \t \n \v \f \r, and every other character
 * that is neither graphic (letter, mark, number, punctuation, symbol) nor a
 * space as \xNN, \uNNNN or \UNNNNNN (hex, lowercase, no terminator).
 */
export function writeString(s: string): string {
  let out = '"';
  for (const c of s) {
    const named = NAMED_ESCAPES[c];
    if (named !== undefined) {
      out += named;
    } else if (c === " " || GRAPHIC.test(c)) {
      out += c;
    } else {
      const i = c.codePointAt(0) ?? 0;
      const h = i.toString(16);
      out +=
        i < 0x100
          ? `\\x${h.padStart(2, "0")}`
          : i < 0x10000
            ? `\\u${h.padStart(4, "0")}`
            : `\\U${h.padStart(6, "0")}`;
    }
  }
  return out + '"';
}

/** Guile's `string-trim-right` with no predicate: C whitespace only, as stringTrimBoth. */
export function stringTrimRight(s: string): string {
  return s.replace(/[ \t\n\v\f\r]+$/, "");
}

/**
 * `(string-hash s bound)` in Guile 3: Bob Jenkins' lookup3 hashword2 over
 * the string's code points (Guile hashes narrow and wide strings alike, one
 * 32-bit word per character), the 64-bit result of c and b shifted right by
 * two, modulo BOUND. Checked against Guile 3.0.9 (a 64-bit build).
 */
export function stringHash(s: string, bound: number): number {
  return Number(stringHashRaw(s) % BigInt(bound));
}

/** stringHash before the modulo: Guile's full (62-bit) hash of S. */
export function stringHashRaw(s: string): bigint {
  const k = Array.from(s, (c) => c.codePointAt(0) ?? 0);
  const rot = (x: number, n: number) => ((x << n) | (x >>> (32 - n))) >>> 0;
  let len = k.length;
  let a = (0xdeadbeef + ((len << 2) >>> 0) + 47) >>> 0;
  let b = a;
  let c = a;
  const mix = () => {
    a = ((a - c) >>> 0) ^ rot(c, 4);
    c = (c + b) >>> 0;
    b = ((b - a) >>> 0) ^ rot(a, 6);
    a = (a + c) >>> 0;
    c = ((c - b) >>> 0) ^ rot(b, 8);
    b = (b + a) >>> 0;
    a = ((a - c) >>> 0) ^ rot(c, 16);
    c = (c + b) >>> 0;
    b = ((b - a) >>> 0) ^ rot(a, 19);
    a = (a + c) >>> 0;
    c = ((c - b) >>> 0) ^ rot(b, 4);
    b = (b + a) >>> 0;
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
  };
  const final = () => {
    c = (c ^ b) >>> 0;
    c = (c - rot(b, 14)) >>> 0;
    a = (a ^ c) >>> 0;
    a = (a - rot(c, 11)) >>> 0;
    b = (b ^ a) >>> 0;
    b = (b - rot(a, 25)) >>> 0;
    c = (c ^ b) >>> 0;
    c = (c - rot(b, 16)) >>> 0;
    a = (a ^ c) >>> 0;
    a = (a - rot(c, 4)) >>> 0;
    b = (b ^ a) >>> 0;
    b = (b - rot(a, 14)) >>> 0;
    c = (c ^ b) >>> 0;
    c = (c - rot(b, 24)) >>> 0;
  };
  let i = 0;
  while (len > 3) {
    a = (a + k[i]) >>> 0;
    b = (b + k[i + 1]) >>> 0;
    c = (c + k[i + 2]) >>> 0;
    mix();
    len -= 3;
    i += 3;
  }
  if (len > 0) {
    if (len === 3) c = (c + k[i + 2]) >>> 0;
    if (len >= 2) b = (b + k[i + 1]) >>> 0;
    a = (a + k[i]) >>> 0;
    final();
  }
  return ((BigInt(c) << 32n) | BigInt(b)) >> 2n;
}

/**
 * Guile's `string->number` for the forms the GSB's files hold: an optionally
 * signed decimal integer or decimal fraction (with an exponent), or a ratio
 * of integers; null (#f) for anything else. (Guile also reads radix and
 * exactness prefixes and complex numbers, which nothing here relies on.)
 */
export function stringToNumber(s: string): number | null {
  if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return Number(s);
  const m = /^([+-]?\d+)\/(\d+)$/.exec(s);
  if (m && Number(m[2]) !== 0) return Number(m[1]) / Number(m[2]);
  return null;
}

// Guile's `hash` of the empty list, which ends every proper list (an
// immediate, hashed by its bits; checked against Guile 3.0.9, 64-bit).
const NIL_HASH = 4296540848927063597n;

/**
 * Guile's equal-hash (`hash`, before the modulo) of a proper list of
 * strings: each element's hash XORed with the rest's, the empty list ending
 * it (scm_raw_ihash). Lists of up to five elements: deeper ones Guile hashes
 * only to a depth limit, which nothing here needs.
 */
export function stringListHash(xs: readonly string[]): bigint {
  if (xs.length > 5) throw new RangeError("stringListHash: more than five elements");
  return xs.reduceRight((h, x) => stringHashRaw(x) ^ h, NIL_HASH);
}

/**
 * The order in which Guile's `hash-map->list` gives the entries of a table
 * made by (make-hash-table) and filled with KEYS in this order (each once):
 * by bucket, last bucket first, and within a bucket oldest first, the table
 * growing as Guile's does (31, 61, 113, 223, ... buckets once it holds more
 * than nine tenths of its size; growing re-chains the entries bucket by
 * bucket). HASH gives a key's full hash.
 */
export function hashTableOrder<K>(keys: readonly K[], hash: (k: K) => bigint): K[] {
  const SIZES = [31, 61, 113, 223, 443, 883, 1759, 3517, 7027, 14051, 28099, 56197, 112363, 224717];
  let size = 0;
  let buckets: K[][] = Array.from({ length: SIZES[0] }, () => []);
  const hs = new Map<K, bigint>();
  const bucketOf = (k: K, n: number) => Number((hs.get(k) as bigint) % BigInt(n));
  let count = 0;
  for (const k of keys) {
    hs.set(k, hash(k));
    // a chain lists its newest entry first
    buckets[bucketOf(k, SIZES[size])].unshift(k);
    count++;
    if (count > Math.floor((9 * SIZES[size]) / 10) && size + 1 < SIZES.length) {
      size++;
      const fresh: K[][] = Array.from({ length: SIZES[size] }, () => []);
      for (const chain of buckets)
        for (const e of chain) fresh[bucketOf(e, SIZES[size])].unshift(e);
      buckets = fresh;
    }
  }
  // hash-map->list conses while folding over buckets 0..n-1, each from its head
  const out: K[] = [];
  for (const chain of buckets) for (const e of chain) out.unshift(e);
  return out;
}
