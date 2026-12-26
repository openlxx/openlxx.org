import express from "express";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { viewer } from "../council/accounts.js";
import { LAYERS, type Layer } from "../council/anchors.js";
import { approve, forceAccept, MAX_REASON, readCache } from "../council/approvals.js";
import { markRead } from "../council/attention.js";
import { exportedText } from "../council/export.js";
import { listAttention } from "../council/queries/attention_sql.js";
import {
  listAccepted,
  listActiveMembers,
  listApprovals,
  withdraw,
} from "../council/queries/approvals_sql.js";
import { countActiveMembers, countProgress } from "../council/queries/review_sql.js";
import { listComments, listThreads } from "../council/queries/threads_sql.js";
import { listAlignment, listRenderings, listVersions } from "../council/queries/versions_sql.js";
import { phrases, precedents, suggestVerse } from "../council/suggestions.js";
import {
  anthropicModel,
  NOT_CONFIGURED,
  suggest,
  SuggestError,
  suggestionLimiter,
} from "../council/ai-suggest.js";
import {
  type Aligned,
  alignedSegments,
  alignmentProblem,
  carryOver,
  type Group,
  onWords,
} from "../council/alignment.js";
import { readableWords } from "../council/anchors.js";
import {
  cleanVersion,
  draftAlignment,
  extent,
  saveVersion,
  versionAlignment,
  versionProblem,
} from "../council/versions.js";
import type Dependencies from "./dependencies.js";
import type Request from "./rest/request.js";

/** Where `npm run build:web` writes the prerendered site. */
export const WEB_DIR = join(import.meta.dirname, "..", "..", "build", "web");

/** The server bundle Vite builds from web/src/entry-server.tsx, with the page template. */
export const SSR_DIR = join(import.meta.dirname, "..", "..", "build", "web-ssr");

/** The Greek Source Bible database `make gsb/db` builds. */
export const GSB_DB = join(import.meta.dirname, "..", "..", "build", "gsb", "gsb.sqlite");

/** The word and lemma audio, committed in data/audio/word/ (see data/audio/README.md). */
export const AUDIO_DIR = join(import.meta.dirname, "..", "..", "data", "audio", "word");

/**
 * Serves the word audio straight from the repository at /audio/word/ (web/src/page.ts
 * AUDIO), so the 40,000 files are never copied into the build. A file keeps its name
 * when `make gsb/audio` remakes it, so it is cached for a day, not for good.
 */
export function audioHandler(dir: string = AUDIO_DIR): express.RequestHandler {
  return express.static(dir, { index: false, maxAge: "1d" });
}

/**
 * Serves the built site: hashed assets are cached for a year, pages are
 * revalidated on every visit so a deploy shows at once.
 */
export function siteHandler(dir: string = WEB_DIR): express.RequestHandler {
  return express.static(dir, {
    index: "index.html",
    setHeaders(res, path) {
      res.setHeader(
        "Cache-Control",
        path.includes(`${join(dir, "assets")}`) ? "public, max-age=31536000, immutable" : "no-cache"
      );
    },
  });
}

/**
 * A /read/ or /study/ chapter page as prerendered (web/src/page.ts Chapter
 * and StudyChapter), as much of it as the server changes.
 */
interface ChapterPage {
  readonly kind: "chapter" | "study";
  readonly chapter: {
    readonly items: readonly {
      readonly kind: string;
      readonly ref?: string;
      readonly readable?: string | null;
      readonly draft?: boolean;
      readonly readableSegments?: unknown;
    }[];
  };
}

/** The page data a prerendered page embeds for hydration (web/src/entry-server.tsx pageHtml). */
const EMBEDDED = /<script>window\.__PAGE__ = (.*);<\/script>/;

/** How long /read/ and /study/ serve the prerendered pages after the council database fails, before asking it again. */
const RETRY_MS = 60_000;

/**
 * GET /read/<slug>/<chapter>/ (#123) and /study/<slug>/<chapter>/ (#161): a
 * chapter with accepted verses is rendered with each one's accepted text as
 * its readable English, from the prerendered page's own data (a study page's
 * chapter.json), so the rest is what it shows today. Any other
 * chapter, one whose prerendered page already shows every accepted text as
 * reviewed (its book exported, #126), and every chapter while the council
 * database is down, falls through to the prerendered file. Looked up once per chapter (readCache),
 * until an acceptance drops it (src/council/approvals.ts).
 */
