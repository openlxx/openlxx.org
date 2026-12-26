-- Greek Source Bible (GSB) database: schema and data dictionary.
--
-- One SQLite file holds the whole project: the Greek text in two verse
-- numberings, every word with its lemma, Strong's number and grammar tag,
-- the lexicon, our concordance of English glosses with the reasoning for
-- each, the translation and its word-by-word alignment, the translation
-- notes, and every decision made while transcribing Swete's Septuagint from
-- the page scans. Every page of https://openlxx.org/ is rendered from it.
--
-- It is built by `make gsb/db` (src/gsb/db.ts) from the text files in
-- the repository's data/ directory, which are where edits are made; the same
-- files always give the same database. Dedicated to the public domain (CC0
-- 1.0); no attribution needed.
--
-- Size: the large tables are kept compact (WITHOUT ROWID keys, no index that
-- repeats a key, values that repeat another column stored once: the
-- transcription_decisions and verse_text views spell them out), so the file
-- stays small. It is published compressed, as gsb.sqlite.gz (gunzip
-- unpacks it).
--
-- Conventions:
--   * A verse is addressed by `ref`, '<book id>.<chapter>.<verse>':
--     'gen.1.1', 'john.3.16'. Verse labels can be lettered or combined as
--     Swete prints them ('gen.31.48a', 'exod.37.4-5'), so `verse` is text.
--   * A word is addressed by (ref, n), n counting from 1 within the verse as
--     Swete prints it. Where our text leaves a word of his out its number is
--     not used, and a word our text puts in has a number between two of his,
--     in thousandths: 3.001 is the first after word 3 (see text_departures).
--   * Empty values are NULL. Text is UTF-8, Unicode NFC.
--   * Flags and lists of forms are JSON arrays: use json_each().
--   * Rows keep the order of their source files; `id`/`ord` columns record it.

-- Facts about the dataset as a whole, one row per key: name, license,
-- license_statement, description, updated (the latest transcription date),
-- schema (this file), resource_gaps (markdown), readme_greek and
-- readme_translation (the format documents, markdown).
CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Each pinned public-domain or CC0 source, with its README: upstream URL,
-- pinned version and the upstream public-domain or CC0 statement.
CREATE TABLE sources (
  name   TEXT PRIMARY KEY,  -- 'swete', 'nestle1904', 'tr', 'rp', 'dodson', 'strongs'
  readme TEXT NOT NULL      -- markdown
);

-- The books in our order: conventional Septuagint order for the Old
-- Testament, then the usual New Testament order.
CREATE TABLE books (
  ord              INTEGER PRIMARY KEY,  -- 1, 2, ... in book order
  nn               TEXT NOT NULL,        -- file prefix: '01'
  id               TEXT NOT NULL UNIQUE, -- 'gen', '3kgdms', 'tob-s'
  english          TEXT NOT NULL,        -- 'Genesis', '3 Kingdoms (1 Kings)'
  greek            TEXT NOT NULL,        -- 'Γένεσις'
  testament        TEXT NOT NULL,        -- 'OT' or 'NT'
  deuterocanonical INTEGER NOT NULL,     -- 1 for books outside the 39-book Protestant Old Testament
  role             TEXT NOT NULL,        -- 'main', or 'comparison' (Sinaiticus Tobit)
  source           TEXT,                 -- 'swete', 'nestle1904'
  notes            TEXT,
  chapters         INTEGER,              -- the book's chapter total, once verified
  slug             TEXT NOT NULL         -- verse anchor prefix on the site: 'genesis' in #genesis-1-1
);

