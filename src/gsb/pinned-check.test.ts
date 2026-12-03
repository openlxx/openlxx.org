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
      "21304d1c698510da16a1528371fb4527b38aa470ee064c7bfa2dcc1278af65c8",
    ]);
  }, 300_000);
});
