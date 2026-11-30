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

Each `sources/*/README.md` gives the upstream URL, pinned commit and the
upstream public-domain or CC0 statement.

## Commands

```sh
make gsb/fetch   # download the pinned sources (checksums in sources/SHA256SUMS)
make gsb         # rebuild greek/, reports/ and lexicon/ (unchanged files are left alone)
make gsb/check   # fail if the committed output is stale
make test        # includes scripts/lib/test/gsb/test.scm
```

Code: `scripts/gsb-fetch.sh`, `scripts/gsb-build.sh` -> `scripts/gsb-build.scm`,
shared helpers in `scripts/lib/gsb.scm`.

## Data files

The translation's hand-edited and generated data files are YAML, each checked
against the JSON Schema (draft 2020-12) for its kind in `schema/`:

| files | schema | format |
| ----- | ------ | ------ |
| `lexicon/glosses/NN-<letter>.yaml` | [`glosses.schema.json`](schema/glosses.schema.json) | `translation/README.md` (generator fields: `literal/README.md`) |
| `lexicon/readable-avoid.yaml` | [`readable-avoid.schema.json`](schema/readable-avoid.schema.json) | `translation/README.md` |
| `literal/overrides/NN-<id>.yaml` | [`overrides.schema.json`](schema/overrides.schema.json) | `literal/README.md` |
| `literal/phrases.yaml` | [`phrases.schema.json`](schema/phrases.schema.json) | `literal/README.md` |
| `literal/NN-<id>/CCC.yaml` (generated: never edit) | [`literal-chapter.schema.json`](schema/literal-chapter.schema.json) | `literal/README.md` |
| `translation/NN-<id>/CCC.yaml`, `book.yaml` | [`translation.schema.json`](schema/translation.schema.json) | `translation/README.md` |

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
make gsb/db      # build/gsb/gsb.sqlite, published to wwwroot/bible/versions/gsb/data/; needs sqlite3 3.38+
make gsb/site    # every GSB page and the page data, read from the database only
./scripts/gsb-db.sh doctor   # check sqlite3
```

Both are incremental: `make gsb/db` rebuilds only when a file it reads has
changed (`GSB_DB_INPUTS` in the `Makefile`; a full build takes about 80
seconds), and `make gsb/site` re-renders a book's page and data files only
when that book's rows or the renderer changed (each book page records a hash
of what it was made from on its second line; about 12 seconds when nothing
changed, under two minutes for everything).

**Size and publishing.** The working database is `build/gsb/gsb.sqlite`
(gitignored). Static hosting refuses files over 100 MB, so `make gsb/db`
always publishes `data/gsb.sqlite.gz` (gzip -6, about 29% of the size) and
publishes the plain `data/gsb.sqlite` only while it is at most 90 MiB
(`GSB_PLAIN_MAX`); above that the pages offer the compressed file alone and
say how to unpack it. It stays one database: the large tables are stored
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
literal layer's tables grow about fivefold); so from roughly the next few
translated books on, only the `.gz` is published, with ample room under the
limit.

**Deploying.** Whatever builds the site for deployment (`make render`, which
runs `make gsb/db` and `make gsb/site`) needs Guile 3, GNU make, `gzip`, and
the `sqlite3` command-line program 3.38 or newer with JSON and FTS5 (Ubuntu's
`sqlite3` package has them; `./scripts/gsb-db.sh doctor` checks). The
renderer also uses that program's `sha3_query()` to skip unchanged books;
without it every page is rendered, which is slower but correct. The build
writes `build/` (gitignored) besides `wwwroot/`.

The schema and data dictionary is `schema.sql` (also stored in the database as
`meta.schema`). Code: `scripts/gsb-db.sh` -> `scripts/gsb-db.scm` and
`scripts/lib/gsb-db.scm` (loader: text files -> SQLite), `scripts/gsb-site.scm`
(renderer: SQLite -> HTML and JSON). A new input is a `CREATE TABLE` in
`schema.sql`, one insert in `write-sql` in `scripts/lib/gsb-db.scm`, and its
path in `GSB_DB_INPUTS` in the `Makefile`.

Published at `/bible/versions/gsb/`:

| address    | what                                                                    |
| ---------- | ----------------------------------------------------------------------- |
| `/`        | landing page: links, download, why, limits, sources                     |
| `text/`    | the readable translation as a plain reading text, `#genesis-1-1` anchors |
| `study/`   | the study edition's index: every book with its progress, why, limits, the legend; forwards old `study/#genesis-1-1` links to the book page |
| `study/<slug>/` | one book: Greek and English side by side, word lookup, notes (`study/genesis/#genesis-1-1`; slug as in the anchors: `psalm`, `1-samuel`, `esther`) |
| `study/concordance/` | every gloss with its reasoning (`#lemma-ἀρχή`)                    |
| `data/`    | the dataset page; `gsb.sqlite` (while under 90 MiB), `gsb.sqlite.gz`, `schema.sql`, and the per-book files the study pages load |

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
those books), `role` (`main`; `comparison` for Theodotion's Susanna, Daniel and
Bel and Sinaiticus Tobit, which follow their main text), `source`, `notes`,
`chapters` (the book's chapter total, filled once verified; the site labels an
Old Testament book "partially transcribed" while it has fewer chapters than
this, or always when it is blank; Esther counts its six lettered additions
A-F as chapters, 10 + 6 = 16).

## `greek/NN-<id>.tsv`

UTF-8, NFC, tab-separated, header row, one row per Greek word in text order.

| column   | meaning                                                                                        |
| -------- | ---------------------------------------------------------------------------------------------- |
| `ref`    | `<id>.<chapter>.<verse>`; LXX verses use the common numbering Swete prints in parentheses (rule 7), converted to the English chapter division where Hebrew and English differ (`gsb/sources/swete/versification.tsv`), including lettered verses and half verses (`3kgdms.2.35a`, `gen.31.48a`) and one Greek verse for several common ones as Swete prints it (`exod.37.4-5`, `exod.36.34,36b`); rows keep Swete's printed order, so a transposed verse comes out of numerical order (`gen.35.21` before `gen.35.16`); Esther's Greek additions have the letter Swete prints as their chapter (`esth.A.1` ... `esth.F.11`), standing in printed order between the numbered chapters (anchor `#esther-a-1`) |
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
| `caps`     | LXX: still in Swete's capitals; no unambiguous accented form was found                                   |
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
grave/acute) across the transcribed LXX, Nestle 1904 and RP. Lemmas and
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

## `lexicon/strongs.tsv`

`strong, lemma` (Nestle 1904's lemma for the number, else Strong's headword),
`strongs_headword`, `gloss` (Dodson, brief), `definition` (Dodson's longer
definition, else Strong's), `definition_source`.
