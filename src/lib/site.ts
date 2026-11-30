import express from "express";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** Where `npm run build:web` writes the prerendered site. */
export const WEB_DIR = join(import.meta.dirname, "..", "..", "build", "web");

/** The server bundle Vite builds from web/src/entry-server.tsx, with the page template. */
export const SSR_DIR = join(import.meta.dirname, "..", "..", "build", "web-ssr");

/** The Greek Source Bible database `make gsb/db` builds. */
export const GSB_DB = join(import.meta.dirname, "..", "..", "build", "gsb", "gsb.sqlite");

/** The word and lemma audio, committed in data/audio/word/ (see data/audio/README.md). */
export const AUDIO_DIR = join(import.meta.dirname, "..", "..", "data", "audio", "word");

/**
 * Serves the word audio straight from the repository at /audio/word/ (web/src/page.ts
 * AUDIO), so the 40,000 files are never copied into the build. A file keeps its name
 * when `make gsb/audio` remakes it, so it is cached for a day, not for good.
 */
export function audioHandler(dir: string = AUDIO_DIR): express.RequestHandler {
  return express.static(dir, { index: false, maxAge: "1d" });
}

/**
 * Serves the built site: hashed assets are cached for a year, pages are
 * revalidated on every visit so a deploy shows at once.
 */
export function siteHandler(dir: string = WEB_DIR): express.RequestHandler {
  return express.static(dir, {
    index: "index.html",
    setHeaders(res, path) {
      res.setHeader(
        "Cache-Control",
        path.includes(`${join(dir, "assets")}`) ? "public, max-age=31536000, immutable" : "no-cache"
      );
    },
  });
}

/** Answers a search's query string with the HTTP status and the page. */
export type SearchAnswer = (
  query: Record<string, unknown>
) => Promise<{ status: number; html: string }>;

/**
 * The search page's answers (web/search.ts), rendered with the same React
 * components as the prerendered pages. The database is opened once, here.
 */
export async function loadSearch(ssrDir = SSR_DIR, db = GSB_DB): Promise<SearchAnswer> {
  const entry = join(ssrDir, "entry-server.js");
  if (!existsSync(entry)) throw new Error(`${entry} is missing: run \`npm run build\` first.`);
  const ssr = (await import(pathToFileURL(entry).href)) as {
    pageHtml: (template: string, page: { kind: "search"; search: unknown }, embed: null) => string;
    openSearch: (
      path: string
    ) => Promise<(query: Record<string, unknown>) => Promise<{ status: number; search: unknown }>>;
  };
  const template = readFileSync(join(ssrDir, "index.html"), "utf8");
  const run = await ssr.openSearch(db);
  return async (query) => {
    const { status, search } = await run(query);
    return { status, html: ssr.pageHtml(template, { kind: "search", search }, null) };
  };
}

/** GET /search/: a plain form the server answers, so it works without JavaScript. */
export function searchHandler(answer: SearchAnswer): express.RequestHandler {
  return async (req, res) => {
    const { status, html } = await answer(req.query);
    res.status(status).set("Cache-Control", "no-cache").type("html").send(html);
  };
}
