---
name: gsb-brooke-mclean
description: Read leaves of Brooke–McLean's Larger Cambridge Septuagint apparatus (its Greek manuscripts) from archive.org page scans into data/sources/brooke-mclean/apparatus/, for the Greek Source Bible. Use when asked for a first reading ("follow the gsb-brooke-mclean skill, first reading, exod leaves 30-41") or a second, independent reading ("... second reading, exod leaves 30-41") of a book of the Octateuch.
---

# Reading Brooke–McLean's apparatus

You are given a book, leaves and which reading it is. Other agents have other
leaves of the same book, at the same time, in the same checkout.

| Book | Part | Leaves | Scan | Leaf file | Model leaf |
|---|---|---|---|---|---|
| `gen` | 1.1 | 17-170 | `p1oldtestamentin01broouoft` | `gen/v1p1-LLLL.txt` | `gen/v1p1-0018.txt` |
| `exod` | 1.2 | 13-151 | `p2oldtestamentin02broouoft` | `exod/v1p2-LLLL.txt` | `exod/v1p2-0140.txt` |
| `lev` | 1.2 | 163-263 | `p2oldtestamentin02broouoft` | `lev/v1p2-LLLL.txt` | `lev/v1p2-0163.txt` |
| `num` | 1.3 | 13-152 | `p3oldtestamentin01broouoft` | `num/v1p3-LLLL.txt` | `num/v1p3-0013.txt` |
| `deut` | 1.3 | 153-280 | `p3oldtestamentin01broouoft` | `deut/v1p3-LLLL.txt` | `deut/v1p3-0267.txt` |
| `josh` | 1.4 | 29-137 | `p4oldtestamentin01broouoft` | `josh/v1p4-LLLL.txt` | `josh/v1p4-0093.txt` |

I.2 leaves 152-162, the Appendix to Exodus, are not transcribed. The commands
below are for `exod`: put your own book, part, scan and leaves in them.

- **First reading:** each leaf ends as its leaf file, stamped `# done`.
- **Second reading:** you read the leaves again without seeing the first,
  compare, settle every difference on the image, correct the leaf files, stamp
  them `# proofread` and write `proofread-LLLL-LLLL.txt`.

First read `data/sources/brooke-mclean/README.md` from "What is transcribed"
through "Leaf file format": above all "Origen's signs", "Genesis", which holds
for the later books too, "Exodus and Leviticus" for `exod` to `josh`,
"Numbers and Deuteronomy" for `num` to `josh`, and "Joshua" for `josh`. It
holds what to keep, what to leave out, the sigla and the format; this
file holds only the steps. Before a **first** reading also read your book's
model leaf. Before a **second** reading open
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

Run from the repo root. The images of I.2 are 2260 by 3198; ImageMagick and PIL
are not installed, ffmpeg is. `W` is a scratch folder of your own **outside the
repo**.

```sh
W=<your scratch folder>/bm; mkdir -p $W
C=~/.cache/gsb-brooke-mclean/p2oldtestamentin02broouoft
npm run --silent gsb:brooke-mclean -- fetch 1.2 30 31 32     # the images; skips those cached

page() { ffmpeg -v error -y -i $C/leaf-$(printf %04d $1).jpg -vf scale=1100:-1 $W/$1.jpg; }
# strips LEAF TOP BOTTOM: left column LEAFa1.jpg, a2..., right column LEAFb1.jpg, b2...
# (an even leaf's columns stand farther right than an odd one's; these four offsets fit every leaf of I.2)
strips() { local y=$2 n=1 a=80 b=1005; (( $1 % 2 )) || { a=150; b=1080; }; while (( y < $3 )); do for c in a:$a b:$b; do
  ffmpeg -v error -y -i $C/leaf-$(printf %04d $1).jpg -vf "crop=1080:430:${c#*:}:$y,scale=1650:-1:flags=lanczos,unsharp=5:5:0.8" $W/$1${c%%:*}$n.jpg
  done; (( y += 380, n++ )); done; ls $W/$1[ab]*; }
# zoom LEAF X Y OUT: a small piece, four times enlarged
zoom() { ffmpeg -v error -y -i $C/leaf-$(printf %04d $1).jpg -vf "crop=420:180:$2:$3,scale=iw*4:-1:flags=lanczos" $W/$4.jpg; }
```

