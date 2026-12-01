// The study edition's chapters from the database (build/gsb/gsb.sqlite):
// each reading-text chapter with its Greek word by word, every word's lemma,
// parsing, gloss, sense and audio. Run at build time by web/prerender.ts,
// which writes each chapter as JSON beside its page.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { parseTag } from "../src/gsb/literal-english.js";
import {
  chapterHref,
  toStudy,
  type Chapter,
  type ChapterLink,
  type Lemma,
  type StudyChapter,
  type StudyVerse,
  type StudyWord,
} from "./src/page.js";

export interface WordRow {
  anchor: string;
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
  anchor: string;
  layer: "literal" | "readable";
  seg: number;
  text: string;
  /** Space-separated word numbers, own words (cont = 0) only. */
  own: string | null;
  /** Space-separated word numbers, every word the segment translates. */
  ns: string | null;
}

export interface SenseRow {
  lemma: string;
  sense: string;
  gloss: string;
  why: string;
}

const ANCHOR = "lower(b.slug) || '-' || lower(CAST(v.chapter AS TEXT)) || '-' || v.verse";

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
    `SELECT ${ANCHOR} AS anchor, w.n, w.pre, w.word, w.post,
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
    `SELECT ${ANCHOR} AS anchor, s.layer, s.seg, s.text,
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
  return assembleStudy(chapters, words, segments, senses, files);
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
  caps: "Printed in Swete's unaccented capitals: its accent is not known, so the word itself has no audio.",
  decap: "Printed in Swete's unaccented capitals; the accent is restored.",
  "lemma?": "Lemma uncertain: guessed from several candidates or without accents.",
  bracket: "Swete prints letters of it in square brackets, lost in the manuscript.",
  siglum: "An editorial mark printed here in Swete is left out.",
};

/** Each reading-text chapter as the study edition's, its verses split into words. */
export function assembleStudy(
  chapters: Chapter[],
  wordRows: WordRow[],
  segmentRows: SegmentRow[],
  senseRows: SenseRow[],
  audioFiles: Set<string>
): StudyChapter[] {
  const wordsOf = groupBy(wordRows, (r) => r.anchor);
  const segsOf = groupBy(segmentRows, (r) => r.anchor);
  const sensesOf = groupBy(senseRows, (r) => r.lemma);
  const file = (f: string | null) => (f && audioFiles.has(f) ? f : undefined);
  const link = (l: ChapterLink): ChapterLink => ({ ...l, href: toStudy(l.href) });
  return chapters.map((chapter) => {
    const lemmas: Record<string, Lemma> = {};
    const parses: Record<string, string> = {};
    const items = chapter.items.map((item): StudyChapter["items"][number] => {
      if (item.kind === "interruption") return { ...item, chapters: item.chapters.map(link) };
      const all = segsOf.get(item.anchor) ?? [];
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
      const words = (wordsOf.get(item.anchor) ?? []).map((r): StudyWord => {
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
        const notes = (JSON.parse(r.flags ?? "[]") as string[])
          .map((f) => FLAG_NOTES[f])
          .filter(Boolean);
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
      const verse: StudyVerse = {
        kind: "verse",
        ref: item.ref,
        anchor: item.anchor,
        verse: item.verse,
        english: item.english,
        readable: item.readable,
        draft: item.draft,
        lines: item.lines,
        words,
        segments: segs.map((s) => ({ text: s.text, ns: nums(s.ns) })),
        // Only where the segments spell the readable text the verse prints.
        readableSegments:
          readableSegs.length && readableSegs.map((s) => s.text).join(" ") === item.readable
            ? readableSegs.map((s) => ({ text: s.text, ns: nums(s.ns) }))
            : undefined,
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
