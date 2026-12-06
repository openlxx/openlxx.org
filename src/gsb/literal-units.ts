// The scripted literal layer's units: one per Greek word (or fixed phrase),
// carrying its reading, grammar, roles and English pieces, and the
// predicates every rule reads them with. Part of the port of
// scripts/lib/gsb-literal.scm in jamesaorson/ursinia (see ./literal.ts for
// how the port is split). Function names are the Guile names in camelCase
// (each doc comment gives the Guile name).
//
// Guile keeps a unit as a functional alist read with `u` and extended with
// `u+`; here it is an object read with u() and copied with uPlus(), its keys
// the Guile keys. As in Scheme only false is false: "" and 0 are values, so
// a test of a value that may be "" or 0 is written `!== false`. A key that is
// absent reads as false, as `u` gives #f. u() on a missing unit throws, as
// Guile's assq does on #f, so a rule that would crash Guile crashes here too.

import { isCharAlphabetic, isCharLowerCase, isCharUpperCase } from "./guile.js";
import { isAllCaps } from "./core.js";
import { type F, type Tag, tagField } from "./literal-english.js";
import { type Env, field, gloss1, type Sense, senseOf } from "./literal-data.js";

/**
 * A ref of a unit: (n sense lemma), the Greek word it renders with the sense
 * and lemma, or (cont n), a continuation of word N's English.
 */
export type Ref =
  | { kind: "word"; n: number | F; sense: string | F; lemma: string | F }
  | { kind: "cont"; n: number | F };

/** A pronoun's antecedent: a person, a thing, or open. */
export type Ante = "person" | "thing" | "open";

