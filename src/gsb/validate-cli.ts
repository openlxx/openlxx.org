// `npm run gsb:validate` (`make check/data`, part of `make check` and CI):
// check every YAML data file under data/ against the JSON Schema for its
// kind (data/schema/, ./data-yaml.ts), and that no data file is left in a
// format the tooling no longer reads. Like the other GSB commands it first
// moves to the repo root; `validate` itself works under the current
// directory, so a test can run it on a copy.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";
import { dataFiles, kindOf, yamlProblems } from "./data-yaml.js";
import { lowerSigla, parseApparatus, uncollated } from "./swete-apparatus.js";

const USAGE = `Usage: npm run gsb:validate [-- -h|--help]

Checks every YAML data file under data/ against the JSON Schema for its kind
(data/schema/*.schema.json): the concordance, the avoid list, the literal
overrides and phrases, the generated literal chapters and the translation
files, and every Swete apparatus leaf (data/sources/swete/apparatus/, parsed
and checked against swete-apparatus.schema.json). Each problem names the file and the place in it (/0/senses/1 is the
first entry's second sense). A YAML file there with no schema, or an .scm
file, is an error too. Run as \`make check/data\` (part of \`make check\`).
`;

/** Every file under DIR, recursively. */
function allFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? allFiles(join(dir, e.name)) : [join(dir, e.name)]
  );
}

/**
 * Problems with each Swete apparatus leaf: its parse problems, then its
 * sigla the leaf does not collate (COLLATION, as check/data), then the
 * schema's. `apparatus done` and `apparatus check` run it too.
 */
export function apparatusProblems(paths: readonly string[], collation = true): string[] {
  if (paths.length === 0) return [];
  const ajv = new Ajv2020({
    allErrors: true,
    strict: true,
    strictTuples: false,
    unicodeRegExp: true,
  });
  const check = ajv.compile(
    JSON.parse(readFileSync("data/schema/swete-apparatus.schema.json", "utf8")) as object
  );
  return paths.flatMap((p) => {
    const book = /apparatus\/([^/]+)\//.exec(p)?.[1] ?? "";
    const file = parseApparatus(readFileSync(p, "utf8"), { lowerSigla: lowerSigla(book) });
    if (file.problems.length) return file.problems.map((m) => `${p}: ${m}`);
    // (round 7) a siglum the leaf does not collate: an OCR Δ or δ written ℵ
    const off = collation ? uncollated(book, file) : [];
    if (off.length) return off.map((m) => `${p}: ${m}`);
    return check(file)
      ? []
      : (check.errors ?? []).map(
          (e) => `${p}: ${e.instancePath || "/"}: ${e.message ?? "invalid"}`
        );
  });
}

/** The problems with data/ (empty when every file is valid), and how many files were checked. */
export function validate(): { problems: string[]; checked: number } {
  const apparatus = allFiles("data")
    .map((p) => p.replaceAll("\\", "/"))
    .filter((p) => /^data\/sources\/swete\/apparatus\/[^/]+\/v[0-9]+-[0-9]+\.txt$/.test(p));
  const files = dataFiles();
  const problems = [
    ...files.flatMap((p) => yamlProblems(p, readFileSync(p, "utf8"), kindOf(p)!)),
    ...apparatusProblems(apparatus),
  ];
  for (const p of allFiles("data")) {
    if (p.endsWith(".scm")) {
      problems.push(`${p}: the data files are YAML now; write it as .yaml (data/README.md)`);
    } else if (p.endsWith(".yaml") && !kindOf(p)) {
      problems.push(
        `${p}: no schema covers this file; move it where its kind lives, or add a schema to data/schema/ and to KIND_PATHS in src/gsb/data-yaml.ts`
      );
    }
  }
  return { problems, checked: files.length + apparatus.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
  const args = process.argv.slice(2);
  if (args.includes("-h") || args.includes("--help")) {
    process.stdout.write(USAGE);
  } else if (args.length > 0) {
    process.stderr.write(USAGE);
    process.exitCode = 2;
  } else if (!existsSync("data/schema")) {
    process.stderr.write("gsb-validate: data/schema/ not found; run from the repo root\n");
    process.exitCode = 1;
  } else {
    const { problems, checked } = validate();
    for (const p of problems) process.stderr.write(p + "\n");
    if (problems.length > 0) {
      process.stderr.write(
        `gsb-validate: ${problems.length} problem(s) in data/; fix each file named above\n`
      );
      process.exitCode = 1;
    } else {
      process.stdout.write(`gsb-validate: ${checked} data files match their schemas\n`);
    }
  }
}
