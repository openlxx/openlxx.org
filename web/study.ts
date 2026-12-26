// The study edition's chapters from the database (build/gsb/gsb.sqlite):
// each reading-text chapter with its Greek word by word, every word's lemma,
// parsing, gloss, sense and audio. Run at build time by web/prerender.ts,
// which writes each chapter as JSON beside its page.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { plainText } from "../src/council/footnotes.js";
import { parseTag } from "../src/gsb/literal-english.js";
import { manuscript } from "../src/gsb/swete-apparatus.js";
import { BM_BOOKS, wholeWitnesses } from "../src/gsb/brooke-mclean.js";
import { familiesAt, type FamilyRow } from "../src/gsb/families.js";
import { sweteWords, witnessId, type Source } from "./src/compare.js";

/**
 * The editions besides Swete's apparatus (#217), each shown on its own in
 * the verse's panel: its StudyVerse field and the books it covers.
 */
const EDITIONS = [
  { source: "brooke-mclean", field: "brookeMcLean", covers: (b: string) => BM_BOOKS.has(b) },
  // Holmes–Parsons (#220) covers the whole Old Testament.
  { source: "holmes-parsons", field: "holmesParsons", covers: () => true },
] as const;
import { collatedManuscripts, textManuscript } from "../src/gsb/witnesses.js";
import {
  chapterHref,
  toStudy,
  type Chapter,
  type ChapterLink,
  type Coverage,
  type Departure,
  type Lemma,
  type StudyChapter,
  type StudyVerse,
  type StudyWord,
  type Variant,
  listed,
  manuscriptsOf,
} from "./src/page.js";

export interface WordRow {
  ref: string;
  n: number;
  pre: string | null;
  word: string;
  post: string | null;
  lemma: string | null;
  strong: string | null;
  morph: string | null;
  flags: string | null;
  sense: string | null;
  seg: number | null;
  audio: string | null;
  ipa: string | null;
  lemma_audio: string | null;
  lemma_ipa: string | null;
  lexicon: string | null;
}

export interface SegmentRow {
  ref: string;
  layer: "literal" | "readable";
  seg: number;
  text: string;
  /** Space-separated word numbers, own words (cont = 0) only. */
  own: string | null;
  /** Space-separated word numbers, every word the segment translates. */
  ns: string | null;
}

/** A witness_readings row that differs from our text or agrees with it (#217). */
export interface VariantRow {
  ref: string;
  first: number;
  last: number;
  /** The note it belongs to: source, leaf, line and note joined. */
  note: string;
  /** Its edition: 'swete' (where absent too), or another source of witness_readings ('brooke-mclean', 'holmes-parsons'). */
  source?: string;
  witness: string;
  kind: string;
  op: string | null;
  reading: string | null;
  /** The reading in full words (#272); null where Swete abbreviates it and our words don't complete it. */
  resolved: string | null;
  /** Set where the lemma runs on into the next verse: the variant runs to this verse's end. */
  last_ref: string | null;
}

/** A text_departures row: where our text is not Swete's (#452). */
export type DepartureRow = { ref: string } & Departure;

/** Kinds that read something other than our text. */
const DIFFERS = ["substitution", "omission", "addition", "transposition"];

export interface SenseRow {
  lemma: string;
  sense: string;
  gloss: string;
  why: string;
}

/** The word audio files (data/audio/word/), to leave out links to files not there. */
export const audioFiles = (
  dir = join(import.meta.dirname, "..", "data", "audio", "word")
): Set<string> => new Set(readdirSync(dir));

/**
 * The study edition of CHAPTERS. Only their books' rows are read, so the
 * prerender can go one book at a time and never hold the whole text.
 */
export async function readStudy(path: string, chapters: Chapter[]): Promise<StudyChapter[]> {
  const db = await sqlite.open({
    filename: path,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY,
  });
  try {
    return await queryStudy(db, chapters, audioFiles());
  } finally {
    await db.close();
  }
}

/**
 * The study edition of CHAPTERS from an open database, reading only their
 * books' verses with ids in IDS: the server's review pages (web/review.ts)
 * ask for one chapter's.
 */