1. `page 30` and look at it. Find the line of authorities (`AFMa-b₂𝔄𝔅...`)
   above the two columns, and the end of the columns, above the foot apparatus
   set across the page. Multiply their heights by 2.05 for page pixels.
2. `strips 30 TOP BOTTOM`, TOP a little above the line of authorities. Strips
   overlap by 50 pixels, about one line, so no line is cut in both.
3. Read all the `a` strips, then all the `b` strips. Zoom whatever you are not
   sure of. Pixel (x, y) in a strip is page (LEFT + x/1.53, TOP + 380(n-1) +
   y/1.53), LEFT being 80 in `a<n>` and 1005 in `b<n>` on an odd leaf, 150 and
   1080 on an even one. A strip shows the edge of the other column too: leave it.

For another part, whose images have another size, look at an odd and an even
page first and set the offsets and the 2.05 (image width / 1100) from them.
**Numbers and Deuteronomy** (2357 by 3134): keep `crop=1080:430`, write
`a=100 b=1010` (odd) and `a=230 b=1160` (even), and multiply by 2.14.
**Joshua** (2325 by 3149): `crop=1080:430`, `a=100 b=1010` (odd) and `a=210
b=1140` (even), and multiply by 2.11. The notes begin high on the page, often at
800 to 1000 pixels.
Genesis (2215 by 3036): `crop=1000:430`, offsets 160 and 1080 on every leaf.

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
- **A reading labeled for the Three** (`α′`, `σ′`, `θ′`) in the main apparatus
  goes; a sign on a witness, `v(sub θ′)`, stays.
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
  79⟩`; a note wholly in brackets as `⟨lemma] reading 74⟩`. Where the page brackets
  only the number (`om ⟨71⟩`, `παιδος ⟨79⟩`), keep that: the brackets go exactly
  where they are printed.
- **Corrections:** look up your verses in your book's `corrections.txt`
  (safe before a second reading too; it holds no transcription), apply them
  and add the `# corrected` comment.

- **b, b′ and 𝑏** (`exod` to `josh`): three shapes, all three common. Look at every b.
- **The verse number** (`exod` to `josh`) is the page's, the one outside the
  parentheses, also where `data/sources/swete/` has another (Exodus 25): the
  rows step maps it.
- **The edition's words are not always ours** (`exod` to `josh`): where it prints a
  corrector's reading (`αυτου Bᵃᵇ] om B*` under the text) copy the note as
  printed, with no comment. The book's `text.txt` lists these places; report
  one that is missing.
- **Daggers** († † in the text, `exod` to `josh`): add a comment with every word
  between them, what B has (the line under the text says), and the word before
  them with its occurrence. No `—`:
  - B omits the words: `# dagger 1:1: WORDS (om B) after WORD 2°` (or `at the
    start`);
  - B reads otherwise: `# dagger 2:24: ισαακ (ισακ B)`;
  - an empty pair, ††, where B has more: `# dagger 16:23: †† (+ αυριον B)
    after αυριον`, the words after the `+` being B's;
  - over two verses: one comment for each.
- **A New Testament quotation** at the head of a verse, up to the ‖, is left out.
- **Θ** (`deut`, `josh`), the Washington codex, is typed as the Greek capital, in its
  place after N: `AFMNΘ omn`, `Θ*ch*b₂`.
- **Verses only in the notes** (`josh` 8:13, 8:26, 10:15, 20:4-6): one entry each,
  the words, their manuscripts, then the variants in ⟦ ⟧, as in
  `josh/v1p4-0114.txt`.
- **Inside ⟦ ⟧** a Holmes–Parsons number has no ⟨ ⟩ (`om υμων 2° N .71`): copy
  it so.
- **Sigla printed out of order** (`AGgnk`) are put in order, with a `# misprint`.

