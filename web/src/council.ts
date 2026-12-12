// The council pages' enhancements (#124). The server renders these pages
// whole and nothing hydrates (src/lib/site.ts), so every action is a plain
// form that posts and redirects back; this script only shortens the way:
//   - a copy button for a new invite or reset link (Members.tsx);
//   - on the review pages, the forms post in place: the answer's page
//     replaces the parts that change, focus goes to what the action touched
//     and a status line says what happened (an error says what to do);
//   - the new-thread form shows only the chosen layer's word lists, choosing
//     a readable version shows that version and lists its words (#170), and
//     selecting words in a layer offers a thread on them, filling in the
//     form (Review.tsx data-layer, data-s, data-e and data-version);
//   - pointing at or focusing a thread lights up its words, and the reverse;
//   - a Greek word opens its details, as on /study/ (ReviewWords.tsx, #275);
//   - the alignment editor (Align.tsx, #200) pairs the words selected, keeping
//     the groups in its form's hidden field until the member saves them.

import {
  type AlignAction,
  applyAlign,
  coverage,
  type Group,
  leftToAlign,
} from "../../src/council/alignment";
import { SIGN_IN } from "./page";
import { reviewWords } from "./ReviewWords";

/** What the page's parts are called in the status line. */
const LAYER_NAMES: Record<string, string> = {
  greek: "the Greek",
  literal: "the literal",
  readable: "the readable",
};

/** The parts of a verse's page an action can change, swapped for the answer's. */
const SWAPPED = [
  ".subline",
  ".title-row",
  ".needs-you",
  ".verses",
  ".review-tabs",
  "section.threads",
  "section.write",
  "section.align",
  "section.approvals",
  "section.versions",
  ".attention-link",
];

export function enhanceCouncil(): void {
  copyButton();
  confirmDialogs();
  submitGuards();
  const review = document.querySelector<HTMLElement>("article.review");
  if (!review) return;
  lightThreads();
  reviewWords(review);
  reviewTabs(review);
  reviewShortcuts(review);
  if (!review.querySelector("form[method=post]")) return;
  const status = document.createElement("p");
  status.className = "visually-hidden";
  status.setAttribute("role", "status");
  review.append(status);
  const say = (text: string) => {
    status.textContent = "";
    // A fresh node each time, so the same words are announced twice.
    requestAnimationFrame(() => (status.textContent = text));
  };
  showAllChosen(review);
  review.addEventListener("change", (e) => {
    const target = e.target as HTMLInputElement;
    const alignForm = target.closest<HTMLFormElement>("form.align-form");
    if (alignForm && target.type === "checkbox") syncAlignSelection(alignForm);
    const form = target.closest<HTMLFormElement>("form.new-thread");
    if (form && target.name === "layer") showChosen(form);
    if (form && target.name === "version") void changeVersion(target.value, say);
  });
  postInPlace(review, say);
  footnoteButton(review, say);
  alignEditor(review, say);
  startFromSuggestion(review, say);
  aiSuggestion(review, say);
  selectRanges(review, say);
}

/** Shows a visible in-place error inside HOST, replacing any earlier one. */
function showError(host: HTMLElement | null, ...content: (Node | string)[]): void {
  if (!host) return;
  host.querySelector(".error.in-place")?.remove();
  const note = document.createElement("p");
  note.className = "error in-place";
  note.setAttribute("role", "alert");
  note.append(...content);
  host.append(note);
}

function clearError(host: HTMLElement | null): void {
  host?.querySelector(".error.in-place")?.remove();
}

/**
 * Native confirmation modal for destructive actions ([data-confirm]).
 * Focuses Cancel on open and restores focus to TRIGGER on cancel.
 */
function confirmDialog(
  message: string,
  confirmLabel: string,
  trigger: HTMLElement | null
): Promise<boolean> {
  return new Promise((resolve) => {
    const cancel = el(
      "button",
      { type: "button", class: "button", "data-confirm-cancel": "" },
      "Cancel"
    );
    const ok = el(
      "button",
      { type: "button", class: "button danger", "data-confirm-ok": "" },
      confirmLabel
    );
    const dialog = el(
      "dialog",
      { class: "confirm-dialog", "aria-labelledby": "confirm-dialog-message" },
      el("p", { id: "confirm-dialog-message", class: "confirm-message" }, message),
      el("div", { class: "confirm-actions" }, cancel, ok)
    ) as HTMLDialogElement;
    document.body.append(dialog);
    let settled = false;
    const finish = (confirmed: boolean) => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      if (!confirmed && trigger?.isConnected) trigger.focus();
      resolve(confirmed);
    };
    cancel.addEventListener("click", () => finish(false));
    ok.addEventListener("click", () => finish(true));
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      finish(false);
    });
    dialog.addEventListener("click", (e) => {
      if (e.target === dialog) finish(false);
    });
    dialog.showModal();
    cancel.focus();
  });
}

