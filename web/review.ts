// The review pages' text (/review/<slug>/<chapter>/, #117): one chapter of
// the study edition, read from the database for each request so the server
// never holds the whole text. The database is opened once, read only, with
// the chapter list and the audio file names; the server (src/lib/site.ts)
// adds the council's state from Postgres.
import { existsSync } from "node:fs";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { assemble, BOOK_ROWS, VERSE_ROWS, type BookRow, type VerseRow } from "./reading.js";
import { audioFiles, queryStudy } from "./study.js";
import { chapterTitle, reviewHref, type ChapterLink, type StudyChapter } from "./src/page.js";

/** A chapter by its book's slug and its label as in the address ("31", "a"); null when there is none. */
export type ReviewChapter = (slug: string, label: string) => Promise<StudyChapter | null>;

/** A book's chapters and their verse counts, for the progress pages (#122). */
export interface ReviewBook {
  slug: string;
  english: string;
  /** The ref's book: 'gen' in 'gen.1.1'. */
  id: string;
  /** Labels as in the ref ('1'). */
  chapters: { label: string; verses: number }[];
}

export interface ReviewText {
  chapter: ReviewChapter;
  books: ReviewBook[];
  /** The notes on a verse's chapter and on the verse (markdown), for AI suggestions (#260). */
  notes: (ref: string) => Promise<string[]>;
}

interface Span {
  id: string;
  slug: string;
  english: string;
  chapter: string;
  /** The chapter's first and last verse ids: Swete prints some chapters inside others. */
  first: number;
  last: number;
  /** Those with a text: not one our text leaves out whole (#452). */
  verses: number;
}

/** AUDIO is data/audio/word/: the server names it, since its bundle runs from build/. */
export async function openReview(path: string, audio?: string): Promise<ReviewText> {
  if (!existsSync(path)) {
    console.error(`Review pages are off: ${path} is missing. Run \`make gsb/db\`, then restart.`);
    return { chapter: async () => null, books: [], notes: async () => [] };
  }
  const db = await sqlite.open({
    filename: path,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY,
  });
  const books = await db.all<BookRow[]>(BOOK_ROWS);
  // Every chapter in order, for previous and next across the Old Testament.
  const spans = await db.all<Span[]>(
    `SELECT b.id, b.slug, b.english, CAST(v.chapter AS TEXT) AS chapter, min(v.id) AS first, max(v.id) AS last,
            sum(v.greek <> '') AS verses
     FROM verses v JOIN books b ON b.id = v.book AND b.testament = 'OT'
     GROUP BY v.book, v.chapter ORDER BY b.ord, min(v.id)`
  );
  const files = audioFiles(audio);
  const link = (s: Span | undefined): ChapterLink | null =>
    s
      ? {
          href: reviewHref(s.slug, s.chapter),
          title: chapterTitle(s.english, s.chapter),
          label: s.chapter,
        }
      : null;

  const outline = books.map(({ id, slug, english }) => ({
    id,
    slug,
    english,
    chapters: spans.filter((s) => s.id === id).map((s) => ({ label: s.chapter, verses: s.verses })),
  }));

  const find: ReviewChapter = async (slug, label) => {
    const i = spans.findIndex(
      (s) => s.slug === slug && s.chapter.toLowerCase() === label.toLowerCase()
    );
    if (i < 0) return null;
    const span = spans[i];
    const book = books.find((b) => b.slug === slug)!;
    // The verses from the chapter's first to its last, so a chapter printed
    // inside it shows as an interruption, as on /read/.
    const rows = await db.all<VerseRow[]>(
      `${VERSE_ROWS} WHERE v.book = ? AND v.id BETWEEN ? AND ? ORDER BY v.id`,
      book.id,
      span.first,
      span.last
    );
    const chapter = assemble([book], rows).chapters.find((c) => c.label === span.chapter)!;
    const [study] = await queryStudy(db, [chapter], files, [span.first, span.last]);
    const toReview = (l: ChapterLink) => ({ ...l, href: reviewHref(slug, l.label) });
    return {
      ...study,
      items: study.items.map((item) =>
        item.kind === "interruption" ? { ...item, chapters: item.chapters.map(toReview) } : item
      ),
      prev: link(spans[i - 1]),
      next: link(spans[i + 1]),
    };
  };
  const notes = async (ref: string) =>
    (
      await db.all<{ markdown: string }[]>(
        `SELECT n.markdown FROM notes n JOIN verses v ON v.ref = ?
         WHERE n.ref = v.ref OR (n.ref IS NULL AND n.book = v.book AND n.chapter = v.chapter)
         ORDER BY n.id`,
        ref
      )
    ).map((n) => n.markdown);
  return { chapter: find, books: outline, notes };
}

/** A verse by its ref ("gen.31.48a"), as Needs attention (#121) links it; null when there is no such book. */
export type VerseLink = (ref: string) => { title: string; href: string } | null;

/** Reads the book names once; a missing database names every verse by its ref. */
export async function openVerseLinks(path: string): Promise<VerseLink> {
  if (!existsSync(path)) return () => null;
  const db = await sqlite.open({
    filename: path,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY,
  });
  const books = new Map((await db.all<BookRow[]>(BOOK_ROWS)).map((b) => [b.id, b]));
  await db.close();
  return (ref) => {
    // A ref is book.chapter.verse, and a book id has no dot ('3kgdms', 'tob-s').
    const [id, chapter, verse] = ref.split(".");
    const book = books.get(id!);
    return book && chapter && verse
      ? {
          title: `${chapterTitle(book.english, chapter)}:${verse}`,
          href: reviewHref(book.slug, chapter, verse),
        }
      : null;
  };
}
