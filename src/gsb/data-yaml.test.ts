// The YAML data files (./data-yaml.js): the mapping between forms and YAML
// for each kind, the schemas, and (while s-expression files remain) the
// one-off converter over every one of them.

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import YAML from "yaml";
import { describe, expect, it } from "vitest";
import {
  dataFiles,
  fromYaml,
  type Kind,
  kindOf,
  readYaml,
  schemaLine,
  toYaml,
  yamlDocument,
  yamlProblems,
  yamlText,
} from "./data-yaml.js";
import { convert } from "./sexp-to-yaml.js";
import { type Datum, equal, readAll } from "./sexp.js";

// One file of each kind, as the s-expressions they were first written in.
const SAMPLES: [string, string][] = [
  [
    "data/lexicon/glosses/01-alpha.yaml",
    `(lemma "ἀρχή" (sense beginning (gloss "beginning" "no") (why "w")) (sense rule (person) (owner person) (with-preposition "ἐκ" out-of) (verb "rule" "ruled" "ruled") (gloss "rule") (why "w2")))`,
  ],
  ["data/lexicon/readable-avoid.yaml", `(avoid "borne" (use "moving") (why "w"))`],
  [
    "data/literal/overrides/01-gen.yaml",
    `(word "gen.1.2#9" (after "[was]") (sense rule) (tag "V-AAI-3S") (why "w"))
     (verse "gen.1.31" (why "w") (literal ("And" (1 and)) ("[things]") ("saw" (2 see "ὁράω")) ("come" (cont 2) 3)))`,
  ],
  [
    "data/literal/phrases.yaml",
    `(phrase (lemmas "ἀντί" "ὅς") (senses because anth-phrase) (english "because") (tag "CONJ") (why "w"))`,
  ],
  [
    "data/literal/01-gen/001.yaml",
    `(verse 1 (status draft) (literal ("In" (1 in "ἐν")) ("the heaven" 6 7))) (verse "30a" (status draft) (literal ("x" 1)))`,
  ],
  [
    "data/translation/01-gen/001.yaml",
    `(note "top")
     (verse 1 (status draft) (literal (clause ("In" (1 in "ἐν")) ("[the]"))) (readable ("In the" 1 2)) (untranslated (3 "why")) (note "n") (note 3 "on word 3"))
     (verse 2 (status reviewed) (literal ("x" 1)) (readable "Plain text."))`,
  ],
];

const sameForms = (a: Datum[], b: Datum[]): boolean =>
  a.length === b.length && a.every((x, i) => equal(x, b[i]));

describe("the mapping between forms and YAML", () => {
  for (const [path, scm] of SAMPLES) {
    const kind = kindOf(path) as Kind;
    it(`${kind}: written, read back and validated unchanged`, () => {
      const forms = readAll(scm);
      const data = toYaml(kind, forms);
      const text = yamlText(path, yamlDocument(data));
      expect(text.split("\n")[0]).toBe(schemaLine(path, kind));
      expect(yamlProblems(path, text, kind)).toEqual([]);
      const parsed: unknown = YAML.parse(text, { schema: "core" });
      expect(parsed).toEqual(data);
      expect(sameForms(fromYaml(kind, parsed), forms)).toBe(true);
    });
  }

  it("writes names plain, text in double quotes and a segment on one line", () => {
    const [path, scm] = SAMPLES[4];
    const text = yamlText(path, yamlDocument(toYaml("literal-chapter", readAll(scm))));
    expect(text).toContain('    - ["In", [1, in, "ἐν"]]\n');
    expect(text).toContain("  status: draft\n");
  });

  it("refuses a form it has no place for", () => {
    expect(() => toYaml("overrides", readAll(`(word "gen.1.1#1" (colour "red"))`))).toThrow(
      /cannot map item/
    );
    expect(() =>
      toYaml("translation", readAll(`(verse 1 (note "a") (status draft) (note "b"))`))
    ).toThrow(/notes apart/);
  });
});

