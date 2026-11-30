// A reader for the Scheme s-expressions the Greek Source Bible keeps its
// hand-edited data in: the concordance (data/lexicon/glosses/*.scm), the
// translation files, the literal layer's chapters, overrides and phrases.
// It reads what Guile's `read` gives for these files: lists, symbols,
// strings, integers and #t/#f, with `;` comments. Anything else is an error,
// so a file it cannot read is never misread. `write` and `display` print
// data as Guile's `format` does with ~s and ~a, for messages that must match
// the Guile tools' word for word.

/** A Scheme symbol, kept apart from a string with the same text. */
export class Sym {
  constructor(readonly name: string) {}
  toString(): string {
    return this.name;
  }
}

export type Datum = Sym | string | number | boolean | Datum[];

const DELIMITERS = new Set(["(", ")", '"', ";"]);
// The escapes Guile 3's `write` prints in a string, besides \" and \\.
const NAMED_ESCAPES: Record<string, string> = {
  a: "\x07",
  b: "\b",
  t: "\t",
  n: "\n",
  v: "\v",
  f: "\f",
  r: "\r",
};
const HEX_ESCAPES: Record<string, number> = { x: 2, u: 4, U: 6 };
const WRITE_ESCAPES: Record<string, string> = Object.fromEntries([
  ['"', '\\"'],
  ["\\", "\\\\"],
  ...Object.entries(NAMED_ESCAPES).map(([k, v]) => [v, "\\" + k]),
]);
// What Guile writes as it is: a space, or a letter, mark, number,
// punctuation or symbol (Guile's char-set:graphic; Guile's Unicode 15 tables
// and Node's newer ones differ only on characters added since).
const GRAPHIC = /^[\p{L}\p{M}\p{N}\p{P}\p{S}]$/u;
const isSpace = (c: string) => c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f";