/** Intercepts form[data-confirm] submissions with a native confirmation dialog. */
function confirmDialogs(): void {
  document.addEventListener(
    "submit",
    (e) => {
      const form = e.target;
      if (!(form instanceof HTMLFormElement) || !form.dataset.confirm) return;
      if (form.dataset.confirmed === "true") {
        delete form.dataset.confirmed;
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      const submitter =
        (e.submitter instanceof HTMLElement ? e.submitter : null) ??
        form.querySelector<HTMLElement>("button[type=submit], button:not([type])");
      const label = submitter?.firstChild?.textContent?.trim() || "Confirm";
      void confirmDialog(form.dataset.confirm, label, submitter ?? form).then((ok) => {
        if (!ok) return;
        form.dataset.confirmed = "true";
        if (typeof form.requestSubmit === "function") {
          form.requestSubmit(
            submitter instanceof HTMLButtonElement || submitter instanceof HTMLInputElement
              ? submitter
              : undefined
          );
        } else {
          form.submit();
        }
      });
    },
    true
  );
}

/** Prevents double-submission on non-in-place POST forms (Members, Account). */
function submitGuards(): void {
  document.addEventListener("submit", (e) => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement) || !form.hasAttribute("data-submit-guard")) return;
    if (form.getAttribute("aria-busy") === "true") {
      e.preventDefault();
      return;
    }
    form.setAttribute("aria-busy", "true");
    for (const btn of form.querySelectorAll<HTMLButtonElement>(
      "button[type=submit], button:not([type])"
    )) {
      btn.setAttribute("aria-disabled", "true");
    }
  });
  window.addEventListener("pageshow", () => {
    for (const form of document.querySelectorAll<HTMLFormElement>("form[data-submit-guard]")) {
      form.removeAttribute("aria-busy");
      for (const btn of form.querySelectorAll<HTMLButtonElement>(
        "button[type=submit], button:not([type])"
      )) {
        btn.removeAttribute("aria-disabled");
      }
    }
  });
}

/** Switches the active mobile tab on a verse review page. */
function activateTab(review: HTMLElement, tab: string): void {
  const detail = review.querySelector<HTMLElement>(".detail");
  if (!detail) return;
  const buttons = [
    ...review.querySelectorAll<HTMLButtonElement>("[data-review-tabs] [data-tab-target]"),
  ];
  if (!buttons.some((b) => b.dataset.tabTarget === tab)) return;
  detail.dataset.activeTab = tab;
  for (const btn of buttons) {
    btn.setAttribute("aria-pressed", btn.dataset.tabTarget === tab ? "true" : "false");
  }
}

/** Opens any disclosure containing ID and switches to its mobile tab. */
function revealTarget(review: HTMLElement, id: string): void {
  if (!id) return;
  if (id === "new-thread" || id === "new-thread-disclosure") {
    const disclosure = document.getElementById("new-thread-disclosure");
    if (disclosure instanceof HTMLDetailsElement) disclosure.open = true;
  }
  const target = document.getElementById(id);
  if (!target) return;
  let ancestor: HTMLElement | null = target.parentElement;
  while (ancestor) {
    if (ancestor instanceof HTMLDetailsElement) ancestor.open = true;
    ancestor = ancestor.parentElement;
  }
  const tab = target.closest<HTMLElement>("[data-tab]")?.dataset.tab;
  if (tab) activateTab(review, tab);
}

