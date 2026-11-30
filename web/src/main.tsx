import { hydrateRoot } from "react-dom/client";
import { App } from "./App";
import type { Page } from "./page";
import "./styles.css";

declare global {
  interface Window {
    __PAGE__: Page;
  }
}

hydrateRoot(document.getElementById("root")!, <App page={window.__PAGE__} />);
