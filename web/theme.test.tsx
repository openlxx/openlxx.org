import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "./src/App.js";
import {
  THEME_KEY,
  applyTheme,
  nextTheme,
  storedThemeChange,
  themeColor,
  themeLabel,
  themeOf,
  writeTheme,
} from "./src/theme.js";

/** A Storage stand-in; `broken` throws as Safari's private mode can. */
function storage(initial: Record<string, string> = {}, broken = false) {
  const items = new Map(Object.entries(initial));
  const guard = () => {
    if (broken) throw new Error("SecurityError");
  };
  return {
    items,
    getItem: (k: string) => (guard(), items.get(k) ?? null),
    setItem: (k: string, v: string) => (guard(), void items.set(k, v)),
    removeItem: (k: string) => (guard(), void items.delete(k)),
  };
}

describe("the theme cycle", () => {
  it("goes light, dark, system, light", () => {
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("system");
    expect(nextTheme("system")).toBe("light");
  });

  it("reads light and dark, and anything else as system", () => {
    expect(themeOf("light")).toBe("light");
    expect(themeOf("dark")).toBe("dark");
    for (const v of [null, undefined, "", "system", "bogus", "DARK"]) {
      expect(themeOf(v)).toBe("system");
    }
  });

  it("names the current theme and what a press does", () => {
    expect(themeLabel("dark")).toBe("Theme: dark. Switch to system");
    expect(themeLabel("system")).toBe("Theme: system. Switch to light");
  });
});

describe("the browser bar color", () => {
  const light = "(prefers-color-scheme: light)";
  const dark = "(prefers-color-scheme: dark)";

  it("follows a light or dark choice whatever the OS", () => {
    expect(themeColor("dark", light)).toBe("#111317");
    expect(themeColor("dark", dark)).toBe("#111317");
    expect(themeColor("light", dark)).toBe("#f9fafb");
  });

  it("goes back to each tag's own scheme for system", () => {
    expect(themeColor("system", light)).toBe("#f9fafb");
    expect(themeColor("system", dark)).toBe("#111317");
  });
});

describe("applying a theme to the page", () => {
  const page = () => ({
    documentElement: { dataset: {} as Record<string, string> },
    metas: [
      { content: "#f9fafb", media: "(prefers-color-scheme: light)" },
      { content: "#111317", media: "(prefers-color-scheme: dark)" },
    ],
  });

  it("sets data-theme and the bar color for light or dark, and clears both for system", () => {
    const p = page();
    applyTheme(p.documentElement, p.metas, "dark");
    expect(p.documentElement.dataset.theme).toBe("dark");
    expect(p.metas.map((m) => m.content)).toEqual(["#111317", "#111317"]);
    applyTheme(p.documentElement, p.metas, "system");
    expect(p.documentElement.dataset.theme).toBeUndefined();
    expect(p.metas.map((m) => m.content)).toEqual(["#f9fafb", "#111317"]);
  });
});

describe("a choice made in another tab", () => {
  it("is the theme stored under THEME_KEY, or system once it is removed", () => {
    expect(storedThemeChange({ key: THEME_KEY, newValue: "dark" })).toBe("dark");
    expect(storedThemeChange({ key: THEME_KEY, newValue: null })).toBe("system");
  });

  it("is system when the whole storage is cleared", () => {
    expect(storedThemeChange({ key: null, newValue: null })).toBe("system");
  });

  it("is nothing for another key", () => {
    expect(storedThemeChange({ key: "other", newValue: "dark" })).toBeNull();
  });
});

describe("storing the theme", () => {
  it("stores light and dark, and forgets the choice for system", () => {
    const s = storage();
    writeTheme(s, "dark");
    expect(s.items.get(THEME_KEY)).toBe("dark");
    writeTheme(s, "system");
    expect(s.items.has(THEME_KEY)).toBe(false);
  });

  it("does not throw when storage is unavailable", () => {
    expect(() => writeTheme(storage({}, true), "light")).not.toThrow();
  });
});

describe("the head script (web/index.html)", () => {
  const html = readFileSync(join(import.meta.dirname, "index.html"), "utf8");
  const head = html.slice(0, html.indexOf("</head>"));
  const source = /<script>([\s\S]*?)<\/script>/.exec(head)?.[1];

  /** The theme-color tags as index.html has them, for the script to find. */
  const metas = () =>
    [...head.matchAll(/<meta name="theme-color" content="([^"]+)" media="([^"]+)"/g)].map(
      ([, content, media]) => ({ content, media })
    );

  /** Runs the script against a stand-in document; returns data-theme and the bar colors. */
  const runAll = (s: ReturnType<typeof storage>) => {
    const documentElement = { dataset: {} as Record<string, string> };
    const tags = metas();
    const querySelectorAll = (q: string) => (q === 'meta[name="theme-color"]' ? tags : []);
    new Function("document", "localStorage", source!)({ documentElement, querySelectorAll }, s);
    return { theme: documentElement.dataset.theme, colors: tags.map((m) => m.content) };
  };
  const run = (s: ReturnType<typeof storage>) => runAll(s).theme;

  it("is inline in <head>, so it runs before first paint", () => {
    expect(source).toContain(THEME_KEY);
  });

  it("applies a stored light or dark choice", () => {
    expect(run(storage({ [THEME_KEY]: "dark" }))).toBe("dark");
    expect(run(storage({ [THEME_KEY]: "light" }))).toBe("light");
  });

  it("sets the browser bar color for a stored choice, after the theme-color tags", () => {
    expect(metas()).toHaveLength(2);
    expect(head.indexOf("<script>")).toBeGreaterThan(head.lastIndexOf('<meta name="theme-color"'));
    expect(runAll(storage({ [THEME_KEY]: "dark" })).colors).toEqual(["#111317", "#111317"]);
    expect(runAll(storage({ [THEME_KEY]: "light" })).colors).toEqual(["#f9fafb", "#f9fafb"]);
    expect(runAll(storage()).colors).toEqual(["#f9fafb", "#111317"]);
  });

  it("leaves system, missing and bad values to the OS, and survives broken storage", () => {
    expect(run(storage())).toBeUndefined();
    expect(run(storage({ [THEME_KEY]: "system" }))).toBeUndefined();
    expect(run(storage({ [THEME_KEY]: "<bogus>" }))).toBeUndefined();
    expect(run(storage({}, true))).toBeUndefined();
  });
});

describe("the theme buttons in the masthead and the menu", () => {
  const html = renderToString(<App page={{ kind: "mcp" }} />);
  const buttons = html.match(/<button[^>]*data-theme-toggle[\s\S]*?<\/button>/g) ?? [];

  it("puts one in the masthead and one in the menu", () => {
    expect(buttons).toHaveLength(2);
    const menu = html.slice(html.indexOf('<dialog id="site-menu"'));
    expect(menu).toContain("data-theme-toggle");
  });

  it("carries every state's icon and name, for CSS to show the current one", () => {
    for (const button of buttons) {
      expect(button).toContain('type="button"');
      for (const theme of ["light", "dark", "system"] as const) {
        expect(button).toContain(`data-show="${theme}"`);
        expect(button).toContain(themeLabel(theme));
      }
      expect(button.match(/<svg[^>]*aria-hidden="true"/g)).toHaveLength(3);
    }
  });
});
