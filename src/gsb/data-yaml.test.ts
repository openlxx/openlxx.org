// The YAML data files (./data-yaml.js): reading and writing them, and the
// schemas.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  dataFiles,
  type Kind,
  kindOf,
  readYaml,
  schemaLine,
  yamlDocument,
  yamlProblems,
  yamlText,
} from "./data-yaml.js";
import { validate } from "./validate-cli.js";

// A file of each kind as it is written.
const SAMPLES: [path: string, body: string][] = [
  [
    "data/lexicon/glosses/01-alpha.yaml",
    `- lemma: "ἀρχή"
  senses:
    - sense: beginning
      gloss: ["beginning", "no"]
      why: "w"
    - sense: rule
      person: true
      owner: person
      with-preposition: ["ἐκ", "out-of"]
      verb: ["rule", "ruled", "ruled"]
      gloss: ["rule"]
      why: |-
        line one
        line two
`,
  ],
  [
    "data/lexicon/readable-avoid.yaml",
    `- avoid: "borne"
  use: "moving"
  why: "w"
`,
  ],
  [
    "data/literal/overrides/01-gen.yaml",
    `- word: "gen.1.2#9"
  after: "[was]"
  sense: rule
  tag: "V-AAI-3S"
  why: "w"
- verse: "gen.1.31"
  why: "w"
  literal:
    - ["And", [1, and]]
    - ["[things]"]
    - ["saw", [2, see, "ὁράω"]]
    - ["come", {cont: 2}, 3]
`,
  ],
  [
    "data/literal/phrases.yaml",
    `- lemmas: ["ἀντί", "ὅς"]
  senses: [because, anth-phrase]
  english: "because"
  tag: "CONJ"
  why: "w"
`,
  ],
  [
    "data/literal/01-gen/001.yaml",
    `- verse: 1
  status: draft
  literal:
    - ["In", [1, in, "ἐν"]]
    - ["the heaven", 6, 7]
- verse: "30a"
  status: draft
  literal:
    - ["x", 1]
`,
  ],
  [
    "data/translation/01-gen/001.yaml",
    `- note: "top"
- verse: 1
  status: draft
  literal:
    - clause:
        - ["In", [1, in, "ἐν"]]
        - ["[the]"]
  readable:
    - ["In the", 1, 2]
  untranslated:
    - word: 3
      why: "why"
  notes:
    - "n"
    - word: 3
      note: "on word 3"
- verse: 2
  status: reviewed
  literal:
    - ["x", 1]
  readable: "Plain text."
`,
  ],
];

describe("reading and writing", () => {
  for (const [path, body] of SAMPLES) {
    const kind = kindOf(path) as Kind;
    const text = schemaLine(path, kind) + "\n" + body;
    it(`${kind}: reads, and writes back as it was`, () => {
      expect(yamlProblems(path, text, kind)).toEqual([]);
      const data = readYaml(path, text) as unknown[];
      // (no header comments: the schema line, then the entries)
      expect(yamlText(path, yamlDocument(data))).toBe(text.replace("\n", "\n\n"));
    });
  }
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

describe("gsb:validate", () => {
  it("names a file left as .scm and a YAML file no schema covers", () => {
    const root = mkdtempSync(join(tmpdir(), "gsb-validate-"));
    const here = process.cwd();
    try {
      mkdirSync(join(root, "data/literal/01-gen"), { recursive: true });
      writeFileSync(join(root, "data/literal/01-gen/001.scm"), "(verse 1)\n");
      writeFileSync(join(root, "data/notes.yaml"), "[]\n");
      process.chdir(root);
      expect(validate()).toEqual({
        checked: 0,
        problems: [
          "data/literal/01-gen/001.scm: the data files are YAML now; write it as .yaml (data/README.md)",
          "data/notes.yaml: no schema covers this file; move it where its kind lives, or add a schema to data/schema/ and to KIND_PATHS in src/gsb/data-yaml.ts",
        ],
      });
    } finally {
      process.chdir(here);
      rmSync(root, { recursive: true, force: true });
    }
  });
});
