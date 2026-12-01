// The council's review pages (/review/<slug>/<chapter>/ and a verse's own,
// /review/<slug>/<chapter>/<verse>/), rendered by the server for each request
// and complete without JavaScript. Each verse shows its Greek words with
// their glosses, as on /study/, and both English layers. Public and read-only:
// the forms come with versions (#118), approvals (#119) and threads (#120).
import {
  chapterHref,
  isTitle,
  REVIEW,
  reviewBookHref,
  reviewHref,
  studyHref,
  MAX_REASON,
  MAX_VERSION,
  SIGN_IN,
  type Council,
  type Review,
  type StudyVerse,
  type Thread,
  type Version,
  MAX_COMMENT,
} from "./page";
import { Fragment, type ReactNode } from "react";
import { locate, units, type Layer, type Unit } from "../../src/council/anchors";
import { diffWords } from "../../src/council/diff";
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
        root={{ href: REVIEW, label: "Review" }}
        book={{ english: chapter.book.english, href: reviewBookHref(slug) }}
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
        <a href={chapterHref(slug, chapter.label)}>Read this chapter</a>
        {" · "}
        <a href={studyHref(slug, chapter.label)}>Study this chapter word by word</a>
      </p>
      {one ? (
        <>
          <div className="verses">
            <ReviewVerse
              verse={one}
              versions={council.versions[one.ref] ?? []}
              threads={council.threads?.[one.ref] ?? []}
              page=""
              council={council}
              href={`${chapterReview}#${one.anchor}`}
              label={`Verse ${one.verse} in ${chapter.title}`}
              read={`${chapterHref(slug, chapter.label)}#${one.anchor}`}
            />
          </div>
          <Threads
            verse={one}
            threads={council.threads?.[one.ref] ?? []}
            versions={council.versions[one.ref] ?? []}
            council={council}
            here={reviewHref(slug, chapter.label, one.verse)}
          />
          <Versions
            verse={one}
            versions={council.versions[one.ref] ?? []}
            council={council}
            here={reviewHref(slug, chapter.label, one.verse)}
          />
          <Approvals
            versions={council.versions[one.ref] ?? []}
            council={council}
            ref_={one.ref}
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
                  versions={council.versions[item.ref] ?? []}
                  threads={council.threads?.[item.ref] ?? []}
                  page={reviewHref(slug, chapter.label, item.verse)}
                  council={council}
                  href={reviewHref(slug, chapter.label, item.verse)}
                  label={`Open verse ${item.verse}`}
                  read={`${chapterHref(slug, chapter.label)}#${item.anchor}`}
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
 * Where thread T is in its layer's text now, or null when its words have
 * changed since it was started (or, for a readable thread, its version is
 * not given): then it is shown with its quote and marks no words.
 */
function placed(t: Thread, verse: StudyVerse, versions: Version[]) {
  if (t.first === undefined || t.last === undefined) return null;
  const readable = versions.find((v) => v.number === t.version)?.text;
  if (t.layer === "readable" && readable === undefined) return null;
  const at = locate(t.layer, verse, t.first, t.last, readable);
  return at?.quote === t.quote ? at : null;
}

/**
 * The open threads on each of a layer's units (src/council/anchors.ts). A
 * readable thread marks only its own version, READABLE.
 */
function marks(
  layer: Layer,
  verse: StudyVerse,
  threads: Thread[],
  versions: Version[],
  readable?: Version
): Thread[][] {
  const on = threads.flatMap((t) => {
    const at =
      !t.resolved && t.layer === layer && t.version === readable?.number
        ? placed(t, verse, versions)
        : null;
    return at ? [{ t, at }] : [];
  });
  return units(layer, verse, readable?.text).map((_, i) =>
    on.filter(({ at }) => at.start <= i && i <= at.end).map(({ t }) => t)
  );
}

/**
 * The link from words to the threads on them, on the verse's page, PAGE: to
 * the thread, or to the list when there are several. data-threads lets the
 * script (council.ts) light up a thread's words and the reverse.
 */
function ThreadLink({
  threads,
  page,
  className,
  n,
  children,
}: {
  threads: Thread[];
  page: string;
  className: string;
  /** A Greek word's n: the link is the word (UnitText). */
  n?: number;
  children: ReactNode;
}) {
  const many = threads.length > 1;
  return (
    <a
      className={className}
      href={`${page}#${many ? "threads" : `thread-${threads[0]!.id}`}`}
      data-threads={threads.map((t) => t.id).join(" ")}
      data-s={n}
      data-e={n}
    >
      {children}
      {many && <span className="visually-hidden"> ({threads.length} threads)</span>}
    </a>
  );
}

/**
 * A unit a range can start or end on, with its first and last number for the
 * script that turns a text selection into a range (council.ts); a supplied
 * literal word, which has none, is plain text.
 */
const UnitText = ({ u }: { u: Unit }) =>
  u.ns.length ? (
    <span data-s={u.ns[0]} data-e={u.ns.at(-1)}>
      {u.text}
    </span>
  ) : (
    <>{u.text}</>
  );

/** An English layer's words, each run with open threads a link to them on the verse's page, PAGE. */
function Marked({
  layer,
  verse,
  threads,
  versions,
  readable,
  page,
}: {
  layer: Layer;
  verse: StudyVerse;
  threads: Thread[];
  versions: Version[];
  readable?: Version;
  page: string;
}) {
  const on = marks(layer, verse, threads, versions, readable);
  const ids = (i: number) => on[i]!.map((t) => t.id).join(" ");
  const runs = units(layer, verse, readable?.text).reduce<{ units: Unit[]; threads: Thread[] }[]>(
    (acc, u, i) => {
      const last = acc.at(-1);
      return last && ids(i) === ids(i - 1)
        ? [...acc.slice(0, -1), { ...last, units: [...last.units, u] }]
        : [...acc, { units: [u], threads: on[i]! }];
    },
    []
  );
  return runs.map((r, i) => {
    const words = r.units.map((u, j) => (
      <Fragment key={j}>
        {j > 0 && " "}
        <UnitText u={u} />
      </Fragment>
    ));
    return (
      <span key={i}>
        {i > 0 && " "}
        {r.threads.length ? (
          <ThreadLink className="threaded" threads={r.threads} page={page}>
            {words}
          </ThreadLink>
        ) : (
          words
        )}
      </span>
    );
  });
}

const openCount = (n: number) => `${n} open ${n === 1 ? "thread" : "threads"}`;

/**
 * A verse: its number links to HREF (the verse's own page, or back to the
 * chapter from there), then the Greek and the two English layers, words with
 * open threads underlined and linked to them, and the count of open threads.
 * Its status (#119) follows.
 */
function ReviewVerse({
  verse,
  versions,
  threads,
  page,
  council,
  href,
  label,
  read,
}: {
  verse: StudyVerse;
  /** The council's readable versions: the newest is shown in place of the published readable text. */
  versions: Version[];
  threads: Thread[];
  /** The verse's own page, where its threads are; "" on that page. */
  page: string;
  council: Council;
  href: string;
  /** The link's accessible name: where it goes. */
  label: string;
  /** The verse on /read/, where its accepted text is published (#123). */
  read: string;
}) {
  const newest = versions.at(-1);
  const open = threads.filter((t) => !t.resolved).length;
  const greek = marks("greek", verse, threads, versions);
  const marked = { verse, threads, versions, page };
  return (
    <div className={isTitle(verse) ? "verse title" : "verse"} id={verse.anchor}>
      <div className="vhead">
        <a className="vn" href={href} aria-label={label}>
          {verse.verse}
        </a>
      </div>
      <div className="vbody">
        <GreekWords
          verse={verse}
          layer="greek"
          word={(w, i, text) =>
            greek[i]!.length ? (
              <ThreadLink className="w threaded" threads={greek[i]!} page={page} n={w.n}>
                {text}
              </ThreadLink>
            ) : (
              <span className="w" data-s={w.n} data-e={w.n}>
                {text}
              </span>
            )
          }
        />
        <dl className="layers">
          <div>
            <dt>Literal</dt>
            <dd
              className={verse.english === null ? "missing" : undefined}
              data-layer={verse.segments.length ? "literal" : undefined}
            >
              {verse.english === null ? (
                "Not yet translated."
              ) : verse.segments.length ? (
                <Marked layer="literal" {...marked} />
              ) : (
                verse.english
              )}
            </dd>
          </div>
          <div>
            <dt>Readable{newest && ` v${newest.number}`}</dt>
            <dd
              className={!newest && verse.readable === null ? "missing" : undefined}
              data-layer={newest ? "readable" : undefined}
              data-version={newest?.number}
            >
              {newest ? (
                <Marked layer="readable" readable={newest} {...marked} />
              ) : (
                (verse.readable ?? "Not drafted yet.")
              )}
            </dd>
          </div>
        </dl>
        {open > 0 && (
          <p className="thread-count">
            <a href={`${page}#threads`}>{openCount(open)}</a>
          </p>
        )}
        <Status council={council} ref_={verse.ref} read={read} />
      </div>
    </div>
  );
}

/** How many active members approve vNUMBER of REF. */
const approving = (council: Council, ref: string, number: number) =>
  (council.approvals?.[ref] ?? []).filter((a) => a.number === number).length;

/** The signed-in member's approval on REF: the version, or undefined. */
const yours = (council: Council, ref: string) =>
  council.you && council.approvals?.[ref]?.find((a) => a.member === council.you!.name)?.number;

/**
 * A verse's status (#119): no version yet; in review, k of n approving the
 * newest version; accepted; or accepted by an admin, with a link to the
 * verse on /read/, where the accepted text shows (#123). For a signed-in member,
 * where their approval stands.
 */
function Status({ council, ref_: ref, read }: { council: Council; ref_: string; read: string }) {
  const newest = council.versions[ref]?.at(-1);
  if (!newest) {
    return (
      <p className="vstatus">
        <span className="chip none">No version yet</span>
      </p>
    );
  }
  const accepted = council.accepted?.[ref];
  const of = `of ${council.members}`;
  const inReview = accepted?.number !== newest.number;
  const mine = yours(council, ref);
  return (
    <p className="vstatus">
      {accepted && (
        <span className={accepted.forced ? "chip forced" : "chip accepted"}>
          {accepted.forced ? "Accepted by an admin" : "Accepted"}: v{accepted.number} ·{" "}
          {approving(council, ref, accepted.number)} {of}
        </span>
      )}
      {accepted && <a href={read}>Published on /read/</a>}
      {inReview && (
        <span className="chip">
          In review: v{newest.number} · {approving(council, ref, newest.number)} {of}
        </span>
      )}
      {council.you && (
        <span className="you">
          {mine === newest.number
            ? `You approved v${mine}`
            : mine
              ? `Your approval is on v${mine}, an earlier version`
              : inReview
                ? "Waiting for you"
                : null}
        </span>
      )}
    </p>
  );
}

/** One button that posts to the verse's ACTION (approve, withdraw). */
function VerseAction({
  csrf,
  here,
  action,
  number,
  label,
  primary,
}: {
  csrf: string;
  here: string;
  action: "approve" | "withdraw";
  number?: number;
  label: string;
  primary?: boolean;
}) {
  return (
    <form method="post" action={`${here}${action}#approvals`}>
      <input type="hidden" name="_csrf" value={csrf} />
      {number !== undefined && <input type="hidden" name="number" value={number} />}
      <button type="submit" className={primary ? "button primary" : "text-button"}>
        {label}
      </button>
    </form>
  );
}

/**
 * Who approves what on a verse's page (#119): the accepted version and, when
 * an admin forced it, their reason; each active member's approval; the
 * member's approve and withdraw buttons; and the admin's form to accept a
 * version without full approval. Plain forms, so it works without JavaScript.
 */
function Approvals({
  versions,
  council,
  ref_: ref,
  here,
}: {
  versions: Version[];
  council: Council;
  ref_: string;
  here: string;
}) {
  const newest = versions.at(-1);
  const accepted = council.accepted?.[ref];
  const approvals = council.approvals?.[ref] ?? [];
  const mine = yours(council, ref);
  const { csrf, you } = council;
  const refused = council.view?.refused;
  return (
    <section aria-labelledby="approvals" className="approvals">
      <h2 id="approvals">Approvals</h2>
      {refused && (
        <p className="error" role="alert" id="refused">
          {refused.error}
        </p>
      )}
      {!newest ? (
        <p className="note">Nothing to approve yet: the verse has no version.</p>
      ) : (
        <>
          {accepted && (
            <p className="notice">
              v{accepted.number} was accepted{" "}
              {accepted.forced
                ? `by ${accepted.forced.by} without full approval`
                : "by the whole council"}{" "}
              on <time dateTime={accepted.at}>{SAVED_AT.format(new Date(accepted.at))} UTC</time>.
              {accepted.forced && (
                <>
                  {" "}
                  Reason: <q>{accepted.forced.reason}</q>
                </>
              )}
            </p>
          )}
          <p>
            A version is accepted when every active member approves it.{" "}
            {approving(council, ref, newest.number)} of {council.members} approve v{newest.number},
            the newest.
          </p>
          <ul className="roster">
            {(council.roster ?? []).map((name) => {
              const theirs = approvals.find((a) => a.member === name)?.number;
              return (
                <li key={name}>
                  <span>{name}</span>
                  <span className={theirs ? "yes" : undefined}>
                    {theirs === undefined
                      ? "Not yet"
                      : theirs === newest.number
                        ? `Approved v${theirs}`
                        : `Approved v${theirs}, an earlier version`}
                  </span>
                </li>
              );
            })}
          </ul>
          {csrf && (
            <div className="acts">
              {mine !== newest.number && (
                <VerseAction
                  csrf={csrf}
                  here={here}
                  action="approve"
                  number={newest.number}
                  label={`Approve v${newest.number}`}
                  primary
                />
              )}
              {mine !== undefined && (
                <VerseAction
                  csrf={csrf}
                  here={here}
                  action="withdraw"
                  label={`Withdraw your approval of v${mine}`}
                />
              )}
            </div>
          )}
          {csrf && (
            <p className="hint">To approve an earlier version, use its button in the history.</p>
          )}
          {csrf && you?.admin && (
            <form
              method="post"
              action={`${here}accept#approvals`}
              className="account-form panel force"
            >
              <input type="hidden" name="_csrf" value={csrf} />
              <h3>Admin: accept without full approval</h3>
              <p className="hint">
                Makes the version the accepted text now. The reason is shown publicly on the verse.
              </p>
              <fieldset className="field roles">
                <legend>Version</legend>
                {[...versions].reverse().map((v) => (
                  <label key={v.number}>
                    <input
                      type="radio"
                      name="number"
                      value={v.number}
                      required
                      defaultChecked={v.number === (refused?.number ?? newest.number)}
                    />{" "}
                    v{v.number}
                  </label>
                ))}
              </fieldset>
              <div className="field">
                <label htmlFor="reason">Reason</label>
                <textarea
                  id="reason"
                  name="reason"
                  rows={3}
                  required
                  maxLength={MAX_REASON}
                  aria-describedby={refused?.reason !== undefined ? "refused" : undefined}
                  defaultValue={refused?.reason ?? ""}
                />
              </div>
              <button type="submit" className="button">
                Accept without full approval
              </button>
            </form>
          )}
        </>
      )}
    </section>
  );
}

const SAVED_AT = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "UTC",
});

