// Export (#126): once every verse of a book has an accepted version, its
// accepted text goes into data/translation/ as the readable layer, marked
// `status: reviewed` (data/AGENTS.md rule 10: only this export sets it), and
// the book is recorded in the council database (exports). Run by
// `npm run council:export` (export-cli.ts).
//
// What the repo keeps from the council besides the text: each forced
// acceptance's public reason, and each resolved thread, as notes that start
// with COUNCIL, so the next export of the book replaces them. The owner prunes
// the threads not worth keeping in the export's pull request.
//
// Footnotes (#259) are carried as a field of the readable segment
// (withFootnotes): each footnote's words are one segment, with its note.
//
// The text is aligned to the Greek words by the council's own alignment of
// the accepted version (#203, readableSegments). A version accepted before
// alignments (#198) has none: it is aligned where the council kept the
// literal layer's words (#156, alignReadable), the rest left unaligned. The
// literal layer is not written: data/literal/ generates it.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  isVerse,
  type ReadableSegment,
  type Ref,
  type Segment,
  type TranslationEntry,
  type VerseNote,
  type VerseNumber,
  yamlDocument,
  yamlText,
} from "../gsb/data-yaml.js";
import { literalChapterPath } from "../gsb/literal-data.js";
import {
  bookField,
  type BookRow,
  greekTablePath,
  isContRef,
  literalSegments,
  readBooks,
  readBookText,
  readableText,
  readLiteralChapter,
  readTranslation,
  refN,
  segmentRefs,
  segmentText,
  translationDir,
} from "../gsb/translation.js";
import type { Db } from "./auth.js";
import { type Aligned, alignedSegments, onWords } from "./alignment.js";
import { diffWords } from "./diff.js";
import { parseFootnotes, plainText } from "./footnotes.js";
import { listAlignment } from "./queries/versions_sql.js";
import {
  listAcceptedText,
  type ListAcceptedTextRow,
  listResolvedComments,
  type ListResolvedCommentsRow,
  markExported,
} from "./queries/exports_sql.js";

/** How each note the export writes starts. */
export const COUNCIL = "**Council.**";

/** One verse as the export writes it. */
export interface ExportVerse {
  readonly verse: VerseNumber;
  readonly readable: string | readonly ReadableSegment[];
  readonly notes: readonly VerseNote[];
}

const words = (s: string): string[] => s.split(/\s+/).filter(Boolean);
/** A word as the alignment compares it: case, punctuation and [brackets] ignored. */
const bare = (w: string): string => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") || w;

/**
 * The accepted TEXT aligned to the Greek by the verse's LITERAL segments
 * (#156): a run of TEXT's words is a literal segment's whole English, kept in
 * order with nothing inserted, takes that segment's refs; every other stretch
 * (changed, inserted, moved, or a literal segment only partly kept) is one
 * segment with no refs. A {cont: N} segment is aligned only after the
 * segment that owns word N. TEXT as it is when nothing is aligned.
 */
