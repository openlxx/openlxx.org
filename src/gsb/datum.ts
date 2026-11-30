// The forms the Greek Source Bible tooling works on: a data file's entries
// as ./data-yaml.js maps them, lists headed by a symbol, as the data was
// first written (in Scheme, ported from jamesaorson/ursinia). `write` and
// `display` print them as Guile's `format` does with ~s and ~a, so the
// checks' messages stay word for word what they were.

import { writeString } from "./guile.js";

/** A symbol (a name, such as a sense), kept apart from a string with the same text. */
export class Sym {
  constructor(readonly name: string) {}
  toString(): string {
    return this.name;
  }
}

export type Datum = Sym | string | number | boolean | Datum[];

/**
 * The datum as Guile 3's `write` prints it: a string quoted and escaped
 * (guile.js writeString), a list in parentheses, #t/#f. A symbol is its
 * name: the schemas allow only names Guile writes bare.
 */
export function write(d: Datum): string {
  if (d instanceof Sym) return d.name;
  if (Array.isArray(d)) return "(" + d.map(write).join(" ") + ")";
  if (typeof d === "string") return writeString(d);
  if (typeof d === "boolean") return d ? "#t" : "#f";
  return String(d);
}

/** The datum as Guile's `display` prints it: like write, but a string is its text, also inside a list. */
export function display(d: Datum): string {
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return "(" + d.map(display).join(" ") + ")";
  return write(d);
}

/** Guile's `equal?` on data: symbols by name, lists element by element. */
export function equal(a: Datum, b: Datum): boolean {
  if (a instanceof Sym || b instanceof Sym) {
    return a instanceof Sym && b instanceof Sym && a.name === b.name;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((x, i) => equal(x, b[i]))
    );
  }
  return a === b;
}
