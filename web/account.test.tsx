import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "./src/App.js";
import type { Page } from "./src/page.js";

const join: Page = {
  kind: "account",
  account: {
    form: "join",
    csrf: "t0ken",
    name: "",
    invitedBy: "Anna",
    error: "Choose a display name.",
  },
};

const CRUMB = '<nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="/review/">Review</a>';

function hasTag(html: string, tag: string, attrs: string[]): boolean {
  const tags = html.match(new RegExp(`<${tag}\\b[^>]*>`, "g")) ?? [];
  return tags.some((t) => attrs.every((a) => t.includes(a)));
}

describe("council account pages", () => {
  it("draws the join form as a plain post with its CSRF token and the CC0 agreement", () => {
    const html = renderToString(<App page={join} viewer={null} />);
    expect(
      hasTag(html, "form", ['method="post"', 'class="account-form"', 'data-submit-guard=""'])
    ).toBe(true);
    expect(html).toContain('name="_csrf" value="t0ken"');
    expect(
      hasTag(html, "input", ['type="checkbox"', 'name="cc0"', 'required=""', 'value="yes"'])
    ).toBe(true);
    expect(
      hasTag(html, "input", [
        'type="password"',
        'autoComplete="new-password"',
        'required=""',
        'minLength="12"',
      ])
    ).toBe(true);
    expect(
      hasTag(html, "input", [
        'id="name"',
        'aria-invalid="true"',
        'aria-describedby="name-hint form-error"',
        'autofocus=""',
      ])
    ).toBe(true);
    expect(html).toContain('role="alert">Choose a display name.');
    expect(html).toContain("Anna invited you");
    expect(html).toContain(CRUMB);
  });

  it("asks for the password twice and ties a mismatch to the confirm field (#175)", () => {
    const html = renderToString(
      <App
        page={{
          kind: "account",
          account: { form: "reset", csrf: "t0ken", name: "Anna", confirmError: "Try again." },
        }}
        viewer={null}
      />
    );
    expect(html).toContain('<label for="confirm">Confirm password</label>');
    expect(
      hasTag(html, "input", [
        'id="confirm"',
        'name="confirm"',
        'type="password"',
        'autoComplete="new-password"',
        'required=""',
        'minLength="12"',
        'aria-invalid="true"',
        'aria-describedby="confirm-error"',
        'autofocus=""',
      ])
    ).toBe(true);
    expect(html).toContain('id="confirm-error">Try again.</p>');
    expect(html).not.toContain('role="alert"');
    const resetBad = renderToString(
      <App
        page={{
          kind: "account",
          account: {
            form: "reset",
            csrf: "t0ken",
            name: "Anna",
            error: "Choose a password of at least 12 characters.",
          },
        }}
        viewer={null}
      />
    );
    expect(
      hasTag(resetBad, "input", [
        'id="password"',
        'aria-invalid="true"',
        'aria-describedby="password-hint form-error"',
        'autofocus=""',
      ])
    ).toBe(true);
    const plain = renderToString(
      <App
        page={{
          kind: "account",
          account: { form: "join", csrf: "t0ken", name: "", invitedBy: "Anna" },
        }}
        viewer={null}
      />
    );
    expect(plain).toContain('id="confirm"');
    expect(plain).not.toContain("aria-invalid");
  });

  it("shows the terms in full with a required box, and ties a refusal to it", () => {
    const html = renderToString(<App page={join} viewer={null} />);
    expect(html).toContain('<h2 id="terms-heading">The council’s terms</h2>');
    expect(html).toContain("consult or cite the Masoretic Text");
    expect(
      hasTag(html, "input", ['type="checkbox"', 'name="terms"', 'required=""', 'value="yes"'])
    ).toBe(true);

    const refused = renderToString(
      <App
        page={{
          kind: "account",
          account: {
            form: "join",
            csrf: "t0ken",
            name: "Basil",
            invitedBy: null,
            cc0: true,
            terms: false,
            error: "Agree to the council’s terms to join.",
            invalid: "terms",
          },
        }}
        viewer={null}
      />
    );
    expect(
      hasTag(refused, "input", [
        'type="checkbox"',
        'name="cc0"',
        'required=""',
        'checked=""',
        'value="yes"',
      ])
    ).toBe(true);
    expect(
      hasTag(refused, "input", [
        'type="checkbox"',
        'name="terms"',
        'required=""',
        'aria-invalid="true"',
        'aria-describedby="form-error"',
        'autofocus=""',
        'value="yes"',
      ])
    ).toBe(true);
    expect(refused).toContain('id="form-error" role="alert">Agree to the council’s terms to join.');
    expect(refused).toContain('value="Basil"');

    const cc0Bad = renderToString(
      <App
        page={{
          kind: "account",
          account: {
            form: "join",
            csrf: "t0ken",
            name: "Basil",
            invitedBy: null,
            cc0: false,
            error: "Agree to the CC0 dedication to join.",
          },
        }}
        viewer={null}
      />
    );
    expect(
      hasTag(cc0Bad, "input", [
        'type="checkbox"',
        'name="cc0"',
        'aria-invalid="true"',
        'aria-describedby="form-error"',
        'autofocus=""',
      ])
    ).toBe(true);
  });

  it("shows the sign-in link when signed out, the name when signed in, and neither when prerendered", () => {
    expect(renderToString(<App page={join} viewer={null} />)).toContain(
      '<a class="button signin" href="/review/sign-in/">Council members sign in</a>'
    );
    const signedIn = renderToString(<App page={join} viewer={{ name: "Basil", admin: false }} />);
    expect(signedIn).toContain('<a class="button me" href="/review/account/">Basil</a>');
    expect(signedIn).not.toContain("Council members sign in");
    expect(renderToString(<App page={join} />)).not.toContain("Council members sign in");
  });
});

