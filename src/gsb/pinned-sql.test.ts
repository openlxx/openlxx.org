// The database's SQL text on the committed data/, pinned by its SHA-256.
// See pinned.test.ts for what to do when it changes.

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { writeSql } from "./db.js";

const sha256 = (s: string): string => createHash("sha256").update(s).digest("hex");

describe("pinned outputs", () => {
  it("writes the database's SQL text unchanged", () => {
    expect(sha256([...writeSql({ say: () => {} })].join(""))).toBe(
      "731f62bd4b735b65740c4120d3280763e3f2543be7ee0e39210718f64345999d"
    );
  }, 300_000);
});
