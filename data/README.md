# Greek Source Bible: Greek data

The Greek text behind the Greek Source Bible (GSB), one row per word. It is
built from public-domain and CC0 sources only:

| source                                  | used for                                                  |
| --------------------------------------- | --------------------------------------------------------- |
| `sources/swete/` (our transcription)    | LXX text (Swete)                                          |
| `sources/nestle1904/` (CC0 / PD)        | NT base text, lemmas, Strong's numbers, parsing           |
| `sources/tr/` (PD)                      | Textus Receptus (Scrivener 1894) longer readings          |
| `sources/rp/` (PD / CC0)                | accents for restored TR words (Robinson-Pierpont)         |
| `sources/dodson/`, `sources/strongs/`   | `lexicon/strongs.tsv` glosses and definitions             |
| `sources/liddell-scott/` (PD)           | classical senses cited in concordance `why`s (1883 ed.)   |
| `sources/herodotus-weale/` (PD)         | Herodotus's Greek quoted in concordance `why`s            |
| `sources/aristotle-thompson/` (PD)      | Aristotle (tr. 1910) cited in concordance `why`s          |

Each `sources/*/README.md` gives the upstream URL, pinned commit and the
upstream public-domain or CC0 statement; a scan read by hand gives its
archive.org record instead.

## Commands

```sh
make gsb/fetch   # download the pinned sources (checksums in sources/SHA256SUMS)
make gsb         # rebuild greek/, reports/ and lexicon/ (unchanged files are left alone)
make gsb/check   # fail if the committed output is stale
make test        # includes src/gsb/core.test.ts and src/gsb/build.test.ts
```

Code: `src/gsb/fetch.ts` (`npm run gsb:fetch`), `src/gsb/build.ts`
(`npm run gsb:build`), shared helpers in `src/gsb/core.ts`.

## Data files

The translation's hand-edited and generated data files are YAML, each checked
against the JSON Schema (draft 2020-12) for its kind in `schema/`:

| files | schema | format |
| ----- | ------ | ------ |
| `lexicon/glosses/NN-<letter>.yaml` | [`glosses.schema.json`](schema/glosses.schema.json) | `translation/README.md` (generator fields: `literal/README.md`) |
| `literal/overrides/NN-<id>.yaml` | [`overrides.schema.json`](schema/overrides.schema.json) | `literal/README.md` |
| `literal/phrases.yaml` | [`phrases.schema.json`](schema/phrases.schema.json) | `literal/README.md` |
| `literal/NN-<id>/CCC.yaml` (generated: never edit) | [`literal-chapter.schema.json`](schema/literal-chapter.schema.json) | `literal/README.md` |
| `translation/NN-<id>/CCC.yaml`, `book.yaml` | [`translation.schema.json`](schema/translation.schema.json) | `translation/README.md` |

