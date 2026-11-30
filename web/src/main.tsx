import { hydrateRoot } from "react-dom/client";
import { App } from "./App";
import type { Page } from "./page";
import "./styles.css";

declare global {
  interface Window {
    /** The page, or where to fetch it: the study pages' data is not embedded twice. */
    __PAGE__: Page | { fetch: string };
  }
}

const root = document.getElementById("root")!;

async function start(): Promise<void> {
  const page = window.__PAGE__;
  if (!("fetch" in page)) {
    hydrateRoot(root, <App page={page} />);
    return;
  }
  try {
    const res = await fetch(page.fetch);
    if (!res.ok) throw new Error(`${page.fetch}: HTTP ${res.status}`);
    hydrateRoot(root, <App page={(await res.json()) as Page} />);
  } catch {
    // The prerendered page still reads; only the word details are missing.
    const note = document.createElement("p");
    note.className = "error";
    note.setAttribute("role", "alert");
    note.append(
      "Couldn't load this chapter's word details. The Greek and English still read; check your connection and try again. "
    );
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "text-button";
    retry.textContent = "Try again";
    retry.onclick = () => {
      note.remove();
      void start();
    };
    note.append(retry);
    document.getElementById("main")!.prepend(note);
  }
}

void start();
