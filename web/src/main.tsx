import { hydrateRoot } from "react-dom/client";
import { App } from "./App";
import { play } from "./audio";
import { enhanceCouncil } from "./council";
import type { Page } from "./page";
import "./styles.css";

declare global {
  interface Window {
    /**
     * The page, or where to fetch it: the study pages' data is not embedded
     * twice. Null for a static page (the concordance), which never hydrates.
     */
    __PAGE__: Page | { fetch: string } | null;
  }
}

const root = document.getElementById("root")!;

async function start(): Promise<void> {
  const page = window.__PAGE__;
  if (!page) {
    wireAudio();
    enhanceCouncil();
    return;
  }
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

/** A static page's play buttons (data-audio), shown once they can work. */
function wireAudio(): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-audio]")) {
    button.hidden = false;
    button.onclick = () => {
      button.parentElement!.querySelector(".error")?.remove();
      play(
        [button.dataset.audio!],
        () => {},
        (failed) => {
          if (!failed) return;
          const note = document.createElement("span");
          note.className = "error";
          note.setAttribute("role", "alert");
          note.textContent =
            "Couldn't play the audio. Check your connection and press play to try again.";
          button.after(note);
        }
      );
    };
  }
}