export async function queryStudy(
  db: sqlite.Database,
  chapters: Chapter[],
  files: Set<string>,
  ids: readonly [number, number] = [0, Number.MAX_SAFE_INTEGER]
): Promise<StudyChapter[]> {
  const slugs = JSON.stringify([...new Set(chapters.map((c) => c.book.slug))]);
  const words = await db.all<WordRow[]>(
    `SELECT w.ref, w.n, w.pre, w.word, w.post,
            coalesce(o.lemma, w.lemma) AS lemma, w.strong, w.morph, w.flags, o.sense, o.seg,
            pw.audio, pw.ipa, pl.audio AS lemma_audio, pl.ipa AS lemma_ipa, x.gloss AS lexicon
     FROM words w
     JOIN verses v ON v.ref = w.ref
     JOIN books b ON b.id = v.book AND b.testament = 'OT'
     LEFT JOIN translation_words o ON o.ref = w.ref AND o.n = w.n AND o.layer = 'literal' AND o.cont = 0
     LEFT JOIN pronunciation_keys kw ON kw.text = w.word
     LEFT JOIN pronunciations pw ON pw.spelling = kw.spelling
     LEFT JOIN pronunciation_keys kl ON kl.text = coalesce(o.lemma, w.lemma)
     LEFT JOIN pronunciations pl ON pl.spelling = kl.spelling
     LEFT JOIN lexicon x ON x.strong = w.strong
     WHERE b.slug IN (SELECT value FROM json_each(?)) AND v.id BETWEEN ? AND ?
     ORDER BY v.id, w.n`,
    slugs,
    ...ids
  );
  const segments = await db.all<SegmentRow[]>(
    `SELECT s.ref, s.layer, s.seg, s.text,
            (SELECT group_concat(t.n, ' ') FROM translation_words t
              WHERE t.ref = s.ref AND t.layer = s.layer AND t.seg = s.seg AND t.cont = 0) AS own,
            (SELECT group_concat(t.n, ' ') FROM translation_words t
              WHERE t.ref = s.ref AND t.layer = s.layer AND t.seg = s.seg) AS ns
     FROM translation_segments s
     JOIN verses v ON v.ref = s.ref
     JOIN books b ON b.id = v.book AND b.testament = 'OT'
     WHERE s.layer IN ('literal', 'readable') AND b.slug IN (SELECT value FROM json_each(?))
       AND v.id BETWEEN ? AND ?
     ORDER BY v.id, s.layer, s.seg`,
    slugs,
    ...ids
  );
  // Only the senses of the lemmas these words use.
  const senses = await db.all<SenseRow[]>(
    `SELECT lemma, sense, gloss, why FROM glosses
     WHERE lemma IN (SELECT value FROM json_each(?)) ORDER BY lemma, ord`,
    JSON.stringify([...new Set(words.map((w) => w.lemma).filter(Boolean))])
  );
  // Swete's apparatus on these verses: its notes matched to our words, each
  // witness that reads otherwise or our text (remarks and punctuation left out;
  // status 'ok' also leaves out Holmes–Parsons' 'interpreter' rows, #220).
  const variants = await db.all<VariantRow[]>(
    `SELECT w.ref, w.first, w.last, w.last_ref, w.witness, w.kind, w.op, w.reading, w.resolved, w.source,
            w.source || ' ' || w.leaf || ' ' || w.line || ' ' || w.note AS note
     FROM witness_readings w
     JOIN verses v ON v.ref = w.ref
     JOIN books b ON b.id = v.book
     WHERE w.status = 'ok' AND w.witness IS NOT NULL
       AND w.kind IN ('agrees', ${DIFFERS.map((k) => `'${k}'`).join(", ")})
       AND b.slug IN (SELECT value FROM json_each(?)) AND v.id BETWEEN ? AND ?
     ORDER BY v.id, w.leaf, w.line, w.note`,
    slugs,
    ...ids
  );
  // Which manuscripts Swete collates on each verse's leaves, and in its book.
  const leaves = await db.all<LeafRow[]>(
    `SELECT v.ref, v.book, v.swete_ref, l.collated
     FROM verses v
     JOIN books b ON b.id = v.book
     JOIN witness_leaves l ON l.source = 'swete' AND l.book = v.book
       AND l.leaf BETWEEN v.leaf_first AND v.leaf_last
     WHERE b.slug IN (SELECT value FROM json_each(?)) AND v.id BETWEEN ? AND ?
     ORDER BY v.id, l.leaf`,
    slugs,
    ...ids
  );
  // Notes on each verse the compare view can't place on its words (#217): a
  // lemma that missed our text, or one running on from the verse before.
  const unplaced = await db.all<{ ref: string; n: number }[]>(
    `SELECT ref, count(DISTINCT note) AS n FROM (
       SELECT v.ref, w.leaf || ' ' || w.line || ' ' || w.note AS note
       FROM witness_readings w
       JOIN verses v ON v.book = w.book AND v.swete_ref = w.source_ref
       JOIN books b ON b.id = v.book
       WHERE w.source = 'swete' AND w.status NOT IN ('ok', 'misprint') AND w.manuscript IS NOT NULL
         AND w.kind IN (${DIFFERS.map((k) => `'${k}'`).join(", ")})
         AND b.slug IN (SELECT value FROM json_each(?)) AND v.id BETWEEN ? AND ?
       UNION ALL
       SELECT v.ref, w.leaf || ' ' || w.line || ' ' || w.note
       FROM witness_readings w
       JOIN verses v ON v.ref = w.last_ref
       JOIN books b ON b.id = v.book
       WHERE w.source = 'swete' AND w.status = 'ok' AND w.manuscript IS NOT NULL
         AND w.kind IN (${DIFFERS.map((k) => `'${k}'`).join(", ")})
         AND b.slug IN (SELECT value FROM json_each(?)) AND v.id BETWEEN ? AND ?
     ) GROUP BY ref`,
    slugs,
    ...ids,
    slugs,
    ...ids
  );
  const books = await db.all<{ book: string; collated: string | null }[]>(
    `SELECT l.book, l.collated FROM witness_leaves l JOIN books b ON b.id = l.book
     WHERE l.source = 'swete' AND b.slug IN (SELECT value FROM json_each(?))
     ORDER BY l.book, l.leaf`,
    slugs
  );
  // The other editions' books gathered so far (Brooke–McLean #219, Holmes–Parsons #220).
  const gathered = await db.all<{ source: string; book: string }[]>(
    `SELECT DISTINCT l.source, l.book FROM witness_leaves l JOIN books b ON b.id = l.book
     WHERE l.source <> 'swete' AND b.slug IN (SELECT value FROM json_each(?))`,
    slugs
  );
  // The manuscripts printed above Brooke–McLean's notes on each verse's pages,
  // and those its notes say omit the verse (#445).
  const bmLeaves = await db.all<BmPage[]>(
    `SELECT DISTINCT w.ref, l.collated, o.omitted
     FROM witness_readings w
     JOIN witness_leaves l ON l.source = w.source AND l.book = w.book AND l.leaf = w.leaf
     LEFT JOIN witness_omissions o
       ON o.source = w.source AND o.book = w.book AND o.source_ref = w.source_ref
     JOIN verses v ON v.ref = w.ref
     JOIN books b ON b.id = v.book
     WHERE w.source = 'brooke-mclean' AND l.collated IS NOT NULL
       AND b.slug IN (SELECT value FROM json_each(?)) AND v.id BETWEEN ? AND ?`,
    slugs,
    ...ids
  );
  // Each witness's family in these books (#217, rule 21).
  const families = await db.all<FamilyRow[]>(
    `SELECT f.source, f.manuscript, f.book, coalesce(f.first, '') AS "from",
            coalesce(f.last, '') AS "to", f.family, f.basis
     FROM witness_families f JOIN books b ON b.id = f.book
     WHERE b.slug IN (SELECT value FROM json_each(?))`,
    slugs
  );
  // Where our text is not Swete's, and why (#452).
  const departures = await db.all<DepartureRow[]>(
    `SELECT d.ref, d.n, d.status, d.swete, coalesce(d.rule, '') AS rule, coalesce(d.witness, '') AS witness
     FROM text_departures d
     JOIN verses v ON v.ref = d.ref
     JOIN books b ON b.id = v.book
     WHERE b.slug IN (SELECT value FROM json_each(?)) AND v.id BETWEEN ? AND ?
     ORDER BY v.id, d.n`,
    slugs,
    ...ids
  );
  return assembleStudy(
    chapters,
    words,
    segments,
    senses,
    files,
    variants,
    verseCoverage(leaves, books, new Map(unplaced.map((u) => [u.ref, u.n]))),
    new Set(gathered.map((g) => `${g.source} ${g.book}`)),
    bmExtant(bmLeaves),
    bmLacking(bmLeaves),
    families,
    departures
  );
}

