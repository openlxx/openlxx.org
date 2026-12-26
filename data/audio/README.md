# Greek Source Bible: word audio

One MP3 for every spelling in the Septuagint, of the words as printed and of
their lemmas, saying it as it sounded in Imperial Koine (about the first
century AD), the Greek in which the Septuagint was read when the New
Testament was written. In the study edition's word popup, one button plays
the word as printed (κήτη) and another its lemma (κῆτος), each with its IPA;
when the two sound the same there is one button.

```sh
make gsb/db           # the pronunciations tables (needed first)
make gsb/audio        # make missing or changed files (about 15 minutes for all of them on 4 cores; new books only add their new spellings)
make gsb/audio/check  # fail if a file is missing, stale or unused
npm run gsb:audio -- say ἀρχή κήτη   # IPA, espeak-ng phonemes, file name
```

## What is where

| path | what |
|---|---|
| `src/gsb/koine.ts` | the sound rules: spelling to key, IPA, espeak-ng phonemes and file name (test: `src/gsb/koine.test.ts`) |
| `src/gsb/audio.ts`, `src/gsb/audio-cli.ts` | the generator and its command, `npm run gsb:audio` (`check`, `say WORD...`); test: `src/gsb/audio.test.ts` |
| `pronunciations` table in the database | every spelling key with its IPA, phonemes and file; built by `make gsb/db` |
| `pronunciation_keys` table | every Septuagint word (`words.word`) and lemma (`words.lemma`) as printed, with its key |
| `data/audio/word/*.mp3` | the audio |
| `data/audio/capitals.tsv` | hand-edited: the accented form each word in Swete's capitals is said by, and why (the `spoken_capitals` table) |
| `data/audio/words.tsv` | generated: what each file was made from (phonemes and settings), so a run remakes only what changed |
| each study chapter's `chapter.json` on the site | written by `web/study.ts` (run by `npm run build`): each word and lemma with its IPA and file, where the file exists; the popup reads it, and the files are served from `data/audio/word/` at `/audio/word/` |
| `/listen/` on the site | `web/listen.ts`, run by `npm run build`: each sound rule with the most used words that follow it, to check the audio by ear (the letter rules come from the tables in `src/gsb/koine.ts`; the rules that depend on context are listed in `web/listen.ts`, so keep those in step) |

## Keys: which spellings share a file

A word or lemma is filed under its key (`koine-key`): the part that is
said, lowercase, grave accent as acute, σ for final ς, with no elision mark.
θεὸς, Θεός and θεός are one file; so are the lemma μήν (I), μήν (II) and the
word μήν. The homonym number and an optional ending in parentheses
(ἔξεστι(ν)) are not said. Numerals (σνʹ) have no audio.

Two written accents on a word (σπέρματός, the second thrown back from a
following enclitic) give one stress, on the first. Words still in Swete's
unaccented capitals (flag `caps`, ΕΝ ΑΡΧΗ) keep their capitals on the page
but are said by the accented form recorded for each in `capitals.tsv`
(`ref n capitals spoken basis`, hand-edited), with its basis: the same form
elsewhere in Swete, the lemma and the morphology (ΑΡΧΗ is ἀρχῇ). `make gsb/db`
stops on a `caps` word without a row there and prints the row to fill in; an
empty `spoken` leaves the word silent, its `basis` saying why. A word the database has no lemma for yet
(about 6% of Septuagint words) still has its own audio, but no lemma button
until it is lemmatized. Rerun `make gsb/db data/audio` after new books or form
analyses.

File names spell the key in ASCII so no two keys collide, even on
case-insensitive file systems: the Beta Code letters in lowercase (η `h`,
θ `q`, ξ `c`, χ `x`, ψ `y`, ω `w`), and the marks as digits: smooth `1`,
rough `2`, acute `3`, circumflex `5`, diaeresis `6`, iota subscript `7`; a
space is `-`. ἀρχή is `a1rxh3.mp3`, Ἰσραήλ `i1srah3l.mp3`, κήτη `kh3th.mp3`.

## The pronunciation

The rules follow the reconstruction of Greek in the early Roman period in
Horrocks, *Greek: A History of the Language and its Speakers* (2nd ed.,
2010), chapter 6, the spelling evidence of the papyri in Gignac, *A Grammar
of the Greek Papyri of the Roman and Byzantine Periods* I (1976), and
Randall Buth's "Koine era" pronunciation. They are facts about the
language, written out in our own code.

| Greek | said |
|---|---|
| α | a |
| ε, αι | ɛ (open e) |
| η | e (close e; it had not yet merged with ι) |
| ι, ει | i |
| ο, ω | o (vowel length was lost) |
| ου | u |
| υ, οι | y (as German ü) |
| αυ, ευ, ηυ | av, ɛv, ev; af, ɛf, ef before a voiceless consonant |
| β, γ, δ | v, ɣ, ð; γ is ʝ before a front vowel |
| θ, φ, χ | θ, f, x |
| γγ, γκ, γξ, γχ | ŋg, ŋk, ŋks, ŋx |
| ζ | z |
| σ | s; z before a voiced consonant (κόσμος ˈkozmos) |
| ξ, ψ | ks, ps |
| κ π τ λ μ ν ρ | k p t l m n r |
| rough breathing | silent (h was lost) |
| iota subscript | silent |
| doubled consonant | said once |
| accent | stress on the accented syllable (the pitch accent had become a stress accent) |

A vowel pair is not a diphthong when the second letter has a diaeresis or the
first a breathing or accent (ἀυτμή ayˈtme). A word with no written accent and
several syllables is stressed on its last. Most such lemmas are Hebrew names,
which Greek readers stressed on the last syllable; most such printed words
are enclitics (ἐστι, τινων, ποτε), whose own accent falls there too.

This is one reconstruction among several. Choices a later session may
revisit with the owner: η as close e rather than i, θ and χ as fricatives
rather than aspirated stops (both were changing in this period), and
doubled consonants said once.

## How it is said

`espeak-ng` reads the phonemes (its `grc` voice, whose phoneme table has
ü, open and close e, ɣ, ð and θ), at 115 words a minute; `ffmpeg` trims the
silence and encodes mono MP3 at 22050 Hz and 32 kbit/s (about 3.7 kB a
word, 150 MB in all). The settings are in `src/gsb/audio.ts`; changing
one remakes every file. Output is deterministic (bit-exact encoding, no
tags), so an unchanged spelling gives the same file.

Only with the same tool versions, though: other versions of espeak-ng or
ffmpeg give files that sound the same but differ in their bytes (#106). The
versions are pinned in `PINNED` in `src/gsb/audio.ts` (espeak-ng 1.52.0 and
ffmpeg 9.1, which made the files from #105 on); `make gsb/audio` refuses
other versions and says which to install, and `make gsb/audio/check` says so
too. The files from before #105 came from an earlier toolchain that was not
recorded; they stay as they are until their phonemes change. The
2,820 files of #466 were made with the same two versions. Even so, older files
made again beside them came out the same length but not the same bytes (seen in
four files), so something else differs that is not pinned, perhaps the
libmp3lame ffmpeg was built with.

The sound is synthetic and plain. Its value is that every vowel, consonant
and stress follows the rules above, which a recording of a modern speaker
would not.

## License

The rules, the IPA, the phoneme strings and the audio are ours and CC0, like
the rest of the GSB. `espeak-ng` is a GPL-3 program used only as a build
tool, as GNU make is: the owner approved this on 2026-11-29. No espeak-ng
data is copied into the repository or the database; the audio it writes from
our phonemes is program output and carries no license terms of its own.
