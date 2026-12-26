// The database's SQL text on the committed data/, pinned by its SHA-256.
// See pinned.test.ts for what to do when it changes.

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { writeSql } from "./db.js";

const sha256 = (s: string): string => createHash("sha256").update(s).digest("hex");

describe("pinned outputs", () => {
  it("writes the database's SQL text unchanged", () => {
    expect(sha256([...writeSql({ say: () => {} })].join(""))).toBe(
      "24fc3d0d8615fcd1e35c6e13c7afce07cf357f5451a3f26e195ed9df9adef8d0"
    );
  }, 300_000);
});
