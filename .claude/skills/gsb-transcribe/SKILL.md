---
name: gsb-transcribe
description: Transcribe pages of H. B. Swete's Septuagint ("The Old Testament in Greek") from archive.org page scans into data/sources/swete/pages/, for the Greek Source Bible. Use when asked to transcribe Swete leaves or pages (e.g. "transcribe Genesis leaves 39-43"), to settle or check a Swete page's decisions, or to see which Swete pages are done or missing.
---

# Transcribing Swete page by page

You turn page images into our own public-domain (CC0) transcription. Each leaf
(scan page) you are given ends as one page file, `data/sources/swete/pages/<book>/vN-LLLL.txt`,
and one decision log beside it, `vN-LLLL.decisions.tsv`, both checked by the tools
and stamped done. Other agents are doing other leaves at the same time.

Three readings of every page, all from the image: (A) archive.org's OCR,
(B) a fresh Tesseract `grc` pass, (C) **your own reading of the image in
strips**. C is the transcription; A and B only tell you where to look again.
Every disagreement, and every place where both OCRs are known to fail together,
is settled against an enlarged crop of the image and logged.

## Hard rules

- **Only the page images.** Never look at, search for, or paste from any other
  digital text of the Septuagint (Rahlfs, CCAT, eliranwong/LXX-Swete, First1KGreek,
  Perseus, Wikisource, Bible software, your own memory of "the" text). If you
  catch yourself "knowing" a word, read it from the image anyway. Swete prints
  what Codex A/B has, misprints included; we keep exactly that.
- **Read the print, never "correct" it toward the Hebrew** (data/AGENTS.md
  rule 21, pending owner confirmation). No Masoretic Text, Hebrew, Latin or
  other translation, nor your memory of one, may decide a reading or a
  decision row: a word or name that differs from the Hebrew is transcribed
  as Swete prints it. His margin verse numbers, Hebrew-based ones included,
  are reference labels and are kept as printed.
- **Only your leaves.** Write only the page and decision files of the leaves you
  were given. Never edit another leaf's files, `decisions.tsv`, `provenance.tsv`
  or the `NN-<id>.tsv` tables, and never run `merge` (the coordinator does).
  If a neighbor's page looks wrong, say so in your report.
- **No guessing in silence.** Damaged, faint or ambiguous print gets your best
  reading *and* a logged decision that says it is ambiguous (see step 7).
- No git commits or pushes. Images stay in the cache, never in the repo.
- **Edit Greek text with the edit tools** (Edit/Write), never `perl -pi`,
  `sed -i` or shell redirection: they mangle combining characters and NFC.
- **Pass BOOK and LEAF as separate arguments.** In zsh a variable holding
  `lev 275` is not split into two words (`L="lev 275"; npm run gsb:swete --
  collate $L` fails); write `collate lev 275`, or use two variables.

## Setup (once per session)

```sh
make gsb/swete/doctor              # every line must be ok; it prints the fix otherwise
make gsb/swete/status BOOK=gen     # what is done / wip / missing / failing
```

Leaves per book are in `data/sources/swete/leaves.tsv` (Genesis: vol. 1, leaves
33–135 = printed pages 1–103; leaf = page + 32). Work in batches of about
**5 leaves per fresh context**: a leaf costs roughly 10–20 image reads.

## Per leaf (repeat for each leaf, in order)

Examples use Genesis leaf 39; replace `gen` / `1` / `39` with yours.

### 1. Fetch

```sh
npm run gsb:swete:fetch -- 1 39
```

The first run in a cache downloads the volume's OCR (~85 MB) and the grc model.

### 2. Main-text box

```sh
npm run gsb:swete -- box gen 39
```

This creates the page file (two header lines: scan/leaf and box; `done` adds
the third) with a suggested box and writes
`box.png` (path printed). **Read box.png.** The red box must hold every
main-text line and nothing else: running head (top), margin verse numbers and
manuscript sigla (A, D, E, ¶D, §D, ... left and right; they swap sides between
even and odd pages), the apparatus (small unaccented text at the bottom). Set it
by hand if needed, in page pixels (the preview is scaled to 1000 px wide, so
multiply what you see by page-width/1000):

```sh
npm run gsb:swete -- box gen 39 Y0 Y1 X0 X1
```

The preview is small; do not trust pixel estimates from it. The strips (next
step) are the real check: if a strip shows a word cut off at its left or right
edge, or a first or last printed line missing, fix the box and **rerun
`strips`** (and `collate`, if you had run it: it carries your settled decisions
over to the new OCR readings and drops TODO rows that no longer apply).
A leaf shared with another book or text (a book's first or last page; Daniel's
facing Old Greek / Theodotion pages are separate leaves) gets a box around
*this* text only. **Err loose on the left**: a sliver of a margin number or
siglum inside the box costs a settled-by-class row at most, while a clipped
first letter costs the OCR the whole word. On the right, keep margin numbers
out if you can (they sit ~20 px from the text). The suggestion takes its right
edge from the longest line, so it reaches the end of a long line of poetry,
but OCR junk in the margin can push it into the margin numbers (pull it in);
on about one page in twenty its top or bottom misses a line (a short last
line, a first line under the head), so check the first and last lines.

### 3. Strips

```sh
npm run gsb:swete -- strips gen 39
```

Read every `strip-NN.png` (5 printed lines each, at full resolution, slightly
overlapping). Strip line numbers come from the OCR; trust the image.

### 4. Write the page file

Append the text to `pages/gen/v1-0039.txt` below its `#` header lines (keep
them). **One printed line per line, exactly as printed.** See *Page format*
below for markers and conventions. Look again at any word you are not sure of
with `zoom` (step 6) before moving on.

### 5. Collate

```sh
npm run gsb:swete -- collate gen 39
```

