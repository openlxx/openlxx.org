// The scripted literal layer's grammar tags and English morphology: Robinson
// codes (V-AAI-3S, N-GSF, P-1DS ...) parsed into their fields, and the
// English inflection of a gloss (past, past participle, -ing, third person
// -s, noun plurals) with the built-in irregulars and the consonant-doubling
// lists. Part of the port of scripts/lib/gsb-literal.scm in
// jamesaorson/ursinia (see ./literal.ts for how the port is split); the output
// must stay identical. Function names are the Guile names in camelCase (each
// doc comment gives the Guile name). Pure functions.
//
// A Scheme character (a tag field, #\A) is a one-character string here, and
// #f is `false`.

import { stringDowncase } from "./guile.js";

/** Scheme's #f. */
export type F = false;

// ---- Grammar tags ------------------------------------------------------------

const INDECLINABLE = ["PRI", "NUI", "LI", "OI"];

/**
 * A parsed tag (Guile: an alist read with tag-field). Fields are one
 * character each; `indeclinable` is set only on a tag of the last, catch-all
 * shape ("N-PRI", "ADV").
 */
export interface Tag {
  pos: string;
  tense?: string;
  voice?: string;
  mood?: string;
  person?: string;
  number?: string;
  case?: string;
  gender?: string;
  degree?: string;
  indeclinable?: boolean;
}

/** Code points of S, as Guile indexes a string. */
const chars = (s: string): string[] => Array.from(s);
const isNumeric = (c: string | undefined): boolean => c !== undefined && /^\p{Nd}$/u.test(c);

/** `string-ref`: throws past the end, as Guile does. */
function ref(s: string, i: number): string {
  const c = chars(s)[i];
  if (c === undefined) throw new RangeError(`string-ref: index ${i} out of range in ${s}`);
  return c;
}

/** `(string-trim s char-numeric?)`: S without its leading digits. */
const trimDigits = (s: string): string =>
  chars(s)
    .join("")
    .replace(/^\p{Nd}+/u, "");

/**
 * `parse-tag`: TAG's fields: pos, and where present case, number, gender,
 * person, tense, voice, mood, degree; false for no tag (not a string, or "").
 */
export function parseTag(tag: unknown): Tag | F {
  if (typeof tag !== "string" || tag === "") return false;
  const parts = tag.split("-");
  const [pos, code, ...rest] = parts;
  if (pos === "V" && parts.length >= 2) {
    const tvm = trimDigits(code);
    const t: Tag = { pos: "V", tense: ref(tvm, 0), voice: ref(tvm, 1), mood: ref(tvm, 2) };
    // a trailing suffix (V-RAI-2P-ATT) is ignored
    const pn = rest[0];
    if (pn !== undefined && chars(pn).length === 2 && isNumeric(chars(pn)[0])) {
      t.person = ref(pn, 0);
      t.number = ref(pn, 1);
    } else if (pn !== undefined && chars(pn).length === 3) {
      t.case = ref(pn, 0);
      t.number = ref(pn, 1);
      t.gender = ref(pn, 2);
    }
    return t;
  }
  if (pos === "S" && parts.length >= 2 && chars(code).length === 5) {
    // Possessive adjective S-1PASF: possessor person and number, then case
    // number gender; used like an adjective.
    return {
      pos: "A",
      person: ref(code, 0),
      case: ref(code, 2),
      number: ref(code, 3),
      gender: ref(code, 4),
    };
  }
  if ((pos === "P" || pos === "F") && parts.length >= 2) {
    // P-1NS / P-2GP (person case number), P-GSM (third person), F-3ASM.
    const s = trimDigits(code);
    const t: Tag = {
      pos,
      person: isNumeric(chars(code)[0]) ? ref(code, 0) : "3",
      case: ref(s, 0),
      number: ref(s, 1),
    };
    if (chars(s).length > 2) t.gender = ref(s, 2);
    return t;
  }
  if (parts.length >= 2 && chars(code).length === 3 && !INDECLINABLE.includes(code)) {
    const t: Tag = { pos, case: ref(code, 0), number: ref(code, 1), gender: ref(code, 2) };
    if (rest.length === 1 && (rest[0] === "S" || rest[0] === "C")) t.degree = rest[0];
    return t;
  }
  return { pos, indeclinable: parts.length > 1 };
}

/** `tag-field`: TP's KEY, or false (also for no tag). */
export function tagField<K extends keyof Tag>(
  tp: Tag | F | undefined,
  key: K
): NonNullable<Tag[K]> | F {
  if (!tp) return false;
  const v = tp[key];
  return v === undefined ? false : (v as NonNullable<Tag[K]>);
}

/** Two parsed tags alike in every field but case (accusative-first's twin test). */
export function tagsEqualButCase(a: Tag, b: Tag): boolean {
  const keys = (t: Tag) =>
    Object.keys(t).filter((k) => k !== "case" && t[k as keyof Tag] !== undefined);
  const ka = keys(a);
  const kb = keys(b);
  return (
    ka.length === kb.length &&
    ka.every((k, i) => k === kb[i] && a[k as keyof Tag] === b[k as keyof Tag])
  );
}

