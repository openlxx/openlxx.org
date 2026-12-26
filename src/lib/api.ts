// The public read API (#132, part of #131): JSON over build/gsb/gsb.sqlite,
// read only and anonymous. The response shapes are documented in README.md
// ("The API"). Every answer is one book list, one chapter (or a verse range
// of it) or one lemma with a page of its verses, so no request holds more
// than a chapter's rows or one lemma's words.
import express from "express";
import { existsSync } from "node:fs";
import * as sqlite from "sqlite";
import sqlite3 from "sqlite3";
import { OPENAPI } from "./openapi.js";
import { GSB_DB, type SearchRun } from "./site.js";

/** Verse refs per page of a lemma's verses. */
export const LEMMA_PAGE = 500;

/** How long a client may keep an answer: the data changes only with a deploy. */
const CACHE = "public, max-age=300";

const LICENSE = "CC0-1.0";

export interface ApiBook {
  readonly id: string;
  readonly slug: string;
  readonly english: string;
  readonly greek: string;
  readonly deuterocanonical: boolean;
  readonly comparison: boolean;
  readonly chapters: readonly { readonly chapter: string; readonly verses: number }[];
}

export interface ApiWord {
  /** `<ref>#<n>`: "gen.1.1#2". */
  readonly id: string;
  readonly n: number;
  readonly word: string;
  readonly pre: string | null;
  readonly post: string | null;
  readonly lemma: string | null;
  /** Robinson parsing code: "N-DSF". */
  readonly morph: string | null;
  /** The concordance sense the literal layer used (glosses.sense). */
  readonly sense: string | null;
}

export interface ApiVerse {
  readonly ref: string;
  readonly verse: string;
  /** Swete's own chapter:verse where it differs from the ref ("3:1"). */
  readonly swete: string | null;
  /** The English Bible number, "psalm.23.1"; null where English has none. */
  readonly english: string | null;
  /** Our text; "" where it does not have the verse (#452). */
  readonly greek: string;
  readonly words: readonly ApiWord[];
  /** Where our text is not Swete's: a word of his left out or corrected, or one put in (swete null), and why. */
  readonly departures: readonly {
    readonly n: number;
    readonly status: string;
    readonly swete: string | null;
    readonly rule: string | null;
    readonly witness: string | null;
  }[];
  /** The literal layer, with each segment's Greek word numbers. */
  readonly literal: {
    readonly text: string;
    readonly segments: readonly { readonly text: string; readonly words: readonly number[] }[];
  } | null;
  /** The readable English, only where the council has approved it (as on /read/). */
  readonly readable: string | null;
}

/** What the API reads of a search's answer (web/src/page.ts Search). */
interface Search {
  q: string;
  in: string;
  failed?: boolean;
  results?: {
    total: number;
    books: { english: string; count: number }[];
    lemmas: { lemma: string }[];
    hits: {
      ref: string;
      label: string;
      href: string;
      words: number[];
      greek: string[];
      english: string[] | null;
    }[];
    page: number;
    pages: number;
    note?: string;
  };
}

const KINDS = ["greek", "lemma", "english"];

interface BookRow {
  id: string;
  slug: string;
  english: string;
  greek: string;
  deuterocanonical: number;
  role: string;
}

/** The first value of a query-string parameter, or "". */
const param = (v: unknown): string =>
  typeof v === "string" ? v : Array.isArray(v) ? param(v[0]) : "";

/**
 * The positions FROM..TO (inclusive) in LABELS of a verse range: "3", "3-5",
 * or a label that is itself a range ("4-5"). Null when a verse is not there.
 */
export function verseRange(labels: readonly string[], range: string): [number, number] | null {
  const exact = labels.indexOf(range);
  if (exact >= 0) return [exact, exact];
  const [from, to, ...rest] = range.split("-");
  if (!from || !to || rest.length) return null;
  const [i, j] = [labels.indexOf(from), labels.indexOf(to)];
  return i >= 0 && j >= i ? [i, j] : null;
}

/** An answer of the API: its HTTP status and its JSON body, `{ error }` when it failed. */
export interface ApiAnswer {
  readonly status: number;
  readonly body: Readonly<Record<string, unknown>>;
}