/** Wires the mobile tab bar and keeps hash links / disclosures in sync. */
function reviewTabs(review: HTMLElement): void {
  review.addEventListener("click", (e) => {
    const target = e.target as Element;
    const tabBtn = target.closest<HTMLButtonElement>("[data-review-tabs] [data-tab-target]");
    if (tabBtn?.dataset.tabTarget) {
      activateTab(review, tabBtn.dataset.tabTarget);
      return;
    }
    const link = target.closest<HTMLAnchorElement>('a[href^="#"]');
    if (link) {
      const id = link.getAttribute("href")?.slice(1);
      if (id) revealTarget(review, id);
    }
  });
  if (location.hash) revealTarget(review, location.hash.slice(1));
  window.addEventListener("hashchange", () => {
    if (location.hash) revealTarget(review, location.hash.slice(1));
  });
}

/** Where a review keyboard shortcut (p, n, j) navigates, or null. */
export function reviewShortcutHref(
  review: Pick<Element, "querySelector">,
  key: string
): string | null {
  if (key === "p")
    return review.querySelector<HTMLAnchorElement>('a[rel="prev"]')?.getAttribute("href") ?? null;
  if (key === "n")
    return review.querySelector<HTMLAnchorElement>('a[rel="next"]')?.getAttribute("href") ?? null;
  if (key === "j")
    return review.querySelector<HTMLElement>("[data-next-needs-you]")?.dataset.nextNeedsYou ?? null;
  return null;
}

/** Keyboard shortcuts on /review/ pages: p (prev), n (next), j (next needing you). */
function reviewShortcuts(review: HTMLElement): void {
  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector("dialog[open]")) return;
    const target = e.target;
    if (
      target instanceof Element &&
      (target.closest("input, textarea, select, [contenteditable]") ||
        (target instanceof HTMLElement && target.isContentEditable))
    )
      return;
    const href = reviewShortcutHref(review, e.key);
    if (!href) return;
    e.preventDefault();
    if (href.startsWith("#")) {
      location.hash = href;
    } else {
      location.assign(href);
    }
  });
}

/** Toggles .has-selection on .align-form when any alignment checkbox is checked. */
function syncAlignSelection(form: HTMLFormElement): void {
  form.classList.toggle(
    "has-selection",
    form.querySelector("input[type=checkbox]:checked") !== null
  );
}

/** A text box's value and selection. */
export interface Edited {
  readonly value: string;
  readonly start: number;
  readonly end: number;
}

const PLACEHOLDER = "translation";

/**
 * The text box after the Footnote button (#259): the selection START..END
 * (spaces at its ends left outside) wrapped as [selection](), the cursor in
 * the note; with nothing selected, [translation](footnote) at the cursor,
 * "translation" selected, so each part says what it is for.
 */
export function insertFootnote(value: string, start: number, end: number): Edited {
  const picked = value.slice(start, end);
  const words = picked.trim();
  if (!words) {
    const text = `[${PLACEHOLDER}](footnote)`;
    return {
      value: value.slice(0, start) + text + value.slice(end),
      start: start + 1,
      end: start + 1 + PLACEHOLDER.length,
    };
  }
  const from = start + picked.indexOf(words);
  const to = from + words.length;
  const at = to + 3;
  return { value: `${value.slice(0, from)}[${words}]()${value.slice(to)}`, start: at, end: at };
}

/** The Footnote button (Review.tsx Write) edits the text box it names (data-footnote). */
function footnoteButton(review: HTMLElement, say: (text: string) => void): void {
  // On the review element: the form is replaced when a version is saved in place.
  review.addEventListener("click", (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>("button[data-footnote]");
    const box = button && document.getElementById(button.dataset.footnote!);
    if (!(box instanceof HTMLTextAreaElement)) return;
    const next = insertFootnote(box.value, box.selectionStart, box.selectionEnd);
    box.value = next.value;
    box.focus();
    box.setSelectionRange(next.start, next.end);
    say(
      next.start === next.end
        ? "Footnote added: write the note."
        : 'Footnote added: type the words it explains over "translation", then the note over "footnote".'
    );
  });
}

/** The new invite or reset link (Members.tsx #new-link): a button copies it. */
function copyButton(): void {
  const input = document.querySelector<HTMLInputElement>("input#new-link");
  if (!input) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "button";
  button.textContent = "Copy link";
  const said = document.createElement("p");
  said.className = "hint";
  said.setAttribute("role", "status");
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(input.value);
      said.textContent = "Copied. Paste it into your message.";
    } catch {
      input.select();
      said.textContent = "Couldn't copy it here. The link is selected: copy it with Ctrl+C or ⌘C.";
    }
  };
  input.after(button, said);
}

