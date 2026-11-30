// What each prerendered page is rendered from. web/prerender.ts builds one
// Page per URL, renders it on the server, and embeds it as window.__PAGE__ so
// the browser hydrates the same tree. A new kind of page adds a variant here
// and a case in Page.tsx.
import type { Stats } from "./stats";

/** A chapter as a link: its address and its name ("Genesis 1", "Esther, addition A"). */
export interface ChapterLink {
  href: string;
  title: string;
  /** The chapter's own label: "1", or a letter for a Greek addition ("A"). */
  label: string;
}

export interface Book {
  slug: string;
  href: string;
  english: string;
  greek: string;
  /** A second Greek text shown for comparison only (Theodotion's Daniel, Sinaiticus Tobit). */
  comparison: boolean;
  notes: string | null;
  /** In printed order; empty while the book's Greek is not yet transcribed. */
  chapters: ChapterLink[];
}

export interface Verse {
  kind: "verse";
  /** The element id, as on the old pages: "genesis-1-1", "esther-a-1". */
  anchor: string;
  verse: string;
  greek: string;
  /** The literal English; null while the verse is not yet translated. */
  english: string | null;
  draft: boolean;
}

/** Where Swete prints other chapters inside this one (Esther 3:13, addition B, 3:14). */
export interface Interruption {
  kind: "interruption";
  chapters: ChapterLink[];
}

export interface Chapter {
  book: Pick<Book, "slug" | "href" | "english">;
  label: string;
  title: string;
  items: (Verse | Interruption)[];
  prev: ChapterLink | null;
  next: ChapterLink | null;
}

export type Page =
  | { kind: "home"; stats: Stats }
  | { kind: "books"; books: Book[] }
  | { kind: "book"; book: Book }
  | { kind: "chapter"; chapter: Chapter };

/** The reading text's URL scheme: /read/, /read/<slug>/, /read/<slug>/<chapter>/. */
export const READ = "/read/";
export const bookHref = (slug: string) => `${READ}${slug}/`;
export const chapterHref = (slug: string, label: string) =>
  `${bookHref(slug)}${label.toLowerCase()}/`;
export const chapterTitle = (english: string, label: string) =>
  /^\d+$/.test(label) ? `${english} ${label}` : `${english}, addition ${label}`;
