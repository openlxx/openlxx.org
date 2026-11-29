# Greek Source Bible: lemma audio

One MP3 per Septuagint lemma, saying the word as it sounded in Imperial
Koine (about the first century AD), the Greek in which the Septuagint was
read when the New Testament was written. The study edition's word popup
has a Listen button that plays it, beside the pronunciation in IPA.

```sh
make gsb/db           # the pronunciations table (needed first)
make gsb/audio        # make missing or changed files (about 2 minutes for all of them on 4 cores)
make gsb/audio/check  # fail if a file is missing, stale or unused
./scripts/gsb-audio.sh say ἀρχή εὐλογέω   # IPA, espeak-ng phonemes, file name
```

## What is where

| path | what |
|---|---|
| `scripts/lib/gsb-koine.scm` | the sound rules: lemma to IPA, espeak-ng phonemes and file name (test: `scripts/lib/test/gsb-koine/`) |
| `pronunciations` table in the database | every Septuagint lemma (`words.lemma` of Old Testament books) with its IPA, phonemes and file; built by `make gsb/db` |
| `assets/bible/gsb/audio/lemma/*.mp3` | the audio, served at `/assets/bible/gsb/audio/lemma/` |
| `gsb/audio/lemmas.tsv` | generated: what each file was made from (phonemes and settings), so a run remakes only what changed |
| `data/pronunciations.tsv` on the site | written by `make gsb/site`: lemma, IPA and file for every lemma whose file exists; the popup reads it |

Homonyms share a file (μήν (I) and μήν (II) are both `mh3n.mp3`); the
homonym number and an optional ending in parentheses (ἔξεστι(ν)) are not
said. Numerals (σνʹ) have no audio. A lemma the database does not know yet
(about 6% of Septuagint words still have none) has no audio until it is
lemmatized; rerun `make gsb/db gsb/audio` after new books or form analyses.

File names spell the lemma in ASCII so no two lemmas collide, even on
case-insensitive file systems: the Beta Code letters in lowercase (η `h`,
θ `q`, ξ `c`, χ `x`, ψ `y`, ω `w`, final ς `j`), `8` before a capital,
and the marks as digits: smooth `1`, rough `2`, acute `3`, grave `4`,
circumflex `5`, diaeresis `6`, iota subscript `7`; a space is `-`.
ἀρχή is `a1rxh3.mp3`, Ἰσραήλ `8i1srah3l.mp3`.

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
several syllables is stressed on its last; most such lemmas are Hebrew names,
which Greek readers stressed on the last syllable.

This is one reconstruction among several. Choices a later session may
revisit with the owner: η as close e rather than i, θ and χ as fricatives
rather than aspirated stops (both were changing in this period), and
doubled consonants said once.

## How it is said

`espeak-ng` reads the phonemes (its `grc` voice, whose phoneme table has
ü, open and close e, ɣ, ð and θ), at 115 words a minute; `ffmpeg` trims the
silence and encodes mono MP3 at 22050 Hz and 32 kbit/s (about 3.5 kB a
word, 22 MB in all). The settings are in `scripts/gsb-audio.scm`; changing
one remakes every file. Output is deterministic (bit-exact encoding, no
tags), so an unchanged lemma gives the same file.

The sound is synthetic and plain. Its value is that every vowel, consonant
and stress follows the rules above, which a recording of a modern speaker
would not.

## License

The rules, the IPA, the phoneme strings and the audio are ours and CC0, like
the rest of the GSB. `espeak-ng` is a GPL-3 program used only as a build
tool, as GNU make is: the owner approved this on 2026-11-29. No espeak-ng
data is copied into the repository or the database; the audio it writes from
our phonemes is program output and carries no license terms of its own.
