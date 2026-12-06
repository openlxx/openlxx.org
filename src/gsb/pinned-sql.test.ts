// The database's SQL text on the committed data/, pinned by its SHA-256.
// See pinned.test.ts for what to do when it changes.

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { writeSql } from "./db.js";

const sha256 = (s: string): string => createHash("sha256").update(s).digest("hex");

describe("pinned outputs", () => {
  it("writes the database's SQL text unchanged", () => {
    expect(sha256([...writeSql({ say: () => {} })].join(""))).toBe(
      "537f5d265137dd0747e842e87b55226b460074390a2d2d6db36fba2fc345fae5"
    );
  }, 300_000);
});
