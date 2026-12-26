// The reading text: the book index (/read/), a book's chapters
// (/read/<slug>/) and a chapter (/read/<slug>/<chapter>/). The reading text
// is the finished translation only (#161): a verse's readable English once it
// is approved, and otherwise a marker pointing to /study/ and /review/. No
// controls: the layers and the Greek are on /study/.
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
  type Verse,
} from "./page";
import { FootnoteList, FootnoteText, type ShownNote, shownNotes } from "./Footnotes";

/** A chapter's heading, with its English Bible number where that differs (#67): "Psalm 22 (Hebrew 23)". */
export function ChapterHeading({ chapter }: { chapter: Pick<Chapter, "title" | "alt"> }) {
  return (
    <h1>
      {chapter.title}
      {chapter.alt && <span className="alt"> ({chapter.alt})</span>}
    </h1>
  );
}

/**
 * A verse's number, linked to HREF and named LABEL ("Verse 2"), with its
 * numbers in English Bibles and in the Septuagint below it where they
 * differ, and its ids in those numberings (#67).
 */
export function VerseNumber({
  verse,
  href,
  label = `Verse ${verse.verse}`,
}: {
  verse: Pick<Verse, "verse" | "numbers" | "anchors">;
  href: string;
  label?: string;
}) {
  const n = verse.numbers;
  const other = [
    n?.english && `English Bibles ${n.english}`,
    n?.lxx && `Septuagint ${n.lxx}`,
  ].filter(Boolean);
  return (
    <a className="vn" href={href} aria-label={[label, ...other].join(", ")}>
      {verse.verse}
      {n && (
        <small className="vn-alt">
          {n.english && <span>Eng {n.english}</span>}
          {n.lxx && <span>LXX {n.lxx}</span>}
        </small>
      )}
      {verse.anchors?.map((id) => (
        <span className="anchor" id={id} key={id} />
      ))}
    </a>
  );
}

export function Crumbs({
  root = { href: READ, label: "Read" },
  book,
  chapter,
}: {
  root?: { href: string; label: string };
  book?: { href: string; english: string; lang?: string };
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
            <a href={book.href} lang={book.lang} className={chapter ? undefined : "crumb-parent"}>
              {book.english}
            </a>
          </li>
        )}
        {chapter && (
          <li>
            <a href={chapter.href} className="crumb-parent">
              {chapter.title}
            </a>
          </li>
        )}
      </ol>
    </nav>
  );
}

export const DRAFT_NOTE = (
  <>
    The English is the literal layer, generated from the Greek by rules and a concordance and not
    yet reviewed. Words in [brackets] are supplied; the Greek has no word for them.{" "}
    <a href="/#limits">See the project’s limits</a>.
  </>
);

/** What /read/ shows, and where the rest is. */
const READ_NOTE = (
  <>
    Only the readable English the review council has accepted is shown here. The Greek and the
    literal English of every verse are on <a href={STUDY}>Study</a>.{" "}
    <a href="/#limits">See the project’s limits</a>.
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
            Swete's edition.
          </p>
        </>
      )}
      <p className="note">{study ? DRAFT_NOTE : READ_NOTE}</p>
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

export function ChapterPage({ chapter }: { chapter: Chapter }) {
  const verses = chapter.items.filter((i) => i.kind === "verse");
  // Footnotes (#259), lettered through the chapter and listed below it.
  const notes = verses.reduce<ReadonlyMap<string, readonly ShownNote[]>>((acc, v) => {
    const start = [...acc.values()].reduce((n, l) => n + l.length, 0);
    return new Map([...acc, [v.anchor, shownNotes(v.readable ?? "", "fn", start)]]);
  }, new Map());
  const allNotes = [...notes.values()].flat();
  const { slug } = chapter.book;
  const study = studyHref(slug, chapter.label);
  return (
    <article className="chapter">
      <Crumbs book={chapter.book} />
      <ChapterHeading chapter={chapter} />
      {verses.every((v) => v.readable === null) ? (
        <p className="note">
          No verse of this chapter has accepted readable English yet.{" "}
          <a href={study}>Study this chapter</a> for its Greek and literal English.
        </p>
      ) : (
        <p className="note">{READ_NOTE}</p>
      )}
      <p className="edition">
        <a href={study}>Study this chapter word by word</a>
        {" · "}
        <a href={reviewHref(slug, chapter.label)}>See the council's review</a>
      </p>
      <div className="verses">
        {chapter.items.map((item, i) =>
          item.kind === "verse" ? (
            <div
              className={isTitle(item) ? "verse title" : "verse"}
              id={item.anchor}
              key={item.anchor}
            >
              <VerseNumber verse={item} href={`#${item.anchor}`} />
              {item.greek === "" ? (
                <p className="en missing">
                  Our text does not have this verse ·{" "}
                  <a href={`${study}#${item.anchor}`}>
                    See why<span className="visually-hidden"> for verse {item.verse}</span>
                  </a>
                </p>
              ) : item.readable === null ? (
                <p className="en missing">
                  Not yet accepted ·{" "}
                  <a href={`${study}#${item.anchor}`}>
                    Read literal<span className="visually-hidden"> verse {item.verse}</span>
                  </a>{" "}
                  ·{" "}
                  <a href={reviewHref(slug, chapter.label, item.verse)}>
                    See review<span className="visually-hidden"> verse {item.verse}</span>
                  </a>
                </p>
              ) : (
                <p className="en">
                  <FootnoteText text={item.readable} notes={notes.get(item.anchor) ?? []} />
                </p>
              )}
            </div>
          ) : (
            <p className="interruption" key={i}>
              Swete prints {names(item.chapters)} here.
            </p>
          )
        )}
      </div>
      {allNotes.length > 0 && (
        <section className="chapter-notes" aria-labelledby="footnotes">
          <h2 id="footnotes">Footnotes</h2>
          <FootnoteList notes={allNotes} />
        </section>
      )}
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
