// One-off converter from the s-expression data files (*.scm) to YAML
// (openlxx/openlxx.org#34), deleted with ./sexp.ts once every file is
// converted. For each FILE.scm it writes FILE.yaml and deletes FILE.scm,
// after checking that:
//
//   - the YAML parses (core schema) to exactly toYaml(read(FILE.scm)),
//   - reading it back gives the same forms (sexp.ts's `equal`, form by form),
//   - it is valid against its kind's schema (data/schema/), and
//   - every comment line is kept: as many `#` lines (less the schema line)
//     as the file had `;` lines. A comment goes where it was: the file's
//     header, a section header before an entry, a note right after an
//     entry, or a note before a field inside a concordance sense.
//
// Run: npx tsx src/gsb/sexp-to-yaml.ts [--check] FILE.scm ...
// --check converts in memory only and writes nothing.

import { isDeepStrictEqual } from "node:util";
import { readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import YAML, { type YAMLMap } from "yaml";
import {
  commentLine,
  fromYaml,
  type Kind,
  kindOf,
  toYaml,
  yamlDocument,
  yamlProblems,
  yamlText,
} from "./data-yaml.js";
import { equal, readAll } from "./sexp.js";

/** Header lines that described the s-expression syntax, and their YAML wording (line for line). */
const HEADER_REWRITES: Record<string, string> = {
  // the generated chapters' header, as the generator now writes it
  ";; gsb/literal/phrases.scm, gsb/lexicon/glosses/) and regenerate.":
    " gsb/literal/phrases.yaml, gsb/lexicon/glosses/) and regenerate.",
  ';; (word "ref#n" item ...): (lemma "x") (tag "X") (sense name) (english "text")':
    ' - word: "ref#n", then any of lemma: "x", tag: "X", sense: name, english: "text",',
  ';;   (before "[supplied]") (after "[supplied]") (subject "it") (why "...")':
    '   before: "[supplied]", after: "[supplied]", subject: "it", and why: "..."',
  ';; (verse "ref" (why "...") (literal seg ...)): the whole verse as written.':
    ' - verse: "ref", why: "...", literal: [seg, ...]: the whole verse as written.',
};

interface Comment {
  /** 0-based line */
  line: number;
  text: string;
  /** child indices of the enclosing lists, outermost first, to the datum after the comment */
  path: number[];
}

interface Scan {
  /** each top-level form's first and last line */
  forms: [start: number, end: number][];
  comments: Comment[];
  blank: Set<number>;
}

/** Where TEXT's top-level forms and comments are (the forms themselves come from readAll). */
function scan(text: string): Scan {
  const forms: [number, number][] = [];
  const comments: Comment[] = [];
  const blank = new Set<number>();
  text.split("\n").forEach((l, i) => {
    if (l.trim() === "") blank.add(i);
  });
  const stack: number[] = []; // per open list: the index of its next child
  let top = 0;
  let line = 0;
  let start = 0;
  const child = (): void => {
    if (stack.length > 0) stack[stack.length - 1]++;
  };
  for (let i = 0; i < text.length;) {
    const c = text[i];
    if (c === "\n") {
      line++;
      i++;
    } else if (c === ";") {
      const j = text.indexOf("\n", i);
      const end = j < 0 ? text.length : j;
      comments.push({ line, text: text.slice(i, end), path: [top, ...stack] });
      i = end;
    } else if (c === "(") {
      if (stack.length === 0) start = line;
      stack.push(0);
      i++;
    } else if (c === ")") {
      stack.pop();
      child();
      if (stack.length === 0) {
        forms.push([start, line]);
        top++;
      }
      i++;
    } else if (c === '"') {
      i++;
      while (text[i] !== '"') {
        if (text[i] === "\\") i++;
        if (text[i] === "\n") line++;
        i++;
      }
      i++;
      child();
    } else if (c === " " || c === "\t" || c === "\r") i++;
    else {
      while (i < text.length && !/[\s()";]/.test(text[i])) i++;
      child();
    }
  }
  return { forms, comments, blank };
}

const commentText = (c: string): string => {
  return commentLine(HEADER_REWRITES[c] ?? c.replace(/^;+/, ""));
};

const joinBefore = (a: string | null | undefined, b: string): string => (a ? a + "\n" + b : b);

/** The YAML text of the .scm file PATH (to be written to PATH with .yaml) and its comment counts. */
export function convert(path: string): {
  out: string;
  text: string;
  sexpComments: number;
  yamlComments: number;
} {
  const out = path.replace(/\.scm$/, ".yaml");
  const kind = kindOf(out) as Kind;
  if (!kind) throw new Error(`${path}: no schema for ${out}`);
  const text = readFileSync(path, "utf8");
  const forms = readAll(text, path);
  const data = toYaml(kind, forms);
  const doc = yamlDocument(data);
  const items = doc.contents!.items as YAMLMap[];
  const { forms: spans, comments, blank } = scan(text);
  if (spans.length !== forms.length)
    throw new Error(`${path}: scanned ${spans.length} forms, read ${forms.length}`);

  const header: string[] = [];
  let footer: string[] = [];
  const blankBetween = (a: number, b: number): boolean => {
    for (let l = a + 1; l < b; l++) if (blank.has(l)) return true;
    return false;
  };
  // top-level comments, in runs of consecutive lines
  const runs: Comment[][] = [];
  for (const c of comments.filter((c) => c.path.length === 1)) {
    const last = runs.at(-1);
    if (last && last.at(-1)!.line === c.line - 1 && last[0].path[0] === c.path[0]) last.push(c);
    else runs.push([c]);
  }
  for (const run of runs) {
    const i = run[0].path[0];
    const lines = run.map((c) => commentText(c.text));
    const first = run[0].line;
    const last = run.at(-1)!.line;
    if (i === 0 && !(header.length > 0 && spans.length > 0 && !blankBetween(last, spans[0][0]))) {
      if (header.length > 0) header.push("");
      header.push(...lines.map((l) => "#" + l));
      continue;
    }
    const prevEnd = i > 0 ? spans[i - 1][1] : -1;
    const nextStart = i < spans.length ? spans[i][0] : Infinity;
    const trailing =
      i > 0 &&
      !blankBetween(prevEnd, first) &&
      (i === spans.length || blankBetween(last, nextStart));
    if (trailing) items[i - 1].comment = joinBefore(items[i - 1].comment, lines.join("\n"));
    else if (i === spans.length) footer = [...footer, ...lines];
    else {
      items[i].commentBefore = joinBefore(items[i].commentBefore, lines.join("\n"));
    }
  }
  // blank lines between entries
  spans.forEach(([s], i) => {
    if (i > 0 && blankBetween(spans[i - 1][1], s)) items[i].spaceBefore = true;
  });
  if (footer.length > 0) doc.comment = footer.join("\n");
  // comments inside a form: only before a field of a concordance sense
  for (const c of comments.filter((c) => c.path.length > 1)) {
    const [f, s, k] = c.path;
    if (!(kind === "glosses" && c.path.length === 3 && s >= 2 && k >= 2)) {
      throw new Error(`${path}:${c.line + 1}: no place for a comment inside a form here`);
    }
    const sense = (items[f].get("senses") as YAML.YAMLSeq).items[s - 2] as YAMLMap;
    const key = sense.items[k - 1].key as YAML.Scalar;
    key.commentBefore = joinBefore(key.commentBefore, commentText(c.text));
  }

  const yaml = yamlText(out, doc, header);
  // the checks
  const parsed: unknown = YAML.parse(yaml, { schema: "core" });
  if (!isDeepStrictEqual(parsed, data))
    throw new Error(`${path}: the YAML does not parse to the mapped data`);
  const back = fromYaml(kind, parsed);
  if (back.length !== forms.length || !back.every((b, i) => equal(b, forms[i]))) {
    throw new Error(`${path}: the YAML does not read back as the same forms`);
  }
  const problems = yamlProblems(out, yaml, kind);
  if (problems.length > 0) throw new Error(problems.join("\n"));
  const sexpComments = comments.length;
  const yamlComments = yaml.split("\n").filter((l) => /^\s*#/.test(l)).length - 1;
  if (sexpComments !== yamlComments) {
    throw new Error(`${path}: ${sexpComments} comment lines, but ${yamlComments} in the YAML`);
  }
  return { out, text: yaml, sexpComments, yamlComments };
}

function main(args: string[]): number {
  const check = args[0] === "--check";
  const files = check ? args.slice(1) : args;
  if (files.length === 0) {
    process.stderr.write("Usage: npx tsx src/gsb/sexp-to-yaml.ts [--check] FILE.scm ...\n");
    return 2;
  }
  let sexp = 0;
  let yaml = 0;
  for (const f of files) {
    const r = convert(f);
    sexp += r.sexpComments;
    yaml += r.yamlComments;
    if (!check) {
      writeFileSync(r.out, r.text);
      unlinkSync(f);
    }
  }
  process.stdout.write(
    `${check ? "checked" : "converted"} ${files.length} files: ${sexp} comment lines in the s-expressions, ${yaml} in the YAML\n`
  );
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.exitCode = main(process.argv.slice(2));
}
