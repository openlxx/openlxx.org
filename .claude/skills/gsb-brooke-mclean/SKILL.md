---
name: gsb-brooke-mclean
description: Read leaves of Brooke–McLean's Larger Cambridge Septuagint apparatus (its Greek manuscripts) from archive.org page scans into data/sources/brooke-mclean/apparatus/, for the Greek Source Bible. Use when asked for a first reading ("follow the gsb-brooke-mclean skill, first reading, gen leaves 23-30") or a second, independent reading ("... second reading, gen leaves 23-30") of Genesis or a later book of the Octateuch.
---

# Reading Brooke–McLean's apparatus

You are given a book, leaves and which reading it is. Other agents have other
leaves of the same book, at the same time, in the same checkout.

- **First reading:** each leaf ends as `<book>/v1p1-LLLL.txt`, stamped `# done`.
- **Second reading:** you read the leaves again without seeing the first,
  compare, settle every difference on the image, correct the leaf files, stamp
  them `# proofread` and write `proofread-LLLL-LLLL.txt`.

First read `data/sources/brooke-mclean/README.md` from "What is transcribed"
through "Leaf file format" (for Genesis, "Origen's signs" and "Genesis" above
all). It holds what to keep, what to leave out, the sigla and the format; this
file holds only the steps. Before a **first** reading also read
`apparatus/gen/v1p1-0018.txt` as a model. Before a **second** reading open
nothing in the book's folder.

## Hard rules

- **Only the page image.** No OCR, no digital Septuagint, no memory of "the"
  text, no Hebrew or Latin (data/AGENTS.md rules 1 and 21). Copy what is
  printed, odd spellings included.
- **Only your leaves and your own log.** Never edit another leaf, the README,
  `corrections.txt`, `proofread.txt` or the parser, and never run `rows`: all
  that is the coordinator's. Report what looks wrong there.
- No commits, pushes, servers or subagents. `make` may fail in an agent's
  shell: run the npm scripts.
- Edit Greek with the Edit and Write tools, never `sed` or `perl`.

## Cut a leaf into strips

Run from the repo root. The images are 2215 by 3036; ImageMagick and PIL are
not installed, ffmpeg is. `W` is a scratch folder of your own **outside the
repo**.

```sh
W=<your scratch folder>/bm; mkdir -p $W
C=~/.cache/gsb-brooke-mclean/p1oldtestamentin01broouoft
npm run --silent gsb:brooke-mclean -- fetch 1.1 23 24 25     # the images; skips those cached

page() { ffmpeg -v error -y -i $C/leaf-$(printf %04d $1).jpg -vf scale=1100:-1 $W/$1.jpg; }
# strips LEAF TOP BOTTOM: left column LEAFa1.jpg, a2..., right column LEAFb1.jpg, b2...
strips() { local y=$2 n=1; while (( y < $3 )); do for c in a:160 b:1080; do
  ffmpeg -v error -y -i $C/leaf-$(printf %04d $1).jpg -vf "crop=1000:430:${c#*:}:$y,scale=1650:-1:flags=lanczos,unsharp=5:5:0.8" $W/$1${c%%:*}$n.jpg
  done; (( y += 380, n++ )); done; ls $W/$1[ab]*; }
# zoom LEAF X Y OUT: a small piece, four times enlarged
zoom() { ffmpeg -v error -y -i $C/leaf-$(printf %04d $1).jpg -vf "crop=420:180:$2:$3,scale=iw*4:-1:flags=lanczos" $W/$4.jpg; }
```

1. `page 23` and look at it. Find the line of authorities (`DEMabd-jl...𝔄𝔅`)
   above the two columns, and the end of the columns, above the foot apparatus
   set across the page. Multiply their heights by 2.01 for page pixels.
2. `strips 23 TOP BOTTOM`, TOP a little above the line of authorities. Strips
   overlap by 50 pixels, about one line, so no line is cut in both.
3. Read all the `a` strips, then all the `b` strips. Zoom whatever you are not
   sure of. Pixel (x, y) in strip `a<n>` is page (160 + x/1.65, TOP + 380(n-1)
   + y/1.65); in a `b` strip 1080 instead of 160.

Shell functions do not outlast a Bash call: put them in a file under `$W` and
`source` it.

## What goes in the file

One line per verse entry, as the README's format says. Points that go wrong:

- **Where a leaf starts and ends.** A note belongs to the leaf where its first
  word is printed. If your last note runs over the page, read its end at the
  top of the next leaf's left column and put it whole in your file; if your
  leaf opens in the middle of a note, leave that end to the leaf before. A
  leaf that opens in the middle of a verse starts with that verse's number.
- **Read each reading to its end, then drop.** `om και καθ ομοιοτητα Theoph`
  has no Greek manuscript: the reading goes. `σοι egjnc₂𝔅ℭ Chr` has:
  `σοι egjnc₂`. A note left with no reading goes altogether; a verse left with
  no note gets no line. Latin readings (italic) always go.
- **A lemma's own witnesses** stay when the lemma has any Greek manuscript
  (`αυτου AEgi*rvc₂]`).
- **A reading printed with no lemma** (`ημων lq`) gets ours in braces:
  `{ὑμῶν} ημων lq`. Take the words from
  `data/sources/swete/NN-<book>.tsv` (`grep` the verse), with its accents and
  capitals.
- **A sign (※ ÷)** of a Greek manuscript is kept: `G(sub ※)`, no space.
- **Details stand against their siglum, no space:** the page's `a (οις sup ras)
  dmnpd₂` is `a(οις sup ras)dmnpd₂`. Hands and `(mg)`, `(txt)`, `(uid)`
  likewise.
- **⟨ ⟩:** each Holmes–Parsons reading in its own pair, `⟨παιδα 83⟩ : ⟨παιδος
  79⟩`; a note wholly in brackets as `⟨lemma] reading 74⟩`.
- **Corrections (Genesis):** look up your verses in `gen/corrections.txt`
  (safe before a second reading too; it holds no transcription), apply them
  and add the `# corrected` comment.