describe("the schemas", () => {
  const path = "data/lexicon/glosses/01-alpha.yaml";
  const line = schemaLine(path, "glosses") + "\n";
  const problems = (body: string) => yamlProblems(path, line + body, "glosses");

  it("knows each kind's files", () => {
    expect(kindOf("data/literal/17-esth/A.yaml")).toBe("literal-chapter");
    expect(kindOf("/tmp/x/data/translation/01-gen/book.yaml")).toBe("translation");
    expect(kindOf("data/literal/forms/01-gen.tsv")).toBeUndefined();
    expect(schemaLine("data/literal/phrases.yaml", "phrases")).toBe(
      "# yaml-language-server: $schema=../schema/phrases.schema.json"
    );
  });

  it("reads YAML 1.2: no and 0123 stay strings where a string is allowed", () => {
    const body =
      '- lemma: "a"\n  senses:\n    - sense: s\n      gloss: [no, on, 0123x]\n      why: "w"\n';
    expect(problems(body)).toEqual([]);
    expect(readYaml(path, line + body)).toEqual([
      { lemma: "a", senses: [{ sense: "s", gloss: ["no", "on", "0123x"], why: "w" }] },
    ]);
  });

  it("rejects a number for a string, a mistyped key and a missing field", () => {
    expect(
      problems('- lemma: "a"\n  senses:\n    - sense: s\n      gloss: [0123]\n      why: "w"\n')
    ).toEqual([`${path}: /0/senses/0/gloss/0: must be string`]);
    expect(
      problems('- lemma: "a"\n  senses:\n    - sense: s\n      glos: ["x"]\n      why: "w"\n')
    ).toEqual([
      `${path}: /0/senses/0: must have required property 'gloss'`,
      `${path}: /0/senses/0: must NOT have additional properties`,
    ]);
  });

  it("rejects a bad ref, a duplicate key and a missing schema line", () => {
    const o = "data/literal/overrides/01-gen.yaml";
    const ol = schemaLine(o, "overrides") + "\n";
    expect(
      yamlProblems(o, ol + '- word: "gen.1.2"\n  why: "w"\n', "overrides").join("\n")
    ).toContain("/0/word: must match pattern");
    expect(problems('- lemma: "a"\n  lemma: "b"\n').join("\n")).toMatch(/unique/);
    expect(yamlProblems(path, "[]\n", "glosses")).toEqual([
      `${path}: line 1: should be \`${schemaLine(path, "glosses")}\`, so editors check it`,
    ]);
  });
});

describe("the data files", () => {
  it("are all valid for their schemas", () => {
    const bad = dataFiles().flatMap((p) => yamlProblems(p, readFileSync(p, "utf8"), kindOf(p)!));
    expect(bad).toEqual([]);
  }, 60_000);
});

// The one-off converter, over every s-expression data file still in data/:
// each converts with its forms and comments intact (convert throws if not).
const scm = execFileSync("git", ["ls-files", "data/*.scm", "data/**/*.scm"], { encoding: "utf8" })
  .split("\n")
  .filter((f) => f !== "" && existsSync(f));

describe("the converter", () => {
  it("keeps comments where they were", () => {
    const dir = mkdtempSync(join(tmpdir(), "gsb-yaml-"));
    try {
      const p = join(dir, "data/lexicon/glosses/01-alpha.scm");
      execFileSync("mkdir", ["-p", join(dir, "data/lexicon/glosses")]);
      writeFileSync(
        p,
        ';; header\n;;\n;; more\n\n;; section\n(lemma "a" (sense s\n    ;; inside\n    (gloss "x") (why "w")))\n;; after a\n\n(lemma "b" (sense s (gloss "y") (why "w")))\n;; end\n'
      );
      const r = convert(p);
      expect(r.sexpComments).toBe(7);
      expect(r.yamlComments).toBe(7);
      expect(r.text).toBe(
        [
          schemaLine(p, "glosses"),
          "# header",
          "#",
          "# more",
          "",
          "# section",
          '- lemma: "a"',
          "  senses:",
          "    - sense: s",
          "      # inside",
          '      gloss: ["x"]',
          '      why: "w"',
          "  # after a",
          "",
          '- lemma: "b"',
          "  senses:",
          "    - sense: s",
          '      gloss: ["y"]',
          '      why: "w"',
          "  # end",
          "",
        ].join("\n")
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.skipIf(scm.length === 0)(
    `converts the ${scm.length} s-expression files intact`,
    () => {
      for (const f of scm) expect(() => convert(f), f).not.toThrow();
    },
    120_000
  );
});
