// Needs attention (#121): what waits on a member, from the attention view
// (db/migrations): threads they took part in with new comments, their
// approvals on an earlier version, versions waiting for their approval, and
// verses whose newest version waits on an alignment (#200).
// The header shows the count on every review page a member loads; the page
// /review/attention/ lists them.

import type express from "express";
import type { RenderPage, VerseLink } from "../lib/site.js";
import { viewer } from "./accounts.js";
import { councilDb, type Db } from "./auth.js";
import { countAttention, listAttention, markThreadsRead } from "./queries/attention_sql.js";
import { countActiveMembers } from "./queries/review_sql.js";

declare module "express-serve-static-core" {
  interface Locals {
    /** Set by attentionCount() on a member's GET: the header's count. */
    attention?: number;
  }
}

const count = async (db: Db, userId: number) => (await countAttention(db, { userId }))?.items ?? 0;

/** After councilAuth(): counts what needs the member, for the header of a page they GET. */
export const attentionCount: express.RequestHandler = async (req, res, next) => {
  const member = res.locals.member;
  if (member && (req.method === "GET" || req.method === "HEAD"))
    res.locals.attention = await count(councilDb(req), member.id);
  next();
};

/** Marks the verse REF's threads read for the member, and counts again if there were any. */
export async function markRead(db: Db, res: express.Response, ref: string): Promise<void> {
  const member = res.locals.member!;
  if ((await markThreadsRead(db, { userId: member.id, ref })).length)
    res.locals.attention = await count(db, member.id);
}

/** GET /review/attention/, behind requireMember. */
export const attentionHandler =
  ({ render, verse }: { render: RenderPage; verse: VerseLink }): express.RequestHandler =>
  async (req, res) => {
    const db = councilDb(req);
    // One after another: db may be a single client (#180).
    const rows = await listAttention(db, { userId: res.locals.member!.id });
    const members = await countActiveMembers(db);
    const items = rows.map((r) => {
      const link = verse(r.ref);
      const base = {
        verse: link?.title ?? r.ref,
        href: link ? (r.kind === "thread" ? `${link.href}#thread-${r.thread}` : link.href) : "",
        at: r.at.toISOString(),
      };
      return r.kind === "thread"
        ? { ...base, kind: r.kind, layer: r.layer, quote: r.quote, who: r.who }
        : r.kind === "superseded"
          ? { ...base, kind: r.kind, number: r.number, approved: r.approved, who: r.who }
          : r.kind === "align"
            ? {
                ...base,
                href: base.href && `${base.href}#align`,
                kind: r.kind,
                number: r.number,
                who: r.who,
              }
            : { ...base, kind: r.kind, number: r.number, approvals: r.approvals };
    });
    res
      .set("Cache-Control", "no-store")
      .type("html")
      .send(
        render(
          { kind: "attention", attention: { members: members?.members ?? 0, items } },
          viewer({ member: res.locals.member, attention: items.length })
        )
      );
  };