export function readHandler(
  render: (page: ChapterPage) => string,
  dir: string = WEB_DIR
): express.RequestHandler {
  return async (req, res, next) => {
    const key = req.path;
    const entry =
      readCache.get(key) ?? lookUp(key, (req as Request<Dependencies>).deps.council, dir, render);
    const html = await entry?.html;
    if (html) res.set("Cache-Control", "no-cache").type("html").send(html);
    else next();
  };
}

/** Starts looking up the chapter at KEY and caches it; null when there is no prerendered chapter there. */
function lookUp(
  key: string,
  council: Dependencies["council"],
  dir: string,
  render: (page: ChapterPage) => string
) {
  const file = join(dir, key, "index.html");
  const json = key.endsWith("/") && existsSync(file) && EMBEDDED.exec(readFileSync(file, "utf8"));
  const embedded = json ? (JSON.parse(json[1]!) as ChapterPage | { fetch: string } | null) : null;
  // A study page fetches its data (web/prerender.ts): read it from beside the page.
  const page =
    embedded && "fetch" in embedded
      ? existsSync(join(dir, embedded.fetch))
        ? (JSON.parse(readFileSync(join(dir, embedded.fetch), "utf8")) as ChapterPage)
        : null
      : embedded;
  if (page?.kind !== "chapter" && page?.kind !== "study") return null;
  const refs = new Set(page.chapter.items.flatMap((i) => (i.ref ? [i.ref] : [])));
  const accepted = async () => {
    const rows = await listAccepted(council, { refs: [...refs] });
    if (!rows.length) return null;
    const versions = await listVersions(council, { refs: rows.map((r) => r.ref) });
    const groups = await listAlignment(council, { refs: rows.map((r) => r.ref) });
    // The council's alignment of each aligned accepted version (#203): /study/ highlights it.
    const aligned = new Map(
      rows.flatMap((a) => {
        const v = versions.find((x) => x.ref === a.ref && x.number === a.number);
        const own = groups.filter((g) => g.ref === a.ref && g.number === a.number);
        return v?.aligned && own.length
          ? [
              [
                a.ref,
                alignedSegments({ text: v.text, groups: own }).map((s) => ({
                  text: s.text,
                  ns: s.ns,
                })),
              ] as const,
            ]
          : [];
      })
    );
    const text = new Map(
      rows.map((a) => [a.ref, versions.find((v) => v.ref === a.ref && v.number === a.number)!.text])
    );
    // Compared as the export writes it (#299): a footnote widened to whole words.
    const exported = page.chapter.items.every(
      (i) =>
        !i.ref ||
        !text.has(i.ref) ||
        (i.readable === exportedText(text.get(i.ref)!) && i.draft === false)
    );
    if (exported) return null;
    return render({
      ...page,
      chapter: {
        ...page.chapter,
        // Aligned to the Greek words by the council's alignment (#203); one
        // accepted before alignments is not, until exported.
        items: page.chapter.items.map((i) =>
          i.ref && text.has(i.ref)
            ? {
                ...i,
                readable: text.get(i.ref),
                draft: false,
                readableSegments: aligned.get(i.ref),
              }
            : i
        ),
      },
    });
  };
  const html: Promise<string | null> = accepted().catch((error: Error) => {
    console.error(`The server serves the prerendered ${key}: ${error.message}`);
    setTimeout(() => readCache.get(key)?.html === html && readCache.delete(key), RETRY_MS).unref();
    return null;
  });
  const entry = { refs, html };
  readCache.set(key, entry);
  return entry;
}

/**
 * Loads the server bundle for readHandler: pages render as prerendered,
 * embedding their data to hydrate (a study page's too, as its chapter.json is
 * the prerendered text).
 */
export async function loadRead(ssrDir = SSR_DIR, dir = WEB_DIR): Promise<express.RequestHandler> {
  const { ssr, template } = await loadSsr(ssrDir);
  return readHandler((page) => ssr.pageHtml(template, page, page), dir);
}

/** A search's query string answered as data (web/search.ts SearchRun), for the page and the API. */
export type SearchRun = (
  query: Record<string, unknown>
) => Promise<{ status: number; search: unknown }>;

/** Answers a search's query string with the HTTP status and the page. */
export type SearchAnswer = (
  query: Record<string, unknown>
) => Promise<{ status: number; html: string }>;

/** Who is signed in to the council (web/src/page.ts Viewer); null when signed out. */
export interface Viewer {
  readonly name: string;
  readonly admin: boolean;
  readonly attention?: number;
}

