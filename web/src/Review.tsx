// The council's review pages (/review/<slug>/<chapter>/ and a verse's own,
// /review/<slug>/<chapter>/<verse>/), rendered by the server for each request
// and complete without JavaScript. Each verse shows its Greek words with
// their glosses, as on /study/, and both English layers. Public and read-only:
// the forms come with versions (#118), approvals (#119) and threads (#120).
import {
  isTitle,
  reviewHref,
  STUDY,
  studyHref,
  toStudy,
  type Council,
  type Review,
  type StudyVerse,
} from "./page";
import { Crumbs, names } from "./Reading";
import { GreekWords } from "./Study";

const members = ({ members: n }: Council) =>
  n === 0
    ? "The council has no members yet."
    : `The council has ${n} ${n === 1 ? "member" : "members"}.`;

export function ReviewPage({ review }: { review: Review }) {
  const { chapter, council } = review;
  const { slug } = chapter.book;
  const verse = review.verse;
  const one = chapter.items.find((i): i is StudyVerse => i.kind === "verse" && i.verse === verse);
  const chapterReview = reviewHref(slug, chapter.label);
  return (
    <article className="chapter study review">
      <Crumbs
        root={{ href: STUDY, label: "Study" }}
        book={{ english: chapter.book.english, href: toStudy(chapter.book.href) }}
        chapter={one && { href: chapterReview, title: chapter.title }}
      />
      <p className="eyebrow">Council review</p>
      <h1>
        {one
          ? `${chapter.title}${/^\d+$/.test(chapter.label) ? ":" : ", verse "}${one.verse}`
          : chapter.title}
      </h1>
      <p className="note">
        The council drafts the readable English verse by verse, from the literal. Anyone can read
        every draft; only council members write. {members(council)}
      </p>
      <p className="edition">
        <a href={studyHref(slug, chapter.label)}>Study this chapter word by word</a>
      </p>
      {one ? (
        <>
          <div className="verses">
            <ReviewVerse
              verse={one}
              href={`${chapterReview}#${one.anchor}`}
              label={`Verse ${one.verse} in ${chapter.title}`}
            />
          </div>
          <section aria-labelledby="versions-title">
            <h2 id="versions-title">Readable versions</h2>
            <p className="note">None yet. The first version starts from the literal.</p>
          </section>
        </>
      ) : (
        <>
          <div className="verses">
            {chapter.items.map((item, i) =>
              item.kind === "verse" ? (
                <ReviewVerse
                  key={item.anchor}
                  verse={item}
                  href={reviewHref(slug, chapter.label, item.verse)}
                  label={`Open verse ${item.verse}`}
                />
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
        </>
      )}
    </article>
  );
}

/**
 * A verse: its number links to HREF (the verse's own page, or back to the
 * chapter from there), then the Greek and the two English layers. Later
 * layers add each verse's status and thread marks here.
 */
function ReviewVerse({
  verse,
  href,
  label,
}: {
  verse: StudyVerse;
  href: string;
  /** The link's accessible name: where it goes. */
  label: string;
}) {
  return (
    <div className={isTitle(verse) ? "verse title" : "verse"} id={verse.anchor}>
      <div className="vhead">
        <a className="vn" href={href} aria-label={label}>
          {verse.verse}
        </a>
      </div>
      <div className="vbody">
        <GreekWords verse={verse} />
        <dl className="layers">
          <div>
            <dt>Literal</dt>
            <dd className={verse.english === null ? "missing" : undefined}>
              {verse.english ?? "Not yet translated."}
            </dd>
          </div>
          <div>
            <dt>Readable</dt>
            <dd className={verse.readable === null ? "missing" : undefined}>
              {verse.readable ?? "Not drafted yet."}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
