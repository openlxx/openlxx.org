# Kaige markers: the list, and what the counts show (#222 rule 3)

Rule 3 of #222: find the stretches of B that were revised in antiquity by
their Greek style. This file is the list of markers for the owner's review,
each with how it is found in our tagged Greek and why it marks a style from
the Greek alone. The counts are in `markers.tsv` beside it, written by
`make gsb/kaige` (`src/gsb/kaige-cli.ts`). The owner's ruling on the
boundaries is in `revised.tsv` beside it ("The owner's ruling", below).
Nothing here changes the text.

## Where the list comes from, said plainly

The markers in the issue (καί γε, ἐγώ εἰμι with a finite verb, ἀνήρ for
"each", the historic present, οὐκ ἔστιν, ἐπάνωθεν) are the ones scholarship
named, and scholarship found them by comparing with the Hebrew. We take only
the *list of features* from there. Each feature is justified below from Greek
usage, and the boundaries come from our counts in our transcription of
Swete, not from where scholars put them. Where a feature does not separate
the stretches in our counts, that is said, and the owner may drop it.

## How a word is read

- **Words:** `data/greek/NN-<id>.tsv`, Swete's text as we transcribed it.
- **Grammar tags:** the reading the literal layer chooses for each word
  (`chooseReadings`, the same reading the database stores as
  `words.morph`). Every word in these books has one.
- **Letters:** a word's letters without accents or breathings, lowercase,
  σ for ς; so Swete's capitals (ΚΑΙ) and the apparatus's unaccented
  readings (`και γε`) count like any word.
- **Counts are per verse**; a marker is not looked for across a verse
  boundary.

## The markers

| column | Greek | how it is found | why it marks a style (Greek-internal) |
|---|---|---|---|
| `kai_ge` | καί γε | καί followed at once by γε | γε is an enclitic that limits one word ("at least", "indeed"). A stock καί γε opening a clause as a plain "and also, even" is a mannerism of a hand, not a need of the sentence. A hand's habit shows as clustering: frequent in some chapters of a book, absent in others and in other narrative books. |
| `ego_eimi_finite` | ἐγώ εἰμι + finite verb | ἐγώ, εἰμι, then a verb tagged indicative, subjunctive, optative or imperative, with no punctuation between | Ungrammatical in Greek: εἰμί is already finite, so a second finite verb has no construction (ἐγώ εἰμι πορεύομαι, 3 Kgdms 2:2). It can only be ἐγώ εἰμι used mechanically for "I". |
| `ego_eimi` | ἐγώ εἰμι | ἐγώ, εἰμι | All uses, the context for the column before (most are ordinary: ἐγώ εἰμι κύριος). |
| `aner_each` | ἀνήρ for "each" | ἀνήρ, not capitalized (opening a clause or speech), not after ὁ or πᾶς and not before a capital (ἀνὴρ Ἰσραήλ), with a plural finite verb in the four words before or two after, and αὐτοῦ in the eight after (ἐκάθηντο ἀνὴρ ἐπὶ τοῦ θρόνου αὐτοῦ) | Greek's distributive is ἕκαστος. A singular ἀνήρ "man" in apposition to a plural subject, with its own αὐτοῦ, is not Greek idiom; set beside `hekastos` it shows which a stretch uses. A heuristic: every hit in Judges and Kingdoms was read and is a distributive. |
| `hekastos` | ἕκαστος | any form | The ordinary Greek distributive, the other side of `aner_each`. |
| `kai_present` | historic present | καί and a present indicative, third person, not of εἰμί and not the oath ζῇ (καὶ παραγίνεται, 2 Kgdms 11:7) | The historic present is a living feature of Greek narrative (classical prose and Koine alike). A narrative that has it in some stretches and never in others of the same book changes hands or was smoothed. A heuristic: it does not tell narrative from speech, so a present in speech or poetry after καί counts too (1 Kgdms 2:6-7). |
| `kai_past` | καί + aorist or imperfect | καί and an aorist or imperfect indicative, third person | The past narrative the historic present stands among: the share `kai_present / (kai_present + kai_past)` is the measure, not the rate alone. |
| `ouk_estin` | οὐκ ἔστιν | οὐ(κ/χ) then ἔστιν/ἐστιν/ἐστι | Greek puts "there was not" in the tense of the narrative (οὐκ ἦν); a tenseless οὐκ ἔστιν in past narrative is a translator's formula. Counted with no tense test, so speech (where the present is right) dominates. |
| `ouk_en` | οὐκ ἦν | οὐ(κ/χ) then ἦν | The tensed form beside it. |
| `epanothen` | ἐπάνωθεν | the word | Classical "from above". Its use as a preposition "from upon, off" (with the genitive, after a verb of removing) is a rare extension. Counted without telling the two uses apart. |
| `keratine` | κερατίνη | any form | Two Greek words for the trumpet, κερατίνη ("horn") and σάλπιγξ. One translator keeps one word for one thing; a switch from one to the other inside a book is a sign of another hand. |
| `salpinx` | σάλπιγξ | any form | The other word of the pair. |
| `egenethe` | ἐγενήθη | ἐγενήθη, ἐγενήθησαν | Two aorists of γίνομαι. ἐγένετο is the older form; the passive-form ἐγενήθη the later Koine one. A shift in the proportion is a shift of register. |
| `egeneto` | ἐγένετο | ἐγένετο, ἐγένοντο | The other of the pair. |