/** A unit (Guile: an alist read with `u`). Every key is optional. */
export interface Unit {
  n?: number | F;
  refs?: Ref[];
  sense?: string | F;
  lemma?: string | F;
  tag?: string | F;
  tp?: Tag | F;
  "table-lemma"?: string;
  greek?: string;
  pre?: string;
  post?: string;
  cap?: boolean;
  idx?: number | F;
  helper?: string;
  /** a word override's tag set the case: no rule rereads it (nominative/accusative) */
  "case-fixed"?: boolean;
  /** an anarthrous nominative adjective heading a subject (mark-substantives) */
  subst?: boolean;
  /** a word override's helper: replaces the case helper the rules give */
  "helper-set"?: string | F;
  "lower-cap"?: boolean;
  "person-unsure"?: boolean;
  speech?: boolean;
  english?: string | F;
  before?: string | F;
  after?: string | F;
  subject?: string | F;
  fixed?: string | F;
  phrase?: boolean;
  "phrase-prep"?: boolean;
  "keep-cap"?: boolean;
  "anarthrous-supplied"?: boolean;
  "plural-article-name"?: boolean;
  "prep-obj"?: boolean;
  role?: string | F;
  moved?: boolean;
  "absorbed-by-pre"?: boolean;
  "intensive-person"?: string | F;
  "intensive-subject"?: boolean;
  /** αὐτὸ τὸ ἔργον: an intensive before its article and noun, rendered after them (round 6) */
  "intensive-np"?: boolean;
  "has-noun"?: boolean;
  would?: boolean;
  gerund?: boolean;
  cl?: number;
  "kai-joined"?: boolean;
  "kai-after-thing"?: boolean;
  "person-ante"?: boolean;
  ante?: Ante;
  "pronoun-open"?: boolean;
  "inf-subject-by-rule"?: boolean;
  "inf-np"?: boolean;
  /** a gerund's subject past the prepositional phrase after it (πρὶν ἢ εἰσελθεῖν πρὸς αὐτὰς τὰς μαίας, #224) */
  "inf-np-far"?: boolean;
  "acc-inf"?: boolean;
  gabs?: boolean;
  "gabs-subj"?: boolean;
  "gabs-start"?: boolean;
  "gabs-in"?: boolean;
  /** an adjective before a genitive absolute's subject that is its predicate */
  "gabs-pred"?: boolean;
  "gabs-done"?: boolean;
  /** a genitive absolute's participle past a prepositional phrase, moved after its subject */
  "gabs-far"?: boolean;
  /** a "genitive absolute" that is the object of the infinitive before it: its subject stays oblique ("them hymning") */
  "gabs-object"?: boolean;
  /** an attributive participle moved after its articular noun (οἱ ἐμβάλλοντες αὐτοὺς ὑπηρέται) */
  "attr-part"?: boolean;
  /** the article's noun after its prepositional phrase (ταῖς κατὰ τὴν οἰκουμένην φυλαῖς) */
  "pp-head"?: boolean;
  /** the article's participle before that noun (τοῖς ὑπὸ Ἁμὰν ἀποσταλεῖσι γράμμασιν) */
  "pp-part"?: boolean;
  /** a verb after a comma: the gender of a participle in the stretches before it ("F", "M", "N") */
  "gender-across"?: string | F;
  "as-nominative"?: boolean;
  vocative?: boolean;
  opener?: boolean;
  "yn-q"?: boolean;
  "yn-question"?: boolean;
  prohibit?: boolean;
  "ou-q"?: boolean;
  "in-question"?: boolean;
  "subject-before"?: boolean;
  /** a relative with no antecedent heading the main verb's subject (round 6) */
  "rel-head"?: boolean;
  "supplied-piece"?: boolean;
  text?: string;
  neg?: boolean;
  /** a negation carried across καί from a ἵνα μή clause: "[not]" (#224) */
  "neg-supplied"?: boolean;
  "at-all"?: boolean;
  "no-longer"?: boolean;
  nor?: boolean;
  "poss-s"?: boolean;
  "after-inf"?: boolean;
  /** singular πολύς with a counted noun of persons, "many" (round 11) */
  "count-noun"?: boolean;
  /** an adjective with no feminine form among the form rows (round 11) */
  "no-fem"?: boolean;
  /** a genitive plural adjective whose form serves every gender (round 11) */
  "gp-any"?: boolean;
  /** a genitive before its comparative, "than" (round 11): render puts it after */
  "cmp-before"?: boolean;
  "subj-done"?: boolean;
  subj?: string | F;
  may?: boolean;
  wish?: boolean;
  hortatory?: boolean;
  "agree-number"?: string | F;
  "subj-moved"?: boolean;
  /** in a verbless clause that may take a supplied linking verb (round 7, owner Q7) */
  nominal?: boolean;
  /** an article before an adverb of place: "the [things] behind" (round 7) */
  "the-thing"?: boolean;
  /** καὶ ἔσται ἐν τῇ ἡμέρᾳ ἐκείνῃ ... + a clause: the impersonal "it will be" (round 7, R7.1) */
  "esti-it"?: boolean;
  /** a finite verb with none before it in its verse (round 7: Καὶ ἦν ἄνθρωπος) */
  "first-verb"?: boolean;
  /** a verbless clause opening a verse with no verb with καί: a list going on from the verse before (round 7) */
  "nominal-list"?: boolean;
  /** a verbless stretch repeating its clause's εἰμί (round 7: καὶ σκότος ἐπάνω τῆς ἀβύσσου) */
  "nominal-gap"?: boolean;
  /** the clause's linking verb is past ("[was]"): the nearest finite verb is (round 7) */
  "nominal-past"?: boolean;
  /** a ὡς/ὡσεί/ὥσπερ comparison kept in its verb's clause (round 5) */
  comparison?: boolean;
  "subject-unsure"?: boolean;
  "let-marker"?: boolean;
  "let-rest"?: boolean;
  question?: boolean;
  "question-aux"?: boolean;
  "question-rest"?: boolean;
  verb?: Unit;
  "tail-piece"?: boolean;
  "no-tail"?: boolean;
  /** a participle moved after its article past its object, which it keeps (R12) */
  "own-object"?: boolean;
  /** a subjunctive continuing an ἵνα/ὅπως clause past a comma: "may" (R12.5) */
  "may-cont"?: boolean;
  /** a passive form rendered passive whatever its sense's voice: ὑπό + genitive after it, or a middle sense's perfect with no object (R12.4) */
  "true-passive"?: boolean;
  /** a gloss ending in a preposition with no object: "have mercy" (R12.5) */
  "no-prep"?: boolean;
  "at-all-after"?: boolean;
  "nor-plain"?: boolean;
  "let-prohibit"?: boolean;
  "prohibit-far"?: boolean;
  "ou-verbless"?: string | false;
  "neg-q"?: boolean;
  "tis-what"?: boolean;
  "merged-away"?: boolean;
}

/** A unit, or false where Guile has #f (a position past either end). */
export type U = Unit | F | undefined;

