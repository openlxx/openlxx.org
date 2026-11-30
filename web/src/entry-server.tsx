import { renderToString } from "react-dom/server";
import { App } from "./App";
import type { Stats } from "./stats";

/** The page's HTML, for web/prerender.ts. */
export function render(stats: Stats): string {
  return renderToString(<App stats={stats} />);
}