it("marks the page's section in the masthead with aria-current (#223)", () => {
  const html = renderToString(<App page={join} viewer={null} />);
  expect(html).not.toContain('aria-current="page"');
  const account: Page = {
    kind: "account",
    account: { form: "account", csrf: "t", name: "Basil", admin: false },
  };
  const mine = renderToString(<App page={account} viewer={{ name: "Basil", admin: false }} />);
  expect(mine).toContain('href="/review/account/" aria-current="page">Basil</a>');
  expect(mine.match(/aria-current="page"/g)).toHaveLength(1);
});

describe("council members page", () => {
  const page: Page = {
    kind: "members",
    members: {
      csrf: "t0ken",
      members: [
        {
          id: 1,
          name: "Anna",
          role: "admin",
          active: true,
          lastSeen: "2026-11-30T12:00:00Z",
          waiting: 3,
        },
        { id: 2, name: "Felix", role: "member", active: false, lastSeen: null, waiting: null },
      ],
      invites: [
        {
          id: 7,
          role: "member",
          note: "Theodora",
          invitedBy: "Anna",
          expires: "2026-12-07T00:00:00Z",
        },
      ],
      link: { kind: "reset", name: "Anna", href: "https://openlxx.org/review/reset/abc" },
    },
  };

  it("draws each action as a plain post with its CSRF token, and the new link once", () => {
    const html = renderToString(<App page={page} viewer={{ name: "Anna", admin: true }} />);
    expect(html).toContain(CRUMB);
    expect(html).toContain('href="/review/members/" aria-current="page">Members</a>');
    expect(html).toContain(
      '<div class="table-scroll" role="region" aria-label="Council members" tabindex="0">'
    );
    expect(html).toContain('<div class="panel new-link">');
    expect(html).not.toContain('<div class="panel new-link" role="status">');
    expect(
      hasTag(html, "form", [
        'method="post"',
        'action="/review/members/1/reset"',
        'data-submit-guard=""',
      ])
    ).toBe(true);
    expect(html).toContain("Create reset link");
    expect(html).toContain('name="change" value="make-member"');
    expect(html).toContain('data-confirm="Remove admin privileges from Anna?"');
    expect(html).toContain('data-confirm="Deactivate Anna?');
    expect(html).toContain('class="text-button danger"');
    expect(
      hasTag(html, "form", ['method="post"', 'action="/review/members/2"', 'data-submit-guard=""'])
    ).toBe(true);
    expect(html).toContain('name="change" value="reactivate"');
    expect(html).not.toContain("/review/members/2/reset");
    expect(html).toContain('action="/review/members/invites/7/revoke"');
    expect(html).toContain('data-confirm="Revoke the invite for Theodora?');
    expect(html).toContain("Dec 7, 2026");
    expect(html).toContain("Waiting on them");
    expect(html).toContain('data-label="Waiting">3 verses</td>');
    expect(html).toContain('data-label="Waiting">Not counted</td>');
    expect(html).toMatch(/readonly="".*value="https:\/\/openlxx.org\/review\/reset\/abc"/i);
    expect(html.match(/name="_csrf" value="t0ken"/g)).toHaveLength(6);
    expect(html).toMatch(/1<!-- --> active <!-- -->member<!-- -->\./);
  });

  it("shows the Members link only to admins", () => {
    expect(
      renderToString(<App page={join} viewer={{ name: "Basil", admin: false }} />)
    ).not.toContain("/review/members/");
  });
});