- **Settled in the first wave** (write them this way in every reading):
  - Ours as the lemma of a Holmes–Parsons reading: `⟨{ἀναβαίνοντες}
    επιβαινοντες 20⟩`, the braces inside the ⟨ ⟩.
  - A detail inside ⟨ ⟩ stands against its number: `⟨… 32(uid)⟩`, `⟨… 64(mg)⟩`.
  - A colon inside a detail is spaced: `(mg : sine και)`.
  - Latin after a siglum goes in parentheses: `Aᵈ(qui etiam accentus addidit)`.
  - A `{ }` lemma leaves out the square brackets our text has for lost letters.
  - The manuscript's own line end (a bar inside a word or a detail) is written
    without spaces, `(κα|ρα E*)`, so it does not split the note.
  - `ϗ` for the καί sign, `ϟ` for the koppa, `′` after a Greek numeral, `(½)`
    after a siglum, and dots for lost letters, all as printed.
  - A note on a range of verses gets a line of its own: `15:6-15 nonnulla
    rescr Aᵈ`.
  - A printer's slip you put right gets a line `# misprint c:v | what is
    printed`; a manuscript added to the line of authorities, `# added c:v |
    why`.

## Common misreadings

Check these on every leaf. They are the kinds of error the earlier books'
proofreading logs hold, and the letters that look alike in this type.

- Sigla: `c`/`e`/`o`, `i`/`j`/`l`, `n`/`u`, `h`/`b`, `f`/`s`/`t`, `v`/`y`; a
  subscript ₂ missed or put on the wrong letter (`c₂d₂`, `cd₂`); `ᵃ` for `*`,
  the `?` after a hand; a dash lost at a line end (`a-/gi`); a run broken over
  two lines.
- Roman, italic and blackletter capitals: `D` and `𝐷` (zoom), `E` and 𝔈, `B`
  and 𝔅, `L` and 𝔏.
- Greek: `ν`/`υ`, `η`/`ι`/`ει`, `ο`/`ω`, `ημ-`/`υμ-`. An itacism is usually the
  whole point of the note.
- **Nomina sacra:** bar exactly the letters the page bars: `κ̅ς̅` (both), `θς̅`
  (the ς only), `θυ̅`, `πρ̅ς`. The bar is U+0305 after each letter.
- The occurrence (`1°`, `2°`), and `om X` against `X] om`.
- The first notes of the right column, and notes of one or two words: the ones
  missed whole. Count the `|` dividers on each strip against your file.

## First reading

1. Read and write each leaf with the header lines of the README's format:
   `# p1oldtestamentin01broouoft leaf 0023 (printed page 7)`, `# witnesses` (the
   Greek part of the line of authorities only, parentheses kept), and
   `# done <today> brooke-mclean-1`.
2. Reread each strip against your file once.
3. `npm run --silent gsb:brooke-mclean -- check gen`. Fix what it names on your
   leaves **from the image**. A minuscule "not in # witnesses" is a misread
   siglum, or a line of authorities read wrongly; a Latin word taken for sigla
   goes in your report. If the page itself cites a manuscript its own line
   leaves out, add it to `# witnesses` and report it. Other agents' leaves may
   show problems while they work: leave those.

## Second reading

1. **Before you open, `cat`, `grep` or `check` anything in the book's folder**
   (`corrections.txt` excepted), read all your leaves from the image into
   `$W/v1p1-LLLL.txt`, same format, dated today and stamped `brooke-mclean-2`.
   If you have seen the first reading of a leaf, say so and hand the leaf back.
2. Only then compare, one note a line:

   ```sh
   A=data/sources/brooke-mclean/apparatus/gen
   notes() { python3 -c 'import sys
   for l in open(sys.argv[1], encoding="utf-8"):
       if l.strip() and l[0] != "#":
           ref, rest = l.strip().split(" ", 1)
           for n in rest.split(" | "): print(ref, "|", n)' $1; }
   for l in 0023 0024; do echo "# v1p1-$l"; command diff <(notes $A/v1p1-$l.txt) <(notes $W/v1p1-$l.txt); done
   command diff <(grep '^#' $A/v1p1-0023.txt) <(grep '^#' $W/v1p1-0023.txt)   # headers, by eye
   ```

3. Settle **every** difference on a `zoom` of that place, whichever reading
   looks likelier; neither has the benefit of the doubt.
4. Correct the leaf file, and add `# proofread <today> brooke-mclean-2` under
   its `# done` line.
5. Write `$A/proofread-0023-0030.txt` (your first and last leaf):

   ```text
   # v1p1-0023
   notes 61
   first 4:2 | αβελ 1°] pr τον dp => αβελ 1°] pr τον dpt
   ```

   `notes` is the settled file's count. Each difference is `<kind> c:v | the
   wrong note => the settled note`, the kind being `first` (the first reading
   was wrong), `proof` (yours was), `both`, `place` (right, on the wrong leaf)
   or `format` (two ways to write one thing). A note one reading left out is
   `(missing)`. A leaf with no difference still gets its two lines.
6. Run `check gen` again: no problem on your leaves.

## Report

Leaves done; notes per leaf; minutes per leaf; what `check` printed; for a
second reading the counts of `first`, `proof`, `both`, `place` and `format`.
Then, by leaf and verse: every place still uncertain after a zoom, printer's
slips, corrections applied, signs kept, manuscripts added to `# witnesses`,
sigla or notations neither the README nor this file covers. If you left a leaf
unfinished, say so and leave out its `# done`.