/** The API's answers, for its routes and the MCP endpoint (src/lib/mcp.ts). */
export interface Api {
  readonly index: () => Promise<ApiAnswer>;
  readonly books: () => Promise<ApiAnswer>;
  /** A chapter, or with VERSES a verse or a range of it ("3", "2-4"). */
  readonly passage: (book: string, chapter: string, verses?: string) => Promise<ApiAnswer>;
  readonly lemma: (lemma: string, page?: number) => Promise<ApiAnswer>;
  /** Only with the /search/ page's search. */
  readonly search?: (q: string, kind?: string, page?: number) => Promise<ApiAnswer>;
}

const failed = (status: number, error: string): ApiAnswer => ({ status, body: { error } });

/**
 * Opens the database once, read only, and returns the API's answers; with
 * SEARCH (the /search/ page's, web/search.ts) its search too. Without the
 * database every answer is a 503 that says how to build it.
 */
export async function openApi(path = GSB_DB, search?: SearchRun): Promise<Api> {
  if (!existsSync(path)) {
    console.error(`The API is off: ${path} is missing. Run \`make gsb/db\`, then restart.`);
    const off = () =>
      Promise.resolve(failed(503, "The database is not built yet; the API is back once it is."));
    return { index: off, books: off, passage: off, lemma: off, search: off };
  }
  const db = await sqlite.open({
    filename: path,
    driver: sqlite3.Database,
    mode: sqlite3.OPEN_READONLY,
  });
  const meta = Object.fromEntries(
    (
      await db.all<{ key: string; value: string }[]>(
        "SELECT key, value FROM meta WHERE key IN ('name', 'updated', 'license_statement')"
      )
    ).map((r) => [r.key, r.value])
  );
  const books = await readBooks(db);
  const bookOf = new Map(
    books.flatMap(
      (b) =>
        [
          [b.slug, b],
          [b.id, b],
        ] as const
    )
  );

  /** BODY with the license and the database's date beside it. */
  const ok = (body: object): ApiAnswer => ({
    status: 200,
    body: { license: LICENSE, updated: meta.updated, ...body },
  });

  /** Runs a query, answering a failed one with a 500. */
  const safe =
    <A extends unknown[]>(what: string, query: (...args: A) => Promise<ApiAnswer>) =>
    async (...args: A): Promise<ApiAnswer> => {
      try {
        return await query(...args);
      } catch (error) {
        console.error(`API ${what} ${JSON.stringify(args)} failed:`, error);
        return failed(500, "The query failed; try again later.");
      }
    };

  return {
    index: () =>
      Promise.resolve(
        ok({
          name: meta.name,
          statement: meta.license_statement,
          routes: {
            books: "/api/v1/books",
            chapter: "/api/v1/books/{book}/{chapter}",
            verses: "/api/v1/books/{book}/{chapter}/{verse or from-to}",
            lemma: "/api/v1/lemmas/{lemma}?page={n}",
            search: "/api/v1/search?q={query}&kind={greek|lemma|english}&page={n}",
            openapi: "/api/v1/openapi.json",
          },
          docs: "https://github.com/openlxx/openlxx.org#the-api",
        })
      ),

    books: () => Promise.resolve(ok({ books })),

    passage: safe("passage", async (bookName: string, chapter: string, range?: string) => {
      const book = bookOf.get(bookName);
      if (!book?.chapters.some((c) => c.chapter === chapter))
        return failed(404, "No such chapter: see /api/v1/books for the books and chapters.");
      const verses = await readChapter(db, book.id, chapter);
      const at = range
        ? verseRange(
            verses.map((v) => v.verse),
            range
          )
        : [0, verses.length - 1];
      if (!at) return failed(404, `No such verse or range in ${book.english} ${chapter}.`);
      const { id, slug, english, greek } = book;
      return ok({
        book: { id, slug, english, greek },
        chapter,
        verses: verses.slice(at[0], at[1] + 1),
      });
    }),

    lemma: safe("lemma", async (name: string, page = 1) => {
      const lemma = name.normalize("NFC");
      const entry = await readLemma(db, lemma, page);
      return entry ? ok(entry) : failed(404, `No lemma ${lemma}; /search/?kind=lemma finds one.`);
    }),

    search:
      search &&
      safe("search", async (query: string, kind = "", page = 1) => {
        const q = query.trim();
        if (kind && !KINDS.includes(kind))
          return failed(400, "kind is greek, lemma or english; leave it out to guess.");
        const { status, search: found } = await search({ q, kind, page: String(page) });
        const { q: asked, in: as, failed: broke, results: r } = found as Search;
        if (broke) return failed(status, "The search failed; try again later.");
        if (!r)
          return failed(400, "Give q some letters or digits: /api/v1/search?q=κῆτος&kind=lemma.");
        return ok({
          q: asked,
          kind: as,
          total: r.total,
          page: r.page,
          pages: r.pages,
          ...(r.note && { note: r.note }),
          books: r.books,
          lemmas: r.lemmas.map((l) => l.lemma),
          hits: r.hits.map(({ ref, label, href, words, greek, english }) => ({
            ref,
            label,
            href,
            words,
            greek,
            english,
          })),
        });
      }),
  };
}