/** `u`: X's KEY, or false. Throws when X is no unit, as Guile's assq does. */
export function u<K extends keyof Unit>(x: U, key: K): NonNullable<Unit[K]> | F {
  if (!x) throw new TypeError(`u: no unit (#f) for ${key}`);
  const v = x[key];
  return v === undefined || v === null ? false : (v as NonNullable<Unit[K]>);
}

/** `u+`: X with the given keys set. */
export function uPlus(x: Unit, changes: Partial<Unit>): Unit {
  return { ...x, ...changes };
}

/** A string-valued key that Guile uses as a string (string-append...); throws on anything else. */
export function str(v: unknown): string {
  if (typeof v !== "string") throw new TypeError(`not a string: ${String(v)}`);
  return v;
}

/** Scheme truth: anything but #f (and the absent undefined). */
export const T = (v: unknown): boolean => v !== false && v !== undefined && v !== null;

// ---- Grammar of a unit -----------------------------------------------------------

export const tp = (x: U): Tag | F => u(x, "tp");
export const pos = (x: U): string | F => tagField(tp(x), "pos");
export const caseOf = (x: U): string | F => tagField(tp(x), "case");
export const numOf = (x: U): string | F => tagField(tp(x), "number");
export const genOf = (x: U): string | F => tagField(tp(x), "gender");
export const mood = (x: U): string | F => tagField(tp(x), "mood");
export const lemma = (x: U): string | F => u(x, "lemma");

/** `is?`: X's part of speech is one of POSS. */
export function is(x: U, ...poss: string[]): boolean {
  if (!x) return false;
  const p = pos(x);
  return p !== false && poss.includes(p);
}
export const isParticiple = (x: U): boolean => is(x, "V") && mood(x) === "P";
export const isInfinitive = (x: U): boolean => is(x, "V") && mood(x) === "N";
export function isFinite(x: U): boolean {
  if (!is(x, "V")) return false;
  const m = mood(x);
  return m === "I" || m === "S" || m === "O" || m === "M";
}
export const isNominal = (x: U): boolean =>
  is(x, "N", "A", "T", "D", "P", "F", "R", "I", "X", "K", "S") || isParticiple(x);

/** `agree?`: A and B agree in case and number, and in gender where both have one. */
export function agree(a: U, b: U): boolean {
  if (!a || !b) return false;
  const ca = caseOf(a);
  if (ca === false || ca !== caseOf(b) || numOf(a) !== numOf(b)) return false;
  const ga = genOf(a);
  const gb = genOf(b);
  // τῶν, and an adjective's -ων, are one form for every gender: τῶν ὁδῶν
  // ὑμῶν τῶν πονηρῶν "your evil ways" (the form rows tag them masculine)
  const genderless = (y: U): boolean =>
    ca === "G" && numOf(y) === "P" && (is(y, "T") || T(u(y, "gp-any")));
  return ga === false || gb === false || ga === gb || genderless(a) || genderless(b);
}

/** `lemma-in?` */
export function lemmaIn(x: U, ...ls: string[]): boolean {
  if (!x) return false;
  const l = lemma(x);
  return l !== false && ls.includes(l);
}

const NUMERAL_LEMMAS = [
  "εἷς",
  "δύο",
  "τρεῖς",
  "τέσσαρες",
  "πέντε",
  "ἕξ",
  "ἑπτά",
  "ὀκτώ",
  "ἐννέα",
  "δέκα",
];

/** `numeral?` */
export function isNumeral(x: U): boolean {
  if (!x || !is(x, "A")) return false;
  const l = lemma(x);
  const t = u(x, "tag");
  return (
    lemmaIn(x, ...NUMERAL_LEMMAS) ||
    t === "A-NUI" ||
    (typeof l === "string" && (l.endsWith("κόσιοι") || l.endsWith("χίλιοι"))) ||
    (typeof t === "string" && t.endsWith("-NUI"))
  );
}

/** `capital?`: S's first letter is a capital, and S is not all capitals. */
export function isCapital(s: string): boolean {
  const c = Array.from(s).find(isCharAlphabetic);
  return c !== undefined && isCharUpperCase(c) && !isAllCaps(s);
}

/**
 * `lower-cap?`: TEXT is capitalized though its lemma is not (and is not
 * κύριος): Swete's capital for a paragraph or direct speech, not for a name.
 */
