// A readable version's alignment to the Greek on a verse's review page (#200,
// epic #198): its groups, what is left to align, and for a member the editor.
// The server renders it whole; council.ts (alignEditor) makes the editor
// work, keeping the groups in the form's hidden `groups` field and drawing
// the word states and the group list again with the same markup as here.
import {
  carryOver,
  coverage,
  type Group,
  leftToAlign,
  literalAlignment,
} from "../../src/council/alignment";
import { readableWords } from "../../src/council/anchors";
import type { Council, StudyVerse, Version } from "./page";

/** The groups a version's editor starts from: its own, else the draft carried over from the literal (#199). */
export const startingGroups = (verse: StudyVerse, version: Version): readonly Group[] =>
  version.groups?.length
    ? version.groups
    : carryOver(literalAlignment(verse.segments), version.text);

/** What is left to align of VERSION, as the approve control says it; null when complete. */
export function alignReason(verse: StudyVerse, version: Version): string | null {
  if (version.aligned) return null;
  const left = leftToAlign(
    coverage(
      verse.words.map((w) => w.n),
      readableWords(version.text).length,
      startingGroups(verse, version)
    )
  );
  return left
    ? `Align every word before approving: ${left}.`
    : "Save its alignment before approving: it was saved before alignments.";
}

/** A group's Greek and English as the list shows it. */
export const groupWords = (
  g: Group,
  greek: readonly { n: number; word: string }[],
  english: readonly string[]
) => ({
  greek: greek
    .filter((w) => g.greek.includes(w.n))
    .map((w) => w.word)
    .join(" "),
  english: g.readable.map((i) => english[i - 1]).join(" "),
});

/** "ἐν ἀρχῇ ↔ In the beginning", or "the (supplied)"; a member's list has Unpair buttons. */
function GroupList({
  groups,
  verse,
  english,
  edit,
}: {
  groups: readonly Group[];
  verse: StudyVerse;
  english: readonly string[];
  edit: boolean;
}) {
  if (!groups.length) return <p className="note align-none">No groups yet.</p>;
  return (
    <ol className="align-groups">
      {groups.map((g, i) => {
        const w = groupWords(g, verse.words, english);
        return (
          <li key={i}>
            {w.greek ? (
              <span lang="grc">{w.greek}</span>
            ) : (
              <span className="supplied">supplied</span>
            )}
            <span aria-hidden="true"> ↔ </span>
            <span className="visually-hidden">: </span>
            <span>{w.english}</span>
            {edit && (
              <button type="button" className="text-button" data-align="unpair" data-group={i}>
                Unpair<span className="visually-hidden"> group {i + 1}</span>
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** A word's state in the editor: its group's number, or not aligned yet. */
export function WordState({ group }: { group: number }) {
  return group < 0 ? (
    <span className="visually-hidden">, not aligned</span>
  ) : (
    <>
      <span className="visually-hidden">, group </span>
      <span className="gnum">{group + 1}</span>
    </>
  );
}

/**
 * The alignment of VERSION (the readable version shown above): its groups and
 * what is left, and for a member the editor, whose save adds a new version
 * with the same text and this alignment.
 */
export function Alignment({
  verse,
  version,
  versions,
  council,
  here,
}: {
  verse: StudyVerse;
  version: Version;
  versions: Version[];
  council: Council;
  here: string;
}) {
  const { csrf, view = {} } = council;
  const refused = view.aligning?.number === version.number ? view.aligning : undefined;
  const groups = refused?.groups ?? startingGroups(verse, version);
  const english = readableWords(version.text);
  const c = coverage(
    verse.words.map((w) => w.n),
    english.length,
    groups
  );
  const left = leftToAlign(c);
  const groupOf = (side: "greek" | "readable", k: number) =>
    groups.findIndex((g) => g[side].includes(k));
  const newest = versions.at(-1)!;
  const next = newest.number + 1;
  const draft = !version.groups?.length;
  return (
    <section aria-labelledby="align" className="align">
      <h2 id="align">
        Alignment <span className="count">v{version.number}</span>
      </h2>
      <p className="hint">
        Each group pairs Greek words with the English that renders them. Every word on both sides
        needs a group before v{version.number} can be approved; English with no Greek behind it is
        marked supplied.
      </p>
      {draft && (
        <p className="note">
          v{version.number} was saved before alignments: this draft is carried over from the
          literal, and saving it adds a version.
        </p>
      )}
      {refused && (
        <p className="error" role="alert" id="align-error">
          {refused.error}
        </p>
      )}
      <p className={c.complete ? "notice align-left done" : "notice align-left"}>
        {c.complete ? "Every word is aligned." : `${left}.`}
      </p>
      {csrf ? (
        <form method="post" action={`${here}align#align`} className="align-form">
          <input type="hidden" name="_csrf" value={csrf} />
          <input type="hidden" name="number" value={version.number} />
          <input type="hidden" name="base" value={newest.number} />
          <input type="hidden" name="groups" value={JSON.stringify(groups)} />
          <fieldset className="align-words" data-side="greek">
            <legend>Greek words</legend>
            {verse.words.map((w) => {
              const g = groupOf("greek", w.n);
              return (
                <label key={w.n} className={g < 0 ? "aw left" : "aw"}>
                  <input type="checkbox" value={w.n} />
                  <span lang="grc" data-text>
                    {w.word}
                  </span>
                  <WordState group={g} />
                </label>
              );
            })}
          </fieldset>
          <fieldset className="align-words" data-side="readable">
            <legend>English words of v{version.number}</legend>
            {english.map((word, i) => {
              const g = groupOf("readable", i + 1);
              return (
                <label key={i} className={g < 0 ? "aw left" : "aw"}>
                  <input type="checkbox" value={i + 1} />
                  <span data-text>{word}</span>
                  <WordState group={g} />
                </label>
              );
            })}
          </fieldset>
          <p className="hint" id="align-how">
            Select Greek words and the English words that render them, then pair them. A word
            already in a group moves to the new one.
          </p>
          <div className="acts">
            <button type="button" className="button" data-align="pair">
              Pair the selected words
            </button>
            <button type="button" className="text-button" data-align="supplied">
              Mark the selected English as supplied
            </button>
            <button type="button" className="text-button" data-align="whole">
              Pair the whole verse as one group
            </button>
          </div>
          <h3>Groups</h3>
          <GroupList groups={groups} verse={verse} english={english} edit />
          <button type="submit" className="button">
            Save alignment as v{next}
          </button>
          <p className="hint">
            The text stays as v{version.number} has it; v{version.number} stays as it is.
          </p>
        </form>
      ) : (
        <GroupList groups={groups} verse={verse} english={english} edit={false} />
      )}
    </section>
  );
}