/** A Brooke–McLean page a verse has notes on: its printed list, and the manuscripts that omit the verse as it numbers it. */
export interface BmPage {
  ref: string;
  collated: string;
  omitted?: string | null;
}

const omittedOn = (r: BmPage) => r.omitted?.split(" ") ?? [];

/**
 * Each verse's manuscripts extant on the whole of every Brooke–McLean page
 * its notes are on, by ref, from each page's printed list (COLLATED), but for
 * those its notes say omit the verse (b is b′ and 𝑏 together).
 */
export function bmExtant(rows: readonly BmPage[]): Map<string, string[]> {
  return new Map(
    [...groupBy([...rows], (r) => r.ref)].map(([ref, rs]) => {
      // (a preface's collation of a fragment, `(P₁₀₀₇)`, is no page of the notes)
      const [first = [], ...rest] = rs
        .map((r) => wholeWitnesses(r.collated))
        .filter((ms) => ms.length > 0);
      const omitted = new Set(rs.flatMap(omittedOn));
      if (omitted.has("b′") || omitted.has("𝑏")) omitted.add("b");
      return [ref, first.filter((m) => !omitted.has(m) && rest.every((ms) => ms.includes(m)))];
    })
  );
}

/** The manuscripts Brooke–McLean's notes say omit each verse whole, by ref, where there are any. */
export function bmLacking(rows: readonly BmPage[]): Map<string, string[]> {
  return new Map(
    [...groupBy([...rows], (r) => r.ref)].flatMap(([ref, [first, ...rest]]) => {
      const ms = omittedOn(first).filter((m) => rest.every((r) => omittedOn(r).includes(m)));
      return ms.length ? [[ref, ms] as const] : [];
    })
  );
}

