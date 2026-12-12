// The word details on the review pages (#275). The council's pages don't
// hydrate (council.ts), so this script opens /study/'s own WordDetails under
// a Greek word, with the study chapter's own data (its chapter.json, fetched
// once). As on /study/: a click, Enter or Space opens or closes a word's
// details, the arrow keys move between a verse's words (and the details
// with them), Escape closes the details and a press outside the verse does
// too. A word with open threads links to them from its details.
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import type { Page, StudyChapter } from "./page";
import { detailsOf, WordDetails } from "./Study";

const WORD = "[data-layer=greek] .w[role=button]";

export function reviewWords(review: HTMLElement): void {
  const src = review.dataset.words;
  if (!src) return;
  let chapter: Promise<StudyChapter> | null = null;
  const load = () =>
    (chapter ??= fetch(src)
      .then(async (res) => {
        if (!res.ok) throw new Error(`${src}: HTTP ${res.status}`);
        return ((await res.json()) as Extract<Page, { kind: "study" }>).chapter;
      })
      .catch((e: unknown) => {
        chapter = null; // Try again next time.
        throw e;
      }));
  let open: { word: HTMLElement; root: Root; box: HTMLElement } | null = null;

  const rove = (word: HTMLElement) => {
    const container = word.closest(".words");
    if (!container) return;
    for (const w of container.querySelectorAll<HTMLElement>(WORD)) w.tabIndex = w === word ? 0 : -1;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !open) return;
    e.preventDefault();
    const inside = Boolean(open.word.closest(".verse")?.contains(e.target as Node));
    close(inside);
  };

  const onFocusIn = (e: FocusEvent) => {
    if (open && !open.word.closest(".verse")?.contains(e.target as Node)) close(false);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (open && !open.word.closest(".verse")?.contains(e.target as Node)) close(false);
  };

  const close = (refocus: boolean) => {
    if (!open) return;
    const { word, root, box } = open;
    open = null;
    document.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("focusin", onFocusIn);
    document.removeEventListener("pointerdown", onPointerDown);
    root.unmount();
    box.remove();
    word.classList.remove("pointed");
    word.setAttribute("aria-expanded", "false");
    word.removeAttribute("aria-controls");
    if (refocus && word.isConnected) word.focus();
  };

  const show = async (word: HTMLElement) => {
    close(false);
    const verse = word.closest<HTMLElement>(".verse");
    const body = word.closest<HTMLElement>(".vbody");
    if (!verse || !body) return;
    const box = document.createElement("div");
    body.append(box);
    const root = createRoot(box);
    open = { word, root, box };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("pointerdown", onPointerDown);
    word.classList.add("pointed");
    word.setAttribute("aria-expanded", "true");
    word.setAttribute("aria-controls", `${verse.id}-details`);
    try {
      const data = await load();
      if (open?.word !== word) return;
      const v = data.items.find((i) => i.kind === "verse" && i.anchor === verse.id);
      const w = v?.kind === "verse" && v.words.find((x) => x.n === Number(word.dataset.s));
      if (!v || v.kind !== "verse" || !w) throw new Error(`${src}: no word ${word.dataset.s}`);
      const threads = word.dataset.threads?.split(" ").length ?? 0;
      flushSync(() =>
        root.render(
          <WordDetails
            id={`${verse.id}-details`}
            {...detailsOf(data, v, w)}
            onClose={() => close(true)}
          >
            {word.dataset.href && (
              <p className="every">
                <a href={word.dataset.href}>
                  {threads === 1
                    ? "The thread on this word"
                    : `The ${threads} threads on this word`}
                </a>
              </p>
            )}
          </WordDetails>
        )
      );
      // On a narrow screen the details are a sheet over the lower 60% of it:
      // keep the word above it, as /study/ does (styles.css).
      if (window.matchMedia("(max-width: 45em)").matches)
        word.scrollIntoView({ block: "nearest", behavior: "instant" });
    } catch {
      if (open?.word !== word) return;
      root.render(
        <p className="error" role="alert">
          Couldn't load this word's details. Check your connection, then choose the word again.
        </p>
      );
    }
  };

  const toggle = (word: HTMLElement) => (open?.word === word ? close(false) : void show(word));

  review.addEventListener("click", (e) => {
    const word = (e.target as Element).closest<HTMLElement>(WORD);
    // A drag that selects words offers a thread on them (council.ts), not the details.
    if (!word || !getSelection()?.isCollapsed) return;
    rove(word);
    toggle(word);
  });

  review.addEventListener("keydown", (e) => {
    const word = (e.target as Element).closest<HTMLElement>(WORD);
    if (!word) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      rove(word);
      toggle(word);
      return;
    }
    const words = [...word.parentElement!.closest(".words")!.querySelectorAll<HTMLElement>(WORD)];
    const at = words.indexOf(word);
    const last = words.length - 1;
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = words[Math.max(0, Math.min(last, to))]!;
    rove(next);
    next.focus();
    if (open) void show(next);
  });
}