/** Every top-level form in TEXT, in order. FILE names the source in errors. */
export function readAll(text: string, file = "<string>"): Datum[] {
  let i = 0;
  let line = 1;
  const fail = (what: string): never => {
    throw new Error(`${file}:${line}: ${what}`);
  };

  function skip(): void {
    while (i < text.length) {
      const c = text[i];
      if (c === "\n") {
        line++;
        i++;
      } else if (isSpace(c)) i++;
      else if (c === ";") {
        while (i < text.length && text[i] !== "\n") i++;
      } else return;
    }
  }

  function datum(): Datum {
    skip();
    if (i >= text.length) fail("unexpected end of file");
    const c = text[i];
    if (c === "(") {
      i++;
      const list: Datum[] = [];
      for (;;) {
        skip();
        if (i >= text.length) fail("unclosed (");
        if (text[i] === ")") {
          i++;
          return list;
        }
        list.push(datum());
      }
    }
    if (c === ")") fail("unexpected )");
    if (c === '"') {
      i++;
      let s = "";
      for (;;) {
        if (i >= text.length) fail("unclosed string");
        const d = text[i++];
        if (d === '"') return s;
        if (d === "\n") line++;
        if (d === "\\") {
          const e = text[i++];
          if (e === '"' || e === "\\") s += e;
          else if (e in NAMED_ESCAPES) s += NAMED_ESCAPES[e];
          else if (e in HEX_ESCAPES) {
            // \xHH, \uHHHH, \UHHHHHH: a code point in hex, as Guile writes one
            const width = HEX_ESCAPES[e];
            const digits = text.slice(i, i + width);
            if (digits.length !== width || !/^[0-9a-fA-F]+$/.test(digits)) {
              fail(`bad string escape \\${e}${digits}`);
            }
            s += String.fromCodePoint(parseInt(digits, 16));
            i += width;
          } else fail(`unknown string escape \\${e}`);
        } else s += d;
      }
    }
    // an atom: everything up to whitespace or a delimiter
    let j = i;
    while (j < text.length && !isSpace(text[j]) && !DELIMITERS.has(text[j])) j++;
    const atom = text.slice(i, j);
    i = j;
    if (atom === "#t" || atom === "#true") return true;
    if (atom === "#f" || atom === "#false") return false;
    if (/^[+-]?\d+$/.test(atom)) return Number(atom);
    if (/^[#'`,]/.test(atom)) fail(`unsupported syntax ${atom}`);
    return new Sym(atom);
  }

  const forms: Datum[] = [];
  for (;;) {
    skip();
    if (i >= text.length) return forms;
    forms.push(datum());
  }
}

/**
 * The datum as Scheme text, as Guile 3's `write` prints these data (what
 * `(format #f "~s" d)` gives). In a string, \" and \\ are escaped, as are
 * the control characters with a named escape (\a \b \t \n \v \f \r); any
 * other character that is neither a space nor graphic is written \xHH,
 * \uHHHH or \UHHHHHH (lowercase hex, no terminating semicolon). Checked
 * against Guile 3.0.9 on every code point: they differ only on the
 * characters Unicode 16 and 17 added, which Guile, not knowing them, escapes.
 */
export function write(d: Datum): string {
  if (d instanceof Sym) return writeSymbol(d.name);
  if (Array.isArray(d)) return "(" + d.map(write).join(" ") + ")";
  if (typeof d === "string") return '"' + escapeString(d) + '"';
  if (typeof d === "boolean") return d ? "#t" : "#f";
  return String(d);
}

// The general categories Guile allows in a bare symbol: first, and after it.
const INITIAL = /^[\p{L}\p{Mn}\p{Nl}\p{No}\p{Pd}\p{Pc}\p{Po}\p{Sc}\p{Sm}\p{Sk}\p{So}\p{Co}]$/u;
const SUBSEQUENT = /^[\p{L}\p{M}\p{N}\p{Pd}\p{Pc}\p{Po}\p{Sc}\p{Sm}\p{Sk}\p{So}\p{Co}]$/u;

/** Whether Guile writes the symbol NAME in its extended syntax #{...}#. */
function needsExtendedSyntax(name: string): boolean {
  const cs = Array.from(name);
  if (cs.length === 0) return true;
  const c = cs[0];
  if ("'`,\";#".includes(c)) return true;
  if (c === "." && cs.length === 1) return true;
  if (c === "." || c === "+" || c === "-") {
    if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(name) || /^[+-]?\d+\/\d+$/.test(name))
      return true;
  } else if (c >= "0" && c <= "9") return true;
  if (!INITIAL.test(c)) return true;
  return cs.slice(1).some((x) => !SUBSEQUENT.test(x) || x === '"' || x === ";" || x === "#");
}

/**
 * A symbol as Guile 3's `write` prints it: bare, or #{...}# when it would
 * not read back as that symbol (empty, number-like, starting with a digit
 * or one of ' ` , " ; #, or holding whitespace, parentheses, " ; # ...),
 * with \xHH; for each character inside that is neither a space nor allowed
 * in a symbol. Checked against Guile 3.0.9 (gen.1.1#1 is #{gen.1.1#1}#).
 */
function writeSymbol(name: string): string {
  if (!needsExtendedSyntax(name)) return name;
  let out = "#{";
  for (const c of name) {
    out += c === " " || SUBSEQUENT.test(c) ? c : "\\x" + (c.codePointAt(0) ?? 0).toString(16) + ";";
  }
  return out + "}#";
}

function escapeString(s: string): string {
  let out = "";
  for (const c of s) {
    const named = WRITE_ESCAPES[c];
    if (named !== undefined) out += named;
    else if (c === " " || GRAPHIC.test(c)) out += c;
    else {
      const n = c.codePointAt(0) ?? 0;
      const prefix = n < 0x100 ? "x" : n < 0x10000 ? "u" : "U";
      out += "\\" + prefix + n.toString(16).padStart(HEX_ESCAPES[prefix], "0");
    }
  }
  return out;
}

/**
 * The datum as Guile's `display` prints it (what `(format #f "~a" d)`
 * gives): like write, but a string is its text, also inside a list.
 */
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
