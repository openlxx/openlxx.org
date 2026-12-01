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
  MAX_VERSION,
  SIGN_IN,
  type Council,
  type Review,
  type StudyVerse,
  type Version,
} from "./page";
import { diffWords } from "./diff";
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
              newest={council.versions[one.ref]?.at(-1)}
              href={`${chapterReview}#${one.anchor}`}
              label={`Verse ${one.verse} in ${chapter.title}`}
            />
          </div>
          <Versions
            verse={one}
            versions={council.versions[one.ref] ?? []}
            council={council}
            here={reviewHref(slug, chapter.label, one.verse)}
          />
        </>
      ) : (
        <>
          <div className="verses">
            {chapter.items.map((item, i) =>
              item.kind === "verse" ? (
                <ReviewVerse
                  key={item.anchor}
                  verse={item}
                  newest={council.versions[item.ref]?.at(-1)}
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
  newest,
  href,
  label,
}: {
  verse: StudyVerse;
  /** The council's newest readable version, shown in place of the published readable text. */
  newest?: Version;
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
            <dt>Readable{newest && ` v${newest.number}`}</dt>
            <dd className={!newest && verse.readable === null ? "missing" : undefined}>
              {newest?.text ?? verse.readable ?? "Not drafted yet."}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

const SAVED_AT = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "UTC",
});

/** "v2 by Anna, November 30, 2026 at 2:05 PM UTC" */
const Byline = ({ version: v }: { version: Version }) => (
  <>
    v{v.number} by {v.author}, <time dateTime={v.at}>{SAVED_AT.format(new Date(v.at))} UTC</time>
  </>
);

/**
 * A verse's readable versions (#118): what the last save did, the edit form
 * for a signed-in member, the version opened or the two compared, and the
 * history. Everything is a link or a plain form, so it works without JavaScript.
 */
function Versions({
  verse,
  versions,
  council: { csrf, view = {} },
  here,
}: {
  verse: StudyVerse;
  versions: Version[];
  council: Council;
  /** The verse page's own address. */
  here: string;
}) {
  const newest = versions.at(-1);
  const find = (n: number | undefined) => versions.find((v) => v.number === n);
  const open = find(view.open);
  const [from, to] = view.compare ? view.compare.map(find) : [];
  const saved = view.saved;
  return (
    <section aria-labelledby="versions" className="versions">
      <h2 id="versions">Readable versions</h2>
      {saved && (
        <p className="notice" role="status">
          Saved as v{saved.number}.
          {saved.number > saved.base + 1 && (
            <>
              {" "}
              Someone saved v{saved.number - 1} while you were writing.{" "}
              <a href={`${here}?from=${saved.number - 1}&to=${saved.number}#compare`}>
                Compare it with yours
              </a>
              .
            </>
          )}
        </p>
      )}
      {view.unchanged && (
        <p className="notice" role="status">
          Nothing saved: your text is the same as v{view.unchanged}.
        </p>
      )}
      {csrf ? (
        <form method="post" action={`${here}#versions`} className="account-form version-form">
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="base" value={view.draft?.base ?? newest?.number ?? 0} />
          <div className="field">
            <label htmlFor="text">Your version</label>
            <p className="hint" id="text-hint">
              {newest
                ? `Starts from v${newest.number}, the newest. Saving adds a new version; nothing is overwritten.`
                : "Starts from the literal. Nothing is stored until you save."}
            </p>
            <textarea
              id="text"
              name="text"
              rows={5}
              required
              maxLength={MAX_VERSION}
              aria-describedby={view.draft ? "text-hint text-error" : "text-hint"}
              aria-invalid={view.draft ? true : undefined}
              defaultValue={view.draft?.text ?? newest?.text ?? verse.english ?? ""}
            />
          </div>
          {view.draft && (
            <p className="error" role="alert" id="text-error">
              {view.draft.error}
            </p>
          )}
          <button type="submit" className="button primary">
            Save as a new version
          </button>
        </form>
      ) : (
        <p className="note">
          <a href={`${SIGN_IN}?${new URLSearchParams({ next: here })}`}>Sign in</a> to write a
          version. Council membership is by invitation.
        </p>
      )}
      {open && (
        <article className="version" aria-labelledby="open-title">
          <h3 id="open-title">
            <Byline version={open} />
          </h3>
          <p className="version-text">{open.text}</p>
        </article>
      )}
      {from && to && (
        <article className="version" aria-labelledby="compare">
          <h3 id="compare">
            From v{from.number} to v{to.number}
          </h3>
          <p className="version-text diff">
            {diffWords(from.text, to.text).map((part, i) => (
              <span key={i}>
                {i > 0 && " "}
                {part.kind === "same" ? (
                  part.text
                ) : part.kind === "del" ? (
                  <del>
                    <span className="visually-hidden">removed: </span>
                    {part.text}
                  </del>
                ) : (
                  <ins>
                    <span className="visually-hidden">added: </span>
                    {part.text}
                  </ins>
                )}
              </span>
            ))}
          </p>
        </article>
      )}
      <h3>History</h3>
      {newest ? (
        <>
          <ol className="history" reversed>
            {[...versions].reverse().map((v) => (
              <li key={v.number}>
                <a href={`${here}?v=${v.number}#open-title`}>
                  <Byline version={v} />
                </a>
              </li>
            ))}
          </ol>
          {versions.length > 1 && (
            <form method="get" action={`${here}#compare`} className="compare-form">
              <div className="field">
                <label htmlFor="from">From</label>
                <select id="from" name="from" defaultValue={from?.number ?? newest.number - 1}>
                  {versions.map((v) => (
                    <option key={v.number} value={v.number}>
                      v{v.number}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="to">To</label>
                <select id="to" name="to" defaultValue={to?.number ?? newest.number}>
                  {versions.map((v) => (
                    <option key={v.number} value={v.number}>
                      v{v.number}
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" className="button">
                Compare
              </button>
            </form>
          )}
        </>
      ) : (
        <p className="note">None yet. The first version starts from the literal.</p>
      )}
    </section>
  );
}