/** A verse's witnesses' families by compare-view id (`witnessId`), where it has any. */
function familiesOf(
  rows: readonly FamilyRow[],
  ref: string
): { families?: Record<string, string> } {
  if (!rows.length) return {};
  const [book, ...cv] = ref.split(".");
  const at = [...familiesAt(rows, book, cv.join(":"))].map(([k, f]) => {
    const [source, ms] = [k.slice(0, k.indexOf(" ")), k.slice(k.indexOf(" ") + 1)];
    return [witnessId(source as Source, ms), f];
  });
  return at.length ? { families: Object.fromEntries(at) } : {};
}

export interface LeafRow {
  ref: string;
  book: string;
  swete_ref: string | null;
  /** The leaf's `# collated` margin siglum; null where it is not written. */
  collated: string | null;
}

/** A margin siglum's manuscripts, italic sigla as their manuscript (`D𝐸F` D E F). */
const manuscripts = (collated: string) => collatedManuscripts(collated).map(manuscript);

/**
 * Each verse's coverage in Swete's apparatus, by ref, from its leaves' margin
 * sigla (LEAVES) and every leaf of its book (BOOKS): the text's manuscript,
 * the manuscripts collated (null where a leaf's margin is not written), and
 * those collated elsewhere in the book but not here.
 */
export function verseCoverage(
  leaves: readonly LeafRow[],
  books: readonly { book: string; collated: string | null }[],
  unplaced: ReadonlyMap<string, number> = new Map()
): Map<string, Coverage> {
  const inBook = new Map<string, string[]>();
  for (const b of books)
    inBook.set(b.book, [
      ...new Set([...(inBook.get(b.book) ?? []), ...manuscripts(b.collated ?? "-")]),
    ]);
  return new Map(
    [...groupBy([...leaves], (r) => r.ref)].map(([ref, rs]) => {
      const text = textManuscript(rs[0].book, rs[0].swete_ref ?? "");
      const collated = rs.some((r) => r.collated === null)
        ? null
        : [...new Set(rs.flatMap((r) => manuscripts(r.collated!)))].filter((m) => m !== text);
      // (unknown where the margin is not written; B where Swete prints A or ℵ
      // for it, Genesis to 46:28 and Psalms 105:27-137:6)
      const lacking =
        collated === null
          ? []
          : [
              ...(text === "A" || text === "ℵ" ? ["B"] : []),
              ...(inBook.get(rs[0].book) ?? []).filter((m) => m !== text && !collated.includes(m)),
            ];
      const n = unplaced.get(ref);
      return [ref, { text, collated, lacking, ...(n && { unplaced: n }) }];
    })
  );
}

