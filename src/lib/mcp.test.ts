import express from "express";
import { existsSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { failureLimiter } from "../council/auth.js";
import { openApi } from "./api.js";
import { mcpRouter } from "./mcp.js";
import { PROTOCOL_VERSIONS, TOOLS } from "./mcp-tools.js";
import { doctor } from "./mcp-cli.js";
import { GSB_DB, type SearchRun } from "./site.js";

/** The /search/ page's search (web/search.ts, tested there), as far as the API reads it. */
const search: SearchRun = (query) =>
  Promise.resolve({
    status: 200,
    search: {
      q: query.q,
      in: query.kind,
      results: {
        total: 1,
        page: Number(query.page),
        pages: 1,
        books: [{ english: "Genesis", count: 1 }],
        lemmas: [{ lemma: "κῆτος" }],
        hits: [
          {
            ref: "gen.1.21",
            label: "Genesis 1:21",
            href: "/study/genesis/1/#genesis-1-21",
            words: [6],
            greek: ["καὶ ἐποίησεν ὁ θεὸς τὰ ", "κήτη", " τὰ μεγάλα"],
            english: null,
          },
        ],
      },
    },
  });

/** A server with /mcp over API at a free port, and a way to stop it. */
async function serve(router: express.Router) {
  const app = express()
    .use("/mcp", router)
    .get("/mcp/", (_req, res) => res.type("html").send("<h1>the page</h1>"));
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp/`,
    close: () => server.close(),
  };
}

interface Reply {
  status: number;
  body: {
    id?: number;
    result?: {
      protocolVersion?: string;
      instructions?: string;
      tools?: { name: string }[];
      content?: { type: string; text: string }[];
      isError?: boolean;
    };
    error?: { code: number; message: string };
  };
}

describe("the MCP endpoint", () => {
  let url = "";
  let close = () => {};
  let n = 0;
  /** Posts one JSON-RPC request. */
  const rpc = async (method: string, params?: object): Promise<Reply> => {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++n, method, params }),
    });
    return { status: res.status, body: (await res.json()) as Reply["body"] };
  };
  /** Calls a tool and parses its JSON answer. */
  const call = async (name: string, args: object = {}) => {
    const { body } = await rpc("tools/call", { name, arguments: args });
    const text = body.result?.content?.[0].text ?? "";
    return {
      isError: body.result?.isError,
      text,
      json: () => JSON.parse(text) as Record<string, never>,
    };
  };

  beforeAll(async () => {
    if (!existsSync(GSB_DB)) throw new Error(`${GSB_DB} is missing: run \`make gsb/db\` first.`);
    ({ url, close } = await serve(mcpRouter(await openApi(GSB_DB, search))));
  }, 30_000);
  afterAll(() => close());

  it("initializes with the version the client asks for, and its instructions", async () => {
    const { status, body } = await rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect(status).toBe(200);
    expect(body.id).toBe(n);
    expect(body.result).toMatchObject({
      protocolVersion: "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "openlxx" },
    });
    expect(body.result?.instructions).toMatch(/CC0/);
    const newer = await rpc("initialize", { protocolVersion: "2099-01-01" });
    expect(newer.body.result?.protocolVersion).toBe(PROTOCOL_VERSIONS[0]);
  });

  it("acknowledges a notification with 202 and answers a ping", async () => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    });
    expect(res.status).toBe(202);
    expect((await rpc("ping")).body.result).toEqual({});
  });

  it("lists its tools", async () => {
    const { body } = await rpc("tools/list");
    expect(body.result?.tools?.map((t) => t.name)).toEqual(TOOLS.map((t) => t.name));
  });

  it("list_books: the books", async () => {
    const { isError, json } = await call("list_books");
    expect(isError).toBe(false);
    expect(json()).toMatchObject({ license: "CC0-1.0", books: expect.any(Array) });
    expect((json().books as { slug: string }[])[0].slug).toBe("genesis");
  });

  it("get_passage: verses without words, or with them", async () => {
    const plain = await call("get_passage", { book: "genesis", chapter: "1", verses: "1-2" });
    const verses = plain.json().verses as { ref: string; literal: string; words?: unknown }[];
    expect(verses.map((v) => v.ref)).toEqual(["gen.1.1", "gen.1.2"]);
    expect(verses[0].literal).toMatch(/beginning/);
    expect(verses[0].words).toBeUndefined();
    const full = await call("get_passage", { book: "gen", chapter: "1", verses: "1", words: true });
    expect((full.json().verses as { words: { lemma: string }[] }[])[0].words[1].lemma).toBe("ἀρχή");
  });

  it("search: verses by lemma", async () => {
    const { isError, json } = await call("search", { q: "κητος", kind: "lemma" });
    expect(isError).toBe(false);
    expect(json()).toMatchObject({ q: "κητος", kind: "lemma", page: 1, lemmas: ["κῆτος"] });
    expect((json().hits as { ref: string }[])[0].ref).toBe("gen.1.21");
  });

  it("lookup_lemma: senses, forms and verses", async () => {
    const { json } = await call("lookup_lemma", { lemma: "ἀρχή" });
    expect(json()).toMatchObject({ lemma: "ἀρχή", senses: expect.any(Array) });
    expect((json().verses as { refs: string[] }).refs[0]).toBe("gen.1.1");
  });

  it("answers a bad argument or a missing passage as a tool error the model can read", async () => {
    const missing = await call("get_passage", { book: "genesis", chapter: "51" });
    expect(missing).toMatchObject({ isError: true });
    expect(missing.json()).toMatchObject({ error: expect.stringMatching(/No such chapter/) });
    expect(await call("get_passage", { book: "genesis" })).toMatchObject({
      isError: true,
      text: "Give chapter as a string.",
    });
    expect(await call("search", { q: "λόγος", page: 0 })).toMatchObject({ isError: true });
  });

  it("answers an unknown tool, an unknown method and a batch with JSON-RPC errors", async () => {
    expect((await rpc("tools/call", { name: "delete_bible" })).body.error?.code).toBe(-32602);
    expect((await rpc("resources/list")).body.error?.code).toBe(-32601);
    const batch = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "[]",
    });
    expect(batch.status).toBe(400);
    const junk = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{",
    });
    expect(((await junk.json()) as Reply["body"]).error?.code).toBe(-32700);
  });

  it("passes its doctor, which fails on nothing listening with the fix", async () => {
    expect(await doctor(url)).toMatchObject({ ok: true });
    const down = await doctor("http://127.0.0.1:9/mcp/");
    expect(down.ok).toBe(false);
    expect(down.lines[0]).toMatch(/FAIL {2}initialize .*->/);
  });

  it("gives a browser the page, a stream request a 405, and CORS to any origin", async () => {
    const page = await fetch(url, { headers: { Accept: "text/html" } });
    expect(await page.text()).toMatch(/the page/);
    const stream = await fetch(url, { headers: { Accept: "text/event-stream" } });
    expect(stream.status).toBe(405);
    const preflight = await fetch(url, { method: "OPTIONS" });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe("*");
  });
});

describe("the MCP endpoint's limits", () => {
  it("refuses tool calls over the limit with a 429, and still answers without the database", async () => {
    const { url, close } = await serve(
      mcpRouter(
        await openApi(join(import.meta.dirname, "missing.sqlite")),
        failureLimiter(1, 60_000)
      )
    );
    try {
      const call = () =>
        fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: "list_books" },
          }),
        });
      const first = (await (await call()).json()) as Reply["body"];
      expect(first.result?.isError).toBe(true);
      expect(first.result?.content?.[0].text).toMatch(/database/);
      const second = await call();
      expect(second.status).toBe(429);
    } finally {
      close();
    }
  });
});
