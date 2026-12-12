import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "./src/App.js";
import type { Page } from "./src/page.js";

const page = (items: Extract<Page, { kind: "attention" }>["attention"]["items"]): Page => ({
  kind: "attention",
  attention: { members: 5, items },
});

describe("needs attention", () => {
  it("links the header to the page with the count, for members only", () => {
    const html = renderToString(
      <App page={page([])} viewer={{ name: "Basil", admin: false, attention: 3 }} />
    );
    expect(html).toContain('href="/review/attention/" aria-label="Needs attention, 3"');
    expect(html).toContain('<span class="count">3</span>');
    const none = renderToString(
      <App page={page([])} viewer={{ name: "Basil", admin: false, attention: 0 }} />
    );
    expect(none).not.toContain('class="count"');
    expect(renderToString(<App page={page([])} viewer={null} />)).not.toContain(
      "/review/attention/"
    );
  });

  it("lists the four groups, each item a link to its verse", () => {
    const html = renderToString(
      <App
        page={page([
          {
            kind: "thread",
            verse: "Genesis 1:2",
            href: "/review/genesis/1/2/#thread-7",
            at: "2026-11-27T12:00:00Z",
            layer: "greek",
            quote: "ἀκατασκεύαστος",
            who: "Anna",
          },
          {
            kind: "superseded",
            verse: "Genesis 1:2",
            href: "/review/genesis/1/2/",
            at: "2026-11-27T12:00:00Z",
            number: 4,
            approved: 3,
            who: "Dorothea",
          },
          {
            kind: "waiting",
            verse: "Genesis 1:3",
            href: "/review/genesis/1/3/",
            at: "2026-11-27T12:00:00Z",
            number: 1,
            approvals: 4,
          },
          {
            kind: "align",
            verse: "Genesis 1:4",
            href: "/review/genesis/1/4/#align",
            at: "2026-11-27T12:00:00Z",
            number: 2,
            who: "Clement",
          },
        ])}
        viewer={{ name: "Basil", admin: false, attention: 3 }}
      />
    );
    expect(html).toContain("New replies in your threads");
    const text = html.replace(/<!-- -->/g, "");
    expect(text).toContain('href="/review/genesis/1/2/#thread-7">Genesis 1:2 · <q lang="grc">');
    expect(html).toContain("Anna replied · Nov 27, 2026");
    expect(html).toContain("you approved v3");
    expect(html).toContain("v4 by Dorothea");
    expect(html).toContain("4 of 5 approved · you are the last one");
    expect(text).toContain(
      '<h2 id="align">Waiting for an alignment <span class="count">1</span></h2>'
    );
    expect(text).toContain('href="/review/genesis/1/4/#align">Genesis 1:4 · align v2</a>');
    expect(html).not.toContain("Nothing needs you");
  });

  it("says when nothing needs the member", () => {
    const html = renderToString(<App page={page([])} viewer={{ name: "Basil", admin: false }} />);
    expect(html).toContain("Nothing needs you right now.");
    expect(html).toContain('<a href="/review/">Browse books in review</a>');
    expect(html).toContain('aria-label="Breadcrumb"><ol><li><a href="/review/">Review</a>');
    expect(html).not.toContain("Waiting for your approval");
  });
});