/** Pointing at or focusing a thread (#thread-<id>) lights up its words (data-threads), and the reverse. */
function lightThreads(): void {
  const light = (e: Event) => {
    for (const el of document.querySelectorAll(".lit")) el.classList.remove("lit");
    const at = e.target instanceof Element ? e.target : null;
    const thread = at?.closest<HTMLElement>(".thread[id^='thread-']");
    const ids = thread
      ? [thread.id.slice("thread-".length)]
      : (at?.closest<HTMLElement>("[data-threads]")?.dataset.threads?.split(" ") ?? []);
    for (const id of ids) {
      for (const el of document.querySelectorAll(`[data-threads~="${id}"]`))
        el.classList.add("lit");
      document.getElementById(`thread-${id}`)?.classList.add("lit");
    }
  };
  document.addEventListener("pointerover", light);
  document.addEventListener("focusin", light);
}

/** What an action did, for the status line; null for a saved version, whose page says it. */
export function doneMessage(action: string, fields: URLSearchParams): string | null {
  const path = new URL(action, "http://x").pathname;
  if (/\/threads\/\d+\/$/.test(path)) {
    const resolve = fields.get("resolve");
    return resolve === "1"
      ? "Thread resolved."
      : resolve === "0"
        ? "Thread reopened."
        : "Reply posted.";
  }
  if (path.endsWith("/threads/")) return "Thread started.";
  if (path.endsWith("/approve")) return `You approved v${fields.get("number")}.`;
  if (path.endsWith("/withdraw")) return "Your approval is withdrawn.";
  if (path.endsWith("/accept")) return `v${fields.get("number")} is accepted.`;
  return null;
}

/** Where focus goes after ACTION: the thread it touched or started, or the section it names. */
export function focusTarget(
  action: string,
  before: ReadonlySet<string>,
  after: string[]
): string | null {
  const started = after.find((id) => !before.has(id));
  if (started) return started;
  const url = new URL(action, "http://x");
  const thread = /\/threads\/(\d+)\/$/.exec(url.pathname);
  if (thread) return `thread-${thread[1]}`;
  return url.hash.slice(1) || null;
}

const threadIds = () =>
  [...document.querySelectorAll<HTMLElement>(".thread[id^='thread-']")].map((t) => t.id);

function focus(el: HTMLElement): void {
  if (el instanceof HTMLDetailsElement) {
    el.querySelector<HTMLElement>("summary")?.focus();
    return;
  }
  if (!el.matches("a, button, input, select, textarea")) el.tabIndex = -1;
  el.focus();
}

/**
 * The page's forms post with fetch. The server answers as it does without
 * JavaScript (303 to the verse, or the page again with the refusal, 400), and
 * the parts that changed are swapped in. The CSRF token is the form's own
 * hidden _csrf. Anything else (a lapsed session, no connection) is shown at
 * the form, which keeps what was typed.
 */
