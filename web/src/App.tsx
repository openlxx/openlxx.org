import type { ReactNode } from "react";
import type { Stats } from "./stats";

// Until the reading, study and data pages move to openlxx.org (issue #9),
// they live on ursinia.net.
const GSB = "https://ursinia.net/bible/versions/gsb/";
const LINKS = {
  read: `${GSB}text/`,
  study: `${GSB}study/`,
  genesis: `${GSB}study/genesis/`,
  listen: `${GSB}study/listen/`,
  search: `${GSB}study/search/`,
  data: `${GSB}data/`,
  repo: "https://github.com/openlxx/openlxx.org",
  contributing: "https://github.com/openlxx/openlxx.org/blob/main/CONTRIBUTING.md",
  copyChurch: "https://copy.church/",
  sellingJesus: "https://sellingjesus.org/",
  cc0: "https://creativecommons.org/publicdomain/zero/1.0/",
};

const n = (x: number) => x.toLocaleString("en-US");

// Genesis 1:1, each Greek word over its hyper-literal English
// (data/literal/01-gen/001.scm). An empty gloss is a word the English does
// not render on its own (the article with θεός).
const GENESIS_1_1: [string, string][] = [
  ["Ἐν", "In"],
  ["ἀρχῇ", "beginning"],
  ["ἐποίησεν", "made"],
  ["ὁ", ""],
  ["θεὸς", "God"],
  ["τὸν", "the"],
  ["οὐρανὸν", "heaven"],
  ["καὶ", "and"],
  ["τὴν", "the"],
  ["γῆν.", "earth."],
];

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="section" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  );
}

