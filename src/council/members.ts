// The admin page (#116), for admins only, all plain forms under /review/members/:
//
//   GET  /review/members/                     members, pending invites, the invite form
//   POST /review/members/invite               make an invite link, shown once
//   POST /review/members/invites/<id>/revoke  revoke a pending invite
//   POST /review/members/<id>/reset           make a reset link for a member, shown once
//   POST /review/members/<id>                 change=deactivate|reactivate|make-admin|make-member
//
// Links are shown in the answer to the POST, never put in an address, since
// the database keeps only their hashes. Mount behind councilAuth().

import express from "express";
import type { RenderPage } from "../lib/site.js";
import { viewer } from "./accounts.js";
import { changeMember } from "./approvals.js";
import { councilDb, newToken, requireAdmin } from "./auth.js";
import { createInvite, createPasswordReset } from "./queries/accounts_sql.js";
import { getMember, listMembers, listPendingInvites, revokeInvite } from "./queries/admin_sql.js";
import { countWaiting } from "./queries/approvals_sql.js";

export const MEMBERS = "/review/members/";
const MAX_NOTE = 200;

type Role = "member" | "admin";
type Link =
  | { kind: "invite"; role: Role; note: string; href: string }
  | { kind: "reset"; name: string; href: string };

const CHANGES: Record<string, { role?: Role; active?: boolean }> = {
  deactivate: { active: false },
  reactivate: { active: true },
  "make-admin": { role: "admin" },
  "make-member": { role: "member" },
};

const LAST_ADMIN =
  "The council needs at least one active admin. Make another member an admin first.";

const field = (req: express.Request, name: string): string => {
  const value: unknown = (req.body as Record<string, unknown> | undefined)?.[name];
  return typeof value === "string" ? value : "";
};

/** The site's own address, as the browser reached it (nginx sets X-Forwarded-Proto). */
const origin = (req: express.Request): string => `${req.protocol}://${req.get("host")}`;

export function membersRouter({ render }: { render: RenderPage }): express.Router {
  const page = async (
    req: express.Request,
    res: express.Response,
    extra: { link?: Link; error?: string } = {},
    status = 200
  ): Promise<void> => {
    const db = councilDb(req);
    // One after another: db may be a single client (#180).
    const members = await listMembers(db);
    const invites = await listPendingInvites(db);
    const waiting = await countWaiting(db);
    res
      .status(status)
      .set("Cache-Control", "no-store")
      .set("Referrer-Policy", "no-referrer")
      .type("html")
      .send(
        render(
          {
            kind: "members",
            members: {
              csrf: res.locals.csrf,
              members: members.map((m) => ({
                id: m.id,
                name: m.displayName,
                role: m.role as Role,
                active: m.active,
                lastSeen: m.lastSeenAt?.toISOString() ?? null,
                waiting: waiting.find((w) => w.id === m.id)?.waiting ?? null,
              })),
              invites: invites.map((i) => ({
                id: i.id,
                role: i.role as Role,
                note: i.note,
                invitedBy: i.invitedByName,
                expires: i.expiresAt.toISOString(),
              })),
              ...extra,
            },
          },
          viewer(res.locals)
        )
      );
  };
  const id = (req: express.Request): number => Number(req.params.id);

  return express
    .Router()
    .use("/members", ...requireAdmin)
    .param("id", (_req, res, next, value: string) => {
      if (/^\d{1,9}$/.test(value)) next();
      else
        res
          .status(404)
          .type("text/plain")
          .send(
            "That member or invite wasn't found. Return to /review/members/ to see the current list.\n"
          );
    })
    .get("/members/", (req, res) => page(req, res))
    .post("/members/invite", async (req, res) => {
      const role = field(req, "role") === "admin" ? "admin" : "member";
      const note = field(req, "note").trim().slice(0, MAX_NOTE);
      const { token, tokenHash } = newToken();
      await createInvite(councilDb(req), {
        tokenHash,
        role,
        note,
        invitedBy: res.locals.member!.id,
      });
      await page(req, res, {
        link: { kind: "invite", role, note, href: `${origin(req)}/review/join/${token}` },
      });
    })
    .post("/members/invites/:id/revoke", async (req, res) => {
      await revokeInvite(councilDb(req), { id: id(req) });
      res.redirect(303, MEMBERS);
    })
    .post("/members/:id/reset", async (req, res) => {
      const db = councilDb(req);
      const member = await getMember(db, { id: id(req) });
      if (!member?.active) {
        await page(
          req,
          res,
          { error: "Reactivate the member first: a reset link needs an active account." },
          409
        );
        return;
      }
      const { token, tokenHash } = newToken();
      await createPasswordReset(db, { tokenHash, userId: member.id });
      await page(req, res, {
        link: {
          kind: "reset",
          name: member.displayName,
          href: `${origin(req)}/review/reset/${token}`,
        },
      });
    })
    .post("/members/:id", async (req, res) => {
      const change = CHANGES[field(req, "change")];
      if (!change) {
        await page(req, res, { error: "Choose a change from the list of members." }, 400);
        return;
      }
      const done = await changeMember(councilDb(req), {
        id: id(req),
        role: change.role ?? null,
        active: change.active ?? null,
      });
      if (!done) {
        await page(req, res, { error: LAST_ADMIN }, 409);
        return;
      }
      res.redirect(303, MEMBERS);
    });
}
