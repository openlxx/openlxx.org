import { hydrateRoot } from "react-dom/client";
import { App } from "./App";
import { play, type Stop } from "./audio";
import { enhanceCouncil } from "./council";
import type { Page } from "./page";
import { type Theme, applyTheme, nextTheme, storedThemeChange, themeOf, writeTheme } from "./theme";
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

wireMenu();
wireTheme();
wireCopy();
void start();

/** Mobile site-navigation drawer (Layout.tsx): works on static and hydrated pages alike. */
function wireMenu(): void {
  document.addEventListener("click", (e) => {
    const target = e.target as Element | null;
    const toggle = target?.closest<HTMLButtonElement>(".menu-toggle");
    if (toggle) {
      const dialog = document.getElementById("site-menu") as HTMLDialogElement | null;
      if (!dialog) return;
      if (dialog.open) {
        dialog.close();
        return;
      }
      toggle.setAttribute("aria-expanded", "true");
      dialog.addEventListener(
        "close",
        () => {
          toggle.setAttribute("aria-expanded", "false");
          toggle.focus();
        },
        { once: true }
      );
      dialog.showModal();
      return;
    }

    const closeBtn = target?.closest<HTMLButtonElement>("[data-menu-close]");
    if (closeBtn) {
      closeBtn.closest<HTMLDialogElement>("#site-menu")?.close();
      return;
    }

    if (target instanceof HTMLDialogElement && target.id === "site-menu" && target.open) {
      const rect = target.getBoundingClientRect();
      const outside =
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom;
      if (outside) target.close();
    }
  });
}

/**
 * The theme buttons (Layout.tsx): light, dark, system; CSS shows the state.
 * A choice made in another tab is applied here too.
 */
function wireTheme(): void {
  const show = (theme: Theme) =>
    applyTheme(
      document.documentElement,
      document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
      theme
    );
  document.addEventListener("click", (e) => {
    if (!(e.target as Element | null)?.closest("[data-theme-toggle]")) return;
    const theme = nextTheme(themeOf(document.documentElement.dataset.theme));
    writeTheme(localStorage, theme);
    show(theme);
  });
  window.addEventListener("storage", (e) => {
    const theme = storedThemeChange(e);
    if (theme) show(theme);
  });
}

/** Copy buttons on /data/ and /mcp/ code blocks, with polite status feedback. */
function wireCopy(): void {
  const timers = new WeakMap<HTMLButtonElement, number>();
  let live: HTMLParagraphElement | null = null;
  const announce = (msg: string) => {
    if (!live) {
      live = document.createElement("p");
      live.className = "visually-hidden";
      live.setAttribute("role", "status");
      document.body.append(live);
    }
    live.textContent = "";
    requestAnimationFrame(() => {
      if (live) live.textContent = msg;
    });
  };
  document.addEventListener("click", (e) => {
    const button = (e.target as Element | null)?.closest<HTMLButtonElement>("button[data-copy]");
    if (!button) return;
    const text = button.dataset.copy ?? "";
    const original = button.dataset.copyLabel ?? button.textContent ?? "Copy";
    button.dataset.copyLabel = original;
    const resetLater = () => {
      const prev = timers.get(button);
      if (prev !== undefined) window.clearTimeout(prev);
      timers.set(
        button,
        window.setTimeout(() => {
          button.textContent = original;
          button.removeAttribute("data-copied");
        }, 2000)
      );
    };
    navigator.clipboard
      ?.writeText(text)
      .then(() => {
        button.textContent = "Copied";
        button.dataset.copied = "true";
        announce("Copied to clipboard.");
        resetLater();
      })
      .catch(() => {
        announce("Couldn't copy to clipboard.");
      });
  });
}

const PLAY_ICON = '<path d="M5 2.5v11l9-5.5z" fill="currentColor" />';
const STOP_ICON = '<rect x="3.5" y="3.5" width="9" height="9" fill="currentColor" />';

/** A static page's play buttons (data-audio), shown once they can work. */
function wireAudio(): void {
  for (const button of document.querySelectorAll<HTMLButtonElement>("button[data-audio]")) {
    button.hidden = false;
    button.setAttribute("aria-pressed", "false");
    const baseLabel = button.getAttribute("aria-label");
    const svg = button.querySelector("svg");
    const playTextNode = [...button.childNodes].find(
      (n): n is Text => n.nodeType === Node.TEXT_NODE && /\bPlay\b/.test(n.textContent ?? "")
    );
    const baseText = playTextNode?.textContent ?? null;
    let stop: Stop | null = null;

    const setPlaying = (active: boolean) => {
      button.setAttribute("aria-pressed", String(active));
      if (svg) svg.innerHTML = active ? STOP_ICON : PLAY_ICON;
      if (baseLabel) {
        button.setAttribute(
          "aria-label",
          active ? baseLabel.replace(/^Play\b/, "Stop") : baseLabel
        );
      }
      if (playTextNode && baseText !== null) {
        playTextNode.textContent = active ? baseText.replace(/\bPlay\b/, "Stop") : baseText;
      }
    };

    button.onclick = () => {
      if (stop) {
        stop();
        return;
      }
      button.parentElement!.querySelector(".error")?.remove();
      setPlaying(true);
      stop = play(
        [button.dataset.audio!],
        () => {},
        (failed) => {
          stop = null;
          setPlaying(false);
          if (!failed) return;
          const note = document.createElement("span");
          note.className = "error";
          note.setAttribute("role", "alert");
          note.textContent =
            "Couldn't play the audio. Check your connection and press play to try again.";
          button.parentElement!.append(note);
        }
      );
    };
  }
}
