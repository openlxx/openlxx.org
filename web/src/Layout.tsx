import type { ReactNode } from "react";
import { READ, studyHref } from "./page";
import { Seal } from "./Seal";

// Until the listen, search and data pages move to openlxx.org (issue
// #9), they live on ursinia.net.
const GSB = "https://ursinia.net/bible/versions/gsb/";
export const LINKS = {
  read: READ,
  study: studyHref("genesis", "1"),
  genesis: `${READ}genesis/1/`,
  listen: `${GSB}study/listen/`,
  search: `${GSB}study/search/`,
  data: `${GSB}data/`,
  repo: "https://github.com/openlxx/openlxx.org",
  contributing: "https://github.com/openlxx/openlxx.org/blob/main/CONTRIBUTING.md",
  copyChurch: "https://copy.church/",
  sellingJesus: "https://sellingjesus.org/",
  cc0: "https://creativecommons.org/publicdomain/zero/1.0/",
};

/** Every page's shell: the skip link, the masthead, <main id="main"> and the colophon. */
export function Layout({ children }: { children: ReactNode }) {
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
              <a href={LINKS.read}>Read</a>
            </li>
            <li>
              <a href={LINKS.study}>Study</a>
            </li>
            <li>
              <a href={LINKS.listen}>Hear</a>
            </li>
            <li>
              <a href={LINKS.data}>Data</a>
            </li>
            <li>
              <a href={LINKS.repo}>GitHub</a>
            </li>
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