/** Renders a page the server answers (web/src/page.ts Page) as a whole document. */
export type RenderPage = (
  page: { readonly kind: string; readonly [field: string]: unknown },
  viewer?: Viewer | null
) => string;

interface Ssr {
  pageHtml: (template: string, page: unknown, embed: unknown, viewer?: Viewer | null) => string;
  openSearch: (path: string) => Promise<SearchRun>;
  openReview: (path: string, audio: string) => Promise<Omit<ReviewPages, "render">>;
  openVerseLinks: (path: string) => Promise<VerseLink>;
}

/** A verse by its ref, for Needs attention (web/review.ts); null when its book is unknown. */
export type VerseLink = (ref: string) => { title: string; href: string } | null;

/** The server bundle and its page template; nothing rendered by the server hydrates. */
async function loadSsr(
  ssrDir: string
): Promise<{ ssr: Ssr; render: RenderPage; template: string }> {
  const entry = join(ssrDir, "entry-server.js");
  if (!existsSync(entry)) throw new Error(`${entry} is missing: run \`npm run build\` first.`);
  const ssr = (await import(pathToFileURL(entry).href)) as Ssr;
  const template = readFileSync(join(ssrDir, "index.html"), "utf8");
  return { ssr, template, render: (page, viewer) => ssr.pageHtml(template, page, null, viewer) };
}

/** The council's pages (src/council/accounts.ts), rendered with the site's components. */
export async function loadPages(ssrDir = SSR_DIR): Promise<RenderPage> {
  return (await loadSsr(ssrDir)).render;
}

/**
 * The search page's answers (web/search.ts), rendered with the same React
 * components as the prerendered pages. The database is opened once, here.
 */
export async function loadSearch(
  ssrDir = SSR_DIR,
  db = GSB_DB
): Promise<{ answer: SearchAnswer; run: SearchRun }> {
  const { ssr, render } = await loadSsr(ssrDir);
  const run = await ssr.openSearch(db);
  return {
    run,
    answer: async (query) => {
      const { status, search } = await run(query);
      return { status, html: render({ kind: "search", search }) };
    },
  };
}

/** GET /search/: a plain form the server answers, so it works without JavaScript. */
export function searchHandler(answer: SearchAnswer): express.RequestHandler {
  return async (req, res) => {
    const { status, html } = await answer(req.query);
    res.status(status).set("Cache-Control", "no-cache").type("html").send(html);
  };
}

/** A review page's chapter, as much of it as the server looks at (StudyChapter in web/src/page.ts). */
interface ReviewChapter {
  items: ReviewItem[];
  /** The chapter's title ("Genesis 1"), and its lemmas and parsings, for AI suggestions (#260). */
  title?: string;
  lemmas?: Record<string, { senses: { sense: string; gloss: string }[] }>;
  parses?: Record<string, string>;
}

/** A verse of a review page's chapter: its words and literal segments anchor threads (#120). */
export interface ReviewItem {
  verse?: string;
  /** Its id on the chapter's page ("genesis-1-1"). */
  anchor?: string;
  ref?: string;
  words?: { n: number; word: string; lemma?: string; tag?: string; sense?: string }[];
  segments?: { text: string; ns: number[] }[];
  /** The published readable English (exported, or a draft). */
  readable?: string | null;
}

/** The review pages' chapters (web/review.ts) and how a page is rendered. */
export interface ReviewPages {
  /** A chapter by its book's slug and its label ("31", "a"); null when there is none. */
  chapter: (slug: string, label: string) => Promise<ReviewChapter | null>;
  /** Every book's chapters with their verse counts, for the progress pages (#122). */
  books: ReviewBook[];
  render: RenderPage;
  /** A verse by its ref, for the next verse that needs the member. */
  verse?: VerseLink;
  /** The chapter's and the verse's notes, for AI suggestions (#260). */
  notes?: (ref: string) => Promise<string[]>;
}

/** A book's chapters (web/review.ts ReviewBook): id is the ref's book ('gen'), labels as in the ref. */
export interface ReviewBook {
  slug: string;
  english: string;
  id: string;
  chapters: { label: string; verses: number }[];
}

/** Opens the database once, read only, for the review pages. */
export async function loadReview(
  ssrDir = SSR_DIR,
  db = GSB_DB
): Promise<ReviewPages & { verse: VerseLink }> {
  const { ssr, render } = await loadSsr(ssrDir);
  return {
    ...(await ssr.openReview(db, AUDIO_DIR)),
    verse: await ssr.openVerseLinks(db),
    render,
  };
}

