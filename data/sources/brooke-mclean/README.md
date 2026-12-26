# Brooke–McLean, *The Old Testament in Greek* — the Greek manuscripts of its apparatus

Our own transcription of the Greek manuscript evidence in the apparatus of
the Larger Cambridge Septuagint (A. E. Brooke, N. McLean, and from 1927
H. St J. Thackeray, *The Old Testament in Greek according to the text of
Codex Vaticanus ... with a critical apparatus*, Cambridge, 1906-1940), made
directly from public-domain page scans (#219, part of #217). No digital
Septuagint text (Rahlfs, Göttingen or any other) is a source of any
character here.

Status: Genesis (leaves 17-170 of part I.1), Exodus and Leviticus (leaves
13-151 and 163-263 of part I.2), Numbers and Deuteronomy (leaves 13-152 and
153-280 of part I.3), Joshua, Judges and Ruth (leaves 29-137, 138-240 and
241-251 of part I.4) and 1-4 Kingdoms (leaves 17-216 of part II.1, 15-203 of
part II.2), every note on the Greek manuscripts transcribed, proofread and
loaded into `gsb.sqlite` (`witness_readings`, source `brooke-mclean`). The
owner's ruling (2026-12-07, #219): go on with 1-4 Kingdoms, with a second, independent
proofreading pass on every page; the Octateuch later. Judges followed
for #222 (rule 4 in Judges, whose B text is revised throughout). Genesis
to Joshua (2026-12-25) finish the Octateuch.
The steps for a reading are the
[`gsb-brooke-mclean` skill](../../../.claude/skills/gsb-brooke-mclean/SKILL.md).

## Scans and why they are public domain

The edition came out in parts. Only the parts published in 1930 or earlier
are in the public domain in the United States (published before 1931), so
only these are used. Each part's year is the one printed on its title page
in the scan ("CAMBRIDGE / AT THE UNIVERSITY PRESS / <year>"), read on the
image:

| Part | Contents | Title page | archive.org identifier | archive.org rights field |
|---|---|---|---|---|
| I.1 | Genesis | 1906 | `p1oldtestamentin01broouoft` | "possible-copyright-status: NOT_IN_COPYRIGHT" |
| I.2 | Exodus and Leviticus | 1909 | `p2oldtestamentin02broouoft` | none set |
| I.3 | Numbers and Deuteronomy | 1911 | `p3oldtestamentin01broouoft` | "possible-copyright-status: NOT_IN_COPYRIGHT" |
| I.4 | Joshua, Judges and Ruth | 1917 | `p4oldtestamentin01broouoft` | "possible-copyright-status: NOT_IN_COPYRIGHT" |
| II.1 | I and II Samuel (1-2 Kingdoms) | 1927 | `p2oldtestamentin01broouoft` | "possible-copyright-status: NOT_IN_COPYRIGHT" |
| II.2 | I and II Kings (3-4 Kingdoms) | 1930 | `p2oldtestamentingr02broouoft` | "possible-copyright-status: NOT_IN_COPYRIGHT" |

All six are University of Toronto scans (contributor "Kelly - University of
Toronto", II.2 "Robarts - University of Toronto"), with no `rights` or
`licenseurl` field and no usage terms of their own. The scans are mechanical
reproductions and add no copyright. The title-page versos print "All rights
reserved", the publisher's notice of the time; it does not survive the end
of the US term (a work published in 1930 entered the US public domain on
1 January 2026). I.2's scan has no rights field: its 1909 title page is the
evidence. (Another scan of I.2, Google's `oldtestamenting01thacgoog`, is
marked NOT_IN_COPYRIGHT but carries Google's usage request; it is not used.)
Of the editors, Thackeray died in 1930, Brooke in 1939 and McLean in 1947,
so the parts are out of copyright under life plus 70 years too.

**Not used:** II.3 I and II Chronicles (title page 1932,
`p3oldtestamentin02broouoft`), II.4 I Esdras and Ezra-Nehemiah (1935,
`p4oldtestamentin02broouoft`), and III.1 Esther, Judith, Tobit (1940). The
edition never reached the other books. The site says so on every verse
outside Genesis to 4 Kingdoms: "Not covered: this part was published after
1930, or the edition never reached this book."

The images stay out of the repo: `npm run gsb:brooke-mclean -- fetch PART
LEAF...` puts them in `~/.cache/gsb-brooke-mclean/<identifier>/leaf-NNNN.jpg`
(`$GSB_BROOKE_MCLEAN_CACHE` to move it), leaf L being archive.org's
`/page/n<L-1>.jpg`.

## What is transcribed (rule 21)

Each page prints the text (B), a line of B's own corrections and A's
spellings, the line of authorities extant on the page
(`AMNa-km-ya₂b₂e₂𝔄ℭ𝔈𝔏𝔖`), the main apparatus, and a last apparatus of
hexaplaric readings. We take the **Greek manuscripts of the main apparatus
only**:

- **Kept:** the uncials (A M N, Δ₁₀ and the other fragments; B where cited
  with the lemma), the minuscules with their sigla as printed (a-z, the
  second alphabet a₂ b₂ e₂, and b′ and the italic 𝑏, which the edition sets
  apart from b), their hands (`qᵃ`, `N*`, `hᵇ?`), the edition's
  `rell` (the rest of the minuscules) and `omn`, and the Holmes–Parsons
  numbers it cites in angle brackets from that edition (`⟨βηθλαιεμ 131⟩`),
  kept as Greek manuscripts with the mark `⟨HP⟩`.
- **Left out:** the versions (𝔄 Armenian, ℭ Bohairic, 𝔈 Ethiopic, 𝔏 Old
  Latin, 𝔖 Syro-hexaplar, and their readings in Latin), the Fathers
  (Theodoret, `Thdt`; the anonymous `Anon`; Origen), the Syro-hexaplar's
  signs (`sub ※`, `sub ÷`; for a Greek manuscript's own, see "Origen's
  signs"), the line of B's corrections (Swete's apparatus
  has B's hands), and the whole hexaplaric apparatus at the foot (`α′ σ′
  ...`, the Three, #217 and #221). A reading cited for a version alone is
  left out with it; where a version shares a reading with Greek
  manuscripts, the version's siglum alone is dropped.

### Origen's signs

From Genesis on, a sign (※ or ÷) that the edition gives to a **Greek
manuscript** is kept, since #222 rule 2 uses it. **Judges, Ruth and 1-4
Kingdoms were transcribed before this rule and their signs were not
recorded:** no sign in their rows says nothing about the page.

- A sign belongs to the manuscript it is printed against, with no space
  before the parenthesis: `aG(sub ※)bc`, `v(mg)(sub ※)`, `⟨127 (sub ※)⟩`.
  The parser gives that manuscript a row of its own with `(sub ※)` in
  `marks`, and the others rows without it. The same holds in the lemma's own
  witnesses (`αυτου aG(sub ※)M] om rell`: G reads the word, under the sign).
- A sign printed after a run may name its own manuscripts: `M(mg)acmvxzb₂c₂(sub
  ※ Mᵐᵍz)`, or in the double brackets, `xc₂ ⟦sub ※ Gvᵐᵍ | ...⟧`. It is copied
  so, and the parser gives the sign to the manuscripts it names and to no
  other witness of the reading. `check` names one that is not a witness of
  the reading.
- A sign on the whole reading stands as printed: `sub ÷ jv` (the lemma's own
  words are under the sign in j and v: kept though they read the same
  words), `pr ※ κ̅ς̅ v(mg)`. Every row of the reading has it in `marks`
  (`sub ÷`, `※ (mg)`).
- A detail naming another manuscript stays as printed, `om κυριος M rell(hab
  sub ※ v-mg)`: the sign is v's, not that of the row's own manuscript, and
  the mark says so.
- "÷ is the hexaplaric obelus. Varying forms of this (a dash with one dot
  below, ∼) are only noted for 𝔖" (I.1 leaf 16). So a Greek manuscript's
  obelus is written ÷ whatever its form on the page: at 50:22 z's is printed
  as a dash with one dot.
- The metobelus, which closes the words under a sign, is written `↙`
  wherever it stands. It is a mark of the reading in the rows, not one of its
  words.
- Left out: a sign resting only on 𝔖 or another version, and every reading
  of the Three. A sign given for 𝔖 and a Greek manuscript together (`sub ※
  G𝔖`) is kept for the Greek one (`sub ※ G`).

### Genesis (part I.1)

The leaves: I.1 17-170 (printed pages 1-154; leaf L is page L-16). The
preface is leaves 9-12, the lists of symbols 13-16, the corrections 171.
What differs from the later parts:

- **The text is A's where B is missing.** B's first hand begins at 46:28.
  "The text of the Vatican MS. should be followed wherever extant, its
  lacunae being supplied from the Alexandrian or another uncial MS." (leaf
  9). "The symbol placed at the top of the outer margin on each page is that
  of the MS. which supplies the text" (leaf 9): A up to there, then B. The
  manuscript of the text is not on the line of authorities, so A is absent
  from `# witnesses` before 46:28 and still cited with the lemma it
  supports (`της γης ADMehjq]`). The notes between text and line of
  authorities (small errors of the text's manuscript and the uncials) are
  left out, as elsewhere.
- **Greek uncials** (leaves 13-14): A, B, D, E, F, G, L, M, S and the fragments U₂
  U₃ U₄ Δ₂ Δ₃ Δ₄ Δ₅. **D is burnt:** upright D is "the text of fragments still
  legible", italic *D* (type `𝐷`, U+1D437) is Grabe's collation and `𝐷ˢⁱˡ`
  "readings inferred from Grabe's silence". The parser counts all three as
  the manuscript D. S is Sinaiticus.
- **Cursives** (leaf 14): b is Holmes-Parsons 19 alone; the italic `𝑏` (108)
  is cited only "to supply lacunae in b and some hexaplaric notes". There is
  no b′. **c₂ is 135 (Basel), not the c₂ of Kingdoms (127);** a₂ continues E;
  b₂ is 29; d₂ is 61, a lectionary.
- **Blackletter is a version, left out, even where it looks like a capital:**
  𝔄 Armenian, 𝔅 Bohairic (not B), ℭ Sahidic, 𝔈 Ethiopic (not E), 𝔏 Old
  Latin (not L), 𝔓 Palestinian Aramaic, 𝔖 Syro-hexaplar, with their raised
  letters (`𝔅ˡʷ`, `𝔈ᶜᶠᵖ`), `-ed` and `-cod(d)`.
- **Fathers and other writers, left out:** `Phil Jos Evan Acta Paul Heb Cath
  Apoc Clem-R Barn Just Theoph Clem Hip Or Adam Eus On Ath Cyr-hier Chr Thd
  Cyr Jul-ap-Cyr Thdt A-Z T-A Theod-ap-Clem Iren Cyp de-P-C Nov Hil Luc Tyc
  Prisc Spec Anon Tract Vulg`, with `-gr -lat -arm -syr -ed -cod(d) -txt
  -mg`. `A-Z` and `T-A` are dialogues, not the manuscript A.
- **Fractions** follow a Father's name (`Chr ⅐`): "the denominator the number
  of times that the words in question are quoted by that authority, and ...
  the numerator the number of times that it supports the particular variant"
  (leaf 16). They go out with the Father. A number after a Father is never a
  Holmes-Parsons number; those stand in ⟨ ⟩.
- **`rell` and `omn`** are "the rest of the selected cursives" and "all the
  selected cursives" (leaf 16). The other Greek manuscripts are "given in
  full. If any are omitted it is because their evidence is not decisive for
  or against the particular variant" (leaf 10): an uncial not named beside
  `rell` is neither for the reading nor against it, and
  `data/reports/brooke-mclean-b-alone.tsv` counts it so. Where `omn` is Latin
  *omnia* and not the cursives (1:31 `rescr omn 𝐷ᵃ`), put it in
  parentheses, `rescr (omn) 𝐷ᵃ`.
- **Hands** (leaf 13): `*` is the first hand; in the cursives `ᵃ` is a
  correction by the same or a contemporary hand and `ᵇ` by a later one.
- **Manuscript groups.** The Genesis preface makes no statement about them.
  What the edition says elsewhere: of b and 𝑏, "Its close resemblance to the
  Chigi MS. (H. and P. 19) suggested the advisability of using separate
  symbols for the two only where their readings differ" (I.2 leaf 9, on 108);
  Chrysostom and Theodoret are quoted "in view of their important evidence
  for the text of the Lucianic recension" (I.4 leaf 258, the preface to the
  Octateuch); Zuqninensis is "of the type shewn by the cursive manuscripts
  glnow" (I.4 leaf 11, of Judges only).
- **Numbering.** The edition divides the verses as Swete does. Where that is
  not our numbering (its 3:1 begins at our 2:25, its 6:1 is our 5:32 and 6:1,
  its 15:20 takes in our 15:21, and 23:5/6, 23:14/15 and 24:25/26 divide
  elsewhere) the leaf files keep the page's numbers and the rows step maps
  them.
- **Unmatched by design:** a remark on no words (`multa rescr Aᵈ`), words the
  edition prints only in part (`ουρα sup ras`), and αναμεσον in one word for
  our ἀνὰ μέσον.
- **Fragments collated later:** six papyri, in the prefaces of I.3 and I.4
  ("Fragments collated in the prefaces", below).

**Printed corrections.** Leaf 171 corrects the notes, and so do later lists in
I.3 (leaf 281) and I.4 (leaves 274-275). Those on Greek manuscripts are in
`apparatus/gen/corrections.txt`; those on Fathers and versions are left out. Whoever transcribes a leaf applies the corrections of
its verses in the leaf file and says so in a comment under `# done`, giving
what the page itself prints:

```text
# corrected 1:12: the page prints ⟨+ επι της γης 37.63⟩; leaf 171 omits 63 (corrections.txt)
```

### Exodus and Leviticus (part I.2)

The leaves: Exodus I.2 13-151 (printed pages 155-293), its appendix 152-162
(294-304), Leviticus 163-263 (305-405; leaf L is page L+142 throughout). No
leaf holds both books. The preface is leaves 9-12 (March 1909); the lists of
symbols are Genesis' (I.1 leaves 13-16) with the additions below. What differs
from Genesis:

- **The text is B's throughout**, on every leaf. It departs from Swete's more
  than in Genesis: "In cases where the first hand of B (B*) stands almost
  alone, and one or both of the correctors' hands known as Bᵃ Bᵇ have
  introduced a reading which is supported by almost all the other
  authorities, we have usually given the latter the preference in our text"
  (leaf 9). A lemma may therefore differ from our text (Lev 1:5 οἱ υἱοὶ Ἀαρὼν
  οἱ ἱερεῖς, ours οἱ ἱερεῖς οἱ υἱοὶ Ἀαρών); it is copied as printed. The
  edition counts its occurrences in its own words, so
  `apparatus/<book>/text.txt` lists every place where they are not ours,
  spelling aside: 60 in 57 verses of Exodus, 87 in 74 of Leviticus, read from
  all the pages and the line under the text:

  ```text
  6:8: εισαξω (εξαξω B*)
  7:24: †† (+ απο του ποταμου B*) after υδωρ 1°
  ```

  The form is that of the daggers below, and `check` and `rows` read this file
  before them. A leaf file needs no comment for such a place. A note on the
  edition's word is `unmatched`: at 6:8 the reading `εξαξω B*l` is our word,
  and no other manuscript is counted as agreeing with it.
- **Daggers in the text.** Words between † † are not B's: B lacks them (36:28
  κάτωθεν to ἐπωμίδος 2°, `om ... B` in the line under the text) or reads
  otherwise (Lev 3:9 †θυσίας†, B θύρας). A pair with nothing between, ††,
  stands where B has words the edition leaves out (40:3). The edition counts
  an occurrence (`της 3°`) in its own text, so the leaf file gives each such
  passage in full, every word and where it stands:

  ```text
  # dagger 36:28: κατωθεν αυτου κατα προσωπον κατα την συμβολην ανωθεν της συνυφης της επωμιδος (om B) after επωμιδος
  # dagger 40:3: †† (+ του μαρτυριου B)
  # dagger 2:24: ισαακ (ισακ B)
  # dagger 4:26: totum comma (om B)
  ```

  `after` is the word before the daggers, with its occurrence in the printed
  text up to there (`after σκηνης 2°`), or `at the start` of the verse. Words
  B lacks always need it; the other two only where `check` asks. The witness
  is B in any hand (`B*`), a passage over two verses is a comment for each,
  and several in a verse stand in the order of the page. `rows` counts with
  the edition's words, and a note on one of them is `unmatched`: it is never
  laid to another word of ours. Where our text has the edition's word itself
  (2:24), the comment changes nothing.
- **b, b′ and 𝑏.** 108 (Vat. Gr. 330) is now collated: "we have used b as the
  symbol for the two MSS. where they agree: while b′ denotes the Chigi MS. by
  itself, and 𝑏 the Vatican MS. by itself. The hands of different scribes in
  the one MS. are denoted by b* bᵃ bᵇ, and in the other by 𝑏* 𝑏ᵃ 𝑏ᵇ" (leaf 9).
  So b is 19 and 108 together, not 19 alone, and `b*` is a hand of 19: it is
  transcribed `b*`, and the rows file `b*`, `bᵃ` and `bᵇ` under b′ (`b′*`),
  in Judges and Ruth too: parts I.3 and I.4 do not repeat the rule, but
  Judges 18:6 cites `bᵃ` beside 𝑏, as Exodus 9:14 cites `bᵃ𝑏`. The three are
  three shapes, to be told apart in every run.
- **Uncials and fragments.** A, F, M; G (Colberto-Sarravianus) from Exodus 40:3
  on, and through Leviticus with gaps; N from Lev 13:59. D, E, L and S end with
  Genesis. The preface of I.3 (leaf 9) names those this one forgot: N is "Codex
  Basiliano-Vaticanus", Rome Vat. Gr. 2106, with Venice, St Mark's Gr. 1; **U₅**
  a papyrus of Ex 19:1, 2, 5, 6 (Amherst Papyri 191); **Δ₆** a vellum fragment
  of Lev 22:3-23:22.
- **F's hands.** Fᵃ corrects in uncials, Fᵇ (and Fᶜ) in cursive. Where F's
  first hand is lost the line of authorities prints only the corrector
  (`AFᵇMa-b₂`, leaf 120; `AF⁽*⁾ᵇMa-b₂`, leaf 118: the first hand on part of
  the page). Copy it so.
- **Cursives** are Genesis' letters and manuscripts: a 15, c 38, d 44, e 52,
  f 53, g 54, h 55, i 56, j 57, k 58, l 59, m 72, n 75, o 82, p 106, q 120,
  r 129, s 131, t 134, y 121, z 85, b₂ 29, c₂ 135, d₂ 61; u, v, w, x and a₂
  have no Holmes-Parsons number of their own. c₂ breaks off at Ex 15:1; d₂, a
  lectionary, is there only for its lessons and stands in parentheses.
- **Holmes-Parsons numbers added** (leaf 10): 105, 132 (a lectionary), 133 and
  136 (excerpts).
- **Versions, left out,** gain 𝔏ᶻ (the Munich palimpsest) to Genesis' list.
  **Fathers, left out,** gain `Did` (the Didascalia).
- **The Three inside the main apparatus.** A reading labeled for Aquila,
  Symmachus or Theodotion is left out (g's at Lev 13:7, 13:8, 13:11, 13:36,
  15:3 and 16:8). A sign on a witness stays: `v(sub θ′)`.
- **New Testament quotations** are printed in full at the head of a verse's
  notes, closed by a double line (‖); under a range they can stand alone (`7, 8
  ηυξησεν ο λαος ... Acta vii 18`). They are left out.
- **The ode, Exodus 15,** has only the witnesses of the rest of the book; the
  Psalter manuscripts that hold it are not cited (leaf 10).
- **Manuscript groups.** The preface says nothing of them beyond b and 𝑏.
- **Numbering** is Swete's own in both books, Exodus 35-40 and Lev 5-7
  included; the verse numbers and first words of every page were compared with
  his. `data/sources/swete/02-exod.tsv` and `03-lev.tsv` have our numbers,
  which differ from the page's at Exodus 18:18, 20:13-15, 21:16-17, 25:6-35,
  28:16-39, 30:2, 32:9 and 35:8-40:32, and Leviticus 6:31-7:28, 8:10-11,
  25:52 and 26:1.
  Hebrew numbers stand in parentheses beside them and in the text: `36 (28)`
  in the margin is verse 36. The leaf files keep the number outside the
  parentheses and the rows step maps it (its 36:23 is our 39:16, its 38:26 our
  38:8). **4:26** is printed between daggers, for B lacks it; our text has no
  such verse, and its rows have none (`no-verse`).
- **Exodus 36:8-39:23.** Fᵇ, G, c, k and m, with 𝔄 𝔈ᶜ 𝔖, have these chapters
  in the Hebrew order. The edition takes them off the line of authorities here
  ("8—XXXIX 23 quae habent FᵇGckm𝔄𝔈ᶜ𝔖 uide in Appendice ad Exodum", leaf 138):
  leaves 139-147 are `AMabd-jln-wy-b₂`, `AFMabd-iln-b₂` and the like, and `rell`
  does not cover the five. Their silence there says nothing about B's text.
  They come back at 40:1 (G at 40:3, k at 40:17).
- **A manuscript that omits whole verses** (`17:8-19:16 om h`, `3:22 om totum
  comma L`, `40:1 om και—(17) σκηνην k`, `6:14 om και—(xviii 11) σου f`) is no
  witness there: the rows do not count it in a range on those verses (40:14
  `d-gi-nps`), and the report of B's readings alone counts it neither in `rell`
  nor with B. Named outright in a note, it stays. A hand (`y*`) or a half, text
  or margin (`d₂(½)`, `z(txt)`) is not taken so.
- **The Appendix to Exodus (leaves 152-162) is not transcribed.** It prints
  28:23-28 after M, and 36:8-39:43 after G, with c where G has gaps, numbered
  as in Hebrew, each with a line of authorities and notes of its own. Those
  notes are on another text than B's and ours has no words for them to match.
- **Fragments collated later:** two papyri of Exodus and three pieces of
  Leviticus ("Fragments collated in the prefaces", below).

**Printed corrections.** I.2 has no page of them. I.3 leaves 281-282 print the
first list and I.4 leaves 275-276 repeat it with more; the lists in
`apparatus/exod/corrections.txt` and `apparatus/lev/corrections.txt` follow
I.4. They are applied and noted as in Genesis:

```text
# corrected 36:29: the page prints συνεσφιξεν b′u; I.4 leaf 275 b′qu (corrections.txt)
```

### Kingdoms (parts II.1 and II.2)

The leaves: 1 Kingdoms II.1 17-121, 2 Kingdoms II.1 122-216, 3 Kingdoms
II.2 15-112, 4 Kingdoms II.2 113-203 (each book starts on a new page; II.1
leaf L is printed page L-16, II.2 leaf L page L-186). The lists of
manuscripts are II.1 leaves 11-12 and II.2 leaf 13. What differs from Ruth:

- **Sigla.** The second alphabet runs to c₂ d₂ e₂ f₂ (`v-c₂` is v to z,
  then a₂ b₂ c₂); fragments carry a number (`U₇`); 3-4 Kingdoms add Z, d₂,
  f₂ and the italic 𝑖 beside i; Z₂ (2 Kingdoms) is a Greek uncial fragment.
  **Z₃ is left out:** it is Aquila (3-4 Kingdoms). Hands as
  printed: `A¹` (a superscript I), `A′`, `z(mg)`, `244ᵇ`, `244ᵐᵍ`.
- **Left out besides the versions:** the Fathers and other writers (`Chr`,
  `Thdt`, `Eus`, `Jos`, `Or-gr`, `Cyr`, `Clem`, `Iren`, `Ath`, `Procop`,
  the Onomastica `On`) and NT citations (`Lc i 11`, `Acta`); every ※ and ÷
  sign, inside a word too; a reading that is its lemma again once the sign
  is gone; a manuscript's subscription naming the Hebrews, the Hexapla or
  the Three (z's in 1 and 2 Kingdoms, rule Q1).
- **Verses B lacks** (1 Kgdms 17:12-31, 17:55-18:5, 18:10-11 and others),
  which the edition prints as a group's long reading: the group's line
  (`17:55-18:5 hab 55—XVIII 5 Ab(c)d-jlmopqstw(x)zc₂e₂`), then each verse
  as a reading with no lemma, the group's sigla, and its variants in ⟦ ⟧.
  Their rows have no verse in our text (`no-verse`).
- **The line of authorities.** Seven pages print it without e₂ though they
  cite e₂ throughout (II.1 leaves 20, 55, 77, 81, 94, 153; II.2 leaf 103),
  II.2 leaf 67 prints M for the N it cites, and II.2 leaf 139 leaves out
  the r it cites at 4 Kgdms 8:23; the leaf files add the siglum, taking it
  for the printer's slip.
- **3 Kingdoms' numbering.** The edition numbers 3 Kingdoms in B's order,
  as Swete prints it (4:17-33, chapters 5-7, 10-11, and 20-21 swapped, 22:44
  on). The leaf files keep the page's numbers, the numbers of Swete's
  apparatus (`data/sources/swete/apparatus/11-3kgdms.tsv`, its `ref`
  column), and the rows step maps them to our verses as it does Swete's.
- **Verse numbers as printed.** In 2 Kingdoms 23 (the list of David's men)
  the edition numbers some names otherwise than our text: its 23:30
  (τοῦ Ἐφραθαίου) is the end of our 23:29, its 23:31 our 23:31a, its 23:40
  our 23:30 and its 23:41 our 23:31b. The leaf files keep the page's
  numbers, and the rows give ours (`BM_NUMBERS` and `BM_HALVED` in
  `src/gsb/brooke-mclean-cli.ts`).

**The Lucianic manuscripts** (#222 rule 4), from the list of manuscripts
(II.1 leaves 11-12, read on the scan; II.2 leaf 13 keeps the symbols for
Kings). The list gives each siglum the number of Rahlfs' catalog, which
keeps Holmes–Parsons' numbers for these, and the library, which matches
Holmes–Parsons' manuscript of that number: b′ is 19 (Rome, Chigi R. vi. 38), 𝑏 is 108 (Vat. Gr. 330), and
b is the two agreeing ("b = b′ + 𝑏"); o is 82 (Coislin 3), c₂ is 127
(Moscow, Syn. Libr. Gr. 31) and e₂ is 93 (Brit. Mus. Royal 1 D. ii).

The family grouping is the sigla: the edition groups its minuscules by the
letters it gives them, and prints them together (in Ruth `glnoptvwe₂`
often stand together, `MNhikmqrub₂`, `bcx`, `dejs` and `efjs`). The sigla
stay as printed so a later comparison can group them; mapping each siglum to
its Rahlfs number and family is part of the comparison (#217), not of this
pilot.

### Judges (part I.4)

The leaves: I.4 138-240 (printed pages 784-886; leaf L is page L+646).
What differs from Kingdoms:

- **One text.** The edition prints Judges as one text, B's, with A's
  readings set in Clarendon type in the apparatus (Part IV preface, leaf
  11). The type is not recorded: A is a siglum like the others. Swete's
  Judges (our text) is B's too.
- **The edition's text** differs from ours, spelling aside, in seven places
  (`text.txt`), where it prints a corrector's word and Swete keeps B*'s: 9:24,
  9:42, 11:24, 11:40, 13:14, 20:25 and 20:47. Each place where Swete's notes
  set a corrector against B* was looked up on the page (#459); at the others
  (1:12 αζα, 10:6, 14:9, 18:15, 20:33) the edition keeps B* as he does. In
  2-4 Kingdoms, checked on the page or from the edition's notes that name B's
  hands, it always does, so they have no `text.txt`. Rule 4 of our text reads this file (`data/README.md`).
- **Sigla.** Z (Zuqninensis), K (the Leipzig palimpsest), G
  (Colberto-Sarravianus), Δ₈ and Δ₉ (Δ₉ is the Munich fragment of 5:8-12)
  and d₂ are cited besides those of Kingdoms; e₂ begins only with Ruth.
  Restored letters of a fragment are kept in square brackets inside the
  word (`ι̅[ηλ] Z`), and the parser reads them as part of it. The line of
  authorities prints b′ and the italic 𝑏 (`AMNa(b′)𝑏-e(f)g-b₂`); where a page
  cites the upright b but leaves it out of that line, the leaf file adds it
  (I.4 leaves 196-202), as it adds a missing siglum in Kingdoms.
- **The Lucianic manuscripts** (#222 rule 4): in Judges the edition's
  preface (Part IV, leaf 11) groups the text of K and Z with "the cursive
  manuscripts glnow"; the list of manuscripts (Part I.1, leaf 14) gives g
  = Holmes–Parsons 54 (Paris, Reg. Gr. 5), l = 59 (Glasgow), n = 75
  (Oxford, Univ. Coll. 52), o = 82 (Coislin 3) and w (Athens, Nat. Libr.
  44, no Holmes–Parsons number).
- **Left out besides those of Kingdoms:** G's signs in parentheses
  (`G(sub ※)` is G), readings labeled for the Three inside the main
  apparatus, the Fathers `Ver`, `Cyp`, `Theoph`, `Clem`, `Tract`, `Spec`,
  `Cyr`, `Or-lat`, `Or-gr`, `Phil-arm`, `Ath`, `Luc`, `Anon`, and readings
  in Coptic script. A note printed across both columns at the foot of a
  page belongs to the hexaplaric apparatus and is left out with it, labeled
  or not (20:6 `αφροσυνην] μυσος k`, 20:31 `πυρσον] πυρκαιαν ητοι φανον k`).
- **Printed slips kept as printed:** the lemma `εκκυθαρω` at 7:4 (for
  εκκαθαρω), `αν 2°` at 13:23 (our text's third ἄν), `σισαρα 1°` at 4:22;
  the run `diglnptvw` at 5:5 is printed out of order and split `di
  glnptvw`; a missing `⟩` at 11:17 is closed.

### Numbers and Deuteronomy (part I.3)

The leaves: Numbers I.3 13-152 (printed pages 407-546), Deuteronomy 153-280
(547-674; leaf L is page L+394 throughout). No leaf holds both books and
neither has an appendix. The preface is leaves 9-11 (September 1911). It says
"we have made no serious modifications in our method of presenting the
evidence" (leaf 9), so what is said above of Exodus and Leviticus holds here
too: the text is B's with the correctors' readings the edition prefers
(`text.txt`), daggers, b with b′ and 𝑏 (`b*`, `bᵃ` and `bᵇ` are filed under
b′), New Testament quotations and the page's own verse numbers. What is new:

- **Uncials and fragments** (leaf 9). **Θ** is the Washington codex of
  Deuteronomy and Joshua (5th century); its text is near that of g and n. It
  is on the line of authorities from the first leaf of Deuteronomy, though
  1:1-17 are lost in it. Type the Greek capital `Θ`: the parser takes it for a
  siglum wherever it stands alone or in a run. The other Greek capitals are not
  sigla but in `Δ₇`. **H** is a palimpsest in St Petersburg (Numbers), **K**
  one in Leipzig (fragments of Numbers and Deuteronomy, and of Joshua and
  Judges), **Δ₇** a fragment from Sinai (Num 32:29-30), in parentheses on its
  leaf's line (136). **U₆**, a papyrus of Deut 32:3-6 and 8-10, is in the
  preface's list alone: it is not on the lines of leaves 266 and 267 and no
  note there cites it.
- **K in Deuteronomy** "was omitted by mistake from the body of our notes"
  (leaf 10). Its readings are printed on that leaf only: Deut 2:8-10, 2:15-19,
  9:1-10, 18:21-19:1, 19:6-9, 21:8-12 and 21:17-19. It is on no line of
  authorities, and its absence from the notes says nothing. They are in
  `apparatus/deut/v1p3-0010.txt`: the page names K once, at the head, and the
  file gives every note the siglum; where the page prints only K's word, the
  `{ }` lemma is the edition's. Its `# witnesses` line has K in parentheses,
  as "Fragments collated in the prefaces" explains.
- **Which uncials run where in Numbers**, from the margins: G 1:1-7:85,
  11:18-18:2, 18:30-20:22, 25:2-26:3 and 29:12-36:13; H with many gaps to
  36:13; K 5:17-18, 5:24-25, 7:18-47, 15:11-24, 27:1-29:2, 35:19-22 and
  35:28-31; M all but 29:23-31:4; **S** (Codex Sinaiticus, a Roman S among the
  uncials; the black-letter 𝔖 is a version) scraps in 5:26-7:20. **In
  Deuteronomy:** Θ 1:18-5:16 and from 6:18; G 4:11-26, 7:13-17:14, 18:8-19:4
  and 28:12-31:11; N all but 28:40-30:16; F's first hand all but 28:63-29:14,
  where Fᵇ is cited.
- **Minuscules missing for a while.** Numbers: j to 3:13 and 34:29-36:13, m
  4:32-5:1, 7:71-78, 23:6-17 and 29:16-23, y 4:43-6:7, f 6:14-18:11, w
  20:6-21:13, b₂ 22:5-11, r 25:3-26:9, u 27:11-28:24, h 29:11-30:2, 33:8-36
  and 35:17-25. Deuteronomy: j to 1:3 and 9:2-12:3, v 1:22-41 and 13:3-19:6, h
  11:21-12:1, 14:22-15:5, 15:18-17:2, 17:7-19:16, 20:11-21:5, 21:9-22,
  23:25-26:15, 28:19-49 and 29:7-17, m 16:14-17:2 and 28:35-60, u
  19:11-20:18, w from 34:9. d₂ is cited in both books in short stretches only
  (Num 11:16-17, 11:24-29, 24:2-9, 24:17-18; Deut 1:8-17, 4:1-15, 5:1-10,
  5:22-6:5, 6:13-18).
- **The edition's text** differs from ours, spelling aside, in 126 places in
  Numbers and 96 in Deuteronomy (`text.txt`). It has Deut 23:2, 23:12 and
  25:16, which B* omits and our text lacks, so their notes stay unplaced.
- **Verse numbers** are those of Swete's page, which the rows turn into ours
  (the page's Num 1:24-35 are our 1:26-37, its 13:1 our 12:16, and its 16:37
  ends inside our 16:38), but for seven verses: the edition's Num 6:24, 25,
  26, 27 are Swete's 27, 24, 25, 26, and its 10:34, 35, 36 are his 35, 36, 34
  (`BM_NUMBERS` in `src/gsb/brooke-mclean-cli.ts`). A leaf file and `text.txt`
  have the page's numbers.
- **`λ̥`**, a λ with a small ο below, is the sign for "the rest" (οἱ λοιποί),
  the other translators, where a manuscript marks a word with it. It stays on
  its witness: `v(sub λ̥)` (Num 10:6, 16:33, 20:6).
- **Printed slip kept as printed:** `om και 1°—λεβωνα p*s` (Num 33:21), where
  the edition's own word is λεμωνα.
- **Holmes-Parsons numbers added** (leaf 9): 28 (Vat. Gr. 2122) and 46 (Paris,
  Coislin Gr. 4). Inside ⟦ ⟧ the page prints these numbers without ⟨ ⟩, a
  point before them where sigla go before: `om υμων 2° N .71`, `om υμων 3°
  hp .71` (Deut 12:6). They are copied so.
- **Versions, left out,** gain 𝔅ᵛ, 𝔓 with raised letters and 𝔖ᵐ (Masius).
  `On` (the *Onomastica*) is a Father's work and goes too: it stands after
  names (Num 33:18 `ραθμα Gckᵃ?x On`).
- **The Three inside the main apparatus:** Deut 32:8 gives g's `+ α′ εις
  ψηφον ... σ′ υιους ιη̅λ`, left out like the others.

**Printed corrections.** I.3 leaf 282 prints the first list for these books and
I.4 leaves 276-278 repeat it with more. `apparatus/num/corrections.txt` and
`apparatus/deut/corrections.txt` follow I.4. II.1 and II.2 have none.

### Joshua (part I.4)

The leaves: I.4 29-137 (printed pages 675-783; leaf L is page L+646
throughout), then Judges from 138. There is no appendix. The preface is leaves
9-12 (1917). What is said of Exodus to Deuteronomy holds here too: B's text
with corrections (`text.txt`), daggers, and b with b′ and 𝑏. What is new:

- **Which uncials run where,** from the margins: A and N throughout; F
  1:1-2:9, 2:16-4:5, 4:10-5:1, 5:7-6:23, 7:1-9:33 and 10:37-12:12 (elsewhere
  only Fᵇ); M 1:1-10:6 and from 22:34; Θ 1:1-3:3 and from 4:10; G 9:33-19:23;
  K 10:39-11:16, 12:2-16 (5-8 damaged) and 22:7-23. **Δ₈** is the Joshua roll
  (Vatican, Pal. Gr. 431), whose captions give short stretches of chapters
  2-10.
- **Minuscules missing for a while:** w to 2:10, 13:2-6 and 13:8-14:2, then
  from 14:16 to 21:41 but for 18:1-11, single verses of chapter 19 and
  19:47a-21:8; h 8:14-23, 13:23-14:5, 15:7-12 and 21:23-42; f 12:2-13:4; u
  15:18-16:9. d₂ is cited in chapters 3 and 5 only, in parentheses. Θ and j
  stop at the end of the book.
- **Holmes-Parsons numbers** 209, 236 and 237 are cited besides those of the
  Pentateuch.
- **Lists of names** (chapters 13, 15, 18, 19, 21): B stands nearly alone,
  often with h, q and r, and A reads another form for almost every name
  (15:42 `λεμνα] λεβνα AGNabcfksvxya₂`). Each name is a note of its own, so the
  rows give A one reading for each name of ours. The page says "multa
  perobscura in A" (much in A is hard to read) at 15:42-44.
- **Verses B lacks:** 8:13, 8:26, 10:15, 10:43, 13:33 and 20:4-6 stand in the notes only, as
  in Kingdoms: the words, their manuscripts, and the variants in ⟦ ⟧. Our text
  has no such verses, so their rows have none (`no-verse`).
- **Verse numbers** are Swete's, chapter 9 included, where 9:3-8 are the
  Hebrew 8:30-35. They differ in 19:47-48a and 24:29-31a, where the edition
  keeps B's order with the Hebrew numbers (`BM_NUMBERS`), and in 12:21-22,
  which Swete prints as one verse (`BM_HALVED`). Lettered verses are the
  page's: 15:59a, 19:47a, 19:48a, 21:42a-d, 24:31a, 24:33a, 24:33b.
- **The edition's text** differs from ours, spelling and the division of words
  aside, in 19 places (`text.txt`).

**Printed corrections.** I.4 leaves 278-279, in
`apparatus/josh/corrections.txt`. Leaf 279 goes on with those of Judges and
Ruth, in `apparatus/judg/corrections.txt` and `apparatus/ruth/corrections.txt`,
applied to those books' leaf files after their proofreading.

### Fragments collated in the prefaces

The prefaces of I.3 and I.4 collate Greek fragments the notes had missed. Each
is in a leaf file of its book, under the preface's leaf, and gets a siglum of
ours, for the edition gives it none but K:

| Siglum | Fragment | Where | Leaf file |
|---|---|---|---|
| K | the Leipzig palimpsest (the edition's siglum) | Deut 2, 9, 18, 19, 21 | `deut/v1p3-0010.txt` |
| P₁₀₀₇ | Oxyrhynchus papyrus 1007 | Gen 2-3 | `gen/v1p3-0010.txt` |
| P₁₀₇₄, P₁₀₇₅ | Oxyrhynchus papyri 1074, 1075 | Exod 31-32; 40 | `exod/v1p3-0011.txt` |
| P₁₁₆₆, P₁₁₆₇ | Oxyrhynchus papyri 1166, 1167 | Gen 16; 31 | `gen/v1p4-0012.txt` |
| R₁, R₂, R₃ | Vienna, Rainer, Litt. Theol. 1-3 | Gen 37-40 | `gen/v1p4-0012.txt` |
| P₁₂₂₅, P₁₃₅₁ | Oxyrhynchus papyri 1225, 1351 | Lev | `lev/v1p4-0012.txt` |
| Δ₁₁ | Munich Gr. 610, no. 2 | Lev | `lev/v1p4-0012.txt` |
| J₁ | Manchester, John Rylands Gr. Pap. 1 | Deut | `deut/v1p4-0012.txt` |
| P₁₁₆₈ | Oxyrhynchus papyrus 1168 | Josh 4:24 | `josh/v1p4-0012.txt` |
| Δ₁₂ | a Sinai fragment printed by Harris, his no. 2 | Judg | `judg/v1p4-0012.txt` |

- The sigla stand in parentheses on the `# witnesses` line, `(P₁₀₀₇)`. A
  fragment covers a few words of a verse and the leaf says which only in its
  comments, so its silence is not counted for B, in the study page or in
  `data/reports/brooke-mclean-b-alone.tsv`.
- Munich 610 no. 1 (Gen 37-38) has "No variants". The Old Latin, Coptic and
  Palestinian Aramaic fragments of the same prefaces are versions and are left
  out. II.2's preface has none.

## Files

| File | What |
|---|---|
| `apparatus/<book>/v<vol>p<part>-<leaf>.txt` | One leaf's notes, as printed (the source of truth). |
| `apparatus/gen/corrections.txt` | Genesis: the edition's own corrections to its notes on Greek manuscripts (I.1 leaf 171, I.3 leaf 281, I.4 leaves 274-275). |
| `apparatus/exod/corrections.txt`, `apparatus/lev/corrections.txt` | The same for Exodus and Leviticus (I.4 leaves 275-276). |
| `apparatus/num/corrections.txt`, `apparatus/deut/corrections.txt` | The same for Numbers and Deuteronomy (I.4 leaves 276-278). |
| `apparatus/josh/corrections.txt` | The same for Joshua (I.4 leaves 278-279). |
| `apparatus/judg/corrections.txt`, `apparatus/ruth/corrections.txt` | The same for Judges and Ruth (I.4 leaf 279). |
| `apparatus/<book>/text.txt` (Exodus to Judges) | The edition's own words where ours (B*'s) are others, for counting occurrences and, in Judges, for what a silent manuscript reads. |
| `apparatus/<book>/proofread-LLLL-LLLL.txt` | One batch's proofreading log while a book is under way; the coordinator joins them into `proofread.txt`. |
| `apparatus/<book>/proofread.txt` | The proofreading pass: each leaf's notes, and every difference between the two readings, settled on the image (`first`: the first reading was wrong; `proof`: the second; `both`; `place`: right, but on the next or previous leaf; `format`: two ways to write the same thing). |
| `apparatus/NN-<id>.tsv` | Generated (`npm run gsb:brooke-mclean -- rows ruth`): one row per witness of each reading, the row format of Swete's apparatus (`data/sources/swete/README.md`, "Rows"). |

### Leaf file format

```text
# p4oldtestamentin01broouoft leaf 0241 (printed page 887)
# witnesses AMNa-km-ya₂b₂e₂
# done 2026-12-07 brooke-mclean-1
1:1 εν 1°] pr εν ταις ημεραις A | ... | βαιθλεεμ B] βιθλεεμ 𝑏cknr : βηθλεεμ AMN rell : ⟨βηθλαιεμ 131⟩
```

- `# witnesses`: the Greek part of the line of authorities printed above the
  notes, as printed (a parenthesized siglum is extant on part of the page).
  A range in the notes (`h-k`, `x-b₂`) runs through it.
- One line per verse entry, `chapter:verse` (a range `2:17-18` for a note
  across verses), then the notes as printed, separated by ` | `. The
  readings of one note are separated by ` : `, as the edition prints them.
- A span that runs into another verse is as printed, `om και 2°—(8)
  στερεωμα`, `(xvi. 15)` or `(VIII 9)` for another chapter: the number belongs
  to the word after it, and an occurrence is counted in its own word's verse.
- As printed: the Greek unaccented, the lemma before `]` with the witnesses
  that read it (`βαιθλεεμ B]`), `pr` (adds before), `+` (adds after), `om`,
  an occurrence `2°`, a span `και 5°—αυτου 2°`, `post` (transposed; a bare
  number after it is a verse, `5:17 post 18 AFM...`, never a Holmes–Parsons
  manuscript), `sup ras`, `ex corr`, `bis scr`, `(uid)`, the edition's parenthesized details
  after a siglum (`q(sup ras)`, `A(-ται)`), `⟦...⟧` for its double-bracketed
  details of a long reading (`[[ ]]` on the page), `⟨...⟩` for a citation
  from Holmes–Parsons. A nomen sacrum is barred (`κ̅ς̅`).
- Details stand against their siglum with no space, `a(οις sup ras)dm`,
  `D(+𝐷)`, and against a Holmes–Parsons number inside the ⟨ ⟩, `⟨σκληρως
  31(κλ-).64⟩`, `⟨... 32(uid)⟩`: each number keeps its own. A detail after a
  Latin word keeps the space before the siglum, `ras(uid) E`.
- A detail inside a run is always in parentheses, `d(λεια ην] λιαν)p`; `⟦ ⟧`
  stand only after the whole run (inside one, `check` reports the run as not
  read).
- A colon inside a detail is spaced, `(mg : sine και)`. Latin after a siglum
  goes in parentheses, `Aᵈ(qui etiam accentus addidit)`.
- A variant inside a reading belongs to the manuscripts it names: `εν (επι 78) τοις
  δεσμωτηριοις egj ⟨78⟩` (78 reads ἐπί), `εκλεκται (-τοι dfp) ταις`,
  `ημων(υμ- o*)o`. The rows give them their own words. Where
  a variant names b′ or 𝑏 and the reading cites b, `και (+ εν 𝑏c₂e₂)
  χιλιασιν boc₂e₂`, the rows cite b′ and 𝑏 for b.
- A hand of two raised parts is written without the hyphen some pages print:
  `Fᵇᵐᵍ`.
- A manuscript's own line end, printed as a bar, is written without spaces,
  `(κα|ρα E*)`, so it does not divide the note; at the end of a word it stands
  straight after it, `μεζοο| 𝐷`. `check` names any other bar with a space
  missing, for two notes would run together there.
- `ϗ` for the καί sign, `ϟ` for the koppa, `′` after a Greek numeral, `(½)`
  after a siglum and dots for lost letters are as printed.
- A note on a range of verses has a line of its own: `15:6-15 nonnulla rescr
  Aᵈ`.
- Each Holmes–Parsons reading has its own ⟨ ⟩. Where the lemma is inside the
  first, `⟨την γην] την πηγην 31⟩ : ⟨om 18⟩`, it is the lemma of them all.
- Other lines starting `#` are comments. `# misprint c:v: what is printed`
  is a slip of the printer put right in the notes, `# added c:v: why` a
  manuscript added to `# witnesses`, `# corrected 1:12: ...` a correction of
  the edition's own (Genesis, "Printed corrections").
- A verse may be lettered (`2:35a` in 3 Kingdoms) and a range may cross
  chapters (`6:13-7:1`).
- `{...}`: a lemma supplied by us where the edition cites no lemma of its own
  for a reading (only where the edition's note is a reading only: `{λιμὸς}
  λοιμος dnv` for its `λοιμος dnv`); spelled as our text has it, its own
  apostrophe included (printed Greek keeps the page's), without the square
  brackets our text has for lost letters. For a Holmes–Parsons reading the
  braces are inside the ⟨ ⟩: `⟨{ἀναβαίνοντες} επιβαινοντες 20⟩`.

### Proofreading

Every leaf is read twice. A second agent reads the page from the image
without seeing the first reading, the two are compared note by note
(`notes` lines), and each difference is settled on an enlarged crop of the
image. The leaf file is corrected and gets a `# proofread <date>
brooke-mclean-2` line under `# done`; the differences go to the book's
`proofread.txt`.

### How the parser tells sigla from Latin

A reading's witnesses are the runs of sigla at its end. The edition prints
a run in its own order (uncials, then a-z, then a₂-z₂), so a word whose
letters run out of that order (`hab`, `sup`, `lin`) is Latin. A Latin word
whose letters happen to be in order (`in`, `bis`, `corr`) is listed in the
parser (`LATIN`) and taken as Latin, except as a reading's last run, which
is always sigla (`pr του fin` is f, i and n). `check` names any minuscule
not on the leaf's `# witnesses` line, and any run it cannot read (``sigla not
read, `d⟦λεια ην] λιαν⟧p` ``), whose manuscripts would otherwise be lost. It
also takes a folder of leaf files, inside or outside the repo: `npm run
gsb:brooke-mclean -- check <folder>`.

### Rows

The parser (`src/gsb/brooke-mclean.ts`) reads a leaf into the parsed form of
Swete's apparatus, and `apparatusRows` (`src/gsb/swete-apparatus.ts`)
matches each lemma to our words, exactly as for Swete's notes. A span into
another verse is matched at each end in its own verse, and its `words` are
`7-1:8#6`: word 7 to word 6 of 1:8. Ruth: 11
leaves, 1,025 notes, 6,044 rows; 5,981 with the lemma matched, 4 unmatched
(3:10 `σε`: Swete's text has no σέ there; B's first hand omits it, the
edition prints the corrector's), 1 ambiguous (3:16-4:12 w's long omission,
`η—ταυτης`), 1 remark on no lemma (4:19-22 `mutila in M`), 57 title rows
(`inscr`, `subscr`).

`make gsb/db` loads the rows into `witness_readings` (source
`brooke-mclean`, `manuscript` the siglum's base: `a₂`, `b′`, `𝑏`, `Δ₁₀`,
`131`, `rell`) and each leaf into `witness_leaves` (`collated`: its
`# witnesses` line). The study and review pages show them in the verse's
Manuscripts panel under Brooke–McLean.

## Genesis: measurements

- **Pages:** 154 (I.1 leaves 17-170), 13,201 notes with the two leaves of
  fragments, 55,430 rows: 55,264
  matched to our words (99.7%), 39 unmatched (words printed only in part,
  `αναμεσον` as one word, lemmas our text spells otherwise), 2 ambiguous
  (42:37), 63 on whole verses, 15 remarks with no lemma, 47 titles.
- **Proofreading:** the first reading was wrong on 11 of the notes (0.1%), 2
  of them corrections of leaf 171 not applied. The second reading was wrong
  on 9; both on 1; 209 differences were only form. The log is
  `apparatus/gen/proofread.txt`.
- **A third reading, by another maker's model:** both readings were by the
  same model, so eight leaves drawn at random (37, 39, 60, 83, 95, 106, 117,
  166) were read again, blind, by Gemini. Of 733 notes, 3 differed in what
  they say, and the image had our reading in all three; 12 differed only in
  the brackets of a Holmes-Parsons number.
- **Time:** about 1 minute of agent time a page for each reading.

## Exodus: measurements

- **Pages:** 139 (I.2 leaves 13-151), 11,441 notes with the leaf of
  fragments, 48,463 rows: 47,760 matched to our words (98.5%), 471 unmatched (390 on words only the edition
  prints, the rest words printed only in part or that our text spells
  otherwise), 1 ambiguous (26:17), 139 on whole verses, 26 on verses our text
  lacks, 10 remarks with no lemma, 56 titles. The appendix (leaves 152-162)
  is left out.
- **Proofreading:** the first reading was wrong on 5 notes, the second on 4;
  2 more were right but on the neighboring leaf; 352 differences were only
  form. The log is `apparatus/exod/proofread.txt`.
- **A third reading, by another maker's model:** eight leaves drawn at random
  (33, 35, 56, 78, 79, 91, 102, 113) were read again, blind, by Gemini. Of 664
  notes, one was wrong in both our readings: at 20:23 `om ad Phil` had been
  taken for Latin, and a and d were missing. No other note in Genesis, Exodus
  or Leviticus has sigla that read as a Latin word before a Father's name and
  were missed. The other differences were form, or a slip of the page already
  in a `# misprint` comment.
- **Not right yet:** a leaf file does not record where in a page a manuscript
  begins, so `rell` counts u at 17:12, one verse early.

## Leviticus: measurements

- **Pages:** 101 (I.2 leaves 163-263), 9,016 notes with the leaf of
  fragments, 38,227 rows: 37,648
  matched to our words (98.5%), 413 unmatched (391 on words only the edition
  prints), 2 ambiguous (8:16), 101 on whole verses, 3 remarks with no lemma,
  60 titles.
- **Proofreading:** the first reading was wrong on 3 notes, two of them a
  lemma we supply; the second on 3; 45 differences were only form. The log is
  `apparatus/lev/proofread.txt`.
- **A third reading, by another maker's model:** seven leaves drawn at random
  (174, 184, 196, 202, 213, 258, 260) were read again, blind, by Gemini. Of
  its 608 notes none showed a mistake in ours; the few differences were form,
  or a lemma we supply.
- **Time:** about 1 minute of agent time a page for each reading, in both
  books.

## Numbers: measurements

- **Pages:** 140 (I.3 leaves 13-152), 11,831 notes, 49,896 rows: 49,180
  matched to our words (98.6%), 564 unmatched, 1 ambiguous (2:34), 79 on whole
  verses, 14 remarks with no lemma, 58 titles. The unmatched are words only the
  edition prints (`text.txt`), but for 33 notes on a word printed in part
  (`sup ras`), on a span into another verse, or on a spelling.
- **Proofreading:** the first reading was wrong on 8 notes, the second on 11;
  8 more were right but on the neighboring leaf; 106 differences were only
  form. The log is `apparatus/num/proofread.txt`.
- **A third reading, by another maker's model:** eight leaves drawn at random
  (23, 39, 86, 97, 99, 100, 124, 148) were read again, blind, by Gemini. Of 742
  notes, two differed (19:18 `η γουν`, 22:13 `ου φιησιν`), and the image had
  our reading in both.
- **As printed, though it contradicts itself:** h is cited at 29:36, which the
  edition says it lacks (29:11-30:2).

## Deuteronomy: measurements

- **Pages:** 128 (I.3 leaves 153-280), 11,117 notes with the two leaves of K
  and the fragments, 51,206 rows: 50,112 matched to our words (97.9%), 845
  unmatched, 7 ambiguous, 83 on whole verses, 55 on verses our text lacks, 44
  with no lemma (a verse put after another, `post 18`, and the damaged parts of
  K), 60 titles. The unmatched are as in Numbers.
- **Proofreading:** the first reading was wrong on 8 notes, the second on 9;
  both on 1: at 18:1 `εσται] εστιν in Cyr-cod` had been passed over as Latin,
  but `in` is manuscripts i and n (Latin is in italics). 3 more were right but
  on the neighboring leaf; 80 differences were only form. The log is
  `apparatus/deut/proofread.txt`.
- **A third reading, by another maker's model:** eight leaves drawn at random
  (163, 167, 187, 191, 226, 246, 265, 274) were read again, blind, by Gemini.
  Of 691 notes, none showed a mistake in ours: five differences were printed
  corrections we apply, one a slip of Gemini's (2:35).
- **As printed, though it contradicts itself:** x is cited for two readings at
  10:7, v's margin on both sides at 24:4, and 19:19 prints `το F* : το a₂`.
- **A sign whose witness is not sure:** at 17:11 `(sub ※)` begins a line after
  `G𝔖ᵐ`; it is taken as 𝔖ᵐ's.

## Joshua: measurements

- **Pages:** 109 (I.4 leaves 29-137), 8,540 notes with the fragment on leaf 12,
  54,083 rows: 53,640 matched to our words (99.2%), 177 unmatched, 1 ambiguous
  (1:15), 49 on whole verses, 128 on verses our text lacks, 30 remarks with no
  lemma, 58 titles. The unmatched (35 notes) are words only the edition prints
  (`text.txt`), words printed in part, and other divisions of words (9:3, 19:14,
  19:27, 22:11).
- **Proofreading:** the first reading was wrong on 10 notes, the second on 10;
  58 differences were only form. Two of the first reading's were one printed
  correction put on the wrong line (19:49, z). The log is
  `apparatus/josh/proofread.txt`.
- **A third reading, by another maker's model:** eight leaves drawn at random
  (36, 49, 61, 78, 96, 110, 121, 133) were read again, blind, by Gemini. Of 641
  notes, 16 differed, none by a mistake in ours: 11 were printed corrections we
  apply, 4 slips of Gemini's (6:26, 12:20 twice, 24:8) and one only form.
- **As printed, though it cannot be right:** r₂ at 11:6 (`ιππεις kr₂`; there is
  no r₂), M on both sides at 6:3, v's margin on both sides at 4:15 and 5:9, and
  h at 8:14, in the verses the edition says it lacks (8:14-23).
- **A printed correction under another verse:** "1:7 l. 12 omit z" belongs to
  1:8.

## 1 Kingdoms: measurements

- **Pages:** 105 (II.1 leaves 17-121), 9,436 notes, 44,990 rows: 43,745
  matched to our words, 920 on verses our text lacks, 189 unmatched (most
  are words our text spells otherwise), 87 on whole verses, 2 remarks with
  no lemma, 47 titles.
- **Proofreading:** the first reading was wrong on 138 of 9,436 notes
  (1.5%). About 50 of those were right but on the neighboring leaf (a note
  that starts at the foot of a page belongs to that page), so about 0.9%
  were wrong in what they say: mostly a siglum (italic 𝑏 for b, a letter of
  a run, a range's dash at a line end), a Greek letter, a nomen sacrum's
  bar, a missing note or reading. The second reading was wrong on 99
  (1.0%); both readings were wrong on 4 (0.04%); 282 differences were only
  form. The log is `apparatus/1kgdms/proofread.txt`.
- **Time:** about 2-8 minutes of agent time a page for the first reading,
  and 4-12 for the second with the differences settled.

## 2 Kingdoms: measurements

- **Pages:** 95 (II.1 leaves 122-216), 8,745 notes, 44,342 rows: 44,077
  matched to our words (99.4%), 183 unmatched (the names of chapter 23
  numbered otherwise, words our text spells otherwise), 22 on whole verses,
  9 on verses our text lacks, 3 ambiguous, 2 remarks with no lemma, 46
  titles.
- **Proofreading:** the first reading was wrong on 61 of 8,745 notes
  (0.7%), and 3 more notes were right but on the neighboring leaf. The
  second reading was wrong on 90 (1.0%); both were wrong on 4 (0.05%); 116
  differences were only form. The log is `apparatus/2kgdms/proofread.txt`.
- **Time:** about 2-12 minutes of agent time a page for the first reading,
  and 2-12 for the second with the differences settled.

## 3 Kingdoms: measurements

- **Pages:** 98 (II.2 leaves 15-112), 8,874 notes, 37,404 rows: 36,731
  matched to our words (98.2%), 317 on verses our text lacks (14:1-20,
  22:47-50 and other passages B lacks), 262 on whole verses, 20 unmatched, 6
  ambiguous, 31 remarks with no lemma, 37 titles.
- **Proofreading:** the first reading was wrong on 79 of 8,874 notes
  (0.9%); 31 of those were only a nomen sacrum's bar drawn over more
  letters than the page bars, and 5 kept an obelus note before the rule
  dropping them was settled, so about 0.5% were wrong in substance. 8 more
  notes were right but on the neighboring leaf. The second reading was
  wrong on 126 (1.4%); both on 1. The log is `apparatus/3kgdms/proofread.txt`.
- **Time:** about 2-12 minutes of agent time a page for each reading.

## 4 Kingdoms: measurements

- **Pages:** 91 (II.2 leaves 113-203), 8,079 notes, 35,213 rows: 35,033
  matched to our words (99.5%), 73 unmatched, 52 on whole verses, 6 on
  verses our text lacks, 3 ambiguous, 46 titles.
- **Proofreading:** the first reading was wrong on 127 of 8,079 notes
  (1.6%), but 97 of those were only a nomen sacrum's bar drawn over more
  letters than the page bars, so about 0.4% were wrong in substance. 5
  more notes were right but on the neighboring leaf. The second reading
  was wrong on 94 (1.2%); both on 17 (0.2%), nearly all the same bars. The
  log is `apparatus/4kgdms/proofread.txt`.
- **Time:** about 2-12 minutes of agent time a page for each reading.

## Judges: measurements

- **Pages:** 103 (I.4 leaves 138-240), 8,523 notes with the leaf of
  fragments, 66,309 rows: 66,042
  matched to our words (99.6%), 189 unmatched (the edition's numbering at
  18:31 (our 19:1), and words our text spells otherwise), 23 on whole
  verses, 1 remark with no lemma, 54 titles.
- **Proofreading:** the first reading was wrong on 69 of 8,518 notes
  (0.8%); 9 of those were only a nomen sacrum's bar, and 5 notes were
  missed whole (one leaf lost four at the top of its right column). 5 more
  notes were right but on the neighboring leaf. The second reading was
  wrong on 65 (0.8%); both on 10 (0.1%), 4 of them a θ-contraction's bar
  that a book-wide check of all 168 doubly barred nomina sacra found on
  the image; 157 differences were only form. The log is
  `apparatus/judg/proofread.txt`.
- **Time:** about 10-20 minutes of agent time a page for each reading,
  with the differences settled.

## 1-4 Kingdoms together

389 pages, 35,134 notes, 161,949 rows (159,586 matched, 98.5%). The
first reading was wrong on 405 notes (1.2%), about 0.8% once a nomen
sacrum's bar is set aside; the second, independent reading on 409; both
on 26. Both readings were made by the same model, so an error they share
is likelier than for two different readers.

## The pilot's measurements (#219)

- **OCR.** Of no use for the sigla. Tesseract's `grc` model (with `eng`)
  over a whole apparatus band finds 91-95% of its Greek words of three
  letters or more somewhere on the page, but none of its runs of sigla (the
  subscript ₂, the italic 𝑏 and the small type break them). archive.org's
  own OCR layer finds 84-88% of the Greek words and 40-45% of the sigla
  runs. Every leaf was therefore read from the image, cut into column strips
  at full resolution (about 300 pixels of a 2325 by 3149 scan each), with 2x
  zooms of the small subscripts.
- **Time.** About 1.5 to 2.5 minutes of agent time a page for one careful
  reading (10 timed pages, 73 to 137 seconds each, mean 97), not counting
  the first page (the parser was written then). The proofreading pass (a
  second, independent reading, then the differences settled) took about 6
  to 9 minutes a page.
- **Proofreading (Ruth).** Of 1,024 notes, the first reading had 11 wrong
  (1.1%): three sigla (an italic 𝑏 for b and back, a reading's witness left
  out), four Greek letters, one note merged into the one before it, and
  three notes put on the next leaf where they start at the foot of a page.
  The second reading had 4 wrong (0.4%), and none was wrong in both; 27
  differences were only two ways of writing the same thing.
- **Yield.** About 93 notes and 550 rows a page (Ruth's 11 pages, the last a
  half page); about 40% of the main apparatus is version or Father evidence
  that is left out.
- **Estimate.** 1-4 Kingdoms is 388 printed pages (II.1 and II.2): about 10
  to 16 hours of agent time for one reading, 20 to 30 with a proofreading
  pass, and about 210,000 rows. The whole Octateuch is 897 printed pages: 23
  to 37 hours for one reading (45 to 75 with proofreading) and about 490,000
  rows. Both together: about 700,000 rows, seven times the 92,000 rows of
  Swete's apparatus now in `witness_readings` (about 12 MB): some 85 MB more
  in `gsb.sqlite` and its download.

## License

The transcription is CC0, like the rest of `data/`.
