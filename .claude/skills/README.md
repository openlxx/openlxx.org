# Agent skills

## Ours

These skills are the project's own, for the translation's data. Read
[`data/AGENTS.md`](../../data/AGENTS.md) before using them: it holds the
owner's standing decisions, which the skills follow.

- `gsb-transcribe`: transcribe pages of Swete's Septuagint from the
  archive.org scans into `data/sources/swete/pages/`, settle each page's
  decisions, and see which pages are done (`npm run gsb:swete --`,
  `make gsb/swete/*`).
- `gsb-brooke-mclean`: read leaves of Brooke–McLean's apparatus (the Greek
  manuscripts of the Larger Cambridge Septuagint) into
  `data/sources/brooke-mclean/apparatus/`, or proofread them with a second,
  independent reading (`npm run gsb:brooke-mclean --`).
- `gsb-translate`: extend the scripted hyper-literal layer
  (`data/literal/`) for a chapter range: analyze word forms, add concordance
  entries, generate the chapters and review them, fixing only data
  (`npm run gsb:literal --`, `make gsb/literal`).

When a multi-step task comes up a second time, write it up as a new skill
here and list it above.

## Vendored

The other skills are copied from upstream; see [VENDORED.md](VENDORED.md).