/** What a verse page shows of its versions (web/src/page.ts VersionView). */
type VersionView = Readonly<Record<string, unknown>>;

/** What a verse page's address asks for. */
function askedFor(query: express.Request["query"]): VersionView {
  const n = (key: string) => {
    const value = Number(query[key]);
    return Number.isInteger(value) && value >= 0 ? value : undefined;
  };
  const [open, from, to, saved, unchanged] = [
    n("v"),
    n("from"),
    n("to"),
    n("saved"),
    n("unchanged"),
  ];
  return {
    ...(open && { open }),
    ...(from && to && { compare: [from, to] as [number, number] }),
    ...(saved && { saved: { number: saved, base: n("base") ?? 0 } }),
    ...(unchanged && { unchanged }),
    // The layer a new thread is to be on (#120), picked before its words.
    ...(LAYERS.includes(query.layer as Layer) && { layer: query.layer }),
  };
}

/**
 * Review pages: the text from gsb.sqlite and the council's state from
 * Postgres, rendered on each request with the signed-in member in the header.
 * An unknown address falls through to the 404; a council database that is
 * down reaches councilUnavailableHandler (503).
 */
export function reviewRoute(
  { chapter: find, render, verse: link }: ReviewPages,
  answer: (
    req: express.Request,
    res: express.Response,
    show: (view: VersionView, status?: number) => Promise<void>,
    ref: string | undefined,
    item: ReviewItem | undefined
  ) => Promise<void>
): express.RequestHandler {
  return async (req, res, next) => {
    const { book, chapter: label, verse } = req.params as Record<string, string | undefined>;
    const chapter = await find(book!, label!);
    const one = chapter?.items.find((i) => i.verse !== undefined && i.verse === verse);
    if (!chapter || (verse !== undefined && !one)) {
      next();
      return;
    }
    const { council } = (req as Request<Dependencies>).deps;
    const show = async (view: VersionView, status = 200) => {
      const refs = (one ? [one] : chapter.items).flatMap((i) => (i.ref ? [i.ref] : []));
      const { member, csrf } = res.locals;
      // One after another: council may be a single client (#180).
      const count = await countActiveMembers(council);
      const rows = await listVersions(council, { refs });
      // The groups only on a verse's page, where the alignment is shown (#200).
      const groups = one?.ref ? await listAlignment(council, { refs }) : [];
      const threads = await listThreads(council, { refs });
      const comments = one?.ref ? await listComments(council, { ref: one.ref }) : [];
      const approvals = await listApprovals(council, { refs });
      const accepted = await listAccepted(council, { refs });
      const roster = verse === undefined ? [] : await listActiveMembers(council);
      const waiting =
        one?.ref && member && link ? await listAttention(council, { userId: member.id }) : [];
      const next = one?.ref && nextNeed(waiting, chapter.items, one.ref);
      const nextLink = next && link?.(next);
      // On a verse's page, how the council rendered its Greek before (#201).
      const found =
        one?.ref && one.words?.length ? await renderings(council, one, link) : undefined;
      res
        .status(status)
        .set("Cache-Control", "no-cache")
        .type("html")
        .send(
          render(
            {
              kind: "review",
              review: {
                chapter,
                verse,
                council: {
                  members: count?.members ?? 0,
                  versions: rows.reduce<Record<string, unknown[]>>(
                    (all, { ref, number, text, author, createdAt, aligned, fromAi }) => ({
                      ...all,
                      [ref]: [
                        ...(all[ref] ?? []),
                        {
                          number,
                          text,
                          author,
                          at: createdAt.toISOString(),
                          aligned,
                          ...(fromAi && { fromAi }),
                          ...(one?.ref && {
                            groups: onWords(
                              groups.filter((g) => g.ref === ref && g.number === number),
                              (one.words ?? []).map((w) => w.n)
                            ).map((g) => ({ greek: g.greek, readable: g.readable })),
                          }),
                        },
                      ],
                    }),
                    {}
                  ),
                  threads: threads.reduce<Record<string, unknown[]>>(
                    (all, t) => ({
                      ...all,
                      [t.ref]: [
                        ...(all[t.ref] ?? []),
                        {
                          id: t.id,
                          layer: t.layer,
                          ...(t.first !== null && { first: t.first, last: t.last }),
                          ...(t.version !== null && { version: t.version }),
                          quote: t.quote,
                          by: t.creator,
                          at: t.createdAt.toISOString(),
                          ...(t.resolvedAt && {
                            resolved: { by: t.resolver, at: t.resolvedAt.toISOString() },
                          }),
                          comments: comments
                            .filter((c) => c.thread === t.id)
                            .map((c) => ({
                              author: c.author,
                              body: c.body,
                              at: c.createdAt.toISOString(),
                            })),
                        },
                      ],
                    }),
                    {}
                  ),
                  approvals: approvals.reduce<Record<string, unknown[]>>(
                    (all, { ref, number, member: name }) => ({
                      ...all,
                      [ref]: [...(all[ref] ?? []), { member: name, number }],
                    }),
                    {}
                  ),
                  accepted: Object.fromEntries(
                    accepted.map((a) => [
                      a.ref,
                      {
                        number: a.number,
                        forced: a.forcedBy ? { by: a.forcedBy, reason: a.reason } : null,
                        at: a.createdAt.toISOString(),
                      },
                    ])
                  ),
                  ...(member &&
                    csrf && {
                      csrf,
                      you: { name: member.name, admin: member.role === "admin" },
                      // Whether the server can ask a model for a suggestion (#260).
                      ai: !!modelOf((req as Request<Dependencies>).deps),
                    }),
                  ...(verse !== undefined && { view, roster: roster.map((r) => r.displayName) }),
                  ...(nextLink && { next: nextLink }),
                  ...(found && { precedents: found }),
                  ...(found && { suggestion: suggestVerse(found, one?.segments ?? []) }),
                },
              },
            },
            viewer(res.locals)
          )
        );
    };
    await answer(req, res, show, one?.ref, one);
  };
}

