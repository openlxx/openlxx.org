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
    <p className="error" id="form-error" role="alert">
      {error}
    </p>
  ) : null;

// The council's terms (#176), the owner's points, awaiting the owner's final
// wording. Changing them means a new TERMS_VERSION in src/council/accounts.ts.
const Terms = () => (
  <section className="terms" aria-labelledby="terms-heading">
    <h2 id="terms-heading">The council’s terms</h2>
    <p>
      The Greek Source Bible is rendered from the Greek of the Septuagint alone. As a member of the
      review council, you agree that in your comments, edits and approvals you will not at all:
    </p>
    <ul>
      <li>
        consult or cite the Masoretic Text, or any Hebrew text, Hebrew lexicon or Hebrew-based
        reading, to support a rendering;
      </li>
      <li>consult or cite Latin translations (the Vulgate or any other);</li>
      <li>consult or cite existing Bible translations in any language;</li>
      <li>
        rely on your own memory of how a verse reads in another translation as the basis for your
        readable rendering of it.
      </li>
    </ul>
    <p>
      The whole point of this project is an entirely Greek-based source, made in isolation from
      these other things. If anyone wishes to harmonize it with the Hebrew or with other
      translations later, they should use our outputs to do so; we will not do it for them. For the
      same reason, the project’s Greek lexicon is being continuously reviewed to make sure its
      definitions follow these rules.
    </p>
    <p>
      If you are not comfortable with these rules, you can’t be part of the review council, but you
      are welcome to use everything we collect and publish.
    </p>
  </section>
);

type JoinField = "name" | "password" | "cc0" | "terms";

function joinInvalid(a: Extract<Account, { form: "join" }>): JoinField | null {
  if (a.invalid) return a.invalid;
  if (!a.error) return null;
  if (/\bpassword\b/i.test(a.error)) return "password";
  if (/\bCC0\b/i.test(a.error)) return "cc0";
  if (/\bterms\b/i.test(a.error)) return "terms";
  return "name";
}

const NewPassword = ({ invalid }: { invalid?: boolean }) => (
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
      aria-invalid={invalid || undefined}
      aria-describedby={invalid ? "password-hint form-error" : "password-hint"}
      autoFocus={invalid || undefined}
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
        <form method="post" className="account-form" data-submit-guard="">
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
    case "join": {
      const bad = joinInvalid(a);
      return (
        <form method="post" className="account-form" data-submit-guard="">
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
              aria-invalid={bad === "name" || undefined}
              aria-describedby={bad === "name" ? "name-hint form-error" : "name-hint"}
              autoFocus={bad === "name" || undefined}
            />
          </div>
          <NewPassword invalid={bad === "password"} />
          <ConfirmPassword error={a.confirmError} />
          <div className="field">
            <label className="check">
              <input
                type="checkbox"
                name="cc0"
                value="yes"
                required
                defaultChecked={a.cc0}
                aria-invalid={bad === "cc0" || undefined}
                aria-describedby={bad === "cc0" ? "form-error" : undefined}
                autoFocus={bad === "cc0" || undefined}
              />{" "}
              <span>
                I dedicate my versions and comments to the public domain under CC0 1.0, and I
                understand they are public, with my display name.
              </span>
            </label>
          </div>
          <Terms />
          <div className="field">
            <label className="check">
              <input
                type="checkbox"
                name="terms"
                value="yes"
                required
                defaultChecked={a.terms}
                aria-invalid={bad === "terms" || undefined}
                aria-describedby={bad === "terms" ? "form-error" : undefined}
                autoFocus={bad === "terms" || undefined}
              />{" "}
              <span>I agree to the council’s terms above.</span>
            </label>
          </div>
          <Problem error={a.error} />
          <button type="submit" className="button primary">
            Join
          </button>
        </form>
      );
    }
    case "reset":
      return (
        <form method="post" className="account-form" data-submit-guard="">
          <p className="lede">For {a.name}. Saving it signs you out everywhere else.</p>
          <Csrf token={a.csrf} />
          <NewPassword invalid={Boolean(a.error)} />
          <ConfirmPassword error={a.confirmError} />
          <Problem error={a.error} />
          <button type="submit" className="button primary">
            Save password
          </button>
        </form>
      );
    case "account":
      return (
        <form method="post" action={SIGN_OUT} className="account-form" data-submit-guard="">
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
