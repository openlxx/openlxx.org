import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TOOLS } from "../src/lib/mcp-tools.js";
import { App, head } from "./src/App.js";
import { ENDPOINT } from "./src/Mcp.js";

describe("the MCP page", () => {
  const html = renderToString(<App page={{ kind: "mcp" }} />);

  it("gives the endpoint and how to add it to Claude Code", () => {
    expect(ENDPOINT).toBe("https://openlxx.org/mcp/");
    expect(html).toContain(`claude mcp add --transport http openlxx ${ENDPOINT}`);
  });

  it("lists every tool the server offers, with its arguments", () => {
    for (const t of TOOLS) expect(html).toContain(`<code>${t.name}</code>`);
    expect(html).toContain("book, chapter, verses (optional), words (optional)");
  });

  it("links the API and its OpenAPI description, under Data in the masthead", () => {
    expect(html).toContain('href="/api/v1/openapi.json"');
    expect(html).toContain('<a href="/data/" aria-current="page">');
    expect(head({ kind: "mcp" }).title).toMatch(/^Connect an AI assistant/);
  });
});
