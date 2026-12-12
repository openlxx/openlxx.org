// The page on /mcp/ (#134): how to connect an AI assistant to the MCP
// endpoint (src/lib/mcp.ts), its tools and what to ask, and the JSON API
// under it. Static: nothing hydrates. A browser's GET of the endpoint gets it.
import type { ReactNode } from "react";
import { CALLS_PER_MINUTE, TOOLS } from "../../src/lib/mcp-tools";
import { LINKS } from "./Layout";
import { API, MCP, OPENAPI_JSON } from "./page";

/** The endpoint as clients are given it. */
export const ENDPOINT = `https://openlxx.org${MCP}`;

/** Things to ask once it is connected. */
export const PROMPTS: readonly { id: string; text: ReactNode }[] = [
  {
    id: "gen-1",
    text: "Show me Genesis 1:1–3 in the Septuagint, the Greek beside the literal English.",
  },
  {
    id: "ketos",
    text: (
      <>
        Where does the Septuagint use <span lang="grc">κῆτος</span>, and how is it translated each
        time?
      </>
    ),
  },
  {
    id: "ps-22",
    text: "Parse every word of Psalm 22:1 in the Septuagint (Psalm 23:1 in English Bibles).",
  },
  {
    id: "arche",
    text: (
      <>
        What senses does the concordance give <span lang="grc">ἀρχή</span>, and why?
      </>
    ),
  },
  {
    id: "firmament",
    text: "Find “firmament” in the literal English and show the Greek word behind each use.",
  },
];

const json = (value: object) => JSON.stringify(value, null, 2);

const Code = ({
  children,
  label,
  copyLabel,
}: {
  children: string;
  label: string;
  copyLabel: string;
}) => (
  <div className="code-block">
    <div className="code-head">
      <span className="code-label">{label}</span>
      <button
        type="button"
        className="text-button copy-code"
        data-copy={children}
        aria-label={`Copy ${copyLabel}`}
      >
        Copy
      </button>
    </div>
    <pre>
      <code>{children}</code>
    </pre>
  </div>
);

/** A tool's arguments as a reader would write them: "book, chapter, verses (optional)". */
const args = (schema: { properties: object; required?: readonly string[] }) =>
  Object.keys(schema.properties)
    .map((name) => (schema.required?.includes(name) ? name : `${name} (optional)`))
    .join(", ") || "none";

export function McpPage() {
  return (
    <div className="reading data">
      <h1>Connect an AI assistant</h1>
      <p className="lede">
        Ask Claude or another AI assistant about the Septuagint and let it read the Greek Source
        Bible itself: the Greek word by word, the English, the concordance and search.
      </p>

      <section className="download" aria-labelledby="endpoint">
        <h2 id="endpoint">The MCP server</h2>
        <Code label="URL" copyLabel="MCP server URL">
          {ENDPOINT}
        </Code>
        <p>
          A remote <a href="https://modelcontextprotocol.io">MCP</a> server: give its address to
          your assistant and it can call the tools below. No account or key is needed, it only
          reads, and everything it returns is public domain (CC0).
        </p>
      </section>

      <h2 id="claude-code">Claude Code</h2>
      <p>
        Add it once, then type <code>/mcp</code> in Claude Code to check that it is connected:
      </p>
      <Code label="Shell" copyLabel="Claude Code command">
        {`claude mcp add --transport http openlxx ${ENDPOINT}`}
      </Code>

      <h2 id="claude">Claude on the web and Claude Desktop</h2>
      <ol>
        <li>
          Open <b>Settings</b>, then <b>Connectors</b>, and choose <b>Add custom connector</b>.
        </li>
        <li>
          Name it <b>OpenLXX</b> and paste <code>{ENDPOINT}</code> as its URL. Leave the
          authentication settings empty.
        </li>
        <li>In a conversation, enable OpenLXX from the tools menu.</li>
      </ol>
      <p>A connector added on claude.ai shows in Claude Desktop under the same account.</p>

      <h2 id="other-clients">Other clients</h2>
      <p>
        Any client that speaks MCP&rsquo;s Streamable HTTP transport takes the address as it is. In
        VS Code, in <code>.vscode/mcp.json</code>:
      </p>
      <Code label="JSON" copyLabel="VS Code MCP config">
        {json({ servers: { openlxx: { type: "http", url: ENDPOINT } } })}
      </Code>
      <p>
        In Cursor, in <code>~/.cursor/mcp.json</code>:
      </p>
      <Code label="JSON" copyLabel="Cursor MCP config">
        {json({ mcpServers: { openlxx: { url: ENDPOINT } } })}
      </Code>
      <p>
        A client that only runs local servers can reach it through{" "}
        <a href="https://www.npmjs.com/package/mcp-remote">mcp-remote</a>, which needs Node.js:
      </p>
      <Code label="JSON" copyLabel="mcp-remote config">
        {json({ mcpServers: { openlxx: { command: "npx", args: ["mcp-remote", ENDPOINT] } } })}
      </Code>

      <h2 id="tools">The tools</h2>
      <div className="table-scroll" role="region" aria-labelledby="tools" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Tool</th>
              <th scope="col">Arguments</th>
              <th scope="col">What it gives</th>
            </tr>
          </thead>
          <tbody>
            {TOOLS.map((t) => (
              <tr key={t.name}>
                <th scope="row">
                  <code>{t.name}</code>
                </th>
                <td>{args(t.inputSchema)}</td>
                <td>{t.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        The readable English is there only where the review council has accepted it, as on the
        reading pages. Verses are numbered as in the Septuagint, and each one says its number in
        English Bibles where that differs.
      </p>

      <h2 id="ask">Example prompts</h2>
      <ul>
        {PROMPTS.map((p) => (
          <li key={p.id}>{p.text}</li>
        ))}
      </ul>

      <h2 id="api">The JSON API</h2>
      <p>
        The tools answer from a public JSON API, which you can call from your own code, with no key
        and from any origin:
      </p>
      <Code label="Shell" copyLabel="curl example">
        {`curl https://openlxx.org${API}books/genesis/1/1-3`}
      </Code>
      <ul>
        <li>
          <a href={API}>{API}</a>: the routes.
        </li>
        <li>
          <a href={OPENAPI_JSON}>openapi.json</a>: the API as OpenAPI 3.1, for Swagger UI, Postman
          or a generated client.
        </li>
        <li>
          <a href={`${LINKS.repo}#the-api`}>The API&rsquo;s documentation</a>, with every
          answer&rsquo;s shape.
        </li>
        <li>
          For everything at once, <a href={LINKS.data}>download the database</a>.
        </li>
      </ul>

      <h2 id="limits">Limits and license</h2>
      <p>
        Each address may make {CALLS_PER_MINUTE} tool calls a minute; an assistant that goes over is
        asked to wait a minute. What the server returns is public domain under{" "}
        <a href={LINKS.cc0}>CC0 1.0</a>: quote it, store it and build on it, with no permission or
        attribution needed.
      </p>
    </div>
  );
}
