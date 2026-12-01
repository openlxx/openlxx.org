// The review council's account pages (#115): join by invite, sign in, set a
// new password by reset link, and the member's own page with sign-out. Plain
// forms the server answers (src/council/accounts.ts); nothing hydrates. Each
// form posts back to its own address, so a sign-in keeps its ?next=.
import type { Account } from "./page";
import { MIN_PASSWORD, REVIEW, SIGN_IN, SIGN_OUT } from "./page";
import { Crumbs } from "./Reading";

export const ACCOUNT_TITLES: Record<Account["form"], string> = {
  "sign-in": "Sign in",
  join: "Join the review council",
  reset: "Choose a new password",
  account: "Your council account",
  gone: "This link no longer works",
};

const Csrf = ({ token }: { token: string }) => <input type="hidden" name="_csrf" value={token} />;

const Problem = ({ error }: { error?: string }) =>
  error ? (
    <p className="error" role="alert">
      {error}
    </p>
  ) : null;

const NewPassword = () => (
  <div className="field">
    <label htmlFor="password">Password</label>
    <p className="hint" id="password-hint">
      At least {MIN_PASSWORD} characters.
    </p>
    <input
      id="password"
      name="password"
      type="password"
      autoComplete="new-password"
      required
      minLength={MIN_PASSWORD}
      aria-describedby="password-hint"
    />
  </div>
);

// A second box to confirm the new password (#175). When it was refused, its
// error sits under it and the focus starts there.
const ConfirmPassword = ({ error }: { error?: string }) => (
  <div className="field">
    <label htmlFor="confirm">Confirm password</label>
    <input
      id="confirm"
      name="confirm"
      type="password"
      autoComplete="new-password"
      required
      minLength={MIN_PASSWORD}
      {...(error && { "aria-invalid": true, "aria-describedby": "confirm-error", autoFocus: true })}
    />
    {error && (
      <p className="error" id="confirm-error">
        {error}
      </p>
    )}
  </div>
);

function Form({ account: a }: { account: Account }) {
  switch (a.form) {
    case "sign-in":
      return (
        <form method="post" className="account-form">
          <p className="lede">
            For council members. Everyone can read the review pages without signing in.
          </p>
          <Csrf token={a.csrf} />
          <div className="field">
            <label htmlFor="name">Display name</label>
            <input
              id="name"
              name="name"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              defaultValue={a.name}
            />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </div>
          <Problem error={a.error} />
          <button type="submit" className="button primary">
            Sign in
          </button>
          <p className="hint">
            Forgot your password? Ask an admin for a reset link. Want to join? The council is by
            invitation.
          </p>
        </form>
      );
    case "join":
      return (
        <form method="post" className="account-form">
          <p className="lede">
            {a.invitedBy ? `${a.invitedBy} invited you` : "You are invited"} to help write the
            readable English of the Greek Source Bible.
          </p>
          <Csrf token={a.csrf} />
          <div className="field">
            <label htmlFor="name">Display name</label>
            <p className="hint" id="name-hint">
              Shown beside everything you write. You sign in with it.
            </p>
            <input
              id="name"
              name="name"
              type="text"
              autoComplete="username"
              required
              maxLength={40}
              defaultValue={a.name}
              aria-describedby="name-hint"
            />
          </div>
          <NewPassword />
          <ConfirmPassword error={a.confirmError} />
          <div className="field">
            <label className="check">
              <input type="checkbox" name="cc0" value="yes" required />{" "}
              <span>
                I dedicate my versions and comments to the public domain under CC0 1.0, and I
                understand they are public, with my display name.
              </span>
            </label>
          </div>
          <Problem error={a.error} />
          <button type="submit" className="button primary">
            Join
          </button>
        </form>
      );
    case "reset":
      return (
        <form method="post" className="account-form">
          <p className="lede">For {a.name}. Saving it signs you out everywhere else.</p>
          <Csrf token={a.csrf} />
          <NewPassword />
          <ConfirmPassword error={a.confirmError} />
          <Problem error={a.error} />
          <button type="submit" className="button primary">
            Save password
          </button>
        </form>
      );
    case "account":
      return (
        <form method="post" action={SIGN_OUT} className="account-form">
          <p className="lede">
            Signed in as <b>{a.name}</b>
            {a.admin ? ", an admin" : ""}.
          </p>
          <Csrf token={a.csrf} />
          <button type="submit" className="button">
            Sign out
          </button>
        </form>
      );
    case "gone":
      return (
        <div className="account-form">
          <p className="lede">
            {a.link === "invite"
              ? "This invite link has been used or has expired. An invite works once, for 7 days; ask the admin who sent it for a new one."
              : "This reset link has been used or has expired. A reset link works once, for 3 days; ask an admin for a new one."}
          </p>
          <p>
            <a href={SIGN_IN}>Sign in</a>
          </p>
        </div>
      );
  }
}

export function AccountPage({ account }: { account: Account }) {
  return (
    <div className="reading account">
      <Crumbs root={{ href: REVIEW, label: "Review" }} />
      <h1>{ACCOUNT_TITLES[account.form]}</h1>
      <Form account={account} />
    </div>
  );
}
