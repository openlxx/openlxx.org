// The search page's answers, from the database's full-text index (the
// `search` FTS5 table, data/schema.sql). Unlike the other pages it is not
// prerendered: the server (src/lib/site.ts) opens the database once, read
// only, and renders /search/?q=…&kind=… for each request, so the page is a
// plain form that works without JavaScript.
//
// The query is untrusted. It is cut into words of letters and digits (and a
// trailing *), and each word goes into the MATCH expression as a quoted
// string, so no FTS5 syntax (quotes, NEAR, OR, -, parentheses) can come from
// it; the expression itself is a bound parameter.
import { existsSync } from "node:fs";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { plainText } from "../src/council/footnotes.js";
import {
  concordanceHref,
  SEARCH_PAGE as PAGE,
  studyHref,
  verseNumbers,
  type Search,
  type SearchKind,
} from "./src/page.js";

/** Longer queries are cut. */
const MAX_QUERY = 200;
/** A lemma prefix (ποιε*) matching more lemmas than this asks for more letters. */
const MAX_LEMMAS = 200;

/**
 * The plain form of a word, as the index's greek_plain column has it: no
 * accents, breathings, elision marks or punctuation, lowercase, σ for ς.
 */
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase()
    .replace(/ς/g, "σ");

/** A lemma's word without its homograph numeral: "μήν (II)" is "μην". */
const lemmaKey = (lemma: string) => fold(lemma.replace(/\s*\([IVX]+\)$/, ""));

/** A quoted FTS5 string: inside one, nothing is syntax. */
const quote = (s: string) => `"${s.replace(/"/g, '""')}"`;

const KINDS: SearchKind[] = ["greek", "lemma", "english"];

/** The first value of a query-string parameter, or "". */
const param = (v: unknown): string =>
  typeof v === "string" ? v : Array.isArray(v) ? param(v[0]) : "";

interface Term {
  /** Folded letters, without the *. */
  text: string;
  prefix: boolean;
  /** A lemma word's homograph numeral, as typed: "II". */
  numeral?: string;
  /** The word as typed. */
  typed: string;
}

/** The query's words. Anything that is not a letter or digit separates them. */
function terms(q: string, kind: SearchKind): Term[] {
  const word =
    kind === "lemma" ? /([\p{L}\p{N}]+)(?:\s*\(([IVX]+)\))?(\*?)/giu : /([\p{L}\p{N}]+)()(\*?)/gu;
  return [...q.matchAll(word)]
    .map(([typed, w, numeral, star]) => ({
      text: kind === "english" ? w.toLowerCase() : fold(w),
      prefix: star === "*",
      numeral: numeral?.toUpperCase() || undefined,
      typed,
    }))
    .filter((t) => t.text);
}

/** [before, word, after, matched] tokens as alternating text and matches. */
function marked(tokens: [string, string, string, boolean][]): string[] {
  const out = [""];
  tokens.forEach(([pre, word, post, hit], i) => {
    const sep = i ? " " : "";
    if (hit) {
      out[out.length - 1] += sep + pre;
      out.push(word, post);
    } else out[out.length - 1] += sep + pre + word + post;
  });
  return out;
}

const englishTokens = (text: string, hit: (word: string) => boolean) =>
  text
    .split(/\s+/)
    .filter(Boolean)
    .map((t): [string, string, string, boolean] => {
      const [, pre, word, post] = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u.exec(t)!;
      return [pre, word, post, hit(word)];
    });

const matches = (word: string, t: Term) => (t.prefix ? word.startsWith(t.text) : word === t.text);

export type SearchRun = (query: Record<string, unknown>) => Promise<{
  status: number;
  search: Search;
}>;

/** A request's query string as a search: q and kind, or `lemma` (the old pages' links). */
function parse(query: Record<string, unknown>): Search {
  let q = param(query.q);
  let kind = param(query.kind) as SearchKind;
  if (param(query.lemma)) {
    q = param(query.lemma);
    kind = "lemma";
  }
  q = q.trim().slice(0, MAX_QUERY);
  if (!KINDS.includes(kind)) kind = /[a-z]/i.test(q) ? "english" : "greek";
  return { q, in: kind };
}

