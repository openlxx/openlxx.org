// The study edition (/study/<slug>/<chapter>/): the Greek word by word, each
// word with the English it is translated by. Without JavaScript the words and
// glosses read as plain text, with no controls that do nothing; once the
// script runs, each word is a button that opens its
// details (lemma, parsing, sense, audio), a non-modal disclosure inside the
// verse, and each verse plays word by word. A verse's words are one Tab stop:
// the arrow keys move between them (roving tabindex).
import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { play, type Stop } from "./audio";
import {
  concordanceHref,
  isTitle,
  reviewHref,
  STUDY,
  toStudy,
  type Departure,
  type Lemma,
  type StudyChapter,
  type StudyVerse,
  type StudyWord,
  type Variant,
  listed,
  manuscriptsOf,
} from "./page";
import { Options } from "./Options";
import {
  compare,
  firstHand,
  manuscriptOf,
  SWETE,
  sweteWords,
  witnessesOf,
  type Source,
} from "./compare";
import { FootnoteList, FootnoteText, MarkedWords, shownNotes } from "./Footnotes";
import { ChapterHeading, Crumbs, DRAFT_NOTE, names, VerseNumber } from "./Reading";

/**
 * What the readable choice shows here, seen only while it is chosen: only
 * approved readable English is shown (#161); where a verse has none, its
 * literal stands in.
 */
export function LayerNote({
  verses,
}: {
  verses: { english: string | null; readable: string | null }[];
}) {
  const translated = verses.filter((v) => v.english !== null);
  const missing = translated.filter((v) => v.readable === null).length;
  return (
    <p className="note layer-note">
      {missing === 0
        ? "The readable English is the review council's accepted text."
        : missing === translated.length
          ? "No verse of this chapter has accepted readable English yet, so the literal is shown."
          : "Only the verses the review council has accepted have readable English; elsewhere, the literal is shown."}
    </p>
  );
}

/** A verse's English: the literal, and the readable where there is one. The CSS shows the chosen layer. */
const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

export function VerseEnglish({
  literal,
  readable,
  notes,
}: {
  literal: ReactNode;
  readable: ReactNode | null;
  /** The readable English's footnotes (#259), shown with it. */
  notes?: ReactNode;
}) {
  return (
    <>
      <p className={readable === null ? "en" : "en lit"}>
        {readable !== null && <span className="visually-hidden layer-label">Literal: </span>}
        {literal}
      </p>
      {readable !== null && (
        <p className="en rd">
          <span className="visually-hidden layer-label">Readable: </span>
          {readable}
        </p>
      )}
      {readable !== null && notes}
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

/** The word whose details are open: previewed on hover, pinned by a click or a key. */
type Open = { anchor: string; n: number; pinned: boolean } | null;

export const PlayIcon = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
    <path d="M5 2.5v11l9-5.5z" fill="currentColor" />
  </svg>
);
const StopIcon = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
    <rect x="3.5" y="3.5" width="9" height="9" fill="currentColor" />
  </svg>
);