`greek-only-baseline.tsv` lists the reasoning that appealed to the
Hebrew or other translations when data/AGENTS.md rule 21 was made (location,
then the terms found); `make gsb/lint` allows only those (#177).

`name-exceptions.tsv` lists the name senses whose gloss is set by
hand rather than by the transliteration scheme of rule 8 (#182,
`src/gsb/names.ts`), one `lemma<TAB>sense<TAB>why` per line;
`make gsb/lint` checks every other name gloss against the scheme.

`loanword-exceptions.tsv`, in the same format, lists the senses of a foreign
word the Greek keeps in its own letters (a lowercase lemma the literal data
tags `N-OI`, or a declined one whose concordance sense is marked
`transliterated: true`, such as σάββατον sabbaton) whose gloss is set by
hand; `make gsb/lint` checks every other such gloss against the same scheme,
lowercase (#177, #215).

`witness-families.tsv` records each witness's family (#217, rule 21):
`source, manuscript, book, from, to, family, basis`, a manuscript by its
source's siglum (`brooke-mclean c₂`, `holmes-parsons 82`, `swete 87`), over a
book (`from` and `to` empty) or a stretch of it, with its Greek-internal basis.
B's kaige stretches are not listed here: they come from
`reports/kaige/revised.tsv`. Both load into `witness_families` in the
database, and the compare view names each witness's family. A family is
evidence about a witness; it never makes us prefer the Hebrew.

Segments, refs and names are defined once, in
[`segments.schema.json`](schema/segments.schema.json). Each file's first line
names its schema, so an editor with a YAML language server checks it as you
type:

```yaml
# yaml-language-server: $schema=../../schema/glosses.schema.json
- lemma: "ἀρχή"
  senses:
    - sense: beginning
      gloss: ["beginning", "beginnings"]
      why: "..."
```

The tools read YAML 1.2 (the core schema): `no`, `on` and `0123` are the
strings they look like, never a boolean or a number. Write English, Greek,
refs and tags in double quotes and names (senses, `draft`) plain, as the files
already are; a value of the wrong type, a missing field or a mistyped key is
an error naming the file and the place (`/0/senses/1` is the first entry's
second sense):

```sh
make check/data   # every data file against its schema (part of `make check` and CI)
```

## The database

Everything the site publishes comes from one SQLite database, built from the
files in this directory and never edited by hand. Edits are made to the text
files here; the database is generated from them, the same files always giving
the same database.

```sh
make gsb/db                # build/gsb/gsb.sqlite; needs SQLite 3.38+ with JSON and FTS5
npm run gsb:db -- doctor   # check SQLite
make build                 # the database, then the server and the site, read from the database
```

`make gsb/db` rebuilds only when a file it reads has changed
(`GSB_DB_INPUTS` in the `Makefile`).

**Size and publishing.** The working database is `build/gsb/gsb.sqlite`
(gitignored). The site's build (`npm run build`, `web/data.ts`) publishes it
compressed, as `/data/gsb.sqlite.gz` (gzip -6), beside `/data/schema.sql`.
It stays one database: the large tables are stored
compactly instead (no rowid where the key is the table, no index that
repeats a key, `verses.printed` only where it differs from `verses.greek`,
the transcription decisions as `transcription_decision_rows` with each reading
equal to the chosen one stored once and the bases numbered in
`transcription_bases`; the `transcription_decisions` and `verse_text` views
spell everything out again). As of 2026-11-28 (39 Old Testament books
transcribed, Genesis-Deuteronomy translated) it is 88 MB, 25 MB compressed;
the words table is 34 MB of it, the verses 11 MB, full-text search 10 MB,
page transcriptions 8 MB, the translation tables 10 MB, the decisions 6 MB.
Projected with the whole Old Testament transcribed (deuterocanon included)
and its literal layer generated: about 150 MB, 40-45 MB compressed (the
literal layer's tables grow about fivefold).

The schema and data dictionary is `schema.sql` (also stored in the database as
`meta.schema`). Code: `src/gsb/db-cli.ts` (`npm run gsb:db`) and
`src/gsb/db.ts` (loader: text files -> SQLite); the site in `web/` reads the
database (`web/prerender.ts`). A new input is a `CREATE TABLE` in
`schema.sql`, one insert in `writeSql` in `src/gsb/db.ts`, and its path in
`GSB_DB_INPUTS` in the `Makefile`.

Published at <https://openlxx.org/>:

| address    | what                                                                    |
| ---------- | ----------------------------------------------------------------------- |
| `/`        | home page: links, download, why, limits, sources                        |
| `/read/`   | the translation as a plain reading text, `/read/<book>/<chapter>/`: approved readable verses only |
| `/study/<book>/<chapter>/` | Greek and English side by side, word lookup, notes, with the chapter's word data as `chapter.json` |
| `/concordance/` | every gloss with its reasoning                                     |
| `/search/` | search by lemma, Greek or English                                       |
| `/listen/` | the pronunciation rules, with words to check the audio by ear           |
| `/data/`   | the dataset page; `gsb.sqlite.gz` and `schema.sql`                       |

## Known gaps in open resources

These are the gaps we found in openly licensed Greek Bible resources, and how
the GSB data fills them or where it is still blank.

- **No public-domain Septuagint with lemmas or Strong's numbers.** Every
  tagged Septuagint in circulation derives from Rahlfs' edition and the CCAT
  morphology, which may not be redistributed freely. Our text is our own
  transcription of Swete's edition from public-domain scans. Its words get a
  lemma and Strong's number only where the same form occurs in the CC0 New
  Testament data (about 86-92% of words so far); the rest are lemmatized by
  hand as the translation proceeds (`translation_words.lemma` in the
  database).
- **Strong's numbers stop at G5624** and cover New Testament vocabulary only.
  Words found only in the Septuagint have no number. The extended numbering
  schemes that exist are not public domain.
- **No public-domain digital text of Joshua and Judges in the Alexandrinus
  form.** Swete prints the Vaticanus form.
- **No accented public-domain Textus Receptus with Strong's numbers.** Restored
  TR words take their accents from the Robinson-Pierpont text; the few that
  could not be accented are listed in the `nt_unaccented` table. Whole verses
  restored from the TR have no punctuation yet.
- **Open Swete transcriptions are OCR-noisy, incomplete, or not openly
  licensed.** Ours records every place where the readings disagreed and how
  each was settled (`transcription_decisions`).
- **The Göttingen critical Septuagint is copyrighted**, so our base text is
  less critical than the one modern scholarly translations use.

## `books.tsv`

Book order, ids and canon flags. Columns: `nn` (file prefix), `id`, `english`,
`greek`, `testament` (`OT`/`NT`), `deuterocanonical` (`yes` for books outside
the 39-book Protestant OT; Greek additions inside Esther and Daniel stay in
those books), `role` (`main`; `comparison` for Sinaiticus Tobit, which follows its
main text; Theodotion's Daniel, Susanna and Bel are left out, #221), `source`, `notes`,
`chapters` (the book's chapter total, filled once verified; the site labels an
Old Testament book "partially transcribed" while it has fewer chapters than
this, or always when it is blank).

## `greek/NN-<id>.tsv`

UTF-8, NFC, tab-separated, header row, one row per Greek word in text order.

| column   | meaning                                                                                        |
| -------- | ---------------------------------------------------------------------------------------------- |
| `ref`    | `<id>.<chapter>.<verse>`; LXX verses use the common numbering Swete prints in parentheses (rule 7), converted to the English chapter division where Hebrew and English differ (`sources/swete/versification.tsv`), including lettered verses and half verses (`3kgdms.2.35a`, `gen.31.48a`) and one Greek verse for several common ones as Swete prints it (`exod.37.4-5`, `exod.36.34,36b`); rows keep Swete's printed order, so a transposed verse comes out of numerical order (`gen.35.21` before `gen.35.16`). Psalms, 2 Esdras and Daniel 3:24-97 keep Swete's own numbers (`ps.22.1`, `2esd.14.1`, `dan.3.91`); Esther's Greek additions are our lettered verses after the verse they follow (`esth.1.1a` ... `esth.1.1q` for addition A, printed before 1:1; `esth.4.17aa`), by `sources/swete/versification.tsv`. The traditional English number of every verse is `verses.english_ref` in the database (`sources/swete/english.tsv`, rule 7) |
| `n`      | 1-based word number within the verse                                                           |
| `pre`    | punctuation before the word (`(`, `[[`, `“`)                                                    |
| `word`   | the word, NFC; elision marks are written U+2019 (`κατ’`)                                       |
| `post`   | punctuation after the word (`,` `.` `·` `;` `)` …)                                              |
| `lemma`  | dictionary form, or empty                                                                       |
| `strong` | `G1`-`G5624`, or empty                                                                          |
| `morph`  | Robinson parsing code (NT only), e.g. `V-PAI-3S`                                               |
| `flags`  | comma-separated, see below                                                                      |

A word is addressed as `<ref>#<n>` (`john.1.1#3`). The pair is stable as long
as the source text of that verse does not change; restored TR words are
numbered in place, so they shift the numbers of the base words after them.

Joining `pre word post` with spaces between words gives the printed text.

### Flags

| flag       | meaning                                                                                                   |
| ---------- | --------------------------------------------------------------------------------------------------------- |
| `tr`       | NT: a longer Textus Receptus reading restored into the Nestle 1904 base                                   |
| `tr-verse` | NT: the whole verse is absent from Nestle 1904 and comes from the TR (also `tr`)                          |
| `accent?`  | NT: restored TR word whose accents could not be recovered; written unaccented                            |
| `punct`    | NT: restored TR word that received punctuation moved or copied from the base word before the insertion  |
| `decap`    | LXX: Swete's unaccented capitals (`ΕΝ ΑΡΧΗ`) restored to a normal accented form                           |
| `caps`     | LXX: still in Swete's capitals; no unambiguous accented form was found (its audio: `audio/capitals.tsv`) |
| `lemma?`   | LXX: lemma guessed (form maps to several lemmas, or matched only without accents)                       |
| `siglum`   | LXX: an editorial siglum (U+2E00-U+2E0F) was removed here                                                 |
| `bracket`  | LXX: square brackets were removed from this word                                                          |

## NT merge rule

Base: Nestle 1904. Each verse is compared with Scrivener's TR (the `B` reading
of Robinson's `| A | B |` variants) by a weighted LCS over accent-stripped,
lowercased letters; movable nu (`εἰσίν/εἰσί`), `οὕτως/οὕτω`, `ἄχρις/μέχρις`
and elision are folded so spelling noise is not a variant; equal letters plus
equal Strong's number pair most strongly, then equal letters, then equal
Strong's number with the same first two letters and similar length
(`Δαυείδ/δαβιδ`).

- A run that only the TR has is restored (flag `tr`), unless it repeats words
  the base has elsewhere in the verse (word order), matches base words the TR
  lacks in a neighboring verse (verse-boundary shift), or sits next to a base
  word of the same part of speech that the TR lacks (a split substitution).
- Substitutions and word-order differences keep the base.
- Verses missing from Nestle 1904 come wholesale from the TR (`tr-verse`)
  unless their words sit in a neighboring Nestle verse.
- Restored words take lemma from Nestle's most frequent lemma for that Strong's
  number, Strong's and parsing from the TR, and accents from: the same RP verse
  (one matching spelling, consistent with Nestle's spellings for that Strong's
  number), the neighboring RP verses, Nestle's single spelling for those letters
  and Strong's number (accent differences caused by enclitics ignored), or the
  single Nestle/RP spelling for those letters. Otherwise `accent?`.

Every difference is listed in `reports/nt-variants.tsv` for footnoting.

## LXX

`sources/swete/NN-<id>.tsv` is read verse by verse, tokenized on whitespace,
and punctuation split off. Capitals are restored only when the
accent-stripped form has exactly one accented spelling (ignoring case and
grave/acute) across the transcribed LXX, Nestle 1904 and RP. A spelling
with no accent at all that is not a proclitic (ὁ, ἐν, οὐ ...) does not count
against its accented form: the few `και` and `το` Swete misprints without
an accent (kept as printed, #165) do not stop `ΚΑΙ` and `ΤΟ` being restored.
Lemmas and
Strong's numbers come only from a form table built from Nestle 1904 (and TR
forms through their Strong's numbers): exact accented form first, then
accent-stripped form when it maps to exactly one lemma (`lemma?`). The rest
stays blank for our own lemmatization later. Books without a transcription
file are listed as "not yet transcribed" in `reports/lxx-coverage.tsv`.

## Reports

- `reports/nt-variants.tsv` — `ref, kind, nestle1904, tr`; kinds: `insert`,
  `verse` (restored); `subst`, `subst-split`, `order`, `tr-omits`, `moved`,
  `moved-verse` (base kept).
- `reports/nt-unaccented.tsv` — restored words left unaccented, to accent by hand.
- `reports/lxx-coverage.tsv`, `reports/lxx-unmatched-forms.tsv` (top 200),
  `reports/lxx-capitals.tsv`.
- `reports/swete-b-alone.tsv` (#217) — every note of Swete's apparatus where
  B, the manuscript he prints, stands alone or nearly alone against the
  other manuscripts he cites, outside the deuterocanon (written by `make gsb`
  from `sources/swete/apparatus/NN-<id>.tsv`):
  `ref, words, matched` (our verse, word span and words), `leaf, line, note`
  (where Swete prints it), `b` (`alone`: two or more manuscripts differ and
  none stands with B; `nearly alone`: one stands with B against three or
  more), `with` (that one), `against` (each differing reading in Swete's
  notation with its first-hand witnesses: `y A | om F`), `spelling` (`yes`
  where every differing reading is only our words spelled otherwise: ει/ι,
  ν/γ before a velar, final ν), `collated` and `basis` (the manuscripts taken
  as extant on the leaf: its `# collated` margin siglum, `margin`, or where
  that line is not written yet every manuscript cited on the leaf, `cited`,
  which can overstate how alone B is). A manuscript Swete collates and does
  not cite reads our text; correctors do not count. Left out: Daniel (his
  text is 87), Genesis to 46:28 and Psalms 105:27-137:6 (his text is not B
  there), and notes where B's first hand differs from our text. Evidence
  only: the text we print does not change.
- `reports/brooke-mclean-b-alone.tsv` (#217) — the same report on
  Brooke–McLean's notes (Genesis to 4 Kingdoms; `sources/brooke-mclean/apparatus/`),
  kept apart from Swete's, with the same columns and thresholds. Swete collates
  only A in Judges, Ruth and Kingdoms, so his report finds nothing there. The manuscripts
  extant on a leaf are those printed above its notes, less any in parentheses
  (extant on part of the page only), and `collated` is that line as printed.
  `rell` stands for every minuscule of them the note does not name, `omn` for
  all; an uncial left out beside them decides nothing ("their evidence is not
  decisive", I.1 leaf 10) and is counted neither with B nor against it, nor is
  b beside `rell` where only its b′ or 𝑏 is named. `against` lists `rell` and `omn` by
  their manuscripts. For #222 rule 5: outside the
  revised stretches (`reports/kaige/revised.tsv`) each row is for the owner,
  never changed automatically.
- `reports/b-alone-review.tsv` (#222 rule 5) — a first pass for the owner
  to rule on in bulk, not a verdict: every row of the two B-alone reports
  above outside the revised stretches (`reports/kaige/revised.tsv`), alone
  and nearly alone, with a class for B's reading and a one-line reason
  (written by `make gsb`, `src/gsb/b-alone-review.ts`). Columns: `book, ref,
  source` (`swete` or `brooke-mclean`), `b, words`, `b_reading` (B's words,
  ours), `others` (the reading most witnesses give, with them; the first of a
  tie), `against` (all the readings, as in the report), `class` and
  `reason`. Greek evidence only: the readings themselves and our words, forms
  and lemmas in `greek/`. The classes, tested in this order on B's reading
  against `others`:
  - `undecidable`: the others' reading is abbreviated (`.`, `-`, `…`;
    Swete's `κ.` is καί).
  - The others omit B's words (B has a plus): `slip` (dittography) where B's
    first word repeats the word before or its last the word after;
    otherwise `distinctive`.
  - The others add words (`+`, `pr`; B has a minus): `slip` where the
    words B lacks end in the same three letters as the word before them
    (homoioteleuton) or begin with the same three as the word after them
    (homoioarcton); otherwise `distinctive`.
  - The same words in another order: `distinctive`.
  - Another number of words: `distinctive`.
  - Where only spelling differs, word for word: `slip` for ει/ι, ν before a
    velar, a movable ν or an elided vowel; for the other interchanges
    (αι/ε, η/ι, οι/υ, ω/ο, a doubled letter, another final ν) `slip` unless
    both forms occur in our text, then `undecidable` (it may be grammar:
    αὐτῷ/αὐτῶν).
  - Two or more words differ: `distinctive`.
  - One word differs: `undecidable` for a proper name; `slip` where B's
    form occurs nowhere else in our LXX and the others' does (a letter
    dropped, doubled or changed); `undecidable` where the others' form is
    not in our text, or either has no lemma in `greek/`; `undecidable` for
    another form of the same lemma (a grammatical disagreement is not
    checked); `distinctive` for another lemma.

  `reports/b-alone-review-counts.tsv` gives the rows of each class by book
  (`book, slip, distinctive, undecidable, total`, then `TOTAL`). Evidence
  only: the text we print does not change.
- `reports/asterisked.tsv` (#222 rule 2) — every span of our words that a
  Greek manuscript has under Origen's asterisk, from Swete's apparatus and
  Holmes–Parsons' notes, and what rule 2 did with it (written by
  `make gsb`; `src/gsb/asterisked.ts`, `src/gsb/our-text.ts`): `book, ref,
  words, text, witnesses, source, obelus, sign, exact, class, outcome,
  reason, places`.
  - A row's `kind` is not trusted: the words the print puts under the sign
    are lined up with ours. So a `substitution` that repeats our words is
    here, and so is an `addition` to the Sixtine that our text has at that
    place; an addition we lack is not.
  - `words` are our word numbers in `ref` (`3-5`; `16-10:16#3` runs into
    another verse). Spans of different extent are separate rows and may
    overlap.
  - `witnesses` have the asterisk; `obelus` are those that mark any of the
    same words with an obelus. Holmes–Parsons' XII is Swete's Q (`Qᵐᵍ` in the
    margin): one manuscript, not two.
  - `sign` is what the print says (the rows' `marks`), and `places` the
    notes, `<source>:<leaf>:<line>:<note>`.
  - `exact` is `yes` where the print says which words the sign covers.
  - `class` is `clear` where they are our words and `exact`. Otherwise it is
    `unclear`, with the `reason`: the print shows only where the sign begins;
    the words under it are ours only in part; the words stand twice in the
    verse; or the sign is a later hand's in ℵ, A or B, which are not
    Hexaplaric.
  - `outcome` is what became of the words ("Our text", rule 2, below):
    `applied` (left out), `excluded` (only the manuscripts that do not count
    alone have the sign), `kept` (another manuscript has an obelus on them,
    or the owner ruled so), `held` (left in, because the sentence would
    break), `rule 4` (rule 4 had already left them out) or `unclear`. Where
    a span's words differ it gives each, in their order (`held, rule 4`).
  - Left out: signs on a reading credited to the Three (rule 21).

  Both editions report signs only where they chose to, so a word that is not
  here is not shown to be free of one.
  One verse is placed by hand, 1 Esdras 8:40 of the Sixtine, our 8:42.
  `reports/asterisked-counts.tsv` gives, by book, the spans of each class and
  outcome (a span with two outcomes counts under both), and the words and
  whole verses rule 2 leaves out: `book, clear, unclear, applied, excluded,
  kept, held, rule 4, words, verses`, then `TOTAL`.
- `reports/swete-unresolved.tsv` (#272) — every reading Swete abbreviates
  (a word cut off, `γηρ.`; an ending, `-μενη`; an ellipsis, `...`) that our
  words at the lemma do not complete unambiguously, for review (written by
  `make gsb`, outside the deuterocanon): `ref, words, matched, leaf, line,
  note, witness, kind, op, reading, status`. The ones that do complete are
  `witness_readings.resolved` in the database (`schema.sql`).
- `reports/kaige/markers.tsv` (#222 rule 3) — the Greek style markers of
  the revised stretches, per chapter of Judges, 1-4 Kingdoms and the
  controls (Genesis, 1-2 Chronicles): `book, chapter, witness` (`B`
  Swete's text; `A` with Alexandrinus' readings from the apparatus
  applied), `words`, then each marker's count and rate per 1,000 words.
  Written by `make gsb/kaige`, not `make gsb` (it reads the literal layer's
  grammar tags). The markers, their Greek-internal justification and the
  candidate boundaries are in `reports/kaige/README.md`. Evidence only.

## Our text (#222)

Our Greek text: Swete's, departing from it only by the rules of #222, from
Greek evidence alone. Written by `make gsb` (`src/gsb/our-text.ts`) for the
books that depart from Swete: by rule 2 every book with an `applied` span in
`reports/asterisked.tsv`, and by rule 4 Judges and 2-4 Kingdoms
(`src/gsb/lucianic.ts`), where rule 2 applies too. A book with no file is
Swete's throughout.

### Where it is read (#452)

The literal layer, the database, the site, the search, the API and the
council read our text (`readBookText` in `src/gsb/translation.ts`). How to
change it is in `literal/README.md`, "Changing our text". `greek/`, the
reports, the decisions and every apparatus row stay on Swete's text, which
the compare view shows whole.

- **Word numbers** are Swete's and never change: a word left out leaves a
  gap, so `<ref>#<n>` names the same word in `greek/`, the literal layer and
  the council's threads. A word put in, `3.1` here, is `3.001` everywhere
  else (its place after word 3 in thousandths, so `3.10` is `3.01`, and the
  numbers sort in reading order).
- **A verse left out whole** keeps its place, its ref and its numbers: a row
  of `verses` with no Greek, no words, no English and nothing to search or
  review. The pages say our text does not have it, and why.
- **`text_departures`** in the database has each word of Swete's left out or
  corrected and each word put in, with its rule and witnesses. The note under
  a verse on `/study/` and `/review/`, the compare view and the API read it.
- **What names a word**: `make gsb/literal/check` fails on an override or a
  pin on a word or a verse our text does not have (`dangling-override`), and
  `make gsb/lint` on a hand translation's segment or note.
- **The council**: a thread on a word since left out keeps its quote and
  marks no word; a saved alignment lets go of the word, and English left with
  no Greek is unassigned (`onWords` in `src/council/alignment.ts`).

- `text/decisions.tsv` (by hand) — words rule 2 would leave out and the text
  keeps, places rule 4 cannot settle, and the words and points beside what
  the rules change: `book, ref, words` (`3` or `3-5`,
  numbered as in `greek/`; `3.1` is a word put in, as in
  `text/NN-<id>.words.tsv`), `decision` (`keep`: a ruling that the words
  stay, for the reason in `why`; `hold`: the omission would break the
  sentence, and there is no ruling yet (none now); `read 54`: rule 4's variant
  units that touch the words (the verse's last word reaches those put in after it;
  `3.1` is the gap after word 3)
  are read as that manuscript of the group has them, and a further row in the
  same unit that names another manuscript sets only its own words (Judg 1:14);
  `read B`: they stay as B has them;
  `read αἴρω for ερω`, #448: one word of an adopted reading stays ours, the
  rest of the reading as it is; `point ,`, `point .`, `point ·`, `point ;`
  and `point none`, #448: the point after that word of the finished text)
  and `why`. A `hold` or `keep` may cover part of a span. One that names a
  word the rule would not leave out, or words in no variant unit, fails the
  build, as does one that names a word not put in, a point already there, or
  a word or point of a book whose text we do not change.
  `#` begins a comment.
- `text/accents.tsv` (by hand, #444) — the accents and capital of a word
  rule 4 puts in, where our own text does not settle them, and of a word of
  ours whose neighbors a rule changed (#448, `n` a whole number: `ὁ
  judg.20.9 6`, where Swete's ὃ is no longer a relative): `form` (as a
  lexicon has it, `ἤ`, `Ἄρβεαι`), `ref` and `n` (the word's place as in
  `text/NN-<id>.words.tsv`; no `n`: every such word of the verse; no `ref`:
  every place), and `note` (why, where there is a choice; `a name with no
  model in our text`). Accented from Greek grammar and our own text's forms,
  names as Swete accents his. A form read differently in different places
  has a row for each. A word put in that nothing settles, one with no accent
  that is not an enclitic, a proclitic or elided, and a row no word uses fail
  the build, by name. `#` begins a comment. Another maker's model accented all
  1,300 rows again, blind: 136 differed, 95 of them only in the capital that
  opens a speech; of the other 41, seven were settled its way, each on how
  Swete prints that name.
- `text/NN-<id>.tsv` — the verse table, as `sources/swete/NN-<id>.tsv`
  (`chapter, verse, text`), from the words of `greek/NN-<id>.tsv`. A verse
  whose every word is left out stays, empty. Where a left-out span ends a
  sentence, its point passes to the word before it (`Σεναάρ·`, Dan 1:2),
  across verses too. A point the print already has there stays, except that
  a question whose end is left out keeps its mark (Job 19:23). Where the
  sentence as it now stands wants another, `point` in `text/decisions.tsv`
  sets it (#452): `θλιβήσεται.` (Job 20:22), whose comma led to a clause left
  out. A comma stays where the verse runs on into the next (Job 22:23, Dan
  7:15). A word that stays is set for its new neighbors as in rule 4's books
  ("The words that stay", below): by rule its accent (`καθεύδοντος`, Deut
  11:19, where Swete's `καθεύδοντός` has lost its σου; `ἰαταί.`, Job 13:4),
  for the next verse's first word where no point ends its own, and by
  `text/accents.tsv` a capital (`Διότι`, Dan 2:5, which now begins the
  speech). Any other accent is Swete's.
- `text/NN-<id>.words.tsv` — every word of Swete's text, numbered as in
  `greek/`: `ref, n, word, status` (`kept`, `omitted`), `source` (`swete`:
  the manuscript Swete prints; in Daniel 87), and where it departs from
  Swete, `rule` (`#222 rule 2`), `witness` (as printed: `87`, `XII, 88`) and
  `apparatus` (each note, `<source>:<leaf>:<line>:<note>`, as `places` in
  `reports/asterisked.tsv`). A word that stays and is corrected (`kept`) has
  the word as our text has it, `rule` `#448` and the word Swete prints in
  `apparatus` (`swete καθεύδοντός`). The books of rule 4 have one more
  column, `form`, below.

### Rule 2: Origen's signs

Words a Greek manuscript has under the asterisk (※) are left out; words
under the obelus (÷, and the dotted forms: see `sources/swete/README.md`)
stay. The evidence is `reports/asterisked.tsv`, and by the owner's rulings
of 2026-12-25:

- Only `clear` spans are applied. Words only a manuscript's margin has under
  the sign count: the manuscript's own text lacks them.
- Holmes–Parsons' 22, 23, 36, 48, 96, 231 and 238 do not count alone. Most
  of what they mark by themselves is long passages and whole verses (Jer
  20:7, 21:8, 39:1-2) that neither edition reports under the sign in Q, 86
  or 88. The list is `NOT_ALONE` in `src/gsb/our-text.ts`.
- Where another manuscript has an obelus on the same words, they stay (Jer
  4:26).
- An omission that would leave a broken sentence is not made, judged from the
  Greek alone after all the omissions around it, and recorded in
  `text/decisions.tsv`.
- In Judges and 2-4 Kingdoms rule 4 goes first, and rule 2 leaves out only
  words that still stand after it.

Signs only the Syro-Hexapla gives are out under rule 21 and are not in the
apparatus rows.

### Rule 4: the Lucianic reading in the revised stretches of Kingdoms and Judges

Inside the stretches the owner ruled revised (`reports/kaige/revised.tsv`:
2 Kgdms 10:1 to 3 Kgdms 2:11, 3 Kgdms 22:1 to the end of 4 Kgdms, and the
whole of Judges), our text
takes the reading of the unrevised Lucianic group where it differs from B
and at least two of its manuscripts agree. Outside them B stands: 1 Kingdoms
departs from Swete only by rule 2.

- **The group** is five manuscripts, by their Holmes–Parsons numbers: 19,
  108, 82, 93 and 127. Brooke–McLean cites them as b′ (19), 𝑏 (108), o (82),
  e₂ (93) and c₂ (127), and b is b′ and 𝑏 agreeing (its list of
  manuscripts, part II.1 leaves 11-12, read on the scan; II.2 leaf 13 keeps
  the symbols for Kings). Holmes–Parsons cites 19, 82, 93 and 108 and never
  127 in Kingdoms, so 127 comes from Brooke–McLean alone. A manuscript is
  counted once, whichever edition or siglum gives it: b is two
  manuscripts, and b in one edition with 19 and 108 in the other is still
  two.
- **In Judges** the group is the one Brooke–McLean's preface to part I.4
  names: the minuscules glnow, whose type the uncial fragments K and Z
  share. Its list of manuscripts (part I.1) gives g as Holmes–Parsons 54, l
  59, n 75 and o 82; w (Athens, Nat. Libr. 44), K and Z are not in
  Holmes–Parsons. b (19, 108) is not of the group in Judges, and e₂ begins
  with Ruth. Holmes–Parsons' 59 ends at 21:7.
- **What each manuscript reads.** Brooke–McLean collates its manuscripts in
  full, so where it is silent a manuscript extant on the page (its
  `# witnesses` line; a parenthesized siglum, extant on part of the page, does
  not count, unless the edition says which verses there the manuscript omits:
  it has the rest, `(b)`, `(o)` and `(c₂e₂)` beside `22:41-51 om boc₂e₂`)
  reads B, or, where the edition prints other words than ours, those (below); `rell`
  and `omn` stand for the group's manuscripts the note does not otherwise
  name, but not for one that another note names as leaving out the words
  (Judg 18:3) or for a wider stretch (2 Kgdms 23:18, #450). A note that only
  moves words past these does not count as one (2 Kgdms 18:11), and a word
  noted `post υδατα 2°` goes after the second ὕδατα of the verse (4 Kgdms
  3:22). Holmes–Parsons prints the Sixtine, so its silence says nothing; it
  speaks only where it cites a manuscript. A manuscript's verse is our
  words with each of its readings applied, then lined up with ours as a
  whole, so the same text gives the same reading wherever a note printed it.
  Brooke–McLean's reading stands where the editions differ; where
  Holmes–Parsons alone cites a manuscript (Brooke–McLean's reading of it
  unclear), its reading is used.
- **A variant unit** is a run of our words and the gaps between them that
  some manuscript of the group changes, runs that touch joined. In each, the
  manuscripts are grouped by their text (spelled alike: no accents, ει as
  ι, but not at the end of a word in -σει, -ξει or -ψει, which would be the dative of a word
  in -σις for its accusative (2 Kgdms 16:12 ταπεινώσει, ταπείνωσιν; so πόλει
  and πόλιν), ω as ο,
  αι as ε, single letters for double, no movable ν, assimilated ν, οὐκ/οὐχ). A manuscript named with words of its own inside a reading,
  `παρα τας (τους m) βοας`, counts for that reading; the words adopted are
  those most of the reading's manuscripts have, and of several as common the
  ones printed as the reading. So with a note's details on part of a reading
  (`rell`, `omn` and several sigla in one detail among them): 4 Kgdms 18:18
  has `Ἰωὰχ υἱὸς Σαφφάν`, the words of the group's manuscripts, not those
  printed. The reading of the largest group is adopted when it is not
  B's, has two or more manuscripts, and no other group (B's included) is as
  large. Where the outcome is different with Holmes–Parsons' reading of a
  manuscript in place of Brooke–McLean's, nothing is applied ("the two
  editions disagree"), but for the agreed readings below. A place this cannot
  settle is decided by hand, with its
  reason, in `text/decisions.tsv`: at Judges 19:8 the owner ruled (#423) that
  ἀπελθεῖν stands for πορευθῆναι, since both editions give it and differ only
  on the τοῦ before it.
- **Agreed readings (#455):** where Brooke–McLean can be read for at least two
  manuscripts of the group, is unclear for none of them, and gives them all
  one reading (spelled alike, as above) that is not B's, that reading is
  adopted whatever Holmes–Parsons gives, and `why` says "the editions differ
  on 82; Brooke–McLean's agreed reading stands". Brooke–McLean collated its
  manuscripts in full, and Holmes–Parsons prints readings sent in by many
  hands. Silence is an agreed reading only where the edition's words are not
  ours. Where Brooke–McLean itself divides the group, the rule above holds.
- **Where the edition's text is not ours (#459).** In Judges Brooke–McLean
  prints a corrector's words of B in seven places where Swete, and so our
  text, keeps the first hand's
  (`sources/brooke-mclean/apparatus/judg/text.txt`). A manuscript it is silent
  on there reads the edition's words, not ours: all five have αὐτοῦ after
  τοὺς ἀδελφούς at Judg 9:24. A note on those words is read on them (20:25
  `παντες ουτοι ελκοντες] παντων τουτων σπωμενων`, which leaves the edition's
  ῥομφαίαν). The corrector is no witness of the group: the words are adopted
  because its manuscripts have them. In 2-4 Kingdoms there is no such place:
  the edition keeps B* wherever Swete does.
- **A note on words not quite ours (#457).** Brooke–McLean's rows leave a
  lemma that is not our word `unmatched`; rule 4 still puts the note on our
  words where the place is plain: the words stand as printed in our verse of
  that number (4 Kgdms 4:6, which Swete's page divides otherwise); the lemma
  is one place's word in another spelling (`ηθελησεν`, our ἐθέλησεν,
  2 Kgdms 13:9), or is two of our words written as one (`δανειδαν`, 24:6);
  or it has an article ours lacks (`τον αγρον`, Judg 9:42). A lemma under
  five letters, or one with two such places, stays unplaced.
- **A reading for the end of one verse and the start of the next (#457)**
  stands whole in the verse the note is printed under, and the lemma's words
  are left out of the other (Judg 5:10-11 and 5:13-14, 2 Kgdms 23:5-6,
  4 Kgdms 22:18-19). An omission over two verses is a gap in the manuscript,
  not a reading, and stays unplaced.
- **Whole verses (#452).** Where Brooke–McLean notes that every manuscript of
  the group on the page leaves out a verse, or a run of whole verses (`om totum
  comma`, `22:41-51 om boc₂e₂`), our text leaves them out: the group has the
  matter elsewhere, and its words there are adopted already, so B's verse would
  tell it twice. Those are 2 Kgdms 23:30 and 23:31b (Swete prints the two
  names after 23:39), 3 Kgdms 22:41-50 (in 16:28a-h), and 4 Kgdms 11:21 (in
  12:1), 13:12-13 and 14:15 (in 13:25) and 13:23 (in 13:7). The note's numbers
  are the edition's: a verse of ours is left out if every note on its words
  stands under one of them, so our 3 Kgdms 22:51 stays, which is the edition's
  22:52 and which the group has. A verse only some of the group leave out stays
  as it is, and those manuscripts are no witness in it. A manuscript that lacks
  the page or has it in part, a space left for the words and a doubtful note
  (`uid`) are not omissions. Holmes–Parsons does not decide it (#455).
- **Where the text left would not read (#455).** A unit is settled by itself,
  so B's words can be left beside a reading adopted next to them that needs the
  group's (Judg 3:11 had "forty years fifty"). Such a place is read as one
  manuscript of the group by `read 54`, which can name the gap after a word
  too (`5.1`, the words put in after word 5: 2 Kgdms 20:7 `τῷ λαῷ`). Where
  Brooke–McLean's note could not be put on our words and so leaves that
  manuscript with B's, it is read as Holmes–Parsons has it (Judg 7:1, #457). The
  rest of the units "the two editions disagree" keep B.
- **Not applied, and reported:** readings that change only spelling (a name
  in -εαι for our -εε, Βηρσάβεαι, is one); a
  group divided evenly or mostly with B; a reading the editions disagree on;
  a manuscript's reading the edition qualifies (a detail of other words
  after its siglum, or a parenthesis or `⟦ ⟧` detail naming it that the rows
  keep as a mark, `⟦εγενετο b⟧`; a corrector's or a
  margin's reading is not the manuscript's text and is left out); notes
  that cannot be put on our words (Holmes–Parsons' Sixtine lemmas our text
  lacks, an omission across two verses, an abbreviation that does not
  resolve); and whole verses moved or added, or left out by only some of the
  group: a manuscript is no witness in verses it leaves out. Holmes–Parsons notes
  that move words (`ponit`, `habet ante`), a whole verse (`Tot. com.`), or
  are printed doubtful (`ambiguous:`) are unclear.
- **Adopted words** are printed without accents. Each takes its accents
  and capital (#444) from, in order: a row of `text/accents.tsv` for its
  place; the word of ours with the same letters (or another spelling of them)
  it stands in place of; a row there for its letters; our spelling of the
  name, below; our one accented form of its letters, anywhere in the Old
  Testament. Swete's practice is followed:
  Κύριος has its capital where no article stands before it, a word that takes
  the place of the first of a sentence or speech takes its capital, and the
  accents are set for the next word (a grave, an enclitic's second accent).
  A nomen sacrum (κ̅ς̅) is written out from our words.
- **Names (#448):** a name that differs from ours only in spelling, as above,
  is written as ours is: the spelling of the verse, else of the book, else of
  the rest of our text (Ἐλεισαῖε, not Ἐλισαῖε; Ἐδώμ, not Αἰδώμ). A name that
  is another form stays as the manuscripts have it (Σαλμανά), and a row in
  `text/accents.tsv` for a name's letters keeps it as adopted.
- **The words that stay (#448)** are Swete's, but one that no longer fits
  because a word beside it changed is corrected. By rule: where a stop, an
  enclitic or another word now follows and something of another kind followed
  in Swete, its accent is set for what follows (4 Kgdms 1:8 `οὗτος`, where
  Swete's `οὗτός` has lost its ἐστιν). By hand, in `text/accents.tsv`: a capital, a
  breathing, or an enclitic's own accent. What Swete prints among his own
  words is not touched. A word of an adopted reading that breaks the sentence
  goes back to ours by `read X for y` in `text/decisions.tsv`.
- **Points:** a word left out passes its closing point to the word before it;
  words put in after a closing point take it, but a single word put in ahead
  of the next (`pr και`) leaves it before itself (4 Kgdms 4:3 `κενά· καὶ
  μὴ`). A point so moved never follows a word that leads the next (καί, ὅτι,
  a preposition, an article, a relative): it goes back before it (2 Kgdms
  24:14 `σφόδρα, καὶ εἰς χεῖρας`; 4 Kgdms 9:16 `Συρίας, καὶ [ἀνὴρ δυνάμεως·
  καὶ] Ὀχοζείας`), and is dropped after a word that opens a speech or a word
  of ours but καί, and before a pronoun (2 Kgdms 16:4 `τοῦ κυρίου μου`). Where the
  sentence wants another, `point` in `text/decisions.tsv` sets it (#448).

Files: `text/NN-<id>.tsv` as above; `text/NN-<id>.words.tsv` with a
`form` column: every word of Swete's (`kept`, `omitted`) and every word put
in (`added`, numbered `n.k`, the k-th after our word n, source `lucianic`),
with `rule` (`#222 rule 4`, or `#222 rule 2` with that rule's `witness` and
`apparatus`), `witness` (the manuscripts that read it),
`apparatus` (each edition's `leaf:line:note` and siglum) and `form`
(what settled its accents: `ours`, the word of ours it stands in place of;
`corpus`, our one form of its letters; `table`, `text/accents.tsv`; `name`,
our spelling of the name; `for ερω`, our word read for the one named). A word
of Swete's that stays and is corrected has `rule` `#448`, the word he prints
in `apparatus` (`swete ὃ`) and in `form` `seat` (its accent set for the next
word) or `table`. And
`reports/lucianic-kingdoms.tsv` (Judges: `reports/lucianic-judges.tsv`): every variant unit in the revised
stretches, and every note that cannot be put on our words: `book, ref,
ours, reading, result` (`adopted`, `not applied`), `why`, `for` (the
manuscripts that read it), `with_b`, `others`, `unclear` (manuscripts left
out, and why) and `apparatus`.

## `lexicon/strongs.tsv`

`strong, lemma` (Nestle 1904's lemma for the number, else Strong's headword),
`strongs_headword`, `gloss` (Dodson, brief), `definition` (Dodson's longer
definition, else Strong's), `definition_source`.
