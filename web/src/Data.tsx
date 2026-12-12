// The data page: /data/, the database to download, what it is for, how to
// open it and what is in it (web/data.ts). Static: nothing hydrates.
import type { ReactNode } from "react";
import { LINKS } from "./Layout";
import type { DataInfo } from "./page";

/** A size in decimal units, as file browsers show it. */
export const size = (bytes: number) =>
  bytes >= 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.ceil(bytes / 1e3)} kB`;

/** What each USFM edition holds (web/usfm.ts). */
export const USFM: Readonly<Record<string, string>> = {
  readable:
    "the readable English the review council has accepted, its footnotes as USFM footnotes (\\f).",
  literal: "the literal layer, supplied words marked as translator's additions (\\add).",
  aligned:
    "the literal layer aligned word by word to the Greek with USFM 3 alignment milestones (\\zaln-s), each naming the Greek word, its lemma, Strong's number and parsing, for translation tools such as translationCore.",
  greek:
    "the Greek, every word tagged (\\w) with its lemma, Strong's number where it has one and parsing code, in Swete's printed poetry lines.",
};

/** What the data is for, each with a query to paste into `sqlite3 gsb.sqlite`. */
export const USES: { title: string; text: ReactNode; sql: string; kind?: string }[] = [
  {
    title: "Find every use of a word",
    text: (
      <>
        Every Old Testament verse with a form of <span lang="grc">λόγος</span>, the word as printed
        and its English.
      </>
    ),
    sql: `SELECT e.ref, e.word, e.english
FROM word_english e
JOIN verses v USING (ref)
JOIN books b ON b.id = v.book
WHERE b.testament = 'OT' AND e.lemma = 'λόγος'
ORDER BY v.id;`,
  },
  {
    title: "Search the text",
    text: (
      <>
        Full text over the Greek, the Greek without accents (write final sigma as{" "}
        <span lang="grc">σ</span>), the lemmas and the English.
      </>
    ),
    sql: `SELECT v.ref, v.greek
FROM search JOIN verses v ON v.id = search.rowid
WHERE search MATCH 'greek_plain: αρχη'
ORDER BY v.id;`,
  },
  {
    title: "Check how a Greek word is translated",
    text: (
      <>
        Which Greek words are translated “firmament”, and how each English rendering of{" "}
        <span lang="grc">ἀρχή</span> is used.
      </>
    ),
    sql: `SELECT ref, word, lemma, sense, english
FROM word_english WHERE english LIKE '%firmament%';

SELECT sense, english, count(*) AS uses
FROM word_english WHERE lemma = 'ἀρχή' AND english IS NOT NULL
GROUP BY sense, english;`,
  },
  {
    title: "See how a verse was transcribed",
    text: "Each place on the printed lines of Genesis 1:1 where the readings of the scan disagreed, and the page as we transcribed it.",
    sql: `SELECT leaf, line, reading_a, reading_b, reading_c, chosen, basis
FROM verse_decisions WHERE ref = 'gen.1.1';

SELECT p.text FROM transcription_pages p
JOIN verses v ON v.book = p.book AND v.leaf_first = p.leaf
WHERE v.ref = 'gen.1.1';`,
  },
  {
    title: "Look up a word in the lexicon and the concordance",
    text: (
      <>
        Strong’s entry for <span lang="grc">ἀρχή</span> and our glosses, each with its reasoning.
      </>
    ),
    sql: `SELECT l.strong, l.gloss, l.definition, g.sense, g.gloss AS ours, g.why
FROM lexicon l LEFT JOIN glosses g ON g.lemma = l.lemma
WHERE l.lemma = 'ἀρχή';`,
  },
  {
    title: "Track progress",
    text: "Verses per Old Testament book: Greek transcribed, literal English, readable English and readable verses accepted; then the totals.",
    sql: `SELECT english, transcribed, literal, readable, accepted, transcription_complete
FROM progress WHERE testament = 'OT' AND transcribed > 0 ORDER BY ord;

SELECT * FROM progress_totals;`,
  },
  {
    title: "Build your own reader or app",
    text: "A chapter with its Greek and English side by side, as JSON, from the command line.",
    kind: "Shell",
    sql: `sqlite3 -json gsb.sqlite \\
  "SELECT verse, greek, literal FROM verse_text
   WHERE book = 'gen' AND chapter = 1" > genesis-1.json`,
  },
];

const Code = ({
  children,
  label = "SQL",
  copyLabel,
}: {
  children: string;
  label?: string;
  copyLabel: string;
}) => (
  <div className="code-block">
    <div className="code-head">
      <span className="code-label">{label}</span>
      <button
        type="button"
        className="text-button copy-code"
        data-copy={children}
        aria-label={`Copy ${copyLabel}`}
      >
        Copy
      </button>
    </div>
    <pre>
      <code>{children}</code>
    </pre>
  </div>
);

