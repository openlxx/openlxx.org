// Renders the site's pages to static HTML after `vite build` (npm run
// build:web): the homepage's numbers from data/, the reading text from the
// database (build/gsb/gsb.sqlite, made by `make gsb/db`). Each page is
// rendered with the server bundle and written to build/web/<path>/index.html
// with its data embedded, so it is complete without JavaScript and React
// hydrates it in the browser.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { readReading } from "./reading.js";
import { readStudy } from "./study.js";
import { assembleConcordance, concordancePages, lemmaLinks } from "./concordance.js";
import {
  chapterHref,
  CONCORDANCE,
  READ,
  STUDY,
  studyHref,
  toStudy,
  type Book,
  type Page,
} from "./src/page.js";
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

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function main() {
  const db = join(root, "build", "gsb", "gsb.sqlite");
  if (!existsSync(db)) {
    console.error(`${db} is missing: run \`make gsb/db\` first (or \`make build\`, which does).`);
    process.exit(1);
  }
  const stats = readStats();
  const { books, chapters } = await readReading(db);
  const study = await readStudy(db, chapters);
  const studyBooks = books.map((b): Book => ({
    ...b,
    href: toStudy(b.href),
    chapters: b.chapters.map((c) => ({ ...c, href: toStudy(c.href) })),
  }));
  const entries = assembleConcordance(study);
  const pages: [string, Page][] = [
    ["index.html", { kind: "home", stats }],
    [join(READ, "index.html"), { kind: "books", books }],
    ...books
      .filter((b) => b.chapters.length)
      .map((book): [string, Page] => [join(book.href, "index.html"), { kind: "book", book }]),
    ...chapters.map((chapter): [string, Page] => [
      join(chapterHref(chapter.book.slug, chapter.label), "index.html"),
      { kind: "chapter", chapter },
    ]),
    ...study.map((chapter): [string, Page] => [
      join(studyHref(chapter.book.slug, chapter.label), "index.html"),
      { kind: "study", chapter },
    ]),
    [join(STUDY, "index.html"), { kind: "books", books: studyBooks, study: true }],
    ...studyBooks
      .filter((b) => b.chapters.length)
      .map((book): [string, Page] => [
        join(book.href, "index.html"),
        { kind: "book", book, study: true },
      ]),
    [join(CONCORDANCE, "index.html"), { kind: "concordance", lemmas: lemmaLinks(entries) }],
    ...[...concordancePages(entries)].map(([href, lemmas]): [string, Page] => [
      join(decodeURIComponent(href), "index.html"),
      { kind: "lemma", entries: lemmas },
    ]),
  ];
  const { render, head } = (await import(
    pathToFileURL(join(root, "build", "web-ssr", "entry-server.js")).href
  )) as { render: (p: Page) => string; head: (p: Page) => { title: string; description: string } };
  const template = readFileSync(join(out, "index.html"), "utf8");
  for (const [path, page] of pages) {
    const { title, description } = head(page);
    const file = join(out, path);
    mkdirSync(dirname(file), { recursive: true });
    // A study page's data is written beside it and fetched, not embedded a
    // second time: its words are already in the HTML.
    // The concordance is static: its pages are big and nothing on them needs React.
    let embed: Page | { fetch: string } | null =
      page.kind === "concordance" || page.kind === "lemma" ? null : page;
    if (page.kind === "study") {
      const href = `${studyHref(page.chapter.book.slug, page.chapter.label)}chapter.json`;
      writeFileSync(join(out, href), JSON.stringify(page));
      embed = { fetch: href };
    }
    // JSON inside <script>: escape "<" so the data can never close the tag.
    const json = JSON.stringify(embed).replace(/</g, "\\u003c");
    const html = template
      .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
      .replace(
        /(<meta\s+name="description"\s+content=")[^"]*"/,
        (_, open) => `${open}${escapeHtml(description)}"`
      )
      .replace("<!--app-html-->", () => render(page))
      .replace("<!--app-data-->", () => `<script>window.__PAGE__ = ${json};</script>`);
    writeFileSync(file, html);
  }
  console.log(`prerendered ${pages.length} pages into build/web/`, stats);
}

await main();