// ---- English morphology --------------------------------------------------------

// base past past-participle. ponytail: a closed list of English irregulars,
// extended as glosses need them; a sense can also give (verb "base" "past" "pp").
const IRREGULAR: [string, string, string][] = (
  "be was been;have had had;do did done;go went gone;come came come;become became become;" +
  "make made made;say said said;see saw seen;give gave given;take took taken;eat ate eaten;" +
  "know knew known;bring brought brought;find found found;grow grew grown;hide hid hidden;" +
  "rise rose risen;begin began begun;bear bore borne;fly flew flown;sew sewed sewn;" +
  "sow sowed sown;put put put;cast cast cast;set set set;leave left left;build built built;" +
  "sleep slept slept;hear heard heard;send sent sent;shine shone shone;creep crept crept;" +
  "fall fell fallen;stand stood stood;sit sat sat;lie lay lain;tell told told;" +
  "think thought thought;keep kept kept;write wrote written;speak spoke spoken;" +
  "strike struck struck;slay slew slain;swear swore sworn;dwell dwelt dwelt;feed fed fed;" +
  "flee fled fled;lead led led;meet met met;pay paid paid;sell sold sold;buy bought bought;" +
  "seek sought sought;teach taught taught;catch caught caught;fight fought fought;" +
  "hold held held;lose lost lost;shut shut shut;smite smote smitten;steal stole stolen;" +
  "throw threw thrown;wear wore worn;weep wept wept;drink drank drunk;sing sang sung;" +
  "spring sprang sprung;run ran run;break broke broken;choose chose chosen;draw drew drawn;" +
  "drive drove driven;forgive forgave forgiven;ride rode ridden;shake shook shaken;" +
  "bind bound bound;hang hung hung;dig dug dug;lend lent lent;bend bent bent;let let let;" +
  "cut cut cut;spread spread spread;get got gotten;overtake overtook overtaken;" +
  "forsake forsook forsaken;kneel knelt knelt;beget begot begotten;arise arose arisen;" +
  "awake awoke awoken;understand understood understood;withhold withheld withheld;" +
  "bless blessed blessed;mean meant meant;rend rent rent;shoot shot shot;sweep swept swept;" +
  "burn burned burned;show showed shown;fall fell fallen;undo undid undone"
)
  .split(";")
  .map((e) => e.split(" ") as [string, string, string]);

// Final consonant doubled before -ed/-ing: by rule a one-syllable verb ending
// consonant-vowel-consonant (blot, run, beg; not w, x, y: snow, fix, play);
// longer verbs only when the stress is final, which spelling does not show,
// so they are listed. NO_DOUBLE: one-syllable exceptions.
const DOUBLE = (
  "permit commit admit submit occur prefer refer regret beget transfer forget begin compel " +
  "repel rebel control patrol equip omit upset abet befit abhor " +
  "excel extol allot forbid impel"
).split(" ");
const NO_DOUBLE: string[] = [];
// Longer verbs ending consonant-vowel-consonant with the stress before the
// end (no doubling): a -ing/-ed form of one not listed here or in DOUBLE is
// a `check` warning, since spelling cannot show the stress.
const STRESS_INITIAL = (
  "open visit gather enter listen deliver remember number wander offer suffer murmur " +
  "answer harden happen hearken travel marvel quarrel inherit inhabit covet summon reckon " +
  "hasten scatter utter wonder order water honor cover consider worship fashion question " +
  "strengthen dishonor fetter prosper ponder anger uncover sober " +
  "interpret hunger plunder slaughter overpower loosen " +
  "silver shelter clamor shatter sweeten embitter launder murder blossom minister border chisel " +
  // fourth fix round (Leviticus-Deuteronomy beads)
  "whiten plaster spatter gladden ransom frighten thicken cohabit profit unfasten widen " +
  "register weaken threaten master straighten " +
  // integration pass after the Prophets (2026-11-29): every `spelling` warning
  "abandon alter batter beckon blacken bother broaden butcher coffer cower darken deepen " +
  "deflower differ dismember embroider empower endeavor engender enlighten envelop exhibit " +
  "fasten fatten fester filter flatter flutter foster garner glisten glower hammer hearten " +
  "hinder lengthen lessen lighten lower madden overmaster pamper parcel pilfer pummel " +
  "quicken rafter reason rumor sever shudder siphon slacken slander soften stammer " +
  "stiffen thunder timber trigger usher vomit whisper wither " +
  // Psalms of Solomon
  "level " +
  // the deuterocanon (#66)
  "liken neighbor pilot redden imprison recover clatter pester embolden bluster administer prohibit discover " +
  "accustom outgeneral encounter brighten glimmer poison shower labor ripen foretoken shiver armor"
).split(" ");

