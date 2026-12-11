// The database's SQL text on the committed data/, pinned by its SHA-256.
// See pinned.test.ts for what to do when it changes.

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { writeSql } from "./db.js";

const sha256 = (s: string): string => createHash("sha256").update(s).digest("hex");

describe("pinned outputs", () => {
  it("writes the database's SQL text unchanged", () => {
    expect(sha256([...writeSql({ say: () => {} })].join(""))).toBe(
      "7eb76cf8dd7ee6603886a8eaf9613370faa3f1cd1fe7487e254de2c27904a727"
    );
  }, 300_000);
});
