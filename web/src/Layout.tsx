import type { ReactNode } from "react";
import {
  ACCOUNT,
  ATTENTION,
  CONCORDANCE,
  DATA,
  MCP,
  MEMBERS,
  LISTEN,
  READ,
  REVIEW,
  SEARCH,
  SIGN_IN,
  STUDY,
  type Viewer,
} from "./page";
import { Seal } from "./Seal";
import { themeLabel, type Theme } from "./theme";

export const LINKS = {
  read: READ,
  study: STUDY,
  concordance: CONCORDANCE,
  genesis: `${READ}genesis/1/`,
  listen: LISTEN,
  search: SEARCH,
  data: DATA,
  mcp: MCP,
  repo: "https://github.com/openlxx/openlxx.org",
  contributing: "https://github.com/openlxx/openlxx.org/blob/main/CONTRIBUTING.md",
  copyChurch: "https://copy.church/",
  sellingJesus: "https://sellingjesus.org/",
  cc0: "https://creativecommons.org/publicdomain/zero/1.0/",
};

/**
 * Every page's shell: the skip link, the masthead, <main id="main"> and the
 * colophon. On pages the server renders, `viewer` is the signed-in council
 * member or null; prerendered pages leave it out and show neither. `current`
 * is the href of the page's section in the masthead, marked aria-current.
 */