export function alignReadable(
  literal: readonly Segment[],
  text: string
): string | readonly Segment[] {
  const lit = literal.flatMap((s, seg) => words(segmentText(s)).map((w) => ({ w, seg })));
  const out = words(text);
  // from[j]: the literal word readable word j was kept from, or -1.
  const from = diffWords(lit.map((t) => bare(t.w)).join(" "), out.map(bare).join(" ")).reduce<{
    i: number;
    from: readonly number[];
  }>(
    (acc, p) => {
      const n = words(p.text).length;
      const range = Array.from({ length: n }, (_, k) => acc.i + k);
      return p.kind === "same"
        ? { i: acc.i + n, from: [...acc.from, ...range] }
        : p.kind === "del"
          ? { i: acc.i + n, from: acc.from }
          : { i: acc.i, from: [...acc.from, ...range.map(() => -1)] };
    },
    { i: 0, from: [] }
  ).from;
  // Runs of readable words kept in a row from one literal segment.
  const runs = out.reduce<{ start: number; seg: number }[]>((acc, _, j) => {
    const f = from[j]!;
    const seg = f < 0 ? -1 : lit[f]!.seg;
    const last = acc.at(-1);
    return last && seg >= 0 && last.seg === seg && from[j - 1] === f - 1
      ? acc
      : [...acc, { start: j, seg }];
  }, []);
  const items = runs.reduce<{
    items: readonly { english: string; refs: readonly Ref[]; aligned: boolean }[];
    owned: ReadonlySet<number>;
  }>(
    (acc, run, k) => {
      const english = out.slice(run.start, runs[k + 1]?.start ?? out.length).join(" ");
      const source = run.seg >= 0 ? literal[run.seg]! : undefined;
      const refs = source ? segmentRefs(source) : [];
      const aligned =
        source !== undefined &&
        words(english).length === words(segmentText(source)).length &&
        refs.every((r) => !isContRef(r) || acc.owned.has(refN(r)));
      if (aligned) {
        const owned = refs.filter((r) => !isContRef(r)).map(refN);
        return {
          items: [...acc.items, { english, refs, aligned }],
          owned: new Set([...acc.owned, ...owned]),
        };
      }
      // Unaligned words join the unaligned segment before them.
      const prev = acc.items.at(-1);
      return prev && !prev.aligned
        ? {
            items: [...acc.items.slice(0, -1), { ...prev, english: `${prev.english} ${english}` }],
            owned: acc.owned,
          }
        : { items: [...acc.items, { english, refs: [], aligned }], owned: acc.owned };
    },
    { items: [], owned: new Set() }
  ).items;
  return items.some((it) => it.refs.length)
    ? items.map((it): Segment => [it.english, ...it.refs])
    : text;
}

/**
 * The council's alignment of TEXT (#203) as the readable layer's segments: a
 * group's first run owns its Greek words, a later run continues them
 * ({cont: N}), supplied English has no refs.
 */
export const readableSegments = (aligned: Aligned): Segment[] =>
  alignedSegments(aligned).map((s): Segment => [
    s.text,
    ...s.ns.map((n): Ref => (s.cont ? { cont: n } : n)),
  ]);

/**
 * READABLE (the export's text or segments for the accepted TEXT, its markup
 * stripped) with TEXT's footnotes (#259): the words of each footnote become
 * one segment carrying {footnote: note}. A segment a footnote cuts into keeps
 * its refs in its first piece and continues them ({cont: N}) in the others;
 * the segments a footnote spans share one, with their refs. READABLE as it is
 * when TEXT has no footnotes.
 */
export function withFootnotes(
  readable: string | readonly Segment[],
  text: string
): string | readonly ReadableSegment[] {
  const { footnotes } = parseFootnotes(text);
  if (!footnotes.length) return readable;
  const segs: readonly Segment[] = typeof readable === "string" ? [[readable]] : readable;
  // Each English word: its segment (k) and its footnote (f, -1 for none).
  const all = segs
    .flatMap((s, k) => words(segmentText(s)).map((w) => ({ w, k })))
    .map((x, i) => ({ ...x, f: footnotes.findIndex((n) => n.first <= i + 1 && i + 1 <= n.last) }));
  const key = (x: (typeof all)[number]) => (x.f >= 0 ? `f${x.f}` : `s${x.k}`);
  const starts = all.flatMap((x, i) => (i === 0 || key(all[i - 1]!) !== key(x) ? [i] : []));
  return starts.map((start, r): ReadableSegment => {
    const run = all.slice(start, starts[r + 1] ?? all.length);
    const refs = [...new Set(run.map((x) => x.k))].flatMap((k) => {
      const split = all.slice(0, start).some((x) => x.k === k);
      return segmentRefs(segs[k]!).map((ref): Ref =>
        split && !isContRef(ref) ? { cont: refN(ref) } : ref
      );
    });
    const owned = new Set(refs.filter((ref) => !isContRef(ref)).map(refN));
    // A word both owned and continued here is owned; a word continued twice, once.
    const kept = refs.filter(
      (ref, i) =>
        !isContRef(ref) ||
        (!owned.has(refN(ref)) &&
          refs.findIndex((o) => isContRef(o) && refN(o) === refN(ref)) === i)
    );
    const f = run[0]!.f;
    return [
      run.map((x) => x.w).join(" "),
      ...kept,
      ...(f >= 0 ? [{ footnote: footnotes[f]!.note }] : []),
    ];
  });
}