const Approvers = ({ names }: { names: string[] }) => (
  <span className="approvers">
    {names.length ? ` · approved by ${names.join(", ")}` : " · no approvals"}
  </span>
);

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
  council,
  here,
}: {
  verse: StudyVerse;
  versions: Version[];
  council: Council;
  /** The verse page's own address. */
  here: string;
}) {
  const { csrf, view = {} } = council;
  const mine = yours(council, verse.ref);
  const approvers = (n: number) =>
    (council.approvals?.[verse.ref] ?? []).filter((a) => a.number === n).map((a) => a.member);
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
                <Approvers names={approvers(v.number)} />
                {csrf && mine !== v.number && (
                  <VerseAction
                    csrf={csrf}
                    here={here}
                    action="approve"
                    number={v.number}
                    label={`Approve v${v.number}`}
                  />
                )}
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

const LAYER_NAMES: Record<Layer, string> = {
  verse: "The whole verse",
  greek: "The Greek",
  literal: "The literal",
  readable: "The readable",
};

/** "The Greek: <q>ἐν ἀρχῇ</q>", "The readable v2: <q>In the beginning</q>" */
function ThreadTitle({ thread: t }: { thread: Thread }) {
  if (t.layer === "verse") return LAYER_NAMES.verse;
  return (
    <>
      {LAYER_NAMES[t.layer]}
      {t.version !== undefined && ` v${t.version}`}:{" "}
      <q lang={t.layer === "greek" ? "grc" : undefined}>{t.quote}</q>
    </>
  );
}

/** "Anna, November 30, 2026 at 2:05 PM UTC" */
const When = ({ who, at }: { who: string; at: string }) => (
  <>
    {who}, <time dateTime={at}>{SAVED_AT.format(new Date(at))} UTC</time>
  </>
);

/**
 * One thread: what it is on, its comments, and for a member a reply box and
 * a button to resolve or reopen it. Its words are quoted as they were, with a
 * note when the text under it has changed since.
 */
function ThreadBody({
  thread: t,
  verse,
  versions,
  council: { csrf, view = {} },
  here,
}: {
  thread: Thread;
  verse: StudyVerse;
  versions: Version[];
  council: Council;
  here: string;
}) {
  const newest = versions.at(-1);
  const moved = t.layer !== "verse" && !placed(t, verse, versions);
  const refused = view.comment?.thread === t.id ? view.comment : undefined;
  const action = `${here}threads/${t.id}/`;
  const id = `reply-${t.id}`;
  // Each thread's reply and resolve have their own names, as Members.tsx does.
  const which = (
    <span className="visually-hidden">
      : <ThreadTitle thread={t} />, started by {t.by}
    </span>
  );
  return (
    <>
      {t.layer === "readable" && newest && t.version !== newest.number && (
        <p className="note">
          On v{t.version}; the newest is v{newest.number}.{" "}
          <a href={`${here}?v=${t.version}#open-title`}>Read v{t.version}</a>
        </p>
      )}
      {moved && (
        <p className="note">
          The words have changed since this thread was started. It quotes them as they were.
        </p>
      )}
      <ol className="comments">
        {t.comments.map((c, i) => (
          <li key={i}>
            <p className="byline">
              <When who={c.author} at={c.at} />
            </p>
            <p className="comment-text">{c.body}</p>
          </li>
        ))}
      </ol>
      {t.resolved && (
        <p className="note">
          Resolved by <When who={t.resolved.by} at={t.resolved.at} />.
        </p>
      )}
      {csrf && (
        <>
          <form method="post" action={action} className="account-form thread-form">
            <input type="hidden" name="_csrf" value={csrf} />
            <div className="field">
              <label htmlFor={id}>
                Reply
                {which}
              </label>
              <textarea
                id={id}
                name="body"
                rows={3}
                required
                maxLength={MAX_COMMENT}
                aria-describedby={refused ? `${id}-error` : undefined}
                aria-invalid={refused ? true : undefined}
                defaultValue={refused?.body}
              />
            </div>
            {refused && (
              <p className="error" role="alert" id={`${id}-error`}>
                {refused.error}
              </p>
            )}
            <button type="submit" className="button primary">
              Reply
              {which}
            </button>
          </form>
          <form method="post" action={action} className="resolve-form">
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="hidden" name="resolve" value={t.resolved ? "0" : "1"} />
            <button type="submit" className="button">
              {t.resolved ? "Reopen this thread" : "Resolve this thread"}
              {which}
            </button>
          </form>
        </>
      )}
    </>
  );
}

/**
 * A verse's comment threads (#120): the open ones, the resolved ones
 * collapsed, and for a member a form to start one. Without JavaScript a new
 * thread is two steps: pick the layer (a GET, ?layer=), then the first and
 * last word and the comment.
 */
function Threads({
  verse,
  threads,
  versions,
  council,
  here,
}: {
  verse: StudyVerse;
  threads: Thread[];
  versions: Version[];
  council: Council;
  here: string;
}) {
  const { csrf, view = {} } = council;
  const newest = versions.at(-1);
  const open = threads.filter((t) => !t.resolved);
  const resolved = threads.filter((t) => t.resolved);
  const refused = view.comment && view.comment.thread === undefined ? view.comment : undefined;
  const layer = refused?.layer ?? view.layer ?? "verse";
  // What each layer offers to start and end a range on.
  const choices = (l: Layer) => units(l, verse, newest?.text).filter((u) => u.ns.length > 0);
  const offered = (l: Layer) => l === "verse" || choices(l).length > 0;
  const words = choices(layer);
  const body = { verse, versions, council, here };
  return (
    <section aria-labelledby="threads" className="threads">
      <h2 id="threads">Threads</h2>
      {open.length === 0 && <p className="note">No open threads on this verse.</p>}
      {open.map((t) => (
        <article
          key={t.id}
          id={`thread-${t.id}`}
          className="thread"
          aria-labelledby={`thread-${t.id}-title`}
        >
          <h3 id={`thread-${t.id}-title`}>
            <ThreadTitle thread={t} />
          </h3>
          <p className="byline">
            Started by <When who={t.by} at={t.at} />
          </p>
          <ThreadBody thread={t} {...body} />
        </article>
      ))}
      {resolved.length > 0 && (
        <>
          <h3>Resolved</h3>
          {resolved.map((t) => (
            <details key={t.id} id={`thread-${t.id}`} className="thread">
              <summary>
                <ThreadTitle thread={t} />
              </summary>
              <p className="byline">
                Started by <When who={t.by} at={t.at} />
              </p>
              <ThreadBody thread={t} {...body} />
            </details>
          ))}
        </>
      )}
      <h3 id="new-thread">Start a thread</h3>
      {csrf ? (
        <>
          <form method="get" action={`${here}#new-thread`} className="compare-form">
            <div className="field">
              <label htmlFor="layer">On</label>
              <select id="layer" name="layer" defaultValue={layer}>
                {(["verse", "greek", "literal", "readable"] as const).filter(offered).map((l) => (
                  <option key={l} value={l}>
                    {LAYER_NAMES[l]}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="button">
              Choose
            </button>
          </form>
          {offered(layer) ? (
            <form
              method="post"
              action={`${here}threads/`}
              className="account-form thread-form new-thread"
            >
              <input type="hidden" name="_csrf" value={csrf} />
              <input type="hidden" name="layer" value={layer} />
              {layer === "readable" && (
                <input type="hidden" name="version" value={newest?.number} />
              )}
              <p className="hint">
                {layer === "verse"
                  ? "On the whole verse."
                  : `On words of ${LAYER_NAMES[layer].toLowerCase()}${layer === "readable" ? ` v${newest?.number}` : ""}: one word, or the first and last of a range.`}
              </p>
              {layer !== "verse" && (
                <div className="range">
                  {(["start", "end"] as const).map((key) => (
                    <div className="field" key={key}>
                      <label htmlFor={`thread-${key}`}>
                        {key === "start" ? "From word" : "To word"}
                      </label>
                      <select
                        id={`thread-${key}`}
                        name={key}
                        lang={layer === "greek" ? "grc" : undefined}
                        defaultValue={
                          refused?.[key] ||
                          (key === "start" ? words[0]!.ns[0] : words.at(-1)!.ns.at(-1))
                        }
                      >
                        {words.map((u, i) => {
                          const n = key === "start" ? u.ns[0]! : u.ns.at(-1)!;
                          return (
                            <option key={i} value={n}>
                              {`${i + 1}. ${u.text}`}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  ))}
                </div>
              )}
              <div className="field">
                <label htmlFor="thread-body">Comment</label>
                <textarea
                  id="thread-body"
                  name="body"
                  rows={4}
                  required
                  maxLength={MAX_COMMENT}
                  aria-describedby={refused ? "thread-error" : undefined}
                  aria-invalid={refused ? true : undefined}
                  defaultValue={refused?.body}
                />
              </div>
              {refused && (
                <p className="error" role="alert" id="thread-error">
                  {refused.error}
                </p>
              )}
              <button type="submit" className="button primary">
                Start the thread
              </button>
            </form>
          ) : (
            <p className="note">
              {layer === "readable"
                ? "The readable layer has no saved version yet: save one, then comment on its words."
                : "This layer has no words to comment on in this verse."}
            </p>
          )}
        </>
      ) : (
        <p className="note">
          <a href={`${SIGN_IN}?${new URLSearchParams({ next: here })}`}>Sign in</a> to start or
          reply to a thread. Anyone can read them.
        </p>
      )}
    </section>
  );
}
