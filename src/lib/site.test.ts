import express from "express";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { audioHandler, parseGroups, siteHandler } from "./site.js";

describe("parseGroups", () => {
  it("takes the number of a word our text puts in, but whole numbers of English words (#452)", () => {
    const groups = [{ greek: [3, 3.001], readable: [1, 2] }];
    expect(parseGroups(JSON.stringify(groups))).toEqual(groups);
    expect(parseGroups('[{"greek":[3],"readable":[1.5]}]')).toBeNull();
    expect(parseGroups('[{"greek":["3"],"readable":[1]}]')).toBeNull();
  });
});

describe("siteHandler", () => {
  const dir = mkdtempSync(join(tmpdir(), "site-"));
  let base = "";
  let close = () => {};

  beforeAll(async () => {
    mkdirSync(join(dir, "assets"));
    writeFileSync(join(dir, "index.html"), "<h1>home</h1>");
    writeFileSync(join(dir, "assets", "app-abc.js"), "1");
    mkdirSync(join(dir, "audio"));
    writeFileSync(join(dir, "audio", "qeo3s.mp3"), "mp3");
    const app = express()
      .use("/audio/word", audioHandler(join(dir, "audio")))
      .use(siteHandler(dir));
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

  it("serves the word audio at /audio/word/, cached for a day", async () => {
    const res = await fetch(`${base}/audio/word/qeo3s.mp3`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("audio/mpeg");
    expect(res.headers.get("cache-control")).toBe("public, max-age=86400");
  });

  it("answers 404 for what is not there", async () => {
    expect((await fetch(`${base}/nope`)).status).toBe(404);
  });
});
