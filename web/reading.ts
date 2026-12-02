// The reading text's pages from the database (build/gsb/gsb.sqlite): the
// Old Testament books and every transcribed chapter, with the literal English
// and the approved readable English beside the Greek. Run at build time by
// web/prerender.ts.
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { bibleBooks, bookSlug } from "../src/gsb/bible.js";
import {
  bookHref,
  chapterHref,
  chapterTitle,
  verseNumbers,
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
  /** Swete's own chapter:verse, and the English Bible one as 'psalm.23.1' (#67). */
  swete_ref?: string | null;
  english_ref?: string | null;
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
export const VERSE_ROWS = `SELECT v.ref, v.book, CAST(v.chapter AS TEXT) AS chapter, v.verse, v.swete_ref, v.english_ref, v.greek, t.text AS english, r.text AS readable, coalesce(r.status, t.status) AS status,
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
    // shows (Jeremiah 25:13, then 49:34).
    const own = new Map<string, Chapter["items"]>();
    const last = new Map<string, number>();
    // Each chapter's ids, so an id in another numbering is given once per page.
    const ids = new Map<string, Set<string>>();
    rows.forEach((v, i) => {
      const seen = last.get(v.chapter);
      if (seen !== undefined && seen !== i - 1) {
        const between = [...new Set(rows.slice(seen + 1, i).map((r) => r.chapter))];
        own.get(v.chapter)!.push({ kind: "interruption", chapters: between.map(link) });
      }
      last.set(v.chapter, i);
      const items = own.get(v.chapter) ?? [];
      own.set(v.chapter, items);
      const taken = ids.get(v.chapter) ?? new Set<string>();
      ids.set(v.chapter, taken);
      const { anchor, anchors, numbers } = verseNumbers(
        b.slug,
        v.ref,
        v.swete_ref ?? null,
        v.english_ref === undefined ? `${b.slug}.${v.chapter}.${v.verse}` : v.english_ref
      );
      const extra = (anchors ?? []).filter((a) => !taken.has(a));
      for (const a of [anchor, ...extra]) taken.add(a);
      items.push({
        kind: "verse",
        ref: v.ref,
        anchor,
        ...(extra.length > 0 && { anchors: extra }),
        verse: v.verse,
        ...(numbers && { numbers }),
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
    const alts = new Map(
      [...own.keys()].map((label) => [
        label,
        chapterAlt(
          b.slug,
          label,
          rows.filter((v) => v.chapter === label && /^[0-9]+$/.test(v.verse))
        ),
      ])
    );
    return { book, own, alts };
  });
  // Previous and next run through the whole Old Testament, across books.
  const links = parts.flatMap((p) => p.book.chapters);
  const chapters = parts.flatMap(({ book, own, alts }) =>
    [...own].map(([label, items]): Chapter => {
      const i = links.findIndex((l) => l.href === chapterHref(book.slug, label));
      const alt = alts.get(label);
      return {
        book: { slug: book.slug, href: book.href, english: book.english },
        label,
        title: chapterTitle(book.english, label),
        ...(alt && { alt }),
        items,
        prev: links[i - 1] ?? null,
        next: links[i + 1] ?? null,
      };
    })
  );
  return { books: parts.map((p) => p.book), chapters };
}

/** "9-10", "1, 11-12": chapter numbers, runs joined. */
const runs = (ns: number[]): string =>
  ns
    .reduce<number[][]>((acc, n) => {
      const last = acc.at(-1);
      return last && n === last.at(-1)! + 1 ? [...acc.slice(0, -1), [...last, n]] : [...acc, [n]];
    }, [])
    .map((r) => (r.length > 1 ? `${r[0]}-${r.at(-1)}` : String(r[0])))
    .join(", ");

/**
 * A chapter's number in English Bibles where it differs (#67), from its
 * numbered verses' english_ref: "Hebrew 23" (Psalm 22: the same book, so
 * the Hebrew psalm numbers English Bibles follow), "Hebrew 9-10" (Psalm 9),
 * "Nehemiah 4" (2 Esdras 14). Lettered verses (Esther's additions) are left
 * out; undefined where English numbers the chapter as we do.
 */
export function chapterAlt(
  slug: string,
  label: string,
  verses: Pick<VerseRow, "english_ref">[]
): string | undefined {
  const english = verses.flatMap((v) => (v.english_ref ? [v.english_ref.split(".")] : []));
  const books = [...new Set(english.map(([book]) => book))];
  const parts = books.map((book) => {
    const ns = [...new Set(english.filter(([b]) => b === book).map(([, c]) => Number(c)))].sort(
      (x, y) => x - y
    );
    if (book === slug && ns.length === 1 && String(ns[0]) === label) return null;
    const name =
      book === slug
        ? "Hebrew"
        : (bibleBooks.find((x) => bookSlug(x) === book)?.displayName ?? book);
    return `${name} ${runs(ns)}`;
  });
  return parts.every((p) => p === null) ? undefined : parts.filter(Boolean).join("; ");
}