/** How the council rendered ITEM's Greek words and phrases in other accepted verses (#201). */
async function renderings(council: Dependencies["council"], item: ReviewItem, link?: VerseLink) {
  const words = item.words ?? [];
  const keys = [...new Set(phrases(words).map((p) => p.key))];
  const rows = await listRenderings(council, { keys, ref: item.ref! });
  return precedents(words, rows, (ref) => ({ ref, ...(link?.(ref) ?? { title: ref, href: "" }) }));
}

/**
 * The next verse that needs the member after CURRENT (#166), from what Needs
 * attention lists: the next one in the chapter, else the chapter's first, else
 * any other.
 */
export function nextNeed(
  waiting: readonly { ref: string }[],
  items: readonly ReviewItem[],
  current: string
): string | undefined {
  const refs = new Set(waiting.map((w) => w.ref).filter((r) => r !== current));
  const order = items.flatMap((i) => (i.ref ? [i.ref] : []));
  const after = order.slice(order.indexOf(current) + 1);
  return after.find((r) => refs.has(r)) ?? order.find((r) => refs.has(r)) ?? [...refs][0];
}

/**
 * GET /review/ and /review/<slug>/ (#122): the council's progress by book, or
 * by the book's chapters. One query counts every chapter the council has
 * touched; the verse totals come from gsb.sqlite.
 */
export const progressHandler =
  ({ books, render }: ReviewPages): express.RequestHandler =>
  async (req, res, next) => {
    const slug = (req.params as Record<string, string | undefined>).book;
    const book = books.find((b) => b.slug === slug);
    if (slug !== undefined && !book) {
      next();
      return;
    }
    const counts = new Map(
      (await countProgress((req as Request<Dependencies>).deps.council)).map((c) => [c.chapter, c])
    );
    const tally = (b: ReviewBook, chapters: ReviewBook["chapters"]) =>
      chapters.reduce(
        (t, c) => {
          const n = counts.get(`${b.id}.${c.label}`);
          return {
            verses: t.verses + c.verses,
            accepted: t.accepted + (n?.accepted ?? 0),
            inReview: t.inReview + (n?.inReview ?? 0),
            threads: t.threads + (n?.threads ?? 0),
          };
        },
        { verses: 0, accepted: 0, inReview: 0, threads: 0 }
      );
    const rows = book
      ? book.chapters.map((c) => ({ key: c.label, name: c.label, ...tally(book, [c]) }))
      : books.map((b) => ({ key: b.slug, name: b.english, ...tally(b, b.chapters) }));
    res
      .set("Cache-Control", "no-cache")
      .type("html")
      .send(
        render(
          {
            kind: "progress",
            progress: { ...(book && { book: { slug: book.slug, english: book.english } }), rows },
          },
          viewer(res.locals)
        )
      );
  };

