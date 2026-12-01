import express from "express";
import type { AddressInfo } from "node:net";
import type pg from "pg";
import { describe, expect, it } from "vitest";
import { fromExpressApp } from "../lib/rest/application.js";
import { accountsRouter, TERMS_VERSION } from "./accounts.js";
import {
  councilAuth,
  CSRF_COOKIE,
  failureLimiter,
  hashPassword,
  newToken,
  requireAdmin,
  safeNext,
  SESSION_COOKIE,
  verifyPassword,
} from "./auth.js";
import { createInvite, createPasswordReset } from "./queries/accounts_sql.js";
import { browser, skipWithoutCouncilDb, withRollback } from "./testing.js";

describe("passwords and helpers", () => {
  it("hashes with scrypt and verifies only the right password", async () => {
    const hash = await hashPassword("correct horse battery");
    expect(hash).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(await verifyPassword("correct horse battery", hash)).toBe(true);
    expect(await verifyPassword("correct horse batterz", hash)).toBe(false);
    expect(await verifyPassword("x", "not a hash")).toBe(false);
  });

  it("follows ?next= only to a path on this site", () => {
    expect(safeNext("/review/genesis/1/", "/a/")).toBe("/review/genesis/1/");
    for (const bad of [
      "//evil.example/",
      "/\\evil.example",
      "https://evil.example/",
      undefined,
      ["/x"],
    ]) {
      expect(safeNext(bad, "/a/")).toBe("/a/");
    }
  });

  it("limits failures in a window, then forgets them", () => {
    let now = 0;
    const limiter = failureLimiter(2, 1000, () => now);
    limiter.fail("a");
    expect(limiter.blocked("a")).toBe(false);
    limiter.fail("a");
    expect(limiter.blocked("a")).toBe(true);
    expect(limiter.blocked("b")).toBe(false);
    now = 1000;
    expect(limiter.blocked("a")).toBe(false);
  });
});