-- One row per verse, in printed order. Every verse carries both numberings
-- (owner, 2026-12-01, #67): `swete_ref` is Swete's own (Septuagint) number
-- where the verse begins, `english_ref` the traditional English Bible one.
-- `ref`, the stable id, is the common (English) numbering for most books;
-- Psalms, 2 Esdras and Daniel 3:24-97 keep Swete's numbers in it, and
-- Esther's Greek additions are our lettered verses after the verse they
-- follow ('esth.1.1a' ... 'esth.1.1q' for addition A, Swete's 'A:1' ...).
CREATE TABLE verses (
  id         INTEGER PRIMARY KEY,  -- printed order across the whole Bible
  ref        TEXT NOT NULL UNIQUE, -- 'gen.1.1'
  book       TEXT NOT NULL REFERENCES books(id),
  chapter    INTEGER NOT NULL,
  verse      TEXT NOT NULL,        -- '1', '48a', '4-5', '34,36b', '17aa' (Esth 4:17aa)
  swete_ref  TEXT,                 -- LXX: Swete's own chapter:verse ('3:1' for common 2:25; 'A:1' for esth.1.1a)
  english_ref TEXT UNIQUE,         -- the traditional English chapter:verse as '<slug>.<chapter>.<verse>', the slug
                                   -- naming the English book as books.slug does: 'psalm.23.1' for ps.22.1,
                                   -- 'nehemiah.4.1' for 2esd.14.1, 'esther.11.2' (the Vulgate number Swete prints) for esth.1.1a,
                                   -- 'daniel.3.24' for dan.3.91, else the ref's own numbers ('genesis.1.1').
                                   -- NULL where English Bibles have no such verse (a psalm title that is its own
                                   -- verse, Ps 151, Dan 3:24-90). From data/sources/swete/english.tsv.
  leaf_first INTEGER,              -- LXX: scan leaf and printed line where the verse starts ...
  line_first INTEGER,
  leaf_last  INTEGER,              -- ... and where it ends (see transcription_pages)
  line_last  INTEGER,
  printed    TEXT,                 -- LXX: the verse exactly as Swete prints it (capitals, brackets, and the words
                                   -- our text leaves out), stored only
                                   -- where that differs from `greek` (NULL: as `greek`; verse_text.printed fills it in)
  greek      TEXT NOT NULL         -- the words as published, with punctuation (words.pre || word || post);
                                   -- '' where our text leaves the whole verse out: it keeps its place and
                                   -- number, and has no words or translation
);
CREATE INDEX verses_book ON verses(book, chapter);

-- One row per Greek word.
CREATE TABLE words (
  ref    TEXT NOT NULL REFERENCES verses(ref),
  n      INTEGER NOT NULL,  -- 1-based position in the verse; restored TR words are numbered in place. LXX:
                            -- the position in Swete's verse, so a number can be missing, or lie between two (3.001)
  book   TEXT NOT NULL,
  pre    TEXT,              -- punctuation before the word: '(' '“'
  word   TEXT NOT NULL,     -- elision written U+2019: 'κατ’'
  post   TEXT,              -- punctuation after: ',' '.' '·' ';'
  lemma  TEXT,              -- dictionary form, where known (LXX: from the reading in morph when there is one)
  strong TEXT,              -- 'G1'..'G5624' (New Testament vocabulary only). LXX: where the
                            -- literal layer changes the lemma, the table's number if the new lemma
                            -- is only its spelling (spellingVariant in src/gsb/db.ts), else the
                            -- new lemma's number, or none
  morph  TEXT,              -- Robinson parsing code: 'V-PAI-3S'. NT: Nestle 1904's. LXX: the reading
                            -- the scripted literal layer chose (form_analyses, else the same form's
                            -- New Testament reading, chosen in context; see data/literal/README.md)
  flags  TEXT,              -- JSON array, see below
  PRIMARY KEY (ref, n)
) WITHOUT ROWID;
-- Flags:
--   tr        NT: a longer Textus Receptus reading restored into the Nestle 1904 base
--   tr-verse  NT: the whole verse comes from the TR (also tr)
--   accent?   NT: restored TR word whose accents could not be recovered
--   punct     NT: restored TR word given punctuation from the base word before it
--   decap     LXX: Swete's unaccented capitals restored to an accented form
--   caps      LXX: still in Swete's capitals (no unambiguous accented form)
--   lemma?    LXX: lemma guessed (several candidates, or matched without accents)
--   siglum    LXX: an editorial siglum was removed here
--   bracket   LXX: square brackets (letters lost in the manuscript) removed from this word

-- Where our own text (#222, data/text/) departs from Swete's: a word of his
-- we leave out, one we put in, or one of his we correct. verses.printed has
-- the whole verse as he prints it.
CREATE TABLE text_departures (
  ref       TEXT NOT NULL REFERENCES verses(ref),
  n         INTEGER NOT NULL,  -- as words.n; an omitted word's number has no row in words
  status    TEXT NOT NULL,     -- 'omitted', 'added', 'corrected'
  swete     TEXT,              -- Swete's word (NULL for a word put in)
  rule      TEXT,              -- '#222 rule 2': the rule of data/README.md, "Our text"
  witness   TEXT,              -- the manuscripts it rests on, as printed: 'XII, 88'
  apparatus TEXT,              -- where their notes are, '<source>:<leaf>:<line>:<note>'
  PRIMARY KEY (ref, n)
) WITHOUT ROWID;

-- The printed lines of a verse set as poetry (Psalms): one row for the verse's
-- first word and one for each word that starts a printed line. Swete's
-- turned-over line ends ({S2} in the page files) run on with the line before.
CREATE TABLE verse_lines (
  ref    TEXT NOT NULL REFERENCES verses(ref),
  n      INTEGER NOT NULL,  -- words.n of the line's first word
  kind   TEXT NOT NULL,     -- 'S' at the left edge, 'S1' indented, 'T' a line of the psalm's title
  PRIMARY KEY (ref, n)
) WITHOUT ROWID;

-- Strong's Greek dictionary with Dodson's glosses.
CREATE TABLE lexicon (
  strong            TEXT PRIMARY KEY,  -- 'G746'
  lemma             TEXT,              -- Nestle 1904's lemma for the number, else Strong's headword
  strongs_headword  TEXT,
  gloss             TEXT,              -- Dodson, brief
  definition        TEXT,              -- Dodson's longer definition, else Strong's
  definition_source TEXT               -- 'dodson' or 'strongs'
);

-- Our concordance: one English gloss per Greek lemma per sense, each with
-- the reasoning. The literal layer is checked against it by script.
CREATE TABLE glosses (
  lemma    TEXT NOT NULL,
  sense    TEXT NOT NULL,     -- the sense's name, unique within the lemma: 'beginning', 'rule'
  ord      INTEGER NOT NULL,  -- 1 = the lemma's default sense
  gloss    TEXT NOT NULL,     -- the gloss; '' = English leaves the word unrendered
  forms    TEXT NOT NULL,     -- JSON array: the gloss and its accepted forms ('was', 'were' ...)
  why      TEXT NOT NULL,     -- the reasoning
  PRIMARY KEY (lemma, sense)
);

-- How each Septuagint word and lemma sounded in Imperial Koine (about the
-- first century AD): stress accent, no vowel length, no h, β γ δ θ φ χ as
-- fricatives, η a close e, υ and οι ü. Computed from the spelling by the rules
-- in src/gsb/koine.ts (described in data/audio/README.md). The audio
-- is the static file /audio/word/<audio>, made with `espeak-ng`
-- by `make gsb/audio`.
--
-- A spelling is the key words and lemmas are filed under: what is said,
-- lowercase, grave as acute, σ for ς, without an elision mark or a homonym
-- number. θεὸς, Θεός and θεός are all 'θεόσ'; the lemma 'μήν (II)' is 'μήν'.
-- To find a word's or lemma's, go through pronunciation_keys:
--   SELECT w.ref, w.word, p.ipa FROM words w
--   JOIN pronunciation_keys k ON k.text = w.word
--   JOIN pronunciations p ON p.spelling = k.spelling WHERE w.ref = 'gen.1.21';
CREATE TABLE pronunciations (
  spelling TEXT PRIMARY KEY,  -- 'θεόσ'
  ipa      TEXT NOT NULL,     -- IPA, ˈ before a stressed syllable: 'θɛˈos'
  espeak   TEXT NOT NULL,     -- espeak-ng phoneme input for the grc voice: 'TE''os'
  audio    TEXT NOT NULL      -- file name: 'qeo3s.mp3'
) WITHOUT ROWID;

-- Every Septuagint word (words.word) and lemma (words.lemma) as printed, with
-- the spelling it is said by. A word still in Swete's unaccented capitals
-- (flag caps) is said by its spoken form in spoken_capitals ('ΕΝ' is 'ἐν').
-- Numerals are not said.
CREATE TABLE pronunciation_keys (
  text     TEXT PRIMARY KEY,  -- 'Θεὸς', 'μήν (II)', 'ΑΡΧΗ'
  spelling TEXT NOT NULL REFERENCES pronunciations(spelling)
) WITHOUT ROWID;

-- Each word still in Swete's unaccented capitals (flag caps) with the
-- accented form its audio says, and why (data/audio/capitals.tsv). The
-- printed text keeps the capitals. An empty spoken form means no audio.
CREATE TABLE spoken_capitals (
  ref      TEXT NOT NULL,     -- 'gen.1.1'
  n        INTEGER NOT NULL,  -- words.n
  capitals TEXT NOT NULL,     -- 'ΑΡΧΗ'
  spoken   TEXT NOT NULL,     -- 'ἀρχῇ'
  basis    TEXT NOT NULL,     -- the same form elsewhere in Swete, lemma and morphology
  PRIMARY KEY (ref, n)
) WITHOUT ROWID;

-- The English of each translated verse, one row per layer:
-- 'literal' (hyper-literal: one gloss per lemma and sense, supplied words in
-- [brackets]) and 'readable'.
CREATE TABLE translation (
  ref    TEXT NOT NULL REFERENCES verses(ref),
  layer  TEXT NOT NULL,  -- 'literal' or 'readable'
  status TEXT NOT NULL,  -- 'draft' (drafted, AI-assisted) or 'reviewed' (a readable layer: accepted by the review council and exported, #126)
  text   TEXT NOT NULL,  -- the readable layer's footnotes written in it as [the words](the footnote) (#259)
  source TEXT,           -- 'generated' (data/literal/: the scripted literal layer, rule 16a) or 'hand' (data/translation/)
  PRIMARY KEY (ref, layer)
) WITHOUT ROWID;

-- The English of a layer cut into segments, each aligned to the Greek words
-- it translates (translation_words). Joining a verse's segments with single
-- spaces in `seg` order gives translation.text (the readable layer's with its
-- footnote markup stripped). The readable layer has segments only where it is
-- aligned, or has footnotes.
CREATE TABLE translation_segments (
  ref      TEXT NOT NULL,
  layer    TEXT NOT NULL,
  seg      INTEGER NOT NULL,  -- 1, 2, ... in English order
  clause   INTEGER,           -- literal: clause number within the verse (from 0), NULL outside a clause
  text     TEXT NOT NULL,     -- English, [supplied] words in brackets
  supplied INTEGER NOT NULL,  -- 1 when no Greek word stands behind the segment
  PRIMARY KEY (ref, layer, seg)
) WITHOUT ROWID;

-- Which Greek words each segment translates. A word has one own segment
-- (cont = 0); where English needs other words inside one Greek word's
-- rendering, later segments continue it (cont = 1: 'sent him out').
CREATE TABLE translation_words (
  ref           TEXT NOT NULL,
  layer         TEXT NOT NULL,
  seg           INTEGER NOT NULL,
  pos           INTEGER NOT NULL,  -- order within the segment, from 1
  n             INTEGER NOT NULL,  -- the Greek word (words.ref, words.n)
  cont          INTEGER NOT NULL,  -- 1: this segment continues word n, whose own segment comes earlier
  lemma         TEXT,              -- literal own word: the lemma used (ours where the table has none or a wrong one)
  sense         TEXT,              -- literal own word: the concordance sense used (glosses.sense)
  default_sense INTEGER,           -- literal own word: 1 when the file left the sense to the lemma's default
  PRIMARY KEY (ref, layer, seg, pos)
) WITHOUT ROWID;
-- (No index on (ref, n): the key's leading ref finds a verse's few dozen rows.)

-- The data behind the scripted literal layer (data/literal/README.md). The
-- English in `translation` with source 'generated' is made from these, the
-- Greek and the concordance by `make gsb/literal` (src/gsb/literal-cli.ts);
-- never edited by hand.

-- Our analyses of Septuagint word forms: one row per reading, the first
-- reading of a form (lowest ord) its default. A form with no row borrows
-- the readings the same form has in the New Testament tables.
CREATE TABLE form_analyses (
  form  TEXT NOT NULL,     -- as Swete prints it
  ord   INTEGER NOT NULL,  -- file order across data/literal/forms/*.tsv
  lemma TEXT NOT NULL,
  tag   TEXT NOT NULL,     -- Robinson code, as words.morph
  sense TEXT,              -- concordance sense for this form (glosses.sense), when fixed
  note  TEXT,
  file  TEXT NOT NULL,     -- 'data/literal/forms/01-gen.tsv'
  PRIMARY KEY (ord)
);
CREATE INDEX form_analyses_form ON form_analyses(form);

-- Hand-kept exceptions for one word (n set) or one whole verse (n NULL,
-- kind 'verse': the verse's literal segments are taken as written).
CREATE TABLE literal_overrides (
  ord     INTEGER PRIMARY KEY,  -- file order
  ref     TEXT NOT NULL,
  n       INTEGER,
  kind    TEXT NOT NULL,        -- 'word', 'verse' (pinned), or 'pending' (ref through `through` not generated yet)
  lemma   TEXT,                 -- word: the lemma to use
  tag     TEXT,                 -- word: the grammar tag to use
  sense   TEXT,                 -- word: the concordance sense to use
  english TEXT,                 -- word: replaces the word's English
  before  TEXT,                 -- word: supplied [words] before it
  after   TEXT,                 -- word: supplied [words] after it
  subject TEXT,                 -- word (a verb): the pronoun of its ending ('' for none)
  through TEXT,                 -- pending: the last verse left out (ref is the first)
  why     TEXT NOT NULL,
  file    TEXT NOT NULL
);
CREATE INDEX literal_overrides_ref ON literal_overrides(ref, n);

-- Fixed multi-word phrases rendered as one segment (ἀνὰ μέσον "between").
CREATE TABLE literal_phrases (
  ord     INTEGER PRIMARY KEY,
  lemmas  TEXT NOT NULL,  -- JSON array of consecutive lemmas
  senses  TEXT NOT NULL,  -- JSON array: each word's concordance sense
  english TEXT NOT NULL,
  tag     TEXT,           -- grammar of the whole, else the phrase's noun's
  why     TEXT NOT NULL
);

-- Greek words deliberately left out of the literal layer, with the reason.
CREATE TABLE untranslated (
  ref    TEXT NOT NULL,
  n      INTEGER NOT NULL,
  reason TEXT NOT NULL,
  PRIMARY KEY (ref, n)
);

-- Translation notes: decisions and observations, markdown. The scope is
-- given by which columns are set: book only (a book note), book and chapter
-- (a chapter note), ref (a verse note), ref and n (a note on one word).
CREATE TABLE notes (
  id       INTEGER PRIMARY KEY,  -- file order
  book     TEXT NOT NULL,
  chapter  INTEGER,
  ref      TEXT,
  n        INTEGER,
  markdown TEXT NOT NULL
);

-- Our transcription of Swete, one row per scan leaf (page image) we have a
-- page file for. `text` is the page file itself: one printed line per line,
-- with markers ({C3} chapter, {7} Swete's verse, {=2:25} common verse,
-- {P} paragraph, {S} poetry) as documented in sources.readme for 'swete'.
CREATE TABLE transcription_pages (
  book         TEXT NOT NULL,
  leaf         INTEGER NOT NULL,  -- archive.org leaf number
  scan         TEXT NOT NULL,     -- archive.org identifier
  volume       INTEGER,
  printed_page TEXT,              -- Swete's page number
  box          TEXT,              -- main-text box in page pixels: 'y0 y1 x0 x1'
  done_date    TEXT,              -- 'YYYY-MM-DD' when finished and validated
  method       TEXT,              -- method version: 'swete-2'
  status       TEXT NOT NULL,     -- 'done' or 'in progress'
  in_tables    INTEGER NOT NULL,  -- 1 when the page is in the published verse tables
  text         TEXT NOT NULL,
  PRIMARY KEY (book, leaf)
);

-- The transcription decisions, stored compactly (over 100,000 rows): read them
-- through the transcription_decisions view, which spells every value out.
-- A reading equal to the chosen one is stored as NULL ('' is a reading that
-- was empty), the scan only where it is not the book's own
-- (transcription_leaves.scan), and the basis as a number into
-- transcription_bases.
CREATE TABLE transcription_decision_rows (
  book      TEXT NOT NULL,
  leaf      INTEGER NOT NULL,
  line      INTEGER NOT NULL,
  id        INTEGER NOT NULL,  -- file order
  scan      TEXT,
  reading_a TEXT,
  reading_b TEXT,
  reading_c TEXT,
  chosen    TEXT,
  basis     INTEGER,           -- transcription_bases.id
  PRIMARY KEY (book, leaf, line, id)
) WITHOUT ROWID;

-- Each distinct reason given for a transcription decision, numbered in order
-- of first use.
CREATE TABLE transcription_bases (
  id    INTEGER PRIMARY KEY,
  basis TEXT NOT NULL
);

-- Every decision made while transcribing: each token where the three readings
-- of a page disagreed or a mandatory check applied. Reading A is
-- archive.org's OCR, B a fresh Tesseract pass, C our own reading of the image.
-- Columns: id (file order), book, scan, leaf, line (printed line on the leaf,
-- from 1), reading_a, reading_b, reading_c (our first reading), chosen, basis
-- (why: an OCR error class R0-R7, or what the image shows).
CREATE VIEW transcription_decisions AS
SELECT d.id, d.book, coalesce(d.scan, l.scan) AS scan, d.leaf, d.line,
       nullif(coalesce(d.reading_a, d.chosen), '') AS reading_a,
       nullif(coalesce(d.reading_b, d.chosen), '') AS reading_b,
       nullif(coalesce(d.reading_c, d.chosen), '') AS reading_c,
       d.chosen, b.basis
FROM transcription_decision_rows d
LEFT JOIN transcription_leaves l ON l.book = d.book
LEFT JOIN transcription_bases b ON b.id = d.basis;

-- Per book and Swete chapter: scan, leaves, printed pages, dates, methods.
CREATE TABLE transcription_provenance (
  book          TEXT NOT NULL,
  chapter       INTEGER NOT NULL,  -- Swete's chapter
  scan          TEXT NOT NULL,
  leaves        TEXT NOT NULL,     -- '33-35'
  printed_pages TEXT,
  date          TEXT,
  method        TEXT
);

-- Each book's volume, scan and leaf range in Swete.
CREATE TABLE transcription_leaves (
  book       TEXT PRIMARY KEY,
  volume     INTEGER NOT NULL,
  scan       TEXT NOT NULL,
  first_leaf INTEGER NOT NULL,
  last_leaf  INTEGER,
  step       INTEGER NOT NULL,  -- 2 where two texts face each other (Daniel)
  note       TEXT
);

-- Where Swete's parenthesized numbers (Hebrew chapter division) are converted
-- to the English one: Hebrew range `hebrew_from`..`hebrew_to` within one
-- chapter starts at English `english`. A lettered section's range ('A:1'
-- 'A:17' '1:1a') becomes our lettered verses after that verse (Esther).
CREATE TABLE versification (
  book        TEXT NOT NULL,
  hebrew_from TEXT NOT NULL,  -- 'c:v', or a lettered section's 'A:1'
  hebrew_to   TEXT NOT NULL,
  english     TEXT NOT NULL
);

-- Every difference between Nestle 1904 and the Textus Receptus, by verse.
-- Kinds 'insert' and 'verse' were restored into the text (flag tr); 'subst',
-- 'subst-split', 'order', 'tr-omits', 'moved' and 'moved-verse' keep the base.
CREATE TABLE nt_variants (
  id         INTEGER PRIMARY KEY,
  ref        TEXT NOT NULL,
  kind       TEXT NOT NULL,
  nestle1904 TEXT,
  tr         TEXT
);

-- What the other Greek manuscripts read (#217), one row per witness of each
-- note of an edition's apparatus. Sources are kept apart, never merged:
-- 'swete', Swete's own apparatus (data/sources/swete/apparatus/, format in
-- its README, "The apparatus"), for the Old Testament outside the
-- deuterocanon; 'brooke-mclean', the Larger Cambridge Septuagint's
-- Greek manuscripts (data/sources/brooke-mclean/, #219; Genesis to 4 Kingdoms; its
-- sigla as printed, minuscules a-z and a₂-e₂, b′ and italic 𝑏, Holmes-Parsons
-- numbers with the mark '⟨HP⟩', 'rell' the rest); and 'holmes-parsons'
-- (data/sources/holmes-parsons/, #220), whose witness is its manuscript
-- number ('II', '15') or a Greek Father, and whose lemma is the Sixtine
-- text's (matched is ours). Greek manuscripts only (rule 21): versions and the Three
-- are dropped in the transcription. A note's rows share source, book, leaf,
-- line and note; the text we print does not change.
CREATE TABLE witness_readings (
  source     TEXT NOT NULL,     -- 'swete', 'brooke-mclean', 'holmes-parsons'
  book       TEXT NOT NULL,
  ref        TEXT,              -- the verse of the lemma's first word (verses.ref); NULL where unmatched
  first      INTEGER,           -- the lemma's first and last word (words.n)
  last_ref   TEXT,              -- the last word's verse, where the lemma runs into another
  last       INTEGER,
  source_ref TEXT NOT NULL,     -- the verse as the source numbers it: '1:11', '3:91-92', 'inscr'
  leaf       INTEGER NOT NULL,  -- the source's leaf (Swete: transcription_pages.leaf) and
  line       INTEGER NOT NULL,  -- verse entry line on it, and the note's place in that line
  note       INTEGER NOT NULL,
  lemma      TEXT,              -- as printed ({...}: supplied by us where the source prints none)
  witness    TEXT,              -- the siglum as printed, with its hand: 'A', 'B*', 'ℵᶜ·ᵃ', 'Aᵐᵍ'
  manuscript TEXT,              -- its manuscript: 'A', 'B', 'ℵ', 'D' (𝐷, Grabe's readings, too)
  kind       TEXT NOT NULL,     -- 'substitution', 'omission', 'addition', 'transposition',
                                -- 'agrees' (reads our text), 'punctuation', 'remark'
  op         TEXT,              -- 'om', 'pr' (adds before), '+' (adds after)
  reading    TEXT,              -- the witness's words, as printed (unaccented)
  resolved   TEXT,              -- the reading in full words (#272): as printed where the source does not
                                -- abbreviate it; where it does (a word cut off 'γηρ.', an ending '-μενη',
                                -- an ellipsis '...'), completed from our words at the lemma; NULL where
                                -- they do not complete it unambiguously (data/reports/swete-unresolved.tsv)
  marks      TEXT,              -- the source's remarks on it: 'sup ras', '(item 2)', '※'
  status     TEXT NOT NULL      -- 'ok' (lemma matched), or why not: 'unmatched', 'ambiguous',
                                -- 'no-lemma', 'title', 'verse', 'no-verse', 'unattributed', or 'misprint'
                                -- (a siglum the source misprinted: no manuscript's reading, manuscript NULL),
                                -- or 'interpreter' (Holmes-Parsons: a manuscript's or Father's reading
                                -- that the edition's own appendix credits to an ancient interpreter,
                                -- data/sources/holmes-parsons/interpreters.tsv: kept here, not shown on
                                -- the site and no evidence for our text; ref is NULL where unmatched)
);
CREATE INDEX witness_readings_ref ON witness_readings(ref);
-- Swete's notes by their printed verse and by the verse they run on to: the
-- study pages look both up for each chapter (web/study.ts).
CREATE INDEX witness_readings_swete_source_ref ON witness_readings(book, source_ref)
  WHERE source = 'swete';
CREATE INDEX witness_readings_swete_last_ref ON witness_readings(last_ref)
  WHERE source = 'swete';

-- Which manuscripts a source collates where (#217), one row per leaf of its
-- notes, so a verse with no note can say whether a manuscript was there to
-- differ. A verse's notes are on its leaves (verses.leaf_first to leaf_last).
-- Swete's apparatus is negative: a manuscript he collates on a leaf and does
-- not cite reads the text he prints (B; A in Genesis to 46:28, ℵ in Psalms
-- 105:27-137:6, 87 in Daniel).
CREATE TABLE witness_leaves (
  source   TEXT NOT NULL,     -- 'swete', 'brooke-mclean', 'holmes-parsons'
  book     TEXT NOT NULL,
  leaf     INTEGER NOT NULL,  -- transcription_pages.leaf (the others: their own scan's leaf)
  collated TEXT,              -- the margin siglum as printed, the manuscripts collated besides
                              -- the text's own: 'AF', 'ℵAQΓ', 'D𝐸F'; '-' none; NULL where not written
                              -- (Brooke-McLean: the Greek sigla printed above its notes, 'AMNa-km-ya₂b₂e₂';
                              -- Holmes-Parsons: NULL, it prints none)
  PRIMARY KEY (source, book, leaf)
);

-- The manuscripts on a leaf's list that a source's notes say lack a whole
-- verse (#445: `40:1 om και—(17) σκηνην k` leaves k out of 40:2-16), so
-- neither 'rell' nor silence stands for them there. One row per verse with
-- any, by the source's own number; Brooke-McLean only so far.
CREATE TABLE witness_omissions (
  source     TEXT NOT NULL,     -- 'brooke-mclean'
  book       TEXT NOT NULL,
  source_ref TEXT NOT NULL,     -- as witness_readings.source_ref
  omitted    TEXT NOT NULL,     -- as witness_readings.manuscript, spaces between: 'h k'
  PRIMARY KEY (source, book, source_ref)
);

-- Each manuscript's running text from Swete's apparatus (#217), verse by
-- verse, for every manuscript his margin collates on all of the verse's
-- leaves (witness_leaves): he notes only differences, so its text is Swete's
-- with its first-hand readings applied, his words accented and its own
-- unaccented as he prints them, abbreviations completed (#272). Where that
-- can't be done text is NULL and status says why, so a fragment never stands
-- for the manuscript's text. Correctors are left out; the text we print
-- does not change.
CREATE TABLE witness_texts (
  source     TEXT NOT NULL,     -- 'swete'
  manuscript TEXT NOT NULL,     -- 'A', 'ℵ', 'C', ... (witness_readings.manuscript)
  ref        TEXT NOT NULL,     -- verses.ref
  text       TEXT,              -- the verse in that manuscript; NULL unless status is 'complete'
  status     TEXT NOT NULL,     -- 'complete'; or why not: 'abbreviated' (a reading our words don't
                                -- complete), 'unplaced' (a note on the verse not matched to our
                                -- words), 'spans' (a note running across verses)
  PRIMARY KEY (source, manuscript, ref)
);

-- Each witness's family (#217, rule 21), from data/witness-families.tsv and,
-- for B's kaige stretches, data/reports/kaige/revised.tsv: by its source's
-- siglum, over a book or a stretch of it. Greek-internal evidence only
-- (basis); a family never makes the text prefer the Hebrew.
CREATE TABLE witness_families (
  source     TEXT NOT NULL,     -- 'swete', 'brooke-mclean', 'holmes-parsons'
  manuscript TEXT NOT NULL,     -- as witness_readings.manuscript: 'B', 'c₂', '82', '87'
  book       TEXT NOT NULL,
  first      TEXT,              -- the stretch, 'c:v' in our numbering; NULL for the whole book
  last       TEXT,
  family     TEXT NOT NULL,     -- 'kaige', 'Lucianic', 'Hexaplaric'
  basis      TEXT NOT NULL      -- why, and where it was decided
);

-- Build reports.
CREATE TABLE lxx_coverage (        -- lemma and Strong's coverage per LXX book
  book TEXT PRIMARY KEY, status TEXT, tokens INTEGER, with_lemma INTEGER, lemma_pct REAL,
  with_strong INTEGER, strong_pct REAL, types INTEGER, types_with_lemma INTEGER, type_pct REAL
);
CREATE TABLE lxx_unmatched_forms ( -- the commonest LXX forms with no lemma yet
  rank INTEGER PRIMARY KEY, form TEXT, count INTEGER
);
CREATE TABLE lxx_capitals (        -- Swete's unaccented capitals and how each was resolved
  ref TEXT, n INTEGER, swete TEXT, status TEXT, restored TEXT
);
CREATE TABLE nt_unaccented (       -- restored TR words still to be accented by hand
  ref TEXT, n INTEGER, word TEXT, strong TEXT
);

-- Full-text search over every verse: Greek as printed, Greek without accents
-- or breathings (lowercase, final sigma as σ), the verse's lemmas, and its
-- English (the literal, and the readable once `reviewed`). Its rowid is verses.id; it keeps only the index, not
-- a copy of the text, so join verses for the text:
--   SELECT v.ref, v.greek FROM search JOIN verses v ON v.id = search.rowid
--   WHERE search MATCH 'greek_plain: αρχη';
CREATE VIRTUAL TABLE search USING fts5(
  greek, greek_plain, lemmas, english, content=''
);

-- A verse with its Greek and English side by side.
-- `printed` is the verse as Swete prints it (Old Testament only).
CREATE VIEW verse_text AS
SELECT v.ref, v.book, v.chapter, v.verse, v.greek,
       l.text AS literal, r.text AS readable, l.status,
       CASE WHEN (SELECT testament FROM books b WHERE b.id = v.book) = 'OT' THEN coalesce(v.printed, v.greek) END AS printed
FROM verses v
LEFT JOIN translation l ON l.ref = v.ref AND l.layer = 'literal'
LEFT JOIN translation r ON r.ref = v.ref AND r.layer = 'readable';

-- How the generated literal layer was made, per verse: whether pinned and how
-- many words carry an override (see literal_overrides).
CREATE VIEW literal_verse_data AS
SELECT t.ref,
       EXISTS (SELECT 1 FROM literal_overrides o WHERE o.ref = t.ref AND o.kind = 'verse') AS pinned,
       (SELECT count(*) FROM literal_overrides o WHERE o.ref = t.ref AND o.kind = 'word') AS word_overrides
FROM translation t
WHERE t.layer = 'literal' AND t.source = 'generated';

-- Every Greek word with the lemma and sense it is translated with and its
-- English in the literal layer (pieces of one word's English joined by ' … ').
-- Words not yet translated have NULL english.
CREATE VIEW word_english AS
SELECT w.ref, w.n, w.word, coalesce(o.lemma, w.lemma) AS lemma, w.strong, w.morph,
       o.sense,
       (SELECT group_concat(s.text, ' … ')
          FROM (SELECT s.text FROM translation_words t
                JOIN translation_segments s USING (ref, layer, seg)
                WHERE t.ref = w.ref AND t.n = w.n AND t.layer = 'literal'
                ORDER BY t.cont, t.seg) s) AS english
FROM words w
LEFT JOIN translation_words o
  ON o.ref = w.ref AND o.n = w.n AND o.layer = 'literal' AND o.cont = 0;

-- Every transcription decision on the lines a verse is printed on.
CREATE VIEW verse_decisions AS
SELECT v.ref, d.*
FROM verses v
JOIN transcription_decisions d
  ON d.book = v.book
 AND (d.leaf > v.leaf_first OR (d.leaf = v.leaf_first AND d.line >= v.line_first))
 AND (d.leaf < v.leaf_last OR (d.leaf = v.leaf_last AND d.line <= v.line_last));

-- Progress per book, in verses, in book order: Greek transcribed, literal
-- English, readable English, and readable verses accepted by the owner
-- (status 'reviewed'). Verse totals are not known in advance, so a book's
-- transcription is complete when all its chapters (books.chapters) are present.
CREATE VIEW progress AS
SELECT b.ord, b.id AS book, b.english, b.testament, b.role,
       (SELECT count(*) FROM verses v WHERE v.book = b.id) AS transcribed,
       (SELECT count(DISTINCT v.chapter) FROM verses v WHERE v.book = b.id) AS chapters_transcribed,
       b.chapters,
       coalesce(b.chapters <= (SELECT count(DISTINCT v.chapter) FROM verses v WHERE v.book = b.id), 0) AS transcription_complete,
       (SELECT count(*) FROM translation t JOIN verses v ON v.ref = t.ref
         WHERE v.book = b.id AND t.layer = 'literal') AS literal,
       (SELECT count(*) FROM translation t JOIN verses v ON v.ref = t.ref
         WHERE v.book = b.id AND t.layer = 'readable') AS readable,
       (SELECT count(*) FROM translation t JOIN verses v ON v.ref = t.ref
         WHERE v.book = b.id AND t.layer = 'readable' AND t.status = 'reviewed') AS accepted
FROM books b;

-- The same counts summed for the Old Testament ('OT'), the New ('NT') and
-- the whole Bible ('all'), with how many books have any Greek yet.
CREATE VIEW progress_totals AS
SELECT scope, books, books_started, transcribed, literal, readable, accepted FROM (
  SELECT 1 AS o, testament AS scope, count(*) AS books, sum(transcribed > 0) AS books_started,
         sum(transcribed) AS transcribed, sum(literal) AS literal, sum(readable) AS readable, sum(accepted) AS accepted
  FROM progress WHERE testament = 'OT'
  UNION ALL
  SELECT 2, testament, count(*), sum(transcribed > 0), sum(transcribed), sum(literal), sum(readable), sum(accepted)
  FROM progress WHERE testament = 'NT'
  UNION ALL
  SELECT 3, 'all', count(*), sum(transcribed > 0), sum(transcribed), sum(literal), sum(readable), sum(accepted)
  FROM progress)
ORDER BY o;