/**
 * A verse's variants from its witness_readings rows (in note order): each
 * note with a witness that differs from our text, its readings in Swete's
 * notation, each with its witnesses. A note that runs into the next verse is
 * shown on this verse's words to its end (ponytail: not on the next verse's).
 */
export function verseVariants(rows: readonly VariantRow[], lastWord: number): Variant[] {
  // (a note's rows on different words, as `ερραψαν (εραψ. E) φυλλα συκης`, are apart)
  return [...groupBy([...rows], (r) => `${r.note} ${r.first} ${r.last}`).values()]
    .filter((note) => note.some((r) => DIFFERS.includes(r.kind)))
    .map((note) => {
      const readings = new Map<string, string[]>();
      // The reading in full words where Swete abbreviates it (null: not resolved).
      const full = new Map<string, string | null>();
      for (const r of note) {
        const t =
          r.kind === "agrees"
            ? "="
            : r.op === "om"
              ? "om"
              : `${r.op ? r.op + " " : ""}${r.reading ?? ""}`;
        readings.set(t, [...(readings.get(t) ?? []), r.witness]);
        if (r.reading !== null && r.resolved !== r.reading) full.set(t, r.resolved);
      }
      return {
        from: note[0].first,
        to: note[0].last_ref ? lastWord : note[0].last,
        readings: [...readings].map(([t, ws]): Variant["readings"][number] =>
          full.has(t) ? [t, ws, full.get(t)!] : [t, ws]
        ),
      };
    });
}

const groupBy = <T>(rows: T[], key: (r: T) => string) => {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = m.get(k);
    if (list) list.push(r);
    else m.set(k, [r]);
  }
  return m;
};

const nums = (s: string | null) => (s ? s.split(" ").map(Number) : []);

/** What a word's flags (words.flags) tell a reader; internal flags are left out. */
const FLAG_NOTES: Record<string, string> = {
  caps: "Printed in Swete's unaccented capitals; the audio says its accented form.",
  decap: "Printed in Swete's unaccented capitals; the accent is restored.",
  "lemma?": "Lemma uncertain: guessed from several candidates or without accents.",
  bracket: "Swete prints letters of it in square brackets, lost in the manuscript.",
  siglum: "An editorial mark printed here in Swete is left out.",
};

/** What a word of ours that is not as Swete prints it tells a reader (#452). */
const notSwetes = ({ swete, witness }: Departure) =>
  swete === null
    ? `Not in Swete’s text: our text has it from ${listed(manuscriptsOf([witness]))}.`
    : `Swete prints ${swete}.`;

