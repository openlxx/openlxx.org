// The database's SQL text on the committed data/, pinned by its SHA-256.
// See pinned.test.ts for what to do when it changes.

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { writeSql } from "./db.js";

const sha256 = (s: string): string => createHash("sha256").update(s).digest("hex");

describe("pinned outputs", () => {
  it("writes the database's SQL text unchanged", () => {
    expect(sha256([...writeSql({ say: () => {} })].join(""))).toBe(
      "efda5b53484c3234bb870bf9d6314a61a6a6f60d923ec3576c25e9065fd30b2a"
    );
  }, 300_000);
});
