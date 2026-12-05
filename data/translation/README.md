# Greek Source Bible: translation files

The English of the Greek Source Bible (GSB), one file per chapter, written as
YAML and checked against the JSON Schema
[`../schema/translation.schema.json`](../schema/translation.schema.json)
(segments: [`../schema/segments.schema.json`](../schema/segments.schema.json);
see "Data files" in [`../README.md`](../README.md)). Agents draft, the
owner reviews; the readable layer is decided by the review council on
`/review/` and reaches these files only by export (rule 10 in
[`../AGENTS.md`](../AGENTS.md)). `make gsb/lint` checks every file; the site renders them
at `/study/` (Greek beside English) and `/read/`
(the approved readable layer only, as a reading text), by way of the database (`make gsb/db`).

```
data/translation/NN-<id>/book.yaml    book decision notes (optional)
data/translation/NN-<id>/CCC.yaml     chapter CCC, three digits: 001.yaml
data/lexicon/glosses/*.yaml           the concordance: lemma -> senses -> gloss (one file per initial letter)
```

`NN-<id>` is the book's prefix and id from `data/books.tsv`, the same stem as
its Greek table `data/greek/NN-<id>.tsv`. Word numbers below are the `n`
column of that table: `john.1.1#5` is word 5 of John 1:1.

## Chapter file

The schema line first, then a list of entries:

```yaml
# yaml-language-server: $schema=../../schema/translation.schema.json
- note: "markdown"          # chapter decision note; any number
- verse: N                  # N an integer, or a string for lettered verses: verse: "35a"
  status: draft
  ...
```

Verse keys:

| key                                       | meaning                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------- |
| `status: draft`                           | required; `draft` (agent) or `reviewed` (exported from the council)       |
| `literal: [seg-or-clause, ...]`           | the hyper-literal layer; required unless `data/literal/` generates the chapter |
| `readable: "text"`                        | written only by the council export (#126); the readable layer as plain text ... |
| `readable: [seg, ...]`                    | ... or aligned like the literal layer (word numbers only checked to exist); a segment with no refs may be unaligned English |
| `untranslated: [{word: N, why: "..."}]`   | Greek words deliberately left out of the literal layer                    |
| `notes: ["markdown", ...]`                | verse notes; `{word: N, note: "markdown"}` is a note on Greek word N      |

A **segment** is `["english", ref, ...]`, one per line. Segments are joined
with single spaces, so punctuation goes inside the text (`"the Word,"`). A
**ref** names a Greek word and the concordance sense it is translated with:

- `N` — word N in its lemma's **default sense**, the first one listed in the
  concordance.
- `[N, sense]` — word N in the named sense: `[4, the]`.
- `[N, sense, "lemma"]` — the same, overriding the table's lemma (for LXX
  words the table has not lemmatized yet).
- `{cont: N}` — this segment **continues** word N, whose own ref is in an
  earlier segment (see below).

A segment covers one Greek word or several (`["did not overtake", 12, 13]`).
Each Greek word belongs to exactly one segment, its own; other segments may
only continue it. A **clause** groups segments for the clause color mode:
`{clause: [seg, ...]}`; segments outside a clause are allowed.

Write English, Greek and notes in double quotes (`"the Word,"`), and sense
names plain (`the`, `come-to-be`). The checker's messages name these items
as they are written here (`{cont: 5}`, `[4, the]`,
`untranslated: [{word: 7, why: "reason"}]`), so a suggested fix can be pasted.

### Supplied words

Words with nothing behind them in the Greek are in `[brackets]`, as many as
needed, anywhere in a segment:

- A segment whose words are all supplied has no refs: `["[the]"]`. Punctuation
  may stand outside the brackets: `["[one]."]` (Genesis 2:23).
- A segment with Greek behind it may also hold supplied words: `["of [the]
  field", 4]` (Genesis 2:5), `["leaves", 14]`, `["of [a] fig tree", 15]` (3:7).
  Supplied words are skipped when the segment's gloss and articles are
  checked, so `[the]` needs no Greek article and the `of` still belongs to the
  genitive noun.

### One Greek word, English in pieces

When English needs other words inside one Greek word's rendering, give the
word to the segment where its English starts and mark each later piece
`{cont: N}`. The gloss check reads the pieces together; on the page, pointing at
either piece highlights both and the Greek word.

```yaml
# Genesis 3:23 ἐξαπέστειλεν² αὐτὸν³: "sent him out"
- ["sent", 2]
- ["him", 3]
- ["out", {cont: 2}]
# Genesis 1:6 Γενηθήτω⁵ στερέωμα⁶: "Let [a] firmament come to be"
- ["Let", 5]
- ["[a]"]
- ["firmament", 6]
- ["come to be", {cont: 5}]
# Genesis 1:22 καὶ¹⁷ τὰ¹⁸ πετεινὰ¹⁹ πληθυνέσθωσαν²⁰: "and let the birds multiply"
- ["and", [17, and]]
- ["let", [20, multiply, "πληθύνω"]]
- ["the birds", [18, the], 19]
- ["multiply", {cont: 20}]
```