/** GET /review/<slug>/<chapter>/ and /review/<slug>/<chapter>/<verse>/, behind councilAuth(). */
export const reviewHandler = (pages: ReviewPages): express.RequestHandler =>
  reviewRoute(pages, async (req, res, show, ref) => {
    // A verse's page shows its threads in full: they are read (#121).
    if (ref && res.locals.member)
      await markRead((req as Request<Dependencies>).deps.council, res, ref);
    await show(askedFor(req.query));
  });

/**
 * POST /review/<slug>/<chapter>/<verse>/, behind councilAuth() and
 * requireMember: saves the readable text as a new version (#118), then sends
 * the member back to the verse to see it. A refused save shows the form again.
 */
export const saveVersionHandler = (pages: ReviewPages): express.RequestHandler =>
  reviewRoute(pages, async (req, res, show, ref, item) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const text = cleanVersion(typeof body.text === "string" ? body.text : "");
    const base = Math.max(0, Math.trunc(Number(body.base)) || 0);
    // The version the text was written from: its alignment carries over (#199).
    const from = Math.max(0, Math.trunc(Number(body.from)) || 0);
    // (a verse our text does not have, #452, has no form, and takes no version)
    const error = versionProblem(text);
    if (error || !ref || item?.words?.length === 0) {
      await show(
        {
          draft: {
            text,
            base,
            error: error ?? "This verse can't be edited. Reload the page or return to the chapter.",
          },
        },
        400
      );
      return;
    }
    const db = (req as Request<Dependencies>).deps.council;
    const verse = { ref, words: item?.words ?? [], segments: item?.segments ?? [] };
    // Started from a suggested verse (#202): its alignment carries over instead.
    const prefill = parsePrefill(body.prefill, verse);
    const { number, saved } = await saveVersion(db, {
      ref,
      text,
      author: res.locals.member!.id,
      // Started from an AI suggestion (#260): the page sets it when it fills the editor.
      fromAi: body.ai === "1",
      alignment: prefill
        ? versionAlignment(verse, text, carryOver(prefill, text))
        : await draftAlignment(db, verse, text, from),
    });
    const query = saved ? `saved=${number}&base=${base}` : `unchanged=${number}`;
    res.redirect(303, `${req.originalUrl.split("?")[0]}?${query}#versions`);
  });

/** The verse page a POST under it goes back to: /review/<slug>/<chapter>/<verse>/. */
const versePage = (req: express.Request): string =>
  req.originalUrl.split("?")[0]!.replace(/[^/]+$/, "");

/** The version a form names, or 0. */
const versionField = (req: express.Request): number =>
  Math.max(0, Math.trunc(Number((req.body as Record<string, unknown> | undefined)?.number)) || 0);

/** Why vNUMBER of REF can't be approved: there is none, or it is not aligned (#200). */
async function notApproved(
  req: express.Request,
  ref: string | undefined,
  number: number
): Promise<string> {
  const versions = ref
    ? await listVersions((req as Request<Dependencies>).deps.council, { refs: [ref] })
    : [];
  return versions.some((v) => v.number === number)
    ? `Align every word of v${number} before approving it: its alignment is not complete.`
    : `This verse has no v${number} to approve. Reload the page to see the current versions.`;
}

/** Why vNUMBER of REF can't be accepted: missing, not aligned, or already accepted. */
async function notAccepted(req: express.Request, ref: string, number: number): Promise<string> {
  const db = (req as Request<Dependencies>).deps.council;
  // One after another: db may be a single client (#180).
  const versions = await listVersions(db, { refs: [ref] });
  const version = versions.find((v) => v.number === number);
  if (!version) return `This verse has no v${number}. Reload the page to see the current versions.`;
  if (!version.aligned) return `Complete v${number}'s alignment before accepting it.`;
  const [accepted] = await listAccepted(db, { refs: [ref] });
  if (accepted?.number === number)
    return `v${number} is already accepted. Reload the page to see the current status.`;
  return `v${number} could not be accepted. Reload the page to see the current status.`;
}

/**
 * POST /review/<slug>/<chapter>/<verse>/approve, behind requireMember:
 * approves the version `number` (#119), moving the member's approval from any
 * other version of the verse, then goes back to the verse.
 */
