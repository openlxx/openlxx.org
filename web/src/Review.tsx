// The council's review pages (/review/<slug>/<chapter>/ and a verse's own,
// /review/<slug>/<chapter>/<verse>/), rendered by the server for each request
// and enhanced by council.ts. Each verse shows its Greek words with their
// glosses, each opening its details as on /study/ (#275), and both English
// layers, then where it stands and the signed-in member's next step (#166). A verse's page follows the
// work: read, discuss (threads, #120), revise (versions, #118), approve (#119).
import {
  chapterHref,
  isTitle,
  REVIEW,
  reviewBookHref,
  reviewHref,
  studyHref,
  chapterJson,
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
import { LAYERS, locate, units, type Layer, type Unit } from "../../src/council/anchors";
import { diffWords } from "../../src/council/diff";
import { ChapterHeading, Crumbs, names, VerseNumber } from "./Reading";
import { GreekWords, TextNote, WitnessPanel } from "./Study";
import { Alignment, alignReason } from "./Align";
import { Renderings, SuggestedVerse } from "./Suggest";
import { FootnoteList, FootnoteMark, FootnoteText, type ShownNote, shownNotes } from "./Footnotes";

const signIn = (next: string) => `${SIGN_IN}?${new URLSearchParams({ next })}`;

const DATE_SHORT = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const DATE_TIME = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "UTC",
});

/** "Nov 30, 2026" (shared with Attention.tsx and Members.tsx). */
export const formatDate = (iso: string): string => DATE_SHORT.format(new Date(iso));

/** "November 30, 2026 at 2:05 PM UTC". */
export const formatDateTime = (iso: string): string => `${DATE_TIME.format(new Date(iso))} UTC`;

/** "31 verses: 1 accepted, 12 in review, 18 without a version" */
function tally(council: Council, verses: StudyVerse[]): string {
  const count = (k: Stage["kind"]) => verses.filter((v) => stage(council, v.ref).kind === k).length;
  const parts = [
    [count("accepted"), "accepted"],
    [count("forced"), "accepted by an admin"],
    [count("open"), "in review"],
    [count("none"), "without a version"],
  ] as const;
  const said = parts.filter(([n]) => n > 0).map(([n, what]) => `${n} ${what}`);
  return `${verses.length} ${verses.length === 1 ? "verse" : "verses"}${said.length ? `: ${said.join(", ")}` : ""}`;
}

export function ReviewPage({ review }: { review: Review }) {
  const { chapter } = review;
  const { slug } = chapter.book;
  const verses = chapter.items.filter((i): i is StudyVerse => i.kind === "verse");
  const at = verses.findIndex((v) => v.verse === review.verse);
  const one = verses[at];
  const chapterReview = reviewHref(slug, chapter.label);
  return (
    <article className="chapter study review" data-words={chapterJson(slug, chapter.label)}>
      <Crumbs
        root={{ href: REVIEW, label: "Review" }}
        book={{ english: chapter.book.english, href: reviewBookHref(slug) }}
        chapter={one && { href: chapterReview, title: chapter.title }}
      />
      {one ? (
        <VersePage
          review={review}
          verse={one}
          at={at}
          verses={verses}
          title={`${chapter.title}:${one.verse}`}
          here={reviewHref(slug, chapter.label, one.verse)}
          back={`${chapterReview}#${one.anchor}`}
          backLabel={`Verse ${one.verse} in ${chapter.title}`}
        />
      ) : (
        <ChapterPage review={review} verses={verses} />
      )}
    </article>
  );
}