export function App({ stats }: { stats: Stats }) {
  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="masthead">
        <a className="wordmark" href="/" aria-label="OpenLXX home">
          Open<span lang="grc">LXX</span>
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

      <main id="main">
        <div className="hero">
          <p className="eyebrow">The Greek Source Bible</p>
          <h1>The whole Bible, translated from Greek, and given away.</h1>
          <p className="lede">
            A new English Bible made only from Greek: the Old Testament from the Septuagint, the New
            Testament from the Greek New Testament, under one vocabulary. Every English word traces
            back to its Greek word, every decision is written down, and all of it is in the public
            domain.
          </p>
          <p className="actions">
            <a className="button primary" href={LINKS.genesis}>
              Begin at Genesis
            </a>
            <a className="button" href={LINKS.data}>
              Download the data
            </a>
          </p>
        </div>

        <figure className="specimen" aria-labelledby="specimen-caption">
          <ol className="interlinear" lang="grc">
            {GENESIS_1_1.map(([greek, english], i) => (
              <li key={i}>
                <span className="gr">{greek}</span>
                <span className="en" lang="en">
                  {english || <span aria-label="not rendered on its own">·</span>}
                </span>
              </li>
            ))}
          </ol>
          <figcaption id="specimen-caption">
            Genesis 1:1, word for word. The literal layer reads:{" "}
            <q>In beginning God made the heaven and the earth.</q>
          </figcaption>
        </figure>

        <Section id="why" title="Why do this?">
          <p>
            The apostles wrote in Greek, and when they quoted the Old Testament they most often
            quoted it in Greek, from the Septuagint. Most English Bibles translate the Old Testament
            from Hebrew and the New from Greek, so a quotation and its source often read differently
            in English even where the apostle's Greek is word for word the same.
          </p>
          <p>
            The Greek Source Bible translates the whole Bible from Greek: the Old Testament from the
            Septuagint and the New Testament from the Greek New Testament, under one consistent
            vocabulary. Where the New Testament's Greek matches the Septuagint, our English matches.
            Where an apostle's wording differs, our English shows that too.
          </p>
          <p>
            Modern English translations of the Septuagint are copyrighted. The public-domain ones
            are generations old and cover less. No public-domain Greek Septuagint text exists with
            its words tagged for study. We hold that{" "}
            <a href={LINKS.copyChurch}>Scripture and the tools around it should not be gated</a>, so
            everything here is dedicated to the public domain: the translation, our transcription of
            the Greek, and all the data behind it. No permission or attribution is needed.
          </p>
          <p>
            Every translation decision is shown. Each English word can be traced to its Greek word,
            and the reasons for our choices are recorded beside the text.
          </p>
        </Section>

        <Section id="free" title="Free, for everyone">
          <p>
            Most English Bibles in use today are owned. Their terms cap how much of the text may be
            quoted, require a notice on every use, and make churches, translators and programmers
            ask, and often pay, before they print it, record it or build on it.
          </p>
          <p>
            The Greek Source Bible belongs to no one. Print it, read it aloud, record it, set it to
            music, put it on a screen, translate it into another language, build software on it,
            give it away or sell it: no permission, no fee and no notice are required, for the whole
            text or any part of it.
          </p>
          <dl className="terms">
            <div>
              <dt>The translation and all its data</dt>
              <dd>
                Dedicated to the public domain under <a href={LINKS.cc0}>CC0</a>: the English, our
                transcription of the Greek, the lemmas and grammar, the glosses and their reasons,
                the notes, the audio and the database. Every source we build on is public domain or
                CC0 too.
              </dd>
            </div>
            <div>
              <dt>The software</dt>
              <dd>
                Released under MIT-0, which asks for no attribution either.{" "}
                <a href={LINKS.repo}>The code is on GitHub.</a>
              </dd>
            </div>
          </dl>
          <p>
            We hold that the Word of God and the tools for studying it should be free for everyone
            to use, copy and share. The case is made at <a href={LINKS.copyChurch}>copy.church</a>{" "}
            and <a href={LINKS.sellingJesus}>Selling Jesus</a>.
          </p>
          <p className="badge">
            <a href={LINKS.copyChurch}>
              <picture>
                <source
                  srcSet="https://copy.church/badges/sj_alt_pde.svg"
                  media="(prefers-color-scheme: dark)"
                />
                <img
                  src="https://copy.church/badges/sj_standard_pde.svg"
                  alt="copy.church badge"
                  height="44"
                  loading="lazy"
                />
              </picture>
            </a>
            <span>Free to copy: the translation, the data and the software.</span>
          </p>
        </Section>

        <Section id="how" title="How it is made">
          <ol className="steps">
            <li>
              <h3>Transcribed from the Greek</h3>
              <p>
                The Septuagint is our own transcription of H. B. Swete's edition, page by page from
                public-domain scans, with every uncertain reading recorded.
              </p>
            </li>
            <li>
              <h3>Translated word for word</h3>
              <p>
                A hyper-literal English layer is generated from the Greek by rules and a
                concordance: one English gloss per Greek word and sense, supplied words in brackets,
                nothing smoothed over. A readable layer follows later.
              </p>
            </li>
            <li>
              <h3>Every decision kept</h3>
              <p>
                Each gloss carries the reason for it, each transcription choice its evidence, and
                the whole project is published as one open database.
              </p>
            </li>
            <li>
              <h3>Heard as it sounded</h3>
              <p>
                Every word can be heard in the Greek of the first century AD, the Koine of the
                apostles, from pronunciation rules anyone can check.
              </p>
            </li>
          </ol>
        </Section>

        <Section id="progress" title="Where it stands">
          <dl className="stats">
            <div>
              <dt>Septuagint books transcribed</dt>
              <dd>
                {stats.booksTranscribed} <span>of {stats.booksTotal}</span>
              </dd>
            </div>
            <div>
              <dt>Greek words transcribed</dt>
              <dd>{n(stats.greekWords)}</dd>
            </div>
            <div>
              <dt>Chapters in literal English</dt>
              <dd>{n(stats.literalChapters)}</dd>
            </div>
            <div>
              <dt>Words with Koine audio</dt>
              <dd>{n(stats.audioSpellings)}</dd>
            </div>
          </dl>
          <p className="note">
            The work is unfinished and drafted with AI assistance, then reviewed by hand. Verses not
            yet reviewed are marked as drafts.
          </p>
        </Section>

        <Section id="compare" title="How it compares">
          <div className="table-scroll" role="region" aria-labelledby="compare-title" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <td />
                  <th scope="col">Brenton (1844)</th>
                  <th scope="col">NETS (2007)</th>
                  <th scope="col">Greek Source Bible</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Scope</th>
                  <td>Old Testament only</td>
                  <td>Old Testament only</td>
                  <td>Old and New Testaments in one translation</td>
                </tr>
                <tr>
                  <th scope="row">Greek base</th>
                  <td>Vaticanus, via an older printed edition</td>
                  <td>Göttingen critical editions, Rahlfs elsewhere</td>
                  <td>Swete (Vaticanus-based), our own transcription</td>
                </tr>
                <tr>
                  <th scope="row">English</th>
                  <td>KJV-style</td>
                  <td>Revises the NRSV</td>
                  <td>Fresh: a hyper-literal layer plus a readable layer</td>
                </tr>
                <tr>
                  <th scope="row">Names</th>
                  <td>Traditional</td>
                  <td>Transliterated Greek</td>
                  <td>Traditional</td>
                </tr>
                <tr>
                  <th scope="row">Daniel</th>
                  <td>Theodotion only</td>
                  <td>Old Greek and Theodotion in parallel</td>
                  <td>Old Greek as the text, Theodotion for comparison</td>
                </tr>
                <tr>
                  <th scope="row">License</th>
                  <td>Public domain</td>
                  <td>Copyrighted</td>
                  <td>CC0, including all data</td>
                </tr>
                <tr>
                  <th scope="row">Apparatus</th>
                  <td>Sparse footnotes</td>
                  <td>Introductions per book</td>
                  <td>Word-level alignment, lemma and Strong's number, logged decisions</td>
                </tr>
              </tbody>
            </table>
          </div>
          <h3 id="limits">Limits, stated up front</h3>
          <ul>
            <li>
              Swete's text essentially follows one manuscript, Codex Vaticanus (Alexandrinus where
              Vaticanus is lacking, as at the start of Genesis), and is less critical than the
              copyrighted Göttingen editions.
            </li>
            <li>
              The New Testament base is Nestle 1904, with the longer readings of the Textus Receptus
              restored and marked.
            </li>
            <li>
              The translation is drafted with AI assistance and reviewed by the owner. Verses not
              yet reviewed are marked <i>draft</i>.
            </li>
            <li>
              Translation is under way: untranslated verses show the Greek alone, and Old Testament
              books appear as their Greek is transcribed.
            </li>
          </ul>
        </Section>

        <Section id="sources" title="Sources">
          <ul>
            <li>
              <b>Old Testament:</b> H. B. Swete,{" "}
              <i>The Old Testament in Greek according to the Septuagint</i> (Cambridge, 1887–1894;
              editions of 1907–1912), transcribed by us from public-domain page scans. Our
              transcription is dedicated to the public domain (CC0).
            </li>
            <li>
              <b>New Testament:</b> Eberhard Nestle's 1904 Greek New Testament (public domain), with
              the biblicalhumanities.org morphology (CC0).
            </li>
            <li>
              <b>Restored readings:</b> Scrivener's 1894 Textus Receptus (public domain); accents
              for restored words from the Robinson-Pierpont Byzantine text (public domain).
            </li>
            <li>
              <b>Glosses:</b> the Dodson Greek Lexicon (public domain) and Strong's Greek dictionary
              (public domain; XML edition CC0).
            </li>
          </ul>
          <p>
            All sources are public domain or CC0. The Greek text, the translation and every decision
            behind them are published as <a href={LINKS.data}>one open database</a>.
          </p>
        </Section>

        <Section id="join" title="Take part">
          <p>
            The Greek Source Bible is made in the open. Read it, check it, and tell us where it is
            wrong: every gloss and every decision can be questioned. Software for reviewing verses
            together is planned; until then, the work happens on <a href={LINKS.repo}>GitHub</a>{" "}
            (see <a href={LINKS.contributing}>how to contribute</a>
            ).
          </p>
          <p className="actions">
            <a className="button primary" href={LINKS.study}>
              Open the study edition
            </a>
            <a className="button" href={LINKS.search}>
              Search the Greek
            </a>
          </p>
        </Section>
      </main>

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