export function Layout({
  children,
  viewer,
  current,
}: {
  children: ReactNode;
  viewer?: Viewer | null;
  current?: string;
}) {
  const here = (href: string) => (href === current ? "page" : undefined);
  const active = (href: string) => (href === current ? "true" : undefined);
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="masthead">
        <a className="wordmark" href="/" aria-label="OpenLXX home">
          <Seal className="seal" />
          <span>
            Open<span>LXX</span>
          </span>
        </a>
        <div className="masthead-mobile-actions">
          <a className="mobile-search" href={LINKS.search}>
            Search
          </a>
          <button
            type="button"
            className="menu-toggle"
            aria-expanded="false"
            aria-controls="site-menu"
          >
            Menu
          </button>
        </div>
        <nav aria-label="Main">
          <ul>
            <li>
              <a href={LINKS.read} aria-current={here(LINKS.read)}>
                Read
              </a>
            </li>
            <li>
              <a href={LINKS.study} aria-current={here(LINKS.study)}>
                Study
              </a>
            </li>
            <li>
              <a href={LINKS.concordance} aria-current={here(LINKS.concordance)}>
                Concordance
              </a>
            </li>
            <li>
              <a href={LINKS.listen} aria-current={here(LINKS.listen)}>
                Hear
              </a>
            </li>
            <li>
              <a href={LINKS.search} aria-current={here(LINKS.search)}>
                Search
              </a>
            </li>
            <li>
              <a href={LINKS.data} aria-current={here(LINKS.data)}>
                Data
              </a>
            </li>
            <li>
              <a href={REVIEW} aria-current={here(REVIEW)}>
                Review
              </a>
            </li>
            {viewer ? (
              <li className="nav-council">
                <a
                  className="attention-link"
                  href={ATTENTION}
                  aria-label={`Needs attention${viewer.attention === undefined ? "" : `, ${viewer.attention}`}`}
                  aria-current={here(ATTENTION)}
                >
                  Needs attention
                  {viewer.attention ? <span className="count">{viewer.attention}</span> : null}
                </a>
              </li>
            ) : null}
            {viewer?.admin ? (
              <li className="nav-council">
                <a href={MEMBERS} aria-current={here(MEMBERS)}>
                  Members
                </a>
              </li>
            ) : null}
            {viewer ? (
              <li className="nav-council">
                <a className="button me" href={ACCOUNT} aria-current={here(ACCOUNT)}>
                  {viewer.name}
                </a>
              </li>
            ) : viewer === null ? (
              <li className="nav-council">
                <a className="button signin" href={SIGN_IN}>
                  Council members sign in
                </a>
              </li>
            ) : null}
          </ul>
        </nav>
        <ThemeToggle />
        <dialog id="site-menu" className="site-menu" aria-label="Site navigation">
          <div className="site-menu-inner">
            <div className="site-menu-head">
              <span className="site-menu-title">
                Open<span>LXX</span>
              </span>
              <div className="site-menu-actions">
                <ThemeToggle />
                <button type="button" className="close" data-menu-close aria-label="Close menu">
                  <svg
                    viewBox="0 0 16 16"
                    width="16"
                    height="16"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2" />
                  </svg>
                </button>
              </div>
            </div>
            <div className="site-menu-groups">
              <section className="site-menu-group" aria-labelledby="menu-scripture">
                <h2 id="menu-scripture">Scripture</h2>
                <ul>
                  <li>
                    <a href={LINKS.read} data-current={active(LINKS.read)}>
                      Read
                    </a>
                  </li>
                  <li>
                    <a href={LINKS.study} data-current={active(LINKS.study)}>
                      Study
                    </a>
                  </li>
                  <li>
                    <a href={LINKS.concordance} data-current={active(LINKS.concordance)}>
                      Concordance
                    </a>
                  </li>
                  <li>
                    <a href={LINKS.listen} data-current={active(LINKS.listen)}>
                      Hear
                    </a>
                  </li>
                  <li>
                    <a href={LINKS.search} data-current={active(LINKS.search)}>
                      Search
                    </a>
                  </li>
                </ul>
              </section>
              <section className="site-menu-group" aria-labelledby="menu-council">
                <h2 id="menu-council">Council</h2>
                <ul>
                  <li>
                    <a href={REVIEW} data-current={active(REVIEW)}>
                      Review
                    </a>
                  </li>
                  {viewer ? (
                    <li>
                      <a
                        className="attention-link"
                        href={ATTENTION}
                        data-current={active(ATTENTION)}
                      >
                        Needs attention
                        {viewer.attention ? (
                          <span className="count">{viewer.attention}</span>
                        ) : null}
                      </a>
                    </li>
                  ) : null}
                  {viewer?.admin ? (
                    <li>
                      <a href={MEMBERS} data-current={active(MEMBERS)}>
                        Members
                      </a>
                    </li>
                  ) : null}
                  {viewer ? (
                    <li>
                      <a href={ACCOUNT} data-current={active(ACCOUNT)}>
                        {viewer.name}
                      </a>
                    </li>
                  ) : viewer === null ? (
                    <li>
                      <a href={SIGN_IN}>Sign in</a>
                    </li>
                  ) : null}
                </ul>
              </section>
              <section className="site-menu-group" aria-labelledby="menu-project">
                <h2 id="menu-project">Project</h2>
                <ul>
                  <li>
                    <a href={LINKS.data} data-current={active(LINKS.data)}>
                      Data &amp; API
                    </a>
                  </li>
                  <li>
                    <a href={LINKS.mcp} data-current={active(LINKS.mcp)}>
                      MCP
                    </a>
                  </li>
                  <li>
                    <a href={LINKS.repo}>GitHub</a>
                  </li>
                </ul>
              </section>
            </div>
          </div>
        </dialog>
      </header>

      <main id="main">{children}</main>

      <footer className="colophon">
        <p>
          <b>Dedication.</b> To the extent possible under law, the authors have dedicated all
          copyright and related rights in the Greek Source Bible (the translation, the
          transcription, the notes and all of its data) to the public domain worldwide under{" "}
          <a href={LINKS.cc0}>CC0 1.0</a>. No permission or attribution is needed. The software is
          MIT-0.
        </p>
        <p>
          OpenLXX · openlxx.org · <a href={LINKS.repo}>GitHub</a> · Also called the New James
          Version, the NJV.
        </p>
      </footer>
    </>
  );
}

const THEME_ICONS: Readonly<Record<Theme, ReactNode>> = {
  light: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </>
  ),
  dark: <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />,
  system: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
    </>
  ),
};

/**
 * The theme button (#398), in the masthead and the menu. It holds every
 * state's icon and name; styles.css shows the one <html data-theme> calls
 * for, so every copy stays in step with no script and no hydration mismatch.
 * main.tsx (wireTheme) cycles the theme on a press.
 */
function ThemeToggle() {
  return (
    <button type="button" className="theme-toggle" data-theme-toggle>
      {(["light", "dark", "system"] as const).map((theme) => (
        <span key={theme} className="theme-state" data-show={theme}>
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
          >
            {THEME_ICONS[theme]}
          </svg>
          <span className="visually-hidden">{themeLabel(theme)}</span>
        </span>
      ))}
    </button>
  );
}
