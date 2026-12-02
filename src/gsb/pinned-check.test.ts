// The literal check's report on Genesis, pinned by its SHA-256.
// See pinned.test.ts for what to do when it changes.

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { literal } from "./literal-cli.js";

const sha256 = (s: string): string => createHash("sha256").update(s).digest("hex");

describe("pinned outputs", () => {
  it("reports the literal check of Genesis unchanged", () => {
    const chapters = Array.from({ length: 50 }, (_, i) => String(i + 1));
    const { stdout, stderr, code } = literal(["check", "gen", ...chapters]);
    expect([code, stderr, sha256(stdout)]).toEqual([
      0,
      "",
      "58c755ebffd0d639f60977a784c2efe51a4abcdc79d63705ddf0708fbc4ea990",
    ]);
  }, 300_000);
});
