/**
 * The reader's color scheme (#398): light, dark, or system (the OS's, the
 * default). A choice is kept in localStorage under THEME_KEY and applied as
 * <html data-theme>, which styles.css turns into color-scheme; system is no
 * attribute and no stored value. The browser bar color (the theme-color tags
 * in web/index.html) follows the choice too. The inline script in
 * web/index.html applies the stored choice before first paint, and a choice
 * made in one tab reaches the others through the storage event.
 */
export type Theme = "light" | "dark" | "system";

export const THEME_KEY = "theme";

const NEXT = { light: "dark", dark: "system", system: "light" } as const;

export const nextTheme = (theme: Theme): Theme => NEXT[theme];

/** A stored or attribute value as a theme: anything but light or dark is system. */
export const themeOf = (value: string | null | undefined): Theme =>
  value === "light" || value === "dark" ? value : "system";

/** The theme button's accessible name: the current theme and what a press does. */
export const themeLabel = (theme: Theme): string =>
  `Theme: ${theme}. Switch to ${nextTheme(theme)}`;

/** Remembers the choice; storage that throws (private browsing) is ignored. */
export function writeTheme(storage: Pick<Storage, "setItem" | "removeItem">, theme: Theme): void {
  try {
    if (theme === "system") storage.removeItem(THEME_KEY);
    else storage.setItem(THEME_KEY, theme);
  } catch {
    // The choice still holds for this page.
  }
}

/** The theme-color values in web/index.html, one per scheme. */
const BAR = { light: "#f9fafb", dark: "#111317" } as const;

/** A theme-color tag's value: the chosen scheme's, or for system its own media's. */
export const themeColor = (theme: Theme, media: string): string =>
  BAR[theme === "system" ? (media.includes("dark") ? "dark" : "light") : theme];

/** Shows a theme: <html data-theme> (none for system) and the theme-color tags. */
export function applyTheme(
  root: { readonly dataset: DOMStringMap },
  metas: Iterable<{ content: string; readonly media: string }>,
  theme: Theme
): void {
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;
  for (const meta of metas) meta.content = themeColor(theme, meta.media);
}

/**
 * The theme another tab chose, from a storage event: the new value under
 * THEME_KEY, system once it is removed or storage is cleared (key null), and
 * null for any other key.
 */
export const storedThemeChange = (e: Pick<StorageEvent, "key" | "newValue">): Theme | null =>
  e.key === THEME_KEY || e.key === null ? themeOf(e.newValue) : null;
