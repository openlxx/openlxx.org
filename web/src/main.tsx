import { hydrateRoot } from "react-dom/client";
import { App } from "./App";
import type { Stats } from "./stats";
import "./styles.css";

declare global {
  interface Window {
    __STATS__: Stats;
  }
}

hydrateRoot(document.getElementById("root")!, <App stats={window.__STATS__} />);
