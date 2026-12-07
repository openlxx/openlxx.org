// `npm run mcp -- doctor [URL]` (`make mcp/doctor`): checks that the MCP
// endpoint (./mcp.ts) at URL answers as a client would use it: initialize,
// tools/list and a tool call. URL defaults to this machine's server.
import { pathToFileURL } from "node:url";

const CMD = "npm run mcp --";
const LOCAL = `http://127.0.0.1:${process.env.PORT ?? "3000"}/mcp/`;

const usage = () =>
  `Usage: ${CMD} doctor [URL]   check the MCP endpoint at URL (default ${LOCAL})\n\n` +
  `For the live site: ${CMD} doctor https://openlxx.org/mcp/\n`;

/** One check's line: ok, or FAIL with what to do. */
type Line = string;

/** Runs the checks against URL; the lines to print, and whether all passed. */
export async function doctor(url: string): Promise<{ lines: Line[]; ok: boolean }> {
  const lines: Line[] = [];
  let id = 0;
  const rpc = async (method: string, params?: object) => {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    });
    const body = (await res.json()) as {
      result?: Record<string, unknown>;
      error?: { message: string };
    };
    if (!body.result) throw new Error(body.error?.message ?? `HTTP ${res.status}`);
    return body.result;
  };
  const check = async (what: string, run: () => Promise<string>, fix: string) => {
    try {
      lines.push(`  ok    ${what}: ${await run()}`);
      return true;
    } catch (error) {
      lines.push(`  FAIL  ${what} (${(error as Error).message}) -> ${fix}`);
      return false;
    }
  };
  const ok =
    (await check(
      "initialize",
      async () =>
        `protocol ${String((await rpc("initialize", { protocolVersion: "2025-06-18" })).protocolVersion)}`,
      url === LOCAL
        ? "start the server: `make run` (or `npm run dev`), after `make build`"
        : `check that ${url} is the endpoint and the site is up`
    )) &&
    (await check(
      "tools/list",
      async () =>
        ((await rpc("tools/list")).tools as { name: string }[]).map((t) => t.name).join(", "),
      "the endpoint answers but lists no tools: check the server's log"
    )) &&
    (await check(
      "tools/call list_books",
      async () => {
        const result = await rpc("tools/call", { name: "list_books", arguments: {} });
        const text = (result.content as { text: string }[])[0].text;
        if (result.isError) throw new Error(text);
        return `${(JSON.parse(text) as { books: unknown[] }).books.length} books`;
      },
      "build the database with `make gsb/db`, then restart the server"
    ));
  return { lines, ok };
}

async function main(args: readonly string[]): Promise<number> {
  if (args[0] !== "doctor" || args.length > 2) {
    process.stdout.write(usage());
    return args.length && !["-h", "--help"].includes(args[0]) ? 2 : 0;
  }
  const url = args[1] ?? LOCAL;
  console.log(`MCP endpoint: ${url}`);
  const { lines, ok } = await doctor(url);
  console.log(lines.join("\n"));
  return ok ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  process.exitCode = await main(process.argv.slice(2));