/** Each reading-text chapter as the study edition's, its verses split into words. */
export function assembleStudy(
  chapters: Chapter[],
  wordRows: WordRow[],
  segmentRows: SegmentRow[],
  senseRows: SenseRow[],
  audioFiles: Set<string>,
  variantRows: VariantRow[] = [],
  coverage: ReadonlyMap<string, Coverage> = new Map(),
  /** `<source> <book>` for each other edition's book gathered (witness_leaves). */
  gathered: ReadonlySet<string> = new Set(),
  /** Each verse's manuscripts extant on its Brooke–McLean pages (`bmExtant`). */
  extant: ReadonlyMap<string, string[]> = new Map(),
  /** The manuscripts that omit each verse, by its notes (`bmLacking`). */
  lacking: ReadonlyMap<string, string[]> = new Map(),
  familyRows: readonly FamilyRow[] = [],
  departureRows: readonly DepartureRow[] = []
): StudyChapter[] {
  const wordsOf = groupBy(wordRows, (r) => r.ref);
  const variantsOf = groupBy(
    variantRows.filter((r) => (r.source ?? "swete") === "swete"),
    (r) => r.ref
  );
  const othersOf = new Map(
    EDITIONS.map((e) => [
      e.source,
      groupBy(
        variantRows.filter((r) => r.source === e.source),
        (r) => r.ref
      ),
    ])
  );
  const departuresOf = groupBy([...departureRows], (r) => r.ref);
  const segsOf = groupBy(segmentRows, (r) => r.ref);
  const sensesOf = groupBy(senseRows, (r) => r.lemma);
  const file = (f: string | null) => (f && audioFiles.has(f) ? f : undefined);
  const link = (l: ChapterLink): ChapterLink => ({ ...l, href: toStudy(l.href) });
  return chapters.map((chapter) => {
    const lemmas: Record<string, Lemma> = {};
    const parses: Record<string, string> = {};
    const items = chapter.items.map((item): StudyChapter["items"][number] => {
      if (item.kind === "interruption") return { ...item, chapters: item.chapters.map(link) };
      const all = segsOf.get(item.ref) ?? [];
      const segs = all.filter((s) => s.layer === "literal");
      const readableSegs = all.filter((s) => s.layer === "readable");
      // A segment's English is printed under its last own Greek word: "the
      // heaven" under οὐρανὸν, nothing under τὸν.
      const shownOn = new Map<number, string>();
      const english = new Map<number, string>();
      for (const s of segs) {
        const own = nums(s.own);
        if (own.length) shownOn.set(Math.max(...own), s.text.replace(/[.,;:!?]+$/, ""));
        for (const n of nums(s.ns)) {
          const before = english.get(n);
          english.set(n, before ? `${before} … ${s.text}` : s.text);
        }
      }
      const departures = (departuresOf.get(item.ref) ?? []).map(
        ({ n, status, swete, rule, witness }): Departure => ({ n, status, swete, rule, witness })
      );
      const words = (wordsOf.get(item.ref) ?? []).map((r): StudyWord => {
        if (r.lemma && !lemmas[r.lemma]) {
          lemmas[r.lemma] = {
            senses: (sensesOf.get(r.lemma) ?? []).map(({ sense, gloss, why }) => ({
              sense,
              gloss,
              why,
            })),
            lexicon: r.lexicon ?? undefined,
            audio: file(r.lemma_audio),
            ipa: file(r.lemma_audio) && (r.lemma_ipa ?? undefined),
          };
        }
        if (r.morph && !(r.morph in parses)) parses[r.morph] = describeTag(r.morph);
        const departure = departures.find((d) => d.n === r.n);
        const notes = [
          ...(JSON.parse(r.flags ?? "[]") as string[]).map((f) => FLAG_NOTES[f]),
          departure && notSwetes(departure),
        ].filter((x) => x !== undefined);
        return {
          n: r.n,
          pre: r.pre ?? undefined,
          word: r.word,
          post: r.post ?? undefined,
          gloss: r.seg === null ? undefined : shownOn.get(r.n),
          english: english.get(r.n),
          lemma: r.lemma ?? undefined,
          tag: r.morph ?? undefined,
          sense: r.sense ?? undefined,
          audio: file(r.audio),
          ipa: file(r.audio) && (r.ipa ?? undefined),
          notes: notes.length ? notes : undefined,
        };
      });
      // The editions' notes are on Swete's words, so they end where his verse does.
      const last = sweteWords({ words, departures }).at(-1)?.n ?? 0;
      const variants = verseVariants(variantsOf.get(item.ref) ?? [], last);
      // The other editions: their notes where the book is gathered, null
      // where the edition covers the book but it is not gathered yet.
      const book = item.ref.split(".")[0];
      const others = EDITIONS.flatMap((e): [string, Variant[] | null][] =>
        gathered.has(`${e.source} ${book}`)
          ? [[e.field, verseVariants(othersOf.get(e.source)?.get(item.ref) ?? [], last)]]
          : e.covers(book)
            ? [[e.field, null]]
            : []
      );
      const verse: StudyVerse = {
        kind: "verse",
        ref: item.ref,
        anchor: item.anchor,
        ...(item.anchors && { anchors: item.anchors }),
        verse: item.verse,
        ...(item.numbers && { numbers: item.numbers }),
        english: item.english,
        readable: item.readable,
        draft: item.draft,
        lines: item.lines,
        words,
        ...(departures.length && { departures }),
        segments: segs.map((s) => ({ text: s.text, ns: nums(s.ns) })),
        // Only where the segments spell the readable text the verse prints.
        readableSegments:
          readableSegs.length &&
          readableSegs.map((s) => s.text).join(" ") === plainText(item.readable ?? "")
            ? readableSegs.map((s) => ({ text: s.text, ns: nums(s.ns) }))
            : undefined,
        ...(variants.length && { variants }),
        ...(coverage.has(item.ref) && { coverage: coverage.get(item.ref) }),
        ...Object.fromEntries(others),
        ...(extant.has(item.ref) && { brookeMcLeanExtant: extant.get(item.ref) }),
        ...(lacking.has(item.ref) && { brookeMcLeanLacking: lacking.get(item.ref) }),
        ...familiesOf(familyRows, item.ref),
      };
      return verse;
    });
    return {
      ...chapter,
      readHref: chapterHref(chapter.book.slug, chapter.label),
      items,
      prev: chapter.prev && link(chapter.prev),
      next: chapter.next && link(chapter.next),
      lemmas,
      parses,
    };
  });
}