export function DataPage({ data }: { data: DataInfo }) {
  const raw = `${LINKS.repo}/tree/main/data`;
  return (
    <div className="reading data">
      <h1>Download the data</h1>
      <p className="lede">
        The whole Greek Source Bible is one public-domain SQLite database. Every page of this site
        is made from it and from nothing else.
      </p>

      <section className="download" aria-labelledby="download">
        <h2 id="download">The files</h2>
        <ul>
          <li>
            <a href={data.gz.href} download>
              <b>gsb.sqlite.gz</b>
            </a>{" "}
            {`(${size(data.gz.bytes)}, unpacks to ${size(data.sqliteBytes)})`}: the database,
            compressed. Unpack it with <code>gunzip gsb.sqlite.gz</code> on macOS or Linux, or with
            7-Zip on Windows.
          </li>
          <li>
            <a href={data.schema.href} download>
              <b>schema.sql</b>
            </a>{" "}
            {`(${size(data.schema.bytes)})`}: the schema, with every table and column explained.
          </li>
          <li>
            <a href={data.txt.href} download>
              <b>gsb.txt</b>
            </a>{" "}
            {`(${size(data.txt.bytes)})`}: the English alone as plain text, the literal layer, one
            verse per line (<code>Genesis 1:1</code>, a tab, the verse, a tab, its number in English
            Bibles where they have one, <code>Psalm 23:1</code> for our Psalms 22:1). Verses not yet
            translated are left out.
          </li>
          {data.usfm
            .filter((f) => f.format === "usfm")
            .map((f) => (
              <li key={f.edition}>
                <a href={f.href} download>
                  <b>{f.href.slice(f.href.lastIndexOf("/") + 1)}</b>
                </a>{" "}
                {`(${size(f.bytes)}, ${f.books} books)`}: {USFM[f.edition]} As{" "}
                <a href="https://ubsicap.github.io/usfm/">USFM 3</a>, one file per book, for
                Paratext and other Bible software
                {data.usfm
                  .filter((x) => x.edition === f.edition && x.format !== "usfm")
                  .map((x) => (
                    <span key={x.format}>
                      ; as {x.format.toUpperCase()},{" "}
                      <a href={x.href} download>
                        {x.href.slice(x.href.lastIndexOf("/") + 1)}
                      </a>{" "}
                      ({size(x.bytes)})
                    </span>
                  ))}
                . Verses not yet translated are left out. Chapters and verses carry our numbers;
                where Swete numbers a verse otherwise, his number is its <code>\vp</code>, and where
                English Bibles do, theirs is its <code>\ca</code> and <code>\va</code>.
                Esther&rsquo;s additions are chapters 11&ndash;16, printed as A&ndash;F (
                <code>\cp</code>), and Psalm 151 is its own book, <code>PS2</code>.
              </li>
            ))}
          <li>
            <a href={LINKS.mcp}>The MCP server and the JSON API</a>: for AI assistants and your own
            code, a passage, a lemma or a search at a time.
          </li>
          <li>
            <a href={raw}>The raw data on GitHub</a>: the text files the database is built from,
            where edits are made and reviewed. The same files always give the same database.
          </li>
        </ul>
        <p>Data as of {data.updated}. Public domain (CC0): no permission or attribution needed.</p>
      </section>
      <p>
        What you download is everything we have: the Greek text, every word's lemma, Strong's number
        and grammar tag, the translation and which Greek words each piece of English translates, our
        concordance with the reason for every gloss, the notes, and every decision made while
        transcribing Swete's Septuagint from the page scans.
      </p>

      <h2>Example queries</h2>
      <p>
        There is no other public-domain Septuagint with its words tagged. Use it to study the Greek
        Old Testament and its use in the New, to check our translation word by word, or to build
        your own Bible software with no license to negotiate. Each query below can be pasted into{" "}
        <code>sqlite3 gsb.sqlite</code>.
      </p>
      {USES.map((u) => (
        <section key={u.title}>
          <h3>{u.title}</h3>
          <p>{u.text}</p>
          <Code label={u.kind ?? "SQL"} copyLabel={u.title.toLowerCase()}>
            {u.sql}
          </Code>
        </section>
      ))}

      <h2>Opening the database</h2>
      <ul>
        <li>
          The <code>sqlite3</code> command-line program, which comes with macOS and most Linux
          systems. Open the file, then list the tables and show one table’s columns:
          <Code label="Shell" copyLabel="sqlite3 open commands">
            {"sqlite3 gsb.sqlite\n.tables\n.schema words"}
          </Code>
        </li>
        <li>
          <a href="https://sqlitebrowser.org/">DB Browser for SQLite</a>, to browse and query it in
          a window.
        </li>
        <li>
          <a href="https://datasette.io/">Datasette</a>, which serves it as a website with search
          and JSON: <code>datasette gsb.sqlite</code>.
        </li>
        <li>Any programming language’s SQLite library.</li>
      </ul>

      <h2 id="tables">Tables and views</h2>
      <p>
        Verses are addressed as <code>gen.1.1</code>, words as a verse and a number from 1. Empty
        values are NULL; flags and lists are JSON arrays. Query the views for values the tables
        store only once.
      </p>
      <div className="table-scroll" role="region" aria-labelledby="tables" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Table</th>
              <th scope="col">Rows</th>
              <th scope="col">What it holds</th>
            </tr>
          </thead>
          <tbody>
            {data.tables.map((t) => (
              <tr key={t.name}>
                <th scope="row">
                  <code>{t.name}</code>
                  {t.view && " (view)"}
                </th>
                <td className="num">{t.rows?.toLocaleString("en-US")}</td>
                <td>{t.about}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>License</h2>
      <p>
        The translation, the transcription, the notes and all of the data are dedicated to the
        public domain under <a href={LINKS.cc0}>CC0 1.0</a>: no permission or attribution is needed.
        The code that builds them is under <a href={`${LINKS.repo}/blob/main/LICENSE`}>MIT-0</a>,
        which asks for no attribution either.
      </p>
    </div>
  );
}
