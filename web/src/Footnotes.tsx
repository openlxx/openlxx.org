// Footnotes in the readable layer (#259): a lettered marker after the
// footnoted words, linking to its note in a list below the verse or chapter,
// and the note linking back. The markup, [the words](the footnote), is parsed
// by src/council/footnotes.ts.

import { Fragment } from "react";
import { type Footnote, footnoteMark, parseFootnotes } from "../../src/council/footnotes";

/** A footnote as a page shows it: its letter and its note's id. */
export interface ShownNote extends Footnote {
  readonly mark: string;
  readonly id: string;
}

/** TEXT's footnotes, lettered from START (a = 0), their notes' ids from PREFIX. */
export const shownNotes = (text: string, prefix: string, start = 0): ShownNote[] =>
  parseFootnotes(text).footnotes.map((f, i) => {
    const mark = footnoteMark(start + i);
    return { ...f, mark, id: `${prefix}-${mark}` };
  });

/** The marker after a footnote's words: a link to its note. */
export const FootnoteMark = ({ note }: { note: ShownNote }) => (
  <sup className="fn-mark">
    <a href={`#${note.id}`} id={`${note.id}-ref`}>
      <span className="visually-hidden">Footnote </span>
      {note.mark}
    </a>
  </sup>
);

/** TEXT with each footnote's markup replaced by its words and its marker, NOTES (shownNotes). */
export function FootnoteText({ text, notes }: { text: string; notes: readonly ShownNote[] }) {
  const { pieces } = parseFootnotes(text);
  return pieces.map((p, i) => {
    if (typeof p === "string") return <Fragment key={i}>{p}</Fragment>;
    const note = notes[pieces.slice(0, i).filter((q) => typeof q !== "string").length];
    return (
      <Fragment key={i}>
        {p.words}
        {note && <FootnoteMark note={note} />}
      </Fragment>
    );
  });
}

/**
 * TEXT, the words FROM + 1 on of a version (an aligned segment's), with the
 * marker of each of NOTES that ends in it after its last word.
 */
export function MarkedWords({
  text,
  from,
  notes,
}: {
  text: string;
  from: number;
  notes: readonly ShownNote[];
}) {
  const words = text.split(/\s+/).filter(Boolean);
  const ends = notes.filter((n) => n.last > from && n.last <= from + words.length);
  if (!ends.length) return text;
  return words.map((w, k) => (
    <Fragment key={k}>
      {k > 0 && " "}
      {w}
      {ends
        .filter((n) => n.last === from + k + 1)
        .map((n) => (
          <FootnoteMark key={n.id} note={n} />
        ))}
    </Fragment>
  ));
}

/** The notes, each with its letter linking back to its marker; nothing when there are none. */
export const FootnoteList = ({
  notes,
  label,
  className,
}: {
  notes: readonly ShownNote[];
  /** What the list is, for screen readers: "Footnotes to verse 3"; none where a heading says it. */
  label?: string;
  className?: string;
}) =>
  notes.length > 0 && (
    <ol className={className ? `footnotes ${className}` : "footnotes"} aria-label={label}>
      {notes.map((n) => (
        <li key={n.id} id={n.id}>
          <a href={`#${n.id}-ref`} className="fn-back">
            <span className="visually-hidden">Back to footnote </span>
            {n.mark}
          </a>{" "}
          <span className="fn-words">{n.words}</span>: {n.note}
        </li>
      ))}
    </ol>
  );
