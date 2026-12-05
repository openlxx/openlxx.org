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
      "9a956e6e23554d5c5498919f1e74ca6708f9f117f626dd9bd64120c848c156e9",
    ]);
  }, 300_000);
});
