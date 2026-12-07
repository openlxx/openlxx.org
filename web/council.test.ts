import { describe, expect, it } from "vitest";
import {
  doneMessage,
  focusTarget,
  insertFootnote,
  pickRange,
  showChosen,
  showVersion,
} from "./src/council.js";

const here = "/review/genesis/1/1/";
const fields = (f: Record<string, string>) => new URLSearchParams({ _csrf: "t", ...f });

describe("council posts in place", () => {
  it("says what each action did", () => {
    expect(doneMessage(`${here}threads/2/`, fields({ body: "Yes" }))).toBe("Reply posted.");
    expect(doneMessage(`${here}threads/2/`, fields({ resolve: "1" }))).toBe("Thread resolved.");
    expect(doneMessage(`${here}threads/2/`, fields({ resolve: "0" }))).toBe("Thread reopened.");
    expect(doneMessage(`${here}threads/`, fields({ layer: "verse" }))).toBe("Thread started.");
    expect(doneMessage(`${here}approve#approvals`, fields({ number: "3" }))).toBe(
      "You approved v3."
    );
    expect(doneMessage(`${here}withdraw#approvals`, fields({}))).toBe(
      "Your approval is withdrawn."
    );
    expect(doneMessage(`${here}accept#approvals`, fields({ number: "2" }))).toBe("v2 is accepted.");
    // A saved version: the page's own notice says it.
    expect(doneMessage(`${here}#versions`, fields({ text: "In the beginning" }))).toBeNull();
  });

  it("moves focus to what the action touched", () => {
    const before = new Set(["thread-1", "thread-2"]);
    // A new thread is the one that wasn't there before.
    expect(focusTarget(`${here}threads/`, before, ["thread-1", "thread-9", "thread-2"])).toBe(
      "thread-9"
    );
    expect(focusTarget(`${here}threads/2/`, before, [...before])).toBe("thread-2");
    expect(focusTarget(`${here}approve#approvals`, before, [...before])).toBe("approvals");
    expect(focusTarget(`${here}#versions`, before, [...before])).toBe("versions");
    expect(focusTarget(here, before, [...before])).toBeNull();
  });
});

describe("the new-thread form", () => {
  it("shows only the chosen layer's word lists", () => {
    const groups = ["greek", "literal", "readable"].map((layer) => ({
      dataset: { layer },
      hidden: false,
    }));
    const form = (chosen?: string) =>
      ({
        querySelector: () => (chosen ? { value: chosen } : null),
        querySelectorAll: () => groups,
      }) as unknown as HTMLFormElement;
    showChosen(form("literal"));
    expect(groups.map((g) => g.hidden)).toEqual([true, false, true]);
    // The whole verse: none.
    showChosen(form("verse"));
    expect(groups.map((g) => g.hidden)).toEqual([true, true, true]);
  });
});

describe("the readable version in the new-thread form (#170)", () => {
  /** A page of stub parts by selector; replaceWith puts the fresh part in its place. */
  const stubPage = (version: string) => {
    const parts: Record<string, unknown> = {};
    const part = (selector: string, extra: object = {}) => ({
      selector,
      version,
      replaceWith: (fresh: { selector: string }) => (parts[fresh.selector] = fresh),
      ...extra,
    });
    const selects: Record<string, { value: string }> = {
      start_readable: { value: "" },
      end_readable: { value: "" },
    };
    const radio = { checked: false };
    const textarea = { focused: false, focus: () => (textarea.focused = true) };
    const form = {
      querySelector: (s: string) =>
        s.startsWith("input[name=layer]:checked")
          ? radio.checked && { value: "readable" }
          : s.startsWith("input[name=layer]")
            ? radio
            : s === "textarea"
              ? textarea
              : selects[/select\[name=(\w+)\]/.exec(s)?.[1] ?? ""],
      querySelectorAll: () => [],
    };
    parts[".verses"] = part(".verses");
    parts["form.new-thread fieldset.range[data-layer=readable]"] = part(
      "form.new-thread fieldset.range[data-layer=readable]"
    );
    const page = {
      querySelector: (s: string) =>
        s === "form.new-thread"
          ? form
          : s === "form.new-thread input[name=listed]"
            ? { value: (parts[".verses"] as { version: string }).version }
            : parts[s],
    } as unknown as Document;
    return { page, parts, selects, radio, textarea };
  };

  it("shows the chosen version above and in the word lists", async () => {
    const { page, parts } = stubPage("2");
    const asked: string[] = [];
    const load = async (v: string) => {
      asked.push(v);
      return stubPage(v).page;
    };
    expect(await showVersion(page, "1", load)).toBe(true);
    expect(asked).toEqual(["1"]);
    expect(Object.values(parts).map((p) => (p as { version: string }).version)).toEqual(["1", "1"]);
  });

  it("selecting words in another version lists that version's words first", async () => {
    const { page, parts, selects, radio, textarea } = stubPage("2");
    const asked: string[] = [];
    const load = async (v: string) => {
      asked.push(v);
      return stubPage(v).page;
    };
    const picked = { layer: "readable", start: "4", end: "5", quote: "God made" };
    expect(await pickRange(page, { ...picked, version: "1" }, load)).toBe(true);
    expect(asked).toEqual(["1"]);
    expect((parts[".verses"] as { version: string }).version).toBe("1");
    expect([radio.checked, selects.start_readable!.value, selects.end_readable!.value]).toEqual([
      true,
      "4",
      "5",
    ]);
    expect(textarea.focused).toBe(true);
    // The version already listed: nothing to load.
    expect(await pickRange(page, { ...picked, version: "1" }, load)).toBe(true);
    expect(asked).toEqual(["1"]);
  });
});

describe("the Footnote button (#259)", () => {
  it("wraps the selection, the cursor in the note", () => {
    const next = insertFootnote("And Moyses said", 4, 10);
    expect(next.value).toBe("And [Moyses]() said");
    expect(next.start).toBe(next.end);
    expect(next.value.slice(0, next.start)).toBe("And [Moyses](");
  });

  it("leaves spaces at the selection's ends outside the brackets", () => {
    expect(insertFootnote("And Moyses said", 3, 11).value).toBe("And [Moyses]() said");
  });

  it("with nothing selected inserts [translation](footnote), translation selected", () => {
    const next = insertFootnote("And said", 4, 4);
    expect(next.value).toBe("And [translation](footnote)said");
    expect(next.value.slice(next.start, next.end)).toBe("translation");
    // A selection of spaces alone is nothing selected.
    expect(insertFootnote("a  b", 1, 3).value).toBe("a[translation](footnote)b");
  });
});