/** The chapter: every verse with its status, the verses that need the member first in mind. */
function ChapterPage({ review, verses }: { review: Review; verses: StudyVerse[] }) {
  const { chapter, council } = review;
  const { slug } = chapter.book;
  // A verse our text does not have (#452) has nothing to translate or approve.
  const ours = verses.filter((v) => v.words.length > 0);
  const needy = ours.filter((v) => stage(council, v.ref).needs);
  return (
    <>
      <ChapterHeading chapter={chapter} />
      <p className="subline">
        Review · {tally(council, ours)}. <a href={chapterHref(slug, chapter.label)}>Read</a> ·{" "}
        <a href={studyHref(slug, chapter.label)}>Study</a> ·{" "}
        <a href={reviewBookHref(slug)}>Progress</a>
        {!council.you && (
          <>
            {" · "}
            <a href={signIn(reviewHref(slug, chapter.label))}>Council members sign in</a>
          </>
        )}
      </p>
      {council.you && (
        <p
          className="notice needs-you"
          data-next-needs-you={needy[0] ? `#${needy[0].anchor}` : undefined}
        >
          {needy.length === 0 ? (
            "Nothing in this chapter is waiting for your approval."
          ) : (
            <>
              {needy.length === 1
                ? "1 verse is waiting for your approval."
                : `${needy.length} verses are waiting for your approval.`}{" "}
              <a href={`#${needy[0]!.anchor}`}>Go to verse {needy[0]!.verse}</a>
            </>
          )}
        </p>
      )}
      <div className="verses">
        {chapter.items.map((item, i) =>
          item.kind === "verse" ? (
            <ReviewVerse
              key={item.anchor}
              verse={item}
              council={council}
              here={reviewHref(slug, chapter.label, item.verse)}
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
  );
}

/**
 * One verse opened up, in the order of the work: the verse (read), its
 * threads (discuss), a new version and the versions so far (revise), and who
 * approves what (approve). Wide screens put the threads beside the rest.
 */
function VersePage({
  review: { chapter, council: all },
  verse,
  at,
  verses,
  title,
  here,
  back,
  backLabel,
}: {
  review: Review;
  verse: StudyVerse;
  at: number;
  verses: StudyVerse[];
  title: string;
  here: string;
  back: string;
  backLabel: string;
}) {
  const { slug } = chapter.book;
  // Nothing to write, align or approve where our text does not have the verse (#452): no forms.
  const none = verse.words.length === 0;
  const council = none ? { ...all, csrf: undefined } : all;
  const versions = council.versions[verse.ref] ?? [];
  const threads = council.threads?.[verse.ref] ?? [];
  const [prev, next] = [verses[at - 1], verses[at + 1]];
  const shown = shownVersion(versions, council, true);
  const openThreads = threads.filter((t) => !t.resolved).length;
  const hasWrite = Boolean(council.csrf || shown || council.suggestion || council.precedents);
  const defaultTab = hasWrite ? "write" : "threads";
  return (
    <>
      <p className="subline" data-next-needs-you={council.next?.href}>
        Verse {at + 1} of {verses.length}
        {prev && (
          <>
            {" · "}
            <a rel="prev" href={reviewHref(slug, chapter.label, prev.verse)}>
              Previous verse
            </a>
          </>
        )}
        {next && (
          <>
            {" · "}
            <a rel="next" href={reviewHref(slug, chapter.label, next.verse)}>
              Next verse
              {council.next?.href === reviewHref(slug, chapter.label, next.verse) && " (needs you)"}
            </a>
          </>
        )}
        {council.next &&
          council.next.href !== (next && reviewHref(slug, chapter.label, next.verse)) && (
            <>
              {" · "}
              <a href={council.next.href}>Next verse that needs you: {council.next.title}</a>
            </>
          )}
        {" · "}
        <a href={`${chapterHref(slug, chapter.label)}#${verse.anchor}`}>Read</a>
        {" · "}
        <a href={`${studyHref(slug, chapter.label)}#${verse.anchor}`}>Study</a>
      </p>
      <div className="title-row">
        <h1>{title}</h1>
        {!none && <Chip council={council} ref_={verse.ref} />}
      </div>
      <div className="verses">
        <ReviewVerse
          verse={verse}
          council={council}
          here={here}
          page=""
          href={back}
          label={backLabel}
        />
      </div>
      {council.csrf && (
        <details className="review-guide">
          <summary>Review guide</summary>
          <ul>
            <li>
              <b>Versions:</b> saving adds a new version and carries alignment over for words you
              keep; earlier versions stay as they are.
            </li>
            <li>
              <b>Footnotes:</b> select words and choose Add footnote, or write{" "}
              <code>[the words](the footnote)</code>.
            </li>
            <li>
              <b>AI suggestions:</b> replaces the editor text with an unsaved draft and marks the
              version as started from an AI suggestion.
            </li>
            <li>
              <b>Alignment:</b> pair Greek words with the English that renders them, or mark added
              English as supplied. Every word on both sides needs a group before approval.
            </li>
            <li>
              <b>Threads:</b> select words in any layer to start a thread on them, or open Start a
              thread.
            </li>
            <li>
              <b>Approvals:</b> a version is accepted when every active member approves it.
            </li>
            <li>
              <b>Shortcuts:</b> press <kbd>p</kbd> for previous verse, <kbd>n</kbd> for next verse,
              and <kbd>j</kbd> for the next verse that needs you.
            </li>
          </ul>
        </details>
      )}
      <nav className="review-tabs" aria-label="Verse sections" data-review-tabs="">
        {hasWrite && (
          <button
            type="button"
            className="review-tab"
            data-tab-target="write"
            aria-pressed={defaultTab === "write" ? "true" : "false"}
          >
            Write &amp; Align
          </button>
        )}
        <button
          type="button"
          className="review-tab"
          data-tab-target="threads"
          aria-pressed={defaultTab === "threads" ? "true" : "false"}
        >
          Threads ({openThreads})
        </button>
        <button
          type="button"
          className="review-tab"
          data-tab-target="versions"
          aria-pressed="false"
        >
          Versions ({versions.length})
        </button>
        <button
          type="button"
          className="review-tab"
          data-tab-target="approvals"
          aria-pressed="false"
        >
          Approvals
        </button>
      </nav>
      <div className="detail" data-active-tab={defaultTab}>
        <Threads
          verse={verse}
          threads={threads}
          versions={versions}
          council={council}
          here={here}
        />
        <div className="work">
          {council.suggestion && (
            <SuggestedVerse suggestion={council.suggestion} edit={!!council.csrf} />
          )}
          {council.precedents && <Renderings precedents={council.precedents} />}
          {council.csrf && (
            <Write verse={verse} versions={versions} council={council} here={here} />
          )}
          {shown && (
            <Alignment
              verse={verse}
              version={shown}
              versions={versions}
              council={council}
              here={here}
            />
          )}
          <Versions verse={verse} versions={versions} council={council} here={here} />
          <Approvals versions={versions} council={council} ref_={verse.ref} here={here} />
        </div>
      </div>
    </>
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

/** Where THREADS are, on the verse's page, PAGE: the thread, or the list when there are several. */
const threadHref = (threads: Thread[], page: string) =>
  `${page}#${threads.length > 1 ? "threads" : `thread-${threads[0]!.id}`}`;

/**
 * The link from words to the threads on them. data-threads lets the script
 * (council.ts) light up a thread's words and the reverse.
 */
function ThreadLink({
  threads,
  page,
  className,
  announce = true,
  children,
}: {
  threads: Thread[];
  page: string;
  className: string;
  announce?: boolean;
  children: ReactNode;
}) {
  const many = announce && threads.length > 1;
  return (
    <a
      className={className}
      href={threadHref(threads, page)}
      data-threads={threads.map((t) => t.id).join(" ")}
    >
      {children}
      {many && <span className="visually-hidden"> ({threads.length} threads)</span>}
    </a>
  );
}

/**
 * A Greek word: it opens the word's details, as on /study/ (ReviewWords.tsx),
 * with a link to its threads there. One word per verse is a Tab stop; the
 * arrow keys move between them. A span, not a button, so words can still be
 * selected to start a thread (council.ts, data-s and data-e).
 */
function GreekWord({
  n,
  i,
  threads,
  page,
  children,
}: {
  n: number;
  i: number;
  threads: Thread[];
  page: string;
  children: ReactNode;
}) {
  const on = threads.length > 0;
  return (
    <span
      className={on ? "w threaded" : "w"}
      role="button"
      tabIndex={i === 0 ? 0 : -1}
      aria-expanded="false"
      data-s={n}
      data-e={n}
      data-threads={on ? threads.map((t) => t.id).join(" ") : undefined}
      data-href={on ? threadHref(threads, page) : undefined}
    >
      {children}
      {on && (
        <span className="visually-hidden" lang="en">
          {" "}
          ({threads.length === 1 ? "1 thread" : `${threads.length} threads`})
        </span>
      )}
    </span>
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
  notes = [],
}: {
  layer: Layer;
  verse: StudyVerse;
  threads: Thread[];
  versions: Version[];
  readable?: Version;
  page: string;
  /** The readable version's footnotes (#259): each marker follows its last word. */
  notes?: readonly ShownNote[];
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
    const at = runs.slice(0, i).reduce((n, p) => n + p.units.length, 0);
    if (!r.threads.length) {
      return (
        <span key={i}>
          {i > 0 && " "}
          {r.units.map((u, j) => (
            <Fragment key={j}>
              {j > 0 && " "}
              <UnitText u={u} />
              {notes
                .filter((n) => n.last === at + j + 1)
                .map((n) => (
                  <FootnoteMark key={n.id} note={n} />
                ))}
            </Fragment>
          ))}
        </span>
      );
    }
    // Split threaded runs whenever a unit has footnotes ending on it so each
    // FootnoteMark (<a>) renders as a sibling immediately after </ThreadLink>.
    const chunks = r.units.reduce<
      readonly { readonly units: readonly Unit[]; readonly marks: readonly ShownNote[] }[]
    >((acc, u, j) => {
      const unitNotes = notes.filter((n) => n.last === at + j + 1);
      const last = acc.at(-1);
      if (last && last.marks.length === 0) {
        return [...acc.slice(0, -1), { units: [...last.units, u], marks: unitNotes }];
      }
      return [...acc, { units: [u], marks: unitNotes }];
    }, []);
    return (
      <span key={i}>
        {i > 0 && " "}
        {chunks.map((chunk, c) => (
          <Fragment key={c}>
            {c > 0 && " "}
            <ThreadLink
              className="threaded"
              threads={r.threads}
              page={page}
              announce={c === chunks.length - 1}
            >
              {chunk.units.map((u, j) => (
                <Fragment key={j}>
                  {j > 0 && " "}
                  <UnitText u={u} />
                </Fragment>
              ))}
            </ThreadLink>
            {chunk.marks.map((n) => (
              <FootnoteMark key={n.id} note={n} />
            ))}
          </Fragment>
        ))}
      </span>
    );
  });
}

const threadCount = (open: number, resolved: number) =>
  [open && `${open} open ${open === 1 ? "thread" : "threads"}`, resolved && `${resolved} resolved`]
    .filter(Boolean)
    .join(", ");

/** The version shown as the readable layer: the one ?v= asks for on a verse's page, or the newest. */
const shownVersion = (versions: Version[], council: Council, one: boolean) =>
  (one && versions.find((v) => v.number === council.view?.open)) || versions.at(-1);

/**
 * A verse: its number links to HREF (the verse's own page, or back to the
 * chapter from there), then the Greek and the two English layers, words with
 * open threads underlined and linked to them. On a verse's page (PAGE is "")
 * the readable layer can show any version; on the chapter, the newest. A row
 * of where the verse stands and the member's next step follows.
 */
function ReviewVerse({
  verse,
  council,
  here,
  page = here,
  href,
  label,
}: {
  verse: StudyVerse;
  council: Council;
  /** The verse's own page. */
  here: string;
  /** Where the verse's threads are: "" on its own page. */
  page?: string;
  href: string;
  /** The link's accessible name: where it goes. */
  label: string;
}) {
  const one = page === "";
  const versions = council.versions[verse.ref] ?? [];
  const threads = council.threads?.[verse.ref] ?? [];
  const newest = versions.at(-1);
  const shown = shownVersion(versions, council, one);
  const accepted = council.accepted?.[verse.ref];
  const greek = marks("greek", verse, threads, versions);
  const marked = { verse, threads, versions, page };
  const needs = !one && stage(council, verse.ref).needs;
  // The readable layer's footnotes (#259), listed below it.
  const notes = shownNotes(shown?.text ?? verse.readable ?? "", `${verse.anchor}-fn`);
  const classes = ["verse", isTitle(verse) && "title", needs && "needs"].filter(Boolean);
  return (
    <div className={classes.join(" ")} id={verse.anchor}>
      <div className="vhead">
        <VerseNumber verse={verse} href={href} label={label} />
      </div>
      <div className="vbody">
        {verse.words.length > 0 && (
          <GreekWords
            verse={verse}
            layer="greek"
            word={(w, i, text) => (
              <GreekWord n={w.n} i={i} threads={greek[i]!} page={page}>
                {text}
              </GreekWord>
            )}
          />
        )}
        <TextNote verse={verse} manuscripts={one} />
        {verse.words.length > 0 && (
          <dl className="layers">
            <div>
              <dt>Literal</dt>
              <dd
                className={verse.english === null ? "literal missing" : "literal"}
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
              <dt>Readable{shown && ` v${shown.number}`}</dt>
              <dd
                className={!shown && verse.readable === null ? "readable missing" : "readable"}
                data-layer={shown ? "readable" : undefined}
                data-version={shown?.number}
              >
                {shown ? (
                  <Marked layer="readable" readable={shown} notes={notes} {...marked} />
                ) : verse.readable === null ? (
                  "No version yet."
                ) : (
                  <FootnoteText text={verse.readable} notes={notes} />
                )}
              </dd>
              {notes.length > 0 && (
                <dd>
                  <FootnoteList notes={notes} label={`Footnotes to verse ${verse.verse}`} />
                </dd>
              )}
              {one && newest && versions.length > 1 && (
                <dd className="switch">
                  <span id="switch-label">Show</span>
                  <ul aria-labelledby="switch-label">
                    {versions.map((v) => (
                      <li key={v.number}>
                        <a
                          href={`${here}${v === newest ? "" : `?v=${v.number}`}#${verse.anchor}`}
                          aria-current={v === shown ? "true" : undefined}
                        >
                          v{v.number}
                          {accepted?.number === v.number && (
                            <>
                              <span aria-hidden="true"> ✓</span>
                              <span className="visually-hidden"> (accepted)</span>
                            </>
                          )}
                          {v === newest && <span className="visually-hidden"> (newest)</span>}
                        </a>
                      </li>
                    ))}
                  </ul>
                  {shown !== newest && (
                    <span>An earlier version. The newest is v{newest.number}.</span>
                  )}
                </dd>
              )}
            </div>
          </dl>
        )}
        {one && <WitnessPanel verse={verse} />}
        {verse.words.length > 0 && (
          <Status council={council} verse={verse} here={here} threads={one ? undefined : threads} />
        )}
      </div>
    </div>
  );
}

/** Where a verse stands, and whether it waits on the signed-in member's approval. */
interface Stage {
  kind: "none" | "open" | "accepted" | "forced";
  newest?: Version;
  /** The member's approval, when they have one. */
  mine?: number;
  needs: boolean;
}

/** How many active members approve vNUMBER of REF. */
const approving = (council: Council, ref: string, number: number) =>
  (council.approvals?.[ref] ?? []).filter((a) => a.number === number).length;

/** The signed-in member's approval on REF: the version, or undefined. */
const yours = (council: Council, ref: string) =>
  council.you && council.approvals?.[ref]?.find((a) => a.member === council.you!.name)?.number;

/** As the attention view has it (db/migrations): the newest is not accepted and lacks the member's approval. */
function stage(council: Council, ref: string): Stage {
  const newest = council.versions[ref]?.at(-1);
  const accepted = council.accepted?.[ref];
  const mine = yours(council, ref);
  if (!newest) return { kind: "none", needs: false };
  const kind =
    accepted?.number !== newest.number ? "open" : accepted.forced ? "forced" : "accepted";
  return { kind, newest, mine, needs: !!council.you && kind === "open" && mine !== newest.number };
}

/** A verse's status (#119): no version yet; in review, k of n approving the newest; accepted; or accepted by an admin. */
function Chip({ council, ref_: ref }: { council: Council; ref_: string }) {
  const { kind, newest } = stage(council, ref);
  if (!newest) return <span className="chip none">No version yet</span>;
  const of = `${approving(council, ref, newest.number)} of ${council.members} approvals`;
  return kind === "open" ? (
    <span className="chip">In review · {of}</span>
  ) : kind === "forced" ? (
    <span className="chip forced">Accepted by an admin · {of}</span>
  ) : (
    <span className="chip accepted">
      <span aria-hidden="true">✓ </span>Accepted · {of}
    </span>
  );
}

/**
 * Under a verse: its status, where the member's approval stands, and their
 * one next step, approving the newest version or writing the first. On the
 * chapter (with THREADS) also the thread count and a quiet way to edit; on
 * the verse's own page the status is by its title.
 */
function Status({
  council,
  verse,
  here,
  threads,
}: {
  council: Council;
  verse: StudyVerse;
  here: string;
  threads?: Thread[];
}) {
  const { csrf, you } = council;
  const { kind, newest, mine, needs } = stage(council, verse.ref);
  const accepted = council.accepted?.[verse.ref];
  const onChapter = threads !== undefined;
  const which = onChapter && <span className="visually-hidden"> of verse {verse.verse}</span>;
  const note =
    !you || !newest
      ? null
      : mine === newest.number
        ? `You approved v${mine}`
        : mine
          ? `Your approval is on v${mine}`
          : kind === "open"
            ? "Waiting for you"
            : null;
  const open = threads?.filter((t) => !t.resolved).length ?? 0;
  const said = threads && threadCount(open, threads.length - open);
  return (
    <div className="vstatus">
      {onChapter && <Chip council={council} ref_={verse.ref} />}
      {kind === "open" && accepted && <span className="you">v{accepted.number} is accepted</span>}
      {note && <span className="you">{note}</span>}
      {said && (
        <a href={`${here}#threads`}>
          {said}
          {which}
        </a>
      )}
      {csrf &&
        needs &&
        !newest!.aligned &&
        (onChapter ? (
          <a className="button" href={`${here}#align`}>
            Align v{newest!.number}
            {which}
          </a>
        ) : (
          shownVersion(council.versions[verse.ref] ?? [], council, true) === newest && (
            <Blocked id="status-blocked" reason={alignReason(verse, newest!)!}>
              Approve v{newest!.number}
            </Blocked>
          )
        ))}
      {csrf &&
        needs &&
        newest!.aligned &&
        (onChapter ||
          shownVersion(council.versions[verse.ref] ?? [], council, true) === newest) && (
          <VerseAction
            csrf={csrf}
            here={here}
            action="approve"
            number={newest!.number}
            back={onChapter ? verse.anchor : undefined}
            primary={!onChapter}
            button={onChapter}
          >
            Approve v{newest!.number}
            {which}
          </VerseAction>
        )}
      {csrf && onChapter && (
        <a className={newest ? "text-button" : "button"} href={`${here}#write`}>
          {newest ? "Revise" : "Write the first version"}
          {which}
        </a>
      )}
      {!csrf && onChapter && (
        <a className="open-verse" href={here}>
          Open<span className="visually-hidden"> verse {verse.verse}</span>
        </a>
      )}
      {!csrf && !onChapter && (
        <span className="you">
          Council members <a href={signIn(here)}>sign in</a> to comment, write and approve.
        </span>
      )}
    </div>
  );
}

/**
 * An approve control that waits on the version's alignment (#200): it stays
 * in the tab order, says why it does nothing, and links to the alignment.
 */
function Blocked({ id, reason, children }: { id: string; reason: string; children: ReactNode }) {
  return (
    <span className="blocked">
      <button type="button" className="button" aria-disabled="true" aria-describedby={id}>
        {children}
      </button>{" "}
      <span className="hint" id={id}>
        {reason} <a href="#align">Go to the alignment</a>
      </span>
    </span>
  );
}

/**
 * One button that posts to the verse's ACTION (approve, withdraw). From the
 * chapter, BACK is the verse's anchor there, and the answer goes back to it.
 */
function VerseAction({
  csrf,
  here,
  action,
  number,
  back,
  primary,
  button,
  children,
}: {
  csrf: string;
  here: string;
  action: "approve" | "withdraw";
  number?: number;
  back?: string;
  primary?: boolean;
  button?: boolean;
  children: ReactNode;
}) {
  const buttonClass = primary ? "button primary" : button ? "button" : "text-button";
  return (
    <form method="post" action={`${here}${action}#${back ?? "approvals"}`}>
      <input type="hidden" name="_csrf" value={csrf} />
      {number !== undefined && <input type="hidden" name="number" value={number} />}
      {back && <input type="hidden" name="back" value={back} />}
      <button type="submit" className={buttonClass}>
        {children}
      </button>
    </form>
  );
}

/**
 * Who approves what on a verse's page (#119): the accepted version and, when
 * an admin forced it, their reason; each active member's approval; the
 * member's withdraw button; and the admin's form to accept a version without
 * full approval. Approving is the verse's next step, by its status, or a
 * version's own button. Plain forms, so it works without JavaScript.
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
    <section aria-labelledby="approvals" className="approvals" data-tab="approvals">
      <h2 id="approvals">
        Approvals
        {newest && (
          <span className="count">
            {" "}
            {approving(council, ref, newest.number)} of {council.members} on v{newest.number}
          </span>
        )}
      </h2>
      {refused && (
        <p className="error" role="alert" id="refused">
          {refused.error}
        </p>
      )}
      {!newest ? (
        <p className="note">Nothing to approve yet. The verse has no version.</p>
      ) : (
        <>
          {accepted && (
            <p className="notice">
              v{accepted.number} was accepted{" "}
              {accepted.forced
                ? `by ${accepted.forced.by} without full approval`
                : "by the whole council"}{" "}
              on <time dateTime={accepted.at}>{formatDateTime(accepted.at)}</time>.
              {accepted.forced && (
                <>
                  {" "}
                  Reason: <q>{accepted.forced.reason}</q>
                </>
              )}
            </p>
          )}
          <ul className="roster">
            {(council.roster ?? []).map((name) => {
              const theirs = approvals.find((a) => a.member === name)?.number;
              return (
                <li key={name}>
                  <span>{name}</span>
                  <span className={theirs === newest.number ? "yes" : undefined}>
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
          {csrf && mine !== undefined && (
            <div className="acts">
              <VerseAction csrf={csrf} here={here} action="withdraw">
                Withdraw your approval of v{mine}
              </VerseAction>
            </div>
          )}
          {csrf && you?.admin && !versions.some((v) => v.aligned) && (
            <p className="hint">
              An admin can accept a version without full approval once its alignment is complete.
            </p>
          )}
          {csrf && you?.admin && versions.some((v) => v.aligned) && (
            <form method="post" action={`${here}accept#approvals`} className="account-form force">
              <input type="hidden" name="_csrf" value={csrf} />
              <fieldset className="panel">
                <legend>Admin: accept without full approval</legend>
                <p className="hint">
                  Makes the version the accepted text now. The reason is shown publicly on the
                  verse.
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
                        disabled={!v.aligned}
                        defaultChecked={
                          v.number ===
                          (refused?.number ?? versions.filter((x) => x.aligned).at(-1)?.number)
                        }
                      />{" "}
                      v{v.number}
                      {!v.aligned && " (not aligned)"}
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
                    aria-invalid={refused?.reason !== undefined ? true : undefined}
                    aria-describedby={refused?.reason !== undefined ? "refused" : undefined}
                    defaultValue={refused?.reason ?? ""}
                  />
                </div>
                <button type="submit" className="button">
                  Accept without full approval
                </button>
              </fieldset>
            </form>
          )}
        </>
      )}
    </section>
  );
}

/** A signed-in member's new version (#118): it starts from the version shown, or the literal. */
function Write({
  verse,
  versions,
  council,
  here,
}: {
  verse: StudyVerse;
  versions: Version[];
  council: Council;
  here: string;
}) {
  const { csrf, view = {} } = council;
  const newest = versions.at(-1);
  const shown = shownVersion(versions, council, true);
  const next = (newest?.number ?? 0) + 1;
  return (
    <section aria-labelledby="write" className="write" data-tab="write">
      <h2 id="write">Write a new version</h2>
      <form method="post" action={`${here}#versions`} className="account-form version-form">
        <input type="hidden" name="_csrf" value={csrf} />
        <input type="hidden" name="base" value={view.draft?.base ?? newest?.number ?? 0} />
        <input type="hidden" name="from" value={shown?.number ?? 0} />
        {/* Filled when the member starts from the suggested verse (#202, council.ts). */}
        <input type="hidden" name="prefill" value="" />
        {/* "1" when the editor was filled from an AI suggestion (#260, council.ts). */}
        <input type="hidden" name="ai" value="" />
        <div className="field">
          <label htmlFor="text">Readable English</label>
          <p className="hint" id="text-hint">
            {shown
              ? `Starts from v${shown.number}; saves as v${next}.`
              : "Starts from the literal; saves as v1."}
          </p>
          <div className="field-tools">
            <button
              type="button"
              className="text-button"
              data-footnote="text"
              aria-describedby="footnote-hint"
            >
              Add footnote
            </button>
            <button
              type="button"
              className="text-button"
              data-ai-suggest={`${here}suggest`}
              aria-describedby="ai-hint"
              disabled={!council.ai}
            >
              Suggest with AI
            </button>
          </div>
          <p className="hint" id="footnote-hint">
            Select words and choose Add footnote to insert [words](note).
          </p>
          <p className="hint" id="ai-hint">
            {council.ai
              ? "Replaces the editor text with an unsaved AI draft."
              : "AI suggestions aren’t configured on this server. Write the verse yourself, or ask an admin to enable them."}
          </p>
          <textarea
            id="text"
            name="text"
            rows={5}
            required
            maxLength={MAX_VERSION}
            aria-describedby={
              view.draft ? "text-hint footnote-hint text-error" : "text-hint footnote-hint"
            }
            aria-invalid={view.draft ? true : undefined}
            defaultValue={view.draft?.text ?? shown?.text ?? verse.english ?? ""}
          />
        </div>
        {view.draft && (
          <p className="error" role="alert" id="text-error">
            {view.draft.error}
          </p>
        )}
        <button type="submit" className="button primary">
          Save as v{next}
        </button>
      </form>
    </section>
  );
}

/**
 * A verse's readable versions (#118), newest first, each with its text, who
 * wrote and approved it, and links to show it as the readable layer or
 * compare it with the one before; then the changes between two of them.
 * Everything is a link or a plain form, so it works without JavaScript.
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
  here: string;
}) {
  const { csrf, view = {} } = council;
  const { mine, needs } = stage(council, verse.ref);
  const accepted = council.accepted?.[verse.ref];
  const approvers = (n: number) =>
    (council.approvals?.[verse.ref] ?? []).filter((a) => a.number === n).map((a) => a.member);
  const newest = versions.at(-1);
  const shown = shownVersion(versions, council, true);
  const find = (n: number | undefined) => versions.find((v) => v.number === n);
  const [from, to] = view.compare
    ? view.compare.map(find)
    : [find((newest?.number ?? 0) - 1), newest];
  const saved = view.saved;
  return (
    <section aria-labelledby="versions" className="versions" data-tab="versions">
      <h2 id="versions">Versions{newest && <span className="count"> {versions.length}</span>}</h2>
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
      {!newest ? (
        <p className="note">None yet. The first version starts from the literal.</p>
      ) : (
        <>
          <ol className="history" reversed>
            {[...versions].reverse().map((v) => {
              const names = approvers(v.number);
              const notes = shownNotes(v.text, `${verse.anchor}-v${v.number}-fn`);
              return (
                <li key={v.number} className={v === shown ? "current" : undefined}>
                  <span className="v">v{v.number}</span>
                  <div>
                    <p className="version-text">
                      <q>
                        <FootnoteText text={v.text} notes={notes} />
                      </q>
                    </p>
                    <FootnoteList notes={notes} label={`Footnotes to v${v.number}`} />
                    <p className="byline">
                      {v.author} ·{" "}
                      <time dateTime={v.at} title={formatDateTime(v.at)}>
                        {formatDate(v.at)}
                      </time>{" "}
                      · {names.length ? `approved by ${names.join(", ")}` : "no approvals"}
                      {accepted?.number === v.number && " · accepted"}
                      {!v.aligned && " · not aligned"}
                      {v.fromAi && " · started from an AI suggestion"}
                      {v === shown && " · shown above"}
                    </p>
                    <div className="acts">
                      {v !== shown && (
                        <a href={`${here}?v=${v.number}#${verse.anchor}`}>Show v{v.number} above</a>
                      )}
                      {csrf &&
                        mine !== v.number &&
                        !(needs && v === newest && v === shown) &&
                        (v.aligned ? (
                          <VerseAction csrf={csrf} here={here} action="approve" number={v.number}>
                            Approve v{v.number}
                          </VerseAction>
                        ) : (
                          <a href={`${here}${v === newest ? "" : `?v=${v.number}`}#align`}>
                            Align v{v.number} to approve it
                          </a>
                        ))}
                      {v.number > 1 && (
                        <a href={`${here}?from=${v.number - 1}&to=${v.number}#compare`}>
                          Compare v{v.number} with v{v.number - 1}
                        </a>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          {from && to && (
            <>
              <h3 id="compare">
                Changes from v{from.number} to v{to.number}
              </h3>
              <form method="get" action={`${here}#compare`} className="compare-form">
                <div className="field">
                  <label htmlFor="from">Compare</label>
                  <select id="from" name="from" defaultValue={from.number}>
                    {versions.map((v) => (
                      <option key={v.number} value={v.number}>
                        v{v.number}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="to">with</label>
                  <select id="to" name="to" defaultValue={to.number}>
                    {versions.map((v) => (
                      <option key={v.number} value={v.number}>
                        v{v.number}
                      </option>
                    ))}
                  </select>
                </div>
                <button type="submit" className="button">
                  Show changes
                </button>
              </form>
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
            </>
          )}
        </>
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
    {who}, <time dateTime={at}>{formatDateTime(at)}</time>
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
          <a href={`${here}?v=${t.version}#${verse.anchor}`}>Show v{t.version} above</a>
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
          {t.resolved ? (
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
              <button type="submit" className="button">
                Reply
                {which}
              </button>
            </form>
          ) : (
            <details className="reply-disclosure" open={refused !== undefined || undefined}>
              <summary className="text-button">
                Reply
                {which}
              </summary>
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
                <button type="submit" className="button">
                  Reply
                  {which}
                </button>
              </form>
            </details>
          )}
          <form method="post" action={action} className="resolve-form">
            <input type="hidden" name="_csrf" value={csrf} />
            <input type="hidden" name="resolve" value={t.resolved ? "0" : "1"} />
            <button type="submit" className="text-button">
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
 * collapsed, and for a member a form to start one (#168): the layer, the
 * first and last word, and the comment, in one step. Every word layer has its
 * own word lists, all shown without JavaScript; the server reads the chosen
 * layer's, and council.ts shows only those. ?layer= picks the layer. The
 * readable lists are the shown version's (?v=); choosing another version
 * lists its words, in place with JavaScript, else when the form is sent (#170).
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
  // The readable words listed are the version shown above (?v=, #170).
  const listed = shownVersion(versions, council, true);
  const open = threads.filter((t) => !t.resolved);
  const resolved = threads.filter((t) => t.resolved);
  const refused = view.comment && view.comment.thread === undefined ? view.comment : undefined;
  // What each layer offers to start and end a range on.
  const choices = (l: Layer) => units(l, verse, listed?.text).filter((u) => u.ns.length > 0);
  const offered = (l: Layer) => l === "verse" || choices(l).length > 0;
  const asked = refused?.layer ?? view.layer ?? "verse";
  const layer = offered(asked) ? asked : "verse";
  const layerLabel = (l: Layer) =>
    l === "verse"
      ? "Whole verse"
      : l === "readable"
        ? "Readable"
        : l === "greek"
          ? "Greek"
          : "Literal";
  const body = { verse, versions, council, here };
  return (
    <section aria-labelledby="threads" className="threads" data-tab="threads">
      <h2 id="threads">
        Threads
        {threads.length > 0 && (
          <span className="count"> {threadCount(open.length, resolved.length)}</span>
        )}
      </h2>
      {open.length === 0 && (
        <p className="note">
          {csrf
            ? "No open threads. Start one on the whole verse or on words of any layer."
            : "No open threads yet."}
        </p>
      )}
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
              <ThreadBody thread={t} {...body} />
            </details>
          ))}
        </>
      )}
      {csrf && (
        <details
          className="panel new-thread-panel thread-disclosure"
          id="new-thread-disclosure"
          open={refused !== undefined || view.layer !== undefined || undefined}
        >
          <summary className="button" id="new-thread">
            Start a thread
          </summary>
          <form
            method="post"
            action={`${here}threads/`}
            className="account-form thread-form new-thread"
          >
            <input type="hidden" name="_csrf" value={csrf} />
            <fieldset className="field roles">
              <legend>On</legend>
              {LAYERS.filter(offered).map((l) => (
                <label key={l}>
                  <input type="radio" name="layer" value={l} defaultChecked={l === layer} />
                  {` ${layerLabel(l)}`}
                </label>
              ))}
            </fieldset>
            {!offered("readable") && (
              <p className="hint">Save a version first to comment on readable words.</p>
            )}
            {LAYERS.filter((l) => l !== "verse" && offered(l)).map((l) => {
              const words = choices(l);
              const typed = refused?.layer === l ? refused : undefined;
              return (
                <fieldset className="range" data-layer={l} key={l}>
                  <legend>
                    {layerLabel(l)}
                    {l === "readable" && ` v${listed?.number}`} words
                  </legend>
                  {l === "readable" && listed && (
                    <div className="field">
                      <input type="hidden" name="listed" value={listed.number} />
                      <label htmlFor="thread-version">Version</label>
                      <select id="thread-version" name="version" defaultValue={listed.number}>
                        {versions.map((v) => (
                          <option key={v.number} value={v.number}>
                            {`v${v.number}${v === newest ? " (newest)" : ""}`}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {(["start", "end"] as const).map((key) => (
                    <div className="field" key={key}>
                      <label htmlFor={`thread-${key}-${l}`}>
                        {key === "start" ? "From word" : "To word"}
                      </label>
                      <select
                        id={`thread-${key}-${l}`}
                        name={`${key}_${l}`}
                        lang={l === "greek" ? "grc" : undefined}
                        defaultValue={
                          typed?.[key] ||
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
                </fieldset>
              );
            })}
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
            <button type="submit" className="button">
              Start thread
            </button>
          </form>
        </details>
      )}
    </section>
  );
}
