// The MCP endpoint (#134, part of #131): a remote MCP server at /mcp/ whose
// tools answer from the public API (./api.ts). It speaks the Streamable HTTP
// transport without sessions or streams: each POST is one JSON-RPC message
// answered with one JSON body, which is all a read-only server needs, so no
// SDK. A browser's GET falls through to the page that says how to connect
// (web/src/Mcp.tsx).
import express from "express";
import { failureLimiter } from "../council/auth.js";
import type { Api, ApiAnswer, ApiVerse } from "./api.js";
import { CALLS_PER_MINUTE, INSTRUCTIONS, PROTOCOL_VERSIONS, TOOLS } from "./mcp-tools.js";

type Args = Readonly<Record<string, unknown>>;

/** ARGS[NAME] as a string, or an error that says what to give. */
const text = (args: Args, name: string, required = true): string | Error => {
  const v = args[name];
  if (typeof v === "string" && v.trim()) return v.trim();
  if (v === undefined && !required) return "";
  return new Error(`Give ${name} as a string.`);
};
const page = (args: Args): number | Error => {
  const v = args.page ?? 1;
  return Number.isInteger(v) && (v as number) >= 1
    ? (v as number)
    : new Error("Give page as a whole number from 1.");
};

/** Runs tool NAME with ARGS against API; undefined when there is no such tool. */
export async function callTool(
  api: Api,
  name: string,
  args: Args
): Promise<ApiAnswer | Error | undefined> {
  switch (name) {
    case "list_books":
      return api.books();
    case "get_passage": {
      const [book, chapter, verses] = [
        text(args, "book"),
        text(args, "chapter"),
        text(args, "verses", false),
      ];
      for (const v of [book, chapter, verses]) if (v instanceof Error) return v;
      const answer = await api.passage(
        book as string,
        chapter as string,
        (verses as string) || undefined
      );
      if (answer.status !== 200 || args.words === true) return answer;
      const plain = (answer.body.verses as readonly ApiVerse[]).map(
        ({ ref, verse, swete, english, greek, literal, readable }) => ({
          ref,
          verse,
          swete,
          english,
          greek,
          literal: literal?.text ?? null,
          readable,
        })
      );
      return { ...answer, body: { ...answer.body, verses: plain } };
    }
    case "search": {
      const [q, kind, at] = [text(args, "q"), text(args, "kind", false), page(args)];
      for (const v of [q, kind, at]) if (v instanceof Error) return v;
      return api.search
        ? api.search(q as string, kind as string, at as number)
        : new Error("Search is not available on this server.");
    }
    case "lookup_lemma": {
      const [lemma, at] = [text(args, "lemma"), page(args)];
      for (const v of [lemma, at]) if (v instanceof Error) return v;
      return api.lemma(lemma as string, at as number);
    }
    default:
      return undefined;
  }
}

/** A JSON-RPC request or notification, as far as this server reads it. */
interface Message {
  readonly jsonrpc?: unknown;
  readonly id?: string | number | null;
  readonly method?: unknown;
  readonly params?: {
    readonly protocolVersion?: unknown;
    readonly name?: unknown;
    readonly arguments?: unknown;
  };
}

/**
 * The /mcp/ routes over API. Every address may make CALLS_PER_MINUTE tool
 * calls a minute (req.ip: nginx's visitor behind `trust proxy`).
 */
export function mcpRouter(
  api: Api,
  calls = failureLimiter(CALLS_PER_MINUTE, 60_000)
): express.Router {
  const reply = (res: express.Response, id: Message["id"], result: object) =>
    res.json({ jsonrpc: "2.0", id, result });
  const error = (
    res: express.Response,
    status: number,
    id: Message["id"],
    code: number,
    message: string
  ) => res.status(status).json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

  return express
    .Router()
    .use((_req, res, next) => {
      res.set({
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
        "Access-Control-Allow-Headers":
          "Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id",
        "Cache-Control": "no-store",
      });
      next();
    })
    .options("/", (_req, res) => res.sendStatus(204))
    .get("/", (req, res, next) => {
      // A browser gets the page on how to connect; a client asking for a stream is told there is none.
      if (req.accepts(["text/html", "text/event-stream"]) === "text/html") return next("router");
      res.set("Allow", "POST").sendStatus(405);
    })
    .post("/", express.json({ limit: "64kb" }), async (req, res) => {
      const message = req.body as Message | unknown[] | undefined;
      if (!message || typeof message !== "object" || Array.isArray(message))
        return error(
          res,
          400,
          null,
          -32600,
          "Send one JSON-RPC message per request; batches are not supported."
        );
      const { jsonrpc, id, method, params } = message;
      if (jsonrpc !== "2.0" || typeof method !== "string") {
        // A response or a malformed message: nothing to answer.
        return id === undefined
          ? res.sendStatus(202)
          : error(res, 400, id, -32600, "Not a JSON-RPC 2.0 request.");
      }
      if (id === undefined) return res.sendStatus(202); // a notification
      const version = req.get("Mcp-Protocol-Version");
      if (version && !PROTOCOL_VERSIONS.includes(version))
        return error(
          res,
          400,
          id,
          -32600,
          `Unsupported protocol version ${version}; this server speaks ${PROTOCOL_VERSIONS.join(", ")}.`
        );
      switch (method) {
        case "initialize": {
          const asked = params?.protocolVersion;
          return reply(res, id, {
            protocolVersion:
              typeof asked === "string" && PROTOCOL_VERSIONS.includes(asked)
                ? asked
                : PROTOCOL_VERSIONS[0],
            capabilities: { tools: {} },
            serverInfo: {
              name: "openlxx",
              title: "The Greek Source Bible",
              version: "1.0.0",
              websiteUrl: "https://openlxx.org/mcp/",
            },
            instructions: INSTRUCTIONS,
          });
        }
        case "ping":
          return reply(res, id, {});
        case "tools/list":
          return reply(res, id, { tools: TOOLS });
        case "tools/call": {
          const key = `mcp:${req.ip}`;
          if (calls.blocked(key))
            return error(
              res,
              429,
              id,
              -32000,
              `Too many tool calls: ${CALLS_PER_MINUTE} a minute. Wait a minute and try again.`
            );
          calls.fail(key);
          const name = String(params?.name ?? "");
          const args = params?.arguments;
          const answer = await callTool(
            api,
            name,
            args && typeof args === "object" ? (args as Args) : {}
          );
          if (!answer)
            return error(res, 200, id, -32602, `No tool ${name}; tools/list lists them.`);
          const [isError, body] =
            answer instanceof Error
              ? [true, answer.message]
              : [answer.status !== 200, JSON.stringify(answer.body)];
          return reply(res, id, { content: [{ type: "text", text: body }], isError });
        }
        default:
          return error(res, 200, id, -32601, `No method ${method}: this server has tools only.`);
      }
    })
    .use((_req, res) => res.set("Allow", "POST").sendStatus(405))
    .use(((err, _req, res, next) => {
      // express.json's errors: a body that is not JSON, or too large.
      if (!(err as { type?: string }).type) return next(err);
      error(
        res,
        (err as { status?: number }).status ?? 400,
        null,
        -32700,
        "The body is not JSON (or over 64 kB)."
      );
    }) satisfies express.ErrorRequestHandler);
}
