// The reading text's pages from the database (build/gsb/gsb.sqlite): the
// Old Testament books and every transcribed chapter, with the literal English
// and the approved readable English beside the Greek. Run at build time by
// web/prerender.ts.
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import {
  bookHref,
  chapterHref,
  chapterTitle,
  type Book,
  type Chapter,
  type ChapterLink,
  type Line,
} from "./src/page.js";

export interface BookRow {
  id: string;
  slug: string;
  english: string;
  greek: string;
  role: string;
  notes: string | null;
}

export interface VerseRow {
  /** 'gen.1.1': the council's tables key on it. */
  ref: string;
  book: string;
  chapter: string;
  verse: string;
  greek: string;
  english: string | null;
  readable: string | null;
  status: string | null;
  /** "n kind,n kind": the verse's printed lines, where it has them. */
  lines?: string | null;
}

/** The Old Testament's books, in order, as assemble() takes them. */
export const BOOK_ROWS =
  "SELECT id, slug, english, greek, role, notes FROM books WHERE testament = 'OT' ORDER BY ord";

/** The verse rows assemble() takes, without their WHERE and ORDER BY. */
export const VERSE_ROWS = `SELECT v.ref, v.book, CAST(v.chapter AS TEXT) AS chapter, v.verse, v.greek, t.text AS english, r.text AS readable, coalesce(r.status, t.status) AS status,
       (SELECT group_concat(l.n || ' ' || l.kind, ',') FROM verse_lines l WHERE l.ref = v.ref) AS lines
  FROM verses v
  JOIN books b ON b.id = v.book AND b.testament = 'OT'
  LEFT JOIN translation t ON t.ref = v.ref AND t.layer = 'literal'
  LEFT JOIN translation r ON r.ref = v.ref AND r.layer = 'readable'`;

/**
 * The public pages' books and chapters (#161): a verse's readable English only
 * where it is approved (exported `reviewed`, #126). Drafts live on /review/,
 * which reads the rows itself (web/review.ts).
 */
export async function readReading(path: string): Promise<{ books: Book[]; chapters: Chapter[] }> {
  const db = await sqlite.open({
    filename: path,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY,
  });
  try {
    const bookRows = await db.all<BookRow[]>(BOOK_ROWS);
    const verseRows = await db.all<VerseRow[]>(`${VERSE_ROWS} ORDER BY v.id`);
    return assemble(
      bookRows,
      verseRows.map((v) => (v.status === "reviewed" ? v : { ...v, readable: null }))
    );
  } finally {
    await db.close();
  }
}

/** Books and chapters from rows in book order and printed verse order. */
export function assemble(
  bookRows: BookRow[],
  verseRows: VerseRow[]
): { books: Book[]; chapters: Chapter[] } {
  const parts = bookRows.map((b) => {
    const link = (label: string): ChapterLink => ({
      href: chapterHref(b.slug, label),
      title: chapterTitle(b.english, label),
      label,
    });
    const rows = verseRows.filter((v) => v.book === b.id);
    // Each chapter's verses in printed order. Where Swete prints other
    // chapters inside one, an interruption names them, so the Greek's order
    // shows (Esther 3:13, addition B, 3:14).
    const own = new Map<string, Chapter["items"]>();
    const last = new Map<string, number>();
    rows.forEach((v, i) => {
      const seen = last.get(v.chapter);
      if (seen !== undefined && seen !== i - 1) {
        const between = [...new Set(rows.slice(seen + 1, i).map((r) => r.chapter))];
        own.get(v.chapter)!.push({ kind: "interruption", chapters: between.map(link) });
      }
      last.set(v.chapter, i);
      const items = own.get(v.chapter) ?? [];
      own.set(v.chapter, items);
      items.push({
        kind: "verse",
        ref: v.ref,
        anchor: `${b.slug}-${v.chapter.toLowerCase()}-${v.verse}`,
        verse: v.verse,
        greek: v.greek,
        english: v.english,
        readable: v.readable,
        draft: v.status !== "reviewed",
        ...(v.lines && {
          lines: v.lines
            .split(",")
            .map((l) => l.split(" "))
            .map(([n, kind]) => ({ n: Number(n), kind: kind as Line["kind"] }))
            .sort((a, b) => a.n - b.n),
        }),
      });
    });
    const book: Book = {
      slug: b.slug,
      href: bookHref(b.slug),
      english: b.english,
      greek: b.greek,
      comparison: b.role === "comparison",
      notes: b.notes,
      chapters: [...own.keys()].map(link),
    };
    return { book, own };
  });
  // Previous and next run through the whole Old Testament, across books.
  const links = parts.flatMap((p) => p.book.chapters);
  const chapters = parts.flatMap(({ book, own }) =>
    [...own].map(([label, items]): Chapter => {
      const i = links.findIndex((l) => l.href === chapterHref(book.slug, label));
      return {
        book: { slug: book.slug, href: book.href, english: book.english },
        label,
        title: chapterTitle(book.english, label),
        items,
        prev: links[i - 1] ?? null,
        next: links[i + 1] ?? null,
      };
    })
  );
  return { books: parts.map((p) => p.book), chapters };
}
