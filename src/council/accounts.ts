// The council's account pages (#115), all plain forms under /review/:
//
//   GET/POST /review/join/<token>    turn an invite into an account
//   GET/POST /review/sign-in/        sign in (?next= a path to go back to)
//   POST     /review/sign-out/
//   GET/POST /review/reset/<token>   choose a new password from a reset link
//   GET      /review/account/        who is signed in, with sign-out
//
// Mount behind councilAuth() (src/council/auth.ts), which parses the form,
// checks its CSRF token and loads the member.

import express from "express";
import type { RenderPage, Viewer } from "../lib/site.js";
import {
  clearSessionCookie,
  cookies,
  councilDb,
  failureLimiter,
  hashPassword,
  hashToken,
  MAX_NAME,
  MAX_PASSWORD,
  MIN_PASSWORD,
  newToken,
  requireMember,
  safeNext,
  SESSION_COOKIE,
  setSessionCookie,
  verifyNothing,
  verifyPassword,
  type Db,
  type Member,
} from "./auth.js";
import {
  createSession,
  deleteSession,
  getInvite,
  getPasswordReset,
  joinWithInvite,
  resetPassword,
} from "./queries/accounts_sql.js";
import { getUserByDisplayName } from "./queries/users_sql.js";

export const ACCOUNT = "/review/account/";
/** Where joining, signing in and a reset land when there is no ?next=: the council hub (#145). */
const HUB = "/review/";

/** Which wording of the council's terms (#176, in web/src/Account.tsx) a member agrees to. Change it with the wording. */
export const TERMS_VERSION = "2026-12-01";

const WRONG = "That name and password don’t match. Check both, or ask an admin for a reset link.";
const TOO_MANY =
  "Too many failed sign-ins. Wait 15 minutes and try again, or ask an admin for a reset link.";

type Account = Record<string, unknown> & { form: string };

/** The header's member, with what needs them when it was counted (#121). */
export const viewer = ({
  member,
  attention,
}: {
  readonly member?: Member | null;
  readonly attention?: number;
}): Viewer | null =>
  member
    ? {
        name: member.name,
        admin: member.role === "admin",
        ...(attention !== undefined && { attention }),
      }
    : null;

const field = (req: express.Request, name: string): string => {
  const value: unknown = (req.body as Record<string, unknown> | undefined)?.[name];
  return typeof value === "string" ? value : "";
};

/** Why a display name can't be used, or null. */
export function nameProblem(name: string): string | null {
  if (!name) return "Choose a display name.";
  if (name.length > MAX_NAME) return `A display name can be at most ${MAX_NAME} characters.`;
  if (/\p{C}/u.test(name))
    return "A display name can only have letters, numbers, spaces and punctuation.";
  return null;
}

/** Why a new password can't be used, or null. */
export function passwordProblem(password: string): string | null {
  if (password.length < MIN_PASSWORD)
    return `Choose a password of at least ${MIN_PASSWORD} characters.`;
  if (password.length > MAX_PASSWORD)
    return `A password can be at most ${MAX_PASSWORD} characters.`;
  return null;
}

const MISMATCH = "The passwords don’t match. Type the same password in both boxes.";

/** Why the confirm box doesn't confirm the new password, or null (#175). */
export const confirmProblem = (password: string, confirm: string): string | null =>
  !confirm ? "Type the same password again to confirm it." : confirm === password ? null : MISMATCH;

async function signIn(db: Db, res: express.Response, userId: number): Promise<void> {
  const { token, tokenHash } = newToken();
  await createSession(db, { tokenHash, userId });
  setSessionCookie(res, token);
}

export interface AccountsOptions {
  readonly render: RenderPage;
  /** Failed sign-ins allowed per address and per name in 15 minutes. */
  readonly perAddress?: number;
  readonly perName?: number;
}