/**
 * The accepted TEXT as the export writes it, and so as the site's data shows
 * it once exported (#299): a footnote takes the whole words it touches (a
 * comma just after it moves inside), the words single-spaced. The server
 * compares an accepted text this way to tell an exported chapter.
 */
export function exportedText(text: string): string {
  const readable = withFootnotes(plainText(text), text);
  return typeof readable === "string" ? readable : readableText(readable);
}

const isCouncil = (n: VerseNote): boolean =>
  (typeof n === "string" ? n : n.note).startsWith(COUNCIL);

/**
 * A chapter file's entries once VERSES are exported into ENTRIES (the file
 * as it is, or []): chapter notes first, then the verses in VERSES' order.
 * An exported verse keeps its literal layer, untranslated words and notes,
 * less the notes an earlier export wrote; a verse not in VERSES is kept.
 */
export function exportChapter(
  entries: readonly TranslationEntry[],
  verses: readonly ExportVerse[]
): TranslationEntry[] {
  const old = entries.filter(isVerse);
  const exported = verses.map((v): TranslationEntry => {
    const was = old.find((o) => o.verse === v.verse);
    const notes = [...(was?.notes ?? []).filter((n) => !isCouncil(n)), ...v.notes];
    return {
      verse: v.verse,
      status: "reviewed",
      ...(was?.literal ? { literal: was.literal } : {}),
      readable: v.readable,
      ...(was?.untranslated ? { untranslated: was.untranslated } : {}),
      ...(notes.length ? { notes } : {}),
    };
  });
  const rest = old.filter((o) => !verses.some((v) => v.verse === o.verse));
  return [...entries.filter((e) => !isVerse(e)), ...exported, ...rest];
}

/** The notes the export writes for each verse: forced acceptances' reasons, then resolved threads. */
export function councilNotes(
  accepted: readonly Pick<ListAcceptedTextRow, "ref" | "reason">[],
  comments: readonly ListResolvedCommentsRow[]
): Map<string, VerseNote[]> {
  const notes = new Map<string, VerseNote[]>();
  const add = (ref: string, note: VerseNote) => notes.set(ref, [...(notes.get(ref) ?? []), note]);
  for (const a of accepted) {
    if (a.reason)
      add(a.ref, `${COUNCIL} Accepted by an admin without every member's approval: ${a.reason}`);
  }
  const threads = [...new Set(comments.map((c) => c.thread))];
  for (const id of threads) {
    const thread = comments.filter((c) => c.thread === id);
    const { ref, layer, first, quote } = thread[0]!;
    const on = quote ? ` on "${quote}"` : "";
    const note = `${COUNCIL} Resolved thread${on}: ${thread.map((c) => c.body).join(" / ")}`;
    // A Greek or literal thread is anchored to Greek words: a note on its first.
    add(ref, (layer === "greek" || layer === "literal") && first ? { word: first, note } : note);
  }
  return notes;
}

/** A ref's chapter and verse, numbers where they are numbers. */
function place(ref: string): [chapter: number | string, verse: VerseNumber] {
  const [, chapter, verse] = ref.split(".") as [string, string, string];
  const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : s);
  return [num(chapter), num(verse)];
}

/** The chapter file's stem: 001, or the lettered chapter as it is. */
const stem = (chapter: number | string): string =>
  typeof chapter === "number" ? String(chapter).padStart(3, "0") : chapter;

/** A data file's comment lines after its schema line, up to its first entry. */
function header(text: string): string[] {
  const lines = text.split("\n").slice(1);
  const end = lines.findIndex((l) => l !== "" && !l.startsWith("#"));
  const head = lines.slice(0, end === -1 ? lines.length : end);
  while (head.at(-1) === "") head.pop();
  return head;
}