function postInPlace(review: HTMLElement, say: (text: string) => void): void {
  review.addEventListener("submit", (e) => {
    const form = e.target as HTMLFormElement;
    if (form.method !== "post") return;
    e.preventDefault();
    if (form.getAttribute("aria-busy") !== "true") void post(form);
  });

  const post = async (form: HTMLFormElement) => {
    form.setAttribute("aria-busy", "true");
    clearError(form);
    const fields = new URLSearchParams(
      [...new FormData(form)].map(([k, v]): [string, string] => [k, String(v)])
    );
    const action = form.getAttribute("action") ?? location.pathname;
    const before = new Set(threadIds());
    const currentTab = review.querySelector<HTMLElement>(".detail")?.dataset.activeTab;
    try {
      const res = await fetch(form.action, { method: "POST", body: fields });
      // Sent elsewhere (signed out meanwhile): go there, as the form would have.
      if (res.redirected && new URL(res.url).pathname !== location.pathname) {
        location.assign(res.url);
        return;
      }
      if (!res.headers.get("content-type")?.includes("text/html")) {
        const text = (await res.text()).trim();
        if (res.status === 403) {
          const signInHref = `${SIGN_IN}?${new URLSearchParams({
            next: `${location.pathname}${location.search}`,
          })}`;
          showError(
            form,
            text ? `${text} ` : "Your session may have expired. ",
            el("a", { href: signInHref }, "Sign in"),
            " and try again."
          );
          say(text || "Your session may have expired. Sign in and try again.");
          return;
        }
        throw new Error(
          `Couldn't save your change (error ${res.status}). Reload the page and try again.`
        );
      }
      // Refused from the chapter's page: the answer is the verse's page, with
      // the reason. Go there, as the form would have without JavaScript.
      if (!res.ok && form.querySelector("input[name=back]")) {
        HTMLFormElement.prototype.submit.call(form);
        return;
      }
      const next = new DOMParser().parseFromString(await res.text(), "text/html");
      for (const selector of SWAPPED) {
        const fresh = next.querySelector(selector);
        if (fresh) document.querySelector(selector)?.replaceWith(document.importNode(fresh, true));
      }
      // The first version brings the alignment (Align.tsx), which was not there.
      const align = next.querySelector("section.align");
      if (align && !document.querySelector("section.align"))
        document.querySelector("section.versions")?.before(document.importNode(align, true));
      if (currentTab) activateTab(review, currentTab);
      showAllChosen(review);
      if (!res.ok) {
        // Refused (400): the page came back with the error by the field and what was typed.
        const wrong = review.querySelector<HTMLElement>(
          "[aria-invalid='true'], .error[role=alert]"
        );
        if (wrong) {
          if (wrong.id) revealTarget(review, wrong.id);
          focus(wrong);
        }
        const message =
          review.querySelector(".error[role=alert]")?.textContent ??
          `Couldn't save your change (error ${res.status}). Reload the page and try again.`;
        if (!review.querySelector(".error[role=alert]")) showError(form, message);
        say(message);
        return;
      }
      const id = focusTarget(action, before, threadIds());
      if (id) revealTarget(review, id);
      const target = id && document.getElementById(id);
      if (target) focus(target);
      say(
        doneMessage(action, fields) ??
          review.querySelector(".versions [role=status]")?.textContent ??
          "Saved."
      );
    } catch (err) {
      const message =
        err instanceof TypeError
          ? "Couldn't reach the server. Check your connection and try again."
          : (err as Error).message;
      showError(form, message);
      say(message);
    } finally {
      form.removeAttribute("aria-busy");
    }
  };
}

/** The parts that show a readable version: the layer above and the new-thread form's readable lists. */
const VERSION_PARTS = [".verses", "form.new-thread fieldset.range[data-layer=readable]"];

type Parts = Pick<Document, "querySelector">;

/** The verse's page at ?v=VERSION. */
const loadVersion = async (version: string): Promise<Parts> => {
  const res = await fetch(`?v=${encodeURIComponent(version)}`);
  if (!res.ok) throw new Error(`The server answered ${res.status}.`);
  return new DOMParser().parseFromString(await res.text(), "text/html");
};

/**
 * Shows readable v VERSION on PAGE (the layer above and the form's word
 * lists), from that version's page (LOAD), so the lists always number the
 * version sent with them (#170). False when a part is missing.
 */
export async function showVersion(
  page: Parts,
  version: string,
  load: (version: string) => Promise<Parts> = loadVersion
): Promise<boolean> {
  const next = await load(version);
  const parts = VERSION_PARTS.map((s) => [page.querySelector(s), next.querySelector(s)] as const);
  if (parts.some(([now, fresh]) => !now || !fresh)) return false;
  for (const [now, fresh] of parts) now!.replaceWith(fresh!);
  return true;
}

/** The version picked in the new-thread form: show it, keep focus on the picker and say so. */
async function changeVersion(version: string, say: (text: string) => void): Promise<void> {
  const form = document.querySelector<HTMLFormElement>("form.new-thread");
  clearError(form);
  try {
    const shown = await showVersion(document, version);
    document.querySelectorAll<HTMLFormElement>("form.new-thread").forEach(showChosen);
    document.querySelector<HTMLSelectElement>("#thread-version")?.focus();
    // Without the parts, the server lists the version's words when the form is sent.
    if (shown) say(`Showing v${version}. Its words are in the lists.`);
  } catch {
    const message = `Couldn't show v${version}. Start the thread and its words will be listed.`;
    showError(document.querySelector<HTMLFormElement>("form.new-thread"), message);
    say(message);
  }
}

