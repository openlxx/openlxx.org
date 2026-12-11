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

Status: **pilot**, Ruth only (#220). Whether to go on, and in what order
(Kingdoms, then the Prophets), is the owner's decision; the measurements
are below.

## Files

| File | What |
|---|---|
| `notes/<book>/v<vol>-<leaf>.tsv` | One leaf's notes as we read them (the source of truth), written by hand from the scan. Format below. |
| `NN-<id>.tsv` | Generated (`npm run gsb:holmes-parsons -- rows ruth`): one row per witness of each reading, in the Swete apparatus's row format (`data/sources/swete/README.md`, "Rows"), loaded into `gsb.sqlite` as `witness_readings` with source `holmes-parsons`. |

## Scans and why they are public domain

| Copy | archive.org identifier | What |
|---|---|---|
| A (cited) | `bim_eighteenth-century_vetus-testamentum-graecu_1818_2` | Vol. II (1818, Joshua – 2 Chronicles), the Internet Archive's own microfilm scan, 800 ppi, 950 leaves. Ruth is leaves 277–295 (preface 277–278, text and notes 279–292, appendix 295). |
| B (read) | `VetusTestamentumGraecumCumVariisLecVol101Genesis` | All five volumes, cut into one PDF per book (`Vetus_Testamentum_Graecum_cum_variis_lec-vol2-04-Ruth.pdf`, 24 pages), 600 ppi bitonal. Its PDF metadata says "Google Books PDF Converter"; every page carries "Digitized by Google". It repeats two pages (12–13 again as 14–15) and lacks the last page of Ruth (leaf 292 of A). |
| C (not used) | `1818-oxford-septuagint-edited-by-holmes-and-parsons-volume-2` (and `-volume-1`, `-3`, `-4-5`) | Another upload of the set. |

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
infra`/`postea`/`constanter` (the manuscript spells it so later too), `in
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
  here, comma-separated as printed. A list in parentheses after `sic infra`
  or `sic postea` names manuscripts that read so *elsewhere*, not here: it
  goes in `marks`, not `witnesses` (`Χελλαιων (sic infra, X, XI, 15 ...)
  131` is 131 alone). A parenthesized manuscript with a remark on its
  reading *here* (`(56. ex emend.)`, `(primo: habet m. rec. 16.)`, `(63.
  ut videtur)`) is a witness, on a line of its own with the remark in
  `marks`.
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

## Ruth (the pilot)

Done 2026-12-07 (method `hp-pilot-1`): copy A leaves 279–292, all 85
verses.

| | |
|---|---|
| Leaves | 14 (13 read from copy B, 1 from copy A) |
| Note lines | 1,583 (about 115 a leaf) |
| Rows | 4,872, of 977 notes; 4,377 `ok` |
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
