// What the council's accepted verses suggest for a verse under review (#201,
// epic #198): how they rendered its Greek words and phrases, each linked to
// the verse it came from. Rendered by the server (src/lib/site.ts renderings).
import { Fragment } from "react";
import type { Precedent, Suggestion } from "../../src/council/suggestions";

const verses = (n: number) => `${n} ${n === 1 ? "verse" : "verses"}`;

/** The earlier renderings of the verse's Greek, the longest phrases first. */
export function Renderings({ precedents: all }: { precedents: readonly Precedent[] }) {
  // A phrase that stands twice in the verse is listed once.
  const precedents = all.filter((p, i) => all.findIndex((q) => q.greek === p.greek) === i);
  return (
    <section aria-labelledby="renderings" className="renderings" data-tab="write">
      <h2 id="renderings">
        Earlier renderings
        {precedents.length > 0 && <span className="count"> {precedents.length}</span>}
      </h2>
      <p className="hint">
        How the council rendered this verse&rsquo;s Greek in the verses it has accepted, the longest
        phrases first. A rendering of the same lemmas in another form is marked.
      </p>
      {precedents.length === 0 ? (
        <p className="note">
          None yet: no accepted, aligned verse shares this verse&rsquo;s Greek.
        </p>
      ) : (
        <ul className="precedents">
          {precedents.map((p) => (
            <li key={`${p.start}-${p.end}`}>
              <span lang="grc" className="greek">
                {p.greek}
              </span>
              <ul>
                {p.renderings.map((r, i) => (
                  <li key={i}>
                    <q>{r.english}</q> · {verses(r.uses)}
                    {!r.exact && " · another form"}:{" "}
                    {r.sources.map((s, j) => (
                      <Fragment key={s.ref}>
                        {j > 0 && ", "}
                        {s.href ? <a href={s.href}>{s.title}</a> : s.title}
                      </Fragment>
                    ))}
                    {r.uses > r.sources.length && ` and ${r.uses - r.sources.length} more`}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * A suggested first version (#202): the pieces the council's renderings and
 * the literal give, in Greek order, each marked with where it came from. A
 * member can start a version from it (council.ts fills the editor, with its
 * alignment); nothing is saved until they save.
 */
export function SuggestedVerse({ suggestion, edit }: { suggestion: Suggestion; edit: boolean }) {
  return (
    <section aria-labelledby="suggested" className="suggested" data-tab="write">
      <h2 id="suggested">A suggested version</h2>
      <p className="hint">
        Built from the renderings below, with the literal where there is none, in Greek word order.
        Put it into English order and check it before saving: it is not a version until a member
        saves it.
      </p>
      <p className="version-text">
        <q>{suggestion.text}</q>
      </p>
      <ol className="pieces">
        {suggestion.pieces.map((p, i) => (
          <li key={i}>
            <q>{p.text}</q> ·{" "}
            {p.source ? (
              p.source.href ? (
                <a href={p.source.href}>{p.source.title}</a>
              ) : (
                p.source.title
              )
            ) : (
              "literal"
            )}
          </li>
        ))}
      </ol>
      {edit && (
        <button
          type="button"
          className="button"
          data-suggest={JSON.stringify({ text: suggestion.text, groups: suggestion.groups })}
        >
          Start a version from this
        </button>
      )}
    </section>
  );
}