Each column has its count and its rate per 1,000 words (`kai_ge/1k`).

## The witnesses counted

- **B:** Swete's text. In Judges and Kingdoms it is Vaticanus. In the
  control Genesis it is Alexandrinus to 46:28 (B is lost there), so
  Genesis's "B" rows are Swete's text, whatever manuscript it is.
- **A:** B's words with each of Alexandrinus' first-hand readings in
  Swete's apparatus (`sources/swete/apparatus/NN-<id>.tsv`, witness `A` or
  `A*`) applied: a substitution or transposition replaces the span, an
  omission removes it, an addition goes before (`pr`) or after (`+`). Swete
  collates A in full, so where he cites nothing A reads with B. Skipped,
  and so read as B: a reading spanning two verses, one cut short (`...`,
  `-μενη`), or one overlapping a span already changed (gen 10, judg 139,
  1kgdms 85, 2kgdms 100, 3kgdms 170, 4kgdms 82, 1chr 47, 2chr 52 readings).
  A's readings have no grammar tags, so the tagged markers (`ego_eimi_finite`,
  `aner_each`, `kai_present`, `kai_past`) are blank in A rows. A chapter
  where Swete cites A not once (1 Kgdms 13, A's lacuna) is blank in A.
- **Not counted:** the Lucianic manuscripts and the others of rule 4. We do
  not have their text yet (Brooke-McLean, #219; Holmes-Parsons, #220).

## What the counts show

Run of 2026-12-07. Kingdoms, B, by the stretches the counts suggest
(3 Kingdoms in Swete's order, chapter 21 printed before 20):

| stretch | words | καί γε | ἐγώ εἰμι + finite | ἀνήρ each | ἕκαστος | historic present share | κερατίνη | σάλπιγξ |
|---|---|---|---|---|---|---|---|---|
| 1 Kgdms 1:1 - 2 Kgdms 9:13 | 25,420 | 2 (0.08/1k) | 0 | 0 | 26 | 166 of 1,553 (10.7%) | 0 | 3 |
| 2 Kgdms 10:1 - 3 Kgdms 2:5 | 13,933 | 29 (2.08/1k) | 6 | 2 | 0 | 7 of 837 (0.8%) | 7 | 0 |
| 3 Kgdms 2:6 - 20:43 | 17,894 | 0 | 0 | 0 | 15 | 36 of 914 (3.9%) | 0 | 0 |
| 3 Kgdms 22:1 - 4 Kgdms 25:30 | 19,774 | 17 (0.86/1k) | 3 | 4 | 4 | 1 of 1,284 (0.1%) | 1 | 3 |

Five markers move together: καί γε, ἐγώ εἰμι with a finite verb and ἀνήρ for
"each" appear only in the second and fourth stretches, ἕκαστος almost only
in the first and third, and the historic present falls from about one in
ten to about one in a hundred. κερατίνη appears only in the second and
fourth. ἐπάνωθεν (0, 5, 5, 9), οὐκ ἔστιν and ἐγενήθη/ἐγένετο do not
separate the stretches as counted.

**The controls** have no historic present to speak of either (Genesis 4,
1 Chronicles 2, 2 Chronicles 2) and almost no καί γε (0, 0, 2), with
ἕκαστος (16, 3, 12) and σάλπιγξ in Chronicles (5, 12). So the lack of a
historic present alone does not mark a revised stretch; its presence marks
the unrevised stretches of Kingdoms, and καί γε, ἀνήρ for "each" and
ἐγώ εἰμι with a verb mark the revised ones.

**Judges (B)** looks like the second and fourth stretches throughout:
καί γε 13 (0.83/1k, in chapters 1-3, 6, 8, 9, 19), ἐγώ εἰμι with a verb 3,
ἀνήρ for "each" 3, ἕκαστος 0, one historic present in 1,134, κερατίνη 10 and
σάλπιγξ 0. There is no internal boundary in the counts.

**A against B.** In Judges A moves away from B on the same markers: καί γε
8 to B's 13, ἐγώ εἰμι 7 to 11, ἕκαστος 5 to 0, ἐγενήθη 22 to 9. In Kingdoms
A agrees with B almost everywhere (καί γε: 2 Kgdms 25 to 28, 4 Kgdms 14 to
16), so A does not give an unrevised text there; that needs the Lucianic
group (#219).

## The owner's ruling (2026-12-07)

The owner ruled on the candidates below (#222, #331): the revised stretches
are **2 Kgdms 10:1 to 3 Kgdms 2:11** and **3 Kgdms 22:1 to the end of 4
Kgdms**, and **Judges B is revised throughout**. The 3 Kgdms 2:11 end falls
inside 2:6 - 2:46g, which the counts cannot narrow. They are recorded, one
book's part per row, in `revised.tsv`: `book, from, to, why`, with `from`
and `to` Swete's own `chapter:verse` (both included). A test
(`src/gsb/kaige-cli.test.ts`) checks that every row parses and that its
verses are real ones in Swete's table, in order.

The ruling does not change the text. Rule 4 (taking the unrevised reading
in these stretches) waits for the Lucianic witnesses (#219, #220). Questions
1, 5 (whether A is evidence in Judges) and 6 below were not ruled on and are
still open.

## Candidate boundaries, as proposed

The candidates the owner ruled on, kept as the reasoning behind the ruling.

1. **2 Kingdoms, start of the first revised stretch: 10:1 or 11:1.** The
   last historic presents of the first stretch are at 9:2 and 9:6; the first
   καί γε after 2 Kgdms 2 is 11:12, followed by 11:17, 11:21, 11:24 and more
   in every chapter to 21. Chapter 10 has none of either (50 καί + past, no
   present).
2. **3 Kingdoms 2, its end: somewhere in 2:6 - 2:46g.** The last revised
   marker is καί γε at 2:5 (and ἐγώ εἰμι πορεύομαι at 2:2); the next
   unrevised marker is ἕκαστος at 2:46g, in Swete's lettered supplement, then
   the historic present at 3:15. The counts cannot place it closer; a
   division of the narrative itself (David's death and burial, 2:10-11)
   would be the owner's call.
3. **3 Kingdoms 22, the second revised stretch: from 22:1.** The last
   historic present is 20:43 (Swete prints 20 just before 22); the first
   revised markers are ἀνήρ for "each" at 22:10 and καί γε at 22:22. But
   22 also has ἕκαστος twice (22:17, 22:36): the chapter is mixed.
4. **4 Kingdoms:** no return to the unrevised profile through 25:30.
5. **Judges:** the whole of B's text has the revised profile; no boundary
   inside it.
6. **2 Kingdoms 2:** two καί γε in a chapter with eleven historic presents:
   isolated, not a stretch.

## Questions for the owner

1. Is the list right? Keep, drop or refine each marker; in particular
   ἐπάνωθεν, οὐκ ἔστιν and ἐγενήθη/ἐγένετο, which do not separate the
   stretches as counted (ἐπάνωθεν could be counted only as a preposition
   after a verb of removing).
2. Boundary 1: does the revised stretch start at 2 Kgdms 10:1 or 11:1?
3. Boundary 2: where in 3 Kgdms 2:6 - 2:46g does it end, given that the
   counts cannot decide?
4. Boundary 3: does it start at 3 Kgdms 22:1, with the two ἕκαστος in 22
   left as they are?
5. Judges: is B's whole text a revised stretch for rule 4, and is A
   evidence for the unrevised reading there (rule 4 names the Lucianic
   group only)?
6. Should the report be part of `make gsb`/`gsb/check`? It is not now,
   because its tags come from the literal layer's data (and that from the
   build's own output), so a form row added for these books would make it
   stale. It lives in its own directory because `make gsb` removes any
   `.tsv` in `data/reports/` it did not write.
