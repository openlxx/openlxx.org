// A chapter's options bar (reading and study pages): which English layer to
// show (literal, readable or both side by side) and, on the reading text, the
// Greek alongside. They are native radios and a checkbox that the CSS
// follows, so they work without JavaScript; the script remembers them from
// page to page and adds the keyboard shortcuts, listed in a dialog that can
// turn them off (WCAG 2.1.4). What a shortcut changes is announced.
import { useEffect, useRef, useState } from "react";
import type { ChapterLink } from "./page";

const LAYER_KEY = "openlxx.layer";
const GREEK_KEY = "openlxx.showGreek";
const KEYS_KEY = "openlxx.shortcuts";
const LAYERS = [
  { value: "literal", label: "Literal", key: "l" },
  { value: "readable", label: "Readable", key: "r" },
  { value: "both", label: "Both", key: "b" },
] as const;

/** Where typing happens; text fields swallow the shortcuts, radios and checkboxes don't. */
const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    (el instanceof HTMLInputElement && el.type !== "checkbox" && el.type !== "radio"));

export function Options({
  greek,
  prev,
  next,
  other,
}: {
  /** Offer the Greek-alongside switch (the reading text). */
  greek?: boolean;
  prev: ChapterLink | null;
  next: ChapterLink | null;
  /** The same chapter in the other edition: the study page from the reading text and back. */
  other: { href: string; label: string };
}) {
  const bar = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const keysOn = useRef(true);
  // What the last shortcut changed, for screen readers: a polite status line.
  const [said, setSaid] = useState("");
  // The shortcuts button shows only once the script runs: without it the keys do nothing.
  const [ready, setReady] = useState(false);

  const input = (selector: string) => bar.current?.querySelector<HTMLInputElement>(selector);
  const showKeys = () => {
    opener.current = document.activeElement;
    dialog.current?.showModal();
    // Start on Close, not on the switch, so Space can't turn the shortcuts off by surprise.
    dialog.current?.querySelector<HTMLButtonElement>("form button")?.focus();
  };

  useEffect(() => {
    setReady(true);
    try {
      const layer = localStorage.getItem(LAYER_KEY);
      const radio = layer && input(`input[name="layer"][value="${layer}"]`);
      if (radio) radio.checked = true;
      const box = input(".greek-toggle");
      if (box && localStorage.getItem(GREEK_KEY) === "1") box.checked = true;
      keysOn.current = localStorage.getItem(KEYS_KEY) !== "0";
      const on = dialog.current?.querySelector<HTMLInputElement>(".keys-on");
      if (on) on.checked = keysOn.current;
    } catch {
      // No storage (private window, blocked): the options start at their defaults.
    }
    const go = (href: string) => window.location.assign(href);
    const actions: Record<string, () => void> = {
      ...Object.fromEntries(
        LAYERS.map((l) => [
          l.key,
          () => {
            input(`input[value="${l.value}"]`)?.click();
            setSaid(`${l.label} English`);
          },
        ])
      ),
      ...(greek && {
        g: () => {
          const box = input(".greek-toggle");
          box?.click();
          setSaid(box?.checked ? "Greek shown" : "Greek hidden");
        },
      }),
      ...(prev && { p: () => go(prev.href) }),
      ...(next && { n: () => go(next.href) }),
      s: () => go(other.href),
      "?": showKeys,
    };
    const onKey = (e: KeyboardEvent) => {
      // Shift is allowed only as part of the character ("?"): keys are matched exactly.
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!keysOn.current || typing(e.target) || dialog.current?.open) return;
      const action = actions[e.key];
      if (!action) return;
      e.preventDefault();
      action();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // The links are fixed for the page's life.
  }, []);

  const remember = (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Not remembered; the page still switches.
    }
  };

  const keys: [string, string][] = [
    ...LAYERS.map((l): [string, string] => [l.key, `${l.label} English`]),
    ...(greek ? [["g", "Show or hide the Greek alongside"] as [string, string]] : []),
    ...(prev ? [["p", "Previous chapter"] as [string, string]] : []),
    ...(next ? [["n", "Next chapter"] as [string, string]] : []),
    ["s", other.label],
    ["?", "This list"],
  ];

  return (
    <div className="options" ref={bar}>
      <fieldset onChange={(e) => remember(LAYER_KEY, (e.target as HTMLInputElement).value)}>
        <legend>English</legend>
        {LAYERS.map((l) => (
          <label key={l.value}>
            <input
              type="radio"
              name="layer"
              value={l.value}
              defaultChecked={l.value === "literal"}
            />
            {l.label}
          </label>
        ))}
      </fieldset>
      {greek && (
        <label className="greek">
          <input
            type="checkbox"
            className="greek-toggle"
            onChange={(e) => remember(GREEK_KEY, e.target.checked ? "1" : "0")}
          />
          Show the Greek alongside
        </label>
      )}
      <button type="button" className="text-button" hidden={!ready} onClick={showKeys}>
        Keyboard shortcuts
      </button>
      <p className="visually-hidden" role="status">
        {said}
      </p>
      <dialog
        ref={dialog}
        className="keys"
        aria-labelledby="keys-title"
        onClose={() => (opener.current as HTMLElement | null)?.focus?.()}
      >
        <h2 id="keys-title">Keyboard shortcuts</h2>
        <dl>
          {keys.map(([key, what]) => (
            <div key={key}>
              <dt>
                <kbd>{key}</kbd>
              </dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
        <label className="keys-switch">
          <input
            type="checkbox"
            className="keys-on"
            defaultChecked
            onChange={(e) => {
              keysOn.current = e.target.checked;
              remember(KEYS_KEY, e.target.checked ? "1" : "0");
            }}
          />
          Use these shortcuts
        </label>
        <p>
          The keys do nothing while you type in a field. With a screen reader, its browse mode keeps
          these letters for itself: use the options above, or pass the key through first.
        </p>
        <form method="dialog">
          <button type="submit" className="text-button">
            Close
          </button>
        </form>
      </dialog>
    </div>
  );
}