/** The /api/v1 routes over API, open to any origin; the answers are cached for five minutes. */
export function apiRouter(api: Api): express.Router {
  const send = (res: express.Response, { status, body }: ApiAnswer) =>
    status === 200 ? res.set("Cache-Control", CACHE).json(body) : res.status(status).json(body);
  const page = (req: express.Request) => parseInt(param(req.query.page), 10) || 1;
  const router = express
    .Router()
    .use((_req, res, next) => {
      res.set("Access-Control-Allow-Origin", "*");
      next();
    })
    .get("/openapi.json", (_req, res) => res.set("Cache-Control", CACHE).json(OPENAPI))
    .get("/", async (_req, res) => send(res, await api.index()))
    .get("/books", async (_req, res) => send(res, await api.books()))
    .get(["/books/:book/:chapter", "/books/:book/:chapter/:verses"], async (req, res) =>
      send(
        res,
        await api.passage(
          String(req.params.book),
          String(req.params.chapter),
          req.params.verses === undefined ? undefined : String(req.params.verses)
        )
      )
    )
    .get("/lemmas/:lemma", async (req, res) =>
      send(res, await api.lemma(String(req.params.lemma), page(req)))
    );
  const { search } = api;
  if (search)
    router.get("/search", async (req, res) =>
      send(res, await search(param(req.query.q), param(req.query.kind), page(req)))
    );
  return router.use((_req, res) =>
    send(res, failed(404, "No such route: see /api/v1/ for the routes."))
  );
}

/** The /api/v1 routes over the database at PATH (openApi). */
export const loadApi = async (path = GSB_DB, search?: SearchRun): Promise<express.Router> =>
  apiRouter(await openApi(path, search));

/** The Old Testament's books in order, with each chapter's verse count. */
async function readBooks(db: sqlite.Database): Promise<ApiBook[]> {
  const rows = await db.all<BookRow[]>(
    `SELECT id, slug, english, greek, deuterocanonical, role FROM books
     WHERE testament = 'OT' ORDER BY ord`
  );
  const chapters = await db.all<{ book: string; chapter: string; verses: number }[]>(
    `SELECT book, CAST(chapter AS TEXT) AS chapter, count(*) AS verses FROM verses
     WHERE book IN (SELECT id FROM books WHERE testament = 'OT')
     GROUP BY book, chapter ORDER BY min(id)`
  );
  return rows.map((b) => ({
    id: b.id,
    slug: b.slug,
    english: b.english,
    greek: b.greek,
    deuterocanonical: b.deuterocanonical === 1,
    comparison: b.role === "comparison",
    chapters: chapters
      .filter((c) => c.book === b.id)
      .map(({ chapter, verses }) => ({ chapter, verses })),
  }));
}

