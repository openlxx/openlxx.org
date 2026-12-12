// The council's progress (#122): /review/ by book, /review/<slug>/ by
// chapter, counted by the server from the council database. /review/ is also
// the council's way in: sign in, needs attention, your account and, for
// admins, Members.
import {
  ACCOUNT,
  ATTENTION,
  chapterTitle,
  MEMBERS,
  REVIEW,
  reviewBookHref,
  reviewHref,
  SIGN_IN,
  type Progress,
  type Tally,
  type Viewer,
} from "./page";
import { Crumbs } from "./Reading";

const n = (x: number) => x.toLocaleString("en-US");

const sum = (rows: Tally[]): Tally =>
  rows.reduce(
    (t, r) => ({
      verses: t.verses + r.verses,
      accepted: t.accepted + r.accepted,
      inReview: t.inReview + r.inReview,
      threads: t.threads + r.threads,
    }),
    { verses: 0, accepted: 0, inReview: 0, threads: 0 }
  );

const percent = (part: number, whole: number) => `${whole ? (part / whole) * 100 : 0}%`;

export function ProgressPage({
  progress: { book, rows },
  viewer,
}: {
  progress: Progress;
  viewer?: Viewer | null;
}) {
  const total = sum(rows);
  const what = book ? "Chapter" : "Book";
  return (
    <div className="reading progress">
      {book && <Crumbs root={{ href: REVIEW, label: "Review" }} />}
      <p className="eyebrow">Council review</p>
      <h1>{book ? book.english : "Review"}</h1>
      <p className="lede">
        The council drafts the readable English verse by verse, and a verse is accepted when every
        member approves the same version. Anyone can read every draft and thread.
      </p>
      {!book && (
        <p className="edition">
          {viewer ? (
            <>
              <a href={ATTENTION}>Needs attention</a>
              {" · "}
              <a href={ACCOUNT}>Your account</a>
              {viewer.admin && (
                <>
                  {" · "}
                  <a href={MEMBERS}>Members</a>
                </>
              )}
            </>
          ) : (
            <a href={SIGN_IN}>Council members sign in</a>
          )}
        </p>
      )}
      <dl className="stats">
        <div>
          <dt>Accepted</dt>
          <dd>
            {n(total.accepted)} <span>of {n(total.verses)} verses</span>
          </dd>
        </div>
        <div>
          <dt>In review</dt>
          <dd>{n(total.inReview)}</dd>
        </div>
        <div>
          <dt>No version yet</dt>
          <dd>{n(total.verses - total.accepted - total.inReview)}</dd>
        </div>
        <div>
          <dt>Open threads</dt>
          <dd>{n(total.threads)}</dd>
        </div>
      </dl>
      <p className="key" aria-hidden="true">
        <span>
          <i className="accepted" /> Accepted
        </span>
        <span>
          <i className="in-review" /> In review
        </span>
        <span>
          <i /> No version yet
        </span>
      </p>
      <div className="table-scroll" role="region" aria-labelledby="progress-caption" tabIndex={0}>
        <table>
          <caption id="progress-caption" className="visually-hidden">
            Verses accepted, in review and with no version yet, by {what.toLowerCase()}
          </caption>
          <thead>
            <tr>
              <th scope="col">{what}</th>
              <th scope="col">Progress</th>
              <th scope="col" className="num">
                Accepted
              </th>
              <th scope="col" className="num">
                In review
              </th>
              <th scope="col" className="num">
                No version yet
              </th>
              <th scope="col" className="num">
                Open threads
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <th scope="row" data-label={what}>
                  <a href={book ? reviewHref(book.slug, r.key) : reviewBookHref(r.key)}>
                    {book ? chapterTitle(book.english, r.name) : r.name}
                  </a>
                </th>
                <td data-label="Progress">
                  <span className="bar" aria-hidden="true">
                    <i className="accepted" style={{ width: percent(r.accepted, r.verses) }} />
                    <i className="in-review" style={{ width: percent(r.inReview, r.verses) }} />
                  </span>
                </td>
                <td className="num" data-label="Accepted">
                  {n(r.accepted)}
                </td>
                <td className="num" data-label="In review">
                  {n(r.inReview)}
                </td>
                <td className="num" data-label="No version yet">
                  {n(r.verses - r.accepted - r.inReview)}
                </td>
                <td className="num" data-label="Open threads">
                  {n(r.threads)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        A verse is accepted when its newest version is the accepted one, whether the council
        approved it or an admin accepted it; a verse&apos;s own page tells them apart. A newer
        version after an accepted one puts the verse back in review.
      </p>
    </div>
  );
}