export const approveHandler = (pages: ReviewPages): express.RequestHandler =>
  reviewRoute(pages, async (req, res, show, ref, item) => {
    const number = versionField(req);
    const done =
      ref !== undefined &&
      (await approve((req as Request<Dependencies>).deps.council, {
        ref,
        number,
        member: res.locals.member!.id,
      }));
    if (!done) {
      await show({ refused: { error: await notApproved(req, ref, number) } }, 400);
      return;
    }
    // Approved from the chapter's page: back to the verse there.
    const back = (req.body as Record<string, unknown> | undefined)?.back;
    res.redirect(
      303,
      item?.anchor && back === item.anchor
        ? `${versePage(req).replace(/[^/]+\/$/, "")}#${item.anchor}`
        : `${versePage(req)}#approvals`
    );
  });

/** POST /review/<slug>/<chapter>/<verse>/withdraw, behind requireMember: withdraws the member's approval. */
export const withdrawHandler = (pages: ReviewPages): express.RequestHandler =>
  reviewRoute(pages, async (req, res, _show, ref) => {
    if (ref !== undefined)
      await withdraw((req as Request<Dependencies>).deps.council, {
        ref,
        userId: res.locals.member!.id,
      });
    res.redirect(303, `${versePage(req)}#approvals`);
  });

/**
 * POST /review/<slug>/<chapter>/<verse>/accept, behind requireAdmin: accepts
 * the version `number` without full approval, for the public `reason`.
 */
export const acceptHandler = (pages: ReviewPages): express.RequestHandler =>
  reviewRoute(pages, async (req, res, show, ref) => {
    const number = versionField(req);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const reason = typeof body.reason === "string" ? body.reason.trim().normalize("NFC") : "";
    const problem = !reason
      ? "Give the reason for accepting without full approval. It is shown on the verse."
      : reason.length > MAX_REASON
        ? `A reason can be at most ${MAX_REASON} characters; this one has ${reason.length}.`
        : null;
    if (problem || ref === undefined) {
      await show(
        {
          refused: {
            error:
              problem ?? "This verse can't be accepted. Reload the page or return to the chapter.",
            number,
            reason,
          },
        },
        400
      );
      return;
    }
    const done = await forceAccept((req as Request<Dependencies>).deps.council, {
      ref,
      number,
      admin: res.locals.member!.id,
      reason,
    });
    if (!done) {
      await show(
        {
          refused: {
            error: await notAccepted(req, ref, number),
            number,
            reason,
          },
        },
        409
      );
      return;
    }
    res.redirect(303, `${versePage(req)}#approvals`);
  });

/**
 * The suggested verse a new version was started from (#202), as the Write
 * form sends it: its text and groups, or null when there is none or they
 * don't fit VERSE.
 */
export function parsePrefill(
  value: unknown,
  verse: { words: readonly { n: number }[] }
): Aligned | null {
  try {
    const parsed = JSON.parse(typeof value === "string" ? value : "") as {
      text?: unknown;
      groups?: unknown;
    } | null;
    const groups = parseGroups(JSON.stringify(parsed?.groups));
    if (typeof parsed?.text !== "string" || !groups) return null;
    const ns = verse.words.map((w) => w.n);
    return alignmentProblem(ns, readableWords(parsed.text).length, groups)
      ? null
      : { text: parsed.text, groups };
  } catch {
    return null;
  }
}

/** The groups a form sent as JSON (#200), or null when they are not groups. */
export function parseGroups(value: unknown): Group[] | null {
  try {
    const parsed: unknown = JSON.parse(typeof value === "string" ? value : "");
    // (a Greek word our text puts in has a number between two of Swete's, 3.001: #452)
    const all = (v: unknown, is: (n: unknown) => boolean) => Array.isArray(v) && v.every(is);
    const isGroup = (g: unknown): g is Group =>
      typeof g === "object" &&
      g !== null &&
      all((g as Group).greek, Number.isFinite) &&
      all((g as Group).readable, Number.isInteger);
    return Array.isArray(parsed) && parsed.every(isGroup)
      ? parsed.map((g) => ({ greek: g.greek, readable: g.readable }))
      : null;
  } catch {
    return null;
  }
}

/**
 * POST /review/<slug>/<chapter>/<verse>/align, behind requireMember (#200):
 * saves vNUMBER's text with the alignment `groups` as a new version, since a
 * version never changes, then goes back to the verse to see it. A refused
 * alignment shows the editor again with what was sent.
 */
