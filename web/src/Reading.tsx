// The reading text: the book index (/read/), a book's chapters
// (/read/<slug>/) and a chapter (/read/<slug>/<chapter>/). The English reads
// without JavaScript; the Greek-alongside switch is a checkbox the CSS
// follows, and the script only remembers it from page to page.
import type { ReactNode } from "react";
import { Options } from "./Options";
import {
  CONCORDANCE,
  isTitle,
  READ,
  reviewHref,
  STUDY,
  studyHref,
  type Book,
  type Chapter,
  type ChapterLink,
  type Line,
} from "./page";

export function Crumbs({
  root = { href: READ, label: "Read" },
  book,
  chapter,
}: {
  root?: { href: string; label: string };
  book?: { href: string; english: string };
  chapter?: { href: string; title: string };
}) {
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      <ol>
        <li>
          <a href={root.href}>{root.label}</a>
        </li>
        {book && (
          <li>
            <a href={book.href}>{book.english}</a>
          </li>
        )}
        {chapter && (
          <li>
            <a href={chapter.href}>{chapter.title}</a>
          </li>
        )}
      </ol>
    </nav>
  );
}

export const DRAFT_NOTE = (
  <>
    The English is the hyper-literal layer, generated from the Greek by rules and a concordance and
    not yet reviewed. Words in [brackets] are supplied; the Greek has no word for them. See the{" "}
    <a href="/#limits">limits</a>.
  </>
);

