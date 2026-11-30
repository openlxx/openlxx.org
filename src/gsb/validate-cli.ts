// `npm run gsb:validate` (`make check/data`, part of `make check` and CI):
// check every YAML data file under data/ against the JSON Schema for its
// kind (data/schema/, ./data-yaml.ts), and that no data file is left in a
// format the tooling no longer reads. Like the other GSB commands it first
// moves to the repo root; `validate` itself works under the current
// directory, so a test can run it on a copy.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dataFiles, kindOf, yamlProblems } from "./data-yaml.js";

const USAGE = `Usage: npm run gsb:validate [-- -h|--help]

Checks every YAML data file under data/ against the JSON Schema for its kind
(data/schema/*.schema.json): the concordance, the avoid list, the literal
overrides and phrases, the generated literal chapters and the translation
files. Each problem names the file and the place in it (/0/senses/1 is the
first entry's second sense). A YAML file there with no schema, or an .scm
file, is an error too. Run as \`make check/data\` (part of \`make check\`).
`;

/** Every file under DIR, recursively. */
function allFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? allFiles(join(dir, e.name)) : [join(dir, e.name)]
  );
}

/** The problems with data/ (empty when every file is valid), and how many files were checked. */
export function validate(): { problems: string[]; checked: number } {
  const files = dataFiles();
  const problems = files.flatMap((p) => yamlProblems(p, readFileSync(p, "utf8"), kindOf(p)!));
  for (const p of allFiles("data")) {
    if (p.endsWith(".scm")) {
      problems.push(`${p}: the data files are YAML now; write it as .yaml (data/README.md)`);
    } else if (p.endsWith(".yaml") && !kindOf(p)) {
      problems.push(
        `${p}: no schema covers this file; move it where its kind lives, or add a schema to data/schema/ and to KIND_PATHS in src/gsb/data-yaml.ts`
      );
    }
  }
  return { problems, checked: files.length };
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
