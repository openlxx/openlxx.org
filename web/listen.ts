// The listen page's data (/listen/): each sound rule of the Imperial Koine
// pronunciation (src/gsb/koine.ts) with the most used Septuagint words that
// follow it, to check the audio by ear. The letter rules are read from
// koine.ts's own tables; the rules that depend on context are listed here,
// each tested on a spelling and the IPA koine.ts made for it. Run at build
// time by web/prerender.ts. Ported from %listen-rules in ursinia's
// scripts/gsb-site.scm.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { SETTINGS } from "../src/gsb/audio.js";
import {
  CONSONANTS,
  FRONT,
  PAIRS,
  SINGLE,
  VOICED,
  VOICELESS,
  type Phone,
} from "../src/gsb/koine.js";
import type { Listen, ListenRule, ListenWord } from "./src/page.js";

/** A spelling key (lowercase, σ for ς) without accents, breathings or iota subscripts; a diaeresis as "+". */
export function plain(spelling: string): string {
  return spelling.normalize("NFD").replace(/̈/g, "+").replace(/[̀́͂̓̔ͅ]/g, "");
}

// Vowel letters said as one sound: koine.ts's PAIRS, and αυ ευ ηυ υι (in wordPhones).
const PAIRED = new Set([...Object.keys(PAIRS), "αυ", "ευ", "ηυ", "υι"]);

/** A spelling's letters, vowel pairs as one, as koine.ts reads them (a diaeresis splits a pair). */
export function units(spelling: string): string[] {
  const s = plain(spelling);
  const out: string[] = [];
  for (let i = 0; i < s.length;) {
    if (s[i] === "+" || s[i] === " ") i++;
    else if (PAIRED.has(s.slice(i, i + 2)) && s[i + 2] !== "+") {
      out.push(s.slice(i, i + 2));
      i += 2;
    } else out.push(s[i++]);
  }
  return out;
}

/** Letters by the sound they make, in the tables' order: ε and αι under ɛ. */
function bySound(table: [string, string][]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const [letters, sound] of table) m.set(sound, [...(m.get(sound) ?? []), letters]);
  return m;
}
const ipaOf = (ps: Phone[]) => ps.map((p) => p.ipa).join("");
const lettersWhere = (test: (sound: string) => boolean) =>
  Object.entries(CONSONANTS)
    .filter(([, ps]) => test(ps[0].ipa))
    .map(([l]) => l);

/** What an IPA letter sounds like, where English readers may not know it. */
const HINTS: Record<string, string> = {
  ɛ: "An open e, as in English bet.",
  e: "A close e, as in French été: η had not yet become i.",
  o: "Vowel length was lost, so ο and ω sound the same.",
  y: "Ü, as in German über.",
  ɣ: "A soft, voiced g, made without closing the throat.",
  ð: "As in English this.",
  θ: "As in English thin.",
  x: "As in German Bach.",
};

interface Test {
  title: string;
  note?: string;
  test: (spelling: string, ipa: string) => boolean;
}

/** The rules koine.ts applies in context (finish and wordPhones there), each as a test. */
function contextRules(): Test[] {
  const front = Object.entries({ ...SINGLE, ...PAIRS })
    .filter(([, p]) => FRONT.includes(p.ipa))
    .map(([l]) => l);
  const voiced = lettersWhere((s) => VOICED.includes(s));
  const voiceless = lettersWhere((s) => VOICELESS.includes(s));
  const vowels = Object.keys(SINGLE).join("");
  const has = (re: RegExp) => (s: string) => re.test(plain(s));
  // Acute or circumflex: the key has no grave (koineKey makes it acute).
  const accents = /[́͂]/g;
  const accented = /[́͂]/;
  return [
    {
      title: `γ before a front vowel (${front.join(", ")}) is ʝ, a y-like sound`,
      test: (_, ipa) => ipa.includes("ʝ"),
    },
    {
      title: "γ before γ, κ, ξ or χ is ŋ, and γγ is ŋg",
      test: (_, ipa) => ipa.includes("ŋ"),
    },
    {
      title: `σ before a voiced consonant (${voiced.join(", ")}) is z`,
      note: "κόσμος is ˈkozmos.",
      test: has(new RegExp(`σ[${voiced.join("")}]`)),
    },
    {
      title: "αυ, ευ, ηυ before a vowel or a voiced consonant are av, ɛv, ev",
      test: has(new RegExp(`[αεη]υ[${vowels}${voiced.join("")}]`)),
    },
    {
      title: `αυ, ευ, ηυ before a voiceless consonant (${voiceless.join(", ")}) are af, ɛf, ef`,
      test: has(new RegExp(`[αεη]υ[${voiceless.join("")}]`)),
    },
    {
      title: "Rough breathing is silent",
      note: "The h had been lost.",
      test: (s) => s.normalize("NFD").includes("̔"),
    },
    {
      title: "Iota subscript is silent",
      test: (s) => s.normalize("NFD").includes("ͅ"),
    },
    {
      // γγ is ŋg, not one γ (above).
      title: "A doubled consonant is said once",
      test: has(new RegExp(`([${lettersWhere((s) => s !== "ɣ").join("")}])\\1`)),
    },
    {
      title: "A diaeresis splits a vowel pair",
      test: (s) => s.normalize("NFD").includes("̈"),
    },
    {
      title: "An enclitic's accent thrown back is not a second stress",
      note: "In σπέρματός the stress stays on the first accent.",
      test: (s) => s.split(" ").some((w) => (w.normalize("NFD").match(accents) ?? []).length > 1),
    },
    {
      title: "No written accent: the last syllable is stressed",
      note: "Mostly enclitics and Hebrew names. A word of one syllable has no stress mark.",
      test: (s, ipa) => !accented.test(s.normalize("NFD")) && ipa.includes("ˈ"),
    },
  ];
}

