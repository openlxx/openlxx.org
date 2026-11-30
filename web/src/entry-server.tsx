import { renderToString } from "react-dom/server";
import { App, head } from "./App";
import type { Page } from "./page";

export { head };

/** A page's HTML, for web/prerender.ts. */
export function render(page: Page): string {
  return renderToString(<App page={page} />);
}