/** A chapter's verses in printed order, word by word. */
async function readChapter(
  db: sqlite.Database,
  book: string,
  chapter: string
): Promise<ApiVerse[]> {
  const verses = await db.all<
    {
      ref: string;
      verse: string;
      swete_ref: string | null;
      english_ref: string | null;
      greek: string;
      literal: string | null;
      readable: string | null;
    }[]
  >(
    `SELECT v.ref, v.verse, v.swete_ref, v.english_ref, v.greek, l.text AS literal, r.text AS readable
     FROM verses v
     LEFT JOIN translation l ON l.ref = v.ref AND l.layer = 'literal'
     LEFT JOIN translation r ON r.ref = v.ref AND r.layer = 'readable' AND r.status = 'reviewed'
     WHERE v.book = ? AND v.chapter = ? ORDER BY v.id`,
    book,
    Number(chapter)
  );
  const refs = JSON.stringify(verses.map((v) => v.ref));
  const words = await db.all<(Omit<ApiWord, "id"> & { ref: string })[]>(
    `SELECT w.ref, w.n, w.word, w.pre, w.post, coalesce(o.lemma, w.lemma) AS lemma, w.morph, o.sense
     FROM words w
     LEFT JOIN translation_words o ON o.ref = w.ref AND o.n = w.n AND o.layer = 'literal' AND o.cont = 0
     WHERE w.ref IN (SELECT value FROM json_each(?)) ORDER BY w.ref, w.n`,
    refs
  );
  const segments = await db.all<{ ref: string; text: string; ns: string | null }[]>(
    `SELECT s.ref, s.text,
            (SELECT group_concat(t.n, ' ') FROM translation_words t
              WHERE t.ref = s.ref AND t.layer = s.layer AND t.seg = s.seg) AS ns
     FROM translation_segments s
     WHERE s.layer = 'literal' AND s.ref IN (SELECT value FROM json_each(?)) ORDER BY s.ref, s.seg`,
    refs
  );
  const departures = await db.all<(ApiVerse["departures"][number] & { ref: string })[]>(
    `SELECT ref, n, status, swete, rule, witness FROM text_departures
     WHERE ref IN (SELECT value FROM json_each(?)) ORDER BY ref, n`,
    refs
  );
  return verses.map((v) => ({
    ref: v.ref,
    verse: v.verse,
    swete: v.swete_ref,
    english: v.english_ref,
    greek: v.greek,
    words: words
      .filter((w) => w.ref === v.ref)
      .map(({ ref, ...w }) => ({ id: `${ref}#${w.n}`, ...w })),
    departures: departures
      .filter((d) => d.ref === v.ref)
      .map(({ n, status, swete, rule, witness }) => ({ n, status, swete, rule, witness })),
    literal:
      v.literal === null
        ? null
        : {
            text: v.literal,
            segments: segments
              .filter((s) => s.ref === v.ref)
              .map((s) => ({ text: s.text, words: s.ns ? s.ns.split(" ").map(Number) : [] })),
          },
    readable: v.readable,
  }));
}

/**
 * LEMMA's concordance entry: its senses, its forms with their counts and
 * page PAGE of the verses it is in. The full-text index finds the verses, so
 * only they are read; null when the lemma has no senses and no uses.
 */
async function readLemma(db: sqlite.Database, lemma: string, page: number) {
  const senses = await db.all<{ sense: string; gloss: string; why: string }[]>(
    "SELECT sense, gloss, why FROM glosses WHERE lemma = ? ORDER BY ord",
    lemma
  );
  // A lemma is indexed as its words ("μήν ii"): one quoted phrase, so nothing is FTS5 syntax.
  // ponytail: every use is read to count the forms; καί (58,000 uses) takes ~0.7 s off the
  // event loop. A lemma_forms table built by `make gsb/db` would make it instant.
  const phrase = lemma
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .join(" ");
  const uses = phrase
    ? await db.all<{ ref: string; word: string }[]>(
        `WITH hit AS (SELECT v.id, v.ref FROM search JOIN verses v ON v.id = search.rowid
                      JOIN books b ON b.id = v.book AND b.testament = 'OT'
                      WHERE search MATCH ?)
         SELECT hit.ref, w.word FROM hit
         JOIN words w ON w.ref = hit.ref
         LEFT JOIN translation_words o ON o.ref = w.ref AND o.n = w.n AND o.layer = 'literal' AND o.cont = 0
         WHERE coalesce(o.lemma, w.lemma) = ? ORDER BY hit.id, w.n`,
        `lemmas : "${phrase.replace(/"/g, '""')}"`,
        lemma
      )
    : [];
  if (!senses.length && !uses.length) return null;
  const forms = new Map<string, number>();
  for (const u of uses) forms.set(u.word, (forms.get(u.word) ?? 0) + 1);
  const refs = [...new Set(uses.map((u) => u.ref))];
  const pages = Math.ceil(refs.length / LEMMA_PAGE);
  const at = Math.min(Math.max(1, page), Math.max(pages, 1));
  return {
    lemma,
    senses,
    uses: uses.length,
    forms: [...forms]
      .map(([form, n]) => ({ form, uses: n }))
      .sort((a, b) => b.uses - a.uses || (a.form < b.form ? -1 : 1)),
    verses: {
      total: refs.length,
      page: at,
      pages,
      refs: refs.slice((at - 1) * LEMMA_PAGE, at * LEMMA_PAGE),
    },
  };
}