const isVowel = (c: string | undefined): boolean =>
  c === "a" || c === "e" || c === "i" || c === "o" || c === "u";
const len = (s: string): number => chars(s).length;
/** `chop`: S without its last N characters. */
const chop = (s: string, n: number): string =>
  chars(s)
    .slice(0, len(s) - n)
    .join("");
const lastChar = (s: string): string => ref(s, len(s) - 1);
/** `cons-y?`: S ends in a y after a consonant. */
const isConsY = (s: string): boolean =>
  s.endsWith("y") && len(s) > 1 && !isVowel(chars(s)[len(s) - 2]);

/** `cvc-end?`: W ends consonant (not w, x, y), vowel, consonant. */
function isCvcEnd(w: string): boolean {
  const cs = chars(w);
  const n = cs.length;
  if (n < 3) return false;
  const [c1, v, c3] = [cs[n - 3], cs[n - 2], cs[n - 1]];
  return !isVowel(c3) && !["w", "x", "y"].includes(c3) && isVowel(v) && !isVowel(c1);
}

/**
 * `suspicious-spelling?`: WORD is the -ing/-ed form, undoubled, of a verb
 * head (HEADS: verbHeads) of more than one syllable ending
 * consonant-vowel-consonant that neither list names: whether its consonant
 * doubles depends on the stress, which spelling does not show ("begeting").
 */
export function isSuspiciousSpelling(heads: Set<string>, word: string): boolean {
  const stem = word.endsWith("ing") ? chop(word, 3) : word.endsWith("ed") ? chop(word, 2) : false;
  return (
    stem !== false &&
    heads.has(stem) &&
    isCvcEnd(stem) &&
    chars(stem)
      .slice(0, len(stem) - 2)
      .some(isVowel) &&
    !DOUBLE.includes(stem) &&
    !STRESS_INITIAL.includes(stem)
  );
}

/** `doubles?`: W doubles its final consonant before -ed/-ing. */
function doubles(w: string): boolean {
  if (DOUBLE.includes(w)) return true;
  if (NO_DOUBLE.includes(w) || len(w) < 3) return false;
  const cs = chars(w);
  const n = cs.length;
  return (
    isCvcEnd(w) &&
    // one syllable: no other vowel before
    !cs.slice(0, n - 2).some((c) => isVowel(c) || c === "y")
  );
}

const IRREGULAR_PLURAL: [string, string][] = (
  "man men;woman women;child children;foot feet;tooth teeth;ox oxen;mouse mice;sheep sheep;" +
  "fish fish;livestock livestock;deer deer;leaf leaves;wife wives;knife knives;life lives;" +
  "loaf loaves;calf calves;half halves;self selves;wolf wolves;thief thieves;cherub cherubim;" +
  "person persons"
)
  .split(";")
  .map((e) => e.split(" ") as [string, string]);

/** `english-s3`: the third person singular present of W. */
export function englishS3(w: string): string {
  if (w === "be") return "is";
  if (w === "have") return "has";
  if (isConsY(w)) return chop(w, 1) + "ies";
  if (["s", "x", "z", "ch", "sh", "o"].some((e) => w.endsWith(e))) return w + "es";
  return w + "s";
}

function regularEd(w: string): string {
  if (w.endsWith("e")) return w + "d";
  if (isConsY(w)) return chop(w, 1) + "ied";
  if (doubles(w)) return w + lastChar(w) + "ed";
  return w + "ed";
}

/** `english-past` */
export function englishPast(w: string): string {
  const i = IRREGULAR.find(([b]) => b === w);
  return i ? i[1] : regularEd(w);
}

/** `english-pp`: the past participle. */
export function englishPp(w: string): string {
  const i = IRREGULAR.find(([b]) => b === w);
  return i ? i[2] : regularEd(w);
}

/** `english-ing` */
export function englishIng(w: string): string {
  if (w === "be") return "being";
  if (w.endsWith("ie")) return chop(w, 2) + "ying";
  if (w.endsWith("e") && !["ee", "ye", "oe"].some((e) => w.endsWith(e)) && len(w) > 2) {
    return chop(w, 1) + "ing";
  }
  if (doubles(w)) return w + lastChar(w) + "ing";
  return w + "ing";
}

/** `english-plural`: the plural of the last word of the noun phrase W ("fig tree" → "fig trees"). */
export function englishPlural(w: string): string {
  const parts = w.split(" ");
  const lastw = parts[parts.length - 1];
  const lower = stringDowncase(lastw);
  const irregular = IRREGULAR_PLURAL.find(([s]) => s === lower);
  const pl = irregular
    ? irregular[1]
    : isConsY(lower)
      ? chop(lastw, 1) + "ies"
      : ["s", "x", "z", "ch", "sh"].some((e) => lower.endsWith(e))
        ? lastw + "es"
        : lastw + "s";
  return [...parts.slice(0, -1), pl].join(" ");
}
