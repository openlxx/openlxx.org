import type { ReactNode } from "react";
import {
  ACCOUNT,
  ATTENTION,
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

export const LINKS = {
  read: READ,
  study: STUDY,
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
            <li>
              <a href={LINKS.repo}>GitHub</a>
            </li>
            {viewer ? (
              <li>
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
              <li>
                <a href={MEMBERS} aria-current={here(MEMBERS)}>
                  Members
                </a>
              </li>
            ) : null}
            {viewer ? (
              <li>
                <a className="button me" href={ACCOUNT} aria-current={here(ACCOUNT)}>
                  {viewer.name}
                </a>
              </li>
            ) : viewer === null ? (
              <li>
                <a className="button signin" href={SIGN_IN}>
                  Council members sign in
                </a>
              </li>
            ) : null}
          </ul>
        </nav>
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
        <p>OpenLXX · openlxx.org · Also called the New James Version, the NJV.</p>
      </footer>
    </>
  );
}
