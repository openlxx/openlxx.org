import express from "express";
import type { AddressInfo } from "node:net";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { fromExpressApp } from "../lib/rest/application.js";
import { accountsRouter } from "./accounts.js";
import { councilAuth, CSRF_COOKIE, newToken, SESSION_COOKIE } from "./auth.js";
import { membersRouter } from "./members.js";
import { createInvite } from "./queries/accounts_sql.js";
import { browser, skipWithoutCouncilDb, withRollback } from "./testing.js";

async function withServer(fn: (base: string, db: pg.ClientBase) => Promise<void>): Promise<void> {
  await withRollback(async (db) => {
    const app = fromExpressApp(express(), { council: db });
    const render = (page: unknown, viewer: unknown) => JSON.stringify({ page, viewer });
    app.use("/review", councilAuth());
    app.use("/review", accountsRouter({ render }));
    app.use("/review", membersRouter({ render }));
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    try {
      await fn(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, db);
    } finally {
      server.close();
    }
  });
}

const PASSWORD = "a long enough password";
const MEMBERS = "/review/members/";

/** A new account from an invite made as the CLI makes them, signed in. */
async function join(base: string, db: pg.ClientBase, name: string, role = "member") {
  const { token, tokenHash } = newToken();
  await createInvite(db, { tokenHash, role, note: "", invitedBy: null });
  const b = browser(base);
  expect(
    (
      await b.submit(`/review/join/${token}`, {
        name,
        password: PASSWORD,
        confirm: PASSWORD,
        cc0: "yes",
        terms: "yes",
      })
    ).status
  ).toBe(303);
  return b;
}

type Browser = ReturnType<typeof browser>;

interface Members {
  readonly members: readonly { id: number; name: string; role: string; active: boolean }[];
  readonly invites: readonly { id: number; note: string; role: string; invitedBy: string | null }[];
  readonly link?: { kind: string; role?: string; note?: string; name?: string; href: string };
  readonly error?: string;
}

const members = async (b: Browser, res?: Response): Promise<Members> =>
  ((await (res ?? (await b.request(MEMBERS))).json()) as { page: { members: Members } }).page
    .members;

const post = (b: Browser, path: string, form: Record<string, string> = {}) =>
  b.request(path, { _csrf: b.jar.get(CSRF_COOKIE)!, ...form });

const idOf = async (b: Browser, name: string): Promise<number> =>
  (await members(b)).members.find((m) => m.name === name)!.id;