export function StudyPage({ chapter }: { chapter: StudyChapter }) {
  const [open, setOpen] = useState<Open>(null);
  // Words become buttons, and verses get play buttons, only once they can work.
  const [ready, setReady] = useState(false);
  const railRef = useRef<HTMLElement>(null);
  useEffect(() => setReady(true), []);
  const verses = chapter.items.filter((i) => i.kind === "verse");
  const anyVariants = verses.some((v) => v.variants);
  const follows = (rule: string) => verses.some((v) => v.departures?.some((d) => d.rule === rule));
  const anyCoverage = verses.some((v) => v.coverage);
  const openVerse = open ? verses.find((v) => v.anchor === open.anchor) : undefined;
  const openWord = openVerse?.words.find((w) => w.n === open!.n);

  const closeOpen = (restoreFocus = false) => {
    const prev = open;
    setOpen(null);
    if (!restoreFocus || !prev) return;
    const verseEl = document.getElementById(prev.anchor);
    verseEl?.querySelector<HTMLButtonElement>(`button.w[data-n="${prev.n}"]`)?.focus();
  };

  // Escape closes any open details; outside pointer press or focus shift closes pinned details.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      closeOpen(true);
    };
    document.addEventListener("keydown", onKey);
    if (!open.pinned) return () => document.removeEventListener("keydown", onKey);
    const isInside = (target: EventTarget | null) => {
      if (!(target instanceof Node)) return false;
      const verse = document.getElementById(open.anchor);
      return Boolean(verse?.contains(target) || railRef.current?.contains(target));
    };
    const onDown = (e: PointerEvent) => {
      if (!isInside(e.target)) setOpen(null);
    };
    const onFocusIn = (e: FocusEvent) => {
      if (!isInside(e.target)) setOpen(null);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [open]);

  return (
    <article className="chapter study">
      <Crumbs
        root={{ href: STUDY, label: "Study" }}
        book={{ english: chapter.book.english, href: toStudy(chapter.book.href) }}
      />
      <p className="eyebrow">Study edition</p>
      <ChapterHeading chapter={chapter} />
      <details className="study-guide">
        <summary>About this edition</summary>
        <p className="note">{DRAFT_NOTE}</p>
        <p className="note">
          Under each Greek word is the English it is translated by. Choose a word for its lemma,
          parsing, sense and audio; in a verse, the arrow keys move from word to word. The play
          button says the verse word by word. <a href={chapter.readHref}>Read this chapter</a> for
          its accepted readable English alone.
        </p>
        {anyVariants && (
          <p className="note">
            A dotted underline marks a word where other manuscripts read otherwise, from the notes
            at the foot of Swete’s page; choose the word to see their readings.
          </p>
        )}
        {verses.some((v) => v.departures) && (
          <p className="note">
            The Greek is Swete’s text, except where a note under a verse says ours differs.
            {follows(RULE_2) &&
              " Origen put an asterisk (※) before what he added to the Septuagint; where a Greek manuscript still has his mark, our text leaves those words out."}
            {follows(RULE_4) &&
              " In this part of the book the manuscript Swete prints, B, has a revised text; where two or more of the Lucianic manuscripts, which keep an unrevised one, agree against it, our text follows them."}{" "}
            “Manuscripts” shows the verse as Swete prints it.
          </p>
        )}
        {anyCoverage && (
          <p className="note">
            Open “Manuscripts” under a verse for each manuscript’s readings there, and for which
            manuscripts the notes don’t cover.
          </p>
        )}
      </details>
      <noscript>
        <p className="note">The word details and the audio need JavaScript.</p>
      </noscript>
      <p className="edition">
        <a href={reviewHref(chapter.book.slug, chapter.label)}>
          See the council’s review of this chapter
        </a>
      </p>
      <Options
        prev={chapter.prev}
        next={chapter.next}
        other={{ href: chapter.readHref, label: "Read this chapter’s accepted English" }}
      />
      <LayerNote verses={verses} />
      <div className="study-grid">
        <div className="study-main">
          <div className="verses">
            {verses.some((v) => v.readable !== null) && <LayerHeads />}
            {chapter.items.map((item, i) =>
              item.kind === "verse" ? (
                <VerseView
                  key={item.anchor}
                  verse={item}
                  open={open?.anchor === item.anchor ? open : null}
                  anyPinned={!!open?.pinned}
                  setOpen={setOpen}
                  ready={ready}
                />
              ) : (
                <p className="interruption" key={i}>
                  Swete prints {names(item.chapters)} here.
                </p>
              )
            )}
          </div>
        </div>
        <aside
          ref={railRef}
          className={openWord ? "study-rail has-details" : "study-rail"}
          aria-label="Word details"
        >
          {openVerse && openWord ? (
            <WordDetails
              key={`${openVerse.anchor}-${openWord.n}`}
              id={`${openVerse.anchor}-details`}
              {...detailsOf(chapter, openVerse, openWord)}
              onClose={() => closeOpen(true)}
            />
          ) : (
            <p className="rail-empty">
              Choose any Greek word to see its lemma, parsing, sense and Koine audio.
            </p>
          )}
        </aside>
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

function VerseView({
  verse,
  open,
  anyPinned,
  setOpen,
  ready,
}: {
  verse: StudyVerse;
  open: Open;
  anyPinned: boolean;
  setOpen: (o: Open) => void;
  ready: boolean;
}) {
  const [current, setCurrent] = useState(0);
  const [speaking, setSpeaking] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const stop = useRef<Stop | null>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => () => stop.current?.(), []);
  // On a narrow screen the details are a sheet over the lower 60% of it: keep
  // the word they are about, and its focus, above the sheet (styles.css).
  const openN = open?.pinned ? open.n : null;
  useEffect(() => {
    if (openN === null || !window.matchMedia("(max-width: 62rem)").matches) return;
    buttons.current[verse.words.findIndex((w) => w.n === openN)]?.scrollIntoView({
      block: "nearest",
      behavior: "instant",
    });
  }, [openN, verse.words]);

  const { anchor, words } = verse;
  const variantsOf = (n: number) => notesOn(verse, n);
  const detailsId = `${anchor}-details`;
  const spoken = words.filter((w) => w.audio);
  // The English segments of the word pointed at, or being said, are marked too.
  const marked = open?.n ?? speaking;
  // The readable English's footnotes (#259), listed below it.
  const notes = shownNotes(verse.readable ?? "", `${anchor}-fn`);

  const focusWord = (i: number) => {
    setCurrent(i);
    buttons.current[i]?.focus();
    if (open) setOpen({ anchor, n: words[i].n, pinned: true });
  };
  const onWordsKey = (e: KeyboardEvent) => {
    const last = words.length - 1;
    const to = { ArrowRight: current + 1, ArrowLeft: current - 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    focusWord(Math.max(0, Math.min(last, to)));
  };
  const playVerse = () => {
    if (stop.current) return stop.current();
    setFailed(false);
    setPlaying(true);
    stop.current = play(
      spoken.map((w) => w.audio!),
      (i) => setSpeaking(spoken[i].n),
      (bad) => {
        stop.current = null;
        setPlaying(false);
        setSpeaking(null);
        setFailed(bad);
      }
    );
  };

  return (
    <div
      className={isTitle(verse) ? "verse title" : "verse"}
      id={anchor}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse" && open && !open.pinned) setOpen(null);
      }}
    >
      <div className="vhead">
        <VerseNumber verse={verse} href={`#${anchor}`} />
        {ready && spoken.length > 0 && (
          <button
            type="button"
            className="play"
            aria-label={`${playing ? "Stop" : "Play"} verse ${verse.verse}`}
            aria-pressed={playing}
            onClick={playVerse}
          >
            {playing ? <StopIcon /> : <PlayIcon />}
          </button>
        )}
      </div>
      <div className="vbody">
        {words.length > 0 && (
          <GreekWords
            verse={verse}
            onKeyDown={onWordsKey}
            word={(w, i, text) =>
              !ready ? (
                <span className={variantsOf(w.n).length ? "w v" : "w"}>{text}</span>
              ) : (
                <button
                  type="button"
                  data-n={w.n}
                  ref={(el) => {
                    buttons.current[i] = el;
                  }}
                  className={
                    "w" +
                    (variantsOf(w.n).length ? " v" : "") +
                    (open?.n === w.n ? " pointed" : "") +
                    (speaking === w.n ? " speaking" : "")
                  }
                  tabIndex={i === current ? 0 : -1}
                  aria-expanded={open?.n === w.n}
                  aria-controls={open?.n === w.n ? detailsId : undefined}
                  onFocus={() => setCurrent(i)}
                  onPointerEnter={(e) => {
                    if (e.pointerType === "mouse" && !anyPinned)
                      setOpen({ anchor, n: w.n, pinned: false });
                  }}
                  onClick={() =>
                    setOpen(
                      open?.n === w.n && open.pinned ? null : { anchor, n: w.n, pinned: true }
                    )
                  }
                >
                  {text}
                  {variantsOf(w.n).length > 0 && (
                    <span className="visually-hidden" lang="en">
                      , other manuscripts differ
                    </span>
                  )}
                </button>
              )
            }
          />
        )}
        <TextNote verse={verse} />
        {words.length === 0 ? null : verse.english === null ? (
          <p className="en missing">Not yet translated.</p>
        ) : (
          <VerseEnglish
            notes={
              <FootnoteList
                notes={notes}
                label={`Footnotes to verse ${verse.verse}`}
                className="rd"
              />
            }
            readable={
              verse.readableSegments ? (
                verse.readableSegments.map((s, i, all) => {
                  const words = (
                    <MarkedWords
                      text={s.text}
                      from={all.slice(0, i).reduce((n, p) => n + wordCount(p.text), 0)}
                      notes={notes}
                    />
                  );
                  return (
                    <Fragment key={i}>
                      {i > 0 && " "}
                      {/* English aligned to no Greek word stays plain text. */}
                      {s.ns.length ? (
                        <span
                          className={
                            marked !== null && s.ns.includes(marked) ? "seg pointed" : "seg"
                          }
                        >
                          {words}
                        </span>
                      ) : (
                        words
                      )}
                    </Fragment>
                  );
                })
              ) : verse.readable === null ? null : (
                <FootnoteText text={verse.readable} notes={notes} />
              )
            }
            literal={
              verse.segments.length
                ? verse.segments.map((s, i) => (
                    <span key={i}>
                      {i > 0 && " "}
                      <span
                        className={marked !== null && s.ns.includes(marked) ? "seg pointed" : "seg"}
                      >
                        {s.text}
                      </span>
                    </span>
                  ))
                : verse.english
            }
          />
        )}
        {ready && <WitnessPanel verse={verse} />}
        {failed && (
          <p className="error" role="alert">
            Couldn’t play this verse’s audio. Check your connection and try again.{" "}
            <button type="button" className="text-button" onClick={playVerse}>
              Try again
            </button>
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * A verse's Greek words, each with the English printed under it, set in the
 * verse's printed lines where it has them (Psalms). WORD wraps a word's text:
 * a plain span by default, a button once the study page's script runs.
 */
export function GreekWords({
  verse,
  onKeyDown,
  layer,
  word = (_w, _i, text) => <span className="w">{text}</span>,
}: {
  verse: Pick<StudyVerse, "words" | "lines">;
  onKeyDown?: (e: KeyboardEvent) => void;
  /** The council's layer name (data-layer), for selecting a range of words (council.ts). */
  layer?: string;
  word?: (w: StudyWord, i: number, text: ReactNode) => ReactNode;
}) {
  const { words } = verse;
  // Poetry: the word each printed line starts at, and the kind of line each word is on.
  const starts = new Map(verse.lines?.map((l) => [l.n, l.kind]));
  const kinds = words.reduce<(string | undefined)[]>(
    (acc, w) => [...acc, starts.get(w.n)?.toLowerCase() ?? acc.at(-1)],
    []
  );
  return (
    <div className="words" lang="grc" data-layer={layer} onKeyDown={onKeyDown}>
      {words.map((w, i) => (
        <Fragment key={w.n}>
          {i > 0 && starts.has(w.n) && <span className="lb" />}
          <span className={kinds[i] && `l-${kinds[i]}` + (i > 0 && starts.has(w.n) ? " ls" : "")}>
            {i > 0 && " "}
            {word(
              w,
              i,
              <>
                <span className="g">
                  {w.pre}
                  {w.word}
                  {w.post}
                </span>
                <span className="e" lang="en">
                  {w.gloss ?? " "}
                </span>
              </>
            )}
          </span>
        </Fragment>
      ))}
    </div>
  );
}

/** Swete's apparatus notes on his word N of VERSE: none on a word our text puts in (3.001), which lies between his (#452). */
const notesOn = (verse: Pick<StudyVerse, "variants">, n: number) =>
  Number.isInteger(n) ? (verse.variants?.filter((v) => v.from <= n && n <= v.to) ?? []) : [];

const RULE_2 = "#222 rule 2";
const RULE_4 = "#222 rule 4";

/** Why a departure of our text stands, by data/README.md, "Our text": rule 2, the manuscripts that leave out a whole verse (rule 4), or (none) the words beside it. */
const because = ({ rule, witness }: Departure) => {
  if (rule === RULE_2) return `under Origen’s asterisk (※) in ${witness}`;
  const mss = manuscriptsOf([witness]);
  if (mss.length === 0) return "to fit the words now beside it";
  return mss.length === 1
    ? `which the Lucianic manuscript ${mss[0]} leaves out`
    : `which the Lucianic manuscripts ${listed(mss)} leave out`;
};

/**
 * Under a verse where our text is not Swete's (#452): the words of his it
 * leaves out or corrects, and why; or that it does not have the verse. Where
 * it follows the Lucianic manuscripts (rule 4) most words may differ, so the
 * note names the manuscripts, and each word's details say if it is not his.
 * MANUSCRIPTS: whether “Manuscripts” (WitnessPanel) stands under the verse.
 * Nothing where the two are the same.
 */
export function TextNote({
  verse,
  manuscripts = true,
}: {
  verse: Pick<StudyVerse, "words" | "departures">;
  manuscripts?: boolean;
}) {
  const departures = verse.departures ?? [];
  if (!departures.length) return null;
  const none = verse.words.length === 0;
  const lucianic = none
    ? []
    : manuscriptsOf(departures.filter((d) => d.rule === RULE_4).map((d) => d.witness));
  const all = lucianic.length ? departures.filter((d) => d.rule === RULE_2) : departures;
  // Runs of words with nothing of ours between them, those of one kind and reason together.
  const ours = new Map(verse.words.map((w) => [w.n, w.word]));
  const text = (d: Departure) =>
    d.status === "corrected"
      ? `${ours.get(d.n)} (${d.swete})`
      : ((d.status === "added" ? ours.get(d.n) : d.swete) ?? "");
  const groups = new Map<string, { of: Departure; words: string }>();
  all.forEach((d, i) => {
    const key = [d.status, d.rule, d.witness].join("\t");
    const [group, prev] = [groups.get(key), all[i - 1]];
    const joined =
      prev !== undefined &&
      [prev.status, prev.rule, prev.witness].join("\t") === key &&
      !verse.words.some((w) => prev.n < w.n && w.n < d.n);
    groups.set(key, {
      of: d,
      words: group ? group.words + (joined ? " " : " … ") + text(d) : text(d),
    });
  });
  const said = {
    omitted: none ? "Swete prints " : "leaves out ",
    added: "puts in ",
    corrected: "reads (Swete’s word in brackets) ",
  };
  return (
    <p className="note text-note">
      {lucianic.length > 0 && (
        <>
          Our text takes its readings here from the Lucianic{" "}
          {lucianic.length === 1 ? "manuscript" : "manuscripts"} {listed(lucianic)}. Choose a word
          to see whether Swete has it{manuscripts && "; “Manuscripts” shows his text"}.
        </>
      )}
      {all.length > 0 && (
        <>
          {lucianic.length > 0 && " "}
          {none ? "Our text does not have this verse. " : "Our text "}
          {[...groups.values()].map(({ of, words }, i) => (
            <Fragment key={i}>
              {i > 0 && "; "}
              {(i === 0 || !none) && said[of.status]}
              <span lang="grc">{words}</span>, {because(of)}
            </Fragment>
          ))}
          .
        </>
      )}
    </p>
  );
}

/**
 * A verse's witnesses (#217), a disclosure under it: from Swete's notes, each
 * manuscript's readings in the verse, and where a manuscript is not covered,
 * so silence never reads as agreement; then the sources not gathered yet.
 */
export function WitnessPanel({ verse }: { verse: StudyVerse }) {
  const c = verse.coverage;
  if (!c) return null;
  const variants = verse.variants ?? [];
  const printed = sweteWords(verse);
  const byMs = new Map<string, { siglum: string; words: string; t: string }[]>();
  for (const v of variants) {
    const words = printed
      .filter((w) => v.from <= w.n && w.n <= v.to)
      .map((w) => w.word)
      .join(" ");
    for (const [t, ws] of v.readings)
      for (const siglum of ws) {
        const ms = manuscriptOf(siglum);
        byMs.set(ms, [...(byMs.get(ms) ?? []), { siglum, words, t }]);
      }
  }
  const order = [...new Set([c.text, ...(c.collated ?? []), ...byMs.keys()])];
  return (
    <details className="witnesses">
      <summary>
        Manuscripts
        {variants.length > 0 &&
          ` · ${variants.length} ${variants.length === 1 ? "place reads" : "places read"} otherwise`}
        {/* (after the visible text, so the name starts with it: 2.5.3) */}
        <span className="visually-hidden">, verse {verse.verse}</span>
      </summary>
      <dl>
        <div>
          <dt>Swete's notes</dt>
          <dd>
            <p>
              {c.collated === null
                ? "Swete's margin doesn't say which manuscripts his notes cover on this page, so one not named below may be missing here."
                : c.collated.length === 0
                  ? `No other manuscript survives here: Swete has ${c.text} alone.`
                  : `Swete prints ${c.text} and compares ${listed(c.collated)} here. He notes only differences, so a manuscript he compares and doesn't cite reads as printed.`}
            </p>
            <ul>
              {order.map((ms) => (
                <li key={ms}>
                  <b>{ms}</b>
                  {ms === c.text && " (Swete's text)"}:{" "}
                  {byMs.has(ms)
                    ? byMs.get(ms)!.map((r, i) => (
                        <Fragment key={i}>
                          {i > 0 && "; "}
                          {r.siglum !== ms && <>{r.siglum} </>}
                          <WitnessReading words={r.words} t={r.t} />
                        </Fragment>
                      ))
                    : ms === c.text
                      ? "as printed"
                      : "no difference noted"}
                </li>
              ))}
              {c.lacking.map((ms) => (
                <li key={ms}>
                  <b>{ms}</b>: not covered on this page (missing, or not compared)
                </li>
              ))}
            </ul>
          </dd>
        </div>
        <div>
          <dt>Brooke–McLean</dt>
          <dd>
            <EditionNotes
              verse={verse}
              notes={verse.brookeMcLean}
              uncovered="Not covered: this part was published after 1930, or the edition never reached this book."
              empty="No Greek manuscript reads otherwise here."
              intro="Sigla as the edition prints them: capitals are uncials (capital-letter codices), small letters minuscules (cursive manuscripts), numbers Holmes–Parsons manuscripts; rell is the rest. An unlisted manuscript on the page reads as printed, small spelling differences aside."
            />
          </dd>
        </div>
        <div>
          <dt>Holmes–Parsons</dt>
          <dd>
            <EditionNotes
              verse={verse}
              notes={verse.holmesParsons}
              uncovered="Not gathered yet."
              empty="No variants recorded for this verse."
              intro="Greek manuscripts by their Holmes–Parsons number (II is B, III is A), and Greek Fathers. Collated against the Sixtine edition rather than Swete’s text, so an unlisted manuscript usually follows the Sixtine."
            />
          </dd>
        </div>
        <div>
          <dt>Compare</dt>
          <dd>
            <CompareWitnesses verse={verse} />
          </dd>
        </div>
      </dl>
    </details>
  );
}

/** The other editions in the compare view (#217), each its own group of witnesses. */
const COMPARED: readonly {
  source: Source;
  name: string;
  field: "brookeMcLean" | "holmesParsons";
  about: string;
  uncovered: string;
}[] = [
  {
    source: "brooke-mclean",
    name: "Brooke–McLean",
    field: "brookeMcLean",
    about: "Prints B; unlisted page manuscripts read as printed, others show noted places only.",
    uncovered: "Brooke–McLean's public-domain volumes don't cover this book.",
  },
  {
    source: "holmes-parsons",
    name: "Holmes–Parsons",
    field: "holmesParsons",
    about: "Collated against the Sixtine; noted places only.",
    uncovered: "Holmes–Parsons doesn't cover this book.",
  },
];

const EDITOR: Record<Source, string> = {
  swete: "Swete",
  "brooke-mclean": "Brooke–McLean",
  "holmes-parsons": "Holmes–Parsons",
};

/**
 * The compare view (#217): pick two or more of a verse's witnesses, from
 * Swete's notes, Brooke–McLean and Holmes–Parsons, each edition kept apart,
 * and see their words side by side, place by place, each difference from the
 * first column named. Where an edition's notes don't cover a witness the cell
 * says so.
 */
export function CompareWitnesses({ verse }: { verse: StudyVerse }) {
  const c = verse.coverage!;
  const witnesses = witnessesOf(verse);
  const byId = new Map(witnesses.map((w) => [w.id, w]));
  const order = [SWETE, ...witnesses.map((w) => w.id)];
  const swete = witnesses.filter((w) => w.source === "swete").map((w) => w.ms);
  // At first: Swete and each manuscript whose first hand reads otherwise in his notes.
  const differing = swete.filter((ms) =>
    (verse.variants ?? []).some((v) =>
      v.readings.some(([t, ws]) => t !== "=" && ws.some((s) => firstHand(s, ms)))
    )
  );
  const [picked, setPicked] = useState<readonly string[]>(() => [
    SWETE,
    ...(differing.length ? differing : swete.filter((ms) => ms !== c.text).slice(0, 1)),
  ]);
  const shown = order.filter((id) => picked.includes(id));
  const places = shown.length > 1 ? compare(verse, shown) : [];
  const name = (id: string) => (id === SWETE ? "Swete's text" : byId.get(id)!.ms);
  const edition = (id: string) => (id === SWETE ? null : EDITOR[byId.get(id)!.source]);
  // Its family (#217, rule 21): Swete's text is his manuscript's.
  const family = (id: string) => verse.families?.[id === SWETE ? c.text : id];
  const about = (id: string) => [edition(id), family(id)].filter(Boolean).join(", ") || null;
  const toggle = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const box = (id: string) => (
    <label key={id}>
      <input type="checkbox" checked={picked.includes(id)} onChange={() => toggle(id)} />
      {name(id)}
      {id === SWETE && family(id) && ` (${c.text}, ${family(id)})`}
      {id !== SWETE && family(id) && ` (${family(id)})`}
      {id === c.text && " (Swete prints it)"}
      {id !== SWETE && !byId.get(id)!.full && " (noted places only)"}
    </label>
  );
  const n = c.unplaced ?? 0;
  const omitting = verse.brookeMcLeanLacking ?? [];
  const missing = COMPARED.flatMap((e) => {
    const notes = verse[e.field];
    if (notes === undefined) return [e.uncovered];
    if (notes === null) return [`${e.name} isn't gathered for this book yet.`];
    return witnesses.some((w) => w.source === e.source) ? [] : [`${e.name} notes no variant here.`];
  });
  return (
    <div className="compare">
      <fieldset>
        <legend>Swete</legend>
        {[SWETE, ...swete].map(box)}
      </fieldset>
      {COMPARED.map((e) => {
        const ids = witnesses.filter((w) => w.source === e.source).map((w) => w.id);
        return (
          ids.length > 0 && (
            <fieldset key={e.source}>
              <legend>{e.name}</legend>
              <p>{e.about}</p>
              {ids.map(box)}
            </fieldset>
          )
        );
      })}
      {shown.length < 2 ? (
        <p>Pick two or more to compare.</p>
      ) : (
        <>
          <p>
            Differences are named against {name(shown[0])}
            {edition(shown[0]) && ` (${edition(shown[0])})`}. The editions print the readings
            unaccented. Correctors&apos; readings are listed above, not here.
          </p>
          <div
            className="table-scroll"
            role="region"
            aria-labelledby={`${verse.anchor}-compare`}
            tabIndex={0}
          >
            <table>
              <caption id={`${verse.anchor}-compare`} className="visually-hidden">
                Verse {verse.verse} in{" "}
                {listed(shown.map((id) => name(id) + (edition(id) ? ` (${edition(id)})` : "")))}
              </caption>
              <thead>
                <tr>
                  {shown.map((id) => (
                    <th key={id} scope="col">
                      {name(id)}
                      {about(id) && <span className="edition">{about(id)}</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {places.map((p) => (
                  <tr key={p.from}>
                    {p.cells.map((cell, i) => (
                      <td
                        key={shown[i]}
                        className={cell.kind ? "differs" : undefined}
                        data-label={
                          name(shown[i]) + (about(shown[i]) ? ` (${about(shown[i])})` : "")
                        }
                      >
                        {cell.words === null ? (
                          <span className="unknown">{`Not in ${edition(shown[i])}'s notes`}</span>
                        ) : cell.words.length ? (
                          <span lang="grc">{cell.words.join(" ")}</span>
                        ) : (
                          <span aria-hidden="true">—</span>
                        )}
                        {cell.kind && <span className="kind">{cell.kind}</span>}
                        {cell.abbreviated && (
                          <span className="kind">{`abbreviated by ${edition(shown[i])}, not completed`}</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {n > 0 && (
        <p className="notice">
          {n === 1
            ? "One of Swete's notes on this verse isn't matched to its words, so it isn't in this comparison."
            : `${n} of Swete's notes on this verse aren't matched to its words, so they aren't in this comparison.`}
        </p>
      )}
      {(c.lacking.length > 0 || omitting.length > 0 || missing.length > 0) && (
        <p>
          {c.lacking.length > 0 && <>Not on Swete&apos;s page: {listed(c.lacking)}. </>}
          {omitting.length > 0 && (
            <>Without this verse, by Brooke–McLean&apos;s notes: {listed(omitting)}. </>
          )}
          {missing.join(" ")}
        </p>
      )}
    </div>
  );
}

/**
 * Another edition's Greek manuscripts on a verse (Brooke–McLean #219,
 * Holmes–Parsons #220): each place they read otherwise, every reading with
 * its sigla as the edition prints them; or why there is nothing (NOTES
 * undefined: the edition does not cover it; null: not gathered yet).
 */
function EditionNotes({
  verse,
  notes,
  uncovered,
  empty,
  intro,
}: {
  verse: StudyVerse;
  notes: readonly Variant[] | null | undefined;
  uncovered: string;
  empty: string;
  intro: string;
}) {
  if (notes === undefined) return <>{uncovered}</>;
  if (notes === null) return <>Not gathered yet.</>;
  if (notes.length === 0) return <>{empty}</>;
  return (
    <>
      <p>{intro}</p>
      <ul>
        {notes.map((v, i) => {
          const words = sweteWords(verse)
            .filter((w) => v.from <= w.n && w.n <= v.to)
            .map((w) => w.word)
            .join(" ");
          return (
            <li key={i}>
              {v.readings.map(([t, ws], k) => (
                <Fragment key={k}>
                  {k > 0 && "; "}
                  <WitnessReading words={words} t={t} /> {ws.join(" ")}
                </Fragment>
              ))}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** One reading of a manuscript on Swete's WORDS, said as what it does: `Βηθλεεμ for Βαιθλέεμ`, `omits και`. */
function WitnessReading({ words, t }: { words: string; t: string }) {
  const ours = <span lang="grc">{words}</span>;
  if (t === "=") return <>{ours} as printed</>;
  if (t === "om") return <>omits {ours}</>;
  const add = /^(pr|\+) (.*)$/s.exec(t);
  if (add)
    return (
      <>
        adds <span lang="grc">{add[2]}</span> {add[1] === "pr" ? "before" : "after"} {ours}
      </>
    );
  return (
    <>
      <span lang="grc">{t}</span> for {ours}
    </>
  );
}

/** A reading in Swete's notation in words: `om`, `pr X`, `+ X`, `=` (our text), or the words read. */
function VariantReading({ t }: { t: string }) {
  if (t === "=") return <>as printed</>;
  if (t === "om") return <>omitted</>;
  const add = /^(pr|\+) (.*)$/s.exec(t);
  if (add)
    return (
      <>
        <span lang="grc">{add[2]}</span> {add[1] === "pr" ? "added before" : "added after"}
      </>
    );
  return <span lang="grc">{t}</span>;
}

export const glossText = (gloss: string) => gloss || "(left unrendered)";

/** The concordance's reasoning with typographic quotes and ranges: "made" → “made”, 1:11-12 → 1:11–12. */
export const typeset = (text: string) =>
  text.replace(/"([^"]*)"/g, "“$1”").replace(/(\d)-(\d)/g, "$1–$2");

/** One sense: its gloss, its name where that differs, and the reasoning. */
export function SenseText({ s }: { s: Lemma["senses"][number] }) {
  return (
    <>
      <b>{glossText(s.gloss)}</b>
      {s.sense !== s.gloss && <> (sense “{s.sense}”)</>}. {typeset(s.why)}
    </>
  );
}

/**
 * What a word's details show, from its chapter and verse: shared by /study/
 * and the review pages (ReviewWords.tsx).
 */
export const detailsOf = (
  chapter: Pick<StudyChapter, "lemmas" | "parses">,
  verse: Pick<StudyVerse, "words" | "departures" | "variants">,
  word: StudyWord
) => ({
  word,
  lemma: word.lemma ? chapter.lemmas[word.lemma] : undefined,
  parse: word.tag ? chapter.parses[word.tag] : undefined,
  variants: notesOn(verse, word.n).map((v) => ({
    ...v,
    words: sweteWords(verse)
      .filter((w) => v.from <= w.n && w.n <= v.to)
      .map((w) => w.word),
  })),
});

/**
 * A word's details: what the reader came for first (lemma, audio, parsing,
 * the sense used here), the other senses behind a disclosure. Shared by every
 * page that shows a word: the concordance, search and listen pages can reuse it.
 */
export function WordDetails({
  id,
  word,
  lemma,
  parse,
  variants = [],
  onClose,
  children,
}: {
  id: string;
  word: StudyWord;
  lemma: Lemma | undefined;
  parse: string | undefined;
  /** Swete's apparatus notes on this word, with the words he prints that each is on. */
  variants?: (Variant & { words: string[] })[];
  onClose: () => void;
  /** More about the word where it is shown: on the review pages, its threads. */
  children?: ReactNode;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const [playingFile, setPlayingFile] = useState<string | null>(null);
  const stopAudio = useRef<Stop | null>(null);
  useEffect(() => () => stopAudio.current?.(), []);
  const say = (file: string) => {
    if (playingFile === file && stopAudio.current) {
      stopAudio.current();
      return;
    }
    setFailed(null);
    setPlayingFile(file);
    stopAudio.current = play(
      [file],
      () => {},
      (bad) => {
        stopAudio.current = null;
        setPlayingFile((cur) => (cur === file ? null : cur));
        if (bad) setFailed(file);
      }
    );
  };
  const used = lemma?.senses.find((s) => s.sense === word.sense);
  const others = lemma?.senses.filter((s) => s !== used) ?? [];
  const same = word.audio && word.audio === lemma?.audio;
  const wordPlaying = word.audio !== undefined && playingFile === word.audio;
  const lemmaPlaying = lemma?.audio !== undefined && playingFile === lemma.audio;
  return (
    <section id={id} className="details" aria-label={`${word.word}: details`}>
      <div className="details-head">
        <p className="dw" lang="grc">
          <b>{word.word}</b>
          {word.lemma && (
            <>
              {" "}
              <span className="lemma">· {word.lemma}</span>
            </>
          )}
        </p>
        <button type="button" className="close" aria-label="Close" onClick={onClose}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
            <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2" />
          </svg>
        </button>
      </div>
      {(word.audio || lemma?.audio) && (
        <p className="say">
          {word.audio && (
            <button
              type="button"
              className="text-button"
              aria-pressed={wordPlaying}
              onClick={() => say(word.audio!)}
            >
              {wordPlaying ? <StopIcon /> : <PlayIcon />}{" "}
              {wordPlaying ? (same ? "Stop" : "Stop the word") : same ? "Play" : "Play the word"}{" "}
              <span lang="grc">{word.word}</span> <span className="ipa">/{word.ipa}/</span>
            </button>
          )}
          {lemma?.audio && !same && (
            <button
              type="button"
              className="text-button"
              aria-pressed={lemmaPlaying}
              onClick={() => say(lemma.audio!)}
            >
              {lemmaPlaying ? <StopIcon /> : <PlayIcon />}{" "}
              {lemmaPlaying ? "Stop the lemma" : "Play the lemma"}{" "}
              <span lang="grc">{word.lemma}</span> <span className="ipa">/{lemma.ipa}/</span>
            </button>
          )}
        </p>
      )}
      {failed && (
        <p className="error" role="alert">
          Couldn't play the audio. Check your connection and try again.{" "}
          <button type="button" className="text-button" onClick={() => say(failed)}>
            Try again
          </button>
        </p>
      )}
      <dl>
        {parse && (
          <div>
            <dt>Parsing</dt>
            <dd>{parse}</dd>
          </div>
        )}
        {word.english && (
          <div>
            <dt>In the English</dt>
            <dd>{word.english}</dd>
          </div>
        )}
        {used && (
          <div>
            <dt>Sense used here</dt>
            <dd>
              <SenseText s={used} />
            </dd>
          </div>
        )}
        {lemma?.lexicon && (
          <div>
            <dt>Lexicon gloss</dt>
            <dd>{lemma.lexicon}</dd>
          </div>
        )}
        {variants.length > 0 && (
          <div>
            <dt>Other manuscripts (Swete's notes)</dt>
            {variants.map((v, i) => (
              <dd key={i}>
                {v.words.length > 1 && (
                  <>
                    On <span lang="grc">{v.words.join(" ")}</span>:
                  </>
                )}
                <ul className="variants">
                  {v.readings.map(([t, ws]) => (
                    <li key={t}>
                      <b>{ws.join(" ")}</b>: <VariantReading t={t} />
                    </li>
                  ))}
                </ul>
              </dd>
            ))}
          </div>
        )}
        {word.notes?.map((note) => (
          <div key={note}>
            <dt>Note</dt>
            <dd>{note}</dd>
          </div>
        ))}
      </dl>
      {others.length > 0 && (
        <details>
          <summary>
            {used ? "Other senses" : "Senses"} ({others.length})
          </summary>
          <ul>
            {others.map((s) => (
              <li key={s.sense}>
                <SenseText s={s} />
              </li>
            ))}
          </ul>
        </details>
      )}
      {children}
      {word.lemma && (
        <p className="every">
          <a href={concordanceHref(word.lemma)}>
            {/* One flex item, or the space before the lemma is dropped. */}
            <span>
              Every use of <span lang="grc">{word.lemma}</span>
            </span>
          </a>
        </p>
      )}
    </section>
  );
}