export function isLowerCap(text: string, lem: unknown): boolean {
  return (
    isCapital(text) &&
    typeof lem === "string" &&
    lem !== "" &&
    isCharLowerCase(Array.from(lem)[0]) &&
    lem !== "κύριος"
  );
}

/** `unit-sense`: X's concordance sense (its sense, or its lemma's default). */
export const unitSense = (env: Env, x: U): Sense | F => senseOf(env, lemma(x), u(x, "sense"));

/** `set-sense`: X in sense NAME, its first ref too. */
export function setSense(x: Unit, name: string): Unit {
  const refs = u(x, "refs") as Ref[];
  const r0 = refs[0];
  if (r0.kind !== "word") throw new TypeError("set-sense: first ref is a (cont n)");
  return uPlus(x, { sense: name, refs: [{ ...r0, sense: name }, ...refs.slice(1)] });
}

/**
 * `proper-name-sense?`: a name's sense: a capitalized lemma with a capital
 * gloss, whatever the sense is called (Σαλωμών in sense shallum, #75).
 */
function isProperNameSense(x: U, s: Sense | F): boolean {
  const l = lemma(x);
  return (
    s !== false &&
    (s.sense === "name" || (typeof l === "string" && isCharUpperCase(Array.from(l)[0] ?? ""))) &&
    Array.from(gloss1(s)).some(isCharUpperCase)
  );
}

/** `name-like?`: a singular noun whose sense is a name (or θεός) with a capital gloss. */
export function isNameLike(env: Env, x: U): boolean {
  if (!is(x, "N")) return false;
  const nn = numOf(x);
  if (!(nn === "S" || nn === false)) return false;
  const s = unitSense(env, x);
  return (
    s !== false &&
    (isProperNameSense(x, s) ||
      (lemma(x) === "θεός" && Array.from(gloss1(s)).some(isCharUpperCase)))
  );
}

/**
 * `person-noun?`: a sense with (person), a name in sense `name` (capital
 * gloss), or θεός. A name in another sense is a person only with (person):
 * those senses are mostly towns (Αἰλώμ elath, Γάζερ jazer). Never a sense
 * marked `place` (Ἰερουσαλήμ, Λίβανος).
 */
export function isPersonNoun(env: Env, y: U): boolean {
  const s = unitSense(env, y);
  return (
    s !== false &&
    s.place !== true &&
    (s.person === true ||
      (s.sense === "name" && Array.from(gloss1(s)).some(isCharUpperCase)) ||
      lemmaIn(y, "θεός"))
  );
}

/** `place?`: Y's sense is a place's name (`place: true`: Ἰερουσαλήμ, Κάρμηλος). */
export function isPlace(env: Env, y: U): boolean {
  const s = unitSense(env, y);
  return s !== false && s.place === true;
}

/**
 * `noun-gender`: Y's gender, from its tag; a person's name with none (an
 * indeclinable) is masculine, or feminine when its sense says `female`. A
 * place's indeclinable name has none: it agrees with no pronoun.
 */
export function nounGender(env: Env, y: U): string | F {
  const g = genOf(y);
  if (g !== false) return g;
  if (!isPersonNoun(env, y)) return false;
  const s = unitSense(env, y);
  return s !== false && s.female === true ? "F" : "M";
}

/**
 * `apposition-title?`: a name X right after the singular title P is in
 * apposition to it, in its case. A title with (apposition true) takes any
 * name (ἡγεμὼν Θαιμάν "chief Thaiman"); one with (apposition person) only a
 * name marked (person), not plural, and of the title's gender, (female) for
 * a feminine title (ὁ βασιλεὺς Σαλωμών "the king Salomon", ἡ βασίλισσα
 * Ἐσθήρ; but ὁ βασιλεὺς Ἰσραήλ "the king of Israel", and εἶπεν ὁ βασιλεὺς
 * Ἐσθήρ "the king said to Esther").
 */
export function isAppositionTitle(env: Env, p: U, x: U): boolean {
  const f = field(unitSense(env, p), "apposition");
  if (f === false || caseOf(p) === false || numOf(p) !== "S") return false;
  if (f === true) return true;
  const s = unitSense(env, x);
  return (
    s !== false &&
    s.person === true &&
    !isPluralName(env, x) &&
    (genOf(p) === "F") === (s.female === true)
  );
}

