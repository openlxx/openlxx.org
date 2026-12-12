// The pronunciation guide: /listen/, each Imperial Koine sound rule with the
// most used words that follow it (web/listen.ts), to check the audio by ear.
// Static: nothing hydrates, and the play buttons are wired by main.tsx (they
// are hidden until then).
import { LINKS } from "./Layout";
import type { Listen, ListenRule, ListenWord } from "./page";
import { PlayIcon } from "./Study";

const source = (path: string) => `${LINKS.repo}/blob/main/${path}`;

export function ListenPage({ listen }: { listen: Listen }) {
  return (
    <div className="reading listen">
      <h1>Hear the Greek</h1>
      <p className="lede">
        Every Septuagint word and lemma has a recording of how it sounded in Imperial Koine, the
        Greek of about the first century AD, when the New Testament was written. Each rule below
        comes with the most used words that follow it, so the rules can be checked by ear.
      </p>

      <h2>How the audio is made</h2>
      <p>
        A spelling is turned into sounds by our rules, in{" "}
        <a href={source("src/gsb/koine.ts")}>src/gsb/koine.ts</a>, which follow Horrocks,{" "}
        <i>Greek: A History of the Language and its Speakers</i> (2nd ed., 2010), Gignac,{" "}
        <i>A Grammar of the Greek Papyri of the Roman and Byzantine Periods</i> I (1976), and Buth’s
        Koine-era teaching pronunciation: a stress accent, no vowel length, no h, and{" "}
        <span lang="grc">β γ δ θ φ χ</span> said as fricatives. The speech synthesizer{" "}
        <a href="https://github.com/espeak-ng/espeak-ng">espeak-ng</a> then says those sounds with
        its Ancient Greek voice, <code>grc</code>, and each is saved as an MP3:{" "}
        {listen.files.toLocaleString("en-US")} files, made with <code>{listen.settings}</code>.
        espeak-ng is only a build tool: none of its data is in what we publish. See{" "}
        <a href={source("src/gsb/audio.ts")}>src/gsb/audio.ts</a>.
      </p>
      <p className="note">
        Each word is followed by its sounds in the International Phonetic Alphabet, a stressed
        syllable marked ˈ, and how often it is used in the Septuagint. If the IPA shows boxes,
        install a font with IPA symbols, such as Gentium Plus, Charis SIL or Noto Sans.
      </p>
      <noscript>
        <p className="note">Playing the audio needs JavaScript.</p>
      </noscript>

      <h2>Vowels</h2>
      {listen.vowels.map((r) => (
        <Rule key={r.title} rule={r} />
      ))}
      <h2>Consonants</h2>
      {listen.consonants.map((r) => (
        <Rule key={r.title} rule={r} />
      ))}
      <h2>In context</h2>
      {listen.context.map((r) => (
        <Rule key={r.title} rule={r} />
      ))}
      <h2>The most common words</h2>
      <Words words={listen.common} />
    </div>
  );
}

function Rule({ rule: r }: { rule: ListenRule }) {
  return (
    <section>
      <h3>
        {r.letters ? (
          <>
            <span lang="grc">{r.letters.join(", ")}</span>: <span className="ipa">/{r.sound}/</span>
          </>
        ) : (
          r.title
        )}
      </h3>
      {r.note && <p>{r.note}</p>}
      {!r.examples.length ? (
        <p className="note">No example in the text yet.</p>
      ) : (
        <>
          {r.lemmas && (
            <p className="note">
              No printed word in the text follows this rule yet; these are lemmas, counted by the
              words that have them.
            </p>
          )}
          <Words words={r.examples} />
        </>
      )}
    </section>
  );
}

function Words({ words }: { words: ListenWord[] }) {
  return (
    <ul className="listen-words">
      {words.map((w) => (
        <li key={w.audio}>
          <button
            type="button"
            className="play"
            data-audio={w.audio}
            aria-label={`Play ${w.word}`}
            hidden
          >
            <PlayIcon />
          </button>
          <span lang="grc">{w.word}</span> <span className="ipa">/{w.ipa}/</span>{" "}
          <span className="meta">{`${w.uses.toLocaleString("en-US")}×`}</span>
        </li>
      ))}
    </ul>
  );
}
