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
      "b3b53ba533cc342842771d039d007a93c2f0231d88dff888db000c2dcd759b4d",
    ]);
  }, 300_000);
});