const EXAMPLES = 6;

/** Each rule with its examples: printed words, or lemmas where no printed word follows it yet. */
export function listenRules(
  words: ListenWord[],
  lemmas: ListenWord[]
): Pick<Listen, "vowels" | "consonants" | "context"> {
  const rule = (t: Test, extra: Partial<ListenRule> = {}): ListenRule => {
    const pick = (xs: ListenWord[]) =>
      xs.filter((w) => t.test(w.spelling, w.ipa)).slice(0, EXAMPLES);
    const printed = pick(words);
    return {
      title: t.title,
      ...(t.note ? { note: t.note } : {}),
      ...extra,
      examples: printed.length ? printed : pick(lemmas),
      lemmas: !printed.length,
    };
  };
  const letterRule = ([sound, letters]: [string, string[]]) =>
    rule(
      {
        title: `${letters.join(", ")}: ${sound}`,
        ...(HINTS[sound] ? { note: HINTS[sound] } : {}),
        // The letter, read as koine.ts reads it, and its sound in the IPA.
        test: (s, ipa) => units(s).some((u) => letters.includes(u)) && ipa.includes(sound),
      },
      { letters, sound }
    );
  const vowels = bySound(
    [...Object.entries(SINGLE), ...Object.entries(PAIRS)].map(([l, p]) => [l, p.ipa])
  );
  const consonants = bySound(Object.entries(CONSONANTS).map(([l, ps]) => [l, ipaOf(ps)]));
  return {
    vowels: [...vowels].map(letterRule),
    consonants: [...consonants].map(letterRule),
    context: contextRules().map((t) => rule(t)),
  };
}

/**
 * Septuagint spellings with audio, most used first, each shown in its most
 * common printed form. COLUMN "lemma" counts lemmas (each word with that
 * lemma) instead of printed words. Only spellings whose file exists.
 */
export async function listenWords(
  conn: sqlite.Database,
  column: "word" | "lemma",
  audioDir: string
): Promise<ListenWord[]> {
  const rows = await conn.all<ListenWord[]>(`
    SELECT spelling, text AS word, ipa, audio, uses FROM (
      SELECT k.spelling, w.${column} AS text, p.ipa, p.audio,
             sum(count(*)) OVER (PARTITION BY k.spelling) AS uses,
             row_number() OVER (PARTITION BY k.spelling ORDER BY count(*) DESC, w.${column}) AS r
      FROM words w
      JOIN books b ON b.id = w.book AND b.testament = 'OT'
      JOIN pronunciation_keys k ON k.text = w.${column}
      JOIN pronunciations p ON p.spelling = k.spelling
      GROUP BY k.spelling, w.${column})
    WHERE r = 1 ORDER BY uses DESC, spelling`);
  return rows.filter((r) => existsSync(join(audioDir, r.audio)));
}

/** The listen page from the database. */
export async function readListen(path: string, audioDir: string): Promise<Listen> {
  const conn = await sqlite.open({
    filename: path,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY,
  });
  try {
    const words = await listenWords(conn, "word", audioDir);
    const lemmas = await listenWords(conn, "lemma", audioDir);
    return {
      ...listenRules(words, lemmas),
      common: words.slice(0, 40),
      files: readdirSync(audioDir).filter((f) => f.endsWith(".mp3")).length,
      settings: SETTINGS,
    };
  } finally {
    await conn.close();
  }
}
