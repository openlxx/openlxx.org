# Holmes–Parsons, *Vetus Testamentum Graecum cum variis lectionibus* — our transcription of its notes

Robert Holmes and James Parsons, *Vetus Testamentum Graecum cum variis
lectionibus* (Oxford: Clarendon Press, 1798–1827), 5 folio volumes. Its text
is a reprint of the Sixtine edition (1587); its notes collate about 300
Greek manuscripts (numbered: Roman numerals for the uncials, II = B, III =
A, X, XI; Arabic for the minuscules), the Greek Fathers, the printed
editions and the versions. This directory holds our own transcription of the
Greek manuscripts' and Greek Fathers' readings, matched to our text (#220,
part of #217). No digital text of the edition is used: archive.org's OCR
layers are not read, and no other digital Septuagint text is consulted.

Status: Ruth (the pilot), 1–4 Kingdoms, Judges, Lamentations, Song of Songs,
Baruch, the Epistle of Jeremiah, 3 Maccabees, Tobit, Ecclesiastes, Wisdom,
Esther, Judith, 1 Esdras, 2 Maccabees, Proverbs, 2 Esdras, Sirach, Job, 2 Chronicles, 1 Maccabees, 1 Chronicles, Leviticus, the Twelve Prophets, Ezekiel, Joshua, Isaiah, Jeremiah, Numbers, Exodus, Deuteronomy, Genesis and Psalms (#220): every book of the edition but Theodotion's Daniel. The owner ruled on
2026-12-07 to go on with 1–4 Kingdoms only, for the Lucianic manuscripts
(19, 82, 93, 108, 127) that #222's rule 4 needs; the Prophets wait.
The pilot's other questions for the owner (copy B, the printed editions,
Theophylact, the Sixtine-only notes) are still open; Kingdoms keeps the
pilot's choices. Judges followed for #222 (rule 4 in Judges, whose B text is
revised throughout), with Judges' own Lucianic manuscripts, 54, 59, 75 and 82.
Lamentations (vol. IV) is the first of the books after Kingdoms and Judges
(owner, 2026-12-12: all of them, shortest first); Song of Songs (vol. III),
Baruch with the Epistle of Jeremiah, and 3 Maccabees (vol. V) followed, then
Tobit and Wisdom (vol. V) and Ecclesiastes (vol. III), then Esther (vol. III)
and Judith (vol. V), then 1 Esdras and 2 Maccabees (vol. V) and Proverbs (vol. III), then 2 Esdras
(vol. III's Ezra and Nehemiah) and Sirach with its prologue (vol. V), then Job (vol. III),
2 Chronicles (vol. II), 1 Maccabees (vol. V), 1 Chronicles (vol. II),
Leviticus (vol. I), the Twelve Prophets and Ezekiel (vol. IV), Joshua (vol. II), Isaiah and Jeremiah (vol. IV), Numbers, Exodus, Deuteronomy and Genesis (vol. I), and last Psalms (vol. III).

## Files

| File | What |
|---|---|
| `notes/<book>/v<vol>-<leaf>.tsv` | One leaf's notes as we read them (the source of truth), written by hand from the scan. Format below. |
| `NN-<id>.tsv` | Generated (`npm run gsb:holmes-parsons -- rows ruth`): one row per witness of each reading, in the Swete apparatus's row format (`data/sources/swete/README.md`, "Rows"), loaded into `gsb.sqlite` as `witness_readings` with source `holmes-parsons`. |
| `interpreters.tsv` | The readings the edition's own appendix credits to an interpreter, written by hand; their rows are flagged. See "Readings credited to an interpreter" below. |

## Scans and why they are public domain

| Copy | archive.org identifier | What |
|---|---|---|
| A (cited) | `bim_eighteenth-century_vetus-testamentum-graecu_1818_2` | Vol. II (1818, Joshua – 2 Chronicles), the Internet Archive's own microfilm scan, 800 ppi, 950 leaves. Joshua is leaves 7–140 (preface 7–9, text and notes 13–134, appendix 135–140). Ruth is leaves 277–295 (preface 277–278, text and notes 279–292, appendix 295). 1 Chronicles is leaves 775–861 (preface to both books of Chronicles 775, text and notes 777–860, appendix and the corrigenda to 4 Kingdoms 861). 2 Chronicles is leaves 863–945 (text and notes 865–943, appendix 945; its preface is 1 Chronicles'), and the vol. II *Addenda et emendanda* are leaves 946–950. |
| B (read) | `VetusTestamentumGraecumCumVariisLecVol101Genesis` | All five volumes, cut into one PDF per book (`Vetus_Testamentum_Graecum_cum_variis_lec-vol2-04-Ruth.pdf`, 24 pages), 600 ppi bitonal. Its PDF metadata says "Google Books PDF Converter"; every page carries "Digitized by Google". It repeats two pages (12–13 again as 14–15) and lacks the last page of Ruth (leaf 292 of A). |
| A (cited), vol. IV | `bim_eighteenth-century_vetus-testamentum-graecu_1827_4` | Vol. IV (1827, the Prophets), the Internet Archive's microfilm, 800 ppi, 654 leaves. Isaiah is leaves 3–145 (preface 3–5, text and notes 9–129, appendices 131–145). Jeremiah is leaves 147–296 (half-title 147, preface 149–150, text and notes 151–286, appendix 287–296). Lamentations is leaves 299–313 (preface 299, text and notes 301–313). Ezekiel is leaves 314–447 (half-title 314, preface 317, text and notes 319–438, appendix 439–447). The Twelve Prophets are leaves 533–654 (half-titles 533 and 535, preface 537–538, text and notes 539–650, appendix 651–654); the film shot leaves 622–623 twice, as 624–625. |
| A (cited), vol. III | `bim_eighteenth-century_vetus-testamentum-graecu_1823_3` | Vol. III (1823, Esdras – Song of Songs), the Internet Archive's microfilm, 494 leaves. 2 Esdras is leaves 15–82, printed as two books (Ezra: preface 17, text and notes 19–43; Nehemiah: preface 47, text and notes 49–82), with an appendix to Ezra 2 on leaf 117; Job is leaves 119–194 (preface 119–121, text and notes 125–189, appendix 190–194); Psalms is leaves 195–404 (text and notes 195–396, with leaves 358–359 a second shot of 356–357, appendix 397–404; the film lacks its preface, read on copy B); Esther is leaves 85–116 (preface 85–86, text and notes 87–116; the microfilm lacks the two pages between leaves 95 and 96, see Esther); Proverbs is leaves 405–456 (preface 407–408, text and notes 409–454, appendix 455–456); Ecclesiastes is leaves 458–481 (preface 460, text and notes 462–478, appendix 480–481); Song of Songs is leaves 482–494 (preface 483, text and notes 485–492, appendix 493–494). The image file `n<N>.jpg` is leaf N+1. |
| A (cited), vol. V | `bim_eighteenth-century_vetus-testamentum-graecu_1827_5` | Vol. V (1827, the Apocrypha), the Internet Archive's microfilm, 364 leaves. 1 Esdras is leaves 3–43 (preface 5, text and notes 7–43), Tobit is leaves 45–68 (preface 47, text and notes 49–68), Judith 69–105 (preface 71, text and notes 73–105), Baruch 111–119, the Epistle of Jeremiah 120–124, Wisdom 143–166 (preface 145, text and notes 147–166), Sirach 167–231 (preface 169, prologue 171, text and notes 172–231), 1 Maccabees 235–297 (preface to 1–3 Maccabees 237, text and notes 239–297), 2 Maccabees 299–340 (text and notes 301–340; the preface to 1–3 Maccabees stands before 1 Maccabees), 3 Maccabees 343–359, and the vol. III–V *Addenda et emendanda* 360–364. |
| A (cited), vol. I | `bim_eighteenth-century_vetus-testamentum-graecu_1798_1` | Vol. I (1798, the Pentateuch), the Internet Archive's microfilm, 838 leaves; its title page reads *Tomus primus*, 1798. Genesis is leaves 58–239 (half-title and preface 58–59, text and notes 63–231, appendix 233–239). Exodus is leaves 241–399 (half-title 241, preface 243–244, text and notes 245–396, appendix 397–399). Leviticus is leaves 401–518 (half-title 401, preface 403–404, text and notes 405–516, appendix 517–518). Numbers is leaves 519–672 (half-title 519, preface 521–522, text and notes 523–669, appendix 671–672). Deuteronomy is leaves 673–826 (half-title 673, preface 675–676, text and notes 677–824, appendix 825–826), and the vol. I *Addenda et emendanda* end the volume (Genesis on leaves 827–832, Exodus on 833–834, Leviticus on leaf 834, Numbers on 834–836, Deuteronomy on 836–837). The image file `n<N>.jpg` is leaf N+1. |
| C (not used) | `1818-oxford-septuagint-edited-by-holmes-and-parsons-volume-2` (and `-volume-1`, `-3`, `-4-5`) | Another upload of the set (vol. III's identifier is `1823-oxford-septuagint-edited-by-holmes-and-parsons-volume-3`). Also a Google scan; its Esther pages show the same blots as copy B's, so it is no second witness to the print. |

Every note is cited by **copy A's leaf** (the archive.org leafNum, 1-based;
its image is `https://archive.org/download/<id>/page/n<leaf-1>.jpg`). The
notes were read from copy B where it has the page (sharper: bitonal, no
microfilm grey), with A opened where B is blotted (3:18 on leaf 289, 3:15
on leaf 288; A agreed); leaf 292 is read from A alone. Copy
B's page for leaf L is page L-274 for leaves 279–287 and L-272 for 288–291.

Rights, as found on 2026-12-07 (rule 1):

- archive.org (<https://archive.org/metadata/bim_eighteenth-century_vetus-testamentum-graecu_1818_2>,
  `.../VetusTestamentumGraecumCumVariisLecVol101Genesis` and
  `.../1818-oxford-septuagint-edited-by-holmes-and-parsons-volume-2`): none
  of the three records has a `rights`, `licenseurl` or
  `possible-copyright-status` field, so there is no statement to quote. The
  basis is the date:

  > title: Vetus testamentum graecum cum variis lectionibus. Editit Robertus Holmes. 1818: Vol 2
  >
  > date: 1818

  > title: The Oxford Greek Septuagint – with critical readings — Volume 2 of 5
  >
  > date: 1818
  >
  > publisher: Oxonii : Typographeo Clarendoniana

  The volumes appeared 1798–1827; Holmes died in 1805 and Parsons in 1847.
  The work is in the public domain in the United States by date and
  everywhere by the authors' deaths. A scan is a mechanical reproduction and
  adds no copyright.
- Copy B is a Google Books scan. Google's full Google Books PDFs begin with
  usage guidelines that *ask* for non-commercial use and for the watermark
  to be kept; this upload does not carry that page, and those guidelines
  are requests about Google's files, not a copyright or license on the
  1818 book. We publish no image or text of Google's: only our own reading
  of the notes, cited by copy A's leaves. **For the owner:** if even
  reading from a Google scan is unwanted, copy A alone serves: leaf 292
  was read from it at about the same speed and with about as few doubtful
  letters as copy B's pages (one leaf only; it needs a contrast boost and
  one more crop for its dark frame).
- Not checked: HathiTrust (its catalog refused automated requests, HTTP
  403) and Google Books itself (its API was over quota). Neither is needed
  while archive.org has the volumes.
- Vol. IV, as found on 2026-12-12: archive.org's record
  <https://archive.org/metadata/bim_eighteenth-century_vetus-testamentum-graecu_1827_4>
  has no `rights`, `licenseurl` or `possible-copyright-status` field, so
  there is no statement to quote. The basis is the date:

  > title: Vetus testamentum graecum cum variis lectionibus. Editit Robertus Holmes.  1827: Vol 4
  >
  > date: 1827

  Vol. IV appeared in 1827; Holmes died in 1805 and Parsons in 1847. It is in
  the public domain in the United States by date and everywhere by the
  authors' deaths; the microfilm scan is a mechanical reproduction and adds no
  copyright. Copy B is the same Google Books upload as before
  (`VetusTestamentumGraecumCumVariisLecVol101Genesis`, whose record has no
  rights field either); the note on it under "Scans" applies unchanged.

- Vols. III and V, as found on 2026-12-21: archive.org's records
  <https://archive.org/metadata/bim_eighteenth-century_vetus-testamentum-graecu_1823_3>
  and <https://archive.org/metadata/bim_eighteenth-century_vetus-testamentum-graecu_1827_5>
  have no `rights`, `licenseurl` or `possible-copyright-status` field, so
  there is no statement to quote. The basis is the date:

  > title: Vetus testamentum graecum cum variis lectionibus. Editit Robertus Holmes.  1823: Vol 3
  >
  > date: 1823

  > title: Vetus testamentum graecum cum variis lectionibus. Editit Robertus Holmes.  1827: Vol 5
  >
  > date: 1827

  As with vol. IV: public domain in the United States by date and everywhere
  by the authors' deaths (Holmes 1805, Parsons 1847); the microfilm adds no
  copyright, and copy B is the same Google Books upload.

Downloads go in `~/.cache/gsb-holmes-parsons/<identifier>/` (outside the
repo; the OCR models used for the measurement in
`~/.cache/gsb-holmes-parsons/tessdata/`), never in git.

## What is taken, and what is left out

Taken: every reading of a **Greek manuscript** (its H-P number as printed:
`II`, `III`, `X`, `XI`, `15` ... `241`) and of a **Greek Father or
catena** (`Cat. Nic.`, the Catena Nicephori; `Theodoret.`; the list is
`GREEK_FATHERS` in `src/gsb/holmes-parsons.ts`).