export function accountsRouter({
  render,
  perAddress = 20,
  perName = 10,
}: AccountsOptions): express.Router {
  const windowMs = 15 * 60 * 1000;
  const byAddress = failureLimiter(perAddress, windowMs);
  const byName = failureLimiter(perName, windowMs);

  const page = (res: express.Response, account: Account, status = 200): void => {
    res
      .status(status)
      .set("Cache-Control", "no-store")
      .type("html")
      .send(render({ kind: "account", account }, viewer(res.locals)));
  };
  // A link's token is in its address: never send it on to another site.
  const linkPage = (res: express.Response, account: Account, status = 200): void => {
    res.set("Referrer-Policy", "no-referrer");
    page(res, account, status);
  };

  return express
    .Router()
    .get("/sign-in/", (req, res) => {
      if (res.locals.member) {
        res.redirect(303, safeNext(req.query.next, HUB));
        return;
      }
      page(res, { form: "sign-in", csrf: res.locals.csrf, name: "" });
    })
    .post("/sign-in/", async (req, res) => {
      const name = field(req, "name").trim().normalize("NFC");
      const password = field(req, "password");
      const address = `address:${req.ip}`;
      const nameKey = `name:${name.toLowerCase()}`;
      const again = (error: string, status: number) =>
        page(res, { form: "sign-in", csrf: res.locals.csrf, name, error }, status);
      if (byAddress.blocked(address) || byName.blocked(nameKey)) {
        again(TOO_MANY, 429);
        return;
      }
      const db = councilDb(req);
      const user = await getUserByDisplayName(db, { displayName: name });
      const ok =
        user && user.active && password.length <= MAX_PASSWORD
          ? await verifyPassword(password, user.passwordHash)
          : await verifyNothing(password.slice(0, MAX_PASSWORD));
      if (!ok || !user) {
        byAddress.fail(address);
        byName.fail(nameKey);
        again(WRONG, 401);
        return;
      }
      byName.clear(nameKey);
      await signIn(db, res, user.id);
      res.redirect(303, safeNext(req.query.next, HUB));
    })
    .post("/sign-out/", async (req, res) => {
      const token = cookies(req).get(SESSION_COOKIE);
      if (token) await deleteSession(councilDb(req), { tokenHash: hashToken(token) });
      clearSessionCookie(res);
      res.redirect(303, "/");
    })
    .get("/account/", requireMember, (_req, res) => {
      const member = res.locals.member!;
      page(res, {
        form: "account",
        csrf: res.locals.csrf,
        name: member.name,
        admin: member.role === "admin",
      });
    })
    .get("/join/:token", async (req, res) => {
      const invite = await getInvite(councilDb(req), { tokenHash: hashToken(req.params.token) });
      if (!invite) {
        linkPage(res, { form: "gone", link: "invite" }, 410);
        return;
      }
      linkPage(res, {
        form: "join",
        csrf: res.locals.csrf,
        name: "",
        invitedBy: invite.invitedByName,
      });
    })
    .post("/join/:token", async (req, res) => {
      const db = councilDb(req);
      const tokenHash = hashToken(req.params.token);
      const invite = await getInvite(db, { tokenHash });
      if (!invite) {
        linkPage(res, { form: "gone", link: "invite" }, 410);
        return;
      }
      const name = field(req, "name").trim().normalize("NFC");
      const password = field(req, "password");
      const cc0 = field(req, "cc0") === "yes";
      const terms = field(req, "terms") === "yes";
      const again = (error?: string, confirmError?: string, invalid?: "terms") =>
        linkPage(
          res,
          {
            form: "join",
            csrf: res.locals.csrf,
            name,
            invitedBy: invite.invitedByName,
            cc0,
            terms,
            error,
            confirmError,
            ...(invalid && { invalid }),
          },
          400
        );
      const taken = `The name ${name} is taken. Choose another.`;
      const problem =
        nameProblem(name) ??
        ((await getUserByDisplayName(db, { displayName: name })) ? taken : null) ??
        passwordProblem(password) ??
        (cc0 ? null : "Agree to the CC0 dedication to join.");
      if (problem) {
        again(problem);
        return;
      }
      const unconfirmed = confirmProblem(password, field(req, "confirm"));
      if (unconfirmed) {
        again(undefined, unconfirmed);
        return;
      }
      if (!terms) {
        again("Agree to the council’s terms to join.", undefined, "terms");
        return;
      }
      const user = await joinWithInvite(db, {
        tokenHash,
        displayName: name,
        passwordHash: await hashPassword(password),
        termsVersion: TERMS_VERSION,
      }).catch((error: { code?: string }) => {
        // Taken by another request since the check above.
        if (error.code === "23505") return "taken" as const;
        throw error;
      });
      if (user === "taken") {
        again(taken);
      } else if (!user) {
        // Spent by another request between the two queries.
        linkPage(res, { form: "gone", link: "invite" }, 410);
      } else {
        await signIn(db, res, user.id);
        res.redirect(303, HUB);
      }
    })
    .get("/reset/:token", async (req, res) => {
      const reset = await getPasswordReset(councilDb(req), {
        tokenHash: hashToken(req.params.token),
      });
      if (!reset) {
        linkPage(res, { form: "gone", link: "reset" }, 410);
        return;
      }
      linkPage(res, { form: "reset", csrf: res.locals.csrf, name: reset.displayName });
    })
    .post("/reset/:token", async (req, res) => {
      const db = councilDb(req);
      const tokenHash = hashToken(req.params.token);
      const reset = await getPasswordReset(db, { tokenHash });
      if (!reset) {
        linkPage(res, { form: "gone", link: "reset" }, 410);
        return;
      }
      const password = field(req, "password");
      const problem = passwordProblem(password);
      const unconfirmed = problem ? null : confirmProblem(password, field(req, "confirm"));
      if (problem || unconfirmed) {
        linkPage(
          res,
          {
            form: "reset",
            csrf: res.locals.csrf,
            name: reset.displayName,
            error: problem ?? undefined,
            confirmError: unconfirmed ?? undefined,
          },
          400
        );
        return;
      }
      const user = await resetPassword(db, {
        tokenHash,
        passwordHash: await hashPassword(password),
      });
      if (!user) {
        linkPage(res, { form: "gone", link: "reset" }, 410);
        return;
      }
      await signIn(db, res, user.id);
      res.redirect(303, HUB);
    });
}
