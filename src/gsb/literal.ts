// The scripted hyper-literal layer of the Greek Source Bible (data/AGENTS.md
// rules 9, 16 and 16a): English generated deterministically from the Greek
// tables, our form analyses (lemma + grammar tag), the concordance
// (data/lexicon/glosses/), a few fixed phrases and hand-kept per-word
// overrides. The formats and the rendering rules are documented in
// data/literal/README.md; ./literal-cli.ts is the command that runs them.
//
// Ported from scripts/lib/gsb-literal.scm in jamesaorson/ursinia; the output
// must stay identical, byte for byte (literal.test.ts regenerates chapters
// and compares them with data/literal/). The Guile library is one 4166-line
// file; the port splits it by stage, each file a part of the Guile in its
// order, and this module gathers what the Guile exports:
//
//   literal-english.ts  grammar tags (Robinson codes) and English morphology
//   literal-data.ts     the concordance senses and the generator's fields,
//                       the data files (forms, overrides, phrases), the New
//                       Testament readings, the environment, chapter names
//   literal-units.ts    the unit (one per Greek word) and its predicates
//   literal-analyze.ts  readings in context (choose-readings, which the
//                       database builder uses too), roles, helpers, clauses,
//                       pronouns, infinitives, μή: a verse in Greek order
//   literal-render.ts   word order, the English of each unit, segments,
//                       render-verse, explain-verse, the chapter file
//   literal-check.ts    verse-problems, verse-warnings, normalize-for-compare
//
// Function names are the Guile names in camelCase. Where Guile and
// JavaScript differ the code says so: Scheme's #f is false and only false is
// false (a "" or 0 is a value, tested `!== false`); characters are
// one-character strings; strings are indexed by code point; Guile's string
// primitives come from ./guile.js. Where a malformed datum makes the Guile
// crash (a short (word ...) item, a non-string lemma), the port throws too.
// Where the Guile's result depends on its hash table's order (the New
// Testament readings of a form with the same count and tag, σμύρναν Σμύρνα
// before σμύρνα), that order is computed as Guile's (guile.js
// hashTableOrder, checked against Guile on tables of up to 1000 keys).

export {
  englishIng,
  englishPast,
  englishPlural,
  englishPp,
  englishS3,
  isSuspiciousSpelling,
  parseTag,
  type Tag,
  tagField,
} from "./literal-english.js";
export {
  bookField,
  type BookRow,
  bookFileStem,
  type Chapter,
  chapterArg,
  chapterLess,
  type Env,
  formKey,
  glossSenses,
  indexFormsRows,
  indexNtVerses,
  literalChapterKey,
  literalChapterPath,
  literalFiles,
  literalFormRows,
  literalOverrideForms,
  literalPhraseForms,
  loadLiteralEnv,
  makeEnv,
  type Reading,
  type Sense,
  type Senses,
  verbHeads,
} from "./literal-data.js";
export { isSentenceEnd } from "./literal-units.js";
export { analyzeVerse, chooseReadings } from "./literal-analyze.js";
export {
  explainVerse,
  renderVerse,
  type Seg,
  segmentsToSexp,
  writeChapter,
} from "./literal-render.js";
export { normalizeForCompare, verseProblems, verseWarnings } from "./literal-check.js";