/** What exportBook did, or why it would not. */
export type ExportResult =
  | { readonly kind: "unknown"; readonly ids: readonly string[] }
  | { readonly kind: "untranscribed"; readonly table: string }
  | { readonly kind: "missing"; readonly refs: readonly string[]; readonly verses: number }
  | { readonly kind: "ungenerated"; readonly chapters: readonly string[] }
  | { readonly kind: "exported"; readonly files: readonly string[]; readonly verses: number };

/**
 * Exports the book ID: when every verse our text has (#452) has an accepted
 * version, writes its chapter files and records the export. Paths are
 * relative to the repository root, the current directory.
 */
export async function exportBook(db: Db, id: string): Promise<ExportResult> {
  const books = readBooks();
  const book: BookRow | undefined = books.find((b) => bookField(b, "id") === id);
  if (!book) return { kind: "unknown", ids: books.map((b) => bookField(b, "id")) };
  const table = greekTablePath(book);
  if (!existsSync(table)) return { kind: "untranscribed", table };
  const ours = new Map(
    readBookText(book).verses.flatMap(([ref, ws]) =>
      ws.length ? [[ref, ws.map((w) => Number(w.n))] as const] : []
    )
  );
  const refs = [...ours.keys()];
  const accepted = await listAcceptedText(db, { refs });
  const text = new Map(accepted.map((a) => [a.ref, a.text]));
  const missing = refs.filter((r) => !text.has(r));
  if (missing.length) return { kind: "missing", refs: missing, verses: refs.length };
  const chapters = [...new Set(refs.map((r) => place(r)[0]))];
  const ungenerated = chapters.filter((c) => !existsSync(literalChapterPath(book, c)));
  if (ungenerated.length) return { kind: "ungenerated", chapters: ungenerated.map(String) };

  const notes = councilNotes(accepted, await listResolvedComments(db, { refs }));
  const groups = await listAlignment(db, { refs });
  // The council's alignment of each aligned accepted version (#203).
  const council = new Map(
    accepted.flatMap((a) => {
      const own = onWords(
        groups.filter((g) => g.ref === a.ref && g.number === a.number),
        ours.get(a.ref)!
      );
      return a.aligned && own.length
        ? [[a.ref, { text: plainText(a.text), groups: own }] as const]
        : [];
    })
  );
  const dir = translationDir(book);
  mkdirSync(dir, { recursive: true });
  const files = chapters.map((chapter) => {
    const path = `${dir}/${stem(chapter)}.yaml`;
    const exists = existsSync(path);
    const literal = readLiteralChapter(literalChapterPath(book, chapter));
    const verses = refs
      .filter((r) => place(r)[0] === chapter)
      .map((r) => {
        const verse = place(r)[1];
        const segs = literalSegments(literal.find((v) => v.verse === verse)?.literal ?? []);
        const own = council.get(r);
        return {
          verse,
          readable: withFootnotes(
            own ? readableSegments(own) : alignReadable(segs, plainText(text.get(r)!)),
            text.get(r)!
          ),
          // (a note on a word our text no longer has is on the verse)
          notes: (notes.get(r) ?? []).map((n) =>
            typeof n === "string" || !("word" in n) || ours.get(r)!.includes(n.word) ? n : n.note
          ),
        };
      });
    const entries = exportChapter(exists ? readTranslation(path) : [], verses);
    const doc = yamlDocument(entries);
    doc.contents?.items.forEach((n, i) => {
      if (i > 0) (n as { spaceBefore?: boolean }).spaceBefore = true;
    });
    const head = exists
      ? header(readFileSync(path, "utf8"))
      : [
          `# ${bookField(book, "english")} ${chapter}. Exported from the review council by npm run council:export (#126).`,
          "# Format: data/translation/README.md. Check: make gsb/lint",
        ];
    writeFileSync(path, yamlText(path, doc, head));
    return path;
  });
  await markExported(db, { book: id, acceptance: Math.max(...accepted.map((a) => a.id)) });
  return { kind: "exported", files, verses: refs.length };
}
