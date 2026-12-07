// Footnotes in the readable layer (#259): `[the words](the footnote)`. One
// parser for the council (which refuses malformed markup on save), the
// export and the site. No imports: web/src bundles it too.
//
// `[...]` directly followed by `(...)` is a footnote; a bare `[...]` (supplied
// words, `[one]`) and a bare `(...)` are plain text. A footnote's words may
// hold supplied brackets and its note parentheses, nested evenly:
// `[[the] lord](a note (with this))`. Words are counted, as readableWords
// (anchors.ts) counts them, in the plain text: the markup stripped, so a
// footnote never shifts a thread or an alignment.

/** A footnote: its words and note, and the words it covers in the plain text (from 1). */
export interface Footnote {
  readonly words: string;
  readonly note: string;
  readonly first: number;
  readonly last: number;
}

/** The text in order: plain runs, and footnotes. */
export type Piece = string | { readonly words: string; readonly note: string };

export interface Parsed {
  readonly pieces: readonly Piece[];
  /** The text with the markup stripped: each footnote its words alone. */
  readonly plain: string;
  readonly footnotes: readonly Footnote[];
  /** What to fix, for the first malformed footnote; null when there is none. Its markup stays plain text. */
  readonly problem: string | null;
}

const wordCount = (s: string): number => s.split(/\s+/).filter(Boolean).length;

/** Where the bracket at AT (OPEN) is closed by CLOSE, nested evenly; -1 when it is not. */
function closing(text: string, at: number, open: string, close: string): number {
  let depth = 0;
  for (let i = at; i < text.length; i++) {
    if (text[i] === open) depth++;
    else if (text[i] === close && --depth === 0) return i;
  }
  return -1;
}

/** A short quote of TEXT from AT, for a message. */
const near = (text: string, at: number): string => {
  const s = text.slice(at, at + 24);
  return text.length > at + 24 ? `${s}…` : s;
};

/** TEXT's footnotes and plain text; a malformed footnote is reported and kept as plain text. */
export function parseFootnotes(text: string): Parsed {
  const pieces: Piece[] = [];
  const footnotes: Footnote[] = [];
  let problem: string | null = null;
  let plain = "";
  let run = "";
  const flush = () => {
    if (run) pieces.push(run);
    run = "";
  };
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch !== "[") {
      run += ch;
      plain += ch;
      i++;
      continue;
    }
    const end = closing(text, i, "[", "]");
    if (end < 0) {
      problem ??= `A "[" has no "]" to close it, at "${near(text, i)}". Close it, or take it out.`;
      run += ch;
      plain += ch;
      i++;
      continue;
    }
    // A bare [...]: plain text, though a footnote may follow inside it.
    const noteEnd = text[end + 1] === "(" ? closing(text, end + 1, "(", ")") : -2;
    if (noteEnd === -2) {
      run += ch;
      plain += ch;
      i++;
      continue;
    }
    const words = text.slice(i + 1, end).trim();
    const note = noteEnd < 0 ? "" : text.slice(end + 2, noteEnd).trim();
    const why =
      noteEnd < 0
        ? `The footnote on "${words}" has no ")" to end its note. Add one where the note ends.`
        : !words
          ? `A footnote has no words before its note, at "${near(text, i)}". Write the words it explains inside the brackets: [words](note).`
          : !note
            ? `The footnote on "${words}" has no note. Write it inside the parentheses, [words](note), or take the markup away.`
            : words.includes("](")
              ? `The footnote on "${words}" has another footnote inside its words. Footnotes can't be inside another: end the first before the next begins.`
              : null;
    if (why) {
      problem ??= why;
      const raw = noteEnd < 0 ? text.slice(i) : text.slice(i, noteEnd + 1);
      run += raw;
      plain += raw;
      i += raw.length;
      continue;
    }
    flush();
    pieces.push({ words, note });
    footnotes.push({
      words,
      note,
      first: wordCount(plain + words.slice(0, 1)),
      last: wordCount(plain + words),
    });
    plain += words;
    i = noteEnd + 1;
  }
  flush();
  return { pieces, plain, footnotes, problem };
}

/** TEXT with its footnote markup stripped. */
export const plainText = (text: string): string => parseFootnotes(text).plain;

/** The marker of footnote I (from 0): a, b ... z, aa, ab ... */
export const footnoteMark = (i: number): string =>
  (i >= 26 ? footnoteMark(Math.floor(i / 26) - 1) : "") + String.fromCharCode(97 + (i % 26));