describe.skipIf(skipWithoutCouncilDb)("council members page (Postgres)", () => {
  it("runs a member's whole life: invite, join, promote, reset, deactivate, reactivate", () =>
    withServer(async (base, db) => {
      const anna = await join(base, db, "Anna", "admin");
      expect((await anna.request(MEMBERS)).status).toBe(200);

      // Invite: the link is shown once, with its note; the page keeps only the note.
      const made = await post(anna, `${MEMBERS}invite`, { role: "member", note: "Basil, Leeds" });
      expect(made.status).toBe(200);
      const { link, invites } = await members(anna, made);
      expect(link).toMatchObject({ kind: "invite", role: "member", note: "Basil, Leeds" });
      expect(link!.href).toMatch(new RegExp(`^${base}/review/join/[\\w-]{43}$`));
      expect(invites).toMatchObject([{ note: "Basil, Leeds", role: "member", invitedBy: "Anna" }]);
      expect((await members(anna)).link).toBeUndefined();

      const basil = browser(base);
      const joinPath = new URL(link!.href).pathname;
      expect(
        (
          await basil.submit(joinPath, {
            name: "Basil",
            password: PASSWORD,
            confirm: PASSWORD,
            cc0: "yes",
            terms: "yes",
          })
        ).status
      ).toBe(303);
      expect((await members(anna)).invites).toEqual([]);
      const basilId = await idOf(anna, "Basil");

      // Make admin, then member again.
      expect((await post(anna, `${MEMBERS}${basilId}`, { change: "make-admin" })).status).toBe(303);
      expect((await basil.request(MEMBERS)).status).toBe(200);
      expect((await post(anna, `${MEMBERS}${basilId}`, { change: "make-member" })).status).toBe(
        303
      );
      expect((await basil.request(MEMBERS)).status).toBe(403);

      // Deactivate: Basil is signed out at once and stays listed, inactive.
      expect((await post(anna, `${MEMBERS}${basilId}`, { change: "deactivate" })).status).toBe(303);
      expect((await basil.request("/review/account/")).status).toBe(303);
      expect(basil.jar.has(SESSION_COOKIE)).toBe(false);
      expect((await members(anna)).members).toMatchObject([
        { name: "Anna", active: true },
        { name: "Basil", active: false, role: "member" },
      ]);
      expect((await post(anna, `${MEMBERS}${basilId}/reset`)).status).toBe(409);

      // Reactivate: old sessions stay ended; a reset link lets Basil back in.
      expect((await post(anna, `${MEMBERS}${basilId}`, { change: "reactivate" })).status).toBe(303);
      const reset = await members(anna, await post(anna, `${MEMBERS}${basilId}/reset`));
      expect(reset.link).toMatchObject({ kind: "reset", name: "Basil" });
      const back = browser(base);
      expect(
        (
          await back.submit(new URL(reset.link!.href).pathname, {
            password: "a brand new password",
            confirm: "a brand new password",
          })
        ).status
      ).toBe(303);
      expect((await back.request("/review/account/")).status).toBe(200);
    }));

  it("revokes a pending invite", () =>
    withServer(async (base, db) => {
      const anna = await join(base, db, "Anna", "admin");
      const { link, invites } = await members(anna, await post(anna, `${MEMBERS}invite`, {}));
      expect(link).toMatchObject({ role: "member", note: "" });
      expect((await post(anna, `${MEMBERS}invites/${invites[0]!.id}/revoke`)).status).toBe(303);
      expect((await members(anna)).invites).toEqual([]);
      expect((await browser(base).request(new URL(link!.href).pathname)).status).toBe(410);
    }));

  it("is for admins only", () =>
    withServer(async (base, db) => {
      const basil = await join(base, db, "Basil");
      expect((await basil.request(MEMBERS)).status).toBe(403);
      expect((await post(basil, `${MEMBERS}invite`, { role: "admin" })).status).toBe(403);
      expect((await post(basil, `${MEMBERS}1`, { change: "make-admin" })).status).toBe(403);
      expect((await db.query("SELECT 1 FROM invites WHERE used_at IS NULL")).rowCount).toBe(0);
      expect((await browser(base).request(MEMBERS)).status).toBe(303);
      const anna = await join(base, db, "Anna", "admin");
      expect((await post(anna, `${MEMBERS}x`, { change: "deactivate" })).status).toBe(404);
      expect((await post(anna, `${MEMBERS}1`, { change: "nonsense" })).status).toBe(400);
    }));

  it("never leaves the council without an active admin", () =>
    withServer(async (base, db) => {
      const anna = await join(base, db, "Anna", "admin");
      const annaId = await idOf(anna, "Anna");
      for (const change of ["deactivate", "make-member"]) {
        const refused = await post(anna, `${MEMBERS}${annaId}`, { change });
        expect(refused.status).toBe(409);
        expect((await members(anna, refused)).error).toMatch(/at least one active admin/);
      }

      // A second admin, deactivated, does not count.
      await join(base, db, "Basil", "admin");
      const basilId = await idOf(anna, "Basil");
      expect((await post(anna, `${MEMBERS}${basilId}`, { change: "deactivate" })).status).toBe(303);
      expect((await post(anna, `${MEMBERS}${annaId}`, { change: "make-member" })).status).toBe(409);

      // Active again, either can step down, but not both.
      expect((await post(anna, `${MEMBERS}${basilId}`, { change: "reactivate" })).status).toBe(303);
      expect((await post(anna, `${MEMBERS}${annaId}`, { change: "make-member" })).status).toBe(303);
      // Deactivating ended Basil's session; he signs in again.
      const basil = browser(base);
      await basil.submit("/review/sign-in/", { name: "Basil", password: PASSWORD });
      expect((await post(basil, `${MEMBERS}${basilId}`, { change: "deactivate" })).status).toBe(
        409
      );
      expect(
        (await members(basil)).members.filter((m) => m.role === "admin" && m.active)
      ).toHaveLength(1);
    }));

  it("counts only active members toward acceptance", () =>
    withServer(async (base, db) => {
      const anna = await join(base, db, "Anna", "admin");
      await join(base, db, "Basil");
      await join(base, db, "Clement");
      const active = async () => (await members(anna)).members.filter((m) => m.active).length;
      expect(await active()).toBe(3);
      await post(anna, `${MEMBERS}${await idOf(anna, "Clement")}`, { change: "deactivate" });
      expect(await active()).toBe(2);
      const { rows } = await db.query<{ n: string }>(
        "SELECT count(*) AS n FROM users WHERE active"
      );
      expect(rows[0]!.n).toBe("2");
    }));
});
