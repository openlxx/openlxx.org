// The checker over the real data/: the known clean result, word for word as
// ursinia's ./scripts/gsb-check.sh printed it on the same data (with gsb/
// read as data/), and the command line's other answers.

import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { check } from "./check.js";

// (reading and validating the YAML concordance takes seconds on a slow runner)
describe("gsb-check on data/", { timeout: 60_000 }, () => {
  it("runs from the repo root", () => {
    expect(existsSync("data/translation")).toBe(true);
  });

  it("passes, with the one known warning (Genesis 3:17)", () => {
    expect(check([])).toEqual({
      code: 0,
      stdout:
        "gsb-check: 4 chapter file(s), the concordance and the avoid list pass (1 warning above; review them)\n",
      stderr:
        'data/translation/01-gen/003.yaml: gen.3.17: warning: the literal layer points with "of this" (τούτου, word 20) but the readable layer has no this/that/these/those; check that it kept the demonstrative rather than a pronoun or name\n',
    });
  });

  it("lists a lemma's uses with --uses", () => {
    const { code, stdout, stderr } = check(["--uses", "ἀρχή"]);
    const lines = stdout.split("\n");
    expect([code, stderr]).toEqual([0, ""]);
    expect(lines.slice(0, 4)).toEqual([
      "ἀρχή: senses beginning, rule, office, sum, column (default: beginning)",
      'gen.1.1#2\tΑΡΧΗ\tbeginning (default)\t"beginning"',
      'gen.1.16#15\tἀρχὰς\trule\t"rules"',
      'gen.1.16#24\tἀρχὰς\trule\t"rules"',
    ]);
    expect(lines.slice(-3)).toEqual([
      'john.1.1#2\tἀρχῇ\tbeginning\t"beginning"',
      'john.1.2#4\tἀρχῇ\tbeginning\t"beginning"',
      "",
    ]);
    expect(lines.length).toBe(180);
  }, 60_000);

  it("fails --uses for a lemma no chapter uses", () => {
    expect(check(["--uses", "ξξξ"])).toEqual({
      code: 1,
      stdout: "ξξξ: not in data/lexicon/glosses/\n",
      stderr:
        "gsb-check: no literal-layer use of ξξξ; check the spelling against the lemma column of data/greek/ or data/lexicon/glosses/\n",
    });
  }, 60_000);

  it("answers -h, a missing lemma and unknown arguments", () => {
    const help = check(["-h"]);
    expect([help.code, help.stderr, help.stdout.split("\n")[0]]).toEqual([
      0,
      "",
      "Usage: npm run gsb:lint [-- -h|--help]",
    ]);
    expect(check(["--uses"])).toMatchObject({ code: 2, stdout: "" });
    expect(check(["--frob"])).toEqual({ code: 2, stdout: "", stderr: help.stdout });
  });
});
