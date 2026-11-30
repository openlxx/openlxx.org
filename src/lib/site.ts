import express from "express";
import { join } from "node:path";

/** Where `npm run build:web` writes the prerendered site. */
export const WEB_DIR = join(import.meta.dirname, "..", "..", "build", "web");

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
