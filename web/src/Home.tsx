import type { ReactNode } from "react";
import type { Stats } from "./stats";
import { LINKS } from "./Layout";
import { REVIEW } from "./page";

const n = (x: number) => x.toLocaleString("en-US");

// Genesis 1:1, each Greek word over its hyper-literal English
// (data/literal/01-gen/001.yaml). An empty gloss is a word the English does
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

export function Home({ stats }: { stats: Stats }) {
  return (
    <>
      <div className="home-lead">
        <div className="hero">
          <p className="eyebrow">The Greek Source Bible</p>
          <h1>An English Septuagint in the public domain.</h1>
          <p className="lede">
            Translated from our own transcription of Swete’s Greek text, with every English word
            linked to its Greek source and every translation choice recorded under CC0.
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
                  {english || (
                    <span role="img" aria-label="not rendered on its own">
                      ·
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ol>
          <figcaption id="specimen-caption">
            Genesis 1:1, word for word. Literal layer:{" "}
            <q>In beginning God made the heaven and the earth.</q>
          </figcaption>
        </figure>
      </div>

      <Section id="why" title="Why do this?">
        <p>
          The Septuagint is the Greek translation of the Hebrew Scriptures, made in the centuries
          before Christ. It was the Bible of Greek-speaking Jews and of the early church, and it
          often reads differently from the Hebrew text that most English Old Testaments translate.
        </p>
        <p>
          The Greek Source Bible translates the Septuagint into English from the Greek alone, under
          one consistent vocabulary: each Greek word, in each of its senses, has one English gloss,
          so the same Greek reads the same in English wherever it occurs.
        </p>
        <p>
          Modern English translations of the Septuagint are copyrighted. The public-domain ones are
          generations old and cover less. No public-domain Greek Septuagint text exists with its
          words tagged for study. We hold that{" "}
          <a href={LINKS.copyChurch}>Scripture and the tools around it should not be gated</a>, so
          everything here is dedicated to the public domain: the translation, our transcription of
          the Greek, and all the data behind it. No permission or attribution is needed.
        </p>
        <p>
          Every translation decision is shown. Each English word can be traced to its Greek word,
          and the reasons for our choices are recorded beside the text.
        </p>
      </Section>

      <Section id="how" title="Method">
        <ol className="steps">
          <li>
            <h3>Transcribed from the Greek</h3>
            <p>
              The Septuagint is our own transcription of H. B. Swete’s edition, page by page from
              public-domain scans, with every uncertain reading recorded.
            </p>
          </li>
          <li>
            <h3>Translated word for word</h3>
            <p>
              A literal English layer is generated from the Greek by rules and a concordance: one
              English gloss per Greek word and sense, supplied words in brackets, nothing smoothed
              over. A readable layer is drafted and accepted verse by verse on the{" "}
              <a href={REVIEW}>review pages</a>.
            </p>
          </li>
          <li>
            <h3>Every decision kept</h3>
            <p>
              Each gloss carries the reason for it, each transcription choice its evidence, and the
              whole project is published as one open database.
            </p>
          </li>
          <li>
            <h3>Heard as it sounded</h3>
            <p>
              Every word can be heard as it sounded in the first century AD, in the Koine Greek the
              Septuagint was read in, from pronunciation rules anyone can check.
            </p>
          </li>
        </ol>
      </Section>

      <Section id="progress" title="Progress">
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
      </Section>

      <Section id="compare" title="Compared with Brenton and NETS">
        <div className="table-scroll" role="region" aria-labelledby="compare-title" tabIndex={0}>
          <table className="compare-home">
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
                <td>The whole Septuagint, deuterocanonical books included</td>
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
                <td>Fresh: a literal layer plus a readable layer</td>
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
                <td>Old Greek only</td>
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
                <td>Word-level alignment, lemma and Strong’s number, logged decisions</td>
              </tr>
            </tbody>
          </table>
        </div>
        <h3 id="limits">Current limits</h3>
        <ul>
          <li>
            Swete’s text essentially follows one manuscript, Codex Vaticanus (Alexandrinus where
            Vaticanus is lacking, as at the start of Genesis), and is less critical than the
            copyrighted Göttingen editions.
          </li>
          <li>
            The translation is drafted with AI assistance and reviewed by hand through the council.
            Verses not yet reviewed are marked <i>draft</i>.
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
            <b>Lemmas and grammar:</b> the CC0 morphology published by biblicalhumanities.org, for
            the word forms it covers, and our own analysis for the rest.
          </li>
          <li>
            <b>Glosses:</b> the Dodson Greek Lexicon (public domain) and Strong’s Greek dictionary
            (public domain; XML edition CC0).
          </li>
        </ul>
        <p>
          All sources are public domain or CC0. The Greek text, the translation and every decision
          behind them are published as <a href={LINKS.data}>one open database</a>, and AI assistants
          can read them through <a href={LINKS.mcp}>our MCP server</a>.
        </p>
      </Section>

      <Section id="join" title="Take part">
        <p>
          The Greek Source Bible is made in the open. Follow drafts and discussions on the{" "}
          <a href={REVIEW}>review pages</a>, or report issues on <a href={LINKS.repo}>GitHub</a>{" "}
          (see <a href={LINKS.contributing}>how to contribute</a>).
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

      <Section id="free" title="Free, for everyone">
        <p>
          Most English Bibles in use today cap how much may be quoted, require notices, or charge
          fees to print, record or build on them. The Greek Source Bible belongs to no one: copy it,
          read it aloud, record it, translate it, build software on it, give it away or sell it with
          no permission, fee or notice required.
        </p>
        <dl className="terms">
          <div>
            <dt>The translation and all its data</dt>
            <dd>
              Dedicated to the public domain under <a href={LINKS.cc0}>CC0</a>: the English, our
              transcription of the Greek, the lemmas and grammar, the glosses and their reasons, the
              notes, the audio and the database. Every source we build on is public domain or CC0
              too.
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
        <p className="badge">
          <a href={LINKS.copyChurch}>
            {/* One per scheme; styles.css shows the one in use (#398). */}
            <img
              className="badge-light"
              src="https://copy.church/badges/sj_standard_pde.svg"
              alt="copy.church badge"
              height="44"
              loading="lazy"
            />
            <img
              className="badge-dark"
              src="https://copy.church/badges/sj_alt_pde.svg"
              alt="copy.church badge"
              height="44"
              loading="lazy"
            />
          </a>
          <span>
            Free to copy: the translation, the data and the software. See{" "}
            <a href={LINKS.copyChurch}>copy.church</a> and{" "}
            <a href={LINKS.sellingJesus}>Selling Jesus</a>.
          </span>
        </p>
      </Section>
    </>
  );
}