/** A range of words in one layer, as selected() finds it. */
export interface Picked {
  layer: string;
  start: string;
  end: string;
  quote: string;
  version?: string;
}

/** The range of words a selection covers in one layer, or null. */
function selected(): Picked | null {
  const selection = getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  const layerOf = (node: Node) =>
    (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>("[data-layer]");
  const box = layerOf(range.startContainer);
  if (!box || box !== layerOf(range.endContainer)) return null;
  const words = [...box.querySelectorAll<HTMLElement>("[data-s]")].filter((w) =>
    range.intersectsNode(w)
  );
  const [first, last] = [words[0], words.at(-1)];
  if (!first || !last) return null;
  return {
    layer: box.dataset.layer!,
    start: first.dataset.s!,
    end: last.dataset.e!,
    quote: words.map((w) => (w.querySelector(".g") ?? w).textContent!.trim()).join(" "),
    version: box.dataset.version,
  };
}

/**
 * The new-thread form (Review.tsx) shows only the chosen layer's word lists
 * (fieldset.range[data-layer]); without JavaScript they all show.
 */
export function showChosen(
  form: Pick<HTMLFormElement, "querySelector" | "querySelectorAll">
): void {
  const chosen = form.querySelector<HTMLInputElement>("input[name=layer]:checked")?.value;
  for (const group of form.querySelectorAll<HTMLElement>("fieldset.range[data-layer]"))
    group.hidden = group.dataset.layer !== chosen;
}

const showAllChosen = (review: HTMLElement) =>
  review.querySelectorAll<HTMLFormElement>("form.new-thread").forEach(showChosen);

/**
 * Selecting words in the Greek, the literal or the readable (with the
 * pointer, or the keyboard where the browser allows it) offers a button that
 * picks that layer in the new-thread form and fills in its word lists.
 */
function selectRanges(review: HTMLElement, say: (text: string) => void): void {
  const bar = document.createElement("p");
  bar.className = "selection-bar";
  bar.hidden = true;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "button";
  bar.append(button);
  review.querySelector(".verses")?.after(bar);
  let picked: ReturnType<typeof selected> = null;
  let pressingBar = false;

  const hideBar = () => {
    picked = null;
    bar.hidden = true;
    clearError(bar);
  };

  bar.addEventListener("pointerdown", () => {
    pressingBar = true;
  });
  document.addEventListener("pointerup", () => {
    pressingBar = false;
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !bar.hidden) hideBar();
  });

  document.addEventListener("selectionchange", () => {
    const range = selected();
    if (!range || !review.querySelector("form.new-thread")) {
      if (!pressingBar && document.activeElement !== button) hideBar();
      return;
    }
    picked = range;
    clearError(bar);
    button.textContent = `Start a thread on “${range.quote}”`;
    bar.hidden = false;
  });

  button.onclick = async () => {
    const range = picked;
    if (!range) {
      hideBar();
      return;
    }
    revealTarget(review, "new-thread-disclosure");
    try {
      if (!(await pickRange(document, range))) return;
    } catch {
      const message = `Couldn't show v${range.version}. Show it above with its link, then select the words again.`;
      showError(bar, message);
      say(message);
      return;
    }
    hideBar();
    const where = `On ${LAYER_NAMES[range.layer] ?? range.layer}: “${range.quote}”.`;
    say(`${where} Write your comment.`);
  };
}

/**
 * Fills in PAGE's new-thread form with PICKED: its layer, its words and, for
 * the readable, its version, listing that version's words first if the form
 * lists another's. False when the form has no such layer.
 */
export async function pickRange(
  page: Parts,
  picked: Picked,
  load?: (version: string) => Promise<Parts>
): Promise<boolean> {
  const listed = page.querySelector<HTMLInputElement>("form.new-thread input[name=listed]");
  if (picked.layer === "readable" && picked.version && listed && listed.value !== picked.version)
    await showVersion(page, picked.version, load);
  const form = page.querySelector<HTMLFormElement>("form.new-thread");
  const radio = form?.querySelector<HTMLInputElement>(`input[name=layer][value=${picked.layer}]`);
  if (!form || !radio) return false;
  radio.checked = true;
  showChosen(form);
  for (const [key, n] of [
    ["start", picked.start],
    ["end", picked.end],
  ] as const) {
    const select = form.querySelector<HTMLSelectElement>(`select[name=${key}_${picked.layer}]`);
    if (select) select.value = n;
  }
  form.querySelector<HTMLTextAreaElement>("textarea")?.focus();
  return true;
}