// Names are rendered from the Greek (#182), so their English shape says
// nothing about number: the concordance's (plural ...) field does.

/**
 * `plural-name?`: X's name is a plural (a people: Φυλιστιείμ "Phylistieim";
 * Σόδομα): its sense's plural is its gloss.
 */
export function isPluralName(env: Env, x: U): boolean {
  const s = unitSense(env, x);
  const l = lemma(x);
  return (
    (s !== false && gloss1(s) !== "" && s.plural === gloss1(s)) ||
    (typeof l === "string" && l.endsWith("ιείμ"))
  );
}

/**
 * `gentilic?`: X names one of a people (Χαναναῖος "Chananaios"): a declined
 * name whose sense is marked (gentilic).
 */
export function isGentilic(env: Env, x: U): boolean {
  const s = unitSense(env, x);
  return (
    isNameLike(env, x) &&
    caseOf(x) !== false &&
    !tagField(tp(x), "indeclinable") &&
    s !== false &&
    s.gentilic === true
  );
}

/** `caseless-name?`: an indeclinable noun with no case. */
export const isCaselessName = (x: U): boolean =>
  !!x && is(x, "N") && caseOf(x) === false && T(tagField(tp(x), "indeclinable"));

/** `neuter-plural?` */
export const isNeuterPlural = (x: U): boolean => !!x && genOf(x) === "N" && numOf(x) === "P";

/** `mn-ambiguous?`: a singular genitive or dative masculine/neuter form. */
export function isMnAmbiguous(x: U): boolean {
  const c = caseOf(x);
  const g = genOf(x);
  return (c === "G" || c === "D") && (g === "M" || g === "N") && numOf(x) === "S";
}

/** `num-of*`: X's number, a noun's singular when it has none. */
export const numOfStar = (y: U): string | F => {
  const n = numOf(y);
  return n !== false ? n : is(y, "N") ? "S" : false;
};

/** `interrogative?` */
export function isInterrogative(x: U): boolean {
  return (
    lemmaIn(x, "ποῦ", "πῶς", "πόθεν", "πότε") ||
    (lemmaIn(x, "τίς") && caseOf(x) !== "N") ||
    (T(u(x, "phrase")) && u(x, "fixed") === "why")
  );
}

/** `strong-stop?`: POST holds · . or ; */
export const isStrongStop = (post: string): boolean =>
  post.includes("·") || post.includes(".") || post.includes(";");

/** `sentence-end?`: a Greek full stop or question mark (;) ends a sentence. */
export const isSentenceEnd = (post: string): boolean => post.includes(".") || post.includes(";");

/** `(string-null? (u x 'post))` */
export const noPost = (x: U): boolean => u(x, "post") === "";

// ---- Word lists --------------------------------------------------------------------

export const PREP_CASE: [string, string][] = [
  ["ἐν", "D"],
  ["εἰς", "A"],
  ["ἐκ", "G"],
  ["ἀπό", "G"],
  ["σύν", "D"],
  ["πρό", "G"],
  ["πρός", "A"],
  ["ἕως", "G"],
  ["μέχρι", "G"],
  ["ἄχρι", "G"],
  ["πλήν", "G"],
  ["ἐπάνω", "G"],
  ["ὑποκάτω", "G"],
  ["ἀντί", "G"],
  ["ἀπέναντι", "G"],
  ["κατέναντι", "G"],
  ["ἔμπροσθεν", "G"],
  ["ὀπίσω", "G"],
  ["χωρίς", "G"],
  ["ἕνεκα", "G"],
];

/** `(assoc l %prep-case)`: the case preposition L governs, or false. */
export function prepCase(l: unknown): string | F {
  const e = PREP_CASE.find(([p]) => p === l);
  return e ? e[1] : false;
}

export const POSTPOSITIVE = ["δέ", "γάρ", "οὖν", "μέν", "τέ"];
/** The blessing and cursing formulas, a verbless clause's predicate: Εὐλογητὸς Κύριος, Ἐπικατάρατος ὁ ... */
export const BLESSING = ["εὐλογητός", "ἐπικατάρατος", "μακάριος", "εὐλογέω", "καταράομαι"];
export const SAYING = ["λέγω", "λαλέω", "φημί"];
/**
 * Divine titles Swete capitalizes as names (Ὕψιστος, Παντοκράτωρ, Ἱκανός,
 * Ἐκκλησιαστής): their capital is a name's, not direct speech's.
 */
