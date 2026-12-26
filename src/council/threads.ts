// Comment threads (#120): a member starts a thread on a whole verse or on a
// range of words in the Greek, literal or readable layer, members reply, and
// any member resolves or reopens it. Plain forms that post and redirect back
// to the verse (303), so they work without JavaScript.

import type express from "express";
import type Dependencies from "../lib/dependencies.js";
import type Request from "../lib/rest/request.js";
import { reviewRoute, type ReviewPages } from "../lib/site.js";
import { anchor, LAYERS, type Layer } from "./anchors.js";
import { addComment, createThread, setResolved } from "./queries/threads_sql.js";
import { listVersions } from "./queries/versions_sql.js";

/** A comment is at most this long; mirrors db/migrations (threads) and web/src/page.ts. */
export const MAX_COMMENT = 4000;

/** A comment as stored: Unix line ends, NFC, no space at either end. */
export const cleanComment = (text: string): string =>
  text.replace(/\r\n?/g, "\n").trim().normalize("NFC");

/** Why a cleaned comment can't be saved, or null. */
export function commentProblem(text: string): string | null {
  if (!text) return "Write a comment first.";
  if (text.length > MAX_COMMENT)
    return `A comment can be at most ${MAX_COMMENT} characters; this one has ${text.length}.`;
  if (/[^\P{C}\n]/u.test(text))
    return "Remove unsupported control characters and post again. Only plain text and line breaks are allowed.";
  return null;
}

const form = (req: express.Request) => (req.body ?? {}) as Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : "");
const whole = (value: unknown) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : 0;
};
/** A word's number: whole, or for a Greek word our text puts in, 3.001 (#452); `anchor` checks it is in the verse. */
const wordNumber = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const council = (req: express.Request) => (req as Request<Dependencies>).deps.council;
/** The verse's page, from a thread route under it. */
const versePage = (req: express.Request) =>
  req.originalUrl.split("?")[0]!.replace(/threads\/(\d+\/)?$/, "");

/**
 * POST /review/<slug>/<chapter>/<verse>/threads/, behind councilAuth() and
 * requireMember: starts a thread with its first comment, on LAYER and its
 * words START_<LAYER> to END_<LAYER> (#168). A readable thread is
 * on the version the member chose (VERSION), and its words are numbered as in
 * the version the form listed (LISTED). When the two differ, the form comes
 * back showing VERSION's words to choose again (#170). A refused thread shows
 * the form again with what was typed.
 */
export const newThreadHandler = (pages: ReviewPages): express.RequestHandler =>
  reviewRoute(pages, async (req, res, show, ref, item) => {
    const body = form(req);
    const layer: Layer = LAYERS.includes(body.layer as Layer) ? (body.layer as Layer) : "verse";
    // Every word layer has its own word lists (START_<LAYER>, END_<LAYER>): only the chosen one's count.
    const [start, end, version] = [
      wordNumber(body[`start_${layer}`]),
      wordNumber(body[`end_${layer}`]),
      whole(body.version),
    ];
    const comment = cleanComment(text(body.body));
    const db = council(req);
    const versions = layer === "readable" && ref ? await listVersions(db, { refs: [ref] }) : [];
    const readable = versions.find((v) => v.number === version)?.text;
    // A form from before #170 listed the newest version's words.
    const listed = whole(body.listed) || versions.at(-1)?.number;
    const relisted = layer === "readable" && readable !== undefined && listed !== version;
    const at =
      !ref || !item?.words || !item.segments
        ? "This verse can't take threads. Reload the page or return to the chapter."
        : layer === "readable" && readable === undefined
          ? "Choose words from a saved version of the readable text."
          : relisted
            ? `Now showing v${version}'s words. Choose the first and last word again, then start the thread.`
            : anchor(layer, { words: item.words, segments: item.segments }, start, end, readable);
    const error = typeof at === "string" ? at : commentProblem(comment);
    if (typeof at === "string" || error) {
      await show(
        {
          // A readable thread comes back on the version chosen, its words listed.
          ...(readable !== undefined && { open: version }),
          layer,
          // Words picked from another version's lists mean nothing in this one.
          comment: { layer, ...(!relisted && { start, end }), body: comment, error },
        },
        400
      );
      return;
    }
    const row = await createThread(db, {
      ref: ref!,
      layer,
      first: at.first,
      last: at.last,
      version: layer === "readable" ? version : null,
      quote: at.quote,
      author: res.locals.member!.id,
      body: comment,
    });
    res.redirect(303, `${versePage(req)}#thread-${row!.thread}`);
  });

const THREAD_NOT_FOUND = "That thread wasn't found. Reload the page to see current threads.\n";

/**
 * POST /review/<slug>/<chapter>/<verse>/threads/<id>/, behind councilAuth()
 * and requireMember: with RESOLVE ("1" or "0"), resolves or reopens the
 * thread; otherwise adds BODY as a reply. A thread on another verse is a 404.
 */
export const threadHandler = (pages: ReviewPages): express.RequestHandler =>
  reviewRoute(pages, async (req, res, show, ref) => {
    const body = form(req);
    const thread = whole(req.params.thread);
    const db = council(req);
    const member = res.locals.member!.id;
    const back = `${versePage(req)}#thread-${thread}`;
    const notFound = () => res.status(404).type("text/plain").send(THREAD_NOT_FOUND);
    if (!ref || !thread) {
      notFound();
      return;
    }
    if (body.resolve === "1" || body.resolve === "0") {
      const done = await setResolved(db, {
        thread,
        ref,
        by: body.resolve === "1" ? member : null,
      });
      if (done) res.redirect(303, back);
      else notFound();
      return;
    }
    const comment = cleanComment(text(body.body));
    const error = commentProblem(comment);
    if (error) {
      await show({ comment: { thread, body: comment, error } }, 400);
      return;
    }
    const added = await addComment(db, { thread, ref, author: member, body: comment });
    if (added) res.redirect(303, back);
    else notFound();
  });