/**
 * Opens the database once, read only, and returns what answers a request's
 * query string (q, kind, page). Every answer is a page: when the database is
 * missing (the log says what to run) or a query fails, it says so.
 */
export async function openSearch(path: string): Promise<SearchRun> {
  if (!existsSync(path)) {
    console.error(`Search is off: ${path} is missing. Run \`make gsb/db\`, then restart.`);
    return async (query) => ({ status: 503, search: { ...parse(query), failed: true } });
  }
  const db = await sqlite.open({
    filename: path,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY,
  });
  // Every lemma the literal layer uses, as the concordance has them, by key.
  const lemmas = new Map<string, string[]>();
  for (const { lemma } of await db.all<{ lemma: string }[]>(
    `SELECT DISTINCT coalesce(o.lemma, w.lemma) AS lemma
     FROM words w
     JOIN books b ON b.id = w.book AND b.testament = 'OT'
     LEFT JOIN translation_words o ON o.ref = w.ref AND o.n = w.n AND o.layer = 'literal' AND o.cont = 0
     WHERE coalesce(o.lemma, w.lemma) IS NOT NULL`
  )) {
    const k = lemmaKey(lemma);
    lemmas.set(k, [...(lemmas.get(k) ?? []), lemma]);
  }

  /** The lemmas a word names: typed accents narrow the choice when one has them exactly. */
  function lemmasOf(t: Term): string[] {
    let found = t.prefix
      ? [...lemmas].filter(([k]) => k.startsWith(t.text)).flatMap(([, ls]) => ls)
      : (lemmas.get(t.text) ?? []);
    if (t.numeral) found = found.filter((l) => l.toUpperCase().endsWith(`(${t.numeral})`));
    const typed = t.typed.replace(/\*$/, "").normalize("NFC").toLowerCase();
    const exact = found.filter((l) => l.toLowerCase() === typed);
    return exact.length ? exact : found;
  }

  return async (query) => {
    const search = parse(query);
    try {
      return await answer(search, param(query.page));
    } catch (e) {
      console.error(`search failed for ${JSON.stringify(query)}:`, e);
      return { status: 500, search: { ...search, failed: true } };
    }
  };

  async function answer(
    search: Search,
    pageParam: string
  ): Promise<{ status: number; search: Search }> {
    const { q, in: kind } = search;
    const ts = terms(q, kind);
    if (!ts.length) return { status: 200, search };

    const empty = { total: 0, books: [], lemmas: [], hits: [], page: 1, pages: 0 };
    let match: string;
    let found: string[][] = [];
    if (kind === "lemma") {
      found = ts.map(lemmasOf);
      const broad = ts.find((t, i) => found[i].length > MAX_LEMMAS);
      if (broad)
        return {
          status: 200,
          search: {
            ...search,
            results: {
              ...empty,
              note: `More than ${MAX_LEMMAS} lemmas start with “${broad.text}”. Type more letters.`,
            },
          },
        };
      // A lemma is indexed as its words ("μήν ii"), so each is a phrase.
      match = found
        .map(
          (ls) =>
            `lemmas : (${ls
              .map((l) =>
                quote(
                  l
                    .split(/[^\p{L}\p{N}]+/u)
                    .filter(Boolean)
                    .join(" ")
                )
              )
              .join(" OR ")})`
        )
        .join(" AND ");
    } else {
      const column = kind === "english" ? "english" : "greek_plain";
      match = ts.map((t) => `${column} : ${quote(t.text)}${t.prefix ? " *" : ""}`).join(" AND ");
    }
    const lemmaLinks = found.flat().map((lemma) => ({ lemma, href: concordanceHref(lemma) }));
    if (found.some((ls) => !ls.length))
      return { status: 200, search: { ...search, results: { ...empty, lemmas: lemmaLinks } } };

    const books = await db.all<{ english: string; count: number }[]>(
      `SELECT b.english, count(*) AS count
       FROM search JOIN verses v ON v.id = search.rowid
       JOIN books b ON b.id = v.book AND b.testament = 'OT'
       WHERE search MATCH ? GROUP BY b.ord ORDER BY b.ord`,
      match
    );
    const total = books.reduce((n, b) => n + b.count, 0);
    const pages = Math.ceil(total / PAGE);
    const page = Math.min(Math.max(1, parseInt(pageParam, 10) || 1), Math.max(pages, 1));
    const rows = await db.all<
      {
        ref: string;
        slug: string;
        book: string;
        chapter: string;
        verse: string;
        swete_ref: string | null;
        english_ref: string | null;
        literal: string | null;
        readable: string | null;
      }[]
    >(
      `SELECT v.ref, b.slug, b.english AS book, CAST(v.chapter AS TEXT) AS chapter, v.verse,
              v.swete_ref, v.english_ref, l.text AS literal, r.text AS readable
       FROM search JOIN verses v ON v.id = search.rowid
       JOIN books b ON b.id = v.book AND b.testament = 'OT'
       LEFT JOIN translation l ON l.ref = v.ref AND l.layer = 'literal'
       LEFT JOIN translation r ON r.ref = v.ref AND r.layer = 'readable' AND r.status = 'reviewed'
       WHERE search MATCH ? ORDER BY v.id LIMIT ? OFFSET ?`,
      match,
      PAGE,
      (page - 1) * PAGE
    );
    // The Greek word by word, to mark the words that matched.
    const words = await db.all<
      {
        ref: string;
        n: number;
        pre: string | null;
        word: string;
        post: string | null;
        lemma: string | null;
      }[]
    >(
      `SELECT w.ref, w.n, w.pre, w.word, w.post, coalesce(o.lemma, w.lemma) AS lemma
       FROM words w
       LEFT JOIN translation_words o ON o.ref = w.ref AND o.n = w.n AND o.layer = 'literal' AND o.cont = 0
       WHERE w.ref IN (SELECT value FROM json_each(?)) ORDER BY w.ref, w.n`,
      JSON.stringify(rows.map((r) => r.ref))
    );
    const wordsOf = new Map<string, typeof words>();
    for (const w of words) wordsOf.set(w.ref, [...(wordsOf.get(w.ref) ?? []), w]);
    const wanted = new Set(found.flat());

    const hits = rows.map((r) => {
      const verseWords = wordsOf.get(r.ref) ?? [];
      const hit = (w: (typeof words)[number]) =>
        kind === "lemma"
          ? wanted.has(w.lemma ?? "")
          : kind === "greek" && ts.some((t) => matches(fold(w.word), t));
      const greek = marked(verseWords.map((w) => [w.pre ?? "", w.word, w.post ?? "", hit(w)]));
      const englishHit = (word: string) =>
        kind === "english" &&
        word
          .toLowerCase()
          .split(/[^\p{L}\p{N}]+/u)
          .some((part) => ts.some((t) => matches(part, t)));
      let english = r.literal === null ? null : marked(englishTokens(r.literal, englishHit));
      // An English match only in the readable layer: show that layer.
      if (english && english.length === 1 && r.readable) {
        const readable = marked(englishTokens(plainText(r.readable), englishHit));
        if (readable.length > 1) english = readable;
      }
      const { anchor, numbers } = verseNumbers(r.slug, r.ref, r.swete_ref, r.english_ref);
      return {
        ref: r.ref,
        words: verseWords.filter(hit).map((w) => w.n),
        href: `${studyHref(r.slug, r.chapter)}#${anchor}`,
        label: `${r.book} ${r.chapter}:${r.verse}${numbers?.english ? ` (English ${numbers.english})` : ""}`,
        greek,
        english,
      };
    });
    return {
      status: 200,
      search: { ...search, results: { total, books, lemmas: lemmaLinks, hits, page, pages } },
    };
  }
}
