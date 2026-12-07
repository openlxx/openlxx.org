// Renders the site's pages to static HTML after `vite build` (npm run
// build:web): the homepage's numbers from data/, the reading text from the
// database (build/gsb/gsb.sqlite, made by `make gsb/db`). Each page is
// rendered with the server bundle and written to build/web/<path>/index.html
// with its data embedded, so it is complete without JavaScript and React
// hydrates it in the browser.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readReading } from "./reading.js";
import { readStudy } from "./study.js";
import { readListen } from "./listen.js";
import { publishData } from "./data.js";
import {
  concordance,
  concordanceLetters,
  concordancePages,
  lemmaBookPages,
  letterLinks,
} from "./concordance.js";
import {
  chapterHref,
  CONCORDANCE,
  concordanceLetterHref,
  DATA,
  MCP,
  LISTEN,
  READ,
  STUDY,
  studyHref,
  chapterJson,
  toStudy,
  type Book,
  type Page,
} from "./src/page.js";
import type { Stats } from "./src/stats.js";

const root = join(import.meta.dirname, "..");
const data = join(root, "data");
// BUILD_DIR builds elsewhere: make deploy/build stages the whole build there.
const build = resolve(root, process.env.BUILD_DIR ?? "build");
const out = join(build, "web");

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
        sum + readdirSync(join(literal, d.name)).filter((f) => /^\d+\.yaml$/.test(f)).length,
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
  const db = join(build, "gsb", "gsb.sqlite");
  if (!existsSync(db)) {
    console.error(`${db} is missing: run \`make gsb/db\` first (or \`make build\`, which does).`);
    process.exit(1);
  }
  const stats = readStats();
  const { books, chapters } = await readReading(db);
  const studyBooks = books.map((b): Book => ({
    ...b,
    href: toStudy(b.href),
    chapters: b.chapters.map((c) => ({ ...c, href: toStudy(c.href) })),
  }));
  const listen = await readListen(db, join(data, "audio", "word"));
  const download = await publishData(db, join(data, "schema.sql"), out);
  const ssr = join(build, "web-ssr");
  const { pageHtml } = (await import(pathToFileURL(join(ssr, "entry-server.js")).href)) as {
    pageHtml: (template: string, page: Page, embed: Page | { fetch: string } | null) => string;
  };
  const template = readFileSync(join(out, "index.html"), "utf8");
  // Kept for the server, which renders the search page (src/lib/site.ts):
  // the homepage is written over build/web/index.html below.
  writeFileSync(join(ssr, "index.html"), template);
  let written = 0;
  const write = (path: string, page: Page) => {
    const file = join(out, path);
    mkdirSync(dirname(file), { recursive: true });
    // A study page's data is written beside it and fetched, not embedded a
    // second time: its words are already in the HTML.
    // The concordance and the listen and data pages are static: nothing on
    // them needs React but the play buttons, which main.tsx wires.
    let embed: Page | { fetch: string } | null = [
      "concordance",
      "letter",
      "lemma",
      "lemma-book",
      "listen",
      "data",
      "mcp",
    ].includes(page.kind)
      ? null
      : page;
    if (page.kind === "study") {
      const href = chapterJson(page.chapter.book.slug, page.chapter.label);
      writeFileSync(join(out, href), JSON.stringify(page));
      embed = { fetch: href };
    }
    writeFileSync(file, pageHtml(template, page, embed));
    written++;
  };
  write("index.html", { kind: "home", stats });
  write(join(READ, "index.html"), { kind: "books", books });
  for (const book of books.filter((b) => b.chapters.length))
    write(join(book.href, "index.html"), { kind: "book", book });
  for (const chapter of chapters)
    write(join(chapterHref(chapter.book.slug, chapter.label), "index.html"), {
      kind: "chapter",
      chapter,
    });
  // The study edition is read, written and added to the concordance one book
  // at a time, so the whole text's words are never in memory at once: on a
  // small server that is the difference between a build and the OOM killer.
  const byLemma = concordance();
  for (const book of books) {
    const own = chapters.filter((c) => c.book.slug === book.slug);
    if (!own.length) continue;
    for (const chapter of await readStudy(db, own)) {
      write(join(studyHref(chapter.book.slug, chapter.label), "index.html"), {
        kind: "study",
        chapter,
      });
      byLemma.add(chapter);
    }
  }
  write(join(STUDY, "index.html"), { kind: "books", books: studyBooks, study: true });
  for (const book of studyBooks.filter((b) => b.chapters.length))
    write(join(book.href, "index.html"), { kind: "book", book, study: true });
  const entries = byLemma.entries();
  const byLetter = letterLinks(entries);
  const letters = concordanceLetters(byLetter);
  write(join(CONCORDANCE, "index.html"), { kind: "concordance", letters });
  for (const [letter, lemmas] of byLetter)
    write(join(decodeURIComponent(concordanceLetterHref(letter)), "index.html"), {
      kind: "letter",
      letter,
      letters,
      lemmas,
    });
  write(join(LISTEN, "index.html"), { kind: "listen", listen });
  write(join(DATA, "index.html"), { kind: "data", data: download });
  write(join(MCP, "index.html"), { kind: "mcp" });
  for (const [href, lemmas] of concordancePages(entries))
    write(join(decodeURIComponent(href), "index.html"), { kind: "lemma", entries: lemmas });
  for (const [href, page] of lemmaBookPages(entries))
    write(join(decodeURIComponent(href), "index.html"), page);
  console.log(`prerendered ${written} pages into ${relative(root, out)}/`, stats);
}

await main();