- **Small notations** (a detail after a Latin word, line ends, `ϗ`, ranges,
  `# misprint c:v: what is printed`, `# added c:v: why`, our apostrophe in a
  `{ }` lemma) are in the README's "Leaf file format". Two that go wrong:
  - `D(+𝐷)`, no space after the `+`; but `ras(uid) E`, a space before the
    siglum after a Latin word.
  - A sign after a run that names its manuscripts, `c₂(sub ※ Mᵐᵍz)`, stays
    there as printed.

## Common misreadings

Check these on every leaf. They are the kinds of error the earlier books'
proofreading logs hold, and the letters that look alike in this type.

- Sigla: `c`/`e`/`o`, `i`/`j`/`l`, `n`/`u`, `h`/`b`, `f`/`s`/`t`, `v`/`y`; a
  subscript ₂ missed or put on the wrong letter (`c₂d₂`, `cd₂`); `ᵃ` for `*`,
  the `?` after a hand; a dash lost at a line end (`a-/gi`); a run broken over
  two lines.
- Sigla that read as a Latin word before a Father's name are sigla all the
  same: `om ad Phil-ed` (Exodus 20:23) is a and d, and two readers missed it.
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
   `# p2oldtestamentin02broouoft leaf 0030 (printed page 172)`, `# witnesses` (the
   Greek part of the line of authorities only, parentheses kept), and
   `# done <today> brooke-mclean-1`.
2. Reread each strip against your file once.
3. `npm run --silent gsb:brooke-mclean -- check exod`. Fix what it names on your
   leaves **from the image**. A minuscule "not in # witnesses" is a misread
   siglum, or a line of authorities read wrongly; "sigla not read" is a run
   written in a form the README does not have, whose manuscripts would be
   lost. A Latin word taken for sigla goes in your report. If the page itself cites a manuscript its own line
   leaves out, add it to `# witnesses` and report it. Other agents' leaves may
   show problems while they work: leave those.

## Second reading

1. **Before you open, `cat`, `grep` or `check` anything in the book's folder**
   (`corrections.txt` excepted), read all your leaves from the image into
   `$W/v1p2-LLLL.txt`, same format, dated today and stamped `brooke-mclean-2`.
   If you have seen the first reading of a leaf, say so and hand the leaf back.
   Check your own reading, and fix it from the image, before you compare:
   `npm run --silent gsb:brooke-mclean -- check $W`.
2. Only then compare, one note a line:

   ```sh
   A=data/sources/brooke-mclean/apparatus/exod
   notes() { python3 -c 'import sys
   for l in open(sys.argv[1], encoding="utf-8"):
       if l.strip() and l[0] != "#":
           ref, rest = l.strip().split(" ", 1)
           for n in rest.split(" | "): print(ref, "|", n)' $1; }
   for l in 0030 0031; do echo "# v1p2-$l"; command diff <(notes $A/v1p2-$l.txt) <(notes $W/v1p2-$l.txt); done
   command diff <(grep '^#' $A/v1p2-0030.txt) <(grep '^#' $W/v1p2-0030.txt)   # headers, by eye
   ```

3. Settle **every** difference on a `zoom` of that place, whichever reading
   looks likelier; neither has the benefit of the doubt.
4. Correct the leaf file, and add `# proofread <today> brooke-mclean-2` under
   its `# done` line.
5. Write `$A/proofread-0030-0041.txt` (your first and last leaf):

   ```text
   # v1p2-0030
   notes 61
   first 4:2 | αβελ 1°] pr τον dp => αβελ 1°] pr τον dpt
   ```

   `notes` is the settled file's count. Each difference is `<kind> c:v | the
   wrong note => the settled note`, the kind being `first` (the first reading
   was wrong), `proof` (yours was), `both`, `place` (right, on the wrong leaf)
   or `format` (two ways to write one thing). A note one reading left out is
   `(missing)`. A leaf with no difference still gets its two lines.
6. Run `check exod` again: no problem on your leaves.

## Report

Leaves done; notes per leaf; minutes per leaf; what `check` printed; for a
second reading the counts of `first`, `proof`, `both`, `place` and `format`.
Then, by leaf and verse: every place still uncertain after a zoom, printer's
slips, corrections applied, signs kept, manuscripts added to `# witnesses`,
sigla or notations neither the README nor this file covers. If you left a leaf
unfinished, say so and leave out its `# done`.
