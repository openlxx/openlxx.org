// Council accounts (#115): passwords, tokens, the session and CSRF cookies,
// and the middleware every /review/ route runs behind. Everything is Node's
// own crypto; tokens are random and only their SHA-256 reaches the database.
//
// For later layers: mount councilAuth() on /review (src/main.ts does), then
// res.locals.member is the signed-in member or null, res.locals.csrf the
// token every form posts as `_csrf` (CSRF_FIELD), and requireMember /
// requireAdmin guard a route.

import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import express from "express";
import type pg from "pg";
import { getSessionUser } from "./queries/accounts_sql.js";

export interface Member {
  readonly id: number;
  readonly name: string;
  readonly role: "member" | "admin";
}

declare module "express-serve-static-core" {
  interface Locals {
    /** Set by councilAuth(): the signed-in member, or null. */
    member?: Member | null;
    /** Set by councilAuth(): the CSRF token for this browser's forms. */
    csrf?: string;
  }
}

/** Anything the generated queries run on: the pool, or a client in tests. */
export type Db = Pick<pg.ClientBase, "query">;

/** The council database, as src/main.ts attaches it (src/lib/rest/application.ts). */
export const councilDb = (req: express.Request): Db =>
  (req as unknown as { deps: { council: Db } }).deps.council;

export const MIN_PASSWORD = 12;
export const MAX_PASSWORD = 256;
export const MAX_NAME = 40;

// ---- Passwords -------------------------------------------------------------

// scrypt at N=2^14, r=8: 16 MB and ~50 ms a hash, under Node's default maxmem.
const SCRYPT = { N: 16384, r: 8, p: 1 } as const;
const KEY_LENGTH = 32;

const derive = (password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> =>
  new Promise((resolve, reject) =>
    scrypt(password.normalize("NFC"), salt, KEY_LENGTH, options, (error, key) =>
      error ? reject(error) : resolve(key)
    )
  );

/** "scrypt$N$r$p$salt$key", salt and key in base64url. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, SCRYPT);
  const { N, r, p } = SCRYPT;
  return ["scrypt", N, r, p, salt.toString("base64url"), key.toString("base64url")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, N, r, p, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !key) return false;
  const expected = Buffer.from(key, "base64url");
  const actual = await derive(password, Buffer.from(salt!, "base64url"), {
    N: Number(N),
    r: Number(r),
    p: Number(p),
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// Checked when the name is unknown, so a wrong name takes as long as a wrong password.
const DUMMY_HASH = hashPassword(randomBytes(16).toString("hex"));
export const verifyNothing = async (password: string): Promise<false> => {
  await verifyPassword(password, await DUMMY_HASH);
  return false;
};

// ---- Tokens ----------------------------------------------------------------

export const hashToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

/** A new random token and the hash to store. */
export function newToken(): { readonly token: string; readonly tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

export const sameToken = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

// ---- Cookies ---------------------------------------------------------------

// __Host-: Secure, Path=/ and no Domain, so a subdomain can't set them.
// Browsers keep Secure cookies on http://localhost, so `npm run dev` works.
export const SESSION_COOKIE = "__Host-council";
export const CSRF_COOKIE = "__Host-csrf";
export const CSRF_FIELD = "_csrf";
export const SESSION_DAYS = 30;

const COOKIE: express.CookieOptions = { httpOnly: true, secure: true, sameSite: "lax", path: "/" };

export function cookies(req: express.Request): ReadonlyMap<string, string> {
  return new Map(
    (req.headers.cookie ?? "").split(";").flatMap((pair) => {
      const at = pair.indexOf("=");
      return at < 0 ? [] : [[pair.slice(0, at).trim(), pair.slice(at + 1).trim()] as const];
    })
  );
}

export function setSessionCookie(res: express.Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, { ...COOKIE, maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000 });
}

export function clearSessionCookie(res: express.Response): void {
  res.clearCookie(SESSION_COOKIE, COOKIE);
}

// ---- Middleware ------------------------------------------------------------

/**
 * Parses form posts (size-limited), checks the CSRF token on every POST, and
 * loads the signed-in member. A deactivated member's session finds no one.
 */
export function councilAuth(): express.RequestHandler[] {
  return [
    express.urlencoded({ extended: false, limit: "16kb" }),
    (req, res, next) => {
      // Double-submit: the form's hidden field must match this browser's cookie.
      const cookie = cookies(req).get(CSRF_COOKIE);
      const csrf = cookie ?? randomBytes(32).toString("base64url");
      if (!cookie) res.cookie(CSRF_COOKIE, csrf, COOKIE);
      res.locals.csrf = csrf;
      if (req.method === "POST") {
        const sent: unknown = (req.body as Record<string, unknown> | undefined)?.[CSRF_FIELD];
        if (!cookie || typeof sent !== "string" || !sameToken(sent, cookie)) {
          res
            .status(403)
            .type("text/plain")
            .send("This form has expired. Go back, reload the page and send it again.\n");
          return;
        }
      }
      next();
    },
    async (req, res, next) => {
      const token = cookies(req).get(SESSION_COOKIE);
      const user = token
        ? await getSessionUser(councilDb(req), { tokenHash: hashToken(token) })
        : null;
      res.locals.member = user
        ? { id: user.id, name: user.displayName, role: user.role as Member["role"] }
        : null;
      if (token && !user) clearSessionCookie(res);
      next();
    },
  ];
}

export const SIGN_IN = "/review/sign-in/";

/** Only a path on this site: never "//elsewhere" or a full URL. */
export const safeNext = (next: unknown, fallback: string): string =>
  typeof next === "string" && /^\/(?![/\\])/.test(next) ? next : fallback;

/** Signed-out visitors are sent to sign in, and back here after. */
export const requireMember: express.RequestHandler = (req, res, next) => {
  if (res.locals.member) {
    next();
  } else if (req.method === "GET") {
    res.redirect(303, `${SIGN_IN}?${new URLSearchParams({ next: req.originalUrl })}`);
  } else {
    res
      .status(403)
      .type("text/plain")
      .send("Sign in first: " + SIGN_IN + "\n");
  }
};

export const requireAdmin: express.RequestHandler[] = [
  requireMember,
  (_req, res, next) => {
    if (res.locals.member?.role === "admin") {
      next();
    } else {
      res
        .status(403)
        .type("text/plain")
        .send(
          "Only council admins can open this page. Return to /review/ or sign in with an admin account.\n"
        );
    }
  },
];

// ---- Rate limiting ---------------------------------------------------------

/**
 * Failed sign-ins per key (an address, a name) in a fixed window.
 * ponytail: in memory, one process; a restart forgets. Move to Postgres if
 * the server ever runs more than one process.
 */
export function failureLimiter(limit: number, windowMs: number, now: () => number = Date.now) {
  const failures = new Map<string, { count: number; until: number }>();
  const live = (key: string) => {
    const entry = failures.get(key);
    if (entry && entry.until <= now()) failures.delete(key);
    return failures.get(key);
  };
  return {
    blocked: (key: string): boolean => (live(key)?.count ?? 0) >= limit,
    fail(key: string): void {
      const entry = live(key);
      failures.set(key, {
        count: (entry?.count ?? 0) + 1,
        until: entry?.until ?? now() + windowMs,
      });
      if (failures.size > 10_000) for (const k of [...failures.keys()]) live(k);
    },
    clear: (key: string): void => void failures.delete(key),
  };
}
