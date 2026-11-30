// The Bible book table and the anchor slugs derived from it, which the Greek
// Source Bible's database builder uses to give a verse the same
// #<book>-<chapter>-<verse> id as the other Bible pages wherever the book is
// the same book.
//
// Ported from scripts/lib/bible.scm and scripts/lib/text.scm in
// jamesaorson/ursinia; the output must stay identical. Only what the GSB
// data tooling uses is ported: text->id, the book table, book-slug and
// book-by-display-name (scripts/lib/gsb-db.scm's book-anchor). text.scm
// existed only so the Markdown renderer and bible.scm could share text->id
// without importing each other; the renderer is not ported (the site is
// React), so textToId lives here. Left out: the KJV abbreviations and
// book-by-kjv-abbrev, the verse and version records, verse-anchor-id and the
// KJV/BSB file parser, which served only the rendered KJV and BSB pages.

import { isCharWhitespace, stringDowncase } from "./guile.js";

/**
 * `text->id`: TEXT as a URL-friendly id: every whitespace character a
 * hyphen, lowercase (Guile's per-character mapping, so a final Σ is σ).
 */
export function textToId(text: string): string {
  let out = "";
  for (const c of text) out += isCharWhitespace(c) ? "-" : c;
  return stringDowncase(out);
}

/**
 * A book (Guile: the <book> record, read with `book-order` and
 * `book-display-name`). The display name is the single canonical name set
 * shared by every version, so a given verse resolves to the same anchor id
 * whichever page it appears on.
 */
export interface Book {
  order: number;
  displayName: string;
}

const BOOK_NAMES = [
  "Genesis",
  "Exodus",
  "Leviticus",
  "Numbers",
  "Deuteronomy",
  "Joshua",
  "Judges",
  "Ruth",
  "1 Samuel",
  "2 Samuel",
  "1 Kings",
  "2 Kings",
  "1 Chronicles",
  "2 Chronicles",
  "Ezra",
  "Nehemiah",
  "Esther",
  "Job",
  "Psalm",
  "Proverbs",
  "Ecclesiastes",
  "Song of Solomon",
  "Isaiah",
  "Jeremiah",
  "Lamentations",
  "Ezekiel",
  "Daniel",
  "Hosea",
  "Joel",
  "Amos",
  "Obadiah",
  "Jonah",
  "Micah",
  "Nahum",
  "Habakkuk",
  "Zephaniah",
  "Haggai",
  "Zechariah",
  "Malachi",
  "Matthew",
  "Mark",
  "Luke",
  "John",
  "Acts",
  "Romans",
  "1 Corinthians",
  "2 Corinthians",
  "Galatians",
  "Ephesians",
  "Philippians",
  "Colossians",
  "1 Thessalonians",
  "2 Thessalonians",
  "1 Timothy",
  "2 Timothy",
  "Titus",
  "Philemon",
  "Hebrews",
  "James",
  "1 Peter",
  "2 Peter",
  "1 John",
  "2 John",
  "3 John",
  "Jude",
  "Revelation",
];

/** `bible-books`: the 66 books of the Protestant canon in canonical order, numbered from 1. */
export const bibleBooks: readonly Book[] = BOOK_NAMES.map((displayName, i) => ({
  order: i + 1,
  displayName,
}));

/**
 * `book-slug`: BOOK's URL slug, e.g. "1 Samuel" → "1-samuel", by the rule
 * the Markdown renderer used for heading ids.
 */
export function bookSlug(book: Book): string {
  return textToId(book.displayName);
}

/** `book-by-display-name`: the book with canonical display name NAME, or null. */
export function bookByDisplayName(name: string): Book | null {
  return bibleBooks.find((b) => b.displayName === name) ?? null;
}
