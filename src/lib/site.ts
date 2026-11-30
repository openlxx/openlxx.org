import express from "express";
import { join } from "node:path";

/** Where `npm run build:web` writes the prerendered site. */
export const WEB_DIR = join(import.meta.dirname, "..", "..", "build", "web");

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