A `{cont: N}` takes no sense or lemma (it shares its word's). It must come
after the word's own segment, and a segment cannot both own and continue a
word. The aligned readable layer may use `{cont: N}` the same way.

The export from the council (`npm run council:export`) writes the readable
layer as the council aligned it (#203): each run of readable words in one
alignment group is a segment with the group's Greek words, a later run of the
same group continues them with `{cont: N}`, supplied English is a segment with
no refs, and a whole-verse group is one segment referring to every Greek word.
A verse accepted before alignments (#198) has none; for it the export aligns
the readable layer only where the council kept a literal segment's English
whole (case and punctuation aside, #156): such a run takes that segment's
refs, and everything else it changed, added or moved is a segment with no
refs and no brackets, English the export left unaligned to the Greek.

### Adding a sense to a lemma

A bare `N` means the lemma's first sense, so adding a second sense does not
break earlier chapters. Add the new sense **after** the established one, then
review the lemma's earlier uses and name the new sense where it fits:

```sh
make gsb/uses LEMMA=ἀρχή      # or npm run gsb:uses -- ἀρχή
```

```
ἀρχή: senses beginning, rule (default: beginning)
gen.1.1#2	ΑΡΧΗ	beginning	"beginning"
gen.1.16#15	ἀρχὰς	rule	"rules"
```

Each line is the word's address, its Greek, the sense (`(default)` when the
ref is bare) and its English, with `{cont: N}` pieces joined by `…`.

## Book file

`book.yaml`, the same schema, holding only notes: `- note: "markdown"`.

## Concordance: `data/lexicon/glosses/`

One file per initial letter of the lemma, accents ignored
(`01-alpha.yaml` ... `24-omega.yaml`), each in Greek alphabetical order, so
agents working on different words rarely touch the same file. A new lemma
goes into its letter's file at its alphabetical place; the checker reads them
all and reports a lemma listed twice in any of them. A `why` marked "(LXX,
supplied)" is for a lemma the Greek table does not have.

Schema: [`../schema/glosses.schema.json`](../schema/glosses.schema.json).

```yaml
- lemma: "ὁ"
  senses:
    - sense: the
      gloss: ["the"]
      why: "The article, rendered \"the\" wherever English can carry it."
    - sense: unrendered
      gloss: [""]
      why: "English puts no article before \"God\" or a personal name ..."
```

One entry per lemma, spelled exactly as in the table's `lemma` column. Each
sense has a name (`sense:`, unique in the lemma), a `gloss` list and a
`why`. The first sense listed is the default. The first gloss is the gloss;
the rest are its accepted English forms (plural, past, the progressive ...),
all of the *same* English word. A new English word for the same lemma means a
new sense with its own `why`. `gloss: [""]` means English leaves the word
unrendered (it is still aligned, so its color shows). A sense may add
`readable: "word"` when the readable layer uses a different word from the
literal gloss (ἐπιφέρω: literal "borne", readable "moving"); it is shown in
the concordance on the page and not checked.

A `why` argues from the Greek alone: Greek usage and our own data, never the
Hebrew, the Latin or another translation (data/AGENTS.md rule 21; `make
gsb/lint` checks it).

A sense may also carry fields for the scripted literal layer, such as
`verb: ["bear", "bore", "borne"]`, `dative: "on"`, `person: true` or
`with-preposition: ["εἰς", for]`; `make gsb/lint` ignores them and
`data/literal/README.md` documents them.

## Readable layer: `data/lexicon/readable-avoid.yaml`

The readable layer uses words people understand today. Words it must not use
are listed with their replacement and reason (schema:
[`../schema/readable-avoid.schema.json`](../schema/readable-avoid.schema.json)):

```yaml
- avoid: "borne"
  use: "moving"
  why: "\"was being borne over the water\" is not natural modern English ..."
```

`make gsb/lint` fails when a readable layer (plain string or segments)
contains a listed word or phrase as whole words, case-insensitive, naming the
replacement. The literal layer is not checked against this list. Add an entry
whenever the owner rejects a word for the readable layer.

## What `make gsb/lint` checks

- every Greek word of a verse is in exactly one literal segment as its own, or
  in `untranslated` with a non-empty reason; a `{cont: N}` comes after word N's
  own segment;
- a segment whose words are all `[supplied]` has no Greek; any other segment
  has at least one Greek word; brackets are balanced and not nested;
- an unbracketed `the` needs a Greek article (lemma `ὁ`) among the segment's
  words; an unbracketed `a`/`an` needs `τις` or `εἷς` — otherwise bracket it;
- each word's lemma is in the concordance, the sense exists (a bare number
  takes the first), and the word's English (its segment and `{cont: N}` pieces,
  without supplied words) contains one of that sense's glosses (whole words,
  case-insensitive) unless the gloss is `""`;
