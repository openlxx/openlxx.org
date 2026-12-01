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

interface Span {
  slug: string;
  english: string;
  chapter: string;
  /** The chapter's first and last verse ids: Swete prints some chapters inside others. */
  first: number;
  last: number;
}

/** AUDIO is data/audio/word/: the server names it, since its bundle runs from build/. */
export async function openReview(path: string, audio?: string): Promise<ReviewChapter> {
  if (!existsSync(path)) {
    console.error(`Review pages are off: ${path} is missing. Run \`make gsb/db\`, then restart.`);
    return async () => null;
  }
  const db = await sqlite.open({
    filename: path,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY,
  });
  const books = await db.all<BookRow[]>(BOOK_ROWS);
  // Every chapter in order, for previous and next across the Old Testament.
  const spans = await db.all<Span[]>(
    `SELECT b.slug, b.english, CAST(v.chapter AS TEXT) AS chapter, min(v.id) AS first, max(v.id) AS last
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

  return async (slug, label) => {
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
    // A ref is book.chapter.verse, and a book id has no dot ('3kgdms', 'dan-th').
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