// ---- Robinson codes in words ----------------------------------------------

const POS: Record<string, string> = {
  N: "noun",
  V: "verb",
  A: "adjective",
  T: "article",
  P: "personal pronoun",
  R: "relative pronoun",
  C: "reciprocal pronoun",
  D: "demonstrative pronoun",
  K: "correlative pronoun",
  I: "interrogative pronoun",
  X: "indefinite pronoun",
  Q: "correlative or interrogative pronoun",
  F: "reflexive pronoun",
  S: "possessive adjective",
  ADV: "adverb",
  CONJ: "conjunction",
  COND: "conditional particle",
  PRT: "particle",
  PREP: "preposition",
  INJ: "interjection",
  ARAM: "Aramaic word",
  HEB: "Hebrew word",
};
const INDECLINABLE: Record<string, string> = {
  PRI: "proper noun, indeclinable",
  NUI: "numeral, indeclinable",
  LI: "letter",
  OI: "indeclinable",
};
const TENSE: Record<string, string> = {
  P: "present",
  I: "imperfect",
  F: "future",
  A: "aorist",
  R: "perfect",
  L: "pluperfect",
};
const VOICE: Record<string, string> = {
  A: "active",
  M: "middle",
  P: "passive",
  E: "middle or passive",
  D: "middle deponent",
  O: "passive deponent",
  N: "middle or passive deponent",
  Q: "impersonal active",
};
const MOOD: Record<string, string> = {
  I: "indicative",
  S: "subjunctive",
  O: "optative",
  M: "imperative",
  N: "infinitive",
  P: "participle",
  R: "participle with imperative sense",
};
const CASE: Record<string, string> = {
  N: "nominative",
  G: "genitive",
  D: "dative",
  A: "accusative",
  V: "vocative",
};
const NUMBER: Record<string, string> = { S: "singular", P: "plural" };
const GENDER: Record<string, string> = { M: "masculine", F: "feminine", N: "neuter" };
const PERSON: Record<string, string> = { "1": "1st person", "2": "2nd person", "3": "3rd person" };
const SUFFIX: Record<string, string> = {
  C: "comparative",
  S: "superlative",
  N: "negative",
  K: "joined with καί (crasis)",
  ATT: "Attic form",
};

/**
 * A Robinson code in words: "V-AAI-3S" is "Verb, aorist active indicative,
 * 3rd person singular". An unknown code is returned as it is.
 */
export function describeTag(tag: string): string {
  const parts = tag.split("-");
  const pos = parts[0];
  let t: ReturnType<typeof parseTag>;
  try {
    t = parseTag(tag);
  } catch {
    return tag;
  }
  const name = INDECLINABLE[parts[1] ?? ""] ?? POS[pos];
  if (!t || !name) return tag;
  const words = (...ws: (string | false | undefined)[]) => ws.filter(Boolean).join(" ");
  // Only verbs and the personal, reflexive and possessive pronouns have a person.
  const person = ["V", "P", "F", "S"].includes(pos) && t.person ? PERSON[t.person] : undefined;
  const text = [
    name,
    words(t.tense && TENSE[t.tense], t.voice && VOICE[t.voice], t.mood && MOOD[t.mood]),
    words(
      person,
      t.case && CASE[t.case],
      t.number && NUMBER[t.number],
      t.gender && GENDER[t.gender]
    ),
    // What follows the fields: V-RAI-2P-ATT, A-NSM-C, P-1NS-K.
    ...parts.slice(pos === "V" ? 3 : 2).map((s) => SUFFIX[s]),
  ]
    .filter(Boolean)
    .join(", ");
  return text[0].toUpperCase() + text.slice(1);
}
