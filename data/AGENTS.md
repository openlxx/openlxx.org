# Greek Source Bible (GSB): agent instructions

Read this whole file before doing any GSB work. It is the standing record of
what the project is, what the owner has decided, and how work is done. The
project runs over many weeks and sessions; you have no memory of earlier ones
except what is written here, in GitHub issues, and in the files this points to.

## What this is

A new English translation of the Septuagint, the Greek Old Testament,
published at <https://openlxx.org/>:

- The text is Swete's edition, in our own transcription.
- One consistent vocabulary: one English gloss per Greek lemma per sense.
- The Greek is shown beside the English verse by verse, each English word
  traceable to its Greek word, and every translation decision recorded on the
  page.

Work is tracked in GitHub issues on
[openlxx/openlxx.org](https://github.com/openlxx/openlxx.org/issues). Older
notes cite beads from the project's first home, jamesaorson/ursinia
(`ursinia-vff.NN`); those ids are history, not something to look up here.

## Rules the owner has set (do not relitigate)

1. **Public domain only.** Every input to the translation, and the
   translation and its data that we publish (everything under `data/`), is
   public domain or CC0, with zero attribution requirements. The code is
   MIT-0 (`LICENSE`), which asks no attribution either. No CC BY, CC BY-SA,
   GPL or non-commercial data, not even as a lookup table or proofreading aid.
   The owner holds that restrictive licensing of Scripture and its tools is
   sinful (see <https://copy.church/>). Before adding any source, verify its
   public-domain/CC0 statement and quote it in `data/sources/<name>/README.md`.
   Rejected for license: Rahlfs/CCAT data in any form, eliranwong's Swete
   (GPL claim), First1KGreek/OGL (CC BY-SA), CNTR SR/KJTR, SBLGNT, MorphGNT,
   STEPBible TAGNT/TBESG, Open Scriptures lemma lists and Strong's, Perseus
   LSJ, Morpheus, NETS, Lexham.
2. **LXX text is our own transcription of Swete** from archive.org scans, book
   by book. No LXX book is rendered until we have transcribed it. No
   placeholder text from Brenton or anyone else.
3. *(Set aside while the project is Septuagint only.)*
4. **Book order:** conventional Septuagint (Rahlfs-edition) order. See
   `data/books.tsv`.
5. **Deuterocanon:** all LXX books are transcribed and rendered, flagged
   deuterocanonical. Translate the 39 protocanonical books first (with the
   Greek additions inside Esther and Daniel), and the deuterocanon in a final
   pass.
5a. **No Enoch.** Swete prints Greek fragments of 1 Enoch at the end of his
    third volume. The owner does not want them: do not transcribe or list
    them. (Book number 59 is therefore unused.)
6. **Daniel:** the Old Greek is the text of Daniel, Susanna and Bel, with
   no comparison text (owner, 2026-12-02, #221: "Screw Theodotion. We don't
   want that at all."). Theodotion's Daniel, Susanna and Bel are not
   transcribed, rendered or shown, and their transcription was deleted. The
   second Tobit text (Sinaiticus) stays, for comparison only (role
   `comparison` in `books.tsv`).
7. **Verse numbering:** common numbering: the numbers Swete prints in
   parentheses in the margin where his own differ, converted to the English
   chapter division by `data/sources/swete/versification.tsv` where Hebrew and
   English differ (Swete's parenthesized numbers follow the Hebrew: his
   Exod 8:1-4 is `(7:26-29)`, English 8:1-4), so verse anchors match the
   usual English Bibles. Swete's own numbers and his parenthesized ones are kept in
   the page files as printed.
   **Both numberings are tracked** (owner, 2026-12-01, #67): every verse
   has Swete's own, Septuagint, number (`verses.swete_ref`) and the
   traditional English one (`verses.english_ref`, from
   `data/sources/swete/english.tsv`; NULL where English Bibles have no such
   verse), and the site shows both where they differ. `ref` stays the stable
   id: Psalms and 2 Esdras keep Swete's numbers in it (English: Hebrew psalm
   numbers without titles; Ezra and Nehemiah). **Esther's additions are
   interleaved**, not tacked on as sections: our own lettered verses after
   the verse they follow (A = 1:1a-q, B = 3:13a-g, C = 4:17a-dd, D = 5:1a-p,
   E = 8:12a-x, F = 10:3a-k; a traditional number may carry a letter), with
   Swete's letter (`A:1`) as the LXX number and the Vulgate number he prints
   (11:2) as the English; for D that is 15:4-19, not the KJV's 15:1-16
   (owner, 2026-12-01). **Daniel 3 keeps Swete's numbers**: 3:24-90 (no
   English), then 3:91-97 (English 3:24-30).
8. **Proper names: from the Greek** (owner, 2026-12-01; replaces the earlier
   ruling for traditional English forms such as Joshua, Isaiah, Moses, Eve).
   A name is rendered from its Greek form in Swete, not from the form English
   Bibles use: never "Moses" because English Bibles say Moses. Where no
   English form follows from the Greek, coin one from the Greek. In the
   owner's words: "We don't care about traditional English forms. We want to
   be faithful to the Greek renderings in English, even making them up if we
   must." The Greek form is visible on hover. **The transliteration scheme**
   (owner-approved 2026-12-01, #182, recorded on the issue) is in
   `src/gsb/names.ts`: a name's gloss is its lemma transliterated letter for
   letter (Μωϋσῆς Moyses, Ἰερουσαλήμ Ierousalem, Εὕα Heua, Χαναάν Chanaan),
   with its possessive (Abraam's); a gentilic takes its Greek plural
   (Χαναναῖος Chananaios / Chananaioi, with `plural:` and `gentilic: true`).
   Where Swete prints a genuinely different form of a name, that form is its
   own lemma (Ἰερουσαλήμ beside Ἱεροσόλυμα); a pure ει/ι spelling variant
   stays under one lemma (Ἰερειχώ under Ἰεριχώ). `make gsb/lint` checks every
   name gloss against the scheme; a sense rendered by hand is listed, with
   its reason, in `data/name-exceptions.tsv`. θεός "God", κύριος
   "lord" and the other lowercase lemmas are translated, not transliterated,
   except a **foreign word the Greek keeps in its own letters** (owner,
   2026-12-02, #177: "retranslate to be closer"): its gloss is the lemma
   transliterated by the same scheme, lowercase (σίκλος siklos / sikloi,
   σάββατον sabbaton / sabbata, εἵν hein, ἁβειρά habeira; #209, #215).
   The ruling reaches loanwords English already has, and words formed
   from them (owner, 2026-12-03, #215): τάλαντον talanton, μνᾶ mna,
   ὕσσωπος hyssopos, σμύρνα smyrna, ᾅδης hades, the oracle's stones
   (σμάραγδος smaragdos, σάπφειρος sappheiros ...), προσάββατον
   prosabbaton; μάν is `man[na]` (owner: "do man[na]"), the rest of the
   longer μάννα supplied so it does not read as "man". `make gsb/lint`
   checks the indeclinable ones (tagged `N-OI`) and every sense marked
   `transliterated: true` (the declined ones), with exceptions in
   `data/loanword-exceptions.tsv`.
9. **Two English layers per verse:**
   - `literal` (hyper-literal), done first:
     - English word order changed only as far as grammar requires.
     - One English gloss per Greek lemma per sense, enforced by script against
       `data/lexicon/glosses/`.
     - Aspect rendered consistently: imperfect "was X-ing", aorist simple
       past, perfect "has X-ed", historical present kept present.
     - Particles (δέ, καί, γάρ, μέν) always rendered.
     - Every supplied word in [brackets], including articles the Greek lacks:
       "In [the] beginning".
     - "Firmament" stays for now: the owner dislikes its flat-earth
       associations but rejected "vault" and has not chosen a
       replacement; do not replace it without asking.
      - **Lemmas may share an English gloss** (owner, 2026-12-05, #86, O1):
        the rule is one gloss per lemma, not one lemma per gloss (ἀγαθός and
        καλός "good", οἶκος and οἰκία "house"). Split only where two lemmas
        that share a gloss meet in one verse (κλών "sprig", ῥάδαμνος
        "shoot", Job 40:22).
      - **θεός is "God"; another god is "god"** (owner, 2026-12-05, #86,
        O8): where the Greek means a god other than the God of Israel (Baal,
        Dagon, a foreign god, an idol), θεός takes its lowercase sense by
        word override.
   - `readable`: written by the review council in the app, not by agents
     (rule 10).
   - **The literal layer keeps the source's ambiguity** (owner, 2026-11-26). Where
     the Greek leaves a referent open, the English leaves it open: never
     swap a pronoun for a name, a demonstrative for a personal pronoun, or
     one pronoun for a clearer one: οὗτος is "This one", not "He" and not
     a name. If the referent is worth discussing, say so in a note, not in
     the text.
10. **Workflow:** the agent drafts a chapter with its decision notes, marked
    `draft`; the owner reviews and overrules; only the owner's review makes a
    verse `reviewed`. Never mark your own draft reviewed.
    **The readable layer is decided by the review council** (#89, designed
    with the owner on 2026-11-30), not in git. Council members write versions
    of a verse, discuss them and approve them on `/review/`. A version is
    accepted when every active member approves it, or when an admin accepts it
    with a public reason. The council database (Postgres) holds what is
    accepted, and `/read/` and `/study/` show an accepted verse at once. The repo receives
    the accepted text by export once a whole book is accepted (#126:
    `npm run council:export -- <book>`, run by the owner). So never set `status: reviewed` on a readable verse by hand, and
    never copy council text into `data/` by hand: that is the export's job.
    Decisions outside the readable layer (glosses, names, Swete readings, the
    rules here) stay the owner's.
11. **Name:** Greek Source Bible, GSB. Second, colloquial name (owner, 2026-11-28, a joke on the KJV/NKJV): New James Version, NJV. The formal name stays primary; NJV appears beside it on the landing page and the versions list.
12. **Be upfront on the page** about limits: Swete essentially follows one
    manuscript (Vaticanus); the work is drafted with AI assistance and
    reviewed by the owner. The approved "Why do this?" wording lives in
    `web/src/Home.tsx`; do not reword it without the owner.
13. *(Dropped: the Guile tooling rule. The tooling is TypeScript now; the
    later rules keep their numbers because notes in `data/` cite them.)*
14. **Git:** do not commit or push unless the owner asks. When committing, use
    `-s`; no AI attribution or session links.

14a. **Word audio (owner, 2026-11-29).** Every Septuagint word as printed
     and every lemma has an MP3 in Imperial Koine pronunciation (about the
     1st century AD: stress accent, no vowel length, no h, β γ δ θ φ χ
     fricatives, η close e, υ/οι ü). The study popup plays both the word
     and its lemma (κήτη, κῆτος). The MP3s are committed in `data/audio/word/`.
     They are made with `espeak-ng` from our own phoneme rules: the owner
     approved espeak-ng (GPL-3) as a build tool like GNU make, since none of
     its data is copied into what we publish. Rules and decisions: `data/audio/README.md`.

### Direction set by the owner on 2026-11-27 (overrides anything above it conflicts with)

15. **Old Testament first, entirely.** The project is the Septuagint only for
    now. The other Greek tables in `data/greek/` stay in the repo because the
    concordance and the literal generator read their lemmas and tags.
16. **Only the hyper-literal layer now**, for the whole Old Testament. It may
    be produced by a script straight from the Greek (lexicon + grammar tags +
    rendering rules); the owner wants it cheap and reproducible. Agent effort
    goes into the data the script reads (lemmas, grammar tags, glosses,
    per-word overrides), not into hand-writing verses. Rule 10's per-chapter
    owner review does not gate this layer.
16a. **Rulings on the scripted literal layer (owner, 2026-11-27):**
    - Stiff English is fine for the literal layer; the generator's quality
      as piloted on Genesis 4 and Exodus 20 is accepted. The script writes
      each chapter, an agent reads it once, and every fix is stored as data
      (form row, gloss field, override, rule), never as hand-edited output.
    - Supplied articles and linking verbs: left out by default. Add a
      bracketed "[a]", "[the]", "[is]" by override only where a verse is
      unreadable without it. **Changed (owner, 2026-12-02, #72 Q7: "supply
      it"):** the generator itself may supply, always in brackets, a linking
      verb "[am]"/"[is]"/"[are]"/"[was]"/"[were]" in a clause the Greek
      leaves verbless (ἐγὼ Κύριος "I [am] [the] lord", τίς/ποῦ questions,
      nominal sentences such as ὁ κύριος δίκαιος "the lord [is]
      righteous"), "[there]" for an existential εἰμί (οὐκ ἦν βασιλεύς
      "[there] was not king"), and "[ones]"/"[things]"/"[places]" after an
      article with an adverb of place (τὰ ὀπίσω "the [things] behind") or
      τὰ ὑψηλά ("the high [places]"). Conservatively: only where the Greek
      clause is clearly verbless and the English does not read without the
      word. Articles are still not supplied by rule (beyond `[the]` before
      anarthrous κύριος). The rules are in `data/literal/README.md`
      ("Supplied words"); an override still adds a word the rules miss.
    - A third-person singular verb whose subject the Greek does not state is
      rendered so the ambiguity shows ("he/she/it"), not resolved to "he",
      "she" or "it" from a nearby noun. Gender is given only when a word in
      the Greek gives it (an expressed subject, an agreeing participle,
      adjective or pronoun).
    - The relative pronoun is "who"/"whom" for persons, "which" otherwise.
    - **κύριος is always "lord"** (owner, 2026-12-02, #130): "just make
      them ALWAYS 'lord', and context will clarify". Every κύριος, God or a
      human lord, in any case or number, with or without the article and
      whatever Swete's capital, has the one lower-case gloss "lord"
      ("lords"); never "Lord", and no separate sense for a human master.
      The article follows the Greek (ὁ κύριος "the lord", anarthrous
      "[the] lord", vocative "lord"); it is capitalized only where any word
      is, at the start of a sentence or of direct speech. Rules in
      `data/literal/README.md` "κύριος".
    - The generated text in `data/literal/` is the literal layer for every
      book, Genesis 1-3 included; the hand drafts in `data/translation/` keep
      their notes.
17. **The readable layer is the council's** (owner, 2026-12-05, #87): it is
    written in the app on `/review/` and reaches `data/translation/` only by
    `npm run council:export` (rule 10). Agents do not write or rule on
    readable text.
18. *(Set aside while the project is Septuagint only.)*
19. **Site structure.** The site's reading text (`/read/`) is a plain reading
    text: approved readable verses only, with no controls (owner,
    2026-12-01, #161). A verse not yet approved shows its number and a
    marker linking to it on `/study/` and `/review/`. `/study/` keeps the
    literal, readable and Greek views, but its readable layer too shows only
    approved verses; draft readable text appears only on `/review/`. The parallel Greek / research page lives at its own address
    (`/study/`), linked from the top.
20. **SQLite is the single source of truth for publication.** One SQLite
    database holds everything: Greek text, both verse numberings, lemmas,
    Strong's, grammar tags, glosses and their reasoning, the translation and
    its word alignment, notes, and every transcription decision. Every GSB
    page is rendered from that database and from nothing else. The download
    is linked prominently on the GSB landing page with its use cases
    explained. (Coordinator's reading, not yet confirmed by the owner: the
    database is built deterministically from the text files in git, which
    stay the place edits are made, so changes remain reviewable as diffs.)
    **The council's state is the one exception** (#89, 2026-11-30): versions,
    approvals, acceptances and threads live in the council's Postgres
    database, not in SQLite or git. The `/review/` pages read it, and `/read/`
    and `/study/` (#161) show a verse the council has accepted straight from
    it. `chapter.json`, `/search/` and the download keep the text built from
    git until the book is exported (#126).
21. **From the Greek alone** (owner, 2026-12-01, #174; pending owner
    confirmation, as the issue says). The GSB is rendered from the Greek into
    English alone, with no Hebrew at any step. To choose a gloss, sense, name,
    rendering or reading, or to harmonize, nobody may consult or cite:
    - the Masoretic Text or any Hebrew text, Hebrew lexicon or Hebrew-based
      reading;
    - Latin translations (the Vulgate or any other);
    - existing Bible translations;
    - an agent's or anyone's memory of how another translation renders a
      verse;
    - the Three (Aquila, Symmachus, Theodotion), Greek versions made from a
      Hebrew text: never consulted, cited or shown, nor their readings (the
      α′ σ′ θ′ and οἱ γ′ notes in an apparatus) (owner, 2026-12-02, #221). A
      manuscript's unnamed reading that Holmes–Parsons' own appendix credits
      to one of them keeps its row, but is flagged, hidden on the site and
      never affects our text (owner, 2026-12-25, #220;
      `data/sources/holmes-parsons/interpreters.tsv`).

    **Swete's apparatus** (owner rulings 2026-12-03, Q1-Q7, #218; in full
    in `data/sources/swete/README.md`, "The owner's rulings on a Greek
    manuscript's own words"): dropped are (Q1) a manuscript's subscription,
    heading or colophon naming the Hebrews, the Hexapla or Origen's copies
    (with the Hebrew letter names heading the stanzas of Psalm 118 and
    Lamentations), (Q2) margin remarks about the Hebrew text, (Q3) remarks
    on what the Three read and (Q5) readings credited to the Three only by a
    version; kept are (Q4) readings credited to Origen, πιπι and scholia
    naming neither the Hebrew nor the Three, (Q6) unattributed Q-margin
    readings, titles and name glosses, and (Q7) "or perhaps" hands. A note
    in a language other than Greek is dropped too (owner ruling 2026-12-04:
    ℵ's Arabic note at Zech 14:8).
    **The Hebrew letter headings are not text** (owner ruling 2026-12-04,
    rule 21): the letter names Swete prints over the stanzas of
    Lamentations 1-4 (Ἄλεφ., Βήθ., ...) are `#` comment lines in the page
    files, recorded as printed, and are words of no verse: not in
    `data/greek`, the literal layer, the audio, the site or the database.
    Psalm 118 prints none in its text.

    The only inputs are Swete's Greek as we transcribed it and our own Greek
    lexicon and grammar data. Harmonizing the GSB with the Hebrew or with
    other translations is for others to do later, from our published
    outputs; we do not do it for them. Verse *numbering* labels (the numbers
    Swete prints in his margins, used for references: rule 7, #67) are
    outside this rule: they are reference labels, not rendering inputs.
    `make gsb/lint` fails on reasoning text (concordance `why`s, translation
    notes, literal override and phrase `why`s) that appeals to the Hebrew,
    MT, Aramaic, the Vulgate, Old Latin (Vetus Latina, Itala), KJV, NETS,
    Brenton, ESV, NASB, NRSV, "English Bibles", Aquila, Symmachus,
    Theodotion, their sigla and the like. A why may cite
    the Latin etymology of an English gloss ("senate", from Latin *senex*),
    because that is not a Latin translation (owner, 2026-12-02, #177); the
    lint does not flag bare "Latin". The appeals already in the data when the rule was
    made are listed in `data/greek-only-baseline.tsv`, and #177
    rewrites them from Greek evidence; never add a line to that file to
    silence a new hit.

## How to work

- **Write code to enforce standards.** When a rule can be checked by a script,
  add it to the checker (`src/gsb/translation.ts`, run by `make gsb/lint`;
  the literal layer's checks in `src/gsb/literal-check.ts`, run by
  `make gsb/literal/check`; a data file's shape in its schema under
  `data/schema/`, run by `make check/data`) with a test, instead of relying on
  care. A rule that lives only in prose will be broken by a later session.
- **Record decisions where they are used.**
  - A word choice goes in `data/lexicon/glosses/` with its `why`.
  - A verse or chapter choice goes in a note in the translation file (`notes:`
    on the verse, or `- note:` at the top of the chapter);
    it renders in the collapsible notes on the page.
  - A project-level decision by the owner goes in this file under the rules
    above.
- **Take notes liberally.** Put findings, open questions and handoff state in
  the relevant GitHub issue. File an issue for anything left undone.
- **Make skills for repeated tasks.** When you find yourself doing a
  multi-step task a second time, write it up as a skill in
  `.claude/skills/<name>/SKILL.md` and list it in `.claude/skills/README.md`,
  precise enough for a fresh agent to follow with no other context.
  Existing: `gsb-transcribe` (transcribing Swete pages) and `gsb-translate`
  (the scripted literal layer: analyze word forms, add glosses, generate and
  review chapters; about two chapters per agent). The literal layer's data
  and rules are described in `data/literal/README.md`.
- **Prefer subagents for execution**, briefed with this file. Transcription
  runs about 5 pages per fresh agent context.
- **Report honestly.** Say what was verified and what was not. Ambiguous print
  or an uncertain rendering is recorded as such, never guessed silently.

## Layout

| Path | What |
|---|---|
| `data/README.md` | Greek data formats (authoritative for columns and flags), the data files and their schemas, the database |
| `data/books.tsv` | Ordered book list: id, names, testament, deuterocanonical, role |
| `data/sources/` | Pinned public-domain sources, each with a license README |
| `data/sources/swete/` | Our Swete transcription: `pages/` is the source of truth; `NN-<id>.tsv` verse tables, `decisions.tsv` and `provenance.tsv` are generated (`make gsb/swete/merge`); `leaves.tsv` lists each book's leaves; format in `data/sources/swete/README.md` |
| `data/text/` | Our Greek text (#222): Swete's without the words a Greek manuscript has under the asterisk (rule 2, every book with such words; the report is `reports/asterisked.tsv`), and with the Lucianic group's readings in the revised stretches (Judges and 2-4 Kingdoms, rule 4; the reports are `reports/lucianic-kingdoms.tsv` and `reports/lucianic-judges.tsv`), verse tables and word provenance generated by `make gsb` from the apparatus, `decisions.tsv` (words held or kept, our words read inside an adopted reading and points set by hand, with why) and `accents.tsv` (the accents of the adopted words our text does not settle, and the words of ours their neighbors' change leaves wrong, #448; the build names a word that lacks one and a row nothing uses); a book with no file is Swete's throughout; the literal layer, the database and the site read it but in Judges, 2 Kingdoms and 4 Kingdoms (#452; `data/README.md`, "Where it is read") |
| `data/greek/NN-<id>.tsv` | Generated, committed: one row per Greek word (`ref n pre word post lemma strong morph flags`); a word is addressed as `<ref>#<n>` |
| `data/lexicon/strongs.tsv` | Generated: Strong's number, lemma, gloss, definition |
| `data/lexicon/glosses/NN-<letter>.yaml` | Our concordance: lemma, senses, gloss, reasoning |
| `data/translation/NN-<id>/CCC.yaml` | The hand drafts, one file per chapter; format in `data/translation/README.md` |
| `data/literal/` | The scripted hyper-literal layer: form analyses, overrides, phrases and the generated chapters; rules in `data/literal/README.md` |
| `data/schema/*.schema.json` | The JSON Schema of each kind of YAML data file (concordance, overrides, phrases, generated chapters, translation); every data file's first line names its schema, and `make check/data` validates them all; see "Data files" in `data/README.md` |
| `data/reports/` | Generated: LXX lemma coverage, unresolved forms, capitals |
| `data/schema.sql` | The database schema and data dictionary |
| `data/audio/` | Word and lemma audio: `word/` holds the MP3s, `words.tsv` what each was made from; `capitals.tsv` the accented form each word in Swete's capitals is said by; rules in `data/audio/README.md` |
| `src/gsb/` | All GSB tooling (TypeScript), one `*-cli.ts` or script per `npm run gsb:*` command in `package.json`, with Vitest tests beside each file |
| `src/gsb/db.ts`, `src/gsb/db-cli.ts` | Loader: `data/` text files to SQLite at `build/gsb/gsb.sqlite` (gitignored). A new input needs a `CREATE TABLE` in `schema.sql`, an insert in `writeSql` in `src/gsb/db.ts`, and its path in `GSB_DB_INPUTS` in the `Makefile` |
| `web/` | The site: React pages in `web/src/`, their data loaders in `web/*.ts`, prerendered from the database by `web/prerender.ts`; it reads nothing under `data/` but the homepage's numbers and the audio |
| `build/` | Generated, gitignored: `gsb/gsb.sqlite`, and the built site in `web/` (`/read/` reading text, `/study/<book>/<chapter>/` Greek beside English, `/concordance/`, `/search/`, `/listen/`, `/data/` with `gsb.sqlite.gz` and `schema.sql`) |

## Commands

```sh
make gsb/fetch   # download pinned sources
make gsb         # rebuild data/greek, reports, lexicon (about 1-2 minutes)
make gsb/check   # fail if committed generated data is stale
make gsb/lint    # check translation files and concordance (also run by make test)
make check/data  # check every YAML data file against its schema in data/schema/
make gsb/uses LEMMA=ἀρχή  # every use of a lemma with sense and English (after adding a sense)
make gsb/literal # regenerate the literal English from its data (under a minute for everything)
make gsb/literal/check  # check the literal data and generated text
make gsb/db      # build build/gsb/gsb.sqlite when an input changed; needs SQLite 3.38+ (npm run gsb:db -- doctor)
make build       # the database, the server and the site (npm run build once the database is built)
make gsb/audio   # make missing or changed word and lemma audio from the database (espeak-ng, ffmpeg); make gsb/audio/check fails on stale
make test        # Vitest: the tools, the site and the checks on data/
make check       # lint, types and make check/data
# Each make target runs an npm script; the scripts take more commands after --,
# e.g. npm run gsb:literal -- --help. Every command prints its usage with --help.
# The checkers print each fix as the YAML to paste into the data file, e.g.
#   override: - {word: "gen.1.5#17", subject: "he/she/it", why: "..."}
#   untranslated: [{word: 7, why: "reason"}]   {cont: 5}   [4, <sense>]
# The owner runs the server (make run): do not start one.
# Merges and full regenerations by concurrent agents take the lock: /bin/mkdir ~/.cache/gsb-swete/merge.lock
# (never plain mkdir, which the owner's shell aliases to mkdir -p).
```

## Translating a chapter

Follow `data/translation/README.md`. In short: confirm the Greek table
exists; read the chapter's words from `data/greek`, less those `data/text/` leaves out (#452); add any new lemma or sense
to `data/lexicon/glosses/` with its `why` before using it, checking how the
lemma is already rendered elsewhere; write the chapter with every verse
`status: draft`; run `make gsb/lint` and `make check/data` until clean; and
summarize the decisions for the owner. The literal layer is not written by
hand: follow the `gsb-translate` skill.

## Known gaps in the open resources (why some things are blank)

- No public-domain Septuagint text with lemmas or Strong's numbers exists.
  Ours gets them only for forms that also occur in the CC0 Greek tables in
  `data/greek/` (about 92% of words in Genesis 1-3). The rest must be
  lemmatized as our own work: a form row in `data/literal/forms/` for the
  literal layer, the `[N, sense, "lemma"]` form in a hand translation file.
- Strong's numbers stop at G5624, so words found only in the Septuagint have
  no number and no outbound lexicon links.
- No public-domain digital text of Joshua A / Judges A (Alexandrinus); Swete
  prints the Vaticanus form.
- The Göttingen critical Septuagint is copyrighted, so our base is less
  critical than NETS's.

The owner wants these gaps written up publicly and our data offered as an open
dataset (the `/data/` page and "Known gaps in open resources" in
`data/README.md`).
