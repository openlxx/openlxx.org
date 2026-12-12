// The concordance: /concordance/, its letters; /concordance/α/, every lemma
// under a letter in Greek order; and /concordance/<lemma>/, a lemma's senses,
// forms and verses, or for the commonest (byBook) its books, each book's
// verses at /concordance/<lemma>/<book>/. All are static: nothing hydrates,
// and the lemma's play button is wired by main.tsx (it is hidden until then).
import type { ConcordanceLetter, LemmaBook, LemmaEntry, LemmaLink } from "./page";
import { byBook, CONCORDANCE, concordanceHref, lemmaBookHref, STUDY, verseCount } from "./page";
import { Crumbs } from "./Reading";
import { PlayIcon, SenseText } from "./Study";

const plural = (n: number, word: string) =>
  `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

/**
 * The index used to hold every lemma under #letter-Α … #letter-Ω; this sends
 * those old links on to the letter's own page.
 */
const oldLetterLinks = (letters: ConcordanceLetter[]) =>
  `{const to=${JSON.stringify(Object.fromEntries(letters.map((l) => [`#letter-${l.letter}`, l.href])))}[decodeURIComponent(location.hash)];if(to)location.replace(to)}`;

function LetterNav({ letters, current }: { letters: ConcordanceLetter[]; current?: string }) {
  return (
    <nav aria-label="Letters">
      <ul className="chapter-list">
        {letters.map((l) => (
          <li key={l.letter}>
            <a href={l.href} lang="grc" aria-current={l.letter === current ? "page" : undefined}>
              {l.letter}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function ConcordanceIndex({ letters }: { letters: ConcordanceLetter[] }) {
  const total = letters.reduce((n, l) => n + l.lemmas, 0);
  return (
    <div className="reading concordance">
      <script dangerouslySetInnerHTML={{ __html: oldLetterLinks(letters) }} />
      <Crumbs root={{ href: STUDY, label: "Study" }} />
      <h1>Concordance</h1>
      <p className="lede">
        Every lemma of the Septuagint's Greek, with its senses, the forms it takes and each verse it
        is in. {plural(total, "lemma")}, in Greek alphabetical order. Choose a letter.
      </p>
      <LetterNav letters={letters} />
    </div>
  );
}

export function LetterPage({
  letter,
  letters,
  lemmas,
}: {
  letter: string;
  letters: ConcordanceLetter[];
  lemmas: LemmaLink[];
}) {
  return (
    <div className="reading concordance">
      <Crumbs root={{ href: CONCORDANCE, label: "Concordance" }} />
      <h1 lang="grc">{letter}</h1>
      <p className="lede">{plural(lemmas.length, "lemma")}, in Greek alphabetical order.</p>
      <LetterNav letters={letters} current={letter} />
      <ul className="lemmas">
        {lemmas.map((l) => (
          <li key={l.lemma}>
            <a href={l.href} lang="grc">
              {l.lemma}
            </a>{" "}
            <span className="meta">{(l.gloss ? `${l.gloss}, ` : "") + plural(l.uses, "use")}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Books with more verses than this start closed. */
const OPEN_UP_TO = 60;

export function LemmaPage({ entries }: { entries: LemmaEntry[] }) {
  const several = entries.length > 1;
  return (
    <div className="reading concordance">
      <Crumbs root={{ href: CONCORDANCE, label: "Concordance" }} />
      <h1 lang="grc">{entries.map((e) => e.lemma).join(", ")}</h1>
      {several && (
        <p className="note">
          These lemmas differ only in a capital letter, so they share this page.
        </p>
      )}
      {entries.map((e) => (
        <Entry key={e.lemma} entry={e} heading={several} />
      ))}
    </div>
  );
}

function Entry({ entry: e, heading }: { entry: LemmaEntry; heading: boolean }) {
  // Under a shared page each lemma has its own h2 and its parts h3.
  const H = heading ? "h3" : "h2";
  const verses = verseCount(e);
  return (
    <section aria-label={heading ? undefined : e.lemma}>
      {heading && <h2 lang="grc">{e.lemma}</h2>}
      <p>
        {plural(e.uses, "use")} in {plural(verses, "verse")}.
        {e.lexicon && <> Lexicon gloss: {e.lexicon}.</>}
      </p>
      {e.audio && (
        <p className="say">
          <button type="button" className="text-button" data-audio={e.audio} hidden>
            <PlayIcon /> Play <span lang="grc">{e.lemma}</span>{" "}
            <span className="ipa">/{e.ipa}/</span>
          </button>
          <noscript>
            <span lang="grc">{e.lemma}</span> <span className="ipa">/{e.ipa}/</span>. Playing it
            needs JavaScript.
          </noscript>
        </p>
      )}
      <H>Senses</H>
      {e.senses.length ? (
        <ul className="senses">
          {e.senses.map((s) => (
            <li key={s.sense}>
              <SenseText s={s} />{" "}
              <span className="meta">
                Used {e.senseUses[s.sense] ? plural(e.senseUses[s.sense], "time") : "nowhere yet"}.
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="note">No senses yet: the concordance has no entry for this lemma.</p>
      )}
      <H>Forms</H>
      <ul className="forms">
        {e.forms.map((f) => (
          <li key={f.form}>
            <span lang="grc">{f.form}</span> <span className="meta">{f.uses}</span>
          </li>
        ))}
      </ul>
      {byBook(e) ? (
        <>
          <H>Books</H>
          <p className="note">
            <span lang="grc">{e.lemma}</span> is in too many verses for one page: choose a book.
          </p>
          <ul className="lemmas">
            {e.books.map((b) => (
              <li key={b.slug}>
                <a href={lemmaBookHref(e.lemma, b.slug)}>{b.english}</a>{" "}
                <span className="meta">{plural(b.verses.length, "verse")}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <H>Verses</H>
          {e.books.map((b) => (
            <details key={b.english} open={verses <= OPEN_UP_TO || undefined}>
              <summary>
                {`${b.english} `}
                <span className="meta">{`(${b.verses.length})`}</span>
              </summary>
              <Refs book={b} />
            </details>
          ))}
        </>
      )}
    </section>
  );
}

const Refs = ({ book }: { book: LemmaBook }) => (
  <p className="refs">
    {book.verses.map((v) => (
      <a key={v.href} href={v.href}>
        {v.label}
      </a>
    ))}
  </p>
);

/** A lemma listed by book: its verses in one book. */
export function LemmaBookPage({ lemma, book }: { lemma: string; book: LemmaBook }) {
  return (
    <div className="reading concordance">
      <Crumbs
        root={{ href: CONCORDANCE, label: "Concordance" }}
        book={{ href: concordanceHref(lemma), english: lemma, lang: "grc" }}
      />
      <h1>
        <span lang="grc">{lemma}</span> in {book.english}
      </h1>
      <p>{plural(book.verses.length, "verse")}.</p>
      <Refs book={book} />
    </div>
  );
}
