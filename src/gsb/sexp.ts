// A reader for the Scheme s-expressions the Greek Source Bible keeps its
// hand-edited data in: the concordance (data/lexicon/glosses/*.scm), the
// translation files, the literal layer's chapters, overrides and phrases.
// It reads what Guile's `read` gives for these files: lists, symbols,
// strings, integers and #t/#f, with `;` comments. Anything else is an error,
// so a file it cannot read is never misread.

/** A Scheme symbol, kept apart from a string with the same text. */
export class Sym {
  constructor(readonly name: string) {}
  toString(): string {
    return this.name;
  }
}

export type Datum = Sym | string | number | boolean | Datum[];

const DELIMITERS = new Set(["(", ")", '"', ";"]);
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
          else if (e === "n") s += "\n";
          else if (e === "t") s += "\t";
          else fail(`unknown string escape \\${e}`);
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

/** The datum as Scheme text, as Guile's `write` prints these data. */
export function write(d: Datum): string {
  if (d instanceof Sym) return d.name;
  if (Array.isArray(d)) return "(" + d.map(write).join(" ") + ")";
  if (typeof d === "string") return '"' + d.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
  if (typeof d === "boolean") return d ? "#t" : "#f";
  return String(d);
}
