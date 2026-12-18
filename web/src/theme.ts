/**
 * The reader's color scheme (#398): light, dark, or system (the OS's, the
 * default). A choice is kept in localStorage under THEME_KEY and applied as
 * <html data-theme>, which styles.css turns into color-scheme; system is no
 * attribute and no stored value. The inline script in web/index.html applies
 * the stored choice before first paint.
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
