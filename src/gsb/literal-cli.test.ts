// `--jobs`: check and redundant split by book over worker processes print
// what the one-process run prints.

import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { literal, literalJobs } from "./literal-cli.js";

const BOOKS = ["08-ruth", "29-song", "28-eccl"];

describe("--jobs", () => {
  const cwd = process.cwd();
  const data = resolve("data");
  let root = "";
  beforeAll(() => {
    // the repo's data, with only BOOKS' chapters in data/literal/
    root = mkdtempSync(join(tmpdir(), "gsb-literal-jobs-"));
    mkdirSync(join(root, "data", "literal"), { recursive: true });
    for (const f of readdirSync(data).filter((f) => f !== "literal")) {
      symlinkSync(join(data, f), join(root, "data", f));
    }
    for (const f of readdirSync(join(data, "literal"))) {
      if (!/^\d\d-/.test(f) || BOOKS.includes(f)) {
        symlinkSync(join(data, "literal", f), join(root, "data", "literal", f));
      }
    }
    process.chdir(root);
  });
  afterAll(() => {
    process.chdir(cwd);
    rmSync(root, { recursive: true, force: true });
  });

  it("check: the same output and exit code as in one process", async () => {
    const one = literal(["check", "--jobs", "1"]);
    expect(one.stdout).toContain("gsb-literal: data and generated text pass");
    expect(await literalJobs(["check", "--jobs", "3"])).toEqual(one);
  }, 120_000);

  it("redundant: the same findings in the same order as in one process", async () => {
    const args = ["redundant", "ruth", "song"];
    const one = literal([...args, "--jobs", "1"]);
    expect(one.stdout.split("\n").length).toBeGreaterThan(10);
    expect(await literalJobs([...args, "--jobs", "2"])).toEqual(one);
  }, 120_000);
});
