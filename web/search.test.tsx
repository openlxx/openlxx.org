import express from "express";
import { existsSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadApi } from "../src/lib/api.js";
import { searchHandler } from "../src/lib/site.js";
import { openSearch, type SearchRun } from "./search.js";
import { App } from "./src/App.js";

const DB = join(import.meta.dirname, "..", "build", "gsb", "gsb.sqlite");

describe("search", () => {
  let run: SearchRun;
  let base = "";
  let close = () => {};
  beforeAll(async () => {
    if (!existsSync(DB)) throw new Error(`${DB} is missing: run \`make gsb/db\` first.`);
    run = await openSearch(DB);
    const app = express()
      .get(
        "/search/",
        searchHandler(async (query) => {
          const { status, search } = await run(query);
          return { status, html: renderToString(<App page={{ kind: "search", search }} />) };
        })
      )
      .use("/api/v1", await loadApi(DB, run));
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    close = () => server.close();
  }, 30_000);
  afterAll(() => close());

  it("finds a lemma typed without accents, every form marked", async () => {
    const { status, search } = await run({ q: "κητος", kind: "lemma" });
    expect(status).toBe(200);
    const r = search.results!;
    expect(r.lemmas).toEqual([{ lemma: "κῆτος", href: "/concordance/κῆτος/" }]);
    expect(r.hits[0]).toMatchObject({
      href: "/study/genesis/1/#genesis-1-21",
      label: "Genesis 1:21",
    });
    expect(r.hits[0].greek[1]).toBe("κήτη");
    expect(r.hits[0]).toMatchObject({ ref: "gen.1.21", words: [6] });
    expect(r.hits.map((h) => h.label)).toContain("Jonah 2:1");
  });

  it("finds no unaccepted readable English (#161)", async () => {
    // "corresponding" was only in Genesis's readable drafts, removed in #87.
    const r = (await run({ q: "corresponding", kind: "english" })).search.results!;
    expect(r.total).toBe(0);
  });

  it("finds an English word and marks it", async () => {
    const r = (await run({ q: "Firmament", kind: "english" })).search.results!;
    expect(r.total).toBeGreaterThan(0);
    expect(r.hits[0].label).toBe("Genesis 1:6");
    expect(r.hits[0].english![1]).toBe("firmament");
  });

  it("finds a form as printed, accents and case optional, and by prefix", async () => {
    const r = (await run({ q: "ΚΗΤΗ" })).search;
    expect(r.in).toBe("greek");
    expect(r.results!.hits.map((h) => h.label)).toContain("Genesis 1:21");
    expect(r.results!.hits.every((h) => h.greek.includes("κήτη"))).toBe(true);
    const prefix = (await run({ q: "κητ*", kind: "greek" })).search.results!;
    expect(prefix.total).toBeGreaterThan(r.results!.total);
  });

  it("caps and pages the results", async () => {
    const first = (await run({ q: "καί" })).search.results!;
    expect(first.hits).toHaveLength(100);
    expect(first.pages).toBe(Math.ceil(first.total / 100));
    const last = (await run({ q: "καί", page: "99999" })).search.results!;
    expect(last.page).toBe(first.pages);
    expect(last.hits.length).toBeLessThanOrEqual(100);
  });

  it("answers an empty query with the form alone", async () => {
    const { status, search } = await run({ q: "  " });
    expect(status).toBe(200);
    expect(search.results).toBeUndefined();
    const res = await fetch(`${base}/search/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('<label for="q">');
  });

  it.each(['"', "*", "NEAR(", "a OR", "'; drop", "κῆτος) OR (θεός", "-x", "^", "μήν (II"])(
    "answers hostile input %j with a page",
    async (q) => {
      for (const kind of ["greek", "lemma", "english"]) {
        const res = await fetch(`${base}/search/?${new URLSearchParams({ q, kind })}`);
        expect(res.status).toBe(200);
        expect(await res.text()).toContain('role="search"');
      }
    }
  );

  describe("as JSON (#133)", () => {
    interface Found {
      error: string;
      kind: string;
      total: number;
      page: number;
      pages: number;
      lemmas: string[];
      hits: { ref: string; label: string; words: number[]; english: string[] | null }[];
    }
    const api = async (query: string) => {
      const res = await fetch(`${base}/api/v1/search?${query}`);
      return { status: res.status, body: (await res.json()) as Found };
    };

    it("gives a lemma's verses with the matched words' numbers", async () => {
      const { status, body } = await api(`q=${encodeURIComponent("κητος")}&kind=lemma`);
      expect(status).toBe(200);
      expect(body).toMatchObject({ kind: "lemma", lemmas: ["κῆτος"], page: 1, license: "CC0-1.0" });
      expect(body.hits[0]).toMatchObject({ ref: "gen.1.21", label: "Genesis 1:21", words: [6] });
    });

    it("finds English, guessing the kind, and pages", async () => {
      const { body } = await api("q=God&page=2");
      expect(body).toMatchObject({ kind: "english", page: 2 });
      expect(body.pages).toBeGreaterThan(2);
      expect(body.hits[0].words).toEqual([]);
      expect(body.hits[0].english?.length).toBeGreaterThan(1);
    });

    it("refuses an empty query or an unknown kind with a 400 that says what to send", async () => {
      for (const query of ["", "q=%21%21", "q=God&kind=hebrew"]) {
        const { status, body } = await api(query);
        expect(status, query).toBe(400);
        expect(body.error, query).toMatch(/q|kind/);
      }
    });
  });

  it("says nothing matched, honestly", async () => {
    const html = await (await fetch(`${base}/search/?q=zzzzqx&kind=english`)).text();
    expect(html).toContain("No verse has “zzzzqx” in the English.");
  });

  it("tells the operator to build a missing database, and the reader to try again", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const missing = await openSearch("/nonexistent/gsb.sqlite");
    expect(log.mock.calls[0][0]).toMatch(/make gsb\/db/);
    log.mockRestore();
    const { status, search } = await missing({ q: "κητος" });
    expect(status).toBe(503);
    const html = renderToString(<App page={{ kind: "search", search }} />);
    expect(html).toContain("Couldn&#x27;t search right now.");
    expect(html).toContain("Try again");
  });
});