export const alignHandler = (pages: ReviewPages): express.RequestHandler =>
  reviewRoute(pages, async (req, res, show, ref, item) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const number = versionField(req);
    const base = Math.max(0, Math.trunc(Number(body.base)) || 0);
    const db = (req as Request<Dependencies>).deps.council;
    const version = ref
      ? (await listVersions(db, { refs: [ref] })).find((v) => v.number === number)
      : undefined;
    const groups = parseGroups(body.groups);
    const verse = { ref: ref ?? "", words: item?.words ?? [], segments: item?.segments ?? [] };
    const error = !version
      ? `This verse has no v${number} to align. Reload the page to see the current versions.`
      : !groups
        ? "The alignment could not be read. Reload the page and align again."
        : alignmentProblem(...extent(verse, version.text), groups);
    if (error || !version || !groups) {
      await show({ aligning: { number, groups: groups ?? [], error: error ?? "" } }, 400);
      return;
    }
    const saved = await saveVersion(db, {
      ref: verse.ref,
      text: version.text,
      author: res.locals.member!.id,
      alignment: versionAlignment(verse, version.text, groups),
    });
    const query = saved.saved ? `saved=${saved.number}&base=${base}` : `unchanged=${saved.number}`;
    res.redirect(303, `${versePage(req)}?${query}#align`);
  });

/** The model AI suggestions ask (#260): the one the server was given, else Anthropic's when its key is set. */
const modelOf = (deps: Dependencies) => (deps.ask !== undefined ? deps.ask : anthropicModel());

/**
 * POST /review/<slug>/<chapter>/<verse>/suggest, behind councilAuth() and
 * requireMember (#260): asks a model for a suggested readable verse from what
 * the project has for it, and answers JSON: `{ text }`, or `{ error }` with
 * 503 when no model is configured or it is unavailable, 429 past the
 * member's hourly limit, 504 when it took too long, and 502 when its reply is
 * not a verse. Nothing is saved: the page puts the text in the editor.
 */
export function suggestHandler(
  { chapter: find, notes }: ReviewPages,
  limit = suggestionLimiter()
): express.RequestHandler {
  return async (req, res, next) => {
    const { book, chapter: label, verse } = req.params as Record<string, string>;
    const chapter = await find(book!, label!);
    const index = chapter?.items.findIndex((i) => i.verse !== undefined && i.verse === verse) ?? -1;
    const item = chapter?.items[index];
    if (!chapter || !item?.ref || item.words?.length === 0) {
      next();
      return;
    }
    const deps = (req as Request<Dependencies>).deps;
    try {
      const ask = modelOf(deps);
      if (!ask) throw new SuggestError(503, NOT_CONFIGURED);
      limit(res.locals.member!.id);
      // The readable English around the verse, for flow: accepted, else as published.
      const around = [
        ...chapter.items.slice(Math.max(0, index - 3), index),
        ...chapter.items.slice(index + 1, index + 4),
      ].filter((i) => i.ref && i.verse);
      // One after another: council may be a single client (#180).
      const versions = await listVersions(deps.council, {
        refs: [item.ref, ...around.map((i) => i.ref!)],
      });
      const accepted = await listAccepted(deps.council, { refs: around.map((i) => i.ref!) });
      const acceptedText = (ref: string) => {
        const a = accepted.find((x) => x.ref === ref);
        return versions.find((v) => v.ref === ref && v.number === a?.number)?.text;
      };
      const text = await suggest(ask, {
        title: `${chapter.title ?? label}:${verse}`,
        words: (item.words ?? []).map((w) => ({
          n: w.n,
          word: w.word,
          lemma: w.lemma,
          parse: w.tag && chapter.parses?.[w.tag],
          gloss:
            w.lemma &&
            chapter.lemmas?.[w.lemma]?.senses.find((s) => !w.sense || s.sense === w.sense)?.gloss,
        })),
        literal: (item.segments ?? []).map((s) => s.text).join(" "),
        versions: versions.filter((v) => v.ref === item.ref).map((v) => v.text),
        around: around.flatMap((i) => {
          const t = acceptedText(i.ref!) ?? i.readable;
          return t ? [{ verse: i.verse!, text: t }] : [];
        }),
        notes: (await notes?.(item.ref)) ?? [],
      });
      res.set("Cache-Control", "no-store").json({ text });
    } catch (error) {
      if (!(error instanceof SuggestError)) throw error;
      res.status(error.status).set("Cache-Control", "no-store").json({ error: error.message });
    }
  };
}