- **the source's ambiguity is kept** (data/AGENTS.md rule 9), in the literal
  layer and an aligned readable layer:
  - a segment aligned to a demonstrative (οὗτος, ἐκεῖνος, ὅδε) whose English
    has a personal pronoun (he, she, it, they ...) or a name but no
    this/that/these/those is an error;
  - a name (a capitalized gloss of a sense named `name`, or "God") in
    a segment none of whose Greek words has that lemma is an error, supplied
    or not (in the readable layer, a segment with no refs is checked as in
    the next point instead);
  - a plain-string readable layer, or one with a segment with no refs, may
    not use a name more often than the
    literal layer; when the literal layer renders a demonstrative with
    this/that/these/those and the readable layer has none of those words, a
    **warning** is printed (it does not fail);
- the readable layer avoids the words in `data/lexicon/readable-avoid.yaml`;
- **from the Greek alone** (data/AGENTS.md rule 21): no concordance `why`,
  verse or chapter note, or `untranslated` reason appeals to the Hebrew, MT,
  Aramaic, Vulgate, Old Latin, KJV, NETS, Brenton, "English Bibles" and the
  like (whole words, case-sensitive: "Hebrews" the book is fine; an English
  gloss's Latin etymology is fine too), beyond the
  appeals listed in `data/greek-only-baseline.tsv` when the rule was
  made (#177 rewrites those; a line no longer matching must be deleted);
- the verse exists in `data/greek/`, appears once, and every word number in
  segments, `untranslated` and word notes exists;
- `status` is `draft` or `reviewed`; no unknown items;
- the concordance is well formed: one entry per lemma, unique sense names,
  every sense with a gloss and a `why`; the avoid list likewise.

Every error names the file, the verse and what to do.

## Worked example: John 1:1

Greek (`data/greek/63-john.tsv`): Ἐν¹ ἀρχῇ² ἦν³ ὁ⁴ Λόγος⁵, καὶ⁶ ὁ⁷ Λόγος⁸ ἦν⁹
πρὸς¹⁰ τὸν¹¹ Θεόν¹², καὶ¹³ Θεὸς¹⁴ ἦν¹⁵ ὁ¹⁶ Λόγος¹⁷.

```yaml
- note: "**Opening (1:1-5).** The prologue answers Genesis 1:1 LXX ..."

- verse: 1
  status: draft
  literal:
    - clause:
        - ["In", 1]
        - ["[the]"]
        - ["beginning", 2]
        - ["was", 3]
        - ["the Word,", [4, the], 5]
    - clause:
        - ["and", 6]
        - ["the Word", [7, the], 8]
        - ["was", 9]
        - ["with", 10]
        - ["God,", [11, unrendered], 12]
    - clause:
        - ["and", 13]
        - ["the Word", [16, the], 17]
        - ["was", 15]
        - ["God.", 14]
  readable:
    - ["In the beginning", 1, 2]
    - ["was", 3]
    - ["the Word,", 4, 5]
    - ["and the Word", 6, 7, 8]
    - ["was", 9]
    - ["with God,", 10, 11, 12]
    - ["and the Word", 13, 16, 17]
    - ["was", 15]
    - ["God.", 14]
  notes:
    - "Last clause: the Greek order is θεὸς ἦν ὁ λόγος ..."
    - word: 14
      note: "θεός without the article, placed first for emphasis ..."
```

Renders as: *In [the] beginning was the Word, and the Word was with God, and
the Word was God.* Reading it against the rules: `"[the]"` is supplied (Greek
has no article before ἀρχῇ), so it is bracketed and has no refs; `[4, the]`
names the `the` sense (also `ὁ`'s default, so a bare `4` would mean the same); `"God,"` covers τὸν Θεόν
with the article in its `unrendered` sense; `"the Word"` in the last clause
comes before `"was"` because English marks the subject by position — the
order change is explained in the verse note. Every word 1–17 appears once.

## Adding a translated chapter

1. Check the Greek exists: `data/greek/NN-<id>.tsv` (else run `make gsb`, or
   the book is not transcribed yet).
2. List the verse's words: `awk -F'\t' '$1=="john.1.6"' data/greek/63-john.tsv`.
3. Write `data/translation/NN-<id>/CCC.yaml`, verse by verse, `status: draft`,
   its first line the schema line (copy it from another chapter).
4. For each new lemma or new sense, add it to its letter's file in `data/lexicon/glosses/`
   with its `why` before using it; a new sense goes after the established
   one, then review the earlier uses with `make gsb/uses LEMMA=...`.
5. Record chapter decisions as `- note: "..."` at the top; book-wide ones in
   `book.yaml`.
6. `make check/data` and `make gsb/lint` until clean, then `make build` and look at the page.
7. Leave `status: draft`. The owner reviews; a readable verse becomes
   `reviewed` only by export from the council database
   (`npm run council:export -- <book>`, #126),
   never by hand.
