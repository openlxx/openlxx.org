import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { display, equal, readAll, Sym, write } from "./sexp.js";

describe("readAll", () => {
  it("reads lists, symbols, strings, integers and booleans, skipping comments", () => {
    const [form] = readAll(
      '; a comment\n(lemma "ἀρχή" (sense beginning (gloss "beginning") (n -3 12) #t #f)) ; end'
    );
    expect(form).toEqual([
      new Sym("lemma"),
      "ἀρχή",
      [
        new Sym("sense"),
        new Sym("beginning"),
        [new Sym("gloss"), "beginning"],
        [new Sym("n"), -3, 12],
        true,
        false,
      ],
    ]);
  });

  it("keeps symbols apart from strings with the same text", () => {
    const [a, b] = readAll('ah "ah"');
    expect(a).toBeInstanceOf(Sym);
    expect(b).toBe("ah");
  });

  it("reads string escapes and multi-line strings", () => {
    expect(readAll('"say \\"go\\" \\\\ now\nnext"')).toEqual(['say "go" \\ now\nnext']);
  });

  it("reads several forms in order", () => {
    expect(readAll("(a) (b 1)\n(c)")).toEqual([[new Sym("a")], [new Sym("b"), 1], [new Sym("c")]]);
  });

  it("rejects what it does not read, with the line", () => {
    expect(() => readAll("(a\n(b)", "f.scm")).toThrow("f.scm:2: unclosed (");
    expect(() => readAll("'(a)")).toThrow("unsupported syntax");
    expect(() => readAll("#\\a")).toThrow("unsupported syntax");
    expect(() => readAll('"\\q"')).toThrow("unknown string escape");
    expect(() => readAll(")")).toThrow("unexpected )");
  });
});

describe("write", () => {
  it("prints data back as Scheme", () => {
    expect(write([new Sym("word"), "gen.1.4#7", [new Sym("after"), 'a "b"'], 3, true])).toBe(
      '(word "gen.1.4#7" (after "a \\"b\\"") 3 #t)'
    );
  });

  it("escapes a string's characters as Guile 3 does", () => {
    // (write (string #\a #\newline #\tab #\return #\x1b #\x7f #\x85 #\xa0 #\space #\λ #\… #\\ #\" #\x200b #\xe0001 #\x7))
    const s = 'a\n\t\r\x1b\x7f\x85\xa0 λ…\\"\u200b\u{e0001}\x07';
    const guile = String.raw`"a\n\t\r\x1b\x7f\x85\xa0 λ…\\\"\u200b\U0e0001\a"`;
    expect(write(s)).toBe(guile);
    expect(readAll(guile)).toEqual([s]);
  });
});

describe("write of symbols", () => {
  it("uses Guile 3's #{...}# where a symbol would not read back", () => {
    const cases: [string, string][] = [
      ["gen.1.1#1", "#{gen.1.1#1}#"],
      ["a b", "#{a b}#"],
      ["a}b", "#{a\\x7d;b}#"],
      ["", "#{}#"],
      ["1", "#{1}#"],
      ["-", "-"],
      ["+x", "+x"],
      ["1a", "#{1a}#"],
      [".", "#{.}#"],
      ["..", ".."],
      ["#a", "#{#a}#"],
      ['a"b', '#{a"b}#'],
      ["a;b", "#{a;b}#"],
      ["a(b", "#{a\\x28;b}#"],
      ["μή", "μή"],
      ["x\ty", "#{x\\x9;y}#"],
      ["-1", "#{-1}#"],
      ["1/2", "#{1/2}#"],
      ["come-to-be", "come-to-be"],
    ];
    // (each as Guile 3.0.9 writes (string->symbol s))
    expect(cases.map(([s]) => write(new Sym(s)))).toEqual(cases.map(([, w]) => w));
  });
});

describe("display", () => {
  it("prints strings as their text, also in a list", () => {
    // (display (list "a b" 'c 1 #f))
    expect(display(["a b", new Sym("c"), 1, false])).toBe("(a b c 1 #f)");
  });
});

describe("equal", () => {
  it("compares symbols by name and lists by element", () => {
    expect(equal([new Sym("a"), "b", [1]], [new Sym("a"), "b", [1]])).toBe(true);
    expect(equal(new Sym("a"), "a")).toBe(false);
    expect(equal([1, 2], [1])).toBe(false);
  });
});

// Every hand-edited and generated .scm file under data/ must read, and read
// back the same after printing. (Checked once against Guile's own `read` for
// all 333 files at the port; this keeps the reader honest without Guile.)
describe("the data files", () => {
  const root = fileURLToPath(new URL("../../data", import.meta.url));
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith(".scm")) files.push(p);
    }
  };
  walk(root);

  it("are there", () => {
    expect(files.length).toBeGreaterThan(300);
  });

  it("all read, and print and read back unchanged", () => {
    const bad = files.filter((f) => {
      const forms = readAll(readFileSync(f, "utf8"), f);
      return JSON.stringify(readAll(forms.map(write).join("\n"))) !== JSON.stringify(forms);
    });
    expect(bad).toEqual([]);
  });
});
