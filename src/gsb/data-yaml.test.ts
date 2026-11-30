// The YAML data files (./data-yaml.js): the mapping between YAML and the
// forms the tooling reads, the way the files are written, and the schemas.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
import { type Datum, equal, Sym } from "./datum.js";
import { validate } from "./validate-cli.js";

const S = (name: string) => new Sym(name);

// A file of each kind as it is written, and the forms it reads as.
const SAMPLES: [path: string, body: string, forms: Datum[]][] = [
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
    [
      [
        S("lemma"),
        "ἀρχή",
        [S("sense"), S("beginning"), [S("gloss"), "beginning", "no"], [S("why"), "w"]],
        [
          S("sense"),
          S("rule"),
          [S("person")],
          [S("owner"), S("person")],
          [S("with-preposition"), "ἐκ", S("out-of")],
          [S("verb"), "rule", "ruled", "ruled"],
          [S("gloss"), "rule"],
          [S("why"), "line one\nline two"],
        ],
      ],
    ],
  ],
  [
    "data/lexicon/readable-avoid.yaml",
    `- avoid: "borne"
  use: "moving"
  why: "w"
`,
    [[S("avoid"), "borne", [S("use"), "moving"], [S("why"), "w"]]],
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
    [
      [
        S("word"),
        "gen.1.2#9",
        [S("after"), "[was]"],
        [S("sense"), S("rule")],
        [S("tag"), "V-AAI-3S"],
        [S("why"), "w"],
      ],
      [
        S("verse"),
        "gen.1.31",
        [S("why"), "w"],
        [
          S("literal"),
          ["And", [1, S("and")]],
          ["[things]"],
          ["saw", [2, S("see"), "ὁράω"]],
          ["come", [S("cont"), 2], 3],
        ],
      ],
    ],
  ],
  [
    "data/literal/phrases.yaml",
    `- lemmas: ["ἀντί", "ὅς"]
  senses: [because, anth-phrase]
  english: "because"
  tag: "CONJ"
  why: "w"
`,
    [
      [
        S("phrase"),
        [S("lemmas"), "ἀντί", "ὅς"],
        [S("senses"), S("because"), S("anth-phrase")],
        [S("english"), "because"],
        [S("tag"), "CONJ"],
        [S("why"), "w"],
      ],
    ],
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
    [
      [
        S("verse"),
        1,
        [S("status"), S("draft")],
        [S("literal"), ["In", [1, S("in"), "ἐν"]], ["the heaven", 6, 7]],
      ],
      [S("verse"), "30a", [S("status"), S("draft")], [S("literal"), ["x", 1]]],
    ],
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
    [
      [S("note"), "top"],
      [
        S("verse"),
        1,
        [S("status"), S("draft")],
        [S("literal"), [S("clause"), ["In", [1, S("in"), "ἐν"]], ["[the]"]]],
        [S("readable"), ["In the", 1, 2]],
        [S("untranslated"), [3, "why"]],
        [S("note"), "n"],
        [S("note"), 3, "on word 3"],
      ],
      [
        S("verse"),
        2,
        [S("status"), S("reviewed")],
        [S("literal"), ["x", 1]],
        [S("readable"), "Plain text."],
      ],
    ],
  ],
];

const sameForms = (a: Datum[], b: Datum[]): boolean =>
  a.length === b.length && a.every((x, i) => equal(x, b[i]));

describe("the mapping between YAML and forms", () => {
  for (const [path, body, forms] of SAMPLES) {
    const kind = kindOf(path) as Kind;
    const text = schemaLine(path, kind) + "\n" + body;
    it(`${kind}: reads as its forms, and writes back as it was`, () => {
      expect(yamlProblems(path, text, kind)).toEqual([]);
      const data = readYaml(path, text) as unknown[];
      expect(sameForms(fromYaml(kind, data), forms)).toBe(true);
      expect(toYaml(kind, forms)).toEqual(data);
      // (no header comments: the schema line, then the entries)
      const written = yamlText(path, yamlDocument(toYaml(kind, forms)));
      expect(written).toBe(text.replace("\n", "\n\n"));
    });
  }

  it("refuses a form it has no place for", () => {
    expect(() => toYaml("overrides", [[S("word"), "gen.1.1#1", [S("colour"), "red"]]])).toThrow(
      /cannot map item/
    );
    expect(() =>
      toYaml("translation", [
        [S("verse"), 1, [S("note"), "a"], [S("status"), S("draft")], [S("note"), "b"]],
      ])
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