async function withServer(
  fn: (base: string, db: pg.ClientBase) => Promise<void>,
  limits: { perAddress?: number; perName?: number } = {}
): Promise<void> {
  await withRollback(async (db) => {
    const app = fromExpressApp(express(), { council: db });
    app.use("/review", councilAuth());
    app.use(
      "/review",
      accountsRouter({ render: (page, viewer) => JSON.stringify({ page, viewer }), ...limits })
    );
    app.get(
      "/review/admin-only/",
      ...requireAdmin,
      (_req: express.Request, res: express.Response) => {
        res.send("admin");
      }
    );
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

const invite = async (db: pg.ClientBase, role = "member"): Promise<string> => {
  const { token, tokenHash } = newToken();
  await createInvite(db, { tokenHash, role, note: "", invitedBy: null });
  return `/review/join/${token}`;
};

const JOIN = {
  name: "Theodora",
  password: "a long enough password",
  confirm: "a long enough password",
  cc0: "yes",
  terms: "yes",
};
const SIGN_IN = "/review/sign-in/";

describe.skipIf(skipWithoutCouncilDb)("council accounts (Postgres)", () => {
  it("turns an invite into an account, signs out and back in", () =>
    withServer(async (base, db) => {
      const b = browser(base);
      const link = await invite(db);
      const form = await b.request(link);
      expect(form.status).toBe(200);
      expect(form.headers.get("referrer-policy")).toBe("no-referrer");
      expect((await b.page(form)).page.account).toMatchObject({ form: "join", invitedBy: null });

      const joined = await b.submit(link, JOIN);
      expect(joined.status).toBe(303);
      expect(joined.headers.get("location")).toBe("/review/");
      const cookie = joined.headers.getSetCookie().find((c) => c.startsWith(SESSION_COOKIE))!;
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/Secure/);
      expect(cookie).toMatch(/SameSite=Lax/);
      expect(b.jar.get(SESSION_COOKIE)).toBeTruthy();

      const account = await b.request("/review/account/");
      expect(await b.page(account)).toMatchObject({
        page: { account: { form: "account", name: "Theodora", admin: false } },
        viewer: { name: "Theodora", admin: false },
      });
      const { rows } = await db.query("SELECT token_hash FROM sessions");
      expect(rows[0].token_hash).not.toBe(b.jar.get(SESSION_COOKIE));

      expect((await b.submit("/review/account/", {})).status).toBe(404);
      const out = await b.request("/review/sign-out/", { _csrf: b.jar.get(CSRF_COOKIE)! });
      expect(out.status).toBe(303);
      expect(b.jar.has(SESSION_COOKIE)).toBe(false);
      expect((await db.query("SELECT 1 FROM sessions")).rowCount).toBe(0);
      expect((await b.request("/review/account/")).headers.get("location")).toBe(
        "/review/sign-in/?next=%2Freview%2Faccount%2F"
      );

      const back = await b.submit(`${SIGN_IN}?next=/review/genesis/1/`, {
        name: "theodora",
        password: JOIN.password,
      });
      expect(back.status).toBe(303);
      expect(back.headers.get("location")).toBe("/review/genesis/1/");
      expect((await b.page(await b.request("/review/account/"))).viewer).toMatchObject({
        name: "Theodora",
      });
    }));

  it("refuses an invite used twice or after it expires", () =>
    withServer(async (base, db) => {
      const link = await invite(db);
      expect((await browser(base).submit(link, JOIN)).status).toBe(303);
      const again = await browser(base).submit(link, { ...JOIN, name: "Other" });
      expect(again.status).toBe(410);

      const expired = await invite(db);
      await db.query(
        "UPDATE invites SET expires_at = now() - interval '1 second' WHERE used_at IS NULL"
      );
      const b = browser(base);
      const gone = await b.request(expired);
      expect(gone.status).toBe(410);
      expect((await b.page(gone)).page.account).toEqual({ form: "gone", link: "invite" });
      expect((await b.submit(expired, { ...JOIN, name: "Other" })).status).toBe(410);
    }));

  it("keeps the invite when the name is taken or the form is incomplete", () =>
    withServer(async (base, db) => {
      await browser(base).submit(await invite(db), JOIN);
      const b = browser(base);
      const link = await invite(db);
      const taken = await b.submit(link, { ...JOIN, name: "THEODORA" });
      expect(taken.status).toBe(400);
      expect((await b.page(taken)).page.account.error).toMatch(/taken/);
      expect(
        (await b.submit(link, { ...JOIN, name: "Basil", password: "short", confirm: "short" }))
          .status
      ).toBe(400);
      expect(
        (await b.submit(link, { name: "Basil", password: JOIN.password, confirm: JOIN.password }))
          .status
      ).toBe(400);
      expect((await b.submit(link, { ...JOIN, name: "Basil" })).status).toBe(303);
    }));

  it("keeps the invite and creates no account when the confirm password is wrong or missing (#175)", () =>
    withServer(async (base, db) => {
      const b = browser(base);
      const link = await invite(db);
      const mismatch = await b.submit(link, { ...JOIN, confirm: "a long enough passwerd" });
      expect(mismatch.status).toBe(400);
      const { account } = (await b.page(mismatch)).page;
      expect(account).toMatchObject({
        form: "join",
        name: "Theodora",
        confirmError: "The passwords don’t match. Type the same password in both boxes.",
      });
      expect(JSON.stringify(account)).not.toContain(JOIN.password);
      const missing = await b.submit(link, {
        name: "Theodora",
        password: JOIN.password,
        cc0: "yes",
      });
      expect(missing.status).toBe(400);
      expect((await b.page(missing)).page.account.confirmError).toMatch(/again/);
      expect((await db.query("SELECT 1 FROM users WHERE display_name = 'Theodora'")).rowCount).toBe(
        0
      );
      expect(b.jar.has(SESSION_COOKIE)).toBe(false);
      expect((await b.submit(link, JOIN)).status).toBe(303);
    }));

  it("refuses the form without the terms, keeps the other values and the invite", () =>
    withServer(async (base, db) => {
      const b = browser(base);
      const link = await invite(db);
      // An unchecked box is not sent at all.
      const refused = await b.submit(link, {
        name: JOIN.name,
        password: JOIN.password,
        confirm: JOIN.confirm,
        cc0: "yes",
      });
      expect(refused.status).toBe(400);
      const { account } = (await b.page(refused)).page;
      expect(account).toMatchObject({
        form: "join",
        name: "Theodora",
        cc0: true,
        invalid: "terms",
      });
      expect(account.error).toMatch(/terms/);
      expect(JSON.stringify(account)).not.toContain(JOIN.password);
      expect(
        (await db.query("SELECT 1 FROM users WHERE display_name = $1", [JOIN.name])).rowCount
      ).toBe(0);
      expect((await b.submit(link, JOIN)).status).toBe(303);
    }));

  it("records when a member agreed to the terms, and which version", () =>
    withServer(async (base, db) => {
      await browser(base).submit(await invite(db), JOIN);
      const { rows } = await db.query(
        "SELECT terms_agreed_at, terms_version, terms_agreed_at = now() AS now FROM users WHERE display_name = $1",
        [JOIN.name]
      );
      expect(rows).toEqual([
        { terms_agreed_at: expect.any(Date), terms_version: TERMS_VERSION, now: true },
      ]);
    }));

  it("rejects a POST without the right CSRF token", () =>
    withServer(async (base, db) => {
      const link = await invite(db);
      const b = browser(base);
      expect((await b.request(link, JOIN)).status).toBe(403);
      await b.request(link);
      expect((await b.request(link, { ...JOIN, _csrf: "wrong" })).status).toBe(403);
      expect((await b.request(SIGN_IN, { name: "x", password: "y" })).status).toBe(403);
      expect((await b.request("/review/sign-out/", {})).status).toBe(403);
      expect((await b.submit(link, JOIN)).status).toBe(303);
    }));

  it("answers a wrong name and a wrong password the same way", () =>
    withServer(async (base, db) => {
      await browser(base).submit(await invite(db), JOIN);
      const b = browser(base);
      const wrongName = await b.submit(SIGN_IN, { name: "Nobody", password: JOIN.password });
      const wrongPassword = await b.submit(SIGN_IN, {
        name: "Theodora",
        password: "not the password",
      });
      expect(wrongName.status).toBe(401);
      expect(wrongPassword.status).toBe(401);
      expect((await b.page(wrongName)).page.account.error).toBe(
        (await b.page(wrongPassword)).page.account.error
      );
      expect(b.jar.has(SESSION_COOKIE)).toBe(false);
    }));

  it("rate limits failed sign-ins per name and per address", () =>
    withServer(
      async (base, db) => {
        await browser(base).submit(await invite(db), JOIN);
        const b = browser(base);
        for (let i = 0; i < 3; i++) {
          expect(
            (await b.submit(SIGN_IN, { name: "Theodora", password: "wrong password" })).status
          ).toBe(401);
        }
        // Blocked even with the right password.
        expect(
          (await b.submit(SIGN_IN, { name: "Theodora", password: JOIN.password })).status
        ).toBe(429);
        for (const name of ["a", "b"]) {
          expect((await b.submit(SIGN_IN, { name, password: "wrong password" })).status).toBe(401);
        }
        expect((await b.submit(SIGN_IN, { name: "c", password: "wrong password" })).status).toBe(
          429
        );
      },
      { perName: 3, perAddress: 5 }
    ));

  it("stops a deactivated member's sessions at once", () =>
    withServer(async (base, db) => {
      const b = browser(base);
      await b.submit(await invite(db), JOIN);
      expect((await b.request("/review/account/")).status).toBe(200);
      await db.query("UPDATE users SET active = false");
      expect((await b.request("/review/account/")).status).toBe(303);
      expect(b.jar.has(SESSION_COOKIE)).toBe(false);
      expect((await b.submit(SIGN_IN, { name: "Theodora", password: JOIN.password })).status).toBe(
        401
      );
    }));

  it("sets a new password from a reset link once, within 3 days, and ends old sessions", () =>
    withServer(async (base, db) => {
      const old = browser(base);
      await old.submit(await invite(db), JOIN);
      const { rows } = await db.query("SELECT id FROM users");
      const { token, tokenHash } = newToken();
      await createPasswordReset(db, { tokenHash, userId: rows[0].id });
      const link = `/review/reset/${token}`;

      const b = browser(base);
      expect((await b.page(await b.request(link))).page.account).toMatchObject({
        form: "reset",
        name: "Theodora",
      });
      expect((await b.submit(link, { password: "short", confirm: "short" })).status).toBe(400);
      const reset = await b.submit(link, {
        password: "a brand new password",
        confirm: "a brand new password",
      });
      expect(reset.status).toBe(303);
      expect(reset.headers.get("location")).toBe("/review/");
      expect((await b.request("/review/account/")).status).toBe(200);
      expect((await old.request("/review/account/")).status).toBe(303);
      expect(
        (
          await b.submit(link, {
            password: "yet another password",
            confirm: "yet another password",
          })
        ).status
      ).toBe(410);
      const fresh = browser(base);
      expect(
        (await fresh.submit(SIGN_IN, { name: "Theodora", password: JOIN.password })).status
      ).toBe(401);
      const signedIn = await fresh.submit(SIGN_IN, {
        name: "Theodora",
        password: "a brand new password",
      });
      expect(signedIn.status).toBe(303);
      expect(signedIn.headers.get("location")).toBe("/review/");

      const expired = newToken();
      await createPasswordReset(db, { tokenHash: expired.tokenHash, userId: rows[0].id });
      await db.query("UPDATE password_resets SET expires_at = now() - interval '1 second'");
      expect((await b.request(`/review/reset/${expired.token}`)).status).toBe(410);
    }));

  it("keeps the reset link and the old password when the confirm password is wrong or missing (#175)", () =>
    withServer(async (base, db) => {
      await browser(base).submit(await invite(db), JOIN);
      const { rows } = await db.query("SELECT id FROM users WHERE display_name = 'Theodora'");
      const { token, tokenHash } = newToken();
      await createPasswordReset(db, { tokenHash, userId: rows[0].id });
      const link = `/review/reset/${token}`;
      const b = browser(base);
      const fresh = "a brand new password";
      const mismatch = await b.submit(link, { password: fresh, confirm: "a brand new passwerd" });
      expect(mismatch.status).toBe(400);
      expect((await b.page(mismatch)).page.account).toMatchObject({
        form: "reset",
        name: "Theodora",
        confirmError: "The passwords don’t match. Type the same password in both boxes.",
      });
      expect((await b.submit(link, { password: fresh })).status).toBe(400);
      expect(
        (await browser(base).submit(SIGN_IN, { name: "Theodora", password: JOIN.password })).status
      ).toBe(303);
      expect((await b.submit(link, { password: fresh, confirm: fresh })).status).toBe(303);
    }));

  it("lets only admins past requireAdmin", () =>
    withServer(async (base, db) => {
      const member = browser(base);
      await member.submit(await invite(db), JOIN);
      expect((await member.request("/review/admin-only/")).status).toBe(403);
      const admin = browser(base);
      await admin.submit(await invite(db, "admin"), { ...JOIN, name: "Anna" });
      expect((await admin.request("/review/admin-only/")).status).toBe(200);
      expect((await browser(base).request("/review/admin-only/")).status).toBe(303);
    }));
});