/** The checked or all words of one side of the alignment form, by number. */
const sideWords = (form: HTMLFormElement, side: string, checked: boolean): number[] =>
  [
    ...form.querySelectorAll<HTMLInputElement>(
      `fieldset[data-side=${side}] input[type=checkbox]${checked ? ":checked" : ""}`
    ),
  ].map((i) => Number(i.value));

/** One element, as Align.tsx draws it. */
function el(
  tag: string,
  attrs: Record<string, string>,
  ...children: (Node | string)[]
): HTMLElement {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...children);
  return e;
}

/** A word's state (Align.tsx WordState). */
const wordState = (group: number): Node[] =>
  group < 0
    ? [el("span", { class: "visually-hidden" }, ", not aligned")]
    : [
        el("span", { class: "visually-hidden" }, ", group "),
        el("span", { class: "gnum" }, String(group + 1)),
      ];

/** Draws the alignment form's word states, what is left and the group list for GROUPS. */
function drawAlignment(form: HTMLFormElement, groups: readonly Group[]): void {
  const text = (side: string) =>
    new Map(
      [...form.querySelectorAll<HTMLElement>(`fieldset[data-side=${side}] label`)].map((l) => [
        Number(l.querySelector("input")!.value),
        l.querySelector("[data-text]")!.textContent ?? "",
      ])
    );
  for (const side of ["greek", "readable"] as const) {
    for (const label of form.querySelectorAll<HTMLElement>(`fieldset[data-side=${side}] label`)) {
      const k = Number(label.querySelector("input")!.value);
      const group = groups.findIndex((g) => g[side].includes(k));
      label.className = group < 0 ? "aw left" : "aw";
      label.querySelector("[data-text]")!.after(...wordState(group));
      for (const old of [...label.children].slice(2 + wordState(group).length)) old.remove();
    }
  }
  const [greek, english] = [text("greek"), text("readable")];
  const list = groups.length
    ? el(
        "ol",
        { class: "align-groups" },
        ...groups.map((g, i) => {
          const g1 = g.greek.map((n) => greek.get(n)).join(" ");
          return el(
            "li",
            {},
            g1 ? el("span", { lang: "grc" }, g1) : el("span", { class: "supplied" }, "supplied"),
            el("span", { "aria-hidden": "true" }, " ↔ "),
            el("span", { class: "visually-hidden" }, ": "),
            el("span", {}, g.readable.map((r) => english.get(r)).join(" ")),
            el(
              "button",
              {
                type: "button",
                class: "text-button",
                "data-align": "unpair",
                "data-group": String(i),
              },
              "Unpair",
              el("span", { class: "visually-hidden" }, ` group ${i + 1}`)
            )
          );
        })
      )
    : el("p", { class: "note align-none" }, "No groups yet.");
  form.querySelector(".align-groups, .align-none")?.replaceWith(list);
  const c = coverage([...greek.keys()], english.size, groups);
  const left = form.closest("section")?.querySelector(".align-left");
  if (left) {
    left.className = c.complete ? "notice align-left done" : "notice align-left";
    left.textContent = c.complete ? "Every word is aligned." : `${leftToAlign(c)}.`;
  }
}

/**
 * The alignment editor (Align.tsx): its buttons change the groups in the
 * form's hidden field and draw them again; saving posts them like any form.
 */
