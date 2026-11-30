import express from "express";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { siteHandler } from "./site.js";

describe("siteHandler", () => {
  const dir = mkdtempSync(join(tmpdir(), "site-"));
  let base = "";
  let close = () => {};

  beforeAll(async () => {
    mkdirSync(join(dir, "assets"));
    writeFileSync(join(dir, "index.html"), "<h1>home</h1>");
    writeFileSync(join(dir, "assets", "app-abc.js"), "1");
    const app = express().use(siteHandler(dir));
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    close = () => server.close();
  });
  afterAll(() => close());

  it("serves the homepage at / and revalidates it", async () => {
    const res = await fetch(`${base}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<h1>home</h1>");
    expect(res.headers.get("cache-control")).toBe("no-cache");
  });

  it("caches hashed assets for a year", async () => {
    const res = await fetch(`${base}/assets/app-abc.js`);
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  });

  it("answers 404 for what is not there", async () => {
    expect((await fetch(`${base}/nope`)).status).toBe(404);
  });
});