It aligns A and B with your text token by token and writes the leaf's
`.decisions.tsv`: known OCR failure classes are settled automatically (class
R0–R7, see below), everything else is a `TODO` row, printed with its row
number, readings and a crop: `-> sheet-02.png #3` means the 3rd crop on that
sheet (in the leaf's work directory), the word underlined in red, enlarged 3×.
NOTEs: a line-count mismatch (you dropped or doubled a line, or the OCR split
one) and lines that look indented (a paragraph you have not marked with `{P}`).

### 6. Settle every TODO row against the image

Read the sheets. For each row decide what the print shows:

```sh
# you were right:
npm run gsb:swete -- decide gen 39 4=Ἁβραάμ@97tpd 'image (3x): rough breathing'
npm run gsb:swete -- decide gen 39 7=εἶπεν,9=λέγων@97tpd \
  'image (3x): acute before capitalized quotation'
# chosen = what the print has:
npm run gsb:swete -- decide gen 39 12=Τενηθήτω@97tpd 'image (3x): Γ, not Τ' 'Γενηθήτω'
```

ROWS names each row **and its word**, `ROW=WORD`: WORD is the `c=` that
collate printed for the row (or its `chosen=`, for a settled row), exactly,
punctuation included (`3=κυρίῳ,`). `decide` refuses a row that no longer holds
that word ("row 3 (line 7) holds καὶ, not ἐποίησεν: the rows changed since you
read them"): run `collate` again and settle the rows by the numbers, words and
revision it prints now. A bare row number (`3@97tpd`) is refused too.

The basis names what the image shows for **every** change the row records: where
both OCRs read `Ἀραβίᾳ:` and you choose `Ἀραβίᾳ·`, "smooth breathing" is not
enough; say "smooth breathing; raised point". `decide` prints a NOTE when the
basis names no breathing, accent or punctuation that the row changes; decide the
row again with a basis that does.

Without CHOSEN, `decide` records what the page file says at that row now
(reading C), so edit the page first and then decide; with CHOSEN it records
that reading. If the page changed in a way that renumbers rows, it asks you to
collate again.

`@97tpd` is the **rows revision** the last `collate` printed ("Rows revision
97tpd"). Every collate after a page edit can renumber the rows; `decide`
refuses a revision that is no longer current ("rows were renumbered by the
last collate: list them again ..."), and the word in `ROW=WORD` catches an old
row number reused with a fresh revision (1 Kingdoms leaf 600, #110), so old
row numbers can never settle the wrong rows. Settling rows and `flag` do not change the revision.

When the chosen reading differs from your page file, **edit the page file** to
match (collate and done refuse a mismatch). If a crop is unclear, zoom further:

```sh
# line 14 in three pieces, 2x (add a scale: 14 3):
npm run gsb:swete -- zoom gen 39 14
# any rectangle X0 Y0 X1 Y1, 4x:
npm run gsb:swete -- zoom gen 39 600 900 1100 1000 4
```

`zoom LINE` counts lines the way `collate`, `decide` and `flag` do: the page
file's text lines, `#` lines not counted. It finds the OCR line those words
align to and prints both (`page line 14 = OCR line 13: <your text>`); check
the text it prints. Before the page file has text, LINE is the OCR's line, as
in the strips. For a single word, the rectangle form at 6-8x with the word's
box is sharper; compare it with a clear example of the same glyph on the page.

The basis says what you saw: `image (3x): smooth breathing`,
`image: speck, not a period`, `image: Τ, not Γ`. Rerun `collate` after
edits; it keeps your decisions (matched by line and OCR readings) and adds
rows for new disagreements. Repeat until it reports 0 open and no
"chose ... but the page now says" note.
Collate reconciles the file with the page and OCR every time: a settled
decision follows its word when a line is added or removed above it, or when a
new box changes the OCR readings; a TODO row that no longer matches any
disagreement is dropped; a settled row that matches nothing is kept (a NOTE
says so only if its word has left the page). Never edit the decisions file by
hand: the open count collate prints is exactly what `done` checks, and `done`
refuses a decisions file that collate would rewrite. `decide` with CHOSEN says
whether the page already reads that way; if not, edit the page.

### 7. Damaged or ambiguous print

Write your best reading and log it, even if no OCR disagreed:

```sh
npm run gsb:swete -- flag gen 39 22 'Ἀσσυρίων,' \
  'ambiguous: mark after the word is half comma half period; read comma'
```

WORD must be on that line as in the page file (punctuation included; `¶` `§`
and `{...}` markers may be given or left out); `flag` refuses otherwise and
prints the line's words. To correct a flag row's note later, run `flag --replace
BOOK LEAF LINE WORD 'new note'` (it amends the row in place); to withdraw it,
`unflag BOOK LEAF LINE WORD`. Do not hand-edit the decisions file.

Never invent text for a hole in the scan; if words are unreadable, stop and
report the leaf to the coordinator instead of finishing it.

### 8. Mandatory checks (already in the TODO rows; do not skip them)

Both OCRs fail *together* here, so agreement means nothing:

- **H1 breathing on a capital** (Ἀ/Ἁ, Ἐ/Ἑ, Ὁ/Ὀ, Εὐ/Εὑ). Rough looks like a
  reversed comma (‘, opening left), smooth like an apostrophe (’). Examples
  from the pilot: Ἁνανίας, Ἁμελσάδ, Εὑειλάτ.
  **Breathing + accent on a capital** sits to the left of the letter and comes
  in four shapes (checked on Gen-Num), the same as over a
  lowercase vowel:
  rough + grave is one compact closed mark like a small `d` (Ὃς Exod leaf 177
  l18, Ἓξ leaf 181 l11, every Ὣρ);
  rough + acute is an open curl like `c` then a separate rising stroke (Ὅσα
  Num leaf 361 l12, Ὅρα leaf 286 l10, Ὥσπερ Lev leaf 250 l3);
  smooth + acute is an apostrophe then a rising stroke, like `”` (Ὤφθη Gen
  leaf 99 l4, Ὄφελον Num leaf 316 l15, Ὄρθρισον Exod leaf 150 l30);
  smooth + grave is an apostrophe then a stroke falling to the right, like
  the mark on ἂν (Ὢγ Num leaves 335, 343, 361; Ἢρ; Ὢς). The test between
  the two graves is whether the mark is closed (rough) or open with two
  parts (smooth); zoom at 8x or more and set it beside ἂν and ὃς on the page.
- **H2 accent before an enclitic** (σου, μου, με, τε, ἐστιν, τις, ...): Swete
  writes ὅ τε, καλόν σου, φωνήν σου.
- **H3 accent before a capitalized word**: Swete puts an acute (not grave) on an
  oxytone before a capitalized quotation: `εἶπεν ὁ θεός Γενηθήτω`. This holds
  across a line break too: an oxytone ending a line before a capital at the
  start of the next gets the same row; zoom the word, not only the next line.

### 9. Done

```sh
npm run gsb:swete -- done gen 39
```

It re-collates and checks the leaf (markers, NFC, characters, brackets, verse
order, every row settled) and stamps `# done DATE swete-2`. Fix what it lists
and rerun. Then `npm run gsb:swete -- status gen FIRST LAST` for your range.

**Per-leaf checklist** (done checks the starred ones):

- [ ] box excludes head, margins, apparatus (you looked at box.png)
- [ ] every printed line of the main text is in the file, in order, one per
      line*
- [ ] {Cn} and {n} where Swete prints them; {=c:v} wherever a parenthesized
      number stands, in the margin or in the text; {P} at indented paragraph
      starts
- [ ] verse numbers continue from the previous leaf (status checks across leaves)
- [ ] every TODO settled, page file agrees with every decision*
- [ ] ambiguous print flagged
- [ ] `done` passes*

## Page format

```text
# theoldtestamenti00unknuoft leaf 0039 (printed page 7)
# box 230 2720 268 1999
# done 2026-11-26 swete-2
πρὸς τὸν κύριον Μείζων ἡ αἰτία μου τοῦ ἀφεθῆναί με. {14}εἰ ἐκβαλεῖς με
{P}§{1}Ἀδὰμ δὲ ἔγνω Εὕαν τὴν γυναῖκα αὐτοῦ, καὶ συνέλαβεν καὶ ἔτεκεν
```

The `#` header lines are written by the tools: two until `done` adds the
third. Text lines:

<!-- markdownlint-disable MD013 -->
| Mark | Meaning |
| --- | --- |
| `{C4}` | Swete's chapter 4 starts here (the Roman numeral in the margin). Put it right before the chapter's `{1}`. |
| `{C33!}` | Swete's chapter 33 starts here **out of sequence**: his own chapter numbers jump or go back (Sirach 30-36, printed in the Greek order: 30, `{C33!}` at 33:13b, 34, 35, 36, `{C30!}{25!}`, 31, 32, 33, `{C36!}`). A chapter may be visited more than once; each Swete verse still occurs once per chapter, except as `{n!!}`. Without `!` a jump fails; with `!` on the next chapter it fails too. |
| `{CA}` | Swete's **lettered section** A starts (Esther's Greek additions A-F: the letter stands in the margin beside the section's verse 1, e.g. `(XI) (2) A 1`). Then his own verse numbers as usual: `{CA}{1}`, `{2}` ... `data/sources/swete/versification.tsv` turns the section into our lettered verses after the verse it follows (`esth A:1 A:17 1:1a`); Swete's `A:1` stays `verses.swete_ref`. Sections run A, B, C ... and do not advance or reset the numbered chapters. Where Swete reprints the numeral of the interrupted chapter after it (`III 14` after B 7), write `{C3}{14}`: it resumes chapter 3, and 14 runs on from 13. A chapter that resumes on a later number (D replaces Esth 5:1-2: `3 V`) is `{C5}{3!}`. The Vulgate numbers in parentheses beside the letters (`(XI) (2)`, `(3)`, ...) are not markers: put a `#` comment line above the printed line for every margin entry with a Roman numeral and for any parenthesized number that does not run on by one with Swete's own verse (`# margin: (XIII) (8) C 1`). Beware the manuscript siglum **B** (Codex Vaticanus) in the margin at the top of a page: the section letter B stands next to a verse number (`1 B (XIII`). |
| `{7}` | Swete's verse 7 starts here: where the superscript number stands in the text. |
| `{=2:25}` | The **common** reference from here on, from a number Swete prints *in parentheses*, in the margin or inside the text, e.g. `(25)(II)` = 2:25, `(1)(III)` = 3:1. Put it where that verse starts in the text (after Swete's own `{n}` if both start there). It holds until Swete's next `{n}`, which resets the common reference to Swete's number; so every verse that differs needs its own `{=c:v}`. It may go backwards (the Septuagint transposes verses), but each common verse may be given only once per book. |
| `{=31:48a}` | A half verse: Swete's margin prints `(48 a)`, `(48 b)`, or an unparenthesized `52 b` beside his own number. Keep the letter; the table gets verse `48a`. A whole verse and its halves cannot both appear. **Also** where Swete prints the same parenthesized number twice in a book (Exod 25:34 on leaf 186, 39:40 on leaf 217): the first place gets `a`, the second `b`, and a `#` comment says the letters are ours, not printed. |
| `{=40:30-31}` `{=36:34,36}` | One Swete verse for several common verses: the margin prints `(30, 31)`, `(19-22)`, `(34, 36)`. Consecutive numbers are a range (`(4, 5)` = `{=37:4-5}`), others a list in ascending order; the table gets one row, verse `30-31`, and every verse in it counts as given. A list member printed twice elsewhere takes its letter: `{=36:34,36b}`; so may the first number, `(17 b-19)` = `{=9:17b-19}` (3 Kgdms 10:23, whose 17a is the `(17)` at Swete 4:33). |
| `{52!}` | Swete's verse 52 starts here **and his own number is printed out of sequence**: it really skips (he prints no 51), or comes early or late (Num 6 prints 23, 27, 24, 25, 26: `{27!}` and `{24!}`; Num 10 prints 33, 35, 36, 34: `{35!}` and `{34!}`), or a chapter opens on a later number (1 Kgdms 18 opens at 6: `{C18}{6!}`). Mark every number that does not follow the one before by one. Without `!` a break fails as a misread number; with `!` and none it fails too; a Swete number twice in a chapter fails unless the second is `{n!!}`. |
| `{31!!}` | Swete prints his own number **a second time** in the chapter (2 Kgdms 23 prints 29, 31, ... 39, then 30 and 31 again: `{30!}`, `{31!!}`). Fails if that number has not occurred in the chapter. The common verse is then given twice, so both places need our letters (`{31!}{=23:31a}` ... `{31!!}{=23:31b}`) and a `#` comment. Use it only when the image shows the same number twice. |
| `{42a}` | Swete's **own lettered verse** as printed: a superscript `42a` in the text and an unparenthesized `42 a` in the margin (Josh 15:59a, 21:42a-d, 24:30a, 24:33a-b). It is an extra verse of the Greek, not a half of 42: it may follow only his `{42}` (or another letter of 42), and his next `{43}` runs on from 42. The table gets verse `42a` beside the whole verse 42. A parenthesized `(42 a)` is a common half verse, `{=c:42a}`, as before. |
| `{P}` | New paragraph: the line is indented in print. First thing on the line. (A blank-line gap before a paragraph, as before Gen 6:9, is not marked separately.) |
| `{S}` | A line of poetry: Swete sets a song or oracle as indented verse lines (Gen 4:23–24). Put `{S}` first on every such line, whatever its indent depth; the introducing prose line (`εἶπεν δὲ Λάμεχ ...`) gets none. **Psalms** record the depth: `{S}` at the poetry's left edge, `{S1}` indented one step, `{S2}` the turned-over end of the line above (see the Psalms paragraph in `data/sources/swete/README.md`). |
| `{T}` | **Psalms**: a line of the psalm's unnumbered superscription (small type). Every title line starts `{T}` (after `{Cn}`); the first one is verse 1 of the psalm, and Swete's next number is 2, or 1 (a margin 1: the title runs on into his verse 1). Parenthesized Hebrew numbers in Psalms are `#` comments, not `{=c:v}`. |
| `¶` `§` | Witness marks printed *in the text* (a fragmentary manuscript stops / resumes). Keep them where they stand. The `¶D` / `§D` in the margin are not text. |
| `[` `]` | Swete's brackets (letters lost in Codex A in Genesis). Keep as printed, even inside a word or across lines/pages. |
| line ends in `-` | Hyphenated word continued on the next line (or the next page's first line). Keep the hyphen. |
| `# ...` | Comment. |
<!-- markdownlint-enable MD013 -->

Example of Swete's own numbering against the common one (Gen 2:24–3:1, leaf 36):

```text
καὶ ἔσονται οἱ δύο εἰς σάρκα μίαν. {C3}{1}{=2:25}καὶ ἦσαν οἱ δύο γυμνοί, ὅ τε
Ἀδὰμ καὶ ἡ γυνὴ αὐτοῦ, καὶ οὐκ ᾐσχύνοντο.
{P}{=3:1}Ὁ δὲ ὄφις ἦν φρονιμώτατος πάντων τῶν θηρίων τῶν ἐπὶ τῆς γῆς
```

Swete's 3:1 (page file) is common 2:25 + 3:1 (verse table). The same happens
at Gen 6:1 (margin `(32) VI 1` and then `(VI) (1)`): `{C6}{1}{=5:32}Καὶ ἦν Νῶε ...`
and, on the next indented line, `{P}{=6:1}Καὶ ἐγένετο ...`. If you meet a
pattern that does not fit `{=c:v}` (a parenthesized number with no Swete
verse of its own nearby, chapters running in parallel), stop and report it.

**Transposed verses** (Gen 35:16–22, leaf 99). Swete prints `(21) 16` before
Ἀπάρας, `(16)` before ἐγένετο, and `(22) 21` later: the Septuagint puts 35:21
before 35:16. Encode what is printed; the table keeps this order (35:21, 35:16,
35:17 ...), and the order check applies only to Swete's own numbers:

```text
{P}{16}{=35:21}Ἀπάρας δὲ Ἰακὼβ ἐκ Βαιθὴλ ἔπηξεν τὴν σκηνὴν αὐτοῦ ἐπέκεινα
τοῦ πύργου Γάδερ. {=35:16}ἐγένετο δὲ ἡνίκα ἤγγισεν χαβραθὰ εἰς γῆν ἐλθεῖν
...
ἡμέρας. {21}{=35:22}ἐγένετο δὲ ἡνίκα κατῴκησεν Ἰσραὴλ ἐν τῇ γῇ ἐκεί-
```

Swete's 22 that follows is also common 22: the same reference running on is
one row, not a duplicate.

**Half verses and a skip** (Gen 31:46–53, leaf 92). Margin: `(48 a)`, `47`,
`48 (51)`, `(52 a)` (with `(52)` also printed in the text), `(48 b)`, `49`,
`50 (50 a)`, `52 b`; Swete has no verse 51:

```text
καὶ ἔφαγον καὶ ἔπιον ἐκεῖ ἐπὶ τοῦ βουνοῦ. {=31:48a}καὶ εἶπεν αὐτῷ Λαβάν
Ὁ βουνὸς οὗτος μαρτυρεῖ ἀνὰ μέσον ἐμοῦ καὶ σοῦ σήμερον· {47}καὶ
...
Βουνὸς μαρτυρεῖ. {48}{=31:51}εἶπεν δὲ Λαβὰν τῷ Ἰακώβ Ἰδοὺ ὁ βουνὸς οὗτος
καὶ ἡ στήλη αὕτη ἣν ἔστησα ἀνὰ μέσον ἐμοῦ καὶ σοῦ· {=31:52a}μαρτυρεῖ ὁ
βουνὸς οὗτος, καὶ μαρτυρεῖ ἡ στήλη αὕτη· {=31:48b}διὰ τοῦτο ἐκλήθη τὸ
...
ἑτέρου. {50}{=31:50a}εἰ ταπεινώσεις τὰς θυγατέρας μου, εἰ λήμψῃ γυναῖκας
ἐπὶ ταῖς θυγατράσιν μου, ὅρα, οὐθεὶς μεθ᾽ ἡμῶν ἐστίν. {52!}{=31:52b}ἐάν τε
```

**Parenthesized numbers inside the text.** Swete sometimes prints the common
number in parentheses a few words away from his own superscript, inside the
line: Gen 15:21, 19:4, 22:4, 22:16, 23:5–6, 23:14–15, 24:19, 24:25–26, 31:54,
47:6. It is a `{=c:v}` like a margin one, placed where the parenthesized
number stands (never typed as text):

```text
{=22:4}τῇ ἡμέρᾳ τῇ τρίτῃ. {4}καὶ ἀναβλέψας Ἀβραὰμ τοῖς ὀφθαλμοῖς ἴδεν
```

(leaf 66, printed line 32: the common verse starts at the `(4)` in the text,
three words before Swete's own superscript 4; the two run on as one row). A
parenthesized number that cannot be right is recorded as
the evidence shows, with a `#` comment line above it in the page file and a
`flag` row: at Gen 49:24 (leaf 132 line 24) Swete prints `(24)` before παρὰ
θεοῦ τοῦ πατρός σου, four lines after his own 24 began; common 49:25 begins
with these words, so it is a misprint for `(25)` and is encoded `{=49:25}`.

Swete's chapter 32 runs one ahead of his margin throughout (his 31:55 is
common 32:1, his 32:1 is common 32:2, ...): every verse gets its `{=32:n}`,
and a forgotten one fails as a duplicate common reference. Write the numbers
as printed, even where they follow the Hebrew chapter division (Gen 32:1,
Exod 7:26-8:28, 21:37-22:30, Lev 5:20-6:23, Num 17:1-28, 25:19, 30:1-17,
Deut 13:1-19, 23:1-26, 28:69-29:28): `merge` converts them to the English division
with `data/sources/swete/versification.tsv`.

**A Swete verse with no parenthesized number inside a stretch where the
numbering differs** (Exod 35-40: e.g. leaf 208, Swete 35:13 and 35:14 between
`12 (17)` and `15 (13)`). Without a marker it falls back to Swete's own number,
which another verse already holds (status fails) or which belongs to another
chapter (status warns). It has no counterpart of its own: run it on with the
common verse before it, `{13}{=35:17}`, with a `#` comment line above saying
what the margin prints and a `flag` row. Where Swete's own number simply equals
the common one (Exod 28:24-25 between `23 (29)` and `26 (30)`: the verses match
common 28:24-25) leave it unmarked.

**Conventions** (transcribe, never normalize):

- Main text only: no running head, page number, margin numbers or sigla, apparatus.
- Accents, breathings, iota subscripts, capitals and spelling exactly as printed:
  Swete's acute before a capitalized quotation, lowercase after a period,
  unaccented capitals in a book's opening words (`ΕΝ ΑΡΧΗ`, `ΕΠΙ`, `ΤΑΥΤΑ`),
  apparent misprints.
- UTF-8, NFC. Ano teleia `·` (U+00B7), question mark `;` (U+003B), elision
  `᾽` (U+1FBD, e.g. `καθ᾽`). No Latin letters, digits or other symbols outside markers.
- **Letter numerals**: Swete prints a keraia after a numeral (`ιβ΄` = 12,
  Exod 15:27; `κ΄` = 20). Write it as `ʹ` (U+02B9, which is what NFC makes of
  U+0374 GREEK NUMERAL SIGN) right after the letters: `ιβʹ`. Not an apostrophe
  `'`, not the tonos `΄` (U+0384); the checker refuses those, and refuses `ʹ`
  anywhere but after a Greek letter. Type it with `printf 'ʹ'` or copy it
  from here. **Thousands** carry a keraia at the lower left (`͵α` = 1000,
  2 Esdras 2:37, leaf 184): write U+0375 GREEK LOWER NUMERAL SIGN `͵` right
  before the letter, `͵α`; Swete prints the stigma (6) as `ς` (`͵αςʹ` = 1006,
  2 Esdras 17:41), kept as printed.
- A page that starts mid-verse simply starts with the text; one that starts
  mid-word starts with the word's second half (the previous page ends in `-`).
- Wide spaces inside a line (Swete's section breaks) are a single space; the
  capital that follows (`Καὶ`) is what marks them.
- Misprints stay: `Ἑιὼχ` for `Ἑνὼχ` (Gen 5:19), and get a decision row
  saying `image (3x): misprint ..., kept as printed`.
- Swete's **editorial asterisk** in the text, tied to a margin or apparatus
  note (Gen 37:1, leaf 102, beside Κατῴκει), is apparatus, not text: leave it
  out, like the margin sigla.
- A question mark has a thin space before it in print (`ἐστιν ;`): write it
  against the word (`ἐστιν;`). Collate joins the OCR's lone `;` to its word,
  so this raises no row.

## Hazards from the pilot

- **Γ read as Τ** and **Εὑ/Ἐν**, **ὁ/ὃ/ὅ**, **ἡ/ᾗ/ἧ**: letters and diacritics OCR
  confuses; the crop decides.
- **Specks read as periods or commas** (vol. III especially): a real point has
  the weight of the surrounding ink; a speck is lighter, smaller or off the
  baseline. Log `image: speck, not a period`.
- **Superscript verse numbers** fuse into the next word in OCR (`3καὶ`): not text.
- **Running head merged into the first line** in archive.org's OCR: why the box
  matters; read line 1 from the image.
- **Margin sigla swap sides** between even and odd pages; a `§D` in the margin
  is not the `§` in the text (which you keep).
- **Capitals at book openings** are unaccented and may be larger type; a big
  title (`ΓΕΝΕΣΙΣ`, `ΕΞΟΔΟΣ`) stays outside the box.
- **Hyphenated line breaks**: keep both halves on their lines; check the
  hyphen is printed (not a speck).
- **Daniel**: Old Greek on even leaves (book `dan`), Theodotion on the facing
  odd leaves. Transcribe the Old Greek only; Theodotion is never transcribed
  (data/AGENTS.md rule 6, #221). The same for Susanna and Bel.
- **Handwritten notes** (ink or pencil: Hebrew, English, Greek glosses,
  underlines, carets, brackets; Esther in volume 2) are not text. Read the
  printed letters under and around them from a zoomed crop (6-8x), and `flag`
  as ambiguous any printed letter or mark a note hides. A hand-drawn caret
  or slash is not punctuation.
- **Indented paragraph lines** are easy to miss: collate NOTEs flag them.
- **Swete's versification** differs from the common one in places: look at every
  margin for parenthesized numbers (Gen 2:25, 5:32 so far).
- **Breathings on small letters** (εὗρεν, ηὑρίσκετο, Εὕαν's υ) are not all in
  the mandatory checks; when unsure, `zoom` the line and log it with `flag`.
- **Broken type**: a letter can print as dots (`γεννῆσα:` for `γεννῆσαι`,
  Gen 5:7). Read the word, and settle it as `ambiguous: ...`. **Every**
  malformed glyph (broken, partly missing, filled in or doubled type) gets an
  `ambiguous: broken type ...` row, by `flag` if no row covers it, **even when
  both OCRs and you agree** on the word (Gen leaf 126 line 6 ἀπήγγειλεν had
  none): agreement says nothing about what the damaged letter was.
- **Hollow-ring points** from worn type (often in Genesis 21–27): a period or
  ano teleia prints as a small open ring. Its height decides: on the baseline a
  period, raised an ano teleia. Log `ambiguous: period prints as a small hollow
  ring (worn type); read period`.
- **Indent NOTEs** judge a line by its first Greek word against the page's
  usual left edge; a line both OCRs started late (they lost its first word) or
  that starts with a superscript verse number is not judged, and `{S}` lines
  are not required to look indented. A NOTE is a hint; the image decides.

## Classes collate settles by itself

R0 OCR lost the word (and the other OCR agrees with you) · R1 verse superscript
fused into the word · R2 ano teleia read as `" : '` · R3 junk appended (accent
row, margin) · R4 brackets dropped · R5 Latin look-alike letters (`Kal`) ·
R6 one OCR agrees with you and the other has different letters · R7 one OCR
agrees with you and the other only lacks diacritics. Everything else is TODO:
both OCRs against you with letters or diacritics differing (DIA), no OCR
reading at all, and the H1–H3 checks.

## Pilot leaves

Genesis leaves 33–37 and Daniel leaves 522 and 524 come from the pilot (stamped
`swete-pilot-1`); their decision files use the pilot's OCR extraction. Do not
run `collate` or `done` on them: collate would add rows that no longer match
and status would then fail them.

## Coordinator

```sh
make gsb/swete/status BOOK=gen       # all of Genesis; exit 1 if any leaf fails
npm run gsb:swete -- status gen 39 60  # a range
make gsb/swete/merge                 # tables, decisions.tsv, provenance.tsv
```

`status` says per leaf `done`, `wip` (file exists, not stamped), `missing` or
`FAIL` with the reasons (Swete's own verse out of sequence across leaves, a
common verse given twice, unbalanced brackets, non-Greek or non-NFC text,
unknown markers, TODO rows on a done leaf, a done leaf whose decision file is
out of date with its page and OCR). A leaf that is not done ends the order
checks: the next leaf starts fresh (no chapter carried over) and gets a
warning that its checks against earlier leaves were skipped because that leaf
is unfinished; they run once it is done. The duplicate checks (a verse given
twice) span the whole book, across missing and unfinished leaves.
Warnings (a common reference that jumps; a Swete verse with no `{=c:v}` that
lands in another chapter than the common verse before it) do not fail a leaf.
`done` also refuses a leaf that gives a common verse another page file
already gives, and names that leaf, and a leaf whose verse order does not
follow from the done leaf before it.
`merge` builds each book's verse table from the done leaves from the book's
first leaf up to the first gap, so a verse or word that crosses into a leaf
another agent did comes out whole once both are done.

## The apparatus (#218)

Swete's notes at the foot of a leaf go in their own file,
`data/sources/swete/apparatus/<book>/vN-LLLL.txt`, after the leaf's page file
has its box. Format, rules and method: `data/sources/swete/README.md`, "The
apparatus"; read it first. Per leaf:

```sh
npm run gsb:swete -- apparatus ocr ruth 571     # band, strips, # collated, cleaned OCR (printed)
npm run gsb:swete -- apparatus collated ruth 571 A   # the margin siglum, where the OCR misread it
# read box preview and every apparatus-strip-NN.png; write the notes from the
# OCR, corrected word by word against the image (zoom X0 Y0 X1 Y1 4 where unsure)
npm run gsb:swete -- apparatus flag ruth 571 3 'εκλαυσᾱ|' 'image (4x): ...'
npm run gsb:swete -- apparatus check ruth 571    # read-only: rows and failures, writes nothing
npm run gsb:swete -- apparatus done ruth 571
npm run gsb:swete -- apparatus rows ruth        # every lemma must match; fix or leave reported
make gsb/swete/apparatus/status BOOK=ruth
```

The coordinator hands the leaves out in batches: `make
gsb/swete/apparatus/batches` (`SIZE=12`) lists every book's leaves by state
and the batches left, one line per batch agent; each agent follows "Batch
agent" below.

## Batch agent (apparatus)

You are given one book and 10-15 of its leaves, e.g. `gen 81-92` or `dan
546,548,550`. You write only those leaves' apparatus files and decision
logs, nothing else. Other agents are doing other batches at the same time.
Work in the repository root; use `gmake` if `make` is GNU make 3.81. The
owner's shell aliases `cp` and `mkdir` to interactive forms (`cp -i`
waits on a prompt you cannot answer): copy with `command cp -f` and make
folders with `/bin/mkdir -p`. The
coordinator gives you **your own scratch folder** (one per agent, e.g.
`<scratchpad>/apparatus-num-283`): every file of yours that is not data
(the clock, notes, drafts) goes there, never in a folder another agent
uses.

**Read first** (in full): `data/AGENTS.md` rules 1, 2, 7 and 21, and
`data/sources/swete/README.md`, "The apparatus" (the file format). Then, once:

```sh
make gsb/swete/doctor                               # every line ok
npm run gsb:swete:fetch -- VOL LEAF LEAF ...        # VOL from leaves.tsv: gen-4kgdms 1, 1chr-job 2, hos-pssol 3
```

**Per leaf, in order.** At the start of each leaf, and once after the last,
record the time in your scratch folder: `echo "LEAF $(date +%s)" >>
SCRATCH/clock.txt` (`echo "end $(date +%s)" ...` after the last). A leaf's
minutes are the difference to the next line, over 60; report those, not
an estimate.

1. `npm run gsb:swete -- apparatus ocr BOOK LEAF`. It creates the file, sets
   the band, cuts `apparatus-strip-NN.png` and prints the **cleaned** OCR
   (accents stripped, Greek Α read as the siglum A, `om`/`pr`/`+`/`|`/`1°`
   fixed, vol. I's misread F and E mapped, the margin siglum dropped). Read
   `apparatus-box.png`: the red box must hold every apparatus line of this
   book and no main text, page number or signature line (`SEPT.`, `N 2`);
   otherwise rerun with `... apparatus ocr BOOK LEAF Y0 Y1 X0 X1` (page
   pixels; the preview is 1000 px wide) and log the change for the leaf as a
   whole: `... apparatus flag BOOK LEAF 0 band 'image: band ...: why'`.
   **Check the `# collated` line** it writes (or says it could not read):
   the margin siglum beside the first apparatus line, as printed (`A`,
   `AF`, `DE`, `ℵAQΓ`; ℵ is read S, R or N). Correct or set it with
   `npm run gsb:swete -- apparatus collated BOOK LEAF SIGLA` (`-` for
   none, as Daniel's `Syr`). **A blank margin is `-`**: no other
   manuscript is present (owner, 2026-12-04). If the notes still cite a
   collated manuscript there, the check refuses `-`: leave the line
   unwritten and report the leaf; the owner decides it (Exod 165 and 168
   and Num 361 were set `AF` so). A siglum the image shows printed but
   that names no manuscript the leaf can have (Lev 220's `Eᵃ`; E has no
   Leviticus) is Swete's misprint only by the owner's decision: report it,
   and once decided write `# misprint REF SIGLUM` under `# collated`
   (README, "Apparatus file format"). It decides two things: whether the cleanup
   reads an OCR `δ`/`Δ` as ℵ (only where the leaf collates ℵ; otherwise A,
   or a bold verse 5), and which sigla the leaf may cite: `apparatus done`
   warns, and `check/data` and `apparatus status` fail, on a siglum outside
   it (B and the text's own manuscript always count: A in Genesis, 87 in
   Daniel). **Never write ℵ where the margin has none**: read the image.
2. Read **every strip** and write the notes below the header, starting from
   the cleaned OCR and correcting every word, siglum and mark against the
   image. The OCR is a starting point only: it misreads sigla and correctors
   (`Bᵃᵇ`, `ℵᶜ·ᵃ`, `Aᵐᵍ`), italic sigla (`𝐷`), `ℵ` and `R`, and versions
   (`Syr` comes out as noise). In Genesis it cannot tell roman D from italic
   𝐷: it prints `⟨D/𝐷⟩` (and `⟨D/𝐷⟩ˢⁱˡ`), which the parser refuses until you
   write the one the image shows. Zoom where unsure:
   `npm run gsb:swete -- zoom BOOK LEAF X0 Y0 X1 Y1 4` (page pixels: `apparatus
   ocr` prints each strip's place on the page). If the box header line is
   already set, `apparatus ocr BOOK LEAF` keeps it; give the four numbers to
   change it.
   - One line per verse entry: Swete's **own** `chapter:verse` (his bold
     number; the chapter from his Roman numeral, `XXXII 1` is `32:1`), even
     where the main text prints a different number in parentheses (rule 7:
     the tools map his numbers to the common ones). `inscr`/`subscr` for
     title notes; a note on several verses at once is `3:91-92`.
   - The margin siglum beside the first line (the manuscripts collated, e.g.
     `A`, `DE`, `Γ`) is not a note: leave it out of the notes (it goes in the
     `# collated` line, step 1). The OCR drops it when it can and says so,
     on odd pages also read with a stroke (`A |` ending the first line);
     check.
   - Greek unaccented, as printed. Sigla as printed: Latin capitals (codex A
     is Latin `A`, never Greek `Α`), `ℵ`, `Γ Δ Θ Λ Π`, numbers (`87`),
     Swete's italic capitals as `𝐷 𝐸` (U+1D437, U+1D438: Grabe's readings in
     Genesis, beside roman `D`); correctors and marks as modifier letters
     (`B*`, `Bᵃᵇ`, `B¹ᵇ`, `ℵᶜ·ᵃ`, `ℵᶜ·ᵃ,ᶜ·ᵇ`, `Aᵐᵍ`, `Dˢⁱˡ`, `Qᵛⁱᵈ`,
     `87ᵛⁱᵈ`). Witnesses printed in parentheses after others stay so:
     `𝐷ˢⁱˡ (Dᵛⁱᵈ)`.
   - Origen's signs (Daniel's 87, Isaiah's Q margin and others) are kept,
     each as its own token where printed: `※`, `÷`, `↙`, `∸`. Where a sign
     marks a span of our text, supply that span as the lemma, so the row is
     `agrees` with the sign as its mark: `{εἰς οἶκον ... σκεύη} ※ εις οικον
     ... σκευη 87`. `ο′` (the Seventy, `κατα τους ο′`) is not one of the
     Three: keep it. A span that runs on past the leaf goes on the leaf where
     the note is printed, its lemma written with a gap (`{καὶ ἐδόξασεν
     αὐτοὺς ... βασιλείᾳ αὐτοῦ}`).
   - A note printed without `]` whose words are our text with a mark
     (`η 2° sup ras Aᵃ`) gets a supplied lemma too: `{ᾗ 2°} η 2° sup ras
     Aᵃ`. Sigla printed after a parenthesized reading belong to the reading
     before it (`πολις ℵ* (-λεις ℵᶜ·ᵇ) Q*`: Q* reads πολις), and the tools
     read it so. A whole note Swete prints in brackets (`[51 om A𝐷E]`, a
     verse his text lacks) is the one exception the parser refuses: write
     it without the outer brackets (`31:51 om A𝐷E`) and flag `'ambiguous:
     format: printed in brackets'`.
   - **Write what Swete prints, in his order and words.** Never reorder,
     reword, drop or add anything (a bracket, a space, a superscript, a
     verse number) to satisfy the parser: if `apparatus done` refuses the
     print, or `rows` reads it wrongly, keep the print and flag it
     `'ambiguous: format: ...'`. The parser reads: sigla anywhere in a
     lemma (`Μοολει Bᵃᵇ (Μοολι AF)]`, `λιβα BAᵃ (sup ras)]`, `Ιορδανην (Bᵃ
     ᵐᵍ)]`); superscripts as printed, with their parentheses and spaces
     (`Bᵃ⁽ᵛⁱᵈ⁾ᵇ`, `F¹⁽ᵐᵍ⁾`, `Bᵃᵇ ᵐᵍ`, `B*⁽ᵛⁱᵈ⁾ ᵇ?`; the first hand and a
     corrector, or two doubtful correctors `A¹?ᵃ?`, are two witnesses).
     **Spacing in a superscript: keep what is printed.** Swete sets
     `Bᵃ ᵛⁱᵈ`, `F¹ ᵐᵍ`, `Bᵃᵇ ᵐᵍ ⁱⁿᶠ` with a space in some places and
     `Bᵃᵛⁱᵈ`, `F¹ᵐᵍ` close in others, and the next siglum spaced or close
     (`ᵐᵍ ⁱⁿᶠAF`); zoom 4x and write it as printed, never flattened or
     spaced to match another note: the parser reads both. It also reads
     Swete's brackets inside a note (`ευλ[ογησεν] D`, `[sic]`, `ανοισει[.]`);
     a gap `...` with or without spaces, in a lemma or after `om`; `2°`
     after any word of a lemma (`υδατος 2°...εποιησεν]`); `(bis)`, `(ter)`
     and a witness's own place (`πηχεων B?A (bis) F (2°)`); a verse number
     inside a reading (`+ (26) και ...`); ` | ` inside parentheses; a quoted
     remark (`"adest litura ..." in B`); a word with its place before `om`
     and no `]` (`εως 3° om E`); remarks with their own sigla (`(om B*A)`,
     `(hab Aᵃ)`, `(adscr ... 𝐷ᵃ)`, `(hab F .αι)`); `post`/`usque` naming a
     word (`συ post ενποιη A`, `hiat F ... usque Ισραηλ 2°`); `ουτε 1°, 2°,
     3°]`; `(item 42, 45)`, `(bis: item 11 bis)`; `πληθῡ|θεντων (2°) B*]`;
     `Ισαακ, Ιακωβ]`; `κακ... αυτους 1°]`; `......`; `[Χ]οδολλα[γομορ]`;
     `adnot σχολ. ...` (kind `remark`); `ℵᶜᵉʳᵗᵉ *`; the same verse on two
     entry lines. Since wave 3 (tooling round 4) also, written as printed
     with no space added or closed up: a superscript set close to the next
     siglum (`Bᵃᵇ ᵐᵍAF`, `Bᵃᵇ ⁽ᵛⁱᵈ⁾AF`); a siglum close after dots
     (`αυγ..Bᵃ`, `ε...F`); a word then `pr`/`+` with no `]` (`ταυτα pr και
     Aᵇ`); `bis` in a lemma (`Λεβνα bis]`); a two-point gap (`Βαλα
     ..Ερωμωθ]`); a quoted remark in straight or curly quotes; a
     parenthesized remark among sigla (`Bᵃᵇ (sup ras) AF`: Bᵃᵇ's; `B?A
     (βασιλιω̄) F`: F's); `(Λεμνα F)` or `(om F* hab F¹ ᵐᵍ)` inside an
     addition; `(om ... A* hab Aᵃᵐᵍ)`; `bis scr`, `aliq deesse ind` (kind
     `remark`); a point only (`αυτου· εκει AF`, kind `punctuation`); `καᶿα`;
     Swete's `[` misprinted for `]`; `om οτι 1° DE : 2°, 𝐷E`; `[τη ημε]ρα`;
     a spaced line-end stroke inside a reading (`ους | κατεκληρ.`); a
     supplied lemma with `2°` after a gap (`{... ἀρκέσει αὐτοῖς 2°}`). Since
     wave 4 (tooling round 5) also: `adscr α′ Bᵃ ᵐᵍ` (a number written
     beside, not the Three); `corr Bᵃᵇ`; `(hab ... et sine αυτω AF)`; `(om
     εφ B*)` inside a lemma; `(hab ... σου AF)` with a word added; letters
     over an erasure that end our first word (`οδωκεν κ̅ς̅ την sup ras`);
     `[φαγω εως του]` inside a reading; `cod ℵ supersunt ...` (kind
     `remark`); Swete's doubled `]` and a stroke misprinted for `]` before
     Latin (`Ναυη | inter ...`), written as printed; `(deest interpunct in
     B)` and a point after a whole word (`αρχων. ει και AF`); a supplied
     lemma of two words apart with its comma (`{μνησθῆτε, ποιήσητε}`);
     `(π..F)`; a stroke inside a reading after a supplied lemma; a raised
     `⁽ᵐᵍ⁾` that closes an outer `(hab ...`; `item 14`, `(ita 9, 17)`,
     `(item 5, 6, 7, 8)`; `Αλουα.. Θεκουμ]`; a lemma with two gaps. Since
     wave 5 (tooling round 6) also: `(sed 𝐷 ατεκνωθω)`; `αυτου.AF`;
     `AF|εναντιον]`; `A et (om ...) F`; `non inst η χ. Bᵇ`; an unclosed
     `(` before ` | `; `Bᵃ ᵛⁱᵈ⁾ᵇA`; `Ισραηλειτιδος 2°, Ισραηλειτης]`;
     `{αἰῶνα ... μαρτυρίου 2°}`; `(hab Bᵃᵇ ᵐᵍ ⁱⁿᶠF και ... A)`;
     `[συναγαγειν ?]`; `.α—|ηλ (1°) .α.|λιηλ (2°) F`; `Fᵐᵍ [Μανθαναειν F¹
     ᵐᵍ]`; `om ετι 1° E] om ...`; `εβδ.τουτου sup ras`; `ου π̅ρ̅ς̅ sup
     ras`; `pr vv 21—22 F`, `23:24,25 transp ...` and a verse our text
     lacks (status `verse`). Since wave 7 (tooling round 8) also: two
     hands apart in one superscript (`ℵ¹ ᶜ·ᵃ`, `B¹ ? ᵃ?`, `ℵᶜ·ᵃ ᵉᵗ ᶜ·ᶜ`,
     `ℵᶜ·ᵃ, ᶜ·ᵇ ᵐᵍ ⁱⁿᶠ`); an addition with no siglum before another note
     (`unattributed`); `hiat C`, `de C non liq`, `periit in C`, `in C
     superest ...`, `cett desunt in U usque XX 14`, `evan in C` (C's remark
     alone); Roman numerals and verses after `usque`/`ad`/`cf.`/`post`;
     `Cod Sin-Petr`; `sed`, `postea`, `mox`, `dein` remarks and
     statements; letter corrections (`(om ω ℵ¹)`, `(Σ A¹)`, `pr ras 1 lit
     A`); `οι ο′ Qᵐᵍ`; accents printed on a reading (`οὗ Bᵇ`); `Καδω̄`;
     `εστ͵`, `πεντ·]`; `— Stich` after the last note; `]` misprinted for
     `)` at a note's end; a stray `)`; a nested group. `apparatus done`
     now refuses a siglum outside `# collated`, as `check/data` does.
     None of these needs a flag any more. Still
     flag, as before: a lemma printed with no `1°`/`2°` whose word stands
     twice in the verse (`Κυριω] pr τω` where the verse has τῷ κυρίῳ too)
     stays `ambiguous` in `rows`; the tools never pick the place (the owner
     is deciding whether to infer it).
   - **A note printed across two leaves**: write it whole on the leaf
     where it begins (on its verse line there) and leave it out of the
     next leaf's file. On the next leaf, log what that leaf prints of it,
     verbatim as you wrote it on the first leaf (no `...` for words that
     are there), with LINE 0: `apparatus flag josh 491 0 'λαμ per ras
     Bᵇ)...Βαθαρωθ] Σαβεε· ... Βαι|θαλβαθ A' 'continued: the head of this
     leaf ends the 19:2-6 note begun on leaf 490'`. The OCR measure counts
     that text with the leaf that prints it. If the two leaves are in
     different batches, the agent with the first leaf writes the note and
     the agent with the next logs the `continued:` row once the first is
     written (say so in your report if it is not yet). Refs: one note on verses apart is
     `2:22,24`; a range across chapters `1:29-2:3`; a numeral sign `′`
     matches the page files' `ʹ`.
   - Where Swete prints a reading with no lemma (`Νοομμειν A`), supply the
     lemma in braces from our verse text, `{Νωεμείν} Νοομμειν A`, only where
     one word or span of the verse is plainly meant (owner, 2026-12-03);
     check the verse in `data/sources/swete/pages/BOOK/`. Otherwise leave
     the note without one. Where the choice of span is not obvious, log it
     with the basis `'supplied: ...'` (why that span):
     `apparatus flag BOOK LEAF LINE '{μνησθῆτε, ποιήσητε}' 'supplied: F
     spells the two words apart'`.
3. **Rule 21: Greek manuscripts only.** Leave out of the file every
   citation of a version (`Syr`, `Syr-hex`, `Lat`, `Arm`, `Aeth`, `Boh`,
   `Sah`, ...) and of the Three (`α′`, `σ′`, `θ′`, `οἱ γ′`, `οἱ λ′`, `οἱ π′`,
   `Aq`, `Sym`, `Th`), with the words they read. Keep what a Greek
   manuscript reads in the same note (`προς 87 Syr` is `προς 87`); drop a
   note that is wholly such a citation. Drop too every remark that cites
   the Hebrew (`Hebr`, `Heb.`), even one that describes Greek manuscripts
   (owner, 2026-12-03, #218: `9:1-8 ordinem Hebr seq AF` at Josh 9:1-8 is
   dropped). Log every drop with its printed
   text: `npm run gsb:swete -- apparatus flag BOOK LEAF LINE 'σ′ ο ταραξας'
   'dropped: Symmachus (rule 21)'` (LINE is the file's line of that verse, or
   0 when none of its notes is left; put the verse in the TEXT: `'4:15 σ′
   ...'`). A judgment beside a drop (a reading you kept next to a dropped
   one) goes in that drop's basis. A Greek manuscript's margin (`Qᵐᵍ`) is
   Greek: keep its readings unless they are attributed to the Three. `apparatus done` refuses a
   capitalized Latin abbreviation or a siglum of the Three left in a note
   (α′ σ′ θ′ alone, before or after a reading; γ′ λ′ π′ after οἱ). A
   numeral inside a reading (`hab ιʹ χρυσω̄`) is a word and passes, and so
   does any after `adscr` (`adscr α′ Bᵃ ᵐᵍ`, the commandments' numbers);
   a numeral α′ σ′ θ′ that ends another reading is refused: flag it
   `'ambiguous: format: ...'`.
4. **Uncertain or unusual readings** (flag last, after steps 5 and 6 have
   settled the lines: LINE counts the file's verse lines; to change a
   logged row, `apparatus flag --replace BOOK LEAF LINE 'TEXT' 'new basis'`,
   to withdraw it, `apparatus unflag BOOK LEAF LINE 'TEXT'`, then run `done`
   again):
   write your best reading and log it:
   `... apparatus flag BOOK LEAF LINE 'TEXT' 'ambiguous: faint; ε or ο'`,
   or `'image (4x): ...'` for a reading you settled on a zoom (TEXT must
   appear on that line). Something the format cannot say (a Latin remark
   the parser splits wrongly, a note it gives the wrong rows): keep it as
   printed, flag it `'ambiguous: format: ...'` and say so in your report. Never guess silently and never consult another
   text of the Septuagint, a Hebrew or Latin text, or a translation.
5. `npm run gsb:swete -- apparatus done BOOK LEAF` until it stamps the leaf.
   **To test a leaf that will not stamp, or to see what rows a note gives,
   run `npm run gsb:swete -- apparatus check BOOK LEAF`.** It is the way to
   test a leaf: read-only, it parses every note it can, prints the leaf's
   rows (stamped or not) and each note it cannot read with the reason, and
   writes nothing. **Never edit the print to test** (not even for a moment,
   to see the other rows): the file says what Swete prints, and a note the
   parser refuses is kept as printed and flagged `'ambiguous: format:
   ...'`.
6. `npm run gsb:swete -- apparatus rows BOOK`. Every `unmatched` or
   `ambiguous` note of your leaves: re-read the lemma against the image (a
   misread lemma, a missing `1°`/`2°`, a supplied lemma in the wrong form).
   Leave it reported only when the print itself gives no single span, and
   list it in your report. (`rows` rewrites the generated `NN-<id>.tsv`;
   other agents may too: that is fine, the coordinator rebuilds it.)

**Before you report** (you do not commit; the coordinator does):

```sh
make gsb/swete/apparatus/status BOOK=BOOK   # your leaves done, none FAIL; the OCR rate
make check/data                              # every apparatus file parses and fits its schema
```

**Report**: per leaf, the minutes it took (from your `clock.txt`), its notes, and the OCR rate
`apparatus status` prints for the leaf (raw and after cleanup; what rule 21
dropped counts as read, from the `dropped:` rows); every drop under rule 21;
every `ambiguous` flag; every lemma left unmatched; any OCR misreading the
cleanup should learn (a token and what it stood for, seen more than once);
anything the format could not say.

Hazards: a thin stroke against a word (`πληρης|`) is printed, not a
separator; `(item 2)`, `(bis)`, `1°` and `2°` decide where a note applies;
the OCR reads `ℵ` as `δ`, `Σ` or `O` (in vol. I's Num 5:26-7:20 as `δ`, `Ν`, `Δ`, `Ξ`, `δε`: mapped where it can be, check each), bold verse numbers glued to the
next word or misread (`138` for 13, `80` for 30: the cleanup fixes most,
check each), `𝐷ˢⁱˡ` as `7)5}`, `F` as `E`/`K`/`Ι'` (mapped where the leaf
collates F and not E, so check any left), `Γ` as `Τ'`,
`Qᵐᵍ` as `Ου`/`OE`, `R` as `Ρ`, `Syr` as noise (`ϑγυ7η`, mapped to `Syr`
where recognized); and it splits or joins notes wrongly at line ends. About 2-5 minutes and 5-10 image reads per
leaf (the test leaves, #218).

## Standing audit (one done leaf in twenty)

The coordinator audits one done leaf in twenty, picked at random
(`ls data/sources/swete/pages/gen/*.txt | sort -R | head -1`), never chosen by
the agent that transcribed it. Two independent measures, each by a **fresh
agent that gets only a packet folder**: no repository path, no page file, no
decisions log, no other context. The tools put the packet outside the
repository. The agent ends its reply with the SHA-256 of what it wrote; give
that line's hash to `compare` or `score`, which refuse a file that does not
match it and then seal the file (hash recorded, file made read-only). So
nobody, the coordinator included, can bring a reading into line with the page
file between the agent writing it and the comparison, or after.

1. **Blind reading** (accuracy of the page file):

   ```sh
   npm run gsb:swete -- audit blind gen 60       # prints the packet folder
   # fresh agent, brief exactly: "Follow <folder>/README.txt."
   npm run gsb:swete -- audit compare gen 60 <folder> <sha256 the agent reported>
   ```

   `compare` prints the hash, the time between packet and reading, and every
   place the reading differs from the page file. Zoom each place: a page error
   is fixed with `collate`/`decide` as usual; a reader error needs nothing.
   Agreement alone does not show independence (a clean page can be read
   without a single difference, as Exod leaf 201 was); the agent's tool log
   does. For a subagent, list the files its tool calls opened (its
   transcript): only the packet's README, strips and its own output may
   appear. Any other path voids the audit: say so and redo with a new packet.
   A subagent reads a page in about a minute, so the time says nothing.
2. **Seeded errors** (sensitivity of checking):

   ```sh
   npm run gsb:swete -- audit seed gen 60 15     # 15 known errors in a copy
   # fresh agent: "Follow <folder>/README.txt."
   npm run gsb:swete -- audit score gen 60 <folder> <sha256 the agent reported>
   ```

   The key stays in `~/.cache/gsb-swete/audit/keys/`, never in the packet.
   `score` gives the detection rate and lists the seeded errors missed (the
   kinds of mark checkers miss) and findings that were not seeded (check them:
   they may be real page errors). A checker may name a word without the
   punctuation next to it; `score` counts that as found.
3. `npm run gsb:swete -- audit lint gen 60` lists decision rows whose basis does
   not name the change they record; re-zoom and decide each again.

Post per audited leaf in the audit issue: book and leaf, words, the reading's
hash and differences (page errors found), the tool-log check, the seeded
detection rate and what was missed, and the lint rows. All readers so far are the same model family;
shared blind spots show up only in a human or different-model pass, which the
owner decides on.
