// Renders the site's pages to static HTML after `vite build` (npm run
// build:web): reads the project's numbers from data/, renders the app with
// the server bundle, and writes build/web/index.html, so the page is complete
// without JavaScript and React hydrates it in the browser.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Stats } from "./src/stats.js";

const root = join(import.meta.dirname, "..");
const data = join(root, "data");
const out = join(root, "build", "web");

function tsvRows(path: string): string[][] {
  return readFileSync(path, "utf8")
    .split("\n")
    .slice(1)
    .filter(Boolean)
    .map((l) => l.split("\t"));
}

/** The numbers the homepage shows, from data/ as committed. */
export function readStats(): Stats {
  const books = tsvRows(join(data, "books.tsv")).filter((r) => r[4] === "OT");
  const stem = (r: string[]) => `${r[0]}-${r[1]}`;
  const transcribed = books.filter((r) => existsSync(join(data, "greek", `${stem(r)}.tsv`)));
  const greekWords = transcribed.reduce(
    (sum, r) => sum + tsvRows(join(data, "greek", `${stem(r)}.tsv`)).length,
    0
  );
  const literal = join(data, "literal");
  const literalChapters = readdirSync(literal, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^\d\d-/.test(d.name))
    .reduce(
      (sum, d) =>
        sum + readdirSync(join(literal, d.name)).filter((f) => /^(\d+|[A-Z])\.scm$/.test(f)).length,
      0
    );
  const audioSpellings = tsvRows(join(data, "audio", "words.tsv")).length;
  return {
    booksTranscribed: transcribed.length,
    booksTotal: books.length,
    greekWords,
    literalChapters,
    audioSpellings,
  };
}

async function main() {
  const stats = readStats();
  const { render } = (await import(
    pathToFileURL(join(root, "build", "web-ssr", "entry-server.js")).href
  )) as { render: (s: Stats) => string };
  const template = readFileSync(join(out, "index.html"), "utf8");
  // JSON inside <script>: escape "<" so the data can never close the tag.
  const json = JSON.stringify(stats).replace(/</g, "\\u003c");
  const html = template
    .replace("<!--app-html-->", render(stats))
    .replace("<!--app-data-->", `<script>window.__STATS__ = ${json};</script>`);
  writeFileSync(join(out, "index.html"), html);
  console.log("prerendered build/web/index.html", stats);
}

await main();
