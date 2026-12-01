import { describe, expect, it } from "vitest";
import { doneMessage, focusTarget, showChosen } from "./src/council.js";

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
