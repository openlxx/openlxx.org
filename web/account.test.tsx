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

describe("council account pages", () => {
  it("draws the join form as a plain post with its CSRF token and the CC0 agreement", () => {
    const html = renderToString(<App page={join} viewer={null} />);
    expect(html).toContain('<form method="post"');
    expect(html).toContain('name="_csrf" value="t0ken"');
    expect(html).toContain('<input type="checkbox" name="cc0" required="" value="yes"/>');
    expect(html).toMatch(/type="password" autoComplete="new-password" required="" minLength="12"/);
    expect(html).toContain('role="alert">Choose a display name.');
    expect(html).toContain("Anna invited you");
  });

  it("shows the sign-in link when signed out, the name when signed in, and neither when prerendered", () => {
    expect(renderToString(<App page={join} viewer={null} />)).toContain("Council members sign in");
    const signedIn = renderToString(<App page={join} viewer={{ name: "Basil", admin: false }} />);
    expect(signedIn).toContain('href="/review/account/">Basil</a>');
    expect(signedIn).not.toContain("Council members sign in");
    expect(renderToString(<App page={join} />)).not.toContain("Council members sign in");
  });
});
