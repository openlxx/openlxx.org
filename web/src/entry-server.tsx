import { renderToString } from "react-dom/server";
import { App, head } from "./App";
import type { Page } from "./page";

export { head };
export { openSearch } from "../search";

/** A page's HTML, for web/prerender.ts. */
export function render(page: Page): string {
  return renderToString(<App page={page} />);
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * A whole document: the page rendered into TEMPLATE (web/index.html as Vite
 * built it), with its title and description, and EMBED as window.__PAGE__
 * for main.tsx (null: nothing hydrates). Used by web/prerender.ts and, for
 * the search page, by the server (src/lib/site.ts).
 */
export function pageHtml(
  template: string,
  page: Page,
  embed: Page | { fetch: string } | null
): string {
  const { title, description } = head(page);
  // JSON inside <script>: escape "<" so the data can never close the tag.
  const json = JSON.stringify(embed).replace(/</g, "\\u003c");
  return template
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHtml(title)}</title>`)
    .replace(
      /(<meta\s+name="description"\s+content=")[^"]*"/,
      (_, open) => `${open}${escapeHtml(description)}"`
    )
    .replace("<!--app-html-->", () => render(page))
    .replace("<!--app-data-->", () => `<script>window.__PAGE__ = ${json};</script>`);
}