Left out (rule 21, #217), and refused by the tooling, which takes only an
H-P number or a listed Greek Father:

- the versions: Latin (`Ambr.`, `Aug.`, `Auct. op. imperf. in Matth.` and
  every Latin Father), Armenian (`Arm. 1.`, `Arm. Ed.`), Georgian
  (`Georg.`), Slavonic (`Slav.`, `Slav. Ostrog.`, `Slav. Mosq.`), Coptic,
  Arabic, Ethiopic, Syriac;
- every reading of Aquila, Symmachus or Theodotion (`α′`, `σ′`, `θ′`, `οἱ
  γ′`, `Aq.`, `Sym.`, `Theod.`), in the notes, the margins and the
  appendix (owner, #217: the Three appear nowhere);
- the printed editions `Compl.` (Complutensian), `Ald.` (Aldine) and
  `Alex.` (Grabe's edition of A): editions, not manuscripts (A itself is
  III, and Swete gives it). **For the owner:** say if they are wanted.
- Holmes–Parsons' appendices of each book (Ruth: leaf 295), which give the
  Hexaplaric margins of X and others: readings of the Three and remarks on
  the Hebrew. A margin reading credited to no one is a manuscript's own and
  would be kept (as Swete Q6), but Ruth's appendix has none: its notes are
  α′ and σ′ in the margins of X and 108, and remarks on the Armenian and
  Georgian.

Editorial Latin is read and used, not transcribed as a reading: `∧` (om.),
`+` (adds), `præmitt.` (adds before), `Tr.` (transposes), `sic`, `sic
infra`/`postea`/`constanter` (the manuscript reads so here and later), `in
marg.`, `manus rec.`, `pro lit. erasa` and the like go in `marks`.

## Notes file format

```text
# bim_eighteenth-century_vetus-testamentum-graecu_1818_2 leaf 0279 (Ruth 1:1-5; Google copy page 5)
# done 2026-12-07 hp-pilot-1
ref	lemma	op	reading	witnesses	marks
1:1	Καὶ ἐγένετο 1°	+	εν ταις ημεραις	209, 241
1:1	Βηθλεὲμ		Βαιθλεεμ	II	sic postea
1:1	Ἰούδα	pr	της	II, X, XI, 15, Cat. Nic.
1:1	τοῦ παροικῆσαι	om	του	18, 70, 128
```

- `#` lines: the scan and leaf, then `# done <date> <method>` when the leaf
  is finished.
- `ref`: the verse as Holmes–Parsons numbers it (`c:v`, the Sixtine
  numbering; in Ruth it is ours but for its 3:1, which begins with the last
  words of our 2:23).
- `lemma`: the printed lemma before `]`, accents as printed; `1°`, `2°` as
  printed (a separate token); a printed gap (`ἀπὸ τοῦ ἀνδρὸς—υἱῶν`) as ` — `
  with spaces. `ult.` is written as the last occurrence (`αὐτῇ 3°`), and a
  note on a word printed `bis` or `ter` as one line per place (`σε 1°`, `σε
  2°`, `σε 3°`), the Latin kept in `marks`.
- `op`: `om` (`∧`: the witnesses leave out `reading`, which names the words
  left out: the lemma, or the part of it printed after `∧`), `+` (adds
  `reading` after the lemma), `pr` (adds `reading` before it: `præmitt.`,
  or a reading that is the lemma with words in front, `της Ιουδα` for
  `Ἰούδα`), or empty (the witnesses read `reading` instead of the lemma).
  `Tr.` (transposed) is an empty op with the words in their order.
- `reading`: the Greek as printed, with the old ligatures written out (ȣ
  ου, ϛ στ, ϗ και; the ligatures of the italic Greek in letters); a lost
  letter as `.`.
- `witnesses`: the Greek manuscripts and Fathers that have the reading
  here, comma-separated and in number order. One in parentheses with `sic
  infra`, `sic postea`, `sic alibi` or `sic in com. seq.` reads so *here
  and* further on, so it is a witness on the same line as the others, with
  the print quoted in `marks` (#423): `55, (57. sic infra.) 77` is 55, 57
  and 77, marked `printed 55, (57. sic infra.) 77`, and `Χελλαιων (sic
  infra, X, XI, 15 ...) 131` is X, XI, 15 and the rest with 131. The
  versions and editions in such a list stay out. A parenthesized
  manuscript with a remark on its reading here only (`(56. ex emend.)`,
  `(primo: habet m. rec. 16.)`, `(63. ut videtur)`) is a witness on a line
  of its own, with the remark in `marks`.
- `marks`: the editorial Latin that goes with it, as printed, and
  `ambiguous: <why>` where the print is doubtful.
- A Greek Father not yet in `GREEK_FATHERS` is added there, never left as
  an unchecked witness.

A note's readings are consecutive lines with the same `ref` and `lemma`;
the rows give them one `line` (the verse's place on the leaf) and `note`
(the lemma's place in the verse).

## Rows and matching

`npm run gsb:holmes-parsons -- rows BOOK` matches each lemma to our words
of the verse (`data/greek/`) as Swete's apparatus rows are matched
(`matchLemma`: accents, breathings and punctuation ignored; `1°`, `2°`,
gaps). Holmes–Parsons prints the **Sixtine** text, not Swete's, so where
the lemma is not our text it is matched by spelling: as many of our words
in a row, each within a letter in three of the lemma's (ει as ι; a word
under six letters keeps its first letter), at one place only; with a gap,
its first part at one place and its last part next after it. Where
Holmes–Parsons divides the verses otherwise, a lemma found as printed near
the end of the verse before (within its last 8 words) or the start of the
verse after stands there (Ruth's 3:1 `ἐκάθισεν` is our 2:23). Such a row is
`ok`, with the Sixtine lemma in `lemma` and our words in `matched`, and its
`kind` is reckoned against our words (II's `Βαιθλεεμ` for the Sixtine
`Βηθλεὲμ` is `agrees` with our Βαιθλέεμ). A lemma with no such place is
`unmatched` (the Sixtine has words our text lacks: Ruth 1:2 `καὶ ὄνομα 3°`,
the wife's name, which B leaves out) and is not shown on the site. The
command lists every lemma that is not our text, matched by spelling or not
at all; `npm run gsb:holmes-parsons -- check BOOK` (run by the tests) fails
where the committed rows are stale.

Holmes–Parsons' apparatus is negative only in part: a manuscript it does
not cite at a lemma reads the Sixtine there, which is not always our text.
So where the Sixtine differs from ours, silence is not agreement with ours,
and the site does not say so.

## Readings credited to an interpreter

In six books the notes give some readings without a name that the edition's
own appendix credits to an ancient interpreter. The owner ruled on 2026-12-25
(#220): keep each row, because a Greek manuscript has the reading, but flag
it, hide it on the site, and never let it affect our text.

`interpreters.tsv` lists them, one line per note line, copied from the leaf
file (`book, ref, lemma, op, reading`, the refs Holmes–Parsons' own) with the
`witnesses` that are flagged there. `npm run gsb:holmes-parsons -- rows BOOK`
gives their rows the status `interpreter` in place of `ok` (or of
`unmatched`; such a row has no `words`). An entry that matches no note line
and witness fails `rows` and `check`, so a corrected leaf file and its entry
change together.

- **The database** (`witness_readings`) and the download have the flagged
  rows, with that status.
- **The site** shows only rows with the status `ok`.
- **Our text and the reports** read rows with `readApparatusRows`
  (`src/gsb/witnesses.ts`), which leaves the flagged ones out.

| Book | Entries | Rows |
|---|---|---|
| Genesis | 23 | 96 |
| Exodus | 16 | 24 |
| Numbers | 11 | 40 |
| Deuteronomy | 14 | 44 |
| Psalms | 23 | 41 |
| Jeremiah | 237 | 813 |

The entries come from the lists on #220 ("The same reading"; for Jeremiah the
entries without `~`), and only the witnesses named there are flagged. Where
the Jeremiah list shortens a run of witnesses with "…" or "etc.", every
manuscript the note gives for those words is taken, and no Father. The same
words in a witness the list does not name stay unflagged (22, 36, 48, 51, 62,
96 and 229 at Jer 41:18, for example).

**Left unflagged.** A reading that more than 25 witnesses have is more likely
an ordinary Septuagint variant that an interpreter shares, and one that agrees
with the interpreter only in a word or a form is not the interpreter's
reading. These entries of the lists were left out for one of the two reasons:

| Place | Reading | Why |
|---|---|---|
| Gen 2:23 | + αυτη | 27 manuscripts |
| Gen 4:7 | αν for ἐὰν | only the particle agrees |
| Gen 49:3 | και αυθαδ. (79); καὶ left out before σκληρὸς (75, 84) | only the conjunction differs from the lemma |
| Exod 18:21 | οιησιν, πλεονεξιαν, κενοδοξιαν (58 marg.) | one word of three agrees |
| Exod 28:11 | the addition with συνεσφραγισμενους (72, 131 marg.) or συνεσφιγμενους (128, 130, 85 marg.) | one word of a longer addition agrees |
| Exod 28:22 | the addition after καθαροῦ, with αντικρυς, συμφωνως or συμφωνος, και ου μη αποσπασθη (VII marg., 58, 72, 85, 131) | a few words of an addition of about a hundred agree |
| Exod 28:28 | μέσ. + αυτου (131) | only the pronoun agrees |
| Num 2:17 | ἐχόμενος + αυτου (130 marg.); ἡγεμονίας + αυτου (130, 131, 130 marg.); ἡγεμονίας + αυτων (IV, VII, X and others) | only the pronoun agrees |
| Ps 12:1 | αποστρεφεις | 70 manuscripts |
| Ps 18:3 | ὡν ουκ | only the negative agrees |
| Ps 24:7 | + συ; + σὺ εἶ (277) | 99 manuscripts; in 277 only the pronoun agrees |
| Ps 24:11 | και ιλασθητι; ιλασθητι (21, 187, 189, 191) | 100 manuscripts; the four have the same word, and the print does not say whether they leave out καὶ |
| Ps 26:2 | επεσον | 94 manuscripts |
| Ps 26:5 | οτι εκρυψαν με | only the plural verb agrees |
| Ps 26:6 | ασω | 99 manuscripts |
| Ps 26:8 | εξεζητησε σε; το προσωπον μου; + Κυριον ζητησω | 101, 101 and 105 manuscripts |
| Ps 27:7 | Clement of Rome's longer sentence | only its last words agree |
| Ps 29:0 | the title, with υπερ, ευχαριστ- or εξομολογ- | only single words agree |
| Ps 31:5 | την ανομιαν μου at the beginning | 103 manuscripts |
| Ps 32:6 | ἡ δυναμις αυτου (140, 144, 177, 204, 208, 216, 270, 274) | only the pronoun agrees |
| Ps 40:8 | ου προσθησει | only the negative agrees |
| Ps 43:12 | ημων | 102 manuscripts |
| Ps 49:10 | του αγρου | 106 manuscripts |
| Ps 58:15 | και γογγυσωσιν | 37 manuscripts |
| Ps 71:14 | το ονομα αυτου | 101 manuscripts |
| Ps 73:3 | εν τω αγιω σου (εν τω αγιω, 276 alone, is flagged) | 106 manuscripts |
| Ps 73:8 | + πασας; του Θεου | 101 and 105 manuscripts |
| Ps 78:10 | τα εθνη | 109 manuscripts |
| Ps 81:3 | ορφανω και πτωχω | 101 manuscripts; one word agrees |
| Ps 91:14 | ετι πληθυνθησονται; ετη (81, 223) | 93 manuscripts; ετη is the same reading misspelled |
| Jer 28:17 | εμωρανθη | nearly all the manuscripts the book cites (23) |

Not flagged either:

- Deut 31:19 εις μαρτυριον and the sentence added at 31:21, which are the
  manuscripts' own readings;
- the lists' other headings: another form (`~` in Jeremiah), a guess of the
  editor's only, a name or guess in the notes only, and the readings filed
  from the appendix with no name that another margin names (73 at Gen 15:15
  among them).

## Ruth (the pilot)

Done 2026-12-07 (method `hp-pilot-1`): copy A leaves 279–292, all 85
verses.

| | |
|---|---|
| Leaves | 14 (13 read from copy B, 1 from copy A) |
| Note lines | 1,586 (about 115 a leaf) |
| Rows | 4,920, of 977 notes; 4,413 `ok` |
| Witnesses | 41 manuscripts (II, III, X, XI and 37 minuscules) and 3 Greek Fathers (`Cat. Nic.`, `Theodoret.`, `Theophylact.`) |
| Lemmas not our text | 254: 173 matched by spelling, 2 in the verse before (3:1 as our 2:23), 74 unmatched, 5 ambiguous (a word twice in the verse with no `1°`) |
| Doubtful print | 24 `ambiguous:` marks |
| Left out (the agents' counts) | roughly 550 citations of the versions, 250 of the editions, 15 of Latin witnesses; no reading of the Three in the notes (the appendix is all α′ σ′) |

The 74 unmatched lemmas are places where the Sixtine has words our text
lacks or reads otherwise (1:1 δύο, 1:2 the wife's name, 1:19 καὶ ἐγένετο
ἐν τῷ ἐλθεῖν αὐτὰς εἰς Βηθλεέμ, 3:12 Καὶ νῦν ὁ ἀληθῶς for our καὶ ὅτι
ἀληθῶς, 4:13 καὶ ἐγενήθη αὐτῷ εἰς γυναῖκα ...): each was re-read on the
image and is not a misreading. Several (1:1 δύο, 1:19) are words B (II)
leaves out with Swete. The list is `npm run gsb:holmes-parsons -- rows
ruth`.

### Measurements

- **OCR.** Tesseract 5 with the `grc` and `lat` models (tessdata_best) on
  copy B at 600 ppi, the left column of leaf 279 (6 s a column): of 78
  witness numbers in 18 lines, 61 were right (78%); `∧` was never read as
  ∧ (`A`, `4`, `^`); the italic Greek's ου ligature (ȣ) came out as ε, α
  or τ; the Latin was good. A wrong number is a wrong witness, so the OCR
  cannot be used unchecked, and checking it costs as much as reading the
  image: every leaf was read from the image (strips of about 2000 × 1000
  px), not from OCR. archive.org's own OCR of copy A (`-l enm+Fraktur`) is
  unusable.
- **Time.** Leaf 279, with the format worked out on it: about 10 minutes.
  The other 13 leaves, by 5 agents in parallel (2–3 leaves each): 6–9
  minutes per agent, about **3 agent-minutes a leaf**, and about **85,000
  tokens a leaf** (1.09 million for the 13). Ruth took about 10 minutes of
  wall-clock time.
- **Accuracy.** Two spot checks by the coordinator against the image (2:12–13
  on leaf 284, 3:12–13 on leaf 288; 35 note lines, about 110 witness
  numbers): no error found. Blotted numbers were checked on copy A (2).

### Estimate for the rest

Pages from the per-book PDFs of copy B (whose pages include each book's
preface and appendix; Ruth's 24 pages hold 13 of notes, but a long book's
front and back matter is a smaller share):

| Books | Pages (copy B) | Leaves of notes, about | Agent time, about | Tokens, about |
|---|---|---|---|---|
| 1–4 Kingdoms | 140 + 106 + 118 + 106 = 470 | 440 | 22 agent-hours (4–5 h with 5 in parallel) | 37 million |
| Isaiah, Jeremiah, Lamentations, Ezekiel, the Twelve | 138 + 150 + 18 + 132 + 128 = 566 | 530 | 27 agent-hours | 45 million |
| Daniel | 100 | only the notes on the Old Greek (Holmes–Parsons prints Theodotion's text, now out of the project, #221) | | |

At Ruth's density that is about 160,000 rows for Kingdoms and 190,000 for
the Prophets. Not counted: the coordinator's spot checks (about a tenth of
the time), and Holmes–Parsons' own corrigenda (the end of vol. V), which
this pilot did not read.

## 1 Kingdoms

Done 2026-12-08 (method `hp-kgdms-1`): copy A leaves 303–431, the whole
book (31 chapters), from copy B (`05-1Kings.pdf`, pages 9–135) for every
leaf. Copy A shot leaves 394–395 twice, as 396–397: those two have no
file, so copy B's page is L − 294 up to leaf 395 and L − 296 from 398.
Copy B lacks no page of the book. The appendix (leaves 433–436: the
Hexaplaric margins and remarks on the Three) is left out, as in Ruth.

| | |
|---|---|
| Leaves | 127 |
| Note lines | 14,058 |
| Rows | 36,547; 30,158 `ok` |
| Witnesses | 37 manuscripts (II, III, X, XI and 33 minuscules) and 21 Greek Fathers |
| Lucianic rows | 19: 1,357; 82: 2,201; 93: 2,709; 108: 2,416 (127 is cited only in the Addenda, chapter 1) |
| Lemmas not our text | 2,693: 1,377 matched by spelling, 68 in a neighboring verse, 1,186 unmatched, 62 ambiguous |
| Doubtful print | 109 `ambiguous:` marks |

The Sixtine prints passages that B, and so Swete, leaves out: 394 of
the 1,186 unmatched lemmas are in chapters 17–18 (B lacks 17:12–31,
17:41, 17:50, 17:55–18:5, 18:10–11, 18:17–19 and more), the rest single
Sixtine words and phrases. The list is `npm run gsb:holmes-parsons --
rows 1kgdms`.

**Greek Fathers.** Kingdoms cites more of them than Ruth, and each new
one was added to `GREEK_FATHERS`: `Op. Gr. Ephr. Syr.` (the Greek works
under Ephrem's name), `Didym.`, `Constit. Apost.`, `Ignat.`, `Epiphan.`,
`Clem. Alex.`, `Iren.`, `Greg. Thaum.`, `Basil. Sel.` (Basil of
Seleucia), `Eustath.` (Eustathius of Antioch), and others not yet cited.
A Father is taken only where his reading is printed in Greek: Origen's
homilies, Irenaeus and Hesychius are often quoted in Latin, and those
readings are left out as versions. An author cited in the catena (`Acacius
in Cat. Nic.`, `Sever. in Cat. Nic.`) is `Cat. Nic.` with the author in
marks. **For the owner:** Philo (`Philo Jud.`, a Jewish writer) is cited
at about a dozen places and left out; Jacob of Nisibis (Syriac) and the
"Codd. Sergii" (manuscripts of the Slavonic version) are left out too.

**New conventions** (all in the notes' marks as well):

- `Tot. com.` (`∧ Tot. com.`, `∧ com. integr.`) is a lemma for the whole
  verse. Some agents wrote the verse's first and last words instead,
  which matches the same span.
- A remark that is not a different reading (`habet sub ※`, `uncis
  includit`, `post hæc est rasura`, a margin "a prima manu") has the
  lemma's words as its reading and an empty op; it loads as `agrees`.
- A manuscript in parentheses with `sic infra`, `sic postea` or `sic in
  seq.` (`(242. sic infra.)`) is a witness here, as are `(108. sic
  constanter.)` and `(119, ita semper.)`. The book was first done with the
  opposite rule; #423 put the manuscripts back (see
  [below](#sic-infra-423)).
- "sic, nisi X" / "sic, sine X" / "sic, cum X pro Y" after a reading: the
  cited witness's reading is written out with the change applied, the
  Latin in marks. A spot check in 2 Kingdoms found an agent that had
  copied the base reading unchanged, so all 304 such lines in 1 Kingdoms
  were checked again: 16 were unapplied (8 of them Lucianic) and are
  fixed.
- Our text letters some verses the Sixtine does not (1 Kgdms 2:10a and
  2:10b for its 2:10): a note on the Sixtine's verse is matched to each
  lettered part.

### Measurements

- **Time.** 26 agents of 4–5 leaves each, 8 at a time: 11–19 minutes an
  agent, about **3 agent-minutes a leaf** as in Ruth, and about **65,000
  tokens a leaf** (about 8.5 million for the book, with the follow-ups that
  added the new Fathers). About 2½ hours of wall-clock time.
- **Accuracy.** 14 leaves (one in nine: 305, 314, 322, 331, 340, 352,
  358, 366, 375, 384, 392, 404, 415, 426) were transcribed again from the
  image by other agents and compared witness by witness: **12 errors in
  3,986 rows (0.30%)**, and **none in the 931 rows of 19, 82, 93 and
  108**. The errors: 3 witness (one missing, one extra, one Father left
  off), 6 reading (4 rows of one lemma whose στ ligature was misread, 2
  single letters), 2 remarks written as omissions, 1 missing line (a
  Father whose name broke across two leaves). All are fixed. Accent and
  breathing differences in the readings (about 170 lines) are not counted.


## 2 Kingdoms

Done 2026-12-08 (method `hp-kgdms-1`): copy A leaves 441–542, the whole
book (24 chapters), all from copy B (`06-2Kings.pdf`, pages 3–104, page =
leaf − 438). Neither copy lacks or repeats a page. Copy B has no preface to
2 Kingdoms (copy A's leaves 439–440); the appendix (leaves 543–544) is left
out, as before. From 10:1 this is one of B's *kaige* stretches (#222).

| | |
|---|---|
| Leaves | 102 |
| Note lines | 12,445 |
| Rows | 36,229; 32,783 `ok` |
| Witnesses | 33 manuscripts (II, III, X, XI and 29 minuscules) and 13 Greek Fathers |
| Lucianic rows | 19: 1,695; 82: 2,465; 93: 2,977; 108: 2,714 (127 is cited only in the Addenda, chapter 1) |
| Lemmas not our text | 1,920: 1,338 matched by spelling, 8 in a neighboring verse, 497 unmatched (spread through the book), 77 ambiguous |
| Doubtful print | 95 `ambiguous:` marks |

**Accuracy.** 10 leaves (444, 455, 466, 477, 488, 499, 510, 521, 532,
540) were transcribed again from the image and compared: **19 errors in
3,200 rows (0.59%)**; in the Lucianic rows **13 in 904**. Every error was
a reading, not a witness number: 11 of them on one leaf whose agent had
copied the base reading for "sic, nisi X" instead of applying X. All 358
such lines in the book were then checked: 43 were unapplied (24 with a
Lucianic witness) and are fixed, as are the spot check's other errors. The
`sic infra` lines (199) were checked again on the images; their
parenthesized manuscripts became witnesses with #423.

**Printed oddities kept as printed and flagged** (`ambiguous:`): 85 in
"19, 85, 93, 108" at 20:17 (82?), 147 once and
217 at 2:22 (247?); the verse heads XXX–XXXI are not printed at
23:29–31 (leaf 536), so those notes are under 23:29.

## 3 Kingdoms

Done 2026-12-08 (method `hp-kgdms-1`): copy A leaves 549–658, the whole
book (22 chapters), all from copy B (`07-3Kings.pdf`, pages 3–116). Copy
B repeats two pairs of pages (36–37 as 38–39, 104–105 as 106–107), so its
page is L − 546 to leaf 583, L − 544 to 649 and L − 542 after; copy A
shot leaf 658 twice (as 660, no file). Neither copy lacks a page. The
appendix (leaves 659, 661–662) is left out, as before. From 22:1 this is
B's second *kaige* stretch (#222).

| | |
|---|---|
| Leaves | 110 |
| Note lines | 12,402 |
| Rows | 32,559; 27,213 `ok` |
| Witnesses | 36 manuscripts (II, III, XI and 33 minuscules; X is not cited) and 14 Greek Fathers |
| Lucianic rows | 19: 1,445; 82: 1,722; 93: 2,457; 108: 2,009 (127 is cited only in the Addenda, chapter 1) |
| Lemmas not our text | 2,997: 1,135 matched by spelling, 633 in another verse (most by the numbering below), 1,053 unmatched, 176 ambiguous |
| Doubtful print | 96 `ambiguous:` marks |

**Numbering.** Holmes–Parsons follows the Sixtine order and numbers, which
in 3 Kingdoms differ from ours:

- its 3:1 ("Καὶ ἐπληθύνθη ἡ φρόνησις", printed as one verse) is our
  2:35a–o; its chapters 20 (Naboth) and 21 (the Aramean war) are our 21
  and 20. `sixtineRefs` maps these;
- it prints the other additions unlettered inside their verse (2:46 for
  our 2:46a–l, 12:24 for our 12:24a–z), and some verses we join (6:17-19):
  a note on such a verse is matched to each of our parts;
- after 7:51 it restarts at 7:1 (our 7:1a–12), and 6:1 comes twice; these
  notes carry `hp-ref:` in marks.

The unmatched lemmas are spread through the book, with more in chapters
4, 6, 10 and 14, where the Sixtine has passages that B, and so Swete,
places elsewhere or lacks (14:1–20 is in B only as 12:24g–n).

**For the manuscripts' history** (#222): H-P notes that 19, 82, 93, 108
and 245 begin 3 Kingdoms at 2:12 ("Ab hoc commate incipit Liber tertius
Regnorum"), that 19, 82, 93 and 108 omit 22:41–52, and that 93 had the
opening of 4 Kingdoms after 22:54, later erased.

**Accuracy.** 11 leaves (555, 563, 566, 577, 588, 599, 610, 621, 632, 643,
654) were transcribed again from the image and compared: **9 errors in
3,231 rows (0.28%)**, **none in the 738 Lucianic rows**. All were
readings; all are fixed. The 220 "sic, nisi" lines were checked again (5
were unapplied, none Lucianic) and the 243 `sic infra` lines (their
parenthesized manuscripts became witnesses with #423).

**"Theod."** Several notes print `Theod. l. cit.` or `Theod. Q. … in 3
Reg.` in a run of Theodoret's citations; these are taken as Theodoret
(Theodotion is never cited by "Q." or "l. cit." of Theodoret's
Questions), and the lines with a bare `Theod. l. cit.` are marked
`ambiguous:`. **For the owner:** say if any should go.

## 4 Kingdoms

Done 2026-12-08 (method `hp-kgdms-1`): copy A leaves 667–766, the whole
book (25 chapters), all from copy B (`08-4Kings.pdf`, pages 3–102, page =
leaf − 664). Neither copy lacks or repeats a page. The appendix (leaves
767–769) is left out, as before. The whole book is in B's second *kaige*
stretch (#222). A usage limit stopped seven agents mid-page; they resumed
where they stopped, and three of the leaves they finished then (731, 744,
754) are in the spot check.

| | |
|---|---|
| Leaves | 100 |
| Note lines | 11,507 |
| Rows | 31,982; 28,546 `ok` |
| Witnesses | 38 manuscripts (II, III, XI and 35 minuscules) and 9 Greek Fathers |
| Lucianic rows | 19: 1,921; 82: 2,142; 93: 2,936; 108: 2,676 (127 is cited only in the Addenda, chapter 1) |
| Lemmas not our text | 1,878: 1,296 matched by spelling, 12 in a neighboring verse, 479 unmatched (spread through the book), 91 ambiguous |
| Doubtful print | 92 `ambiguous:` marks |

**For the manuscripts' history** (#222): 19 puts 1:1 at the end of 3
Kingdoms ("ponit ad calcem libri præced."); 19, 82, 93 and 108 move 13:12–13
to the end of chapter 13, lack 13:23, and have its words as a plus at 13:7;
121 lacks 9:20–10:14.

**Accuracy.** 13 leaves (672, 683, 694, 705, 716, 727, 731, 738, 744, 749,
754, 760, 765) were transcribed again from the image and compared: **49
errors in 4,002 rows (1.2%)**, **6 in the 1,271 Lucianic rows**. 41 of the
49 (and all 6 Lucianic) are one slip on leaf 749: 14 note lines filed under
22:2 that belong to 22:1, where the text margin's "2." misled the reader.
Without it, 8 in 4,002 (0.2%), none Lucianic and no wrong witness number.
All are fixed. The 215 "sic, nisi" lines and the 186 `sic infra` lines
were checked again (the parenthesized manuscripts of the latter became
witnesses with #423).

## Judges

Done 2026-12-11 (method `hp-judg-1`): copy A leaves 145–274, the whole book
(21 chapters), from copy B (`03-Judges.pdf`, 142 pages: half-title and
preface on pages 2–4, text on 5–142). Copy B's page is L − 140 for leaves
145–195 and L − 132 for 196–274; its pages 56–63 are later shots of pages
already in it and are not read. Copy B has a reader's pen marks (strokes,
carets, corrected letters, underlined numbers); every doubtful place was
read on copy A, and the files follow the print. Neither copy has an
appendix to Judges.

| | |
|---|---|
| Leaves | 130 |
| Note lines | 16,204 |
| Rows | 57,208; 53,309 `ok` |
| Witnesses | 45 manuscripts (II, III, IV, X, XI and 40 minuscules) and 9 Greek Fathers |
| Lucianic rows | 54: 2,273; 59: 1,491; 75: 2,941; 82: 1,814 (and, not of the group in Judges, 19: 1,443; 108: 2,046) |
| Lemmas not our text | 1,990: 1,432 matched by spelling, 19 in a neighboring verse, 468 unmatched, 71 ambiguous |
| Doubtful print | 129 `ambiguous:` marks |

**The preface** (copy B pages 3–4) gives what each manuscript has: 54,
75, 82 and 108 are complete; 59 ends at 21:7 ("hîc definit Codex MS. 59");
19 lacks 3:11–13 and 11:29–13:12; IV (the Colbertine fragments) has
16:29–21:12 without 18:16–19:25, yet the notes cite it at 18:16 and 19:25
(kept as printed); 30 lacks 20:18–21:8; no collation of 74 for Judges was
found, yet "74, 75" is printed at 4:2 in both copies (kept, `ambiguous:`).
62 (8:14) and 78 (10:10) are each cited once and are not in the preface's
list (kept, `ambiguous:`).

**Left out besides those of Kingdoms:** 85's margin remark at 1:9 on the
four manuscripts that agree (`ουδεις των τεσσαρων`), Gelasius (cited in
Latin only), and Jacob of Nisibis (7:4–5). A manuscript's reading given
only as "cætera cum Alex." (an edition) is not spelled out.

**Conventions added** (all in the notes' marks as well):

- `(X. al. …)`: X's reading in another collation (Alter's or Griesbach's,
  preface) is on X's own line, marked `al.`.
- A margin printed inside another reading's list (`(X. marg. βωμῷ.)`,
  `(85. marg. την οικιαν …)`) is a line of its own marked `marg.`; where
  the manuscript's text is the list's reading, that is a line too.
- A lemma the print gives without its occurrence where our verse has the
  word twice takes the occurrence its place shows, marked `not printed`.

### Measurements

- **Time.** 22 agents of 6–7 leaves each, about 16 at a time: 20–150
  minutes an agent (several were compacted mid-run), about **15
  agent-minutes a leaf**.
- **Accuracy.** 14 leaves (one in nine: 149, 158, 167, 176, 185, 194, 203,
  212, 221, 230, 239, 248, 257, 266) were transcribed again from the image
  by other agents and compared witness by witness: **9 errors in 6,151 rows
  (1,772 note lines)**, and **2 readings wrong in the 890 rows of 54, 59, 75
  and 82** (6:13 `ταυτα τα κακα` for `παντα τα κακα`, a line of 33
  witnesses with 75 and 82; 18:17 82's `εισηλθον` for `εισηλθεν`). The
  others: 3 readings, 1 Father left off, 2 text lines missing beside their
  margin, 1 `pr` written as a reading. No witness number was wrong. All are
  fixed. Then, book-wide:
  - the 663 "sic, nisi" lines were checked again on the images (1 unapplied)
    and the 242 `sic infra` lines (their parenthesized manuscripts became
    witnesses with #423);
  - the 588 margin lines (3 text lines missing, one of them 75 at 8:7);
  - the notes at every leaf's top and foot (1 line twice, 1 reading);
  - every line citing a rarely cited number (62, 74, 78, 107, 120; one
    note of 120 and 144 at 5:16 was missing).

## Lamentations

Done 2026-12-12 (method `hp-lam-1`): copy A leaves 301–313 of vol. IV, the
whole book (5 chapters), all from copy B (`vol4-03-Lamentation.pdf`, 18
pages: half-title, preface on page 3, text on pages 5–17, page = leaf − 296).
Neither copy lacks or repeats a page. The book's notes leaf 301 was the
pilot; three agents did 302–313.

**Vol. IV** is copy A `bim_eighteenth-century_vetus-testamentum-graecu_1827_4`
(the Internet Archive's microfilm, 800 ppi, 654 leaves; preface to
Lamentations on leaf 299).

**The preface** (copy B page 3) lists the manuscripts: III, XII, 22, 23,
26, 33, 36, 48, 49, 51, 62, 86, 87, 88, 90, 91, 96, 106, 144, 147, 198
("Incipit a com. 14. cap. ii."), 228, 229 (from Ισραηλ at 2:1 the rest is
lacking, except ημαυρωθη for αμαυρωθησεται at 4:1), 231, 233, 239. II is
not collated. The notes agree: no 198 before 2:14, and 229 only up to 2:1
and at 4:1.

| | |
|---|---|
| Leaves | 13 |
| Note lines | 1,281 |
| Rows | 4,449; 4,193 `ok` |
| Witnesses | 26 manuscripts (III, XII and 24 minuscules) and 14 Greek Fathers |
| Most cited group | 22: 294, 36: 317, 48: 292, 51: 315, 62: 332, 96: 293, 231: 313 rows |
| Lemmas not our text | 156: 107 matched by spelling, 9 in a neighboring verse, 40 unmatched |
| Doubtful print | 7 `ambiguous:` marks |

The unmatched lemmas are Sixtine words our text lacks or divides otherwise
(ἀναμέσον for our ἀνὰ μέσον, 3:22–24, which our text lacks, 5:4's clause,
τοῦ before an infinitive), each re-read on the image.

**Numbering.** Holmes–Parsons numbers as we do, except at 4:17–19: its 4:17
ends with Ἀπεσκοπεύσαμεν (our 4:18's first word) and its 4:18 with Ἤγγικεν
… πάρεστιν ὁ καιρὸς ἡμῶν (our 4:19's first clauses). The notes keep its
numbers, and `sixtineRefs` matches a note on its 4:17 or 4:18 in that verse
or the next. The prologue (Καὶ ἐγένετο μετὰ τὸ αἰχμαλωτισθῆναι … καὶ εἶπε),
printed before verse 1, is our 1:1; its notes are marked `hp-ref:`.

**Left out besides those of Kingdoms and Judges:** notes on the Hebrew
letter headings (ΑΛΕΦ, ΒΗΘ …) printed in the Sixtine text, which are not
text (rule 21); in fact no note's lemma is a letter heading. The Codices
Sergii (Slavonic), `Vet. Lat.`, Hieron., Chromat. Aquil., Cassiod. and
Ambr. are left out as versions and Latin Fathers. An author cited in the
catena (`Procop. in Cat. Nic.`) is `Cat. Nic.` with the author in marks.

**No appendix.** Holmes–Parsons prints none for Lamentations: its closing
paragraph (leaf 313) says that 86 and 88, rich in Hexaplaric margins in
Jeremiah, have almost none here. **Addenda:** the vol. III–V "Addenda et
emendanda" (`Vol5-11` PDF) has no entry for Lamentations (vol. IV's run
goes Isaiah, Jeremiah, Ezekiel; the Emendanda likewise), so none were
applied.

**Conventions used** (as before): a span over several verses (`&c. usque
ad fin. cap.`, 1:18 and 5:21, and "Com. 22, 23, 24. desunt", 3:22–24) is
filed under the verse where it starts, or as one `Tot. com.` line per
verse, the span in marks; a verse moved elsewhere ("ponunt post …") is a
remark with the lemma's words as reading.

### Measurements

- **Time.** 3 agents of 4 leaves each, in parallel: 40–50 minutes an agent,
  about **11 agent-minutes a leaf** (roughly 230,000–280,000 tokens an
  agent, about 65,000 a leaf). About 1¼ hours of wall-clock time with the
  checks.
- **Accuracy.** 2 leaves (304, 310) were transcribed again from the image by
  another agent and compared witness by witness: **no error in 820 rows**
  (234 note lines), none in the group above. Then, book-wide: the 22 "sic,
  nisi" lines and 3 `sic infra` lines (all right); the 41 margin lines (2 XII
  text lines missing beside their margin, 3:18 and 3:63, now added); every
  leaf's top and foot (all right); every line citing III, 229, 23 or 86 (177
  lines, all right).

## The Addenda (vols. III–V)

The *Addenda et emendanda in tom. III–V* (copy A vol. V leaves 360–364; copy
B `Vol5-11-Addenda_Et_Emendanda_In_Tom3-5.pdf`) prints late collations,
mostly of the Moscow manuscripts 125 and 234, also 37 and 132. They are
Greek manuscripts, so they are taken (coordinator's call, #220: each
volume's Addenda is applied to its books), as a notes file of the book
named for the **vol. V leaf** the block is printed on (`notes/song/v5-0360.tsv`
beside Song's own vol. III leaves: in a rows file, a leaf whose marks say
`Addenda` is vol. V's). The Addenda give a manuscript's wording by verse
with no lemma, so each line's lemma is the Sixtine words it replaces, read
from Holmes–Parsons' own text of the book, and its marks say `Addenda;
lemma not printed`. The Emendanda (leaf 364) have no correction to a Greek
manuscript's or Father's reading in the vol. V books done so far (its entry for 1 Esdras 5:7 says that γῆς in ἐκ τῆς γῆς Ἰουδαίας is Bos's, not the Sixtine's; no lemma reaches the word). Vol. III
has its own Corrigenda (after the Song of Songs, leaf 494): its entry for
Ecclesiastes is applied there; the one for Proverbs mends the lemma of a
note at 15:18 that cites only the Armenian, so it gives no line.

The block for Psalms 1–20 (leaf 360: 225, the "Bonon." specimen) is done with
its book.
The "Cantic. trium puer." block (132) belongs to Theodotion's Daniel and is
out (rule 6).

Vol. II has *Addenda et emendanda* of its own (copy A leaves 946–950):
specimens of the Moscow manuscripts 125, 126 and 127, of 61, of Ephrem's
Greek works and of a "Codex Meermani" that has no number. The blocks
for the books done are transcribed (2 Chronicles 1 with that book; the
others on 2026-12-21, method `hp-addenda2-1`, 820 note lines on leaves
946–949): Judges 1 (125, 126, 127) and 6:37–39 (61); Ruth 1 (125, 127, and
126 once, at 1:16); 1 Kingdoms 1, 2 Kingdoms 1, 3 Kingdoms 1 and
4 Kingdoms 1 (125, 127); 3 Kingdoms 17 and 18:32–37 and 4 Kingdoms 2:6–22,
4:15 and 5:10–14 (61). Each is filed with its book as
`notes/<book>/v2-094N.tsv`, a note on the leaf where its lemma is printed,
with marks beginning `Addenda`. The books' own notes never cite these four
manuscripts, so nothing is said twice. The introduction says Matthaei
collated the Moscow three against Grabe's edition ("cum Ed. Alexandr."),
but the lemmas are printed in the Sixtine's wording like every other note;
a manuscript's silence here may still mean it goes with Grabe, not with
the Sixtine. For that reason #222's rule 4 does not read these lines for
127 (`src/gsb/lucianic.ts` skips `Addenda` rows); with them the built
text of 3 Kingdoms 1:51 and 4 Kingdoms 1:6 would change. The owner decides. A reading that runs into the next verse is split at the verse
where the print shows the place, and else filed whole under its first
verse with the span in marks. The blind second reading (Ruth 1, 2 Kingdoms
1:17–27, 4 Kingdoms 1) found 2 errors in 213 lines, both in one note that
runs over a column break (4 Kingdoms 1:11); reading the other blocks
against the page found 2 in 610 (Judges 1:27 αυταις, 1 Kingdoms 1:6
εξουδενουσα). All fixed.

The blocks for Joshua (1, 3:15–17 and 24:6–33) and 1 Chronicles 1:5–50
(125, 127) are done with their books. The Meermann codex's
readings (4 Kingdoms 21:1–16, about 57 notes; 2 Chronicles 33:11–22, 17
notes) and Ephrem's (2 Kingdoms 24, 60 notes; 3 Kingdoms 17:1) wait for
the owner.

Vol. I has *Addenda et emendanda* too (the last leaves of copy A): the
Moscow manuscripts 125, 126 and 127 for the first chapter of each book,
and 44, 46 and others through the books. The block for Leviticus (leaf
834: 125, 126 and 127 in chapter 1; 44 and 46 through the book; two
Fathers at 19:27 and 19:33–34; 198 lines) is done with its book, as are
the Emendanda that touch its notes; the block for Numbers (leaves 834–836:
125, 126 and 127 in chapter 1; 44 in chapters 1–7; 46 through the book) is
done too, and so is the block for Exodus (leaves 833–834: 125 and 126 in
chapter 1; 44 and 46 through the book; 37, 47, 133 and Psalters of the Song),
the block for Deuteronomy (leaves 836–837: 125, 126, 127, 44 and 46) and the
block for Genesis (leaves 827–832: 44, 46, 52, 53, 54 and 118). Copy B's
Addenda page 9 is copy A's leaf 837, the end of Deuteronomy's block.

## Song of Songs

Done 2026-12-21 (method `hp-song-1`): copy A leaves 485–492 of vol. III, the
whole book (8 chapters), with the appendix (493–494) and the Addenda (vol. V
leaf 360). Copy B is `vol3-08-Canticum.pdf` (14 pages: preface on page 3,
text on 5–12, appendix 13–14; page = leaf − 480). Copy B's pages 10–11 are
blotted and pen-marked through the notes, so leaves 490–491 were read from
copy A, with B opened where A is blotted.

**The preface** (leaf 483) lists III, 23, 68, 70 (chapter 1 only), 106, 147,
155 (from ἀπάγγειλόν μοι, 1:7), 157, 159, 161, 248, 252, 253, 254, 296,
297 (to τῇ τεκούσῃ αὐτήν, 6:8) and 300. II is not collated. The notes
agree with every limit.

| | |
|---|---|
| Leaves | 11 (8 of notes, 2 of appendix, 1 of Addenda) |
| Note lines | 757 |
| Rows | 1,541; 1,416 `ok` |
| Witnesses | 21 manuscripts (III and 20 minuscules, 125 and 234 from the Addenda) and 10 Greek Fathers |
| Lemmas not our text | 157: 62 matched by spelling, 65 in a verse we number otherwise, 29 unmatched, 1 ambiguous |
| Doubtful print | 17 `ambiguous:` marks |

**Numbering.** Holmes–Parsons' 5:1 begins with Καταβήτω … ἀκροδρύων αὐτοῦ
(the end of our 4:16); it numbers a 5:17 (our 6:1), so its chapter 6 is one
behind ours; its 6:11 ends our 6:11 and is our 6:12, and its 7:1 begins
with our 6:13. From 7:2 the numbers agree. `sixtineRefs` holds this; the
notes keep its numbers. Its 2:14 Σὺ περιστερά μου straddles our 2:13–14.

**Taken from the appendix** (which otherwise gives the Three and remarks on
the versions, left out): the readings of Philo of Carpasia's Greek
commentary (`Philo Carp.`, added to `GREEK_FATHERS`), and one scholium of
248 credited to no one (8:4; rule 21's Q4). 248's other unnamed scholia are
credited to the Three by 252, the Hexapla or Montfaucon and are out. So are
four margin readings the notes print with no name but the appendix credits
to one of the Three or to ἄλλος (161 at 7:5 and 8:6, 252 at 8:9 and 8:11;
found in the Ecclesiastes check and taken out, each named in its leaf's
header).

**Conventions used:** Origen is taken where his words are printed in Greek
(`Orig.`), not his Latin; where he is cited bare in a Greek list (3:4) he
is kept, marked `ambiguous:`. 252's margin at 2:2, printed with "(Cf.
Hexapla.)" but credited to no one, is kept as a margin reading (Q6). "bis
script." (5:10, 253) is entered as the word twice. 152 and 154 (4:6, 4:8)
are not in the preface's list (154 stands between 253 and 297, so probably
254); kept as printed, `ambiguous:`.

**Two faults of the matching, not of the notes:** 5:11 Κεφὰζ is matched by
spelling to our κεφαλὴ (the Sixtine's χρυσίον Κεφάζ is our χρυσίον καὶ
φάζ), and 5:9 `Τί ἀδελφιδός 1° — ἐν γυναιξί` stays unmatched though the
words are ours.

### Measurements

- **Time.** The lead did the structure and 4 leaves (about 30 minutes a
  leaf with the set-up), one agent the other 4 and the appendix (about 12
  minutes a leaf), one the Addenda.
- **Accuracy.** Leaves 486 and 491 were transcribed again from the image by
  another agent and compared witness by witness: **no error in 358 rows**.
  Book-wide: the first and last notes of every leaf, the 11 `sic` lines
  (one changed: 5:10's "bis script."), the 35 margin lines and every
  manuscript's limits against the preface: all right.

## Baruch and the Epistle of Jeremiah

Done 2026-12-21 (methods `hp-bar-1`, `hp-epjer-1`): copy A leaves 111–119
(Baruch, 5 chapters) and 120–124 (the Epistle) of vol. V, the whole of
both, with the Addenda (leaf 361). Copy B is
`Vol5-04-Baruch-Epistile_of_Jeremiah.pdf` (20 pages; page = leaf − 104).
Neither copy lacks or repeats a page, and there is no appendix. Copy B has
a reader's pen marks on pages 8–11, 13 and 16–17; the doubtful places were
read on copy A, and the files follow the print.

**The preface** (copy B page 5) serves both books: III, XII, 22, 23, 26,
33, 36, 48, 49, 51, 62, 70, 86, 87, 88, 90, 91, 96, 106, 198, 228, 229,
231, 233, 239 are cited. It says 198 lacks Baruch from 2:19 (it is cited at
2:19 and not again in Baruch, then all through the Epistle) and 231 the
Epistle from verse 54 (last cited at HP's 54). 22, 70, 96 and 229 are never
cited in the Epistle.

| | Baruch | Epistle |
|---|---|---|
| Leaves | 10 (9 and the Addenda) | 6 (5 and the Addenda) |
| Note lines | 862 | 651 |
| Rows | 2,685; 2,544 `ok` | 1,681; 1,542 `ok` |
| Witnesses | 29 manuscripts (III, XII, 27 minuscules; 234 and 37 from the Addenda) and 11 Greek Fathers | 23 manuscripts (III, XII, 21 minuscules; 234 from the Addenda) |
| Lemmas not our text | 125: 89 matched by spelling, 12 in a verse we number otherwise, 23 unmatched, 1 ambiguous | 375: 340 in a verse we number otherwise (nearly every verse is), 14 matched by spelling, 19 unmatched, 2 ambiguous |
| Doubtful print | 7 `ambiguous:` marks | 9 |

**Numbering.** Baruch: Holmes–Parsons' 3:34 runs on through our 3:35, so
its 3:35–37 are our 3:36–38; chapters 1–2 and 4–5 agree. The Epistle is
printed as 73 verses with no chapter, written here `1:<verse>`; our verse
is mostly its verse less one (its 1–2 are our 1:1), with the exceptions in
`EPISTLE` in `src/gsb/holmes-parsons.ts`, each checked against the page. A
`Tot. com.` note cannot be placed where one of its verses is two of ours.

**Conventions used:** a note whose list runs over a page break is filed
whole on the leaf its lemma is printed on, with a mark; a spelling given
after "scr." is that manuscript's reading, on its own line; XII's margin
is a `marg.` line beside its text line. 63 (2:35) and 238 (2:11) are not in
the preface's list: kept as printed, `ambiguous:`.

### Measurements

- **Time.** About 12 minutes a leaf: the lead (4 leaves), three agents
  (4, 3 and 3 leaves) and one for the Addenda.
- **Accuracy.** Leaves 113, 117 and 122 were transcribed again from the
  image and compared witness by witness: **1 error in 1,038 rows** (a
  lemma's spelling, 4:7 Παρωξύνατε; no wrong witness). Book-wide: every
  leaf's first and last notes, the 20 `sic, nisi` and `scr.` lines, the 5
  `sic infra` lines, the 19 margin lines and the manuscripts' limits: all
  right.

## 3 Maccabees

Done 2026-12-21 (method `hp-3macc-1`): copy A leaves 343–359 of vol. V, the
whole book (7 chapters), with the Addenda (leaf 362, read from copy A:
copy B is blotted over 1:11–12). Copy B is `Vol5-10-3Maccabees.pdf` (21
pages: text on pages 3–19, the last two being the start of the Addenda;
leaf = page + 340). Neither copy lacks or repeats a page; there is no
appendix and no closing remark. Copy B has a reader's pen marks (strokes
through 44's readings at 1:19, carets, underlines, a "55" added in the
margin at 7:11 and 7:15); each place was read on copy A, and the files
follow the print.

**The preface** is the joint one to 1–3 Maccabees (`Vol5-08-1Maccabees.pdf`
page 3): III, 19, 23, 44, 55, 62, 71, 74, 93 complete; 56 to 6:7 and 64 to
6:13. 56 is cited nowhere in the book. 64 is last cited at 6:13 but for a
`+ χωραν 64` at 7:20, and a 63 stands at 7:10 (in "19, 62, 63", probably
93): both kept as printed, `ambiguous:`. 71 is a shortened text: each verse it
leaves out whole is a `Tot. com.` line (20 such notes in the print). No Greek Father is
cited; the only version is the Armenian (the Codices Sergii), left out.

| | |
|---|---|
| Leaves | 18 (17 and the Addenda) |
| Note lines | 1,832 |
| Rows | 2,881; 2,282 `ok` |
| Witnesses | 13 manuscripts (III, 10 minuscules, and 125 and 234 from the Addenda) |
| Lemmas not our text | 489: 309 matched by spelling, 1 in the next verse, 179 unmatched |
| Doubtful print | 12 `ambiguous:` marks |

Our text follows A (B lacks the book), and the Sixtine differs from it
more than elsewhere, hence the many unmatched lemmas: each was re-read on
the image. Holmes–Parsons prints a 2:1 where our text, with A, has none,
and at 7:20–21 words A lacks (ἰδίαν, καὶ πλείστην ἤ). The numbering is
ours throughout.

**Conventions used:** a second hand's correction is not a row of its own:
the first hand's reading is the line, the correction in marks. A long plus
(64 at 5:29, about 120 words) is one `+` line.

**Faults of the matching, not of the notes:** an elided or cut-short lemma
whose movable ν also differs is left unmatched (6:3, 6:15, 6:18, 6:23);
5:28 ἡ ἐνέργεια is matched to our ἦν ἐνέργεια, and 7:9 διαπαντὸς to our
παντὸς alone.

### Measurements

- **Time.** About 12 minutes a leaf: the lead (4 leaves), four agents
  (4, 3, 3 and 3 leaves) and one for the Addenda.
- **Accuracy.** Leaves 345, 352 and 357 were transcribed again from the
  image and compared witness by witness: **no error in 482 rows**. Then,
  book-wide, 5 rows were wrong and are fixed (about 0.2% of the book): a
  missing `Tot. com.` line for 71 at 1:17, 23 entered twice at 2:31, and
  προκατεσκειρωμενης for 44, 74 at 4:1. Checked: every leaf's first and
  last notes, about 45 `sic`, `scr.` and corrector lines, 71's omissions,
  and the pen-marked places on copy A.

## Tobit

Done 2026-12-21 (method `hp-tob-1`): copy A leaves 49–68 of vol. V, the
whole book (14 chapters), with the Addenda (leaf 361, read from copy A:
copy B's page is cut at the gutter). Copy B is `Vol5-02-Tobit.pdf` (24
pages: preface on page 3, text on 5–24; leaf = page + 44). Neither copy
lacks or repeats a page; there is no appendix and no closing remark. Copy
B's pen marks were read on copy A, and the files follow the print. The
notes belong to `tob` (Swete's B text; II is collated here), not to the
Sinaiticus text `tob-s`.

**The preface** (leaf 47) lists II, III, 23, 44, 52 (to 3:15), 55, 58
(lacking 13:7–14), 64, 71, 74, 76, 106, 107 ("collated only as for
1 Esdras"), 108 (to ὡς ὤμοσε, 10:7), 236, 243, 248, 249. The notes keep
every limit but 107's: it is cited at 6:8, 6:10, 8:1 (twice), 9:1, 9:2,
10:1, 12:22 and 13:1, each kept as printed, `ambiguous:`. 56 at 7:1 is not
in the list (kept, `ambiguous:`). 71 and 44 leave out whole verses (14
`Tot. com.` lines).

| | |
|---|---|
| Leaves | 21 (20 and the Addenda) |
| Note lines | 1,846 |
| Rows | 3,729; 3,320 `ok` |
| Witnesses | 21 manuscripts (II, III, 17 minuscules, and 125 and 234 from the Addenda) and 7 Greek Fathers |
| Lemmas not our text | 569: 256 matched by spelling, 196 in a verse we number otherwise, 116 unmatched, 1 ambiguous |
| Doubtful print | 31 `ambiguous:` marks |

**Numbering.** Holmes–Parsons divides the verses otherwise in many places:
its 1:6, 1:16 and 2:11 run on into our next verse; from 5:5 to 7:18 its
numbers are mostly one behind or ahead of ours (its 5:23 is our 6:1, its
6:17 our 6:18 with 7:1's first clause); its 10:8–13 are our 10:7–12; its
11:18 and 13:15 begin with the end of our verse before. `sixtineRefs` holds
each, checked against the page. A lemma that straddles two of our verses
(3:16–17, 6:10, 7:13, 8:9, 8:14, 12:18) stays unmatched.

**Conventions used:** as in 3 Maccabees. Where the first hand's reading is
not printed ("αγαθω (ex corr.) II", 13:10), the corrected reading is the
line, with the remark in marks. Long readings of 44 and 106 given as "sic,
nisi …" are written out applied.

**Faults of the matching, not of the notes:** lemmas ending "&c." whose
first words are spelled otherwise than ours stay unmatched (about 25); 3:6
ἐνώπιόν σου is matched to the end of our 3:5 (our 3:6, with II, lacks the
words) and 6:6 ἡ καρδία καὶ τὸ ἧπαρ to our 6:8, not 6:7.

### Measurements

- **Time.** About 12 minutes a leaf: the lead (4 leaves and the Addenda)
  and four agents of 4 leaves each.
- **Accuracy.** Leaves 51, 58 and 63 were transcribed again from the image
  and compared witness by witness: **1 wrong note in 499 rows** (2:8, the ου
  ligature read as α: αυτος for ουτος, 10 rows). Book-wide, 3 more were
  fixed: the 6:10 note entered on both leaves 56 and 57, and two corrector
  lines (7:4, 13:10). Checked: all 19 page breaks, about 47 `sic, nisi`
  lines, the `Tot. com.` and margin lines, and every manuscript's limits.
  The `Tot. com.` and margin scan was not exhaustive (some columns were
  seen only in part).

## Ecclesiastes

Done 2026-12-21 (method `hp-eccl-1`): copy A leaves 462–478 of vol. III, the
whole book (12 chapters), with the appendix (480–481) and the Addenda
(vol. V leaf 360). Copy B is `vol3-07-Ecclesiastes.pdf` (24 pages: preface
on page 3, text on 5–21, appendix 23–24; leaf = page + 457). Copy B is
pen-marked by a later reader from page 13 on and its page 21 is blotted:
leaf 478 was read from copy A, and every pen-touched place was checked
there.

**The preface** (leaf 460) lists III, 23, 68, 70 (1:1–11 only), 106, 147,
155, 157, 159, 161, 248, 252, 253, 254, 261, 296, 298 and 299 (from 1:7 to
the end of chapter 7), with gaps stated for 155 (from 5:7 to 8:12) and 157
(5:6–16 and 8:16–9:5). II is not collated. Against it, kept as printed and
`ambiguous:`: 155 at 8:12 and 157 at 8:16 (the edges of their gaps), and
259 (3:21), 149 (9:11) and 153 (11:4), which are not in the list (probably
159, 147 and 253).

**The Corrigenda** of vol. III (leaf 494): "for 154 read 155, from 2:17 to
3:11", applied to 27 lines on leaves 464–465.

| | |
|---|---|
| Leaves | 20 (17 of notes, 2 of appendix, 1 of Addenda) |
| Note lines | 1,823 |
| Rows | 4,304; 4,035 `ok` |
| Witnesses | 23 manuscripts (III and 22 minuscules, 125 and 234 from the Addenda) and 14 Greek Fathers |
| Lemmas not our text | 441: 270 in a verse we number otherwise, 108 matched by spelling, 61 unmatched, 2 ambiguous |
| Doubtful print | 40 `ambiguous:` marks |

**Numbering.** Holmes–Parsons' 1:6 begins with our 1:5's last word; its
1:16–17 hold our 1:16–17 with the clauses in another order; its 4:17 is our
5:1, so its chapter 5 is one behind ours; its 7:1 is the end of our 6:11
and 6:12, so its chapter 7 is one ahead, and its 7:30 is our 7:29 with
8:1's first clause; its 8:17 runs on into our 9:1; its 12:10 begins with
our 12:9's last word (πολλά: that lemma stays unmatched). `sixtineRefs`
holds the rest.

**Margins and the appendix.** 252, 248 and 161 carry Hexaplaric margins.
A margin reading is taken only where no one credits it to Aquila,
Symmachus, Theodotion, ἄλλος or οἱ λοιποί: not the manuscript, not the
note, not the appendix, not the editor ("Symmachi lectio esse videtur").
Every `marg.` line of the book was checked against the appendix, and each
reading left out is named in a `# left out:` line of its leaf's header.
From the appendix's 54 notes two lines are kept, both `ambiguous:` for the
owner: 252's margin at 1:8 credited to the Seventy (οἱ ο′), and 248's
scholium at 2:3, which 161 has after a reading of Theodotion's.

**Conventions used:** as in Song. Origen is taken where his Greek is
printed; cited bare in a Greek list (4:2, 5:4, 9:8, 12:11, 12:14) he is
kept, `ambiguous:`. A later hand's correction whose first hand is not
printed ("161. ex corr.") is the line, with the remark in marks.

**Faults of the matching, not of the notes:** 3:17 ἐκεῖ (our text has
none) is matched to ἐπὶ; 7:1 `τῷ ἀνθρώπῳ 1° — 2°` spans our 6:11–12 and is
placed in 6:12 alone; 8:8 `καὶ οὐκ 2° — πολέμου` is matched from the first
καὶ οὐκ; a `Tot. com.` at 1:16–17 cannot be placed.

### Measurements

- **Time.** About 12–15 minutes a leaf: the lead (4 leaves and the Addenda)
  and four agents (4, 3, 3 and 3 leaves, the last with the appendix).
- **Accuracy.** Leaves 464, 471 and 476 were transcribed again from the
  image and compared witness by witness: **4 wrong rows in 908** (two
  readings on leaf 476 where the στ ligature was read as σ; no wrong
  witness). Book-wide: every page break, the 29 `sic` and corrector lines
  and the manuscripts' limits were right; three margin readings credited
  to the Three or ἄλλος by the appendix were taken out (1:17, 3:18, 8:6).

## Wisdom of Solomon

Done 2026-12-21 (method `hp-wis-1`): copy A leaves 147–166 of vol. V, the
whole book (19 chapters), with the Addenda (leaf 361). Copy B is
`Vol5-06-Wisdom_of_Solomon.pdf` (24 pages: preface on page 3, text on 5–24;
page = leaf − 142). Neither copy lacks or repeats a page; there is no
appendix and no closing remark. Copy B has many pen marks of a later
reader; the doubtful places were read on copy A, and the files follow the
print.

**The preface** (leaf 145) lists III, 23, 55, 68, 106, 155, 157, 248, 253,
254, 261, 296; 155 lacks 6:22–16:19, and 106 and 261 break off at 19:18.
II is not collated. The notes keep every limit. 153 (1:11) and 262 (3:1)
are not in the list: kept as printed, `ambiguous:`.

| | |
|---|---|
| Leaves | 21 (20 and the Addenda) |
| Note lines | 1,499 |
| Rows | 2,618; 2,526 `ok` |
| Witnesses | 18 manuscripts (III, 11 minuscules, 153 and 262, and 37, 125, 132 and 234 from the Addenda) and 12 Greek Fathers |
| Lemmas not our text | 198: 164 matched by spelling, 8 in a neighboring verse, 26 unmatched |
| Doubtful print | 17 `ambiguous:` marks |

**Numbering.** Ours, but that its 3:13, 4:15, 7:2, 12:6, 13:18 and 14:26
begin inside our verse before, and its 4:18, 10:13, 12:3 and 17:17 run on
into our next (`sixtineRefs`; all 19 chapters' verse divisions compared).

**Fathers.** The Epistle of Barnabas (`Barnab.`, 2:12) and 1 Clement
(`Clem. Rom.`, 12:12) are cited in Greek and were added to `GREEK_FATHERS`.
Origen cited bare in a Greek list (10:4, 11:26) is kept, `ambiguous:`.

**Conventions used:** as in Baruch. 106's margins "ab al. m." are `marg.`
lines; where another hand supplies words in 106's margin in Latin only
(10:14, 11:10, 11:14, 11:23, 18:24), the omission is the line and the
Latin is not taken. A Father's citation or a transposition that spans
verses (2:1, 4:4, 8:10) is one line under the verse where it starts.

**Faults of the matching, not of the notes:** 13:13 συνέσεως is matched by
spelling to our ἀνέσεως; 18:7 `δὲ 1°` (the Sixtine's Προσεδέχθη δὲ, which
our text lacks) to our only δὲ; 5:14 `ὡς φερόμ. χοῦς` stays unmatched.

### Measurements

- **Time.** About 10–12 minutes a leaf: the lead (4 leaves and the Addenda)
  and four agents of 4 leaves each.
- **Accuracy.** Leaves 149, 156 and 164 were transcribed again from the
  image and compared witness by witness: **no error in 450 rows**.
  Book-wide, 4 things were fixed: three 6:16 lines filed on the wrong leaf,
  two later-hand margins left in marks (5:10, 16:23), and the Addenda's
  1:4 (στοματι, read as σωματι). Checked: all 19 page breaks, the
  manuscripts' limits, the new Fathers' citations, and most `sic`, `scr.`
  and margin lines.

## Esther

Done 2026-12-22 (method `hp-esth-1`): copy A leaves 87–116 of vol. III, the
whole book with its six additions. Copy B is `vol3-03-Esther.pdf` (38
pages: preface on pages 3–4, text on 5–36; the appendix on page 37 holds
nothing for Esther). There is no Addenda block, and the Corrigenda only
mend a word of the preface. The last leaf ends with the colophon's notes
and a rule: no closing remark, no manuscript's subscription.

**Two pages the microfilm lacks.** Copy A runs from leaf 95 (text to the
middle of 3:12) straight to leaf 96 (text from the end of 4:1): the two
pages between, copy B's 14 and 15 (3:13 with addition B, 3:14–4:1), were
never filmed. They are read from copy B alone, in
`notes/esth/v3-0095-b14.tsv` and `v3-0095-b15.tsv`: a file named
`v<vol>-<leaf>-b<page>.tsv` is joined to that leaf's notes, after them, so
its rows carry leaf 95. Copy C has both pages, but it is a Google scan
with the same blots, so nothing stands behind these two pages but the
`ambiguous:` marks on what is not clear (coordinator's call; a question
for the owner on #220).

**The preface** (leaves 85–86) lists II, III, XI, 19, 44, 52, 55, 64, 68,
71, 74, 76, 93, 106, 107, 108, 120, 236, 243, 248, 249. 19 lacks 2:10–15,
2:19–23, 4:3, 4:5–8, 8:1–12, 8:14, 9:1–2, 9:14–19 and the end of chapter 9
from 9:21; 120 ends at 9:12, where 68 begins; 106 lacks 9:7–9, 14, 18, 28,
31, 32; 107 was collated in a few verses only (cited at 1:1 and
8:14–9:1). The notes keep every limit.

**93 and 108 hold two texts each**, a shorter and a longer (93's longer
one with Origen's asterisks and obeli), printed "93. a.", "93. b.", "108.
a.", "108. b.": written `93a`, `93b`, `108a`, `108b`, each a witness of its
own. Where the print gives 93 or 108 with no letter, it is kept bare,
`ambiguous:` (a question for the owner). "habet sub ÷" and "sub ※" are
kept in marks.

| | |
|---|---|
| Leaves | 32 (30 and the two pages copy A lacks) |
| Note lines | 3,290 |
| Rows | 5,638; 5,251 `ok` |
| Witnesses | 25 manuscripts (II, III, XI, 18 minuscules, with 93 and 108 in two texts each) and 3 Greek Fathers (Origen, Athanasius, Chrysostom) |
| Lemmas not our text | 123 unmatched of 2,199: the Sixtine's wording or word order, and spans over several of our lettered verses |
| Doubtful print | 97 `ambiguous:` marks, most of them a bare 93 or 108 |

**Numbering.** Where Esther has a Hebrew counterpart Holmes–Parsons'
numbers are ours. The additions (rule 7) are printed so: A, B, C and F
unnumbered inside 1:1, 3:13, 4:17 and 10:3 (their notes keep that ref,
with the mark `hp-ref: A`, `B`, `C` or `F`; the colophon's are `F` too); D
is its 5:1–2 (our 5:1a–k and 5:1l–p); E is inside its 8:13 (our 8:12a–x
and 8:13). `sixtineRefs` gives each ref its lettered verses, and for
Esther alone a lemma found in several of them takes the place nearest the
note before it.

**Conventions used:** as in Ecclesiastes. The Greek that Holmes–Parsons
print for the Codices Sergii is a retroversion of the Slavonic: a version,
left out, and named in each leaf's `# left out:` line. Origen is taken
where his Greek is printed; at 4:17 (iv. 65), cited only for where Κύριε
stands, he is kept `ambiguous:`. A lemma running "ad fin. cap." or to the
end of a later verse is cut to its own verse with the span in marks (8:13,
9:1), so the verses after it have no row.

**Faults of the matching, not of the notes:** 7:3 `καὶ ὁ λαός μου` (our
7:3 has λόγος, with II) lands on the same words in 7:4; 10:3 `Τὸ δὲ ἔθνος
— τοῖς ἔθνεσι 2°` runs from our 10:3f into 10:3g and is placed in 10:3f
alone; 4:17 `Κύριε 6°` (our 4:17j lacks it, with II) stays unmatched; a
lemma spelled ἐστι or Ἀμὰν does not find our ἐστιν or Ἁμάν.

### Measurements

- **Time.** About 12–15 minutes a leaf: the lead (4 leaves) and seven
  agents of 4 leaves each.
- **Accuracy.** Leaves 98 and 111 and the unfilmed page 14 were
  transcribed again from the image and compared witness by witness: **no
  error in 323 lines**; one blotted letter (3:13, 108b) became
  `ambiguous:`. Book-wide: every page break, the 13 corrector and margin
  lines, the manuscripts' limits, the `hp-ref:` marks and the ligature
  check (12 hits, none a slip) were right. Most of the 217 `sic` lines
  were checked in the files only.

## Judith

Done 2026-12-22 (method `hp-jdt-1`): copy A leaves 73–105 of vol. V, the
whole book (16 chapters), with the Addenda (leaf 361: 125 and 234 in
chapter 1). Copy B is `Vol5-03-Judith.pdf` (38 pages: preface on page 3,
text on 5–37; page = leaf − 68). Neither copy lacks or repeats a page;
there is no appendix and no closing remark. Copy B's pen marks are a later
reader's; page 18 was read from copy A throughout, the other doubtful
places on it.

**The preface** (leaf 71) lists II, III, 19, 23, 44, 52, 55, 58, 64, 71,
74, 76, 106, 107, 108, 236, 243, 248, 249. Every witness cited is in the
list; 107 is cited at 6:1 only.

| | |
|---|---|
| Leaves | 34 (33 and the Addenda) |
| Note lines | 3,992 |
| Rows | 7,899; 7,183 `ok` |
| Witnesses | 21 manuscripts (II, III, 17 minuscules, 125 and 234 from the Addenda) and 2 Greek Fathers (Origen, Basil) |
| Lemmas not our text | 182 of 2,692: the Sixtine's wording, lemmas abbreviated or ending "&c. ad fin. com.", spans into the next verse, and the Addenda's |
| Doubtful print | 45 `ambiguous:` marks |

**Numbering.** Holmes–Parsons' 4:11 runs on through our 4:12's first
clause; its 6:1 through the first words of our 6:2, and its 6:3 begins
inside our 6:2; its 9:7 holds our 9:8's first words; its 16:1 is our
15:14, so its 16:2–7 are our 16:1–6, and its 16:8 is our 16:7 and 16:8.
`sixtineRefs` holds them; the rest agree.

**Conventions used:** as in Tobit. A whole verse lacking ("Desunt com. 22,
23, 24, 25") is a `Tot. com.` line for each verse, on the leaf where the
note is printed; 58's at 16:8, which is two of our verses, is written as
the first and last words of each. A witness printed twice in one note
(236 at 4:4, 243 at 4:6 and 5:22, 71 at 4:4, "∧ μη 243, 249" at 12:12) is
kept twice, `ambiguous:`.

**Faults of the matching, not of the notes:** 13:17 `καὶ εἶπεν &c. ad fin.
com.` (58, 71 lack the end of the verse; the text there has εἶπαν) is
printed with εἶπεν and lands on our 13:18's first words; 4:11 `Ἰσραὴλ 1°`
is ambiguous, since the range now holds our 4:12 too.

### Measurements

- **Time.** About 10–15 minutes a leaf: the lead (4 leaves and the
  Addenda) and seven agents (six of 4 leaves, one of 5).
- **Accuracy.** Leaves 82, 90 and 98 were transcribed again from the image
  and compared witness by witness: **no error in 357 lines**. Book-wide, 3
  things were fixed: the 13:17 lemma, changed from the print by its
  transcriber, was put back; 58's 16:8 omission was made placeable; 7:23
  (58, no ∧ printed) became `ambiguous:`. Checked: all 32 page breaks, the
  99 `sic`, `scr.`, corrector, margin and "ut videtur" lines (in the
  files; six on the image), the witnesses against the preface, the verse
  mapping, and the ligature check (3 hits, none a slip).

## 1 Esdras

Done 2026-12-22 (method `hp-1esd-1`): copy A leaves 7–43 of vol. V, the
whole book (9 chapters), with the Addenda (leaf 361: 125 in 1:3–6). Copy B
is `Vol5-01-1Ezdras.pdf` (its page is copy A's leaf: preface on 5, text on
7–43). There is no appendix and no closing remark; leaf 43 is a short page.

**The preface** (leaf 5) lists II, III, XI, 19, 44, 52, 55, 58, 64, 68, 71,
74, 93, 106, 107, 108, 119, 120, 121, 134, 236, 243, 245, 248. XI lacks
8:1–5 and all from 9:2; 19 begins at 2:16, was not collated from the end
of chapter 2 to the start of chapter 6, and ends at 9:36; 74 lacks a leaf
(6:4–6:30); 107 was collated in a few verses only (cited at 1:1). 68 and
93 are never cited. The notes keep every limit but one: 19 is cited nine
times at 2:3–2:12, before the preface says it begins, kept as printed,
`ambiguous:`. 254 (5:1) and 131 (5:50) are not in the list: kept,
`ambiguous:`.

| | |
|---|---|
| Leaves | 38 (37 and the Addenda) |
| Note lines | 5,292 |
| Rows | 11,218; 9,087 `ok` |
| Witnesses | 25 manuscripts (II, III, XI, 19 minuscules, 125 from the Addenda, and the doubtful 131 and 254) and 4 Greek Fathers (Cyril of Alexandria, Theodoret, also from the Catena Nicephori, Athanasius, Didymus) |
| Lemmas not our text | 394 of 2,892 (382 unmatched, 12 ambiguous): the Sixtine's names and fused numbers in the lists of chapters 5, 8 and 9, where our text follows B, and words our text lacks |
| Doubtful print | 58 `ambiguous:` marks |

**Numbering.** Holmes–Parsons divide many verses otherwise than we do: a
verse of theirs begins in our verse before or runs into our next (1:6,
1:7, 1:17, 1:53, 2:3, 2:9, 2:17, 2:30, 3:19, 4:14, 5:8, 5:22, 5:38, 5:63,
5:70, 6:2, 6:3, 6:9, 7:11, 8:6, 9:12, 9:48 and more), and the range then
holds both of ours. Our text has no 5:27, so their 5:27–29 are our
5:28–30, and their 5:30 is our 5:30 too. In chapter 8 their 8:7–15 are one
behind ours, their 8:16 is our `8:17,20`, their 8:23–38 three behind,
their 8:39 and 8:40 both our 8:42, and from 8:44 to 8:92 one behind again;
their 9:49–54 are our 9:50–55. `sixtineRefs` holds them all.

**The name lists** (chapters 5, 8, 9): each name is a note of its own with
one reading per group of manuscripts; a spelling given "sine και" is
written without it.

**Conventions used:** as in Judith. A span running into the next verse
("in com. seq.", "ad fin. com. seq.") is split at the verse, each part
marked. Theodoret quoted from the Catena Nicephori is `Cat. Nic.` with his
name in marks. Cyril of Alexandria ("Cyrill. Alex.") is `Cyril.`. The
"]"-shaped stroke after τ is a second τ (Αττια 5:33, Αττιθαριας 5:40).

**Faults of the matching, not of the notes:** names matched by spelling to
another name (5:8 Ῥεελίου to Νεεμίου; 5:29 Ἀγραβὰ to Ἁκκαβά); 8:47 `τοῦ
Κυρίου ἡμῶν` and 8:48 `ἀδελφὸν`, words of phrases our text lacks, placed
on other words; a counted lemma in a range of two of our verses (1:17,
2:17, 5:70, 6:2) is ambiguous.

### Measurements

- **Time.** About 10–15 minutes a leaf (the name-list leaves 15–20): the
  lead (4 leaves and the Addenda) and eight agents (seven of 4 leaves, one
  of 5).
- **Accuracy.** Leaves 16, 33 and 41 were transcribed again from the image
  and compared witness by witness: **1 wrong line in 517** (9:33 II, a
  case ending). Book-wide: one line dropped at a page break was added
  (1:48, 108), one line moved to its place, and the corrector and Cyril
  marks were worded alike. Checked: all 36 page breaks, the 130 `sic`,
  `scr.`, corrector and margin lines (in the files), the manuscripts'
  limits against the preface, every entry of the verse mapping, and the
  ligature check (27 hits, none a slip). Holmes–Parsons' printed verse
  numbers were read on the image for 2:24–3:1, 4:1–2 and 8:19–29 and by
  the transcribers on their own leaves; the rest of the mapping rests on
  where the lemmas match.

## 2 Maccabees

Done 2026-12-22 (method `hp-2macc-1`): copy A leaves 301–340 of vol. V, the
whole book (15 chapters), with the Addenda (leaf 362: 125 and 234 in
chapter 1). Copy B is `Vol5-09-2Maccabees.pdf` (42 pages, text on 3–42;
page = leaf − 298). Neither copy lacks or repeats a page; there is no
appendix and no closing remark.

**The preface** is the one to 1–3 Maccabees (page 3 of
`Vol5-08-1Maccabees.pdf`). For this book: III, 19, 23, 44, 52, 55, 62, 71,
74, 93, 106 whole; 56 only from 5:10; 64 lacks 10:13 to the end of the
chapter; 243 ends at 14:23; 107 is not collated (it agrees with 106). The
notes keep every limit. 92 (7:22) and 63 (14:37) are not in the list,
probably misprints: kept, `ambiguous:`.

| | |
|---|---|
| Leaves | 41 (40 and the Addenda) |
| Note lines | 4,749 |
| Rows | 8,203; 6,228 `ok` |
| Witnesses | 16 manuscripts (III, 13 minuscules, 125 and 234 from the Addenda; and the doubtful 63 and 92) and 2 Greek Fathers (Origen, Theodoret) |
| Lemmas not our text | 433 of 3,199 (432 unmatched, 1 ambiguous): the Sixtine's wording, order or word division, and abbreviated lemmas |
| Doubtful print | 75 `ambiguous:` marks, about half of them spans split by verse |

**Numbering.** Holmes–Parsons' 1:20, 4:27, 6:19, 13:7, 13:10 and 13:22
each run on into our next verse; the rest agree. `sixtineRefs` holds them.

**Conventions used:** as in Judith. A span running into a later verse ("in
com. seq.", "&c. ad fin. com. 24") is split at the verse, with `Tot. com.`
lines for the whole verses between, each marked `ambiguous: split here by
verse`; the Sixtine words at the split are read from Holmes–Parsons' own
text. A hook after a letter doubles it (γγ in κατηγγισε, 4:24; ττ in
σχετταιον, 15:5): settled from διηγγέλη on leaf 303.

**Faults of the matching, not of the notes:** 7:8 `εἶπεν` (our text has
προσεῖπεν) lands on 7:9's; 8:20 `σὺν Μακεδόσι — ὀκτακισχίλιοι 2°` is
placed on the first span; many lemmas fail on word division alone
(καταμέρος, κατιδίαν, καταμόνας).

### Measurements

- **Time.** About 12–15 minutes a leaf: the lead (4 leaves and the
  Addenda) and nine agents of 4 leaves each.
- **Accuracy.** Leaves 310, 322 and 335 were transcribed again from the
  image and compared witness by witness: **1 wrong line in 372** (14:20,
  συγνωμης read with γγ). Book-wide, two more lines were fixed (4:24, the
  hooked γγ read as γν), and 13:7 was added to the verse mapping. Checked:
  all 39 page breaks, about 70 `scr.`, corrector and margin lines, the
  manuscripts' limits, five split spans on the image, and the ligature
  check (13 hits, none a slip). The 90 `sic` lines and the Addenda leaf
  were not checked one by one.

## Proverbs

Done 2026-12-23 (method `hp-prov-1`): copy A leaves 409–454 of vol. III, the
whole book, with the appendix (leaves 455–456) and the Addenda (vol. V
leaf 360: 125 and 234 in chapter 1, 132 at 9:5–7, 37 at 9:12–18). Copy B
is `vol3-06-Proverbs.pdf` (52 pages: preface on 3–4, text on 5–50,
appendix on 51–52; page = leaf − 404). The first line of every page was
compared in both copies: neither lacks or repeats a page. The last leaf
ends with 31:31's notes, no closing remark.

**The preface** (leaves 407–408) lists III, 23, 68, 106, 147, 157, 161, 248,
252, 253, 254, 260, 296 whole; 70 to chapter 25 only (it is cited in
25:1–27 and nowhere else); 103 to 19:20 or 19:21 (the preface says both;
its last citation is at 19:19); 109's first hand from 1:22 (a later hand
wrote 1:1–18); 149 from 12:22; 159 for 25:1–28:12; 261 from 25:1; 295 and
297 are commentary manuscripts. The notes keep every limit. 69 (3:20), 249
(24:14) and 154 (25:14) are not in the list, printed so in both copies:
kept, `ambiguous:`.

| | |
|---|---|
| Leaves | 49 (46 of notes, 2 of appendix, 1 of Addenda) |
| Note lines | 4,519 |
| Rows | 9,472; 9,151 `ok` |
| Witnesses | 28 manuscripts (III, 20 minuscules, the doubtful 69, 154 and 249, and 37, 125, 132 and 234 from the Addenda) and 17 Greek Fathers |
| Lemmas not our text | 58 of 2,992 (57 unmatched, 1 ambiguous): the Sixtine's wording, order or word division |
| Doubtful print | 75 `ambiguous:` marks |

**Numbering.** Holmes–Parsons print the book in the Greek order with the
Hebrew chapter numbers in the margin: 24:1–22, then 30:1–14, 24:23–34,
30:15–33, 31:1–9, chapters 25–29 and 31:10–31. So their numbers are ours
nearly everywhere, and our lettered verses (3:22a, 6:8a–c and the like)
are found under the plain number. The verses after 24:22 that they number
"XXIX. 27" (our 24:22a–e and the start of 30:1) are filed at 24:22 with
the mark `hp-ref: XXIX. 27`. Where a verse of theirs holds more or less
than ours, `sixtineRefs` maps it: 7:2, 8:32, 11:10, 15:5, 15:27–29 (which
hold our 16:6–9), 16:5, 16:27, 17:16, 17:19–20, 23:7, 23:30, 24:7, 31:3,
31:24, 31:26 and 31:28.

**Margins and the appendix.** 161, 248 and 252 carry Hexaplaric margins,
and later hands wrote margins in 106, 109, 147, 149, 261 and 297. The
appendix gives 82 notes from the margins of 161, 248 and 252: 76 are
readings credited to Aquila, Symmachus, Theodotion, ἄλλος, οἱ λοιποί or
the Quinta, and four are remarks on the Hebrew or on what the Three read;
all are left out. One scholium of 248 credited to no one (9:12) is kept,
`ambiguous:`, on the appendix's leaf; another (20:9) names no manuscript
and is described in a header line only. Every margin line of the notes
(323) was checked against the appendix, by its transcriber and again in
one pass over the book. Eleven margin readings credited to the Three by
the note or the appendix were left out, each named in a `# left out:`
line (12:23, 13:13, 17:27, 18:15, 19:10, 19:11, 24:4, 27:10, 30:7, 30:31,
31:30). Two are kept `ambiguous:` because the appendix credits only a
different word in another manuscript: 252's βαρυκαρδιος (14:14) and 161's
αποστελλει αντιδικιαν (16:28). A manuscript's own text stays where the
appendix credits the same words to the Three in a margin (254 at 4:4).

**Conventions used:** as in Ecclesiastes. Philo is left out. A Father
quoted from the Catena Nicephori is `Cat. Nic.` with his name in marks. A
Father's quotation that runs over several verses is split at the verse,
or, where its order differs, filed whole under its first verse,
`ambiguous:`. A Father cited only for leaving words out is kept,
`ambiguous:`. 23's ανω with a bar (20:13) is written out ανθρωπω, with a
mark. A hook after π is τ (επταπλασιον, 6:31).

**Faults of the matching, not of the notes:** a counted lemma whose two
occurrences fall in two of our verses cannot be placed (18:22 `γυναῖκα
ἀγαθὴν 2°` in our 18:22a; 23:30 `ἐν οἴνοις`); 4:22 αὐτὰς lands on 4:21's;
δανειοῦσιν does not find our δανιοῦσιν (22:7).

### Measurements

- **Time.** About 12–20 minutes a leaf: the lead (4 leaves and the
  Addenda) and ten agents (eight of 4 leaves, two of 5).
- **Accuracy.** Leaves 423, 431 and 445 were transcribed again from the
  image and compared witness by witness: **no error in 231 lines**.
  Book-wide, 2 wrong readings were fixed (3:18, 23's omission; 18:8,
  161's δε above the line), and 17 lines were filed on the wrong side of
  a page break or twice: 13 were moved to the leaf their lemma is printed
  on and 4 duplicates of 27:14 deleted. Checked: all 45 page breaks, the
  corrector, `scr.` and "ut videtur" lines, the manuscripts' limits,
  every entry of the verse mapping against the page, six split spans, and
  the ligature check (3 hits, none a slip). The 73 `sic` lines and the
  Addenda leaf were not checked one by one.

## 2 Esdras

Done 2026-12-21 (methods `hp-2esd-1`, `hp-2esd-2`): copy A leaves 19–43
and 49–82 of vol. III, the whole book, with the appendix on leaf 117.
Holmes–Parsons print it as two books, Ezra and Nehemiah, each with its
own half-title and preface. Copy B is `vol3-01-Ezdra.pdf` (text on pages
7–31; leaf = page + 12) and `vol3-02-Nehemiah.pdf` (text on pages 5–38;
leaf = page + 44). The first line of every page was compared in both
copies: neither lacks or repeats a page. Neither book ends with a closing
remark. The Addenda (vol. V leaves 360–364) and vol. III's two Corrigenda
pages (leaves 404 and 494) have nothing for either book.

**The prefaces.** Ezra (leaf 17) lists II, III, XI, 19, 44, 52, 55, 58,
64, 68, 71, 74, 93, 106, 107, 108, 119, 120, 121, 134, 236, 243 and 248.
XI lacks the book to 5:10 (it is cited once at 5:10: kept,
`ambiguous:`), 44 lacks 2:36–38, 58 lacks 5:2 to the end of chapter 6, 71
lacks 8:1–14 and 10:26–43, and 107 is collated in a few verses of
chapters 1–2 only. Nehemiah (leaf 47) has the same list without 19,
whose collation was lost; in its own chapters, II lacks 12:14–21, XI
7:3 to the end, 44 9:29–31, 58 3:6–12, 3:31–32 and 11:3 to the end of
chapter 12, 71 7:46–59, 9:17–20, 9:28–31, 9:33–35, 10:4–27 and 12:13–21,
74 4:1–5; 107 has 1:1 and a few verses of chapter 7; 121 ends at 11:25.
The notes keep every limit: a manuscript is cited inside its gap only
where the note itself prints the omission. 68 is listed and never cited.
41 (17:71) is in neither list, printed so: kept, `ambiguous:`. At 20:28
copy B's "198" is 108 in copy A, and is filed as 108 with a mark.

| | |
|---|---|
| Leaves | 60 (25 of Ezra, 34 of Nehemiah, 1 of appendix) |
| Note lines | 9,816 |
| Rows | 18,146; 14,308 `ok` |
| Witnesses | 24 manuscripts (II, III, XI, 19 minuscules, 41 and the appendix's `19b`) and 6 Greek Fathers |
| Lemmas not our text | 962 of 5,907 (952 unmatched, 10 ambiguous): mostly the Sixtine's names and numbers, see below |
| Doubtful print | 416 lines with an `ambiguous:` mark |

**Numbering.** The notes write our chapter: Ezra 1–10 is our 1–10, and
Nehemiah 1–13 is written as our 11–23 (Neh 1:1 is `11:1`), with
Holmes–Parsons' own numbers in each file's header. `hpRows` refuses an
Ezra chapter on a Nehemiah leaf (45–82) and the reverse. Their verses are
ours nearly everywhere; `sixtineRefs` maps 1:9, 4:22, 14:4–5 (their Neh 4
has no verse 6), 17:72, 18:1, 19:24 and 21:27. They print verses our text
does not have (2:39, 8:5, 17:26–27, 20:11, 22:15–21 and others), and
their Neh 11 goes from verse 27 to 30 and from 31 to 36 as ours does:
those notes are kept under their numbers and stay unmatched.

**Why so many lemmas are not our text.** The Sixtine prints the names and
numbers of the lists (Ezra 2, 8 and 10; Nehemiah 3, 7 and 10–12) in forms
our text (Swete's, from B) does not have, and words B lacks; in most of
these notes II's own line gives our reading. 124 of the unmatched lemmas
were read again on the image: one was a slip (17:24), and two are the
print's own (12:19 ὑμᾶς, 17:24 Ἀσὶν; `ambiguous:`).

**The appendix** (leaf 117) gives readings of the second of two copies of
Ezra in the Codex Chisianus (19) for Ezra 2, where it differs from the
other copy, from 108 and from the Complutensian. The print gives it no
number: it is `19b` here (ours). It prints the wording by verse with no
lemma, so, as with the Addenda, each lemma is the Sixtine words it
replaces, read from Holmes–Parsons' own text, with the marks `Appendix;
lemma not printed`. Its remarks on what the copy lacks in chapters 1, 3
and 4 are in the file's header.

**Conventions used:** as in 1 Esdras. A span over several verses is split
at each verse (`ambiguous: split here by verse`), with a `Tot. com.` line
for each verse wholly lacking. "∧ alterutr. cum intermed." (one of two
like phrases left out with the words between, the print not saying
which) is kept, `ambiguous:`. An overlined numeral is written as printed
with its value in marks. A manuscript named only in parentheses with
"sic infra" is a witness here (2:24, 17:46, 22:22; #423).
"(108. marg. ut Ed.)" is a line for 108's text with the reading and a
`marg.` line with the lemma. A lemma word that stands twice in the verse
is given its number, with `not printed` in marks. A Father cited only for
leaving words out is kept, `ambiguous:`. No margin on these pages is
credited to the Three.

**Faults of the matching, not of the notes:** a lemma whose words our
verse lacks can land on like words in the next verse (5:16 ἐν
Ἰερουσαλὴμ, 8:22 τοῦ Θεοῦ ἡμῶν, 13:15 καὶ μοχλοὺς, 13:31 ἀναβάσεως,
17:33 ἑκατὸν, 21:13 Καὶ ἀδελφοὶ αὐτοῦ, 22:8 αὐτῶν, 22:22 τῶν πατριῶν,
22:36 τοῦ αἰνεῖν) or on another name by spelling (4:9 Ἀρχυαῖοι and
Δαυαῖοι, 12:10 and 12:19 Ἀμμωνὶ); Ἀττοὺθ does not find our Ἁτοὺθ. 44's
span at 22:37 is filed whole, not split.

### Measurements

- **Time.** About 4 minutes a leaf for the twelve transcribers (4 or 5
  leaves each, 12–19 minutes an agent); the lead took 31 minutes for the
  survey of both books and 4 leaves.
- **Accuracy.** Leaves 36, 63 and 76 were transcribed again from the
  image and compared line by line: **2 errors in 534 lines** (8:24, 248's
  αδεφλων, printed so; 17:39, 58's Ιουδαε, its ȣ read as ε), both fixed.
  Book-wide, 11 more were fixed: a note filed on both sides of a page
  break (9:7), two "marg. ut Ed." lines, two "sic infra" lines that
  stated a reading the print does not give (2:24, 17:46), a numeral's
  value (17:69), a lemma (17:24), a στ ligature (14:22) and a name in the
  appendix (2:5). Checked: all 58 page breaks from the files and 14 page
  tops on the image, the manuscripts' limits by script, about 120
  corrector, `sic` and margin lines, the numerals, 124 unmatched lemmas,
  the appendix whole against both copies, and the ligature check (51
  hits, 10 read again, 1 slip). Most "sic, nisi" lines, the other 41
  ligature hits and the other page tops were not read again.

## Sirach

Done 2026-12-21 (methods `hp-sir-1`, `hp-sir-2`): copy A leaves 171–231 of
vol. V, the prologue (`sir-prol`, leaf 171) and the whole book (`sir`,
leaves 172–231), with the Addenda's block for the prologue (leaves
361–362: 234). Copy B is `Vol5-07-Sirach.pdf` (76 pages: preface on 3,
prologue on 5, text on 6–75). Its pages 24–33 are a second shot of pages
14–23, so leaf = page + 166 to page 23 and page + 156 from page 34. The
first line of every page was compared in both copies: neither lacks a
page, and copy A repeats none. The book ends with 51:30's notes, no
subscription. The Emendanda (leaf 364) have nothing for Sirach.

**The preface** (leaf 169) lists III, 23, 55, 68 (few readings), 70, 106,
155, 157, 248, 253, 254, 296, 307 and 308. 157 ends at 51:21; 296 lacks
18:18–19:3, 23:3–16, 48:12–49:15 and chapter 51; 307 lacks 21:3–26:29
and ends in 43:33; 308 lacks 18:18–19:3, 23:3–16, 45:15–46:12,
48:12–49:15 and chapter 51. The notes keep every limit. The note at
45:15 gives the gap to 46:12 to 296 as well as 308 (and prints "cap.
xxvi." for xlvi): filed for both as printed, `ambiguous:`. The note at
43:33 puts 307's end at σοφίαν, kept as a remark line. 306 (9:4), 54
(23:1, 35:6), 22 (46:14) and the prologue's 206 are not in the list,
printed so: kept, `ambiguous:`. At 27:22 copy B's "196" is 106 in copy A,
and is filed as 106.

| | Sirach | Prologue |
|---|---|---|
| Leaves | 60 | 3 (1 of notes, 2 of Addenda) |
| Note lines | 5,448 | 109 |
| Rows | 9,587; 9,267 `ok` | 136; 131 `ok` |
| Witnesses | 17 manuscripts (III, 13 minuscules and the doubtful 22, 54 and 306) and 13 Greek Fathers | 12 manuscripts (10 of the list, the doubtful 206, and 234 from the Addenda) |
| Lemmas not our text | 88 of 4,215 (85 unmatched, 3 ambiguous) | 3 of 90 |
| Doubtful print | 151 lines with an `ambiguous:` mark | 26 |

**Numbering.** Holmes–Parsons print chapters 30–36 in the order ours has,
and the notes carry their printed chapter and verse. Their verses are
ours through most of the book: the margin numbers were compared with our
text in every chapter. `sixtineRefs` maps the rest: 1:18 and 1:21–27,
19:5, 19:31 and 20:1, 31:10–26, 32:1–20, 33:1 and 33:6–11, 41:3, 44:24
and 46:6. They number two runs a second time, XXX 16–31 (our 30:25–40)
and XXXVI 12–26 (our 36:17–31): there the notes carry our ref with
`hp-ref: XXX. 16` and the like. Their 7:16 and 7:17 are our 7:16a–b and
7:17a–b, and their 33:13 our 33:13b, found without a mapping. Pluses
that hold verses our text lacks (22:9–10, 24:18, 24:24, 25:12, 248's
long passage after 26:18) are filed under the verse they follow.

**The prologue** is its own book with our line refs 1:1–22 (the print
numbers no verses). The Addenda's 234 is filed on vol. V leaves 361–362
by the Addenda's conventions.

**Conventions used:** as in Wisdom and Proverbs. "Deest totum comma" is a
`Tot. com.` line with `om`; verses that change places are `Tot. com.`
lines with no op and the order in marks (2:7–9, 7:16–17, 27:5–6, 43:24).
A manuscript's chapter heading is a `pr` line; where the print says only
"præmitt. Περι…" it is marked `ambiguous: probably the manuscript's
heading`. The Sixtine's own headings (ΠΕΡΙ ΥΓΙΕΙΑΣ, ΠΕΡΙ ΔΟΥΛΩΝ, ΠΕΡΙ
ΗΓΟΥΜΕΝΩΝ), which our text lacks, are lemmas as printed and stay
unmatched. A Father cited only for leaving words out is kept,
`ambiguous:`. 106's margins by another hand are `marg.` lines. No margin
in the book is credited to the Three. A lemma printed otherwise than
Holmes–Parsons' own text (6:4, 17:23, 36:3, 36:16, 36:26) stays as
printed, `ambiguous:`.

**Faults of the matching, not of the notes:** a word our text divides is
found in part only (διαπαντός, μήποτε, μήπως, ἀναμέσον, πρινὴ); 16:1 μὴ
εὐφραίνου lands in 16:2; a `Tot. com.` line on a verse of theirs that is
two of ours cannot be placed (7:16, 7:17, 46:6); 32:11 ἀνταποδ. ἐστι and
32:18 συντρίψῃ 2° stay unmatched.

### Measurements

- **Time.** About 2 minutes a leaf for the eleven transcribers (5 or 6
  leaves each, 8–13 minutes an agent); the lead took 36 minutes for the
  survey, the prologue, 4 leaves and the Addenda.
- **Accuracy.** Leaves 184, 209 and 222 were transcribed again from the
  image and compared line by line: **no error in 281 lines**. Book-wide,
  4 readings were fixed: three στ ligatures read as σ (5:11 and 30:39,
  εστω) and a corrector's line at 48:3; 30 whole-verse omissions and the
  prologue's 27 were given `om` and `Tot. com.`, and five heading and
  transposition lines were made to agree with the rest. Checked: every
  page top, every mapping entry of chapters 31–33 and both re-numbered
  runs against the page, the manuscripts' limits, about 190 corrector,
  margin and heading lines, 46 of the 85 unmatched lemmas (none wrong),
  the ligature check (26 hits), and the prologue and Addenda files whole.
  Not checked: the Addenda on copy A (its scan is too small to read), and
  a few ligature hits that are ordinary words.

## Job

Done 2026-12-21 (methods `hp-job-1`, `hp-job-2`): copy A leaves 125–189
of vol. III, the whole book with its closing addition (our 42:17a–e), and
the appendix (leaves 190–194). Copy B is `vol3-04-Job.pdf` (text on pages
7–71, leaf = page + 118; pages 72–73 are a second shot of 70–71; the
appendix on pages 74–78, leaf = page + 116). The first line of every text
page was compared in both copies: neither lacks a page. The book ends
with the addition's notes, no subscription. The Addenda (vol. V) have
nothing for Job; the Corrigenda printed at the appendix's end (leaf 194)
are applied: 255 gets its 9:21 reading (one line, `lemma not printed`)
and 261's line at their 40:1 is deleted.

**The preface** (leaves 119–121) lists II, III, 55, 68, 106, 110, 139,
147, 160, 161, 248, 249, 250, 251, 252, 254, 255, 256, 260 and 261 for
the whole book, and with limits 23 (from 30:9), 70 (chapter 42 only),
137, 138, 157, 253, 257, 258 and 259 (the brief's ranges; the notes keep
them, but 157 is cited through 4:3–4:13, inside the gap the preface and
the note at 3:9 give it: kept, `ambiguous:`). Nine numbers not in the
list are printed so in both copies and kept, `ambiguous:`: 119 (1:3), 159
(1:20), 149 (2:9), 457 (14:12), 54 (15:35), 154 (22:30), 247 (29:16),
136 (36:33) and 262 (38:30). Copy B's "259" (18:15), "25?" (17:5) and
"63" (28:5) are 250, 253 and 68 in copy A and are filed so.

| | |
|---|---|
| Leaves | 70 (65 of notes, 5 of appendix) |
| Note lines | 6,698 |
| Rows | 17,318; 16,291 `ok` |
| Witnesses | 38 manuscripts (II, III, 27 minuscules and the nine doubtful numbers) and 17 Greek Fathers |
| Lemmas not our text | 180 of 4,923 (168 unmatched, 12 ambiguous): the Sixtine's wording or word division (διατί, ἱνατί, ἀναμέσον) |
| Doubtful print | 558 lines with an `ambiguous:` mark, 214 of them a Father cited only for leaving words out |

**Numbering.** The notes carry Holmes–Parsons' printed chapter and verse.
Chapters 39–41 follow the Latin division (their 39:31–35 are our 40:1–5,
their 40:1–19 our 40:6–24, their 40:20–27 our 41:1–8, their 41:1 our
41:9–10 with the start of 41:11, their 41:2–25 our 41:11–34), and their
16:5 is the end of our 16:4, so their 16:6–23 are our 16:5–22. Their
23:14 and 23:15 are ours in the other order, and their 35:3–5 our 35:4–6.
Elsewhere a verse of theirs begins or ends a few words off ours:
`sixtineRefs` maps 11:2, 12:5, 15:32, 18:12, 18:20, 19:2, 24:13, 24:18,
30:13, 34:16, 34:24, 34:31, 35:14, 36:4–5, 36:28, 37:13 and 39:27. The
margin numbers were compared with our text in every chapter. Their 2:9
and 42:17 find our lettered verses without a mapping.

**Asterisks.** A manuscript that has words of its own text under a sign
is a line of that manuscript: the reading is the lemma with the mark
`habet sub ※`, or an addition with `sub ※` or `sub ÷` after it; a span
over several verses is split at each verse (`printed … : split at the
verse`). There are 173 such lines, nearly all 248's, with 23, 137, 138,
139, 255 and 256 a few times each. They say only what the print says:
the manuscript has the words, under the sign. A sign in a margin with no
words (161 at 12:18 and 12:23, 23 at 34:10 and 34:12) is a remark line.
The signs of Alex., the printed edition, are left out with it.

**Margins and the appendix.** The appendix gives about 231 notes from the
margins of some twelve manuscripts, most of them readings of Aquila,
Symmachus and Theodotion, with scholia. The notes often print a margin
reading without its credit, so every margin line of the notes (350) was
looked up in the appendix, by its transcriber and again in one pass over
the book with one standard. A margin reading is left out where the note
or the appendix credits the same words to the Three at that lemma, in
that or another manuscript, and named in a `# left out:` line: 16
readings (1:15, 1:16 twice, 4:16, 7:20 twice, 23:16, 26:5, 28:10, 28:19,
29:3, 31:24, 32:2, 38:18, 38:19, 38:27), and with them two remarks on
the Hebrew (1:15 and 6:4). 248's εθορυβησεν at 23:16 is printed in the note
as its text, but the appendix's editor says "Ergo lectio in Codice 248.
est Symmachi": left out. A margin is kept `ambiguous:` where the appendix
credits other words at the same lemma or the same words at another verse
(1:6, 7:18, 8:16, 19:2, 21:4, 38:25 and others). A manuscript's own text
stays where the appendix credits like words to the Three in another
manuscript's margin (256 at 4:15, 21:5, 23:10 and 37:2; 253 at 7:20),
with a mark saying so. From the appendix itself, 58 scholia and margin
readings credited to no one are kept on its leaves, all `ambiguous:`
(II's scholia among them); everything credited, the unsigned copies of
credited readings, and the remarks on the Hebrew are left out, with
counts in each file's header.

**Conventions used:** as in Proverbs. A catena quotation is `Cat. Nic.`
with its author in marks. A Father cited only for leaving words out is
kept, `ambiguous:`. Origen named among manuscripts for their reading is
`ambiguous:`. The Codices Sergii are left out as a version. 106's
margins by another hand are `marg.` lines. A lemma that runs into the
next verse is filed whole under its first verse, `ambiguous:`.

**Faults of the matching, not of the notes:** 15:18 καὶ οὐκ lands in
15:19 (our 15:18 has no καί); a word repeated in the verse and printed
without its number is `ambiguous` (2:11 πρὸς αὐτόν, 28:1 ὅθεν, 42:17
Ἰωβάβ); 42:17 βασιλεύς is matched by spelling to βασιλεῖς.

### Measurements

- **Time.** About 3 minutes a leaf for the twelve transcribers (5 or 6
  leaves each, 11–18 minutes an agent); the appendix took 12 minutes, the
  lead 26 for the survey and 4 leaves.
- **Accuracy.** Leaves 141, 160 and 177 were transcribed again from the
  image and compared line by line: **3 errors in 285 lines** (24:1 III's
  Κυριε, 24:9 256's πολησαι, 36:7 καθιειται), all fixed. Book-wide: a
  στ ligature in a lemma (13:9), a corrector's line for II (33:23), two
  split spans, and 115 lines of Fathers cited for omissions that lacked
  their mark. The margin pass deleted 2 lines, split 1 and marked 11
  more `ambiguous:`; it brought 111 asterisk lines to one form. Checked:
  every page top, 67 unmatched lemmas on the image (none wrong), the
  manuscripts' limits by script, 455 corrector and `sic` lines, about 30
  Father lines and about 45 asterisk lines on the page, and the ligature
  check (5 hits, 1 slip). Not checked: 19 of the mapping's entries on the
  image (placed by the rows tool), the other asterisk lines on the page,
  and margin lines in verses where the appendix has nothing.

## 2 Chronicles

Done 2026-12-21 (methods `hp-2chr-1`, `hp-2chr-2`): copy A leaves 865–943
of vol. II, the whole book (1:1–36:23), the appendix (leaf 945) and the
block for 1:1–17 in the vol. II Addenda (leaf 950). Copy B is
`vol2-10-2Chronicles.pdf` (leaf = page + 862). The first line of every
text page was compared in both copies: neither lacks or repeats a page.
The book ends at 36:23 with no subscription, and the Prayer of Manasseh
is not printed. The Emendanda on leaf 950 are applied: at 25:4 "29" is
19, at 25:27 the lemma is αὐτῷ ἐπίθεσιν, and at 26:12 108's των αρχοντων
replaces the lemma ("præmitt." deleted).

**The preface** is 1 Chronicles' (one for both books). It lists II, III,
XI, 19, 44, 52, 55, 56, 60, 64, 68, 71, 74, 93, 106, 107, 108, 119, 120,
121, 134, 144, 158, 236 and 243. In this book 44 lacks 29:11–14 (four
`Tot. com.` lines), 56 lacks 13:15 to the end and 64 lacks 24:20 ὅτι
ἐγκατελίπετε to 25:17 Δεῦρο καί; 68, 107 and 144 are never cited. 56 is
printed once inside its gap (13:15, "56, 121", three lines), and five
numbers are not in the list: 143 (9:21), 246 (20:16), 118 (23:4), 258
(26:21) and 138 (26:22). All are kept as printed, `ambiguous:`. Copy B's
"168" (20:27) and "68" (21:10) are 108 and 60 in copy A and are filed so.

| | |
|---|---|
| Leaves | 81 (79 of notes, the appendix, the Addenda block) |
| Note lines | 10,378 |
| Rows | 25,164; 21,273 `ok` |
| Witnesses | 29 manuscripts (II, III, XI, 19 minuscules of the list, 125 and 127 from the Addenda, and the five doubtful numbers) and 8 Greek Fathers |
| Lemmas not our text | 714 of 7,015 (682 unmatched, 32 ambiguous): the Sixtine's names, numbers and wording where our text goes with II |
| Doubtful print | 319 lines with an `ambiguous:` mark, 65 of them a Father cited only for leaving words out |

**Numbering.** The notes carry Holmes–Parsons' printed chapter and verse,
and the margin numbers were compared with our text in every chapter.
Chapters begin where ours do. A verse of theirs begins or ends a few
words off ours in eight places: `sixtineRefs` maps 4:22 (runs into our
5:1), 11:22 (into 11:23), 28:3 (begins with the end of our 28:2), 28:16
(into 28:17), 30:11 (into 30:12) and 33:19 (begins with the end of our
33:18). Their 31:5 runs into our 31:6 (ἤνεγκαν οἱ υἱοὶ Ἰσραὴλ καὶ Ἰούδα)
and their 30:19 begins with our 30:18's last word; these are not mapped,
since mapping 31:5 makes more lemmas ambiguous than it places and no
lemma has the ὑπὲρ of 30:19. Our lettered verses (35:19a–d, 36:2a–c,
36:4a, 36:5a–d) stand unnumbered inside their 35:19, 36:2, 36:4 and 36:5
and are found without a mapping. Our 25:17 is three words; nearly all of
their 25:17 is text ours lacks.

**Margins and the appendix.** The appendix (30 notes, all from 108's
margin but those of Theodoret and the editions) credits readings to
Symmachus and Theodotion at eight places and gives one of ἄλλος from
Montfaucon; all are left out. The 68 margin lines of the notes were
looked up in it: three of 243's at 27:3 carry the ἄλλος reading and are
left out; a manuscript's own text with words the appendix credits (71 at
15:3, 108 at 23:13 and 26:5, and the text lines at 27:3) stays, with a
mark saying so; 243's margin at 33:14, like the ἄλλος words but at
another verse, is kept `ambiguous:`. From the appendix itself 14
scholia and notes of 108 credited to no one and 4 places of Theodoret
are kept on its leaf, all `ambiguous:`, for the owner.

**Conventions used:** as in Job and 1–4 Kingdoms. The Codices Sergii
(Armenian) and the Old Latin are left out as versions. Theodoret quoted
from the Catena Nicephori is `Cat. Nic.` with his name in marks (25
rows). A Father cited only for leaving words out is kept, `ambiguous:`.
A "sic infra" manuscript in parentheses is a witness here (243 at 33:20
among them; #423). An "alterutr." omission, where the print does not say which of
two like words goes, is kept `ambiguous:`. The Addenda block prints its
lemmas; its marks begin `Addenda`. The Addenda's readings of the Codex
Meermani at 33:11–22 (17 notes, with the Prayer of Manasseh after
33:13) are not taken: the codex has no number.

**Faults of the matching, not of the notes:** 6:40 and 7:15 Καὶ νῦν land
in the next verse (ours lack the καί), 32:16 τὸν Κύριον Θεὸν in 32:17,
33:17 Κυρίῳ Θεῷ in 33:16, and Υἱὸς at 27:1 and 28:1 in the verse before;
20:14 Βαναίου is matched by spelling to Μανθανίου, 20:17 αὔριον
ἐξελθεῖν to αὐτόν ἐξελθεῖν and 23:13 καὶ οἱ ἄρχοντες to καὶ οἱ ᾄδοντες;
ἀναμέσον printed as one word is unmatched.

### Measurements

- **Time.** About 3 minutes a leaf for the fifteen transcribers (5 leaves
  each, 10–17 minutes an agent).
- **Accuracy.** Leaves 885, 912 and 934 were transcribed again from the
  image and compared line by line, and the Addenda block was read against
  the page: **1 error in 476 lines** (25:1, II's Ιωνακ filed as Ιωναα),
  fixed. Book-wide: one note filed on two leaves (10:11), three margin
  lines the appendix credits to ἄλλος, one text line marked as a margin
  (28:20), and the wording of the Father, corrector and numeral marks
  brought to one form. Checked: all 78 page joins, every witness against
  the list and limits by script, 58 unmatched lemmas on the image (none
  wrong), the ligature check (48 hits, no slip), every margin line
  against the appendix. Not checked: the corrector lines on the page, and
  118, 258 and 138 a third time (copy A is smudged there).

## 1 Maccabees

Done 2026-12-21 (methods `hp-1macc-1`, `hp-1macc-2`): copy A leaves
239–297 of vol. V, the whole book (1:1–16:24), with the Addenda (leaf
362: 125 and 234 in chapter 1, 107 lines, their lemmas supplied from
Holmes–Parsons' own text). Copy B is `Vol5-08-1Maccabees.pdf` (88 pages).
It has four misplaced pages of Sirach (4–7) and shoots some pages two or
three times, so its page is leaf − 226 for leaves 239–247, leaf − 218 for
248–252 and leaf − 210 for 253–297. The first line of every page was
compared in both copies: neither lacks a page. The book ends at 16:24
with no subscription; there is no appendix, and the Emendanda have
nothing for it.

**The preface** (leaf 237, to 1–3 Maccabees) gives for this book III, 19,
23, 44, 52, 55, 62, 64, 71, 74, 93 and 106 whole; 56 to 10:15 (it lacks
10:16 to 2 Maccabees 5:10); 134 from 11:33; 243 without 9:63–15:4; 107
is not collated (it agrees with 106). The notes keep every limit. One
number is not in the list: 109 at 12:26 ("23, 109", so in both copies),
kept `ambiguous:`. The only Father is Theodoret, in chapter 1.

| | |
|---|---|
| Leaves | 60 (59 of notes and the Addenda block) |
| Note lines | 6,674 |
| Rows | 11,006; 8,697 `ok` |
| Witnesses | 18 manuscripts (III, 14 minuscules of the list, 125 and 234 from the Addenda, and the doubtful 109) and Theodoret |
| Lemmas not our text | 520 of 4,838 (517 unmatched, 3 ambiguous): the Sixtine's wording where ours differs, and lemmas cut short with "&c." |
| Doubtful print | 147 lines with an `ambiguous:` mark |

**Numbering.** The notes carry Holmes–Parsons' printed chapter and verse.
Chapters begin and end where ours do, and the margin numbers were
compared with our text through every chapter. Three verses of theirs
begin a few words earlier than ours, and `sixtineRefs` maps them: 9:13
(Καὶ ἐσάλπισαν οἱ παρὰ Ἰούδα, the end of our 9:12), 9:67 (Καὶ ἐξήρξατο
τύπτειν, the end of our 9:66) and 14:27 (Καὶ κατέγραψαν ἐν δέλτοις
χαλκαῖς, inside our 14:26).

**Conventions used:** as in 2 Maccabees. The Old Latin ("Vet. Lat. ex MS.
S. Germ."), the Vulgate and the Codices Sergii are left out as versions,
the editions with them. 71 lacks many passages: a span over several
verses is split at each verse, a whole verse inside it being a `Tot.
com.` line (52 such lines in the book). "Initium hujus com. deest 19"
(four times) is the line `Initium commatis`, `ambiguous:`, since the
print does not say how much is lacking. A corrected reading whose first
hand is printed with "olim" is two lines. A misprinted lemma stays as
printed with "sic" (4:27, 10:44, 14:27, 14:28, 15:2, 16:14 and
others). The 12 margin readings (56, 64, 106, 134) are credited to no
one. At 13:30 the two copies differ in one letter of 52's reading (copy
B εποιητε, copy A εποιησε): filed as copy A has it, with a mark.

**Faults of the matching, not of the notes:** 1:2 τῆς γῆς, 1:61
ἐθανάτωσαν, 5:61 Ἰσραὴλ, 14:10 τῆς γῆς and 14:40 οἱ Ἰουδαῖοι land in a
neighboring verse (ours lack the word in its own verse); 6:20 ἐπ' αὐτοὺς
1° is matched to our only one, which is their second; 12:45 τὰς λοιπὰς
is matched by spelling to τὰ λοιπὰ and 13:17 μήποτε ἔχθραν to ποτε
ἔχθραν; lemmas ending "&c. ad fin. com." whose first word is spelled
otherwise than ours stay unmatched.

### Measurements

- **Time.** About 3 minutes a leaf for the eleven transcribers (5 leaves
  each, 12–18 minutes an agent); the lead took 29 minutes for the survey,
  4 leaves and the Addenda block.
- **Accuracy.** Leaves 254, 270 and 289 were transcribed again from the
  image and compared line by line, and the Addenda block was read against
  the page: **no error in 456 lines**. Book-wide: one half of a split
  span filed on two leaves (7:9), one corrector line that lacked its
  second line (7:40), the reading at 13:30, and the forms of the
  "Initium" lines and of eight split spans brought to one. Checked: all
  58 page joins, every witness against the list and limits by script, 54
  unmatched lemmas on the image (none wrong), the ligature check (7 hits,
  no slip), all 12 margin lines. Not checked: the corrector and "sic"
  lines one by one on copy A, and whether every `# left out:` header
  names every version on its page.

## 1 Chronicles

Done 2026-12-22 (methods `hp-1chr-1`, `hp-1chr-2`): copy A leaves 777–861
of vol. II, the whole book (1:1–29:30) and its one-page appendix, with
the Addenda (leaf 950: 125 and 127 at 1:5–1:50, 31 lines). Copy B is
`vol2-09-1Chronicles.pdf` (89 pages); its page is leaf − 772 throughout,
and neither copy lacks or repeats a page. The book ends at 29:30 with no
subscription. The Emendanda have nothing for it. Leaf 861 ends with two
corrigenda to 4 Kingdoms: the one that touches a note (21:12, Cyril's
ἰδὼ to be read ἰδοῦ) is applied in `notes/4kgdms/v2-0748.tsv` with a
mark; the other corrects Hebrew in that book's appendix.

**The preface** (leaf 775, to both books of Chronicles) gives II, III,
XI, 19, 44, 52, 55, 56, 60, 64, 68, 71, 74, 93, 106, 107, 108, 119, 120,
121, 134, 144, 158, 236 and 243. In this book 60 lacks 12:31–21:16, 71
lacks 25:9 to the end of the chapter, 26:1–11 and 26:20–25, 93 lacks
1:45–2:29 and 121 has 25:7–24 erased. III is cited only from chapter 6
on (80 lines), 107 in 55 lines and 68 never. Four numbers are not in the
list: 234 at 2:18, 109 at 15:16, 136 at 24:4 and 131 at 24:25, each kept
`ambiguous:` as printed. Inside a gap stand 60 at 12:31 (its first
verse) and 121 at 25:7 and 25:24, kept `ambiguous:` too. The Fathers:
Theodoret (189 lines), Origen (19), Athanasius (7), Justin (6), Basil
(4) and Clement of Alexandria (1). The Catena Nicephori is a witness
once (21:1, cited with Theodoret's question on 2 Kingdoms); "Cf. eund.
in Cat. Nic." after a citation of Theodoret (15:15, 15:27) is only a
remark in the marks.

| | |
|---|---|
| Leaves | 86 (84 of notes, the appendix and the Addenda block) |
| Note lines | 15,480 |
| Rows | 37,294; 29,116 `ok` |
| Witnesses | 30 manuscripts (II, III, XI, 21 minuscules of the list, 125 and 127 from the Addenda, and the doubtful 109, 131, 136 and 234), six Fathers and the catena |
| Lemmas not our text | 2,809 lemmas (1,146 unmatched, 1,608 by spelling, 34 found in a neighboring verse, 21 ambiguous): above all the Sixtine's names, where ours are Vaticanus's |
| Doubtful print | 683 lines with an `ambiguous:` mark |

**Numbering.** The notes carry Holmes–Parsons' printed chapter and verse.
All 29 chapters begin where ours do, and the margin numbers were compared
with our text through every chapter. `sixtineRefs` maps two verses that
begin a few words earlier than ours: 4:37 (Καὶ Ζουζὰ υἱὸς Σαφαΐ, the end
of our 4:36) and 6:46 (Υἱοῦ Ἀμεσσία, the end of our 6:45). Seven more
divide otherwise and are not mapped, since a mapping gained no lemma and
made others ambiguous: 5:5 and 5:6 (each begins at Υἱὸς αὐτοῦ, which
closes our verse before), 16:8 (begins at ᾠδή, the end of our 16:7),
18:11 (begins at Καὶ πάντα τὰ σκεύη, the end of our 18:10), 21:9 (runs
on through λέγων), 27:4 (through ἄρχοντες δυνάμεως) and 28:12 (through
καὶ τῶν καταλυμάτων). The print has verses our text lacks, whose lemmas
stay unmatched: 1:11–16, 1:18–23, 1:48, 6:73 and 16:24. In 24:14–18 the
Sixtine has a name more (Βελγά), so its names stand one place off from
ours. Our 29:30 runs on into what the print counts as 2 Chronicles 1:1.

**The names.** Half the book is lists of names, and the Sixtine's forms
are often far from ours (Ἀπφαίν against Ἐφράιμ, Σικελάγ against Ὠκλά).
Each manuscript's form is written letter by letter as printed. Two
things in the print cannot always be settled and are marked: the italic
κ, shaped like an x and standing where only α makes a word too (115
lines, `ambiguous: the letter after … is the x-shaped κ or an α`;
from leaf 837 on few are marked, so some may be missed there), and the
"]"-shaped stroke read as τ (marked `ambiguous:` only in a name).

**Margins and the appendix.** 82 margin readings are kept as `marg.`
lines (93 has 45, 108 has 25), none of them credited to anyone. The
appendix (leaf 861) credits six readings of 108's margin to the Three
(5:26, 9:1, 11:5, 15:27, 21:10, 29:25): they are left out, and no
`marg.` line carries them. Its 11 kept lines, all `Appendix; …
ambiguous: … for the owner`, are 108's unsigned scholia (9:2, 12:21,
21:1, 23:29, 28:17), 108's text at 23:29 and 29:25, 106's margin at
28:17, 120's doublets at 25:2 and 29:12, and Theodoret at 29:23.

**Conventions used:** as in 2 Chronicles. The Codices Sergii (cited on
most pages of the genealogies), the Vulgate, the Armenian and the Latin
Fathers (Jerome, Augustine, Ambrose, Hilary, Origen's Latin) are left
out, the editions with them. A whole verse lacking is a `Tot. com.` line
(142 in the book); a span over several verses is split at each verse.
"Theod. l. cit." is taken as Theodoret, `ambiguous:`. A manuscript
printed twice in one note with two readings has both lines, marked. The
Addenda's omission by 127 from 1:47 to 1:50 is split by verse.

**Faults of the matching, not of the notes:** the print's 1:17 καὶ
Ἀρφαξὰδ lands on our 1:24 (ours lacks 1:17–23); 2:30 Καὶ υἱοὶ, 13:2 τοῦ
Θεοῦ ἡμῶν, 15:9 αὐτοῦ, 16:29 Κυρίῳ 2°, 19:2 πρὸς Ἀνὰν, 19:3 υἱῶν Ἀμμὼν,
24:31 καὶ οἱ ἄρχοντες, 27:26 Καὶ ἐπὶ τῶν and 28:20 καὶ ἰδοὺ land in a
neighboring verse, ours lacking the words in their own; 8:21 Ἀδαΐα,
8:27 Ἰαρασία and 9:19 υἱὸς Κορέ are matched to another name of the
verse.

### Measurements

- **Time.** 10 to 23 minutes an agent for the twenty transcribers (4
  leaves each; the last had the appendix too), so about 4 minutes a
  leaf.
- **Accuracy.** Leaves 786, 806 and 831 were transcribed again from the
  image and compared line by line, and the Addenda block was read against
  the page: **one misread reading and one accent in 629 lines** (2:55
  Κειναιθιοι of 55; the lemma Φασὲκ at 7:33), and two Addenda lemmas
  that named fewer words than 127 leaves out. Book-wide: two more misread
  readings (2:43 Θαφφους of 55, the ligature ȣ; the appendix's 29:12),
  136 at 24:4 given its own line, a Latin letter in a Greek reading
  (leaf 779), and the wording of some 220 marks brought to one form.
  Eight leaves lacked the empty last column on most lines, and two verse
  mappings were kept of eight proposed. Checked: all 83 page joins and
  every witness against the list and limits by script, all 34 "verse"
  and 21 ambiguous lemmas against our text, 25 unmatched lemmas on the
  image (none wrong), the appendix page against the margins. Not
  checked: most of the 174 hits of the ligature check (about 10 looked
  at, no slip; nearly all are genitives of names), 109 at 15:16 and 131
  at 24:25 a second time, most doubtful letters in copy A (its film is
  too dark for the italic on many leaves), and whether every
  `# left out:` header names every version on its page.

## Leviticus

Done 2026-12-22 (methods `hp-lev-1`, `hp-lev-2`): copy A leaves 405–518
of vol. I, the whole book (1:1–27:34) and its two-page appendix, with the
Addenda (leaf 834, 198 lines). Copy B is `vol1-03-Leviticus.pdf` (120
pages); its page is leaf − 400 for pages 5–115, its pages 116–117 repeat
114–115, page 118 is leaf 516 and the appendix is pages 119–120. The
book ends at 27:34 with no subscription. After 27:34, leaf 516 prints a
block for the lectionaries 37 and 61 at 26:3–24 with no lemmas: its 30
lines carry lemmas supplied from the print's text and marks that say
where they stand. The Emendanda correct two notes (15:5, 16:19) and one
lemma (3:2), applied with a mark; their entries for 13:55 and 17:5 mend
only the printed text.

**The preface** (leaves 403–404) gives II, III, IV, V, VII, X, XI, 15,
16, 18, 19, 29, 30, 32, 37, 52–59, 61, 64, 71–77, 82–85, 106, 108, 118,
128–131, 133, 134 and 136. Its limits: IV begins at 4:27 and lacks
13:17–24:9 and 27:16 to the end; V lacks 4:26–13:49, 14:6–32,
14:49–16:29, 17:10–18:28 and 19:36 to the end; VII has 9:19–10:14 from a
later hand; XI begins in 13:59; 15 lacks 23:41–24:23 and 25:43–26:8; 57
lacks 4:34–6:2 and 23:27 to the end; 84 lacks 6:2–14:10, 19:37–20:25
and 26:37–27:20; 134 lacks 15:13–16:6; 37 has only 26:3–24 and 61 only
26:3–6; 133 is Vossius' excerpts and 136 fragments. For 73 the preface
prints a loss from 11:44 to 13:1 and another "a cap. xiii, 27, ad xviii,
38". Chapter 18 has 30 verses, and the notes cite 73 nowhere in 13:27–38
and all through 13:39–18:30, so "xviii" is read as a misprint for xiii
(the coordinator's reading; for the owner), and 73's lines there carry
no mark. A lacuna the preface or a note announces gives no lines, only a
header remark on its leaf. One number is outside the list: 89 at 4:9,
printed "89, 129" in both copies, kept `ambiguous:`. Copy B misprints or
blots two numbers that copy A settles (9:19, 130; 10:18, 128). The
Fathers: Cyril (513 rows), John of Damascus (109), Eusebius (71),
Theodoret (68), Chrysostom (42), Origen (41), Basil (22), Methodius
(21), Clement of Alexandria (17), Antiochus (14), Athanasius (11), the
Apostolic Constitutions (7), Epiphanius (4), Justin (4), Barnabas,
Maximus and Isidore of Pelusium (3 each), Severian and Euthymius (1
each); `Maxim.` and `Euthym.` are new to `GREEK_FATHERS`. The Catena
Nicephori is a witness in 1,131 rows; where it gives a reading under a
Father's name (86 lines, Theodoret and Procopius most often, 11 of an
"Incertus") the witness is `Cat. Nic.` and the marks name the Father.
Hesychius on Leviticus is Latin and is left out throughout.

| | |
|---|---|
| Leaves | 115 (112 of notes, 2 of appendix and the Addenda block) |
| Note lines | 13,219 |
| Rows | 40,532; 36,692 `ok` |
| Witnesses | 52 manuscripts (II, III, IV, V, VII, X, XI and 45 minuscules, among them 44, 46, 125, 126 and 127 from the Addenda and the doubtful 89), 19 Fathers and the catena |
| Lemmas not our text | 3,705 lemmas (438 unmatched, 2,862 by spelling, 307 in another verse, 98 ambiguous) |
| Doubtful print | 1,306 lines with an `ambiguous:` mark (339 of them say a span was split by verse) |

**Numbering.** The notes carry Holmes–Parsons' printed chapter and
verse. Its chapter 6 runs on to 6:40: its 6:31–40 are our 7:1–10 and its
7:1–28 our 7:11–38, which `sixtineRefs` maps (278 of the 307 "verse"
lemmas). Its 8:11 runs on through καὶ ἡγίασεν αὐτήν, which our text
numbers 8:10b after 8:11, and is mapped to both. Seven more verses
divide otherwise and are not mapped, since a mapping gained no lemma and
made others ambiguous: 1:11 (begins at Καὶ ἐπιθήσει τὴν χεῖρα, the end
of our 1:10), 2:9, 2:11, 3:17, 11:10, 25:53 and 26:1 (begins at Ἐγὼ
Κύριος ὁ Θεὸς ὑμῶν, the end of our 25:55).

**Hexaplaric signs.** IV and V are cited with their asterisks and obeli:
a reading under a sign has marks beginning `sub ※;` (60 lines: IV 29, V
25, 85 4, X and 54 one each) or `sub ÷;` (117 lines: IV 84, V 33). An
obelus printed without its dot is marked `ambiguous:` in one wording.

**Margins and the Three.** Leviticus is the first book done whose
margins (X, 85, 130) are full of Hexaplaric matter, and the notes
themselves often say whose a margin reading is. The rule kept
(coordinator's call, #220; rule 21 in `data/AGENTS.md`):

- a margin reading the note or the appendix credits outright to Aquila,
  Symmachus, Theodotion, οἱ λοιποί, ἄλλος or the Samaritikon is left out
  and named in the leaf's `# left out:` header (11 on the text leaves, 3
  in the appendix);
- where the editor only guesses at such a credit, the line is kept as
  `marg.` with `ambiguous: the editor guesses …; for the owner` (12
  lines);
- a manuscript's own text reading that the editor credits to the Three
  is kept with `ambiguous: the editor credits …; for the owner` (39);
- a margin reading credited to no one is a plain `marg.` line, the
  manuscript's own as in the earlier books; one credited to the Seventy
  is kept `ambiguous:` for the owner (22:11, 24:9, 27:26).

1,353 lines are margin readings (X in 533, 130 in 395, 85 in 329, VII in
44). The appendix (leaves 517–518, 95 notes) is nearly all the Three:
19 of its notes only repeat a margin already in the notes, and its 43
kept lines are marked `Appendix; …; for the owner`.

**Conventions used:** as in 1 Chronicles. The versions, the editions and
the Latin Fathers are left out. A whole verse lacking is a `Tot. com.`
line (147 in the book); a span over several verses is split at each
verse. Words the catena puts in brackets ("uncis includit") are a remark
in the marks, as in Kingdoms. Nine remarks on a manuscript's punctuation
are not filed and are named in a header. A Father cited only for leaving
words out, and an allusion, are marked. A manuscript or the catena
printed twice in one note has both lines, marked.

**Faults of the matching, not of the notes:** 27:28 ἂν is matched to
ἀνθρώπων in our 27:29; 8:30 Μωυσ. lands in 8:31; some twenty single
words (εἰς at 4:5, ἂν at 20:14 and 20:17, ἐστιν at 21:18) land in a
neighboring verse, ours lacking the word in its own. Two places where
our Swete text itself looks wrong came up and are filed apart: 5:18
(`ὑ ἱερεύς`) and 14:40 (no ἐν οἷς).

### Measurements

- **Time.** About 44 minutes for the lead (4 pilot leaves, the brief and
  the mapping) and 13 to 36 minutes an agent for the 28 transcribers (4
  leaves each), so about 6 minutes a leaf: the notes are denser than
  those of Chronicles and the margins need judgment.
- **Accuracy.** Leaves 419, 455 and 498 were transcribed again from the
  image and compared line by line: **no error in 1,131 lines**. The
  Addenda block was read against the page: every reading and witness
  right, but 34 of its 123 supplied lemmas did not follow the print's
  text and were mended. Book-wide: one ligature slip in eight lines of
  chapter 20 (θανατούσθω read with ε for ου), one note lost at a page
  join (26:18), 33 lacuna lines turned into header remarks, 14 "uncis"
  lines, 65 `Tot. com.` lines and some 400 marks brought to one form,
  and 136 needless marks on 73 removed. A separate pass made the margin
  rule above uniform (33 lines removed, 7 restored). Seven verse mappings
  were proposed and one kept beside the chapter 6–7 numbering. Checked:
  all 111 page joins and every witness against the list and limits by
  script, 64 unmatched lemmas against the print's text on the image
  (none wrong), 17 doubtful letters in both copies (9 settled). Not
  checked: most page joins on the image, the grounds of many margin
  decisions beyond the transcribers' marks, two hits of the ligature
  check (25:11, 26:30), and whether every `# left out:` header names
  every version on its page.

## The Twelve Prophets

Done 2026-12-22 (methods `hp-twelve-1`, `hp-twelve-2`): copy A leaves
539–654 of vol. IV, all twelve books and their four-page appendix, each
book's notes in its own directory (`notes/hos/` … `notes/mal/`) under the
leaf's number. Holmes–Parsons prints the books in our order and starts
each on a new page, so no leaf holds two books:

| Book | Leaves | Note lines | Rows (`ok`) |
|---|---|---|---|
| Hosea | 539–557 | 2,218 | 6,542 (6,140) |
| Amos | 558–572 | 1,774 | 5,325 (4,841) |
| Micah | 573–584, appendix 651–652 | 1,708 | 4,723 (4,351) |
| Joel | 585–591, appendix 652 | 756 | 2,145 (1,928) |
| Obadiah | 592–594, appendix 653 | 282 | 938 (806) |
| Jonah | 595–599 | 552 | 1,920 (1,622) |
| Nahum | 600–604 | 488 | 1,504 (1,464) |
| Habakkuk | 605–610, appendix 653 | 762 | 2,162 (2,054) |
| Zephaniah | 611–616, appendix 653 | 534 | 1,753 (1,614) |
| Haggai | 617–620 | 384 | 1,215 (1,108) |
| Zechariah | 621–623, 626–643, appendix 653–654 | 2,280 | 6,959 (6,331) |
| Malachi | 644–650 | 743 | 1,959 (1,829) |

Copy B is `vol4-06-MinorProphets.pdf` (128 pages). Its page is leaf − 534
for pages 5–21, leaf − 524 for pages 32–99 and leaf − 526 for pages
100–124; it repeats pages 12–21 as pages 22–31. Copy A shot leaves
622–623 twice (624–625 have no file) and has a half-title of Hosea (leaf
533) that copy B lacks. The vol. III–V Addenda have no block for any of
the Twelve, and vol. IV has no corrigenda after them.

| | |
|---|---|
| Leaves | 118 files: 110 leaves of notes and 8 files from the 4 appendix leaves |
| Note lines | 12,481 |
| Rows | 37,145; 34,088 `ok` |
| Witnesses | 50 manuscript numbers (III, VII, XII, 36 minuscules of the list, 37 from the appendix and eleven numbers outside the list), 18 Fathers and the catena |
| Lemmas not our text | 1,621 lemmas (290 unmatched, 894 by spelling, 375 in another verse, nearly all by the numbering below, 62 ambiguous) |
| Doubtful print | 823 lines with an `ambiguous:` mark |

**The preface** (leaves 537–538) gives III, VII, XII, 22, 23, 26, 36, 40,
42, 45, 49, 51, 61, 62, 68, 70, 86, 87, 91, 95, 97, 105, 106, 114, 130,
132, 147, 153, 185, 198, 228, 231, 233, 238, 239, 240, 310 and 311. VII
has only Malachi 1:10–2:15; 45 is a lectionary, cited in Micah, Joel,
Jonah and Zechariah; 61 has few readings; 70 was collated for Habakkuk
only; 105 begins at Hosea 9:4 and has lost leaves at 9:7–10 and 10:6–9;
153 lacks Zechariah; 198 lacks Malachi from 2:12; 228 has Hosea 6:6–12
in its margin and lacks the rest to 7:10; 231 begins at Zechariah 12:13;
240 is a catena that passes over verses, and lacks the end of Zechariah
14. No manuscript is cited inside its gap. Eleven numbers are outside
the list, each printed so and kept on a line of its own, `ambiguous: <n>
is not in the preface's list for the Twelve; for the owner`: 44 (Hosea
1:9), 53 (2:23), 21 (11:1), 340 (12:10), 24 (13:2), 93 (Amos 4:4), 138
(Micah 7:1), 230 (Obadiah 1:13), 439 (Zephaniah 1:5), 333 (Zechariah
6:7) and 60 (Malachi 1:8). Some are surely misprints (439 is no
manuscript's number); none is guessed at. At Malachi 3:1 a number
printed "9-" in both copies is filed as 97, marked.

The Fathers, by rows: Cyril, Chrysostom, Theophylact (cited in Hosea,
Jonah, Nahum and Habakkuk, and in the appendix for Micah), Eusebius,
Justin, Theodoret, Basil, Origen (only where the note prints his Greek),
Athanasius, Didymus, the Apostolic Constitutions, Clement of Alexandria,
Gregory of Nyssa, Isidore of Pelusium, Ignatius, Barnabas, Clement of
Rome and Irenaeus. The Catena Nicephori is a witness in 54 lines, each
naming its Father in the marks (Procopius most often, also Gennadius,
Apollinaris, Nilus, Theodore of Mopsuestia). Left out with the versions
and editions: the Codices Sergii, Jacob of Nisibis, Philo, the
Euchologion, "Bredencamp" (cited with the Armenian edition), and the
Latin Fathers.

**Numbering.** The notes carry Holmes–Parsons' printed chapter and
verse. `sixtineRefs` maps the chapters where its count runs one ahead of
ours: Hosea 6:2–12 (our 6:1–11), Hosea 14 (its 14:1 is our 13:16), Amos
6:10–15 (our 6:9–14), Jonah 2 (its 2:1 is our 1:17), Haggai 2 (its 2:1
is our 1:15) and Zechariah 3:3–11 (our 3:2–10). Malachi 4 is printed in
the order 1, 2, 3, 5, 6, 4, which is ours. Nine more verses begin or end
a few words off and are not mapped, since a mapping gained no lemma (six
were tried): Amos 3:13 (begins at Ἱερεῖς, the end of our 3:12), Amos
7:17 (runs on through οὕτως ἔδειξέ μοι Κύριος, the opening of our 8:1)
and 8:2 (begins inside our 8:1), Nahum 2:1 (begins at ἐξῆρται, the end
of our 1:15), Habakkuk 1:15 (runs on into our 1:16) and 3:11 (begins at
Ἐπήρθη, the end of our 3:10), Zephaniah 1:15 (begins at Δυνατή, the end
of our 1:14) and 3:19 (runs on through καὶ καταισχυνθήσονται), and
Malachi 3:10 (begins at Τὸ ἔτος συνετελέσθη, the end of our 3:9).

**Gaps and whole verses.** A loss the print gives a cause for (a lost
leaf, the end of a codex, a gap the preface describes) is a header
remark on its leaf with no lines. A plain "desunt" or "∧" over whole
verses is one `Tot. com.` line a verse (115 in the Twelve), and so are
the verses the catena 240 passes over: whether a catena's silence is a
reading is for the owner.

**Margins, signs and the appendix.** 387 lines are margin readings (86
has the most, then XII and 228); none in the notes is credited to the
Three, so all are plain `marg.` lines. A reading under an asterisk or
obelus has marks beginning `sub ※;` or `sub ÷;` (22, 23, 238, 130, 114;
22 lines); 22's wavy sign at Amos 7:16–17 is kept `ambiguous:`. The
appendix (leaves 651–654) is mostly Aquila, Symmachus, Theodotion and
the Quinta from 86's margins, all left out. Its Greek evidence is kept
(coordinator's call, #220), 243 lines with marks beginning `Appendix;`:
Theophylact's excerpts on Micah (157 lines), the readings of 37 (Moscow
31: Joel 2:23–31, Zephaniah 3:14–19, Zechariah 9:9–15 and 14:4–11), the
second collation of 70 for Habakkuk (40 lines; where it contradicts what
the notes cite for 70, at 1:13, 2:5 and 2:14, both stand, marked for the
owner), and eight margins of XII credited to the Seventy, `ambiguous:`
for the owner. Where the appendix prints no lemma, the lemma is the
words of Holmes–Parsons' own text, marked `lemma not printed`.

**Conventions used:** as in Leviticus. Words written above the line by
another hand ("supra script.") are filed as printed with one
`ambiguous:` wording, the print not saying whether they replace or add.
"Marg. ut in Ed." is read as the text having the reading and the margin
agreeing with the edition. A gloss the note gives only in Latin (106 at
Amos 6:1 and 8:7, Jonah 3:4) has no line. The two long free renderings
of Habakkuk 3 in 23, 62, 86 and 147 (3:5–7 and 3:9–19) are split at the
verses by their sense, every line marked. The title notes of Nahum and
Habakkuk are filed at 1:1 with `hp-ref: title of the book`.

**Faults of the matching, not of the notes:** the Sixtine's words
written as one (Διατοῦτο, ἱνατί, ἀναμέσον, τοπρωΐ, ἐπιτοαυτό) and its
numbers written out against our numerals stay unmatched; a lemma ending
"&c. ad fin. com." sometimes fails where its first words match; the
title lines of Nahum and Habakkuk match the prophet's name in 1:1; at
Obadiah 1:14 αὐτοῦ 2° lands on the third αὐτοῦ of our verse, the Sixtine
having two.

### Measurements

- **Time.** About 2½ hours for the lead (the page map, the numbering of
  all twelve books, 4 pilot leaves and the brief) and 9 to 14 minutes an
  agent for 26 transcribers of 4 leaves each, so about 3 minutes a leaf,
  half of Leviticus's: the pages hold fewer notes. The appendix took one
  agent 25 minutes.
- **Accuracy.** Six leaves (549, 565, 581, 609, 638, 646) were
  transcribed again from the image and compared line by line: **one
  misread reading and one note lost at a page join in about 750 lines**
  (Amos 5:18 ουαι read as και, the ligature ȣ; Habakkuk 3:3 πλήρης ἡ
  γῆ). All 243 appendix lines were read against the page with no error.
  Book-wide, two passes re-read some 170 notes on 18 other leaves and
  about 60 unmatched lemmas on the image: two more ligature slips (Amos
  1:11 τους αδελφους, Zechariah 9:14 σαλπιγγιει), one misfiled lemma
  (Micah 5:2) and one reading filed as a remark (Haggai 1:6). Checked:
  every page join on the image, every witness against the list and
  limits by script, the eleven outside numbers on copy B (six in copy A
  too). Not checked: most leaves against copy A, the appendix's supplied
  lemmas after Micah 2:1, and whether every `# left out:` header names
  every version on its page.

## Ezekiel

Done 2026-12-22 (methods `hp-ezek-1`, `hp-ezek-2`): copy A leaves 319–438
of vol. IV, the whole book (48 chapters), its appendix (leaves 439–447)
and the Addenda block for 132 (vol. V leaf 361: 1:10–2:10, 43:27, 44:2–4).
Copy B is `vol4-04-Ezekiel.pdf` (132 pages): its page is leaf − 314 for
pages 5–27 and leaf − 316 for pages 28–131. It lacks leaves 342–343
(13:10–14:7), which were read from copy A alone. It repeats no page.

| | |
|---|---|
| Leaves | 129 files: 120 leaves of notes, 8 from the appendix (leaf 442 has no Greek evidence to take) and the Addenda |
| Note lines | 14,489 (55 from the appendix, 20 from the Addenda) |
| Rows | 44,798; 42,011 `ok` |
| Witnesses | 35 manuscript numbers (III, XII, 24 minuscules of the list, 37, 132 and 234 from the appendix and Addenda, and six numbers outside the list), 14 Fathers and the catena |
| Lemmas not our text | 1,296 (853 by spelling, 362 unmatched, 57 in another verse, 24 ambiguous) |
| Doubtful print | 332 lines with an `ambiguous:` mark |

**The preface** (leaf 317) gives III, XII, 22, 23, 26, 36, 42, 48, 49,
51, 62, 68, 86, 87, 88, 90, 91, 106, 147, 198, 228, 231, 233, 238, 239
and 306. 86 lacks 14:1–16:49 and ends at 34:15;
91 lacks 47:12 to the end; 198 lacks 2:8–38:8 and ends at 48:2; 231
begins at 1:5. No manuscript is cited inside its gap. Six numbers are
outside the list, each printed so in both copies and kept on a line of
its own, `ambiguous:` for the owner: 33 (12:3), 32 (16:31), 236 (16:45),
52 (20:43), 46 (30:16) and 107 (37:16).

The Fathers, by rows: Cyril, Theodoret, Origen (only where the note
prints his Greek), Chrysostom, the Apostolic Constitutions, Eusebius,
Clement of Alexandria, Justin, Basil, Didymus, Athanasius, Isidore of
Pelusium, Clement of Rome and Gregory of Nyssa. The Catena Nicephori is a
witness in 4 lines.

**Numbering.** `sixtineRefs` maps ten verses whose bounds are not ours:
2:1, 7:5, 12:1 (it numbers no 12:2), 27:18, 32:19, 32:20, 32:23, 33:27 (it
prints no 33:25–26), 40:30 and 46:2. Chapter 7 is printed 1, 2, 3, 7, 8,
9, 3, 4, 5, 10. 14:22 and 27:9 are mapped to themselves: their notes are
on words our text has only in the neighboring verse, where the matcher
would otherwise put them. Eight more verses divide a few words off and
are not mapped, since a mapping gained no lemma: 12:4, 21:19, 24:13,
27:32, 41:23, 46:22, 47:4 and (not tried) 16:45.

**Margins, signs and the appendix.** 483 lines have a margin in their
marks (XII in 152, 238 in 91, 86 in 77, 87 in 64). 397 lines stand under an
asterisk (88 in most, then XII) and 24 under an obelus, which the print
draws for 88 as a wavy bar. Words the print says stand only in a margin
("leguntur in marg.", "adscript. marg.") are filed as omitted from the
text, with a mark; 36 so has the whole of 40:31–33. The appendix is
nearly all the Three, left out and named in the headers. Its Greek
evidence is kept, marked `Appendix;`: the readings of 37 (chapters 1, 2,
36, 37, 44) and 234 (chapter 1), 17 margins credited to the Seventy
(`Ο.`, sometimes with the Three), and margins with no name or under the
unexplained sigla `Π.` (23:15, 24:14) and `Δ. γρ.` (16:32), all for the
owner.

**Conventions used:** as in the Twelve, and:

- an omission that runs over several verses is filed once, at its first
  verse, with a mark (Leviticus splits them);
- "bis script." gives the word twice as the reading, and "semel tantum"
  gives it once;
- manuscripts in parentheses with "sic infra", "sic alibi" or "sic com.
  18" (45:15) are witnesses here, by the rule under Format (#423). The
  nine of 45:15 read so at 45:18 too, where the print does not repeat
  them; they are filed at 45:15 only;
- the Emendanda are applied at 18:23, 21:11, 24:20 and 27:27. Their entry
  for 21:22 corrects a word that stands only in the note on 21:11, where
  it is applied.

The breathings printed on manuscript readings are kept on some leaves and
dropped on most; the matching ignores them.

**For the owner:** a manuscript is cited twice in one note with two
readings in about twenty places (62 at 1:13 and 18:20, 23 at 7:6 and 7:13,
147 at 27:22 and others), and both lines are kept, marked. 21:11 and 39:15
print "23, 23", one of which is surely another number (22 at 39:15?). III
is known at 27:24 and 27:30 only through Alex.

**Faults of the matching, not of the notes:** the Sixtine's words written
as one (Διατοῦτο, ἀναμέσον) and its numbers written out stay unmatched,
as do most lemmas that span into the next verse.

### Measurements

- **Time.** About 9 to 24 minutes an agent for the transcribers (6 leaves
  each), so 2 to 4 minutes a leaf.
- **Accuracy.** Leaves 325, 342, 389, 409, 420 and 431, the Addenda and
  two leaves of the appendix were transcribed again from the image and
  compared line by line: **no witness number misread, two readings
  written wrongly and one line missing in about 715 lines** (42:1, 46:7).
  Book-wide, one pass read 19 leaves of the first half whole (2,340
  lines) and found one misread word, with a second at a page join (2:3
  ἀπιστήσαντα, 9:8 τους); the other compared some 1,100 lines of the
  second half and found no misreading. The parenthesized "sic infra"
  manuscripts were first taken out as witnesses and put back with #423.
  Checked
  by script: every witness against the list and gaps, and the ligature
  check. Not checked: about half the leaves beyond their joins and spots,
  most leaves against copy A, and whether every `# left out:` header names
  every version on its page.

## Joshua

Done 2026-12-22 (methods `hp-josh-1`, `hp-josh-2`): copy A leaves 13–134
of vol. II, the whole book (24 chapters), its appendix (leaves 135–140)
and its Addenda (leaf 946: 125, 126 and 127 in chapter 1, 61 at 3:15–17,
108 at 24:6–33). Copy B is `vol2-02-Joshua.pdf` (136 pages): its page is
leaf − 6 up to page 93 and leaf − 4 from page 96; pages 94–95 repeat
92–93. Neither copy lacks a page.

| | |
|---|---|
| Leaves | 129 files: 122 leaves of notes, 6 from the appendix and the Addenda |
| Note lines | 18,031 (235 from the appendix, 102 from the Addenda) |
| Rows | 57,949; 53,268 `ok` |
| Witnesses | 54 manuscript numbers (45 of the preface's 47, four from the Addenda and five outside the list), 14 Fathers and the catena |
| Lemmas not our text | 2,343 (1,546 by spelling, 531 unmatched, 229 in another verse, 37 ambiguous) |
| Doubtful print | 264 lines with an `ambiguous:` mark |

**The preface** (leaves 7–9) gives II, III, IV, VII, X, XI, 15, 16, 18,
19, 28, 29, 30, 44, 52–59, 63, 64, 68, 71, 72, 74–77, 82, 84, 85, 106,
107, 108, 118, 120, 121, 128, 131, 134, 144, 209, 236 and 237. 68 was not
collated (it has 121's text) and 72 is never cited (it has 29's). IV has
only chapters 10–18; VII ends in 12:12 and has gaps in chapters 2, 4 and
5; X lacks 10:6–22:34; 28 ends at 1:10; 53, 55 and 118 have gaps; 107 is
cited only at 15:1–3 and from 15:20, and in the title's note. **108 is
not cited in the notes on chapter 24**, by the editors' oversight: its
readings there are in the Addenda, and only where it differs from both 19
and the Complutensian, so its silence there does not mean it agrees with
the Sixtine.

Outside the list, or inside a gap, each printed so and `ambiguous:` for
the owner: 337 (8:15, probably 237), 136 (10:24), 66 (13:27), 226 (19:4,
perhaps 236), 28 (19:15, perhaps 29) and 70 (21:40).

The Catena Nicephori is a witness in 1,558 lines. The Fathers, by lines:
Theodoret, Cyril, Origen (only where the note prints his Greek),
Chrysostom, Justin, Eusebius, Athanasius, Basil, John of Damascus,
Gregory of Nyssa, and the Apostolic Constitutions, Epiphanius,
Didymus and the Clementine Homilies once each.

**Numbering.** `sixtineRefs` maps the verses whose bounds are not ours
(5:5, 5:15, 5:16, 6:6, 6:7, 7:18, 12:15, 15:60, 15:62, 18:18, 19:20, 24:4
and 24:6) and all of 21:36–43, where the print numbers on without our
verses (its 21:43 is our 21:45). 6:23, 7:12, 12:7, 13:31 and 21:28 are
mapped to themselves, as in Ezekiel. The notes are placed in the order of
the text (`ORDERED`, as in Esther). Notes are filed under the printed
number: 8:30–35 stand after 9:2, 12:16–22 have no number and are under
12:15, 13:8 is printed twice (the first is marked), 19:48 comes before
19:47, and chapter 24 ends 28, 31, 29, 30, 32, 33. The long passage many
manuscripts have for 20:4–6 is an addition at the end of 20:3.

**Margins, signs and the appendix.** 840 lines have a margin in their
marks (85 in 523, X in 108, 58 in 60, II and VII in 25 each, 121 in 21).
138 lines stand under an asterisk and 75 under an obelus, nearly all in
IV. The appendix is mostly the Three, left out and named in the headers.
Its Greek Fathers and the margins credited to no one are kept, marked
`Appendix;`, with 15 margins credited to the Seventy (`Ο.`).

**Conventions used:** as in Ezekiel. "Sic infra" was read as "so here and
further on" from the start in this book; the rule under Format now says so
for all (#423).

**For the owner:**

- the six numbers above;
- whether 121's ÷ is an obelus or only ties a margin to the text (1:4,
  13:7, 21:35, 23:16);
- "MS. O" at 2:4 (`λινο (MS. O habet λινον)`, so in both copies);
- the margins credited to `Ο.` in the appendix;
- the manuscripts cited twice in one note with two readings (marked);
- at 5:5, whether "in supplem. Cat. Nic." is the catena or its editor.

**Faults of the matching, not of the notes:** the first four καί of 19:20
are matched to our 19:19's first words, βασιλ. 3° and 4° of 12:15 to
12:20–22, ὑμῖν at 23:10 to ὑμῶν, the second λατρεύσατε of 24:14 to
ἐλάτρευσαν, τοὺς Εὐαίους at 11:3 to τοὺς Χετταίους, and the lemma αὐτῆς
1° — τέσσαρες at 21:37 starts too late.

### Measurements

- **Accuracy.** Leaves 18, 37, 57, 66, 93, 104, 121, 133 and 136, the
  Addenda and the note on 20:3 were transcribed again from the image and
  compared line by line: **no witness number misread, one reading written
  wrongly (13:4 απασα), one witness missing (55 at 24:33)** and five slips
  of accent. Three book-wide passes then read 38 leaves against the image,
  some of them in part (about 5,600 lines), and found no wrong number,
  reading or lemma; they changed only the wording of marks.
- Checked by script: every witness against the list and the gaps, and the
  ligature check. Not checked: the other leaves beyond their joins and
  spots, and most leaves against copy A.

## Isaiah

Done 2026-12-22 (methods `hp-isa-1`, `hp-isa-2`): copy A leaves 9–129 of
vol. IV, the whole book (66 chapters), its two appendices (leaves 131–134
and 135–145) and its Addenda (vol. V leaves 360–361: 234 in chapter 1, 132
in chapters 2, 13 and 14). Copy B is `vol4-01-Isaiah.pdf` (138 pages): its
page is the leaf up to 27, leaf − 2 for leaves 30–69, − 4 for 72–73, − 6
for 76–95 and − 8 from 98. It lacks leaves 28–29, 70–71, 74–75 and 96–97,
which were read from copy A alone. Neither copy repeats a page.

| | |
|---|---|
| Leaves | 138 files: 121 leaves of notes, 15 from the appendices and two from the Addenda |
| Note lines | 15,571 (56 from the first appendix, 679 from the second, 38 from the Addenda) |
| Rows | 46,336; 42,444 `ok` |
| Witnesses | 53 manuscript numbers (the preface's 40; 37, 88, 132 and 234 from the appendices and Addenda; nine outside the list), 20 Fathers and the catena |
| Lemmas not our text | 1,638 (1,078 by spelling, 428 unmatched, 75 ambiguous, 57 in another verse) |
| Doubtful print | 659 lines with an `ambiguous:` mark, 479 of them a Father cited only for leaving words out |

**The preface** (leaves 3–5) gives III, VII, VIII, XII, 22, 23, 24, 26,
36, 41, 48, 49, 51, 62, 70, 86, 87, 90, 91, 93, 97, 104, 105, 106, 109,
144, 147, 198, 228, 233, 239 and 301–309. Many are partial: VII has only
5:20–6:10, VIII 30:2–38:1 with a gap, 70 only chapters 15–16, 105 only
63:12–64:5, 303 ends at 6:11, 301 at 30:5, 24 at 38:22 and 104 at 62:11,
and 198 begins at 19:9. 304 and 307 (chapters 1–16) are Basil's
exposition, and so is 308 before chapter 17. **109 and 302 are one codex
collated twice**: both are kept, but they are one witness.

Nine numbers are outside the list, each printed so and `ambiguous:` for the
owner: 288 (1:18), 29 (1:29), 174 (8:9), 92 (13:14), 52 (29:22, where 51
usually stands), 186 (38:12), 232 (45:17, probably 233), 229 (50:4) and
114 (63:6, perhaps 144). Two are cited past their end: 304 (36:5) and 24
(63:1).

The Fathers, by lines: Cyril, Theodoret, Justin, Chrysostom, Eusebius,
Athanasius, Origen and Irenaeus (only where the note prints their Greek),
Clement of Alexandria, Basil, Didymus, Barnabas, the Apostolic
Constitutions, Gregory of Nyssa, Clement of Rome, Isidore of Pelusium,
the letters ascribed to Ignatius (`ambiguous:`), and the Clementine
Epitome, Martyrdom and Homilies once each. The last two are new names in
`GREEK_FATHERS`; with the Homilies, Joshua 23:7 is filed too.

**Numbering.** The print divides 24 verses otherwise than we do.
`sixtineRefs` maps the seven where that places a lemma: 3:21 (it prints no
3:22–23), 23:17, 40:8 (it prints no 40:7), 41:14 and 45:24–26 (our
45:23–25).

**Margins, signs and the appendices.** 590 lines have a margin in their
marks (XII in 339, 86 in 72). 225 stand under an asterisk and 88 under an
obelus. Words that stand only in XII's margin are filed as omitted from
its text, with the print quoted. The notes never name the Three, but the
first appendix credits some of the notes' unnamed readings to them (1:6,
5:14, 16:8, 48:21, 58:5 and 63:3 among others): the notes are filed as
printed. From that appendix come the specimens of 37 and the margins with
no name.

**Codex 88** (the second appendix) is a bare list of readings against the
Roman edition. Our lemma is the Sixtine's words that 88's replace, and the
marks say `lemma not printed`. The editor left out what 88 shares with 87,
so **88's silence proves nothing**. Readings of the Three stand between
88's own. Unlettered words after one of them are filed as 88's: with no
mark after a wide space, and `ambiguous:` after a plain full stop (nine
places). Those joined to it by a dash are left out and named in the
header.

**Conventions used:** as in Joshua, "sic infra" included (#423). "Eadem,
nisi" and "sic, nisi" build on the reading just before; where the print may
mean an earlier one, the marks say so.

**For the owner:**

- the nine numbers outside the list, and 304 and 24 past their end;
- the unnamed readings that the appendix credits to the Three;
- the four readings credited to the Seventy (`οἱ ό`, `Ο.`: 3:17, 22:2,
  37:26, 59:21) and two of "Anonym." (57:13, 66:12) in the appendices;
- the nine unlettered places in 88: 29:13, 34:8, 35:9, 44:9, 52:9, 54:17,
  57:8, 59:8 and 65:10;
- the manuscripts cited twice in one note with two readings (marked).

**Faults of the matching, not of the notes:** οὐκ ἔστιν (ἐν αὐτῷ
ὁλοκληρία) at 1:6 is matched to οὐκ ἔστιν μάλαγμα, since our text lacks the
words; καὶ οὐκ ἔσται ὁ ἀνοίγων at 22:22 to another clause; the span of 7:15
stops short of 7:16; and the words the Sixtine writes as one (Μήποτε,
τοπρωῒ, διαπαντὸς) are matched to their second half.

### Measurements

- **Accuracy.** Leaves 14, 24, 29, 37, 60, 73, 86, 100, 107 and 125 and the
  Addenda were transcribed again from the image and compared line by line:
  **no witness number misread, no line missing and one letter misread in
  about 1,360 lines** (36:19 Ασφαδ), with nine slips of accent, breathing,
  iota or capital.
- Three book-wide passes read 61 more leaves of the notes whole (about
  7,600 lines), and one read all of 88's collation (671 lines). They found
  no wrong number or word, eight accents or breathings, and eight readings
  of 88 left out (the unlettered ones above). So about 60% of the lines have
  been read twice.
- Checked by script: every witness against the list and the gaps, and the
  ligature check. Checked on every leaf: its first and last notes, since a
  few of the prepared images were cut wrongly. Not checked: the middle of
  the other 50 leaves, and most leaves against copy A.

## Jeremiah

Done 2026-12-22 (methods `hp-jer-1`, `hp-jer-2`): copy A leaves 151–286 of
vol. IV, the whole book (52 chapters), its appendix (leaves 287–296) and its
Addenda (vol. V leaf 361: 132 at 11:21–12:15). Copy B is
`vol4-02-Jeremiah.pdf` (150 pages; page = leaf − 146), with no page missing
or repeated.

| | |
|---|---|
| Leaves | 147 files: 136 leaves of notes, ten from the appendix (293 has nothing to file) and one from the Addenda |
| Note lines | 16,365 (40 from the appendix, 10 from the Addenda) |
| Rows | 49,595; 45,817 `ok`, 813 `interpreter` |
| Witnesses | 37 manuscript numbers (the preface's 27; 37, 132 and 341 from the appendix and Addenda; seven outside the list), 17 Fathers and the catena |
| Lemmas not our text | 953 (485 by spelling, 389 unmatched, 79 ambiguous); the 4,138 in another verse are nearly all the numbering below |
| Doubtful print | 444 lines with an `ambiguous:` mark, 213 of them a Father cited only for leaving words out |

**The preface** (leaves 149–150) gives III, XII, 22, 23, 26, 33, 36, 41, 48,
49, 51, 62, 86, 87, 88, 90, 91, 96, 105, 106, 144, 198, 228, 229, 231, 233
and 239. Several are partial: 105 has only 38:31–34; 41 lacks chapter 52; 86
begins at 5:19 and lacks 21:8–26:6; 90 lacks 51:2–17 and a leaf at
36:13–28; 198 lacks 25:34–27:8, chapters 29–31 and 38:14 to the end of 51;
231 lacks 25:34–27:40 and the end of 39 to the start of 52; 229 has many
gaps.

**Numbering.** The print has the chapters in our order, the Greek one, and
from 25:34 to the end of 51 it numbers them as the Greek does, where we give
the Hebrew numbers. The notes keep the print's numbers, and `sixtineRefs`
turns them into ours:

| Print | Ours |
|---|---|
| 25:35 on | 49 (Elam) |
| 26 | 46 |
| 27, 28 | 50, 51 |
| 29:1–7, 29:8 on | 47, 49 (Edom) |
| 30 | 49 (Ammon, Kedar, Damascus) |
| 31 | 48 |
| 32–51 | 25–44 |
| second LI. 1–5 | 45:1–5 |

The second LI. 1–5 is filed as 51:31–35. A further 23 verses, where the
print also divides or numbers a verse otherwise, are mapped one by one. Our
text lacks 23:30–31, as Vaticanus does, so the notes there match nothing.

**Margins, signs and the appendix.** About 1,000 lines have a margin in
their marks (XII in 455, 86 in 386). 837 stand under an asterisk (88 in 478)
and 58 under an obelus. The notes do not name the Three; in 134 verses the
appendix credits to them, to Ἀλλ. or to πάντες a reading that a note gives
without a name. The notes are filed as printed. From the appendix come the
readings of 341 (chapter 1 only) and 37, the margins with no name and those
credited to the Seventy (`Ο.`, `ambiguous:`). The Emendanda add 231 at 32:15
(printed "xxxii. 1").

The Fathers, by lines: Cyril, Origen, Chrysostom, Theodoret, Basil, Clement
of Alexandria, Athanasius, Eusebius, the Apostolic Constitutions, Justin,
Didymus, Barnabas, the letter ascribed to Mary of Cassobola, Gregory of
Nyssa, Clement of Rome, and once each Isidore of Pelusium and a letter
ascribed to Ignatius. `Mar. Cass.` is a new name in `GREEK_FATHERS`; both
letters are `ambiguous:`.

**Conventions used:** as in Isaiah. A word written above the line, where the
print does not say whether it replaces or adds, is `ambiguous:`.

**For the owner:**

- the numbers outside the list, each printed so and marked: 236 (1:2), 71
  (2:8), 68 (4:19), 61 (11:19), 80 (38:3), 160 (43:1, perhaps 106) and 44
  (43:3, perhaps 144 or 41);
- "XI" at 3:24, filed as XII;
- manuscripts cited in their own gaps: 86 (3:17, 26:6), 198 (39:1) and 229
  (22:6–7, inside a gap the note at 21:13 runs to 22:9; 38:1);
- the unnamed readings that the appendix credits to the Three (since ruled on:
  `interpreters.tsv`), and those it credits to the Seventy;
- 86's margin at 13:17, whole in the appendix and in pieces in the note
  (only the note is filed), and 39:32, where 86 and 88 have a shorter
  reading in the note than in the appendix (both are filed);
- 88 at 51:14 ("∧ εκει sub ※", perhaps for +), and the second LI. 5, which
  prints 96 twice;
- the manuscripts cited twice in one note with two readings (marked).

**Faults of the matching, not of the notes:** these fall in the right verse
at the wrong words, because a word stands there more than once: 28:22
Καὶ διασκορπιῶ (both notes), 29:20 ἐπ’ αὐτοὺς, 37:8 ἐργῶνται, 37:15 the
whole verse, 44:17 and 45:14 καὶ εἶπεν, 50:1 πάντας τοὺς λόγους, 51:19
the second καὶ ἐσπείσαμεν, and 51:30 ζητοῦντος and εἰς χεῖρας.

### Measurements

- **Accuracy.** Leaves 155, 171, 184, 203, 219, 227, 245, 258, 275 and 284
  and the Addenda were transcribed again from the image and compared line by
  line: **no witness number misread, no line missing and no word misread in
  about 1,200 lines**, with some 18 slips of accent, breathing or iota
  subscript. The iota subscripts are the weak point: the print sets them
  only now and then, and some that it has are missing here. Matching ignores
  them.
- Three book-wide passes read 86 more leaves whole (about 10,200 lines).
  They found no wrong number or word, one text reading not filed (XII at
  40:4) and three of 106's and 233's margins left out or cut short. So
  about 70% of the lines have been read twice.
- Checked by script: every witness against the list and the gaps, and the
  ligature check. Checked on every leaf: the joins with the next page. Not
  checked: the middle of the other 40 leaves, and most leaves against
  copy A.

## Numbers

Done 2026-12-22 (methods `hp-num-1`, `hp-num-2`): copy A leaves 523–669 of
vol. I, the whole book (36 chapters), its appendix (leaves 671–672) and its
Addenda (leaves 834–836). Copy B is `vol1-04-Numbers.pdf` (154 pages; page =
leaf − 518), with no page missing or repeated. It is faded at 524, 609, 634
and 652, and a reader's pen has altered signs and struck out witnesses
throughout, so those places are read from copy A.

| | |
|---|---|
| Leaves | 152 files: 147 leaves of notes, two from the appendix and three from the Addenda |
| Note lines | 16,250 (12 from the appendix, 282 from the Addenda) |
| Rows | 46,471; 40,893 `ok`, 40 `interpreter` |
| Witnesses | 55 manuscript numbers (48 of the preface's 49, four from the Addenda and three outside the list), 22 Fathers and the catena |
| Lemmas not our text | 4,196 (3,374 by spelling, 667 unmatched, 155 ambiguous); the 668 in another verse are nearly all the numbering below |
| Doubtful print | 798 lines with an `ambiguous:` mark, 254 of them a Father cited only for leaving words out |

**The preface** (leaves 521–522) gives II, III, IV, V, VII, X, XI, 15, 16,
18, 19, 28, 29, 30, 32, 37, 44, 52–59, 61, 64, 71–77, 82–85, 106, 108, 118,
128–134 and 136. Several are partial: IV lacks 7:85–11:18, 18:2–18:30 and
20:22–29:34; V begins at 25:2 and lacks 26:3–29:11 and 29:34 to the end; X
lacks 29:23–31:4; 28 begins at 3:12 and lacks 23:30–26:41 and 29:27–31:16;
53 lacks 6:14–18:11; 57 begins at 3:13 and ends with chapter 34; 72 lacks
4:34–49; 129 lacks 25:3–26:9; 44 is cited from chapter 8 (its earlier
readings are in the Addenda); 37, 61, 132 and 136 have a few verses each. 61
is never cited. 68, 107, 120 and 121 agree with 29 or 106 and are left out by
the editors.

**Numbering.** The order is ours, but the print's numbers run straight on
where ours keep the common ones. `sixtineRefs` turns them into ours:

| Print | Ours |
|---|---|
| 1:24–35, 1:36–37 (Gad) | 1:26–37, 1:24–25 |
| 10:34, 10:35, 10:36 | 10:35, 10:36, 10:34 |
| 13:1, 13:2–34 | 12:16, 13:1–33 |
| 21:19, 21:20, 21:21–22 | 21:19–20, 21:21, 21:22 |
| 26:15–23, 24–27, 28–31, 32–47 | 26:19–27, 15–18, 44–47, 28–43 |
| 30:1, 30:2–17 | 29:40, 30:1–16 |

Nine more verses begin or end elsewhere and are mapped to two of ours; 13 are
held to themselves, since the words of their lemmas stand only in the next or
last verse of ours. `num` is in `ORDERED`: the notes are placed in text order.

**Hexaplaric signs.** 192 lines stand under an asterisk and 217 under an
obelus, nearly all IV's (377) and V's (18). An obelus printed with no dot is
`ambiguous:`.

**Margins and the Three:** the rule of Leviticus. 1,039 lines have a margin in
their marks (130 in 365, 85 in 228, X in 124). Long margins of 85 and 130 and
an addition of 15 that may come from the Samaritan (21:12–13, 21:22, 28:1,
31:21) are filed and marked.

**First hand and correction:** where the print gives both states of a
manuscript, each has its own line, also where one agrees with the lemma. II
(Vaticanus) is the one this matters most for.

The Fathers, by lines: Cyril, Chrysostom, Theodoret, John of Damascus, Origen,
Eusebius, the Apostolic Constitutions, Basil, Gregory of Nyssa, Epiphanius,
Athanasius, the Clementine Homilies, Irenaeus, Cosmas (new in
`GREEK_FATHERS`), Antiochus, Isidore of Pelusium, Cyril of Jerusalem, the
letters ascribed to Ignatius, and Clement of Alexandria, Justin, Euthymius and
Clement of Rome once or twice each.

**Conventions used:** as in Isaiah, "sic infra" included (#423). A manuscript
cited inside a span it is said to leave out is filed as printed.

**For the owner:**

- the numbers outside the list, each printed so in both copies and marked: 45
  (nine times at 24:5–9, where the preface has 37 and 61, never cited there),
  154 (7:48, perhaps 134) and 161 (25:4, perhaps 16);
- manuscripts cited where the preface gives them no text: 37 (11:16–17,
  11:24–29), X (31:3) and 136 (30:10);
- 72's gap, which a note starts at 4:33 and the preface after it;
- the margins that may be Samaritan, and those the editor only guesses to be
  Aquila's or Symmachus' (7:3, 16:3, 21:5, 21:8, 25:5, 25:7 among them);
- the readings the appendix credits to the Seventy, and the unnamed readings
  of the notes that it credits to the Three (since ruled on: `interpreters.tsv`);
- 134 at 35:19, 21 and 22, though it is said to lack 35:17–22.

**Faults of the matching, not of the notes:** 3:28 οἱ δῆμοι is matched to our
3:29 and is the end of 3:27.

### Measurements

- **Accuracy.** Every text leaf was read twice. Leaves 525, 551, 570, 580,
  596, 605, 619, 631, 647 and 661 and Addenda leaf 835 were transcribed again
  from the image and compared line by line: **no witness number misread and no
  word misread in about 1,330 lines**. Four passes read all the other leaves
  whole against the image (about 14,800 lines) and found **no wrong number and
  no wrong word**.
- What they mended: 18 corrected states of a manuscript with no line of their
  own, four lemma slips (mostly accents) and some 30 marks. A last pass gave
  every such pair of states two lines (164 lines added).
- Checked by script: every witness against the list and the gaps, and the
  ligature check. Checked on every leaf: the joins with the next page. Not
  checked: about 55 leaves were read the second time mainly in copy B (523–571,
  597, 610–613, 633–637), with copy A for doubtful places, and most second
  states rest on the words quoted in the marks.

## Exodus

Done 2026-12-22 (methods `hp-exod-1`, `hp-exod-2`): copy A leaves 245–396 of
vol. I, the whole book (40 chapters), its appendix (leaves 397–399) and its
Addenda (leaves 833–834). Copy B is `vol1-02-Exodus.pdf` (160 pages; page =
leaf − 240), with no page missing or repeated. It is faded in the lower part
of about 40 leaves and a reader's pen has marked it throughout, so the notes
are read from copy A.

| | |
|---|---|
| Leaves | 157 files: 152 leaves of notes, three from the appendix and two from the Addenda |
| Note lines | 17,078 (12 from the appendix, 260 from the Addenda) |
| Rows | 58,316; 53,737 `ok`, 24 `interpreter` |
| Witnesses | 99 manuscript numbers (40 of them Psalters, for the Song only), 34 Fathers and the catena |
| Lemmas not our text | 505 unmatched, 123 ambiguous; the 1,102 in another verse are nearly all the numbering below |
| Doubtful print | 1,418 lines with an `ambiguous:` mark, 488 of them a Father cited only for leaving words out and 325 "alterutrum" omissions (one of two words, the print not saying which) |

**The preface** (leaves 243–244) gives the manuscripts and their limits. V
is in fragments, from 36:13 on. VII lacks 8:19–12:31, and has 30:29–31:18 and
36:3–37:10 in later hands. 14 ends at 40:22, 107 at 18:27 and 135 at 13:4; 54
lacks 19:9–21:22 and 27:6–8, 57 lacks 37:7–38:19, 72 lacks 37:7–16 and
40:10–31, 84 lacks 13:17–15:21, and 118 lacks 23:17–24:9. 37, 61, 105, 132
and 136 have a few passages each. The preface says that 83 "Deficit per ii cap.
totum", but 11:1 prints "Totum caput ∧ 83" and 83 is cited all through
chapters 1 and 2: **"ii" is a misprint for "xi"**. "xxvii, 6" for 57 is one for
xxxvii, 6. 68, 120 and 121 agree with 29 and are left out by the editors.

**The Song** (15:1–19, leaves 297–299) adds Psalters, 43 to 208 in the notes
and more in the Addenda. The printed Greek and Latin Psalters are left out.

**Numbering.** The order is ours, but the print's numbers run straight on
where ours keep the common ones. `sixtineRefs` turns them into ours:

| Print | Ours |
|---|---|
| 20:13, 14, 15 | 20:14, 15, 13 |
| 21:16, 17 | 21:17, 16 |
| 25:6–39 | 25:7–40 |
| 28:23, 26, 27–39 | 28:29, 30, 31–43 |
| 35:8–19 | 35:9–19, in another order |
| 36:8–40 | 36:7 (end), 39:1–31 |
| 37:1–6, 7–21 | 36:8, 9, 35–38; 38:9–23 |
| 38:1–17, 18–20, 21–27 | 37:1–24; 36:34; 38:20, 1–8 with 37:29 and 40:30–32 |
| 39:1–10, 11–23 | 38:24–31; 39:1b, 32–43 |
| 40:6–32 | 40:6–38 |

27:20, 30:2, 31:3 and 35:23 begin or end elsewhere and are mapped to two of
ours. Every other verse is held to itself: the search in the neighboring
verses found nothing right here and three wrong places. We have no 4:26, so its
lemmas stay unmatched.

**The comparisons with the Complutensian** (28:22, 37:2, 38:18, 38:19, 39:19
and the supplement on leaf 396). Here the editors print the Complutensian text
and give the manuscripts' variants from it. The Complutensian is out, but what
the note says of the manuscripts is in: one `+` line for each, built from that
text with its own variants put in, and `ambiguous:`. There are 35. Each was
built a second time from the image by another reader.

**Margins and the Three:** the rule of Leviticus. 783 lines have a margin in
their marks (85 in 175, X in 157, 130 in 127). 38 lines stand under an asterisk
and eight under an obelus, 29 of them V's.

**The Fathers,** by lines: Cyril (most), John of Damascus, Eusebius, Origen,
Theodoret, Chrysostom, Basil, Athanasius, Justin, Clement of Alexandria and
Gregory of Nyssa, and 23 more. New in `GREEK_FATHERS`: Theophilus of Antioch,
Adamantius, the Paschal Chronicle (printed "Chronic. Alexandrinum" at 2:16),
George Syncellus, Gregentius and Zonaras. Older writers whom the print quotes
from Eusebius (Aristobulus at 3:20, Demetrius at 6:16–20 and 15:27) are `Euseb.`
and `ambiguous:`. Philo is left out.

**Conventions used:** as in Numbers. Where the print says that a second state of
a manuscript reads "ut Vat.", that state has a line with the lemma's words.
Pen marks in copy A (a caret and "III" at 9:8 and 9:10, "III." at 5:3, a line
of handwriting on leaf 349) are not print.

**For the owner:**

- 107, cited 20 times in chapter 21 although the preface ends it at 18:27:
  each number was read again in both copies;
- numbers outside the preface's list, printed so: 31 (7:7), 51 (35:23), 47
  (33:11) and 167 (15:9);
- manuscripts cited where the preface gives them no text: 37 (34:1–3), 61
  (1:10, 12:2–3, 24:12), 132 (13:20–14:3, 24:15–16, 37:13), 135
  (14:17), 136 (21:21–22, 22:19) and V (36:12);
- omissions of 54 (27:6–8) and 72 (37:7–16, 40:10–31) which the preface gives as
  gaps;
- the lines built from the Complutensian text;
- the readings the appendix credits to the Seventy or to no one, and the
  unnamed readings of the notes that it credits to the Three (since ruled on:
  `interpreters.tsv`);
- the Fathers who quote older writers, and "Auctor. in Spicileg. Grab." (6:18),
  left out.

### Measurements

- **Accuracy.** Every text leaf was read twice. Leaves 247, 262, 276, 293, 307,
  319, 326, 338, 353, 368, 382 and 394 were transcribed again from the image
  and compared line by line: **no witness number and no reading misread in
  about 1,370 lines**, and one lemma with an iota subscript too many. Four
  passes read all the other leaves whole against the image (about 15,400 lines)
  and found **no wrong number and no wrong word**. The Addenda were read twice
  in both copies.
- What they mended: one more lemma, four readings of Demetrius left in a header
  and a few marks. A last pass gave 40 second states their own line.
- Checked by script: every witness against the list and the gaps, and the
  ligature check. Checked on every leaf: the joins with the next page. Not
  checked: copy B was used only for doubtful places, so most of the text rests
  on copy A.

## Deuteronomy

Done 2026-12-22 (methods `hp-deut-1`, `hp-deut-2`): copy A leaves 677–824 of
vol. I, the whole book (34 chapters), its appendix (leaves 825–826) and its
Addenda (leaves 836–837). Copy B is `vol1-05-Deuteronomy.pdf` (page = leaf −
672 up to 154; its last pages, 155–166, are Addenda bound there out of order),
with no page of the book missing or repeated. A reader's pen has corrected it
in places, so the notes are read from copy A.

| | |
|---|---|
| Leaves | 152 files: 148 leaves of notes, two from the appendix and two from the Addenda |
| Note lines | 15,948 (7 from the appendix, 190 from the Addenda) |
| Rows | 61,808; 55,466 `ok`, 44 `interpreter` |
| Witnesses | 110 manuscript numbers (59 of them in the Song only), 26 Fathers and the catena |
| Lemmas not our text | 643 unmatched, 205 ambiguous; the 329 in another verse are the numbering below |
| Doubtful print | 1,298 lines with an `ambiguous:` mark, 561 of them a Father cited only for leaving words out |

**The preface** (leaves 675–676) gives the manuscripts and their limits. IV has
4:10–26, 7:13–17:14, 18:8–19:4 and 28:12–31:11. XI lacks 28:40–30:16, 28 lacks
11:10–30, 16:20–17:18 and 30:19–32:5, 57 lacks 4:40–12:3, 72 lacks 28:36–60,
and 55 has nine gaps. 46 stands in the notes from chapter 8 and in the Addenda
before it. 37, 132 and 136 have a few passages each. For 132 the preface names
only 10:14, 15, 16, 18 and 20, but the notes cite it eleven times in 1:8–17 and
three times at 10:17, clearly in both copies: **the preface leaves out a whole
lesson of 132.** 68, 107, 120 and 121 agree with 29 or 106 and are left out by
the editors.

**The Song** (32:1–43, leaves 809–817) adds the Psalters, with the longest
lists of the book. Every list was read number by number a second time.

**Numbering.** The print differs from ours in three places, and eight of its
verses run into the next or the one before:

| Print | Ours |
|---|---|
| 14:14–28 | 14:15–29 |
| 24:1, 2 | 23:25, 24 |
| 24:3–24 | 24:1–22 |
| 32:1 | 31:30, 32:1 |
| 2:24; 4:29; 4:34; 6:3 | 2:24–25; 4:29–30; 4:34–35; 6:3–4 |
| 18:11; 20:15; 25:3; 29:8 | 18:10–11; 20:15–16; 25:2–3; 29:7–8 |

Our text has no 23:2, 23:12 or 25:16 and lacks the opening of 28:32, so their
lemmas stay unmatched. **Three lemmas match the wrong word:** 6:3 Κύριος 2°
is put in our 6:4 and belongs to ἐνετείλατο Κύριος in 6:3; 25:3 Καὶ 1° is put
at the first word of our 25:2 and belongs to καὶ ἀριθμῷ; 28:32 σου 2° is put
at σου ἡ χείρ and belongs to the words we lack.

**Margins and the Three:** the rule of Leviticus. 873 lines have a margin in
their marks (85 in 343, X in 147, 130 in 112). 121 lines stand under an
asterisk and 161 under an obelus, nearly all of them IV's.

**The Fathers,** by lines: Cyril (most), John of Damascus, Theodoret, Origen,
Chrysostom, Eusebius, Clement of Alexandria, Justin and the Apostolic
Constitutions, and 17 more. Philo is left out.

**Conventions used:** as in Exodus. A word said to be erased is `om`, with a
mark.

**For the owner:**

- numbers outside the preface's list, clear in both copies: 78 (9:11, twice),
  103 (32:4, 32:25) and 198 (32:21, 32:22);
- manuscripts cited inside their own gaps: 28 (30:20), 55 (28:35), 57 (12:1)
  and 132 (11:4);
- 13:4 τοῦτον, "44, 4 , 52": the figure has fallen out in both copies, and 46
  is supplied;
- 7:2 (X) and 33:19 (54), which the notes and the appendix print in two forms;
  both are kept;
- 31:19 εις μαρτυριον and 31:21, the added sentence, in many manuscripts but
  credited to Aquila;
- the readings the appendix credits to the Seventy or to no one, and the
  unnamed readings of the notes that it credits to the Three (since ruled on:
  `interpreters.tsv`);
- the manuscripts cited for two readings in one note.

### Measurements

- **Accuracy.** Every text leaf was read twice. Leaves 682, 692, 703, 712, 727,
  742, 760, 775, 784, 797, 806 and 815 were transcribed again from the image
  and compared line by line: **no witness number misread in 1,275 lines**, and
  one slip in the letters (the ligature ϛ read as σ, in three lines of leaf
  775). Five passes read all the other leaves whole against the image (about
  14,500 lines) and found **no wrong number**, one more such slip (19:4, which
  the pass itself had missed) and a handful of accents. The Addenda were read
  twice.
- Checked by script: every witness against the list and the gaps, and the
  ligature check. Checked on every leaf: the joins with the next page. Not
  checked: copy B was used only for doubtful places, so most of the text rests
  on copy A.

## Genesis

Done 2026-12-22 (methods `hp-gen-1`, `hp-gen-2`): copy A leaves 63–231 of
vol. I, the whole book (50 chapters), its appendix (leaves 233–239) and its
Addenda (leaves 827–832). Copy B is `vol1-01-Genesis.pdf` (186 pages; page =
leaf − 54), with no page missing or repeated. A reader's pen has marked it in
places; handwriting is not filed.

| | |
|---|---|
| Leaves | 182 files: 169 leaves of notes, seven from the appendix and six from the Addenda |
| Note lines | 24,882 (36 from the appendix, 1,665 from the Addenda) |
| Rows | 69,658; 52,758 `ok`, 96 `interpreter` |
| Witnesses | 75 manuscript numbers, 55 Fathers and the catena |
| Lemmas not our text | 1,398 unmatched, 210 ambiguous; the 684 in another verse are nearly all the numbering below |
| Doubtful print | 2,565 lines with an `ambiguous:` mark, about 1,200 of them a Father cited only for leaving words out |

More lemmas fail to match than in Exodus or Deuteronomy, because our Genesis
is not B's text up to 46:28 (Swete prints A where B is lost) while the
Sixtine's lemmas are another text.

**The preface** (leaves 58–59) gives the manuscripts and their limits. II (B)
begins at 46:28. IV has 31:53–36:18 only. VI is in scraps and I has many gaps.
X has no readings from 27:1 to 41:1 (one, at 34:2, excepted), because the
collation was lost in the post. 44, 46, 52, 53, 54 and 118 stand in the
Addenda only. The preface and the notes disagree in five places, each clear
in both copies or on several leaves:

- 37, a lectionary, is given nothing after 31:16 but a few passages, and is
  cited to the end of the book. Its lines there have no mark;
- 61 is cited in chapters 32, 33, 36, 43 and 45 outside its lessons (marked);
- 132 is cited eleven times in 12:1–16 (not marked), and at 8:21, 9:22,
  11:29 and 32:24 (marked);
- 29 is said to begin at 48:15, and is cited from 43:16 on, and once at 14:1;
- VII is said to begin at "xli, 15", but the words quoted stand at 31:15, and
  it is first cited at 42:15.

**Numbering.** Three stretches run apart by one verse, and the order differs
in chapters 31 and 35:

| Print | Ours |
|---|---|
| 3:1; 3:2–25 | 2:25; 3:1–24 |
| 6:1; 6:2–23 | 5:32; 6:1–22 |
| 36:44; 37:1–35 | 37:1–2; 37:2–36 |
| 8:3, 4 | 8:3–4, 5 |
| 22:3; 23:5; 23:15 | 22:3–4; 23:5–6; 23:14–15 |
| 24:18; 24:26, 27 | 24:18–19; 24:25, 26–27 |
| 27:44; 30:9 | 27:44–45; 30:9–10 |
| 31:46; 31:48; 31:50; 31:52 | 31:46, 48a; 31:51, 52a, 48b; 31:50a; 31:52b |
| 35:16; 35:21 | 35:21, 16; 35:22 |
| 44:5; 47:4, 5; 49:24 | 44:4–5; 47:4–6, 6; 49:24–25 |

On leaves 154 and 182 the numbers beside the text are wrong and those of the
notes are right. Our text lacks the print's 31:51, and the words at 23:15
Οὐχὶ, κύριε, 30:39 Καὶ ἐνεκίσσων, the end of 31:50 and 35:19 τοῦ ἱπποδρόμου, so
their lemmas stay unmatched. **Two lemmas match the wrong word:** 36:44 δὲ 2°
is put near the end of our 37:2 and belongs to its second word; 37:1 δὲ 1° is
put at that second word and belongs nowhere in our text.

**Margins and the Three:** the rule of Leviticus. 611 lines have a margin in
their marks (130 in 143, 56 in 91, 127 in 86). 46 lines stand under an
asterisk and 70 under an obelus, most of them IV's.

**The Fathers,** by lines: Chrysostom (most, by far), Cyril, Theodoret,
Eusebius, Justin, Theophilus, Origen, Athanasius, Epiphanius and Basil, and 45
more. Fourteen are new to the list with this book. Philo, Josephus and two
writers whom the print does not name are left out.

**Conventions used:** as in Exodus and Deuteronomy. Where a doubt touches one
manuscript of a list, that manuscript has its own line. Words that stand only
in the margin of 31 (6:1–7, 9:16–28) are `om`, with a mark.

**For the owner:**

- numbers in no list of the preface: 63, 125 and 126 (often in chapters 1–4),
  26 (1:22, 8:16), 27 (18:30), 35 (12:17), 50 (2:23, 24:2), 81 (15:13), 103
  (3:4), 105 (1:25), 137 (32:6) and 172 (6:20, perhaps 72);
- the limits of 29, 37, 61, 132 and VII, above, and I, VI, 58 and 71 where they
  are cited inside their gaps (marked);
- the 25 places where the Addenda correct a note: the note is filed as printed
  under the text and the correction as an Addenda line;
- 47:12, 26:25 and 30:32, where the appendix gives another lemma than the note;
- words in the text of a manuscript that the print credits to Aquila or
  Symmachus, kept as that manuscript's reading;
- the readings the appendix credits to the Seventy or to no one, and the
  unnamed readings of the notes that it credits to the Three (since ruled on:
  `interpreters.tsv`);
- the manuscripts cited for two readings in one note.

### Measurements

- **Accuracy.** Every text leaf was read twice. Leaves 66, 78, 82, 97, 107,
  121, 141, 147, 157, 169, 176 and 194 were transcribed again from the image
  and compared line by line: **no error in 1,740 lines**, and one note filed on
  the leaf before its own. Seven passes read all the other leaves whole against
  the image (21,445 lines) and found **no wrong witness number**, one wrong
  letter (47:29 επε), two wrong accents or iotas in readings, and accents or
  breathings in about 70 lemmas. The Addenda were read twice.
- Checked by script: every witness against the list and the gaps, and the
  ligature check. Checked on every leaf: the joins with the next page. Not
  checked: copy B was used throughout on some leaves and only for doubtful
  places on the rest. The appendix was read once for the notes, and once more
  for the comparison with the Three.

## Psalms

Done 2026-12-22 (methods `hp-ps-1`, `hp-ps-2`): copy A leaves 195–396 of vol.
III, the whole book (Psalms 1–151), its appendix (leaves 397–404) and its
block of the vol. V Addenda (leaf 360). Copy B is `vol3-05-Psalms.pdf` (220
pages; page = leaf − 182 to leaf 357, leaf − 184 from leaf 360). Copy A lacks
the half-title and the preface, which were read on copy B, and photographs one
opening twice: leaves 358 and 359 repeat 356 and 357 and have no file. Both
copies are blotted, in different places, so each was read where the other
fails.

| | |
|---|---|
| Leaves | 209 files: 200 leaves of notes, eight from the appendix and one from the Addenda |
| Note lines | 21,758 (15 from the appendix, 101 from the Addenda) |
| Rows | 128,890; 121,754 `ok`, 41 `interpreter` |
| Witnesses | 144 manuscript numbers, 21 Fathers and the catena |
| Lemmas not our text | 653 unmatched, 88 ambiguous; the 4,863 in another verse are nearly all the numbering below |
| Doubtful print | 1,008 lines with an `ambiguous:` mark, about 450 of them a Father cited only for leaving words out |

The leaf of the text numbered 360 (vol. III, 108:2–21) and the Addenda leaf
(vol. V, 360) both give rows with leaf 360. The Addenda's marks begin
`Addenda`.

**The preface** gives the manuscripts and their limits. II (B) is not collated
in the Psalms, and no papyrus is; III (A) lacks 49:20–79:9. 225 stands in the
Addenda only. The limits were tested on the words the preface quotes, and its
figures needed mending in six places. A manuscript cited inside its own gap is
kept, with a mark: 142 (Ps 11–37, often), 192 (Ps 39, 46 and 138), 205
(Ps 28–30), 208 (Ps 21), and 17 more once to four times each.

**Numbering.** Holmes–Parsons do not number the titles; our text does wherever
the title is a verse of its own. A title is filed at `c:0`.

| Psalms | The print's verse n is our |
|---|---|
| 3–9, 11, 12, 17–21, 29, 30, 33, 35, 37–41, 43–48, 52, 54–58, 60–64, 66–69, 74–76, 79, 80, 82–84, 87, 88, 91, 101, 107, 139, 141 | n + 1 |
| 50, 51, 53, 59 | n + 2 |
| 10:2–8 | n − 1 |
| 115 (printed 10–19) | n − 9 |
| 147 (printed 12–20) | n − 11 |
| the rest | n |

Some 40 verses begin or end elsewhere; `sixtineRefs` has them. In Psalm 113
the print starts again at 1 at Μὴ ἡμῖν, Κύριε. That half is filed as the
printed number + 8 (113:9–26), the only refs that are not the print's own.
Our text lacks the print's 43:7 Ἔσωσας γὰρ, 54:5 Φόβος καὶ τρόμος, 63:2
Ἐσκέπασάς με, the first of the two verses Τὰς εὐχάς μου (115:14), 117:4,
118:51 and 135:23, and the openings of 73:5, 89:15, 118:95, 138:12 and 142:3,
so their lemmas stay unmatched.

**The two copies differ once.** At 128:6 copy A prints "(marg. 111, 190.) 271"
and copy B "(marg.) 111, 190, 271": the page was corrected while it was being
printed. Copy A is followed and the line is marked.

**Margins and the Three:** 1,085 lines have a margin in their marks (175 in 281,
164 in 190, 110 in 272). The margins of 264, 268, 271 and 273 carry the
Three. Those that the appendix credits to an interpreter are left out and
named in the header of the leaf. A bare "marg." is taken to replace the word
of the text.

**The Fathers,** by lines: Theodoret (more than all the next three together),
Cyril, Chrysostom, Origen, Athanasius, Gregory of Nyssa, Eusebius, Basil and
Justin, and 12 more. `Ephr. de Mirac. Clem.` is new to the list: the Greek
piece on the miracle of Clement, in Cotelier's Apostolic Fathers (67:35,
76:14, 91:5). Philo is left out, and so are the "Codices Sergii", which are
counted and not named.

**Conventions used:** as in Genesis. A word that a later hand supplied has two
lines, `om` for the first hand and the corrected text. A verse that a
manuscript has twice (79:16–17 in 171, 144:14–17 in 65) has one line, `Tot.
com.` for `Tot. com.`, with the print in its marks. A remark on all the titles
that follow, or on διάψαλμα everywhere, has one line where it is printed.

**For the owner:**

- numbers in no list of the preface: 64 (67:12), 75 (38:0), 88 (40:9), 90
  (1:5), 108 (47:0), 147 (57:1), 153 (9:10, Ps 42), 156 (23:6, printed 256),
  221 (102:22), 224 (6:10, 68:34), 236 (51:0), 240 (82:14), 242 (11:3), 243
  (79:16) and 260 (4:0, 26:9, 28:5, 98:9);
- the limits of 142, 192, 205 and 208, above; and 186, which the preface seems
  to give Psalms 35–49 only and the notes cite in the whole book;
- about 70 places where one manuscript is cited for two readings in one note;
- the readings the appendix prints with no name (marked), and the unnamed
  readings of the notes that it credits to the Three (since ruled on:
  `interpreters.tsv`);
- 68:34 κινουμενον (264 marg.), 34:2 ασπιδος (190 marg.), 30:15 οἱ καιροι μου
  (179 and 181 marg.) and 50:5 εγεννησε (281 marg.), where the appendix has the
  interpreters' word or one close to it;
- 55:2, where a chain of "sic, cum … sic, sine … sic, nisi …" may build on the
  reading just before (as filed) or on the first.

### Measurements

- **Accuracy.** Every text leaf was read twice. Leaves 198, 213, 222, 240,
  251, 257, 289, 319, 323, 348, 351 and 370 were transcribed again from the
  image and compared line by line: **no wrong witness number in 1,285 lines**,
  one wrong word (85:12), two wrong accents or iotas in readings, three
  accents in lemmas, and six lines where a Father quoted in the catena was
  filed under his own name or missed. Ten passes read all the other leaves
  whole against the image (20,311 lines) and found **no
  wrong witness number**, two wrong letters (68:0 του, 91:10 μονοκερωτον), one
  breathing (2:4), two missing lines (25:10, 72:15), one mark and one lemma
  (117:29).
- Checked by script: every witness against the list and the gaps, and the
  ligature check. The joins with the next page were checked on every leaf.
  Not checked: most leaves were compared throughout with one copy only, and
  with the other at doubtful places. The appendix was read twice, and once
  more for the comparison with the Three.

## Sic infra (#423)

`(57. sic infra.)` says that 57 reads so here and again further on. Every
book before Joshua had taken it as "further on, not here" and kept such
manuscripts in marks only. On 2026-12-22 they were put back as witnesses,
by a script from the marks and by hand on the image where the script could
not settle a line: 1,768 witness readings in 23 books, 22 of the lines
new, for readings whose only witnesses stood in such parentheses.

- **Checked on the images:** more than 60 of the changed lines, over every
  volume and nearly every book, and every "sic alibi" and "sic com." case.
  One line was wrong: at 1 Maccabees 14:42, 74 and 106 read `μελλη`, not
  `μελει`.
- **A manuscript named twice in one note** (55 at 1 Chronicles 2:21, 120 at
  2:43, 93 at 9:43) keeps both lines, `ambiguous:`.
- **Not searched:** a reading whose witnesses were all in such parentheses
  got no line, and the leaf's header does not always say so. The headers
  of all books were read, and about 40 leaves were read whole; five such
  readings were found that way (Judges 4:5 and 12:13, Ruth 1:2 and 1:3
  twice). Other leaves may hold a few more.

## A check for misread ligatures

The old type's ϛ (στ) and ȣ (ου) are the readers' commonest slips (σ and α
for them). After the 2026-12-21 books, every reading and lemma of Song,
Baruch, the Epistle, 3 Maccabees, Tobit, Ecclesiastes and Wisdom that is no
word of our text, but becomes one with στ for σ or ου for α, was read again
on the image: 7 places, 4 of them slips, now fixed (Tobit Addenda 1:13
αγοραστης, Baruch 2:33 προσταγμάτων and 5:8 προστάγματι, 3 Maccabees 5:4
προσταγεν). Run the same check on each new book.