function alignEditor(review: HTMLElement, say: (text: string) => void): void {
  review.addEventListener("click", (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>("button[data-align]");
    const form = button?.closest<HTMLFormElement>("form.align-form");
    if (!button || !form) return;
    const field = form.querySelector<HTMLInputElement>("input[name=groups]")!;
    const action = button.dataset.align as AlignAction;
    const current = JSON.parse(field.value) as Group[];
    const run = () => {
      const pick = (checked: boolean): Group => ({
        greek: sideWords(form, "greek", checked),
        readable: sideWords(form, "readable", checked),
      });
      const groups = applyAlign(
        current,
        action,
        pick(true),
        pick(false),
        Number(button.dataset.group)
      );
      if (typeof groups === "string") {
        showError(form, groups);
        say(groups);
        return;
      }
      clearError(form);
      field.value = JSON.stringify(groups);
      for (const box of form.querySelectorAll<HTMLInputElement>("input[type=checkbox]"))
        box.checked = false;
      syncAlignSelection(form);
      drawAlignment(form, groups);
      // The Unpair button is gone: focus stays in the editor, on Pair.
      if (action === "unpair") form.querySelector<HTMLElement>("button[data-align=pair]")?.focus();
      const left = form.closest("section")?.querySelector(".align-left")?.textContent ?? "";
      const done = {
        pair: "Paired.",
        supplied: "Marked as supplied.",
        whole: "The whole verse is one group.",
        unpair: "Unpaired.",
      }[action];
      say(`${done} ${left} Save the alignment to keep it.`);
    };
    if (action === "whole" && button.dataset.confirm && current.length > 0) {
      void confirmDialog(button.dataset.confirm, "Replace groups", button).then((ok) => {
        if (ok) run();
      });
      return;
    }
    run();
  });
}

/**
 * "Start a version from this" (Suggest.tsx, #202): fills the new-version
 * editor with the suggested verse and its alignment, which the server
 * carries over to what the member saves.
 */
function startFromSuggestion(review: HTMLElement, say: (text: string) => void): void {
  review.addEventListener("click", (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>("button[data-suggest]");
    const text = review.querySelector<HTMLTextAreaElement>("form.version-form textarea#text");
    const prefill = review.querySelector<HTMLInputElement>("form.version-form input[name=prefill]");
    if (!button || !text || !prefill) return;
    prefill.value = button.dataset.suggest!;
    const ai = review.querySelector<HTMLInputElement>("form.version-form input[name=ai]");
    if (ai) ai.value = "";
    text.value = (JSON.parse(prefill.value) as { text: string }).text;
    text.focus();
    say("The suggested verse is in the editor. Put it into English order, then save it.");
  });
}

/**
 * "Suggest with AI" (Review.tsx Write, #260): asks the server for a model's
 * suggested verse and puts it in the new-version editor, marking the version
 * as started from it. Nothing is saved until the member saves.
 */
function aiSuggestion(review: HTMLElement, say: (text: string) => void): void {
  review.addEventListener("click", (e) => {
    const button = (e.target as Element).closest<HTMLButtonElement>("button[data-ai-suggest]");
    const form = button?.closest<HTMLFormElement>("form.version-form");
    const text = form?.querySelector<HTMLTextAreaElement>("textarea#text");
    const hint = form?.querySelector<HTMLElement>("#ai-hint");
    if (
      !button ||
      !form ||
      !text ||
      !hint ||
      button.disabled ||
      button.getAttribute("aria-disabled") === "true"
    )
      return;
    const fields = new URLSearchParams({
      _csrf: form.querySelector<HTMLInputElement>("input[name=_csrf]")!.value,
    });
    // The hint's own words, shown again once an error is gone.
    hint.dataset.hint ??= hint.textContent ?? "";
    const label = button.textContent;
    button.setAttribute("aria-disabled", "true");
    button.setAttribute("aria-busy", "true");
    button.textContent = "Suggesting…";
    say("Asking the model for a suggestion. This can take up to half a minute.");
    void fetch(button.dataset.aiSuggest!, { method: "POST", body: fields })
      .then(async (res) => {
        const answer = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
        if (!res.ok || !answer.text)
          throw new Error(
            answer.error ??
              `Couldn't get a suggestion (error ${res.status}). Reload the page and try again.`
          );
        text.value = answer.text;
        form.querySelector<HTMLInputElement>("input[name=ai]")!.value = "1";
        form.querySelector<HTMLInputElement>("input[name=prefill]")!.value = "";
        hint.textContent = hint.dataset.hint!;
        hint.classList.remove("error");
        text.focus();
        say("The AI suggestion is in the editor. Check it against the Greek before saving it.");
      })
      .catch((error: unknown) => {
        const message =
          error instanceof TypeError
            ? "Couldn't reach the server. Check your connection and try again."
            : error instanceof Error
              ? error.message
              : "The suggestion failed. Try again.";
        hint.textContent = message;
        hint.classList.add("error");
        say(message);
      })
      .finally(() => {
        button.removeAttribute("aria-disabled");
        button.removeAttribute("aria-busy");
        button.textContent = label;
      });
  });
}
