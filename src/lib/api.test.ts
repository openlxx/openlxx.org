import express from "express";
import { existsSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type ApiBook, type ApiVerse, LEMMA_PAGE, loadApi, verseRange } from "./api.js";
import { OPENAPI } from "./openapi.js";
import { GSB_DB } from "./site.js";

describe("verseRange", () => {
  const labels = ["1", "2", "3", "4-5", "6"];
  it("finds a verse, a range and a label that is itself a range", () => {
    expect(verseRange(labels, "2")).toEqual([1, 1]);
    expect(verseRange(labels, "1-3")).toEqual([0, 2]);
    expect(verseRange(labels, "4-5")).toEqual([3, 3]);
    expect(verseRange(labels, "3-6")).toEqual([2, 4]);
  });
  it("refuses a missing verse, a backward range and junk", () => {
    expect(verseRange(labels, "7")).toBeNull();
    expect(verseRange(labels, "3-1")).toBeNull();
    expect(verseRange(labels, "1-2-3")).toBeNull();
    expect(verseRange(labels, "-")).toBeNull();
  });
});

describe("the read API", () => {
  let base = "";
  let close = () => {};
  /** Every field an answer may have, for the checks below. */
  interface Body {
    error: string;
    license: string;
    routes: Record<string, string>;
    books: ApiBook[];
    book: Partial<ApiBook>;
    verses: ApiVerse[];
  }
  interface Lemma {
    senses: { sense: string; gloss: string }[];
    uses: number;
    forms: { form: string; uses: number }[];
    verses: { total: number; page: number; pages: number; refs: string[] };
  }
  const lemma = async (path: string) => (await (await fetch(`${base}${path}`)).json()) as Lemma;
  const get = async (path: string) => {
    const res = await fetch(`${base}${path}`);
    return { status: res.status, headers: res.headers, body: (await res.json()) as Body };
  };
  beforeAll(async () => {
    if (!existsSync(GSB_DB)) throw new Error(`${GSB_DB} is missing: run \`make gsb/db\` first.`);
    const app = express().use("/api/v1", await loadApi());
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    close = () => server.close();
  }, 30_000);
  afterAll(() => close());

  it("lists its routes, with the license, open to any origin", async () => {
    const { status, headers, body } = await get("/api/v1/");
    expect(status).toBe(200);
    expect(headers.get("access-control-allow-origin")).toBe("*");
    expect(body).toMatchObject({ license: "CC0-1.0", routes: { books: "/api/v1/books" } });
  });

  it("lists the books with their chapters' verse counts", async () => {
    const { body } = await get("/api/v1/books");
    const genesis = body.books[0];
    expect(genesis).toMatchObject({ id: "gen", slug: "genesis", english: "Genesis" });
    expect(genesis.chapters).toHaveLength(50);
    expect(genesis.chapters[0]).toEqual({ chapter: "1", verses: 31 });
  });

  it("gives a chapter word by word, by slug or by id", async () => {
    const { status, body } = await get("/api/v1/books/genesis/1");
    expect(status).toBe(200);
    expect(body.book).toMatchObject({ id: "gen", slug: "genesis" });
    expect(body.verses).toHaveLength(31);
    const [first] = body.verses;
    expect(first).toMatchObject({ ref: "gen.1.1", verse: "1", english: "genesis.1.1" });
    expect(first.words[0]).toMatchObject({ id: "gen.1.1#1", n: 1, word: "ΕΝ", lemma: "ἐν" });
    expect(first.words[1]).toMatchObject({ lemma: "ἀρχή", morph: expect.any(String) });
    expect(first.literal?.text).toMatch(/beginning/);
    expect(first.literal?.segments[0].words).toEqual(expect.arrayContaining([1]));
    expect((await get("/api/v1/books/gen/1")).body.verses).toHaveLength(31);
  });

  it("gives a verse or a range of a chapter", async () => {
    expect(
      (await get("/api/v1/books/genesis/1/3")).body.verses.map((v: { ref: string }) => v.ref)
    ).toEqual(["gen.1.3"]);
    const range = (await get("/api/v1/books/genesis/1/2-4")).body.verses;
    expect(range.map((v: { verse: string }) => v.verse)).toEqual(["2", "3", "4"]);
  });

  it("gives our text, and each word of Swete's it leaves out (#452)", async () => {
    const [v4] = (await get("/api/v1/books/genesis/2/4")).body.verses;
    expect(v4.words.map((w: { n: number }) => w.n)).not.toContain(13);
    expect(v4.departures).toEqual([
      {
        n: 13,
        status: "omitted",
        swete: "Κύριος",
        rule: "#222 rule 2",
        witness: expect.any(String),
      },
    ]);
    const [v7] = (await get("/api/v1/books/job/36/7")).body.verses;
    expect([v7.greek, v7.words, v7.literal]).toEqual(["", [], null]);
    expect(v7.departures.length).toBeGreaterThan(5);
  });

  it("answers an unknown book, chapter, verse or route with a JSON 404", async () => {
    for (const path of [
      "/api/v1/books/nowhere/1",
      "/api/v1/books/genesis/51",
      "/api/v1/books/genesis/1/99",
      "/api/v1/nothing",
    ]) {
      const { status, body } = await get(path);
      expect(status, path).toBe(404);
      expect(body.error, path).toEqual(expect.any(String));
    }
  });

  it("gives a lemma's senses, forms and verses", async () => {
    const body = await lemma(`/api/v1/lemmas/${encodeURIComponent("ἀρχή")}`);
    expect(body.senses[0]).toMatchObject({ sense: "beginning", gloss: "beginning" });
    expect(body.uses).toBeGreaterThan(100);
    expect(body.forms[0]).toEqual({ form: expect.any(String), uses: expect.any(Number) });
    expect(body.verses).toMatchObject({ page: 1, pages: 1 });
    expect(body.verses.refs[0]).toBe("gen.1.1");
    expect((await get("/api/v1/lemmas/nothing")).status).toBe(404);
  });

  it("pages a common lemma's verses", async () => {
    const body = await lemma(`/api/v1/lemmas/${encodeURIComponent("θεός")}?page=2`);
    expect(body.verses.page).toBe(2);
    expect(body.verses.pages).toBeGreaterThan(2);
    expect(body.verses.refs).toHaveLength(LEMMA_PAGE);
  });
});

describe("the OpenAPI description", () => {
  it("has every route of the API and no other", async () => {
    const router = await loadApi(GSB_DB, () => Promise.resolve({ status: 200, search: {} }));
    const routes = router.stack
      .flatMap((layer) => layer.route?.path ?? [])
      .map((p) => (p as string).replace(/:(\w+)/g, "{$1}"))
      .sort();
    expect(routes).toEqual(Object.keys(OPENAPI.paths).sort());
  });

  it("is served as JSON", async () => {
    const app = express().use(
      "/api/v1",
      await loadApi(join(import.meta.dirname, "missing.sqlite"))
    );
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    try {
      const res = await fetch(
        `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/openapi.json`
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ openapi: "3.1.0" });
    } finally {
      server.close();
    }
  });
});

describe("the read API without the database", () => {
  it("answers 503 and says why", async () => {
    const app = express().use(
      "/api/v1",
      await loadApi(join(import.meta.dirname, "missing.sqlite"))
    );
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    try {
      const res = await fetch(
        `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/books`
      );
      expect(res.status).toBe(503);
      expect(((await res.json()) as { error: string }).error).toMatch(/database/);
    } finally {
      server.close();
    }
  });
});
