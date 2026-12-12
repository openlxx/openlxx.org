// The search page, /search/?q=…&kind=…: a plain GET form the server answers
// (web/search.ts), so it works without JavaScript and nothing hydrates. The
// summary line is the page's only live region.
import type { Search, SearchKind } from "./page";
import { CONCORDANCE, SEARCH, SEARCH_PAGE, searchHref } from "./page";

const plural = (n: number, word: string) =>
  `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

const KINDS: { kind: SearchKind; label: string }[] = [
  { kind: "greek", label: "Greek words" },
  { kind: "lemma", label: "Lemmas (every form)" },
  { kind: "english", label: "English words" },
];

/** Alternating text and matches as text and <mark>s. */
const Marked = ({ parts }: { parts: string[] }) => (
  <>{parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))}</>
);

export function SearchPage({ search: s }: { search: Search }) {
  const r = s.results;
  const from = r ? (r.page - 1) * SEARCH_PAGE + 1 : 0;
  const to = r ? from + r.hits.length - 1 : 0;
  const count = (n: number) => n.toLocaleString("en-US");
  const where = s.in === "english" ? "the English" : s.in === "lemma" ? "the lemmas" : "the Greek";
  return (
    <div className="reading search">
      <h1>Search</h1>
      <p className="lede">
        Find verses by Greek word, lemma or English, or{" "}
        <a href={CONCORDANCE}>browse the concordance</a>.
      </p>
      <form role="search" action={SEARCH} method="get" className="search-form">
        <div className="field">
          <label htmlFor="q">Words to find</label>
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={s.q}
            placeholder={s.in === "english" ? "firmament" : "κῆτος"}
            lang={s.in === "english" ? "en" : "grc"}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby="q-help"
          />
          <button type="submit" className="button primary">
            Search
          </button>
        </div>
        <p id="q-help" className="meta">
          Accents, breathings and capitals are optional (<span lang="grc">κητος</span> finds{" "}
          <span lang="grc">κῆτος</span>). Verses must match every word. Add * to match prefixes (
          <span lang="grc">ποιε*</span>).
        </p>
        <fieldset>
          <legend>Search in</legend>
          {KINDS.map((k) => (
            <label key={k.kind}>
              <input type="radio" name="kind" value={k.kind} defaultChecked={s.in === k.kind} />{" "}
              {k.label}
            </label>
          ))}
        </fieldset>
      </form>

      {s.failed ? (
        <p className="error" role="status">
          Couldn't search right now. <a href={searchHref(s.q, s.in)}>Try again</a>.
        </p>
      ) : r ? (
        <>
          <p className="summary" role="status">
            {r.note ??
              (r.total
                ? `${plural(r.total, "verse")} in ${plural(r.books.length, "book")}` +
                  (r.pages > 1 ? `, showing ${count(from)}–${count(to)}.` : ".")
                : s.in === "lemma" && !r.lemmas.length
                  ? `No lemma matches “${s.q}”. Check the spelling, or search the Greek words instead.`
                  : `No verse has “${s.q}” in ${where}. Check the spelling, end a word with * to match its beginning, or search ${s.in === "lemma" ? "fewer words" : "the lemmas, which find every form"}.`)}
          </p>
          {r.lemmas.length > 0 && (
            <p className="meta">
              Lemmas:{" "}
              {r.lemmas.map((l, i) => (
                <span key={l.lemma}>
                  {i > 0 && ", "}
                  <a href={l.href} lang="grc">
                    {l.lemma}
                  </a>
                </span>
              ))}
            </p>
          )}
          {r.books.length > 1 && (
            <p className="meta">
              Verses per book: {r.books.map((b) => `${b.english} (${b.count})`).join(", ")}
            </p>
          )}
          {r.hits.length > 0 && (
            <ol className="hits" start={from}>
              {r.hits.map((h) => (
                <li key={h.href}>
                  <a href={h.href}>{h.label}</a>
                  <p className="gr" lang="grc">
                    <Marked parts={h.greek} />
                  </p>
                  {h.english && (
                    <p className="en">
                      <Marked parts={h.english} />
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}
          {r.pages > 1 && (
            <nav className="pager" aria-label="Pages of results">
              {r.page > 1 && (
                <a rel="prev" href={searchHref(s.q, s.in, r.page - 1)}>
                  Previous {SEARCH_PAGE}
                </a>
              )}
              {r.page < r.pages && (
                <a rel="next" href={searchHref(s.q, s.in, r.page + 1)}>
                  Next {Math.min(SEARCH_PAGE, r.total - to)}
                </a>
              )}
            </nav>
          )}
        </>
      ) : null}
    </div>
  );
}