export const CAPITAL_TITLES = ["ὕψιστος", "παντοκράτωρ", "ἱκανός", "ἐκκλησιαστής"];
export const MH_SUBORDINATORS = [
  "ἵνα",
  "ὅπως",
  "ἐάν",
  "εἰ",
  "ὅταν",
  "ὅτι",
  "ἕως",
  "ὥστε",
  "διότι",
  "ὡς",
  "ἄν",
  "ὅς",
  "ὅστις",
  "πρίν",
  "ὅτε",
  "ἡνίκα",
];
export const CLAUSE_OPENERS = [
  "ὅτι",
  "διότι",
  "ἵνα",
  "ὅπως",
  "εἰ",
  "ἐάν",
  "ὅταν",
  "ὅτε",
  "ἡνίκα",
  "ἐπεί",
  "ἐπειδή",
  "καθώς",
  "καθά",
  "καθότι",
  "ὡς",
  "ὥσπερ",
  "ὥστε",
  "πρίν",
  "ἀλλά",
  "ὅπου",
  "ὅθεν",
  "οὗ",
  "καθάπερ",
  "καθό",
  "ὅσος",
  "οἷος",
  "ἡνίκα",
  "ὅτε",
  "ἐπάν",
];
// Singular nouns of a group, which may take a plural verb (καὶ ἐποίησαν ὁ
// λαός). ponytail: a closed list; add a noun when a verse needs it.
export const COLLECTIVES = [
  "λαός",
  "πλῆθος",
  "ὄχλος",
  "συναγωγή",
  "ἐκκλησία",
  "παρεμβολή",
  "γερουσία",
  "οἶκος",
  "σπέρμα",
  "ἔθνος",
  "φυλή",
];
export const SUBORDINATORS = [
  "ἵνα",
  "ὅπως",
  "ἐάν",
  "ἄν",
  "ὅταν",
  "ἕως",
  "μή",
  "ὅς",
  "ὅστις",
  "εἰ",
  "ὅτι",
  "ἐπεί",
];
export const SWEARING = ["ὀμνύω", "ὄμνυμι", "ὁρκίζω", "ἐξορκίζω"];

// ---- Pronouns ------------------------------------------------------------------------

/** `pronoun-english`: a personal pronoun's English by person, case, number, gender and antecedent. */
export function pronounEnglish(x: Unit): string {
  const t = tp(x);
  const person = tagField(t, "person");
  const c = tagField(t, "case");
  const n = tagField(t, "number");
  const g = tagField(t, "gender");
  // an infinitive's subject is a possessive: "after his begetting"
  const role = u(x, "role");
  const poss = role === "possessive" || role === "inf-subject";
  const ante = u(x, "ante");
  if (T(u(x, "as-nominative"))) {
    // a genitive absolute's subject: καθημένου αὐτοῦ "he being seated"
    if (person === "1") return n === "P" ? "we" : "I";
    if (person === "2") return "you";
    if (n === "P") return "they";
    if (ante === "thing") return "it";
    if (g === "F") return "she";
    if (isMnAmbiguous(x) && ante === "person") return "he";
    if (isMnAmbiguous(x)) return "he/it";
    if (g === "N") return "it";
    return "he";
  }
  if (person === "1") {
    if (n === "P") return poss ? "our" : c === "N" ? "we" : "us";
    return poss ? "my" : c === "N" ? "I" : "me";
  }
  if (person === "2") return poss ? "your" : "you";
  if (n === "P") return poss ? "their" : c === "N" ? "they" : "them";
  // A thing is "it" whatever its Greek gender; a person by the Greek gender;
  // with no agreeing noun found, the masculine/neuter αὐτοῦ, αὐτῷ stay open.
  if (c !== "N" && ante === "thing") return poss ? "its" : "it";
  if (c !== "N" && ante === "open" && g !== "N") {
    return g === "F" ? (poss ? "her/its" : "her/it") : poss ? "his/its" : "him/it";
  }
  if (isMnAmbiguous(x) && ante === "person") return poss ? "his" : "him";
  if (isMnAmbiguous(x)) return poss ? "his/its" : "him/it";
  if (g === "F") return poss ? "her" : c === "N" ? "she" : "her";
  if (g === "N") return poss ? "its" : "it";
  return poss ? "his" : c === "N" ? "he" : "him";
}