export function BookIndex({ books, study }: { books: Book[]; study?: boolean }) {
  return (
    <div className="reading">
      {study ? (
        <>
          <h1>Study the Greek Source Bible</h1>
          <p className="lede">
            The Septuagint's Greek word by word: each word with the English it is translated by, its
            lemma, parsing and Koine audio.
          </p>
          <p className="edition">
            <a href={CONCORDANCE}>Browse the concordance</a> for every use of a word.
          </p>
        </>
      ) : (
        <>
          <h1>Read the Greek Source Bible</h1>
          <p className="lede">
            The Septuagint, the Greek Old Testament, in English, from our own transcription of
            Swete's edition. Each chapter can show the Greek alongside.
          </p>
        </>
      )}
      <p className="note">{DRAFT_NOTE}</p>
      <ol className="books">
        {books.map((b) => (
          <li key={b.slug}>
            {b.chapters.length ? (
              <a href={b.href}>{b.english}</a>
            ) : (
              <span className="untranscribed">{b.english}</span>
            )}{" "}
            <span className="meta">
              {b.chapters.length
                ? `${b.chapters.length} ${b.chapters.length === 1 ? "chapter" : "chapters"}`
                : "Greek not yet transcribed"}
              {b.comparison && ", for comparison"}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function BookPage({ book, study }: { book: Book; study?: boolean }) {
  return (
    <div className="reading">
      <Crumbs root={study ? { href: STUDY, label: "Study" } : undefined} />
      <h1>{book.english}</h1>
      <p className="book-greek" lang="grc">
        {book.greek}
      </p>
      {book.comparison && <p className="note">A second Greek text, shown for comparison only.</p>}
      {book.notes && <p className="note">{book.notes}</p>}
      <h2 id="chapters-title">Chapters</h2>
      <ol className="chapter-list" aria-labelledby="chapters-title">
        {book.chapters.map((c) => (
          <li key={c.label}>
            <a href={c.href} aria-label={c.title}>
              {c.label}
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}

export const names = (links: ChapterLink[]) =>
  links.map((l, i) => (
    <span key={l.href}>
      {i > 0 && ", "}
      <a href={l.href}>{l.title}</a>
    </span>
  ));

/**
 * What the readable choice shows here, seen only while it is chosen: where a
 * verse has no readable English yet, its literal stands in.
 */
export function LayerNote({
  verses,
}: {
  verses: { english: string | null; readable: string | null }[];
}) {
  const missing = verses.filter((v) => v.english !== null && v.readable === null).length;
  return (
    <p className="note layer-note">
      {missing === 0
        ? "The readable English is an early draft, not yet reviewed."
        : missing === verses.length
          ? "The readable English isn't done yet for this chapter, so the literal is shown."
          : "The readable English isn't done yet for every verse of this chapter; where it's missing, the literal is shown."}
    </p>
  );
}

/** A verse's English: the literal, and the readable where there is one. The CSS shows the chosen layer. */
export function VerseEnglish({
  literal,
  readable,
}: {
  literal: ReactNode;
  readable: ReactNode | null;
}) {
  return (
    <>
      <p className={readable === null ? "en" : "en lit"}>{literal}</p>
      {readable !== null && <p className="en rd">{readable}</p>}
    </>
  );
}

/** The column heads when both layers sit side by side, for a chapter with readable English. */
export const LayerHeads = () => (
  <div className="verse layer-heads" aria-hidden="true">
    <div className="cols">
      <p className="en lit">Literal</p>
      <p className="en rd">Readable</p>
    </div>
  </div>
);

/** A verse's Greek set in its printed lines (GREEK's words are joined by single spaces). */
export function GreekLines({ greek, lines }: { greek: string; lines: Line[] }) {
  const words = greek.split(" ");
  return lines.map((l, i) => (
    <span key={l.n} className={`ln ${l.kind.toLowerCase()}`}>
      {i > 0 && " "}
      {words.slice(l.n - 1, lines[i + 1] ? lines[i + 1].n - 1 : undefined).join(" ")}
    </span>
  ));
}

export function ChapterPage({ chapter }: { chapter: Chapter }) {
  const verses = chapter.items.filter((i) => i.kind === "verse");
  return (
    <article className="chapter">
      <Crumbs book={chapter.book} />
      <h1>{chapter.title}</h1>
      {verses.every((v) => v.english === null) ? (
        <p className="note">Not yet translated: the Greek alone is shown.</p>
      ) : (
        <p className="note">{DRAFT_NOTE}</p>
      )}
      <p className="edition">
        <a href={studyHref(chapter.book.slug, chapter.label)}>Study this chapter word by word</a>
        {" · "}
        <a href={reviewHref(chapter.book.slug, chapter.label)}>See the council's review</a>
      </p>
      <Options
        greek
        prev={chapter.prev}
        next={chapter.next}
        other={{
          href: studyHref(chapter.book.slug, chapter.label),
          label: "Study this chapter word by word",
        }}
      />
      <LayerNote verses={verses} />
      <div className="verses">
        {verses.some((v) => v.readable !== null) && <LayerHeads />}
        {chapter.items.map((item, i) =>
          item.kind === "verse" ? (
            <div
              className={isTitle(item) ? "verse title" : "verse"}
              id={item.anchor}
              key={item.anchor}
            >
              <a className="vn" href={`#${item.anchor}`} aria-label={`Verse ${item.verse}`}>
                {item.verse}
              </a>
              {item.english === null ? (
                <p className="en missing">Not yet translated.</p>
              ) : (
                <VerseEnglish literal={item.english} readable={item.readable} />
              )}
              <p className={item.english === null ? "gr shown" : "gr"} lang="grc">
                {item.lines ? <GreekLines greek={item.greek} lines={item.lines} /> : item.greek}
              </p>
            </div>
          ) : (
            <p className="interruption" key={i}>
              Swete prints {names(item.chapters)} here.
            </p>
          )
        )}
      </div>
      <nav className="pager" aria-label="Previous and next chapter">
        {chapter.prev && (
          <a rel="prev" href={chapter.prev.href}>
            <span>Previous</span> {chapter.prev.title}
          </a>
        )}
        {chapter.next && (
          <a rel="next" href={chapter.next.href}>
            <span>Next</span> {chapter.next.title}
          </a>
        )}
      </nav>
    </article>
  );
}
