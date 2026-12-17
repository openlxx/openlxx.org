// The scripted literal layer's analysis of one verse, in Greek order: one
// reading per word (choose-readings, which the database builder uses too),
// the units built from them, fixed phrases, article and pronoun roles,
// indeclinable names' cases, case helpers ("of", "to"), clauses, καί-joined
// verbs, pronoun antecedents, articular infinitives and their subjects,
// genitive absolutes, μή and οὐ questions, oaths. Part of the port of
// scripts/lib/gsb-literal.scm in jamesaorson/ursinia (see ./literal.ts for how
// the port is split); the results must stay identical. Function names are
// the Guile names in camelCase (each doc comment gives the Guile name); the
// rules are described in data/literal/README.md and in the Guile comments
// carried over here.
//
// Guile mutates a vector of units in place (vector-set!); so does this, on
// an array. Scheme's #f is `false`; positions past either end read as
// undefined, which the predicates treat as #f.

import { type F, parseTag, type Tag, tagField, tagsEqualButCase } from "./literal-english.js";
import {
  type Env,
  field,
  formKey,
  isActiveVoice,
  nfc,
  type Reading,
  readingEq,
  senseOf,
} from "./literal-data.js";
import {
  agree,
  CAPITAL_TITLES,
  BLESSING,
  CLAUSE_OPENERS,
  caseOf,
  COLLECTIVES,
  genOf,
  is,
  isCaselessName,
  isCapital,
  isFinite,
  isAppositionTitle,
  isGentilic,
  isInfinitive,
  isInterrogative,
  isLowerCap,
  isMnAmbiguous,
  isNameLike,
  isNeuterPlural,
  isNominal,
  isNumeral,
  isParticiple,
  isPersonNoun,
  isPlace,
  nounGender,
  isPluralName,
  isStrongStop,
  lemma,
  lemmaIn,
  MH_SUBORDINATORS,
  mood,
  noPost,
  numOf,
  numOfStar,
  POSTPOSITIVE,
  prepCase,
  pronounEnglish,
  type Ref,
  SAYING,
  setSense,
  SUBORDINATORS,
  SWEARING,
  T,
  tp,
  type U,
  type Unit,
  u,
  uPlus,
  unitSense,
} from "./literal-units.js";
import { isCharAlphabetic, isCharUpperCase } from "./guile.js";
import type { WordRow } from "./translation.js";

const KAI = ["και", "καὶ", "καί"];
const range = (n: number, start = 0): number[] =>
  Array.from({ length: Math.max(0, n) }, (_, i) => start + i);
const nStr = (n: number | F): string => (n === false ? "#f" : String(n));

/** `word-n` etc. of a Greek table row, as the Guile accessors read them. */
const wordPost = (w: WordRow): string => w.post;

// ---- Choosing one analysis per word ---------------------------------------------

const readingTag = (r: Reading) => parseTag(r.tag);
const readingCase = (r: Reading): string | F => tagField(readingTag(r), "case");

/** `readings-agree?` */
function readingsAgree(a: Reading, b: Reading): boolean {
  const ta = readingTag(a);
  const tb = readingTag(b);
  return (
    ta !== false &&
    tb !== false &&
    tagField(ta, "case") !== false &&
    tagField(ta, "case") === tagField(tb, "case") &&
    tagField(ta, "number") === tagField(tb, "number") &&
    (tagField(tb, "gender") === false || tagField(ta, "gender") === tagField(tb, "gender"))
  );
}

const without = (xs: Reading[], x: Reading): Reading[] => xs.filter((y) => !readingEq(y, x));
const lsetDifference = (xs: Reading[], ys: Reading[]): Reading[] =>
  xs.filter((x) => !ys.some((y) => readingEq(x, y)));

/**
 * `word-readings`: candidate readings of word row W: an override's, ours,
 * the New Testament's, else the table's lemma with no tag.
 */
function wordReadings(env: Env, ref: string, w: WordRow, capSignificant: boolean): Reading[] {
  const o = env.overrides.get(`${ref}#${nStr(w.n)}`);
  const key = formKey(w.text);
  const found = byCapital(
    env,
    env.forms.get(key) ?? env.nt.get(key) ?? [],
    env.nt.get(key) ?? [],
    isCapital(w.text) ? (capSignificant ? "upper" : false) : "lower"
  );
  const base: Reading[] =
    found.length > 0 || w.lemma === ""
      ? withPersonTwin(found, w.text)
      : [{ lemma: w.lemma, tag: false, sense: false, unsure: false }];
  if (o && (o.tag !== undefined || o.lemma !== undefined)) {
    {
      return [
        {
          lemma: o.lemma ?? (base.length > 0 ? base[0].lemma : w.lemma),
          tag: o.tag ?? (base.length > 0 ? base[0].tag : false),
          sense: false,
          unsure: false,
        },
      ];
    }
  }
  return base;
}

/**
 * An imperfect or second aorist active indicative in -ον, -ουν, -ων is
 * first singular and third plural alike (ἔλαβον, ἐποίουν): a reading of
 * one gets the other after it, for person-1s-3p! to decide, when no row
 * lists it (most rows and the New Testament give only the one they met).
 */
function withPersonTwin(rs: readonly Reading[], text: string): Reading[] {
  const bare = text.normalize("NFD").replace(/[\u0300-\u036f]/gu, "");
  return withMoodTwin(rs).flatMap((r) => {
    const m = typeof r.tag === "string" ? /^(V-(I|2A)AI-)(1S|3P)$/.exec(r.tag) : null;
    // (-ων only for a contract imperfect, ἐτίμων: the aorist ἔγνων is 1S alone)
    if (!m || !(bare.endsWith("ον") || (m[2] === "I" && /(ουν|ων)$/u.test(bare)))) return [r];
    const twin: Reading = { ...r, tag: m[1] + (m[3] === "1S" ? "3P" : "1S"), twin: true };
    return rs.some((o) => readingEq(o, twin)) ? [r] : [r, twin];
  });
}

/**
 * A present second plural is indicative and imperative alike (λαλεῖτε,
 * πορεύεσθε): a reading of one gets the other after it, for the rules
 * that decide (after τί, the indicative).
 */
function withMoodTwin(rs: readonly Reading[]): Reading[] {
  return rs.flatMap((r) => {
    const m = typeof r.tag === "string" ? /^(V-P[AMPEDNO])([IM])(-2P)$/.exec(r.tag) : null;
    if (!m) return [r];
    const twin: Reading = { ...r, tag: m[1] + (m[2] === "I" ? "M" : "I") + m[3], twin: true };
    return rs.some((o) => o.lemma === r.lemma && o.tag === twin.tag) ? [r] : [r, twin];
  });
}

const lemmaIsCapital = (lemma: string): boolean => {
  const c = Array.from(lemma).find(isCharAlphabetic);
  return c !== undefined && isCharUpperCase(c);
};

/** LEMMA with its first letter in the other case. */
function caseTwin(lemma: string): string {
  const cs = Array.from(lemma.normalize("NFD"));
  const c = cs[0] ?? "";
  const t = c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase();
  return [t, ...cs.slice(1)].join("").normalize("NFC");
}

/**
 * Form rows ignore case (formKey), so a capital is decided here: a word
 * whose capital is a name's (WANT "upper") or a lowercase word (WANT
 * "lower") takes the readings whose lemma's case matches; failing those,
 * a reading's lemma in the other case where the concordance has it
 * (λιβάνου λίβανος frankincense gives Λιβάνου Λίβανος), then the New
 * Testament's readings in that case; failing all, ROWS as they are. A
 * capital that only opens a sentence or speech (WANT false) decides
 * nothing.
 */
function byCapital(
  env: Env,
  rows: readonly Reading[],
  nt: readonly Reading[],
  want: "upper" | "lower" | F
): Reading[] {
  if (want === false) return [...rows];
  const fits = (r: Reading): boolean => lemmaIsCapital(r.lemma) === (want === "upper");
  if (rows.every(fits)) return [...rows];
  // a capital makes a name, a noun in the concordance: never a capital
  // particle, nor the New Testament's letter Ὦ
  const usable = (r: Reading): boolean =>
    want === "lower" ||
    (typeof r.tag === "string" && r.tag.startsWith("N-") && env.senses.has(r.lemma));
  const same = rows.filter((r) => fits(r) && usable(r));
  const twins = rows
    .filter((r) => !fits(r))
    .map((r) => ({ ...r, lemma: caseTwin(r.lemma) }))
    .filter((r) => env.senses.has(r.lemma) && usable(r));
  const ntSame = nt.filter((r) => fits(r) && usable(r) && env.senses.has(r.lemma));
  const first = same.length > 0 ? same : twins.length > 0 ? twins : ntSame.length > 0 ? ntSame : [];
  return [...first, ...lsetDifference([...rows], first)];
}

/**
 * `accusative-first`: neuter nominative and accusative look alike: a neuter
 * nominative reading goes after its accusative twin; the subject rules
 * decide when it is the subject.
 */
function accusativeFirst(readings: Reading[]): Reading[] {
  const twin = (n: Reading, a: Reading): boolean => {
    const tn = readingTag(n);
    const ta = readingTag(a);
    return (
      tn !== false &&
      ta !== false &&
      n.lemma === a.lemma &&
      tagField(tn, "case") === "N" &&
      tagField(tn, "gender") === "N" &&
      tagField(ta, "case") === "A" &&
      tagsEqualButCase(tn, ta)
    );
  };
  const late = readings.filter((r) => readings.some((o) => twin(r, o)));
  return [...lsetDifference(readings, late), ...late];
}

const DE_GAR = ["δε", "δὲ", "δέ", "γαρ", "γάρ", "μεν", "μέν", "οὖν", "ουν"];
const OU_KEYS = ["ου", "οὐ", "ουκ", "οὐκ", "ουχ", "οὐχ"];

/**
 * `choose-readings`: one reading per word (false for a word with none): the
 * first candidate, preferring the case a preceding preposition governs, an
 * article/next-word pair that agrees, an adjective agreeing with its noun, a
 * subjunctive after ἵνα, ἐάν, μή ..., and deciding first singular or third
 * plural (person-1s-3p!).
 */
export function chooseReadings(env: Env, ref: string, words: WordRow[]): (Reading | F)[] {
  // a capital after a word with no punctuation is a name's, not a sentence's
  const cands = words.map((w, i) =>
    accusativeFirst(wordReadings(env, ref, w, i > 0 && words[i - 1].post === ""))
  );
  const n = cands.length;
  // Preposition case: applies to the words of the following noun phrase.
  {
    let gov: string | F = false;
    for (let i = 0; i < n; i++) {
      const cs = cands[i];
      const c0 = cs.length > 0 ? cs[0] : false;
      const pref = gov !== false ? cs.filter((r) => readingCase(r) === gov) : [];
      if (pref.length > 0) cands[i] = [...pref, ...lsetDifference(cs, pref)];
      const p = c0 ? tagField(readingTag(c0), "pos") : false;
      const pc = c0 ? prepCase(c0.lemma) : false;
      // (past a relative of that case too: ἀφ’ ἧς ἡμέρας "from which day", #224)
      gov =
        pc !== false
          ? pc
          : p === "T" ||
              p === "A" ||
              (p === "R" &&
                gov !== false &&
                readingCase(cands[i][0]) === gov &&
                i + 1 < n &&
                cands[i + 1].length > 0 &&
                tagField(readingTag(cands[i + 1][0]), "pos") === "N")
            ? gov
            : false;
    }
  }
  const posOf = (cs: Reading[]): string | F =>
    cs.length > 0 ? tagField(readingTag(cs[0]), "pos") : false;
  const agreeWith = (i: number, fixed: Reading): boolean => {
    // Put word I's first reading agreeing with reading FIXED in front.
    const x = cands[i].find((r) => readingsAgree(fixed, r));
    if (!x) return false;
    cands[i] = [x, ...without(cands[i], x)];
    return true;
  };
  // Article + next word, both chosen to agree (τὸ φῶς).
  for (let i = 0; i < n - 1; i++) {
    let j = i + 1;
    // past δέ, γάρ: τῷ δὲ τρισκαιδεκάτῳ ἔτει; past an indeclinable numeral
    // to its noun: αἱ ἑπτὰ βόες
    while (
      j + 1 < n &&
      (DE_GAR.includes(formKey(words[j].text)) ||
        (cands[j].length > 0 &&
          cands[j].every((r) => typeof r.tag === "string" && r.tag.endsWith("-NUI"))))
    ) {
      j++;
    }
    const a = cands[i];
    const b = cands[j];
    if (a.length > 0 && b.length > 0 && posOf(a) === "T") {
      const prev = i > 0 && cands[i - 1].length > 0 ? cands[i - 1][0] : false;
      const pairOf = (x: Reading): [Reading, Reading] | F => {
        const y = b.find((y) => readingsAgree(x, y));
        return y ? [x, y] : false;
      };
      const firstPair = (xs: Reading[]): [Reading, Reading] | F => {
        for (const x of xs) {
          const p = pairOf(x);
          if (p) return p;
        }
        return false;
      };
      // τῷ ἔτει τῷ τετάρτῳ: an attributive article and its adjective agree
      // with the noun before them when they can (not when a noun follows:
      // τοῦ μηνὸς τοῦ δευτέρου ἔτους)
      const nounFollows = (): boolean => {
        if (!(j + 1 < n && posOf(cands[j + 1]) === "N")) return false;
        const nn = cands[j + 1][0];
        return (
          typeof nn.tag === "string" &&
          !nn.tag.endsWith("-PRI") &&
          !nn.tag.endsWith("-OI") &&
          b.some((y) => readingsAgree(y, nn))
        );
      };
      const pair =
        (prev !== false &&
          posOf(cands[i - 1]) === "N" &&
          !nounFollows() &&
          firstPair(a.filter((x) => readingsAgree(prev, x)))) ||
        firstPair(a);
      if (pair) {
        cands[i] = [pair[0], ...without(a, pair[0])];
        cands[j] = [pair[1], ...without(b, pair[1])];
      } else if (prev) {
        // An attributive article before a preposition or adverb agrees
        // with the noun before it: τοῦ ὕδατος τοῦ ἐπάνω.
        const x = a.find((x) => readingsAgree(prev, x));
        if (x) cands[i] = [x, ...without(a, x)];
      }
    }
  }
  // τοῦ τῶν Περσῶν αἵματος, τῷ τῆς κακοηθείας ψευδεῖ παραλογισμῷ, (παντὶ) τῷ
  // τούτων ἔθνει: an article that agrees with no word right after it, before
  // a genitive phrase, takes the gender of its noun after that phrase
  // (neuter, not masculine; #224). The phrase: genitive words (the first
  // may be an article), then adjectives; the noun is the first after the
  // phrase's first word that the article can agree with and that word
  // cannot (a genitive article's noun is genitive too).
  for (let i = 0; i < n - 2; i++) {
    const a = cands[i];
    if (!(a.length > 0 && posOf(a) === "T" && cands[i + 1].length > 0)) continue;
    const inner = cands[i + 1][0];
    if (readingsAgree(a[0], inner)) continue;
    const joined = (k: number): boolean =>
      k < n && cands[k].length > 0 && wordPost(words[k - 1]) === "";
    // (or an adjective with no noun after it: τοῖς ἑαυτῶν νομίμοις "the lawful
    // [things] of themselves")
    const head = (k: number): boolean =>
      (posOf(cands[k]) === "N" ||
        (posOf(cands[k]) === "A" && !(joined(k + 1) && posOf(cands[k + 1]) === "N"))) &&
      !readingsAgree(inner, cands[k][0]) &&
      a.some((r) => readingsAgree(r, cands[k][0]));
    let k = i + 1;
    while (
      k < i + 6 &&
      joined(k) &&
      !(k > i + 1 && head(k)) &&
      (readingCase(cands[k][0]) === "G" ||
        (k > i + 1 && posOf(cands[k]) === "A") ||
        // (genitives joined by καί: τοῖς Περσῶν καὶ Μήδων ἐνδόξοις)
        (k > i + 1 &&
          cands[k][0].lemma === "καί" &&
          joined(k + 1) &&
          readingCase(cands[k + 1][0]) === "G"))
    )
      k++;
    if (k === i + 1 || !joined(k) || !head(k) || readingsAgree(a[0], cands[k][0])) continue;
    // (an adjective's gender is the article's where it has that reading:
    // τοῖς Περσῶν καὶ Μήδων ἐνδόξοις stays masculine; a noun's is its own)
    if (!(posOf(cands[k]) === "A" && agreeWith(k, a[0]))) agreeWith(i, cands[k][0]);
  }
  // τοῖς ὑπὸ Ἁμὰν Ἁμαδάθου ἀποσταλεῖσι γράμμασιν: an article before a
  // preposition takes the gender of a participle + noun of its case and
  // number after the phrase, when it can (neuter, not masculine; #224)
  for (let i = 0; i < n - 3; i++) {
    const a = cands[i];
    if (!(a.length > 0 && posOf(a) === "T" && posOf(cands[i + 1]) === "PREP")) continue;
    if (wordPost(words[i]) !== "") continue;
    const ac = readingCase(a[0]);
    const an = tagField(readingTag(a[0]), "number");
    const like = (r: Reading, pos: string, mood: string | F): boolean =>
      tagField(readingTag(r), "pos") === pos &&
      (mood === false || tagField(readingTag(r), "mood") === mood) &&
      readingCase(r) === ac &&
      tagField(readingTag(r), "number") === an;
    for (let k = i + 3; k < Math.min(n, i + 9); k++) {
      if (wordPost(words[k - 1]) !== "" || cands[k].length === 0) break;
      if (isFiniteReading(cands[k][0])) break;
      const [pr, r] = [cands[k - 1][0], cands[k][0]];
      if (!(pr && like(pr, "V", "P") && like(r, "N", false))) continue;
      if (readingsAgree(pr, r) && !readingsAgree(a[0], r)) agreeWith(i, r);
      break;
    }
  }
  // ἃ οὐ γέγονεν "which have not come to be": a neuter relative right before
  // its verb (past οὐ, μή, ἄν), εἰμί, γίνομαι or a passive, which take no
  // object, is its nominative subject, not the accusative twin (#224); not
  // where a nominative follows the verb (ὃ εὐφρανθήσεται ὁ ἄνθρωπος)
  for (let i = 0; i < n - 1; i++) {
    const cs = cands[i];
    if (!(cs.length > 0 && posOf(cs) === "R" && readingCase(cs[0]) === "A")) continue;
    const nom = cs.find((r) => readingCase(r) === "N" && tagField(readingTag(r), "gender") === "N");
    if (!nom || tagField(readingTag(cs[0]), "gender") !== "N") continue;
    let k = i + 1;
    while (k < n - 1 && [...OU_KEYS, "μη", "μή", "αν", "ἄν", "ἂν"].includes(formKey(words[k].text)))
      k++;
    if (range(k - i, i).some((m) => wordPost(words[m]) !== "") || cands[k].length === 0) continue;
    const v = cands[k][0];
    const vt = readingTag(v);
    if (
      tagField(vt, "pos") === "V" &&
      ["I", "S", "O"].includes(tagField(vt, "mood") as string) &&
      (["εἰμί", "γίνομαι"].includes(v.lemma as string) || tagField(vt, "voice") === "P") &&
      !(
        wordPost(words[k]) === "" &&
        k + 1 < n &&
        cands[k + 1].length > 0 &&
        readingCase(cands[k + 1][0]) === "N" &&
        // (a periphrastic participle is no subject: ἃ ἦν ἐπιβεβηκότα)
        tagField(readingTag(cands[k + 1][0]), "pos") !== "V"
      )
    )
      cands[i] = [nom, ...without(cs, nom)];
  }
  // Then a word before an article agrees with it (πάντων τῶν), and a word
  // after an adjective or noun agrees with that (χόρτον χλωρόν).
  for (let i = 0; i < n - 1; i++) {
    const a = cands[i];
    const b = cands[i + 1];
    if (!(a.length > 0 && b.length > 0)) continue;
    const pa = posOf(a);
    const pb = posOf(b);
    if (
      pb === "T" &&
      (pa === "A" || pa === "D") &&
      // not an articular adjective: μηνὶ τῷ πρώτῳ τῷ δευτέρῳ ἔτει
      !(i > 0 && posOf(cands[i - 1]) === "T") &&
      // nor one agreeing with its noun before: ἐν ἔτει δευτέρῳ τῷ Ἰωσαφάτ
      !(
        i > 0 &&
        posOf(cands[i - 1]) === "N" &&
        a[0].lemma !== "πᾶς" &&
        readingsAgree(cands[i - 1][0], a[0])
      )
    )
      agreeWith(i, b[0]);
    // adjective + noun: the adjective follows the noun if it can
    else if ((pa === "A" || pa === "D") && pb === "N") {
      if (!agreeWith(i, b[0])) agreeWith(i + 1, a[0]);
    }
    // (noun to noun only in the genitive, τῆς νεφέλης ἡμέρας "of the
    // cloud of day"; not κάρπωμα θυσίας, a genitive after an accusative)
    else if (
      (pa === "A" || pa === "D" || pa === "N") &&
      (pb === "A" || pb === "D" || pb === "N" || pb === "V") &&
      !(pa === "N" && pb === "N" && readingCase(a[0]) !== "G")
    ) {
      agreeWith(i + 1, a[0]);
    }
  }
  // δίκαιον πᾶν ἔθνος, λοιπὸν πᾶν αἷμα: an adjective before πᾶς + its noun
  // agrees with them (neuter, not masculine; #224)
  for (let i = 0; i < n - 2; i++) {
    const [a, b, c] = [cands[i], cands[i + 1], cands[i + 2]];
    if (
      a.length > 0 &&
      b.length > 0 &&
      c.length > 0 &&
      posOf(a) === "A" &&
      b[0].lemma === "πᾶς" &&
      posOf(c) === "N" &&
      wordPost(words[i]) === "" &&
      wordPost(words[i + 1]) === "" &&
      readingsAgree(b[0], c[0]) &&
      !readingsAgree(a[0], b[0])
    )
      agreeWith(i, b[0]);
  }
  // οὐ πορεύεσθε "you do not go": after οὐ a form that may be imperative or
  // indicative is the indicative (οὐ never negates a command)
  for (let i = 1; i < n; i++) {
    if (!OU_KEYS.includes(formKey(words[i - 1].text))) continue;
    const cs = cands[i];
    const ind = cs.filter((r) => tagField(readingTag(r), "mood") === "I");
    if (ind.length > 0 && cs.length > 0 && tagField(readingTag(cs[0]), "mood") === "M") {
      cands[i] = [...ind, ...lsetDifference(cs, ind)];
    }
  }
  // τοῖς ἐκλεκτοῖς μνημείοις, τῷ ἑνὶ κλίτει: the adjective now agrees with
  // its noun, so the article before it follows (neuter, not masculine)
  // (also past δέ, γάρ: τῷ δὲ τρισκαιδεκάτῳ ἔτει)
  for (let i = 0; i < n - 2; i++) {
    const j = i + 3 < n && DE_GAR.includes(formKey(words[i + 1].text)) ? i + 2 : i + 1;
    const [a, b, c] = [cands[i], cands[j], cands[j + 1]];
    if (
      a.length > 0 &&
      b.length > 0 &&
      c.length > 0 &&
      posOf(a) === "T" &&
      posOf(b) === "A" &&
      posOf(c) === "N" &&
      readingsAgree(b[0], c[0]) &&
      !readingsAgree(a[0], b[0])
    ) {
      agreeWith(i, b[0]);
    }
  }
  // ὅ τε: the article accented before the enclitic, not the relative.
  for (let i = 0; i < n - 1; i++) {
    if (formKey(words[i + 1].text) !== "τε") continue;
    const t = cands[i].find((r) => r.lemma === "ὁ");
    if (t) cands[i] = [t, ...without(cands[i], t)];
  }
  // After ἵνα, ἐάν, μή ... (to the next punctuation) a subjunctive reading
  // wins: φάγῃ is future "you will eat", but μή ... φάγῃ "he eat".
  {
    let subj = false;
    for (let i = 0; i < n; i++) {
      const cs = cands[i];
      const s = cs.filter((r) => tagField(readingTag(r), "mood") === "S");
      if (subj && s.length > 0) cands[i] = [...s, ...lsetDifference(cs, s)];
      // (not Ἵνα τί "why", a question)
      const why = i + 1 < n && cands[i + 1].length > 0 && cands[i + 1][0].lemma === "τίς";
      subj =
        wordPost(words[i]) === "" &&
        (subj ||
          (cs.length > 0 &&
            !why &&
            ["ἵνα", "ἐάν", "ἄν", "ὅταν", "μή", "ὅπως"].includes(cs[0].lemma as string)));
    }
  }
  // After the interrogative τί a verb asks: the indicative, not an
  // imperative (Ἵνα τί λαλεῖτε "Why do you speak").
  for (let i = 1; i < n; i++) {
    const prev = cands[i - 1];
    if (!(
      prev.length > 0 &&
      prev[0].lemma === "τίς" &&
      tagField(readingTag(prev[0]), "pos") === "I"
    ))
      continue;
    const cs = cands[i];
    if (!(cs.length > 0 && tagField(readingTag(cs[0]), "mood") === "M")) continue;
    const ind = cs.filter((r) => tagField(readingTag(r), "mood") === "I");
    if (ind.length > 0) cands[i] = [...ind, ...lsetDifference(cs, ind)];
  }
  finiteHomographs(words, cands);
  personOneS3P(words, cands);
  return cands.map((cs) => (cs.length > 0 ? cs[0] : false));
}

/**
 * A noun or participle spelled like a finite verb (ταπεινώσει, αἰνέσει,
 * ἐκδικήσει): right after a negation it is the verb (οὐ ταπεινώσει).
 */
function finiteHomographs(words: WordRow[], cands: Reading[][]): void {
  for (let i = 1; i < cands.length; i++) {
    const cs = cands[i];
    if (cs.length === 0 || isFiniteReading(cs[0]) || !cs.some(isFiniteReading)) continue;
    const t0 = readingTag(cs[0]);
    if (!(tagField(t0, "pos") === "N" || tagField(t0, "mood") === "P")) continue;
    const k = formKey(words[i - 1].text);
    if (!(OU_KEYS.includes(k) || ["μη", "μή", "μὴ"].includes(k))) continue;
    const fin = cs.filter(isFiniteReading);
    cands[i] = [...fin, ...lsetDifference(cs, fin)];
  }
}

function readingPersonNumber(r: Reading): [string | F, string | F] | F {
  const t = readingTag(r);
  return t && tagField(t, "pos") === "V" ? [tagField(t, "person"), tagField(t, "number")] : false;
}
const pnIs = (r: Reading, p: string, nn: string): boolean => {
  const pn = readingPersonNumber(r);
  return pn !== false && pn[0] === p && pn[1] === nn;
};

function isFiniteReading(r: Reading): boolean {
  const t = readingTag(r);
  const m = tagField(t, "mood");
  return !!t && tagField(t, "pos") === "V" && (m === "I" || m === "S" || m === "O" || m === "M");
}

/**
 * `person-1s-3p!`: ἔλαβον, ἴδον, ἦλθον, ἔφαγον: one spelling for the first
 * singular and the third plural. Inside its sentence (and its side of a
 * speech opening), ἐγώ decides 1S; a nominative plural (not a
 * preposition's), or a verb before it joined by καί, decides by its person
 * and number. With no cue the first reading stays and the word is marked
 * (person-unsure) for `check`: never a silent guess.
 */
function personOneS3P(words: WordRow[], cands: Reading[][]): void {
  const n = cands.length;
  const ws = words;
  const firstReading = (i: number): Reading | F => (cands[i].length > 0 ? cands[i][0] : false);
  const key = (i: number): string => formKey(ws[i].text);
  const speechStart = (i: number): boolean => {
    // a capital on a common word after the first: Swete's speech opening
    if (!(i > 0)) return false;
    const r = firstReading(i);
    return r !== false && isLowerCap(ws[i].text, r.lemma);
  };
  const amb = (k: number): boolean =>
    cands[k].some((r) => pnIs(r, "1", "S")) && cands[k].some((r) => pnIs(r, "3", "P"));
  for (let i = 0; i < n; i++) {
    const cs = cands[i];
    const s1 = cs.find((r) => pnIs(r, "1", "S"));
    const p3 = cs.find((r) => pnIs(r, "3", "P"));
    if (!(s1 && p3 && s1.lemma === p3.lemma)) continue;
    let start = i;
    while (start > 0 && !isStrongStop(ws[start - 1].post) && !speechStart(start)) start--;
    let end0 = i + 1;
    while (end0 < n && !isStrongStop(ws[end0 - 1].post) && !speechStart(end0)) end0++;
    // (forward only to the next finite verb or καί: ἴδον ... καὶ ὥσπερ
    // ἑπτὰ στάχυες ἀνέβαινον is another clause)
    let end = i + 1;
    while (
      end < end0 &&
      !KAI.includes(key(end)) &&
      !(() => {
        const r = firstReading(end);
        return r !== false && isFiniteReading(r);
      })()
    ) {
      end++;
    }
    const region = range(end - start, start).filter((k) => k !== i);
    const ego = region.some((k) => ["ἐγω", "ἐγώ", "κἀγω", "κἀγώ"].includes(key(k)));
    const pluralNom = region.some((k) => {
      const r = firstReading(k);
      const p = k > 0 ? firstReading(k - 1) : false;
      if (r === false) return false;
      const t = readingTag(r);
      return (
        t !== false &&
        tagField(t, "case") === "N" &&
        tagField(t, "number") === "P" &&
        tagField(t, "gender") !== "N" &&
        tagField(t, "pos") !== "P" && // (ἡμεῖς is 1P)
        !(p !== false && prepCase(p.lemma) !== false)
      );
    });
    // καὶ ἔλαβον after a verb of the sentence: its person/number
    let joined: [string | F, string | F] | F = false;
    // (past a negation: ἐζήτησα αὐτόν, καὶ οὐχ εὗρον αὐτόν)
    const kai = i > 1 && OU_KEYS.includes(key(i - 1)) ? i - 2 : i - 1;
    if (kai >= 0 && KAI.includes(key(kai))) {
      for (let k = kai - 1; ; k--) {
        if (!(k >= start)) {
          joined = false;
          break;
        }
        const r = firstReading(k);
        const pn = r !== false && isFiniteReading(r) ? readingPersonNumber(r) : false;
        if (pn === false) continue;
        // (not a verb inside a subordinate clause: ἡνίκα ἐνεκίσσων τὰ
        // πρόβατα, καὶ ἴδον "I saw")
        let sub = false;
        for (let m = k - 1; m >= start && !KAI.includes(key(m)); m--) {
          const rm = firstReading(m);
          if (
            rm !== false &&
            (CLAUSE_OPENERS.includes(rm.lemma as string) ||
              SUBORDINATORS.includes(rm.lemma as string) ||
              tagField(readingTag(rm), "pos") === "R")
          ) {
            sub = true;
            break;
          }
        }
        joined = sub ? false : pn;
        break;
      }
    }
    const pnIn = (ks: number[], pred: (t: ReturnType<typeof parseTag>) => boolean): boolean =>
      ks.some((k) => {
        const r = firstReading(k);
        return r !== false && pred(readingTag(r));
      });
    // ἔλαβον Ἀβρὰμ καὶ Ναχώρ: two names joined by καί after it;
    // ἑαυτοῖς: a third plural reflexive
    const namesJoined =
      i + 3 < n &&
      (() => {
        const a = firstReading(i + 1);
        const c = firstReading(i + 3);
        return (
          a !== false &&
          c !== false &&
          a.tag === "N-PRI" &&
          c.tag === "N-PRI" &&
          KAI.includes(key(i + 2))
        );
      })();
    const refl3p = pnIn(
      region,
      (t) =>
        t !== false &&
        tagField(t, "pos") === "F" &&
        tagField(t, "person") === "3" &&
        tagField(t, "number") === "P"
    );
    // narrative: no first or second person word anywhere in the verse and no
    // speech opening in it (inside speech "I" and "they" are both common:
    // undecided)
    const narrative =
      !range(n).some(speechStart) &&
      !pnIn(
        range(n).filter((k) => !(k === i || amb(k))),
        (t) => {
          const p = tagField(t, "person");
          return t !== false && (p === "1" || p === "2") && tagField(t, "pos") !== "S";
        }
      );
    // asyndeton: the finite verb before it in the sentence is first
    // singular, with no καί, subordinator or relative between (ἔπλασα
    // αὐτήν, συνήγαγον αὐτήν "I gathered")
    const asyndeton1s = (() => {
      for (let k = i - 1; k >= start; k--) {
        const r = firstReading(k);
        if (r === false) continue;
        if (
          KAI.includes(key(k)) ||
          CLAUSE_OPENERS.includes(r.lemma) ||
          SUBORDINATORS.includes(r.lemma) ||
          tagField(readingTag(r), "pos") === "R"
        )
          return false;
        if (isFiniteReading(r)) return !amb(k) && pnIs(r, "1", "S");
      }
      return false;
    })();
    // ἐπολέμουν με: a first singular would take the reflexive, so third plural
    const objMe = i + 1 < n && ["με", "μοι", "μου", "μέ", "μοί", "μού"].includes(key(i + 1));
    const choice = objMe
      ? p3
      : ego
        ? s1
        : pluralNom || namesJoined || refl3p
          ? p3
          : joined !== false && joined[0] === "1" && joined[1] === "S"
            ? s1
            : joined !== false && joined[0] === "3" && joined[1] === "P"
              ? p3
              : asyndeton1s
                ? s1
                : false;
    // With no cue: in a verse with no first or second person word
    // (narrative, unless the speech began in an earlier verse) the third
    // plural, else the first form row; both marked for check.
    // (a twin the generator made is no evidence of doubt: with no cue the
    // listed reading stays, unmarked, as before the twin)
    cands[i] = choice
      ? [choice, ...without(cs, choice)]
      : cs.some((r) => r.twin === true)
        ? cs
        : narrative
          ? [{ ...p3, unsure: true }, ...without(cs, p3)]
          : [{ ...cs[0], unsure: true }, ...cs.slice(1)];
  }
}

// ---- Units --------------------------------------------------------------------

/** `override`: word REF#N's override field KEY, or false. */
function override(
  env: Env,
  ref: string,
  n: number | F,
  key: "sense" | "english" | "before" | "after" | "subject" | "helper" | "tag"
): string | F {
  return env.overrides.get(`${ref}#${nStr(n)}`)?.[key] ?? false;
}

/** `base-units`: one unit per word of the verse, with its chosen reading. */
/** Lemmas with a feminine adjective form among the form rows (ἀγαθός, not πένης). */
const feminineMemo = new WeakMap<Env, ReadonlySet<string>>();
function feminineAdjectives(env: Env): ReadonlySet<string> {
  const m = feminineMemo.get(env);
  if (m) return m;
  const set = new Set<string>();
  for (const rs of [...env.forms.values(), ...env.nt.values()])
    for (const r of rs)
      if (typeof r.tag === "string" && /^(A-[NGDAV][SPD]F|S-\d[SP][NGDAV][SPD]F)$/.test(r.tag))
        set.add(nfc(r.lemma));
  feminineMemo.set(env, set);
  return set;
}

function baseUnits(env: Env, ref: string, words: WordRow[]): Unit[] {
  const readings = chooseReadings(env, ref, words);
  return words.map((w, i) => {
    const r = readings[i];
    const n = w.n;
    const oSense = override(env, ref, n, "sense");
    const lem = r ? nfc(r.lemma) : w.lemma;
    const tag = r ? r.tag : false;
    const sense = oSense !== false ? oSense : r ? r.sense : false;
    const ptag = parseTag(tag);
    return {
      n,
      refs: [{ kind: "word", n, sense, lemma: lem }],
      sense,
      lemma: lem,
      tag,
      tp: ptag,
      "table-lemma": w.lemma,
      greek: w.text,
      // (the lower keraia ͵ marks thousands in a numeral: no English)
      pre: w.pre.replaceAll("͵", ""),
      post: w.post,
      cap: isCapital(w.text),
      idx: i,
      helper: "",
      "case-fixed": override(env, ref, n, "tag") !== false,
      "helper-set": override(env, ref, n, "helper"),
      // (a genitive plural adjective of three endings, ἀγαθῶν, πονηρῶν, is
      // one form for every gender: agree ignores its tag's gender)
      // (an adjective of two endings, κρίθινος: its masculine form serves a
      // feminine noun, ἐνκρυφίαν κρίθινον)
      "no-fem": tagField(ptag, "pos") === "A" && !feminineAdjectives(env).has(lem),
      // (so a middle or passive participle's -μένων: τῶν ἐτῶν τῶν ἐρχομένων)
      "gp-any":
        tagField(ptag, "case") === "G" &&
        tagField(ptag, "number") === "P" &&
        ((tagField(ptag, "pos") === "A" &&
          !["πᾶς", "ἅπας"].includes(lem) &&
          feminineAdjectives(env).has(lem)) ||
          (tagField(ptag, "pos") === "V" && nfc(w.text).endsWith("μένων"))),
      // A capital on a common word (not a name, not Κύριος) opens direct
      // speech in Swete: "said, Let".
      "lower-cap": isLowerCap(w.text, lem),
      "person-unsure": r ? r.unsure : false,
      // also a capital vocative (εἶπεν Κύριε): its capital is the speech's;
      // but Swete capitalizes Κύριε for itself, so it does not open speech
      // after an interjection or particle (ὦ Κύριε, Ὦ δὴ Κύριε), a verb not
      // of saying (Ὁ ὢν Κύριε), or a possessive after a vocative (κύριέ μου
      // Κύριε)
      speech:
        i > 0 &&
        (isLowerCap(w.text, lem) ||
          (isCapital(w.text) &&
            tagField(ptag, "case") === "V" &&
            words[i - 1].post === "" &&
            (lem !== "κύριος" ||
              (() => {
                const pr = readings[i - 1];
                const pr2 = readings[i - 2];
                const t = (pr && pr.tag) || "";
                return !(
                  /^(INJ|PRT)/.test(t) ||
                  (t.startsWith("V") && ![...SAYING, "εἶπον"].includes(nfc(pr ? pr.lemma : ""))) ||
                  (t.startsWith("P") && /^N-V/.test((pr2 && pr2.tag) || ""))
                );
              })()))),
      english: override(env, ref, n, "english"),
      before: override(env, ref, n, "before"),
      after: override(env, ref, n, "after"),
      subject: override(env, ref, n, "subject"),
    };
  });
}

// Fixed phrases: {lemmas: ["ἀνά", "μέσος"], senses: [meson, between],
//                 english: "between", tag: "PREP" (optional), why: "..."}

/** A phrase as matched: a possessive's sense may be false. */
interface Match {
  lemmas: readonly string[];
  senses: readonly (string | F)[];
  english: string;
  tag?: string;
}

/** `collapse-phrases`: each run of units matching a phrase's lemmas becomes one unit. */
function collapsePhrases(env: Env, units: Unit[]): Unit[] {
  const acc: Unit[] = [];
  let us = units;
  while (us.length > 0) {
    const m0 = env.phrases.find((p) => {
      const ls = p.lemmas;
      return (
        ls.length <= us.length &&
        // Κύριε ὁ θεός: a vocative is not the name phrase
        caseOf(us[0]) !== "V" &&
        ls.every((l, k) => nfc(l) === lemma(us[k])) &&
        // λέγει Κύριος, ὁ θεὸς ὁ παντοκράτωρ: never across punctuation, nor
        // into speech (εἶπα τῷ κυρίῳ Θεός μου εἶ σύ)
        us.slice(0, ls.length - 1).every((x) => !u(x, "post")) &&
        us.slice(1, ls.length).every((x) => !T(u(x, "speech")) || lemmaIn(x, ...CAPITAL_TITLES))
      );
    });
    if (!m0) {
      acc.push(us[0]);
      us = us.slice(1);
      continue;
    }
    const lemmas0 = m0.lemmas;
    const k0 = lemmas0.length;
    // Κύριος ὁ θεὸς ἡμῶν / μου / αὐτῶν: the possessive goes inside the name
    // phrase, "the lord our God" (σου, ὑμῶν have their own phrase)
    const poss =
      lemmas0.length === 3 &&
      lemmas0[0] === "κύριος" &&
      lemmas0[1] === "ὁ" &&
      lemmas0[2] === "θεός" &&
      us.length > k0 &&
      (() => {
        const y = us[k0];
        return is(y, "P") &&
          caseOf(y) === "G" &&
          (lemmaIn(y, "ἐγώ") || (lemmaIn(y, "αὐτός") && numOf(y) === "P")) &&
          noPost(us[k0 - 1])
          ? y
          : false;
      })();
    const m: Match = poss
      ? {
          lemmas: [...lemmas0, lemma(poss) as string],
          senses: [...m0.senses, u(poss, "sense")],
          english: "the lord " + pronounEnglish(uPlus(poss, { role: "possessive" })) + " God",
          ...(m0.tag !== undefined ? { tag: m0.tag } : {}),
        }
      : m0;
    const k = m.lemmas.length;
    const parts = us.slice(0, k);
    // the grammar of the whole is its last noun's (θεός in Κύριος ὁ θεός σου)
    const head = [...parts].reverse().find((x) => is(x, "N")) ?? parts[parts.length - 1];
    const tag = m.tag ?? u(head, "tag");
    const senses = m.senses;
    const headIdx = parts.indexOf(head);
    if (headIdx >= senses.length) throw new RangeError("list-ref: phrase senses too short");
    // ὁ δὲ κύριος ὁ θεός ..., τῷ κυρίῳ Παντοκράτορι: the Greek article before
    // the phrase is its "the"; drop the phrase's own (an article before a
    // name-like phrase, ὁ γὰρ κύριος ὁ θεός, is unrendered and the phrase
    // keeps its "the")
    const prev = [...acc].reverse().find((y) => !lemmaIn(y, ...POSTPOSITIVE));
    const e = m.english;
    const english =
      prev &&
      is(prev, "T") &&
      caseOf(prev) === caseOf(parts[0]) &&
      !isNameLike(env, uPlus(head, { sense: senses[headIdx] }))
        ? e.startsWith("the ")
          ? e.slice(4)
          : e.startsWith("[the] ")
            ? e.slice(6)
            : e
        : // (τῷ κυρίῳ θεῷ ὑμῶν: the unrendered article's "the", not "[the]")
          prev && is(prev, "T") && caseOf(prev) === caseOf(parts[0]) && e.startsWith("[the] ")
          ? "the " + e.slice(6)
          : e;
    acc.push(
      uPlus(parts[0], {
        refs: parts.slice(0, Math.min(parts.length, senses.length)).map((x, j): Ref => ({
          kind: "word",
          n: u(x, "n"),
          sense: senses[j],
          lemma: lemma(x),
        })),
        lemma: lemma(head),
        sense: senses[headIdx],
        tag,
        tp: parseTag(tag),
        post: u(parts[parts.length - 1], "post") as string,
        fixed: english,
        phrase: true,
        "phrase-prep": is(parts[0], "PREP"),
      })
    );
    us = us.slice(k);
  }
  return acc;
}

/**
 * `apposition-case`: the case of article T + person noun N (not a name) in
 * apposition after a name, or false. An anarthrous kin noun T before a name
 * N is one too (ἐπὶ Ῥαμὼθ υἱοῦ Οὐρεία "upon Rhamoth son of Oureia"), with
 * KIN (not after another name: a list, υἱοῦ Μοολεὶ Μοσεὶ υἱοῦ Μερραρεί).
 */
function appositionCase(env: Env, t: U, n: U, kin = true): string | F {
  if (
    kin &&
    t &&
    n &&
    is(t, "N") &&
    lemmaIn(t, "υἱός", "θυγάτηρ") &&
    numOf(t) === "S" &&
    caseOf(t) !== false &&
    noPost(t) &&
    isNameLike(env, n)
  )
    return caseOf(t);
  return t &&
    n &&
    is(t, "T") &&
    caseOf(t) !== false &&
    is(n, "N") &&
    agree(t, n) &&
    (!isNameLike(env, n) || isGentilic(env, n)) &&
    isPersonNoun(env, n)
    ? caseOf(t)
    : false;
}

/**
 * `open-dative?`: whether the punctuation-delimited stretch of V around I
 * has a finite verb whose sense takes a recipient ((dative "to")) and no
 * dative word yet.
 */
function isOpenDative(env: Env, v: Unit[], i: number): boolean {
  const n = v.length;
  let start = i;
  while (start > 0 && noPost(v[start - 1])) start--;
  let end = i;
  while (end < n - 1 && noPost(v[end])) end++;
  end++;
  const ws = range(end - start, start).map((k) => v[k]);
  return (
    ws.some((y) => isFinite(y) && field(unitSense(env, y), "dative") === "to") &&
    !ws.some((y) => caseOf(y) === "D" && (isNominal(y) || T(u(y, "phrase"))))
  );
}

/**
 * `mark-name-speech!`: where Swete's capital opens direct speech though the
 * word is a name, or follows a preposition or article (data/literal/README.md,
 * Clauses).
 */
function markNameSpeech(env: Env, v: Unit[]): void {
  const n = v.length;
  const at = (i: number): U => (i >= 0 && i < n ? v[i] : false);
  const prevIndex = (i: number): number => {
    let k = i - 1;
    while (at(k) && lemmaIn(at(k), ...POSTPOSITIVE)) k--;
    return k;
  };
  const speech = (i: number) => {
    v[i] = uPlus(at(i) as Unit, { speech: true });
  };
  const sayingVerb = (y: U) => !!y && isFinite(y) && lemmaIn(y, ...SAYING);
  for (let i = 1; i < n; i++) {
    const x = at(i) as Unit;
    const p = at(prevIndex(i));
    // καθ’ ὕπνον Ἰακὼβ Ἰακώβ: a name said twice is a call
    if (
      is(x, "N") &&
      caseOf(x) === false &&
      at(i + 1) &&
      lemma(x) === lemma(at(i + 1)) &&
      noPost(x)
    ) {
      v[i] = uPlus(x, { tp: { ...(tp(x) || {}), case: "V" } as Unit["tp"], speech: true });
      const y = at(i + 1) as Unit;
      v[i + 1] = uPlus(y, { tp: { ...(tp(y) || {}), case: "V" } as Unit["tp"] });
    } else if (
      T(u(x, "speech")) &&
      T(u(x, "lower-cap")) &&
      p &&
      ((is(p, "PREP", "T") && noPost(p)) ||
        // σὺ μόνος εἶ Ὕψιστος, Κύριε Παντοκράτωρ: a capital divine title is
        // a name, not speech (but εἶπεν Ἱκανόν "said, Enough")
        (lemmaIn(x, ...CAPITAL_TITLES) &&
          !lemmaIn(p, ...SAYING) &&
          !isStrongStop(u(p, "post") as string)) ||
        // ὕδατος Ἀντιλογίας, θεοῦ μου Ὑψίστου: a capital genitive (noun,
        // adjective, participle) right after its noun, adjective or possessive
        // is the noun's genitive (after a
        // name only an adjective: Σειὼν Ἁγίου Ἰσραήλ, not υἱῶν Ἰσραήλ
        // Ἑσπέρας "Israel, At evening")
        (caseOf(x) === "G" &&
          (is(x, "N", "A") ||
            // (a participle not after a name nor in a stretch with a verb of
            // saying: πρὸς Μωυσῆν Πορευομένου σου opens speech)
            (isParticiple(x) &&
              (() => {
                for (let k = i - 1; at(k) && noPost(at(k)); k--)
                  if (lemmaIn(at(k), ...SAYING)) return false;
                return true;
              })())) &&
          noPost(p) &&
          (is(p, "N", "A") || (is(p, "P") && caseOf(p) === "G")) &&
          !(!is(x, "A") && (isNameLike(env, p) || isCaselessName(p))) &&
          !lemmaIn(p, ...SAYING)))
    ) {
      v[i] = uPlus(x, { speech: false, "keep-cap": true });
    } else if (
      T(u(x, "speech")) ||
      !T(u(x, "cap")) ||
      !is(x, "N") ||
      ["G", "D", "A", "V"].includes(caseOf(x) as string) ||
      // (nor one joined by καί: ταῖς γυναιξίν Ἀδὰ καὶ Σελλά)
      (p && is(p, "PREP", "T")) ||
      (p && lemmaIn(p, "καί"))
    ) {
      // (a preposition's or article's name is no speech)
    } else if (p && isParticiple(p) && lemmaIn(p, "λέγω") && noPost(p)) {
      speech(i);
    } else {
      // back to the verb of saying, inside one punctuation stretch
      let k = i - 1;
      let nom = false;
      let dat = false;
      let onlyObjects = true;
      for (;;) {
        const y = at(k);
        // (nor a name inside speech already open: Ἐγὼ Ἠσαύ)
        if (!y || !noPost(y) || T(u(y, "speech"))) break;
        if (sayingVerb(y)) {
          const beforeX = at(i - 1);
          const frame = at(k - 1);
          if (
            // τάδε λέγει Κύριος ὁ θεός Τύρος, Οὕτως εἶπεν Κύριος Σειών: after
            // the frame and its subject the capital name opens the speech
            nom &&
            !dat &&
            // (declined: a caseless name may be the genitive, ὁ θεὸς Ἰσραήλ)
            caseOf(x) === "N" &&
            !lemmaIn(x, "κύριος") &&
            frame &&
            noPost(frame) &&
            lemmaIn(frame, "ὅδε", "οὕτω") &&
            range(i - k - 1, k + 1).every((m) => caseOf(at(m)) === "N" || is(at(m), "T"))
          ) {
            speech(i);
          } else if (
            nom &&
            dat &&
            // οἱ κατοικοῦντες Ἰερουσαλήμ, ἐν τῷ ἑστάναι Ἰεροβοάμ: a participle's
            // object, an infinitive's subject
            !(beforeX && (isParticiple(beforeX) || isInfinitive(beforeX))) &&
            !(beforeX && lemmaIn(beforeX, "πᾶς") && caseOf(beforeX) !== false) && // παντὶ Ἰσραήλ
            !(
              beforeX &&
              is(beforeX, "N") &&
              caseOf(beforeX) !== false &&
              !(caseOf(beforeX) === "G" && lemmaIn(beforeX, "κύριος", "θεός")) &&
              !isNameLike(env, beforeX)
            )
          ) {
            speech(i);
          } else if (
            onlyObjects &&
            dat &&
            caseOf(x) === "N" &&
            // resumed by αὐτός + finite verb after a comma, a relative between
            (() => {
              let m = i + 1;
              let comma = false;
              let rel = false;
              for (;;) {
                const z = at(m);
                if (!z) return false;
                if (isStrongStop(u(at(m - 1), "post") as string)) return false;
                if (comma && rel && lemmaIn(z, "αὐτός") && caseOf(z) === "N" && isFinite(at(m + 1)))
                  return true;
                comma = comma || (u(at(m - 1), "post") as string).includes(",");
                rel = rel || is(z, "R");
                m++;
              }
            })()
          ) {
            speech(i);
          }
          break;
        }
        if (isFinite(y)) break;
        // (a caseless name counts: εἶπεν δὲ Ἀβραὰμ πρὸς τὸν θεόν Ἰσμαήλ)
        nom =
          nom || (caseOf(y) === "N" && (isNominal(y) || T(u(y, "phrase")))) || isCaselessName(y);
        dat = dat || caseOf(y) === "D" || lemmaIn(y, "πρός");
        onlyObjects = onlyObjects && is(y, "P") && caseOf(y) !== "N";
        k--;
      }
    }
  }
  // ἐρεῖς πρὸς αὐτούς Κύριος ὁ θεός ..., εἶπεν ὁ λαὸς πρὸς Ἰησοῦν Κυρίῳ
  // λατρεύσομεν: Swete's capital on κύριος cannot show speech, but κύριος
  // right after a verb of saying and its addressee opens it when it cannot be
  // that verb's subject (not a nominative, or the verb not third singular)
  for (let i = 2; i < n; i++) {
    const x = at(i) as Unit;
    const c = caseOf(x);
    if (
      refLemma(x) !== "κύριος" ||
      !T(u(x, "cap")) ||
      T(u(x, "speech")) ||
      c === "G" ||
      c === "V" ||
      c === false ||
      // (the addressee itself: πρὸς Κύριον; an infinitive's object)
      !is(at(i - 1), "N", "P") ||
      !noPost(at(i - 1))
    )
      continue;
    let dat = false;
    for (let k = i - 1; ; k--) {
      const y = at(k);
      if (!y || !noPost(y) || T(u(y, "speech"))) break;
      if (sayingVerb(y)) {
        if (c === "N" ? tagField(tp(y), "person") !== "3" || numOf(y) !== "S" : dat) speech(i);
        break;
      }
      if (isFinite(y)) break;
      // (a dative after another preposition is no addressee: ἐπὶ τῷ ὀνόματι)
      if (is(y, "PREP") && !lemmaIn(y, "πρός")) dat = false;
      else dat = dat || caseOf(y) === "D" || lemmaIn(y, "πρός");
    }
  }
}

const withCase = (x: Unit, c: string): Unit =>
  uPlus(x, { tp: { ...(tp(x) || {}), case: c } as Unit["tp"] });
const pickCng = (t: Unit["tp"]) => {
  const o: Record<string, string> = {};
  if (t)
    for (const k of ["case", "number", "gender"] as const)
      if (t[k] !== undefined) o[k] = t[k] as string;
  return o;
};

/** `assign-roles`: article roles, possessive and demonstrative pronouns, πᾶς every/all, and more. */
function assignRoles(env: Env, units: Unit[]): Unit[] {
  const v = [...units];
  const n = v.length;
  const at = (i: number): U => (i >= 0 && i < n ? v[i] : false);
  const skipPost = (k: number, step: number): number => {
    while (at(k) && lemmaIn(at(k), ...POSTPOSITIVE)) k += step;
    return k;
  };
  const genObjectVerb = (y: U): boolean =>
    // a verb taking a genitive object, not as a true passive
    !!y &&
    is(y, "V") &&
    field(unitSense(env, y), "genitive") !== false &&
    !(
      tagField(tp(y), "voice") === "P" &&
      !isActiveVoice(unitSense(env, y), tagField(tp(y), "tense"))
    );
  markNameSpeech(env, v);
  // An indeclinable name or numeral takes its article's case (τὸν Ἀδάμ,
  // οἱ δύο, τῷ δὲ Ἀδάμ) or its preposition's (ἐξ Ἐδέμ).
  for (let i = 1; i < n; i++) {
    const x = at(i) as Unit;
    const p = at(skipPost(i - 1, -1));
    if (!(is(x, "N", "A") && caseOf(x) === false && p && !T(u(x, "speech")))) continue;
    // a numeral takes its noun's case: ἐν ἓξ ἡμέραις, also through a
    // compound numeral: ὀγδοήκοντα ἓξ ἐτῶν
    const noun = is(x, "A")
      ? (() => {
          for (let k = i + 1; ; k++) {
            const y = at(k);
            if (!y) return false;
            if (is(y, "N") && caseOf(y) !== false) return y;
            if (isNumeral(y) || lemmaIn(y, "καί")) continue;
            return false;
          }
        })()
      : false;
    let c: string | F;
    if (noun) {
      v[i] = uPlus(x, { tp: { ...(tp(x) || {}), ...pickCng(tp(noun)) } as Unit["tp"] });
    } else if (
      // τῶν Συμεών "of the [ones] of Simeon"
      is(p, "T") &&
      caseOf(p) !== false &&
      is(x, "N") &&
      numOf(p) === "P" &&
      isPersonNoun(env, x) &&
      !isPluralName(env, x) &&
      !(() => {
        const nn = at(i + 1);
        return nn && is(nn, "N") && caseOf(nn) !== false && numOf(nn) === "P";
      })()
    ) {
      v[i] = uPlus(x, {
        tp: { ...(tp(x) || {}), case: "G", number: "S" } as Unit["tp"],
        "plural-article-name": true,
      });
    } else if (is(p, "T") && caseOf(p) !== false) {
      v[i] = uPlus(x, { tp: { ...(tp(x) || {}), ...pickCng(tp(p)) } as Unit["tp"] });
    } else if (
      // περὶ Ῥαχὴλ τῆς θυγατρός σου ...: after a preposition of several
      // cases or another name (or a first or second person verb), a name
      // takes the case of the person noun in apposition after it
      is(x, "N") &&
      (is(p, "PREP") ||
        isCaselessName(p) ||
        isNameLike(env, p) ||
        (isFinite(p) && ["1", "2"].includes(tagField(tp(p), "person") as string))) &&
      noPost(x) &&
      (c = appositionCase(
        env,
        at(i + 1),
        at(i + 2),
        !(isCaselessName(p) || isNameLike(env, p))
      )) !== false
    ) {
      v[i] = withCase(x, c);
    } else if (
      // εἶδον ἐγὼ Δανιήλ "I Daniel saw": a name right after a nominative
      // first or second person pronoun is in apposition to it
      is(x, "N") &&
      is(p, "P") &&
      caseOf(p) === "N" &&
      ["1", "2"].includes(tagField(tp(p), "person") as string) &&
      noPost(p) &&
      isNameLike(env, x)
    ) {
      v[i] = withCase(x, "N");
    } else if (is(p, "PREP") && (c = prepCase(lemma(p))) !== false) {
      v[i] = withCase(x, c);
    } else if (
      // Εἰπὸν Ἀαρών "Say to Aaron"
      is(x, "N") &&
      isFinite(p) &&
      tagField(tp(p), "person") === "2" &&
      lemmaIn(p, ...SAYING)
    ) {
      v[i] = withCase(x, "D");
    } else if (is(p, "PREP")) {
      // after a preposition of several cases (ἐπὶ Ἅβελ) it is at least not
      // a nominative
      v[i] = uPlus(x, { "prep-obj": true });
    } else if (
      // a name right after a noun is its genitive (τῷ οἴκῳ Ἰακώβ), except
      // after a title with (apposition) (ὁ βασιλεὺς Σαλωμών) and after a nominative where the
      // verb takes a recipient and has none
      is(x, "N") &&
      is(p, "N") &&
      !T(tagField(tp(p), "indeclinable")) &&
      (!T(u(p, "phrase")) || lemmaIn(p, "θεός")) &&
      !(isNameLike(env, p) && !lemmaIn(p, "θεός")) &&
      noPost(p)
    ) {
      v[i] = withCase(
        x,
        isAppositionTitle(env, p, x)
          ? (caseOf(p) as string)
          : caseOf(p) === "N" && isOpenDative(env, v, i)
            ? "D"
            : "G"
      );
    } else if (
      // ποιήσουσιν στολὰς ἁγίας Ἀαρὼν καὶ τοῖς υἱοῖς αὐτοῦ: a name joined by
      // καί to a dative or genitive phrase is in its case
      is(x, "N") &&
      noPost(x) &&
      at(i + 1) &&
      lemmaIn(at(i + 1), "καί") &&
      (c = (() => {
        const y = at(i + 2);
        return y &&
          is(y, "T", "N") &&
          ["D", "G"].includes(caseOf(y) as string) &&
          !isNameLike(env, y)
          ? caseOf(y)
          : false;
      })()) !== false
    ) {
      v[i] = withCase(x, c);
    }
  }
  // εἶπεν αὐτῷ Ἀβραὰμ Ἀβραάμ: a name said twice is a call, a vocative that
  // opens speech
  for (let i = 0; i < n - 1; i++) {
    const x = at(i) as Unit;
    const nx = at(i + 1) as Unit;
    if (is(x, "N") && caseOf(x) === false && lemma(x) === lemma(nx) && noPost(x)) {
      v[i] = uPlus(withCase(x, "V"), { speech: i > 0 });
      v[i + 1] = withCase(nx, "V");
    }
  }
  // ἐκλήθη τὸ ὄνομα αὐτῆς Σύγχυσις: a capital after ὄνομα or a verb of
  // naming is the name given, not direct speech
  for (let i = 1; i < n; i++) {
    const x = at(i) as Unit;
    // (a finite verb is speech: καλεῖ ἐκ Σηείρ Φυλάσσετε)
    if (!(T(u(x, "speech")) && T(u(x, "lower-cap"))) || isFinite(x)) continue;
    let named = false;
    // (a genitive between does not count: τὸ ὄνομα τοῦ τόπου ἐκείνου Πικρία)
    for (let k = i - 1, left = 3; ; k--) {
      const y = at(k);
      if (!y || left === 0 || lemmaIn(y, ...SAYING) || !noPost(y)) break;
      if (caseOf(y) !== "G" || is(y, "V")) left--;
      if (lemmaIn(y, "ὄνομα", "καλέω", "ὀνομάζω", "ἐπονομάζω", "ἐπικαλέω")) {
        named = true;
        break;
      }
    }
    // ἐπικαλέσεταί με Πατήρ μου εἶ σύ: a first or second person verb after
    // it in its stretch makes it speech, not a name
    if (named) {
      // (within three words, before a relative: not Φρέαρ οὗ ἐνώπιον εἶδον)
      for (let k = i + 1; at(k) && k <= i + 3 && !is(at(k), "R") && !lemmaIn(at(k), "καί"); k++) {
        const y = at(k) as Unit;
        if (isFinite(y) && ["1", "2"].includes(tagField(tp(y), "person") as string)) named = false;
        if (!named || !noPost(y)) break;
      }
    }
    // καὶ ἐπωνόμασεν ... Πειρασμός, καὶ Λοιδόρησις: a capital after καί
    // that follows a name given (back to it within four words, no sentence
    // end) is another name given
    if (!named && lemmaIn(at(i - 1), "καί")) {
      for (let k = i - 2; k >= Math.max(0, i - 5); k--) {
        const y = at(k) as Unit;
        if (isStrongStop(u(y, "post") as string)) break;
        if (T(u(y, "keep-cap"))) {
          named = true;
          break;
        }
      }
    }
    // it keeps its capital
    if (named) v[i] = uPlus(x, { speech: false, "keep-cap": true });
  }
  // Δέσποτα Κύριε: a vocative after a vocative does not open speech
  for (let i = 1; i < n; i++) {
    const x = at(i) as Unit;
    if (T(u(x, "speech")) && caseOf(x) === "V" && caseOf(at(i - 1)) === "V")
      v[i] = uPlus(x, { speech: false });
  }
  // κύριος without the article takes a supplied "[the]": a sense's
  // (anarthrous "[the]").
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    const s = is(x, "N") && !T(u(x, "phrase")) ? unitSense(env, x) : false;
    const a = s ? field(s, "anarthrous") : false;
    const p = at(skipPost(i - 1, -1));
    if (
      T(a) &&
      !T(u(x, "before")) &&
      !is(p, "T") &&
      // nor past a genitive between it and its article: τὸν ἑαυτοῦ κύριον
      !(
        p &&
        is(p, "P", "F") &&
        caseOf(p) === "G" &&
        noPost(p) &&
        is(at(i - 2), "T") &&
        agree(at(i - 2), x)
      ) &&
      // a vocative takes no article: Κύριε "lord"
      caseOf(x) !== "V" &&
      // nor a plural: κύριοι τοξευμάτων "lords of arrows"
      numOf(x) !== "P"
    ) {
      v[i] = uPlus(x, { before: a, "anarthrous-supplied": true });
    }
  }
  // ἐκ γῆς Αἰγύπτου, εἰς γῆν Χανάαν: γῆ with the name of a country after it
  // (no article on the name) is a named land (sense land)
  for (let i = 0; i < n - 1; i++) {
    const x = at(i) as Unit;
    const nx = at(i + 1);
    if (
      lemmaIn(x, "γῆ") &&
      !T(u(x, "sense")) &&
      noPost(x) &&
      isNameLike(env, nx) &&
      !lemmaIn(nx, "θεός") &&
      !isGentilic(env, nx) &&
      senseOf(env, "γῆ", "land")
    ) {
      v[i] = setSense(x, "land");
    }
  }
  // χρυσίῳ καθαρῷ "with pure gold": a noun sense's (with-adjective "καθαρός"
  // pure) chooses the sense of that adjective agreeing with it
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    if (!(is(x, "A") && !T(u(x, "sense")))) continue;
    const before2 = at(i - 1) && is(at(i - 1), "T") ? at(i - 2) : false;
    const noun = [at(i - 1), at(i + 1), before2].find((y) => y && is(y, "N") && agree(x, y));
    if (!noun) continue;
    const f = field(unitSense(env, noun), "with-adjective");
    if (f !== false && f.length > 0 && f[0] === lemma(x) && f.length > 1) {
      const name = f[1];
      if (senseOf(env, lemma(x), name)) v[i] = setSense(x, name);
    }
  }
  // ἀπώλοντο "they perished": a middle form of a verb whose default sense
  // names its middle sense takes it
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    if (is(x, "V") && !T(u(x, "sense")) && tagField(tp(x), "voice") === "M") {
      const m = field(unitSense(env, x), "middle");
      if (m !== false) {
        const name = m;
        if (senseOf(env, lemma(x), name)) v[i] = setSense(x, name);
      }
    }
  }
  // λαὸς πολύς "many people", ἔθνος πολύ "many nation": singular πολύς with
  // a noun of persons counted keeps "many" (render gives others "much")
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    if (!(lemmaIn(x, "πολύς") && numOf(x) === "S")) continue;
    // (past adjectives joined by καί: ἔθνος μέγα καὶ ἰσχυρὸν καὶ πολύ)
    let k = i - 1;
    while (at(k) && (is(at(k), "A") || lemmaIn(at(k), "καί")) && noPost(at(k))) k--;
    if (
      [at(k), at(i + 1)].some(
        (y) => !!y && is(y, "N") && lemmaIn(y, ...COUNT_NOUNS) && numOf(y) === "S"
      )
    )
      v[i] = uPlus(x, { "count-noun": true });
  }
  // καὶ γάρ "for also", εἰ δὲ καί "but if also": καί before γάρ or right
  // after εἰ is adverbial (γάρ, δέ move before it: "for and" does not read)
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    const pk = at(skipPost(i - 1, -1));
    if (
      lemmaIn(x, "καί") &&
      !T(u(x, "sense")) &&
      noPost(x) &&
      // (not καὶ γὰρ καί, "for and also")
      ((lemmaIn(at(i + 1), "γάρ") && is(at(i + 1), "CONJ") && !lemmaIn(at(i + 2), "καί")) ||
        (pk &&
          lemmaIn(pk, "εἰ") &&
          range(i - skipPost(i - 1, -1), skipPost(i - 1, -1)).every((k) => noPost(at(k))))) &&
      senseOf(env, "καί", "also")
    )
      v[i] = setSense(x, "also");
  }
  // ὁ ἕτερος ἅγιος "the other holy": article + adjective + a nominative
  // adjective with no noun after it is one phrase, the last adjective its
  // head (#224, Dan 8:13)
  for (let i = 2; i < n; i++) {
    const [t, a, x, nx] = [at(i - 2), at(i - 1), at(i), at(i + 1)];
    if (
      is(t, "T") &&
      is(a, "A") &&
      is(x, "A") &&
      !isParticiple(a) &&
      !isParticiple(x) &&
      !lemmaIn(a, "πᾶς", "ἅπας", "ὅλος") &&
      !lemmaIn(x, "πᾶς", "ἅπας", "ὅλος") &&
      caseOf(x) === "N" &&
      agree(t, a) &&
      agree(a, x) &&
      noPost(t) &&
      noPost(a) &&
      !(nx && noPost(x) && (is(nx, "N", "A") || isParticiple(nx)) && agree(x, nx)) &&
      // (not a predicate after εἰμί: ἦσαν οἱ δύο γυμνοί "the two were naked")
      !lemmaIn(at(i - 3), "εἰμί", "γίνομαι")
    )
      v[i] = uPlus(at(i) as Unit, { subst: true });
  }
  // οὗ before a verb (or ἐάν, ἄν) is the adverb "where"
  for (let i = 0; i < n - 1; i++) {
    const x = at(i) as Unit;
    const nx = at(i + 1);
    if (
      lemmaIn(x, "ὅς") &&
      formKey(u(x, "greek") as string) === "οὗ" &&
      !T(u(x, "sense")) &&
      // (not when an override's tag chose the relative: ὁ θεὸς οὗ κατασκηνοῖ τὸ ὄνομα)
      !T(u(x, "case-fixed")) &&
      (isFinite(nx) || lemmaIn(nx, "ἐάν", "ἄν")) &&
      senseOf(env, "οὗ", "where") &&
      // after a genitive noun it is the attracted relative (τοῦ ξύλου οὗ)
      !(at(i - 1) && is(at(i - 1), "N") && caseOf(at(i - 1)) === "G") &&
      // after a preposition the relative too, and after ἕως (ἕως οὗ
      // "until which")
      !(at(i - 1) && (is(at(i - 1), "PREP") || lemmaIn(at(i - 1), "ἕως")))
    ) {
      v[i] = uPlus(x, {
        lemma: "οὗ",
        tag: "ADV",
        tp: parseTag("ADV"),
        sense: "where",
        refs: [{ kind: "word", n: u(x, "n"), sense: "where", lemma: "οὗ" }],
      });
    }
  }
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    const nx = at(skipPost(i + 1, 1));
    // μήτηρ γάρ σού ἐστιν: a genitive pronoun past a postpositive is still
    // its noun's possessive ("for your mother")
    const p =
      is(x, "P") && caseOf(x) === "G" && at(i - 1) && lemmaIn(at(i - 1), ...POSTPOSITIVE)
        ? at(skipPost(i - 1, -1))
        : at(i - 1);
    let pf: readonly [string, string] | F;
    let ps: string | F;
    if (T(u(x, "phrase")) || T(u(x, "absorbed-by-pre"))) {
      // nothing
    } else if (is(x, "T")) {
      const role = articleRole(env, x, nx, p, i, at);
      // τὰ ὀπίσω, ἐκ τῶν ὄπισθεν: "the [things] behind" whatever the
      // ambiguous article's gender (round 7)
      const thing =
        role === "the-one" && is(nx, "ADV") && lemmaIn(nx, ...THING_ADVERBS) && genOf(x) !== "F";
      v[i] = uPlus(x, { role, ...(thing ? { "the-thing": true } : {}) });
      const pa = role === "the" && is(nx, "PREP") ? ppAttribute(env, at, i) : false;
      if (pa !== false) {
        const [part, head] = pa;
        v[head] = uPlus(v[head], { "pp-head": true });
        if (part !== false) v[part] = uPlus(v[part], { "pp-part": true });
      }
    } else if (
      is(x, "P") &&
      caseOf(x) === "G" &&
      p &&
      (is(p, "N") ||
        (T(u(p, "phrase")) && !T(u(p, "phrase-prep"))) ||
        // τὸν νεκρόν σου "your dead": an adjective as a noun
        (is(p, "A") &&
          !lemmaIn(p, "πᾶς", "ἅπας", ...ADJ_COMPLEMENT) &&
          !isNumeral(p) &&
          at(i - 2) &&
          is(at(i - 2), "T") &&
          agree(at(i - 2), p) &&
          !(nx && is(nx, "N") && agree(p, nx))) ||
        // ἡ δεξιά σου χείρ "your right hand", ἐν ταῖς ἐπωνύμοις ὑμῶν ἑορταῖς
        // "in your eponymous feasts": article + adjective + possessive + noun,
        // the possessive takes the article's place before the adjective (#224)
        (is(p, "A") &&
          !lemmaIn(p, "πᾶς", "ἅπας", "ὅλος", ...ADJ_COMPLEMENT, ...ADJ_GENITIVE) &&
          !isNumeral(p) &&
          noPost(p) &&
          noPost(x) &&
          at(i - 2) &&
          is(at(i - 2), "T") &&
          noPost(at(i - 2)) &&
          agree(at(i - 2), p) &&
          nx &&
          is(nx, "N") &&
          !isNameLike(env, nx) &&
          agree(p, nx)) ||
        // ἐν ὄρει ἁγίῳ μου "in my holy mountain", κατ’ οἴκους πατρικοὺς
        // αὐτῶν: past an attributive adjective after its noun
        (is(p, "A") &&
          !isParticiple(p) &&
          !lemmaIn(p, "πᾶς", "ἅπας", "ὅλος", ...ADJ_GENITIVE) &&
          !isNumeral(p) &&
          tagField(tp(p), "degree") !== "C" &&
          field(unitSense(env, p), "genitive") === false &&
          noPost(p) &&
          at(i - 2) &&
          is(at(i - 2), "N") &&
          !isNameLike(env, at(i - 2)) &&
          noPost(at(i - 2)) &&
          agree(at(i - 2), p) &&
          !(nx && is(nx, "N") && agree(p, nx))))
    ) {
      v[i] = uPlus(x, { role: "possessive" });
    } else if (
      // κατὰ τὸ αὐτοῦ ἐνύπνιον: a genitive pronoun between article and noun
      is(x, "P") &&
      caseOf(x) === "G" &&
      p &&
      is(p, "T") &&
      nx &&
      is(nx, "N") &&
      agree(p, nx) &&
      noPost(x)
    ) {
      v[i] = uPlus(x, { role: "possessive", moved: true });
      v[i - 1] = uPlus(p, { role: "absorbed" });
    } else if (
      // A genitive pronoun before article + noun is possessive too
      // (ὑμῶν οἱ ὀφθαλμοί, "your eyes"); its article is absorbed.
      is(x, "P") &&
      caseOf(x) === "G" &&
      is(nx, "T") &&
      at(i + 2) &&
      is(at(i + 2), "N") &&
      !is(p, "PREP") &&
      // (nor after ἐν μέσῳ: ἐν μέσῳ αὐτῶν τὸν Ἰεχονίαν "in [the] midst of them")
      !(p && T(u(p, "phrase-prep"))) &&
      noPost(x) &&
      !(genObjectVerb(at(skipPost(i - 1, -1))) && caseOf(nx) === "N") &&
      !(() => {
        const sk = skipPost(i - 1, -1);
        const y = at(sk);
        return y && isParticiple(y) && caseOf(y) === "G" && agree(y, x) && !is(at(sk - 1), "T");
      })() &&
      !lemmaIn(
        at(skipPost(i - 1, -1)),
        "οὐδείς",
        "οὐθείς",
        "μηδείς",
        "εἷς",
        "ἕκαστος",
        "τὶς",
        // (nor an adjective's complement: τῷ ὁμοίῳ σου ἡ ἀσέβειά σου)
        ...ADJ_COMPLEMENT
      )
    ) {
      v[i] = uPlus(x, { role: "possessive", moved: true });
      v[i + 1] = uPlus(nx as Unit, { role: "absorbed", "absorbed-by-pre": true });
    } else if (
      is(x, "P") &&
      caseOf(x) === "G" &&
      is(nx, "N") &&
      !is(p, "N", "PREP") &&
      // (nor an adverb used as a preposition: ὀπίσω αὐτοῦ "behind him"; nor
      // ἐν μέσῳ σου κρίμα "in [the] midst of you decision")
      !(p && T(lemma(p)) && prepCase(lemma(p)) !== false) &&
      !(p && T(u(p, "phrase-prep"))) &&
      noPost(x) &&
      !genObjectVerb(at(skipPost(i - 1, -1)))
    ) {
      v[i] = uPlus(x, { role: "possessive", moved: true });
    } else if (
      // ἐάν after a relative is "ever" (ὃ ἐάν), otherwise "if"
      lemmaIn(x, "ἐάν") &&
      !T(u(x, "sense")) &&
      !is(p, "R") &&
      !lemmaIn(p, "οὗ", "ὅσος", "ὅστις", "οἷος", "ὁσάκις") &&
      senseOf(env, "ἐάν", "if")
    ) {
      v[i] = setSense(x, "if");
    } else if (lemmaIn(x, "τέ") && !T(u(x, "sense"))) {
      v[i] = setSense(
        x,
        range(Math.max(0, n - i - 1), i + 1).some((k) => lemmaIn(at(k), "καί")) ? "both" : "and"
      );
    } else if (
      is(x, "D") &&
      p &&
      // εἶπεν δὲ ὁ παῖς Οὗτός ἐστιν: a demonstrative opening speech is not the noun's
      !T(u(x, "speech")) &&
      noPost(p) &&
      (() => {
        // the head: an articular noun right before, or past its possessive
        // (οἱ παῖδές σου οὗτοι), its attributive adjective (τὸ ὅραμα τὸ μέγα
        // τοῦτο) or its genitive (τὰ ῥήματα τοῦ ἀλλοφύλου ταῦτα); or an
        // articular adjective as a noun (ὁ ἄνομος ἐκεῖνος)
        let h = i - 1;
        if (u(at(h), "role") === "possessive") h--;
        // (past a first or second person dative: ἡ ἡμέρα ὑμῖν αὕτη, #224)
        else if (
          is(at(h), "P") &&
          caseOf(at(h)) === "D" &&
          ["1", "2"].includes(tagField(tp(at(h)), "person") as string) &&
          noPost(at(h)) &&
          is(at(h - 1), "N")
        )
          h--;
        else if (
          is(at(h), "A") &&
          is(at(h - 1), "T") &&
          agree(at(h - 1), at(h)) &&
          is(at(h - 2), "N")
        )
          h -= 2;
        else if (caseOf(x) !== "G" && caseOf(at(h)) === "G" && is(at(h), "N")) {
          h--;
          while (at(h) && is(at(h), "T", "A") && caseOf(at(h)) === "G" && noPost(at(h))) h--;
        }
        const head = at(h);
        if (!head || !noPost(head) || !agree(head, x)) return false;
        if (is(head, "N")) {
          // (past δέ: ὁ δὲ λάκκος ἐκεῖνος "but that pit")
          const k = skipPost(h - 1, -1);
          const a = isNumeral(at(k)) ? at(skipPost(k - 1, -1)) : at(k);
          return !!a && is(a, "T") && agree(a, head);
        }
        return (
          h === i - 1 &&
          is(head, "A") &&
          !lemmaIn(head, "πᾶς", "ἅπας") &&
          !isNumeral(head) &&
          is(at(h - 1), "T") &&
          agree(at(h - 1), head)
        );
      })()
    ) {
      v[i] = uPlus(x, { role: "post-demonstrative" });
    } else if (
      // A noun can choose the sense of the preposition before it:
      // (with-preposition "εἰς" for) on σημεῖον gives εἰς σημεῖα "for signs".
      is(x, "PREP") &&
      !T(u(x, "sense")) &&
      (pf = (() => {
        const noun = range(3, i + 1)
          .map(at)
          .filter((y) => y)
          .find((y) => !is(y, "T", "A"));
        const f = noun ? field(unitSense(env, noun), "with-preposition") : false;
        // only for its own preposition
        return f !== false && f.length > 0 && f[0] === lemma(x) ? f : false;
      })()) !== false
    ) {
      v[i] = setSense(x, pf[1]);
    } else if (
      // A preposition sense may name the case it takes: μετά + accusative "after".
      is(x, "PREP") &&
      !T(u(x, "sense")) &&
      (ps = (() => {
        let obj: U = false;
        // past indeclinable numerals: μετὰ πεντήκοντα καὶ ἑκατὸν ἡμέρας
        for (let k = i + 1, left = 6; ; k++, left--) {
          const y = at(k);
          if (!y || left === 0) break;
          if (caseOf(y) !== false) {
            obj = y;
            break;
          }
          if (isNumeral(y) || lemmaIn(y, "καί") || k === i + 1) continue;
          break;
        }
        const l = lemma(x);
        const senses = typeof l === "string" ? (env.senses.get(l) ?? []) : [];
        const s = obj ? senses.find((s) => field(s, "object-case") === caseOf(obj)) : undefined;
        return s ? s.sense : false;
      })()) !== false
    ) {
      v[i] = setSense(x, ps);
    } else if (
      // ἀνά outside ἀνὰ μέσον is distributive: ἀνὰ δραχμήν "each drachma"
      lemmaIn(x, "ἀνά") &&
      !T(u(x, "sense")) &&
      !T(u(x, "phrase")) &&
      senseOf(env, "ἀνά", "each")
    ) {
      v[i] = setSense(x, "each");
    } else if (
      // δύο δύο, ἑπτὰ ἑπτά: "two [by] two"
      isNumeral(x) &&
      nx &&
      lemma(x) === lemma(nx) &&
      !T(u(x, "after")) &&
      noPost(x)
    ) {
      v[i] = uPlus(x, { after: "[by]" });
    } else if (
      // ὅπως ἄν, ἵνα ἄν: "in order that", the ἄν unrendered
      lemmaIn(x, "ἄν") &&
      !T(u(x, "sense")) &&
      lemmaIn(p, "ὅπως", "ἵνα") &&
      senseOf(env, "ἄν", "unrendered")
    ) {
      v[i] = setSense(x, "unrendered");
    } else if (lemmaIn(x, "πᾶς") && !T(refSense(u(x, "refs") as Ref[]))) {
      v[i] = setSense(x, pasSense(env, x, nx, p, i, at));
    }
  }
  // γῆ is a land, not the earth, when the Greek narrows it to one
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    if (!(lemmaIn(x, "γῆ") && !T(u(x, "sense")) && senseOf(env, "γῆ", "land") && noPost(x)))
      continue;
    const k = skipPost(i + 1, 1);
    const y = at(k);
    const y2 = at(k + 1);
    const b = at(i - 1);
    const b2 = at(i - 2);
    if (
      (y && u(y, "role") === "possessive") ||
      (b && u(b, "role") === "possessive" && T(u(b, "moved"))) ||
      (b2 && u(b2, "role") === "possessive" && T(u(b2, "moved")) && is(b, "T")) ||
      (y && is(y, "D")) ||
      // (a relative of its own gender and number)
      (y && is(y, "R") && caseOf(y) !== "N" && genOf(y) === "F" && numOf(y) === "S") ||
      (y && is(y, "PREP") && y2 && is(y2, "R") && genOf(y2) === "F" && numOf(y2) === "S") ||
      (y && lemmaIn(y, "ῥέω")) ||
      // (a genitive naming a people, a person, or a dwelling)
      (y &&
        caseOf(y) === "G" &&
        (() => {
          const noun = is(y, "T") ? y2 : y;
          const l = noun ? lemma(noun) : false;
          return (
            noun &&
            is(noun, "N") &&
            (!is(y, "T") || agree(y, noun)) &&
            (isNameLike(env, noun) ||
              isPersonNoun(env, noun) ||
              isGentilic(env, noun) ||
              (typeof l === "string" && l.endsWith("σις")) ||
              lemmaIn(noun, "κληρονομία", "κατάσχεσις"))
          );
        })())
    ) {
      v[i] = setSense(x, "land");
    }
  }
  // an adjective with an agreeing noun beside it (past an article) is no
  // noun itself: its English stays singular (unit-english)
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    if (
      is(x, "A") &&
      numOf(x) === "P" &&
      [at(i - 1), at(i + 1), at(i - 1) && is(at(i - 1), "T") ? at(i - 2) : false, at(i + 2)].some(
        (y) => y && is(y, "N") && agree(x, y)
      )
    ) {
      v[i] = uPlus(x, { "has-noun": true });
    }
  }
  // τὰ ὑψηλά "the high [places]" (owner, 2026-12-02, #72 Q7e)
  for (let i = 1; i < n; i++) {
    const x = at(i) as Unit;
    const nx = at(i + 1);
    if (
      lemmaIn(x, "ὑψηλός") &&
      is(x, "A") &&
      isNeuterPlural(x) &&
      is(at(i - 1), "T") &&
      agree(at(i - 1), x) &&
      // (πάντα τὰ ὄρη τὰ ὑψηλά: the article of a noun before it)
      u(at(i - 1), "role") !== "attributive" &&
      !T(u(x, "after")) &&
      !(nx && is(nx, "N") && agree(x, nx))
    ) {
      v[i] = uPlus(x, { after: "[places]" });
    }
  }
  // καὶ σώζων οὐκ ἔστιν παρὲξ ἐμοῦ "and saving [one] is not besides me": an
  // anarthrous nominative participle opening its clause right before a
  // negated εἰμί of its number is the verb's subject, not a gender cue
  // ("saving he is not", #224)
  for (let i = 0; i + 2 < n; i++) {
    const x = at(i) as Unit;
    const p = at(i - 1);
    const vb = at(i + 2);
    if (
      isParticiple(x) &&
      caseOf(x) === "N" &&
      noPost(x) &&
      !T(u(x, "phrase")) &&
      u(x, "after") === false &&
      (!p || !noPost(p) || lemmaIn(p, "καί", "ὅτι", "ἤ", "διότι")) &&
      lemmaIn(at(i + 1), "οὐ") &&
      noPost(at(i + 1)) &&
      lemmaIn(vb, "εἰμί") &&
      isFinite(vb) &&
      tagField(tp(vb), "person") === "3" &&
      numOf(vb) === numOf(x) &&
      u(vb as Unit, "subject") === false &&
      // (not with the participle's object after the verb: ζητῶν οὐκ ἔστιν αὐτήν)
      !(at(i + 3) && caseOf(at(i + 3)) === "A")
    ) {
      v[i] = uPlus(x, { after: numOf(x) === "P" ? "[ones]" : "[one]" });
      v[i + 2] = uPlus(vb as Unit, { subject: "" });
    }
  }
  // τὰ σά, τῶν σῶν: a possessive adjective with no noun, "your [things]"
  for (let i = 1; i < n; i++) {
    const x = at(i) as Unit;
    const nx = at(i + 1);
    const t = u(x, "tag");
    if (
      typeof t === "string" &&
      t.startsWith("S-") &&
      is(at(i - 1), "T") &&
      !T(u(x, "after")) &&
      !(nx && is(nx, "N") && agree(x, nx)) &&
      // (nor after its noun: τὴν ἡμίονον τὴν ἐμήν "my mule")
      !(is(at(i - 2), "N") && agree(at(i - 2), x) && agree(at(i - 1), x))
    ) {
      v[i] = uPlus(x, {
        after: "[" + (genOf(x) === "N" ? "thing" : "one") + (numOf(x) === "P" ? "s" : "") + "]",
      });
    }
  }
  // οὐκ ἐξαρεῖ οὐθείς: after a negation in its stretch οὐδείς is
  // "anyone"/"anything"; otherwise its gender decides
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    const sx = u(x, "sense");
    if (
      lemmaIn(x, "οὐδείς", "οὐθείς", "μηδείς") &&
      (sx === false || sx === "nothing" || sx === "no-one") &&
      (() => {
        for (let k = i - 1; ; k--) {
          const y = at(k);
          // (not past ἀλλά: οὐ μὴν δὲ ἀλλὰ μηδεὶς πεποιθέτω "let no one rely")
          if (!y || !noPost(y) || lemmaIn(y, "ἀλλά")) return false;
          if (lemmaIn(y, "οὐ", "μή", "οὐδέ", "μηδέ")) return true;
        }
      })()
    ) {
      const s = genOf(x) === "N" ? "anything" : "anyone";
      if (senseOf(env, lemma(x), s)) v[i] = setSense(x, s);
    }
    if (lemmaIn(x, "οὐδείς", "οὐθείς", "μηδείς") && !T(u(at(i), "sense")) && genOf(x) !== false) {
      const s = genOf(x) === "N" ? "nothing" : "no-one";
      if (senseOf(env, lemma(x), s)) v[i] = setSense(x, s);
    }
  }
  // οὐδὲ ἰατροὶ οὐ μὴ ἀναστήσουσιν "not even physicians will raise at all",
  // οὐδεὶς οὐ μὴ ἐξέληται, οὐκέτι οὐ μὴ ἐκλίπῃ: a οὐ after an earlier
  // negative word of its stretch, with no verb, relative or καί between, is
  // unrendered (the Greek doubles the negation; English "not ... not" would
  // cancel it). οὐκέτι after a negation in its stretch is "any longer" (ὁ
  // ὑετὸς οὐκ ἔσταξεν οὐκέτι "the rain did not drip any longer").
  const NEG_FIRST = [
    "οὐδέ",
    "μηδέ",
    "οὔτε",
    "μήτε",
    "οὐδείς",
    "οὐθείς",
    "μηδείς",
    "οὐκέτι",
    "μηκέτι",
  ];
  const negBefore = (i: number, words: readonly string[], blockVerb: boolean): boolean => {
    for (let k = i - 1; ; k--) {
      const y = at(k);
      if (!y || !noPost(y)) return false;
      if (lemmaIn(y, ...words)) {
        // (not an οὐδείς an override made "anything"; nor οὐδέ joining two
        // phrases under the one negation: τόκον οὐδὲ πλεονασμὸν οὐκ ἔλαβεν
        // "interest nor increment he did not take")
        const yb = at(k - 1);
        return !(
          ["anyone", "anything"].includes(u(y, "sense") as string) ||
          (lemmaIn(y, "οὐδέ", "μηδέ", "οὔτε", "μήτε") &&
            !!yb &&
            noPost(yb) &&
            is(yb, "N", "A", "P", "D") &&
            !isParticiple(yb))
        );
      }
      if (
        is(y, "R") ||
        lemmaIn(y, "καί", "ἀλλά", "ἤ", ...MH_SUBORDINATORS) ||
        (blockVerb && isFinite(y))
      ) {
        return false;
      }
    }
  };
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    if (T(u(x, "sense"))) continue;
    if (lemmaIn(x, "οὐ") && negBefore(i, NEG_FIRST, true)) v[i] = setSense(x, "unrendered");
    else if (
      lemmaIn(x, "οὐκέτι") &&
      senseOf(env, "οὐκέτι", "any-longer") &&
      negBefore(i, ["οὐ", "μή", "οὐχί", ...NEG_FIRST], false)
    ) {
      v[i] = setSense(x, "any-longer");
    }
  }
  // ἡμέρας καὶ νυκτός, νυκτὸς καὶ ἡμέρας: ἡμέρας is the genitive of time
  // (not the accusative plural) beside νυκτός
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    if (!(
      lemmaIn(x, "ἡμέρα") &&
      String(u(x, "greek"))
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .startsWith("ημερας")
    ))
      continue;
    const other = (y: U): boolean => lemmaIn(y, "νύξ") && caseOf(y) === "G";
    if (
      (lemmaIn(at(i + 1), "καί") && other(at(i + 2))) ||
      (lemmaIn(at(i - 1), "καί") && other(at(i - 2)))
    )
      v[i] = uPlus(x, { tp: { ...(tp(x) || {}), case: "G", number: "S" } as Unit["tp"] });
  }
  // ἤ after a comparative earlier in its sentence is "than" (κρεῖσσον οἰκεῖν
  // ἐπὶ γωνίας ὑπαίθρου ἢ ἐν κεκονιαμένοις, ἠγάπησεν δὲ Ῥαχὴλ μᾶλλον ἢ Λείαν),
  // not where it joins two adjectives (μείζων ἢ ἐλάσσων, ἰσχυρότερός ἐστιν ἢ
  // ἀσθενής), before a verb or negation (ἥσσων ἐστίν, ἢ οὐκ ἰσχύει;), past
  // a relative or another ἤ, or when the comparative has its
  // genitive (μακρότερα μέτρου γῆς ἢ εὔρους θαλάσσης "or breadth")
  for (let i = 1; i < n; i++) {
    const x = at(i) as Unit;
    if (!lemmaIn(x, "ἤ") || T(u(x, "sense")) || !senseOf(env, "ἤ", "than")) continue;
    const nx = at(i + 1);
    if (
      !nx ||
      lemmaIn(nx, "οὐ", "οὐχί", "μή") ||
      isFinite(nx) ||
      (is(nx, "A") &&
        !isParticiple(nx) &&
        !(at(i + 2) && is(at(i + 2), "N", "A") && agree(at(i + 2), nx)))
    )
      continue;
    for (let k = i - 1; k >= 0; k--) {
      const y = at(k);
      if (!y || isStrongStop(u(y, "post") as string) || lemmaIn(y, "ἤ") || is(y, "R")) break;
      if (isComparative(env, y)) {
        const g = at(k + 1);
        if (!(g && caseOf(g) === "G" && is(g, "N", "P", "D", "T") && !is(y, "ADV")))
          v[i] = setSense(x, "than");
        break;
      }
    }
  }
  // ἄν with a past indicative is unreal, "would have"; with an optative
  // potential, "would"; ἄν itself is unrendered. With a subjunctive it
  // stays "ever" (ὃς ἄν).
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    if (!(lemmaIn(x, "ἄν") && !T(u(x, "sense")) && senseOf(env, "ἄν", "unrendered"))) continue;
    let start = i;
    while (start > 0 && noPost(at(start - 1))) start--;
    let end = i;
    while (end < n - 1 && noPost(at(end))) end++;
    end++;
    const stretch = range(end - start, start);
    // the nearest finite verb, after it first
    let k: number | F = stretch.find((k) => k > i && isFinite(at(k))) ?? false;
    if (k === false) k = [...stretch].reverse().find((k) => k < i && isFinite(at(k))) ?? false;
    const y = k !== false ? at(k) : false;
    // (after a subordinator it is iterative, "ever")
    const afterSub = (wide = false): boolean => {
      let m = i - 1;
      let z = at(m);
      while (z && lemmaIn(z, ...POSTPOSITIVE)) z = at(--m);
      return (
        !!z &&
        (is(z, "R", ...(wide ? ["K"] : [])) ||
          lemmaIn(z, ...MH_SUBORDINATORS) ||
          lemmaIn(z, "οὗ", "ὅπου", "ὅθεν") ||
          // (with a future, after a relative ὅσος or a comparison too:
          // ὅσας ἂν σφάξουσιν "as many as ever they will slaughter")
          (wide && lemmaIn(z, "καθότι", "καθά", "καθώς", "ὡς", "ὅτε")))
      );
    };
    if (
      y &&
      (mood(y) === "O" ||
        (mood(y) === "I" &&
          ["A", "I", "L"].includes(tagField(tp(y), "tense") as string) &&
          !afterSub()))
    ) {
      v[i] = setSense(x, "unrendered");
      v[k as number] = uPlus(y, { would: true });
    } else if (y && mood(y) === "I" && tagField(tp(y), "tense") === "F" && !afterSub(true)) {
      // μόνος ἂν ἀντλήσεις κακά "alone you will draw bad": with a future
      // indicative ἄν adds nothing English can say (R12.5)
      v[i] = setSense(x, "unrendered");
    }
  }
  // Article + αὐτός is "the same" (ἐν τῇ αὐτῇ κοιλίᾳ, ὁ δ’ αὐτός, κατὰ τὸ
  // αὐτό); αὐτός right before article + noun of its case is the intensive,
  // after the noun: αὐτῇ τῇ ὥρᾳ "the hour itself", αὐτὸ τὸ ἔργον (round 6)
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    const xp = tagField(tp(x), "person");
    if (!(
      lemmaIn(x, "αὐτός") &&
      (xp === false ? "3" : xp) === "3" &&
      !T(u(x, "sense")) &&
      caseOf(x) !== false &&
      u(x, "role") !== "possessive"
    ))
      continue;
    const t = lemmaIn(at(i - 1), ...POSTPOSITIVE) ? at(i - 2) : at(i - 1);
    const nt = at(i + 1);
    const noun = at(i + 2);
    if (t && is(t, "T") && agree(t, x) && senseOf(env, "αὐτός", "same")) {
      // (an adjective now: "the same belly", no pronoun, no helper of its own)
      v[i] = uPlus(setSense(x, "same"), { tp: { ...(tp(x) as Tag), pos: "A" } as Unit["tp"] });
      v[v.indexOf(t as Unit)] = uPlus(t as Unit, { role: "the" });
    } else if (
      nt &&
      is(nt, "T") &&
      agree(nt, x) &&
      noun &&
      is(noun, "N") &&
      agree(noun, x) &&
      !isNameLike(env, noun) &&
      noPost(x) &&
      noPost(nt) &&
      senseOf(env, "αὐτός", "intensive") &&
      // (only where it cannot be a pronoun of its own: a nominative with its
      // verb after the noun, αὐτὸς ὁ βασιλεὺς ἔπινεν; a dative of time,
      // αὐτῇ τῇ ὥρᾳ; a neuter singular object, αὐτὸ τὸ ἔργον. Not μετὰ τὸ
      // γεννῆσαι αὐτὸν τὸν Ἀρφαξάδ, διδάξετε αὐτὰ τὰ τέκνα ὑμῶν)
      ((caseOf(x) === "N" &&
        (() => {
          for (let k = i + 3; k < n; k++) {
            const y = at(k) as Unit;
            if (isFinite(y)) return !lemmaIn(y, "εἰμί");
            if (!noPost(at(k - 1)) || lemmaIn(y, "καί") || is(y, "R")) return false;
          }
          return false;
        })()) ||
        // (not a verb's dative object: ἐσιώπησεν αὐτῇ τῇ ἡμέρᾳ; past a comma
        // it is: προσκυνήσῃ, αὐτῇ τῇ ὥρᾳ ἐμβαλοῦσιν "in the hour itself")
        (caseOf(x) === "D" &&
          lemmaIn(noun, ...TIME_NOUNS) &&
          !(is(at(i - 1), "V") && noPost(at(i - 1)))) ||
        // (a preposition's time: παρ’ αὐτὸν τὸν καιρόν "beside the season
        // itself", #224)
        (caseOf(x) === "A" && lemmaIn(noun, ...TIME_NOUNS) && is(at(i - 1), "PREP")) ||
        // (after ἐν, any singular noun with no possessive: ἐν αὐτῇ τῇ πόλει
        // "in the city itself", #224; not ἐν αὐτοῖς τοῖς ἑταίροις αὐτοῦ "in
        // them to his comrades")
        (caseOf(x) === "D" &&
          numOf(x) === "S" &&
          lemmaIn(at(i - 1), "ἐν") &&
          noPost(at(i - 1)) &&
          !(is(at(i + 3), "P") && caseOf(at(i + 3)) === "G")) ||
        (caseOf(x) === "A" && genOf(x) === "N" && numOf(x) === "S" && !is(at(i - 1), "PREP")))
    ) {
      // (an adjective of its noun phrase now, for the helpers: ἐν αὐτῇ τῇ ὥρᾳ "in the hour itself")
      v[i] = uPlus(setSense(x, "intensive"), {
        tp: { ...(tp(x) as Tag), pos: "A" } as Unit["tp"],
        "intensive-person": "3",
        "intensive-subject": false,
        "intensive-np": true,
        ante: isPersonNoun(env, noun) ? "person" : "thing",
      });
    }
  }
  // αὐτός beside a first or second person pronoun of its case, or a
  // nominative αὐτός whose verb is first or second person, is the intensive
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    const xp = tagField(tp(x), "person");
    if (
      lemmaIn(x, "αὐτός") &&
      (xp === false ? "3" : xp) === "3" &&
      !T(u(x, "sense")) &&
      caseOf(x) !== false &&
      // (a neuter is no person's intensive)
      genOf(x) !== "N" &&
      u(x, "role") !== "possessive" &&
      senseOf(env, "αὐτός", "intensive")
    ) {
      const pron = !is(at(i - 1), "PREP")
        ? ([at(skipPost(i - 1, -1)), at(skipPost(i + 1, 1))].find(
            (y) =>
              y &&
              is(y, "P") &&
              ["1", "2"].includes(tagField(tp(y), "person") as string) &&
              caseOf(y) === caseOf(x) &&
              numOf(y) === numOf(x) &&
              // (δοῦναί με αὐτὴν σοί: after an infinitive the accusative
              // pronoun is its subject and αὐτήν its object, #224)
              !(
                caseOf(x) === "A" &&
                y === at(i - 1) &&
                isInfinitive(at(i - 2)) &&
                noPost(at(i - 2)) &&
                noPost(y)
              )
          ) ?? false)
        : false;
      const verb =
        !pron && caseOf(x) === "N"
          ? (() => {
              for (let k = i + 1; ; k++) {
                const y = at(k);
                if (!y || !noPost(at(k - 1))) return false;
                if (isFinite(y)) return y;
                if (lemmaIn(y, "καί") || is(y, "R") || lemmaIn(y, ...CLAUSE_OPENERS)) return false;
              }
            })()
          : false;
      // θέσθε ὑμῖν αὐτοί, Σὺ εἶ αὐτός: a first or second person verb before
      // it in its stretch (round 6): "yourselves", "yourself"
      const verbBefore =
        !pron && !verb && caseOf(x) === "N"
          ? (() => {
              for (let k = i - 1; k >= 0; k--) {
                const y = at(k);
                if (!y || !noPost(y)) return false;
                // (not εἰμί: Ἐγώ εἰμι αὐτός "I am he")
                if (isFinite(y))
                  return ["1", "2"].includes(tagField(tp(y), "person") as string) &&
                    numOf(y) === numOf(x) &&
                    !lemmaIn(y, "εἰμί")
                    ? y
                    : false;
                if (lemmaIn(y, "καί") || is(y, "R") || lemmaIn(y, ...CLAUSE_OPENERS)) return false;
              }
              return false;
            })()
          : false;
      // φυλάξουσιν οἱ Λευεῖται αὐτοί "the Levites themselves will guard"
      const pb = at(i - 1);
      const nounBefore =
        pb &&
        caseOf(x) === "N" &&
        is(pb, "N") &&
        caseOf(pb) === "N" &&
        numOf(pb) === numOf(x) &&
        noPost(pb) &&
        (genOf(pb) === false || genOf(pb) === genOf(x));
      const person = pron
        ? tagField(tp(pron), "person")
        : verb &&
            ["1", "2"].includes(tagField(tp(verb), "person") as string) &&
            numOf(verb) === numOf(x)
          ? tagField(tp(verb), "person")
          : verbBefore
            ? tagField(tp(verbBefore), "person")
            : nounBefore
              ? "3"
              : false;
      if (person !== false) {
        v[i] = uPlus(setSense(x, "intensive"), {
          "intensive-person": person,
          "intensive-subject": !pron && !nounBefore && !verbBefore,
        });
      }
    }
    // συλλέγετε ἑαυτοῖς "collect for yourselves": the nearest finite verb of
    // its stretch gives the person
    if (lemmaIn(x, "ἑαυτοῦ") && numOf(x) === "P" && (xp === false ? "3" : xp) === "3") {
      const stretchVerb = (step: number): U => {
        for (let k = i + step; ; k += step) {
          const y = at(k);
          if (!y) return false;
          if (!noPost(step > 0 ? at(k - 1) : y)) return false;
          if (isFinite(y)) return y;
        }
      };
      const verb = stretchVerb(-1) || stretchVerb(1);
      if (
        verb &&
        ["1", "2"].includes(tagField(tp(verb), "person") as string) &&
        numOf(verb) === "P"
      ) {
        v[i] = uPlus(x, {
          tp: { ...(tp(x) || {}), person: tagField(tp(verb), "person") } as Unit["tp"],
        });
      }
    }
  }
  // Demonstrative before article + noun: the article is absorbed
  for (let i = 0; i < n - 1; i++) {
    const x = at(i);
    const nx = at(i + 1);
    if (is(x, "D") && is(nx, "T") && agree(x, nx) && is(at(i + 2), "N", "A")) {
      v[i + 1] = uPlus(nx as Unit, { role: "absorbed" });
    }
  }
  // ποδῶν κυρίου ἡμῶν "of feet of our lord": the supplied "[the]" goes
  // with an enclitic or plural possessive (not ἐμοῦ: εἰσήκουσεν Κύριος ἐμοῦ)
  for (let i = 0; i < n - 1; i++) {
    const x = at(i) as Unit;
    const nx = at(i + 1) as Unit;
    if (
      T(u(x, "anarthrous-supplied")) &&
      noPost(x) &&
      // (not an infinitive's subject: τῷ φείσασθαι Κύριον αὐτοῦ; but the
      // object of one: εὐλογῆσαι κύριον ἡμῶν "to bless our lord")
      !(isInfinitive(at(i - 1)) && genObjectVerb(at(i - 1))) &&
      u(nx, "role") === "possessive" &&
      ["μου", "σου", "ἡμῶν", "ὑμῶν", "αὐτοῦ", "αὐτῆς", "αὐτῶν"].includes(
        formKey(u(nx, "greek") as string)
      )
    )
      v[i] = uPlus(x, { before: false });
  }
  return v;
}

const refSense = (refs: Ref[]): string | F => {
  const r = refs[0];
  if (r.kind !== "word") throw new TypeError("ref-sense*: a (cont n)");
  return r.sense;
};

/**
 * διὰ τὸ τὸν κύριον μετ’ αὐτοῦ εἶναι, ἕως τοῦ φανερὰ γενέσθαι: the index of the
 * infinitive that the article at I (after a preposition) governs across its
 * subject and complements, or false. The words between are no verb, relative,
 * conjunction or punctuation, and the first does not agree with the article
 * (a pronoun may).
 */
function gerundAcross(at: (i: number) => U, i: number): number | F {
  const x = at(i);
  const b = at(i - 1);
  const nx = at(i + 1);
  if (
    !(is(x, "T") && numOf(x) === "S" && genOf(x) !== "F" && noPost(x)) ||
    // (or τοῦ before a prepositional phrase: καὶ τοῦ ἐπὶ τέλος ἀγαγεῖν)
    !(
      (b && (is(b, "PREP") || prepCase(lemma(b)) !== false)) ||
      (caseOf(x) === "G" && is(nx, "PREP"))
    ) ||
    !nx ||
    isInfinitive(nx) ||
    lemmaIn(nx, "μή") ||
    (agree(x, nx) && !is(nx, "P"))
  ) {
    return false;
  }
  for (let j = i + 1; j <= i + 7; j++) {
    const y = at(j);
    if (!y) return false;
    if (isInfinitive(y)) return j > i + 1 ? j : false;
    if (is(y, "V", "R", "CONJ", "I") || !noPost(y)) return false;
  }
  return false;
}

/** The role of article X in assign-roles. */
/**
 * The end (exclusive) of the prepositional phrase whose preposition is at K:
 * the preposition, an article, adjectives, its head (a noun, pronoun or
 * name), then the head's genitives (a possessive, article + noun, a name);
 * with no punctuation inside. False if K starts no such phrase.
 */
function ppEnd(env: Env, at: (i: number) => U, k: number): [number, U] | F {
  if (!(is(at(k), "PREP") && noPost(at(k)))) return false;
  let j = k + 1;
  if (is(at(j), "T") && noPost(at(j))) j++;
  // (an articular infinitive as the head: διὰ τὴν πρὸς τὸ ζῆν φιλοστοργίαν)
  if (j === k + 2 && isInfinitive(at(j)) && noPost(at(j - 1))) return [j + 1, at(j)];
  const a0 = j;
  while (is(at(j), "A") && !isParticiple(at(j)) && noPost(at(j))) j++;
  // (the last adjective as the head: ὑπὸ τοῦ τρισαλιτηρίου)
  if (j > a0 && !(at(j) && (is(at(j), "N", "P", "F") || isNameLike(env, at(j))))) j--;
  const h = at(j);
  if (!h || !(is(h, "N", "P", "F", "A") || isNameLike(env, h))) return false;
  j++;
  for (;;) {
    if (!noPost(at(j - 1))) break;
    const y = at(j);
    if (is(y, "P") && caseOf(y) === "G") j++;
    else if (
      is(y, "T") &&
      caseOf(y) === "G" &&
      is(at(j + 1), "N") &&
      agree(y, at(j + 1)) &&
      noPost(y)
    )
      j += 2;
    // (a name's genitive name: Ἁμὰν Ἁμαδάθου; not a name after a place, τὸν
    // ἐν Ῥαεμμαὲρ Ἁδράζαρ βασιλέα)
    else if (
      y &&
      isNameLike(env, y) &&
      (caseOf(y) === "G" || (caseOf(y) === false && !isNameLike(env, h)))
    )
      j++;
    else break;
  }
  return [j, h];
}

/**
 * Article + a prepositional phrase + the article's noun (ταῖς κατὰ τὴν
 * οἰκουμένην φυλαῖς, τῶν ὑπὸ τὸν οὐρανὸν βασιλειῶν), with an agreeing
 * participle and its own prepositional phrase before the noun (τοῖς ὑπὸ Ἁμὰν
 * ἀποσταλεῖσι γράμμασιν, τοὺς ὑπὸ τοῦ τρισαλιτηρίου παραδεδομένους εἰς
 * ἀφανισμὸν Ἰουδαίους): [participle index or false, noun index], or false.
 * The noun is a common noun the article agrees with and the phrase's own
 * head does not (#224).
 */
export function ppAttribute(env: Env, at: (i: number) => U, i: number): [number | F, number] | F {
  const x = at(i);
  if (!(x && is(x, "T") && noPost(x))) return false;
  const pp = ppEnd(env, at, i + 1);
  if (pp === false) return false;
  let [j] = pp;
  // (a second phrase: τὴν ἐκ τῶν παλαιῶν χρόνων πρὸς τὸν ἄνδρα γνῶσιν)
  const second = noPost(at(j - 1)) ? ppEnd(env, at, j) : false;
  if (second !== false) j = second[0];
  const heads = second !== false ? [pp[1], second[1]] : [pp[1]];
  const objHead = heads[heads.length - 1];
  let part: number | F = false;
  if (isParticiple(at(j)) && agree(x, at(j)) && noPost(at(j - 1))) {
    part = j;
    j++;
    // (and its adverb: τὴν ὑφ’ ἡμῶν κατευθυνομένην ἀμέμπτως συναρχίαν)
    const adverbs = (): void => {
      while (is(at(j), "ADV") && noPost(at(j - 1)) && !isInterrogative(at(j))) j++;
    };
    adverbs();
    const pp2 = noPost(at(j - 1)) ? ppEnd(env, at, j) : false;
    if (pp2 !== false) j = pp2[0];
    adverbs();
  }
  const n = at(j);
  if (
    !n ||
    !noPost(at(j - 1)) ||
    // (or after a participle a gentilic or an adjective as noun: τοὺς ...
    // παραδεδομένους εἰς ἀφανισμὸν Ἰουδαίους)
    !(
      (is(n, "N") && !isNameLike(env, n)) ||
      (part !== false &&
        is(n, "N", "A") &&
        !isParticiple(n) &&
        !isNumeral(n) &&
        (!isNameLike(env, n) || isGentilic(env, n)))
    ) ||
    T(u(n, "speech")) ||
    !agree(x, n) ||
    heads.some((h) => caseOf(h) !== false && agree(h, n)) ||
    // (a genitive after a genitive object may be the object's: τῶν ἀφ’ ἡλίου
    // ἀνατολῶν; not past an object with its own article that the noun does
    // not agree with: τῶν ἀπὸ τῆς θυσίας κρεῶν)
    (caseOf(n) === "G" &&
      caseOf(objHead) === "G" &&
      part === false &&
      !(second === false && is(at(i + 2), "T") && !agree(at(i + 2), n)))
  )
    return false;
  return [part, j];
}

function articleRole(env: Env, x: Unit, nx: U, p: U, i: number, at: (i: number) => U): string {
  if (
    isInfinitive(nx) ||
    (lemmaIn(nx, "μή") && isInfinitive(at(i + 2))) ||
    // πρὸ τοῦ σε εἰσελθεῖν: the subject between
    (is(nx, "P") && caseOf(nx) === "A" && isInfinitive(at(i + 2))) ||
    // τοῦ μή με θάψαι, ἐν τῷ σκληρῶς αὐτὴν τίκτειν: μή, adverbs, a pronoun
    (genOf(x) !== "F" &&
      numOf(x) === "S" &&
      (() => {
        let j = lemmaIn(nx, "μή") ? i + 2 : i + 1;
        while (is(at(j), "ADV") && !isInterrogative(at(j)) && noPost(at(j))) j++;
        return j > i + 1 && is(at(j), "P") && caseOf(at(j)) === "A" && isInfinitive(at(j + 1));
      })()) ||
    gerundAcross(at, i) !== false
  ) {
    return "infinitive";
  }
  // ὁ δέ, οἱ δέ: the article as a pronoun, "but he".
  if (lemmaIn(at(i + 1), "δέ", "μέν") && !isNominal(at(i + 2)) && senseOf(env, "ὁ", "pronoun")) {
    return "pronoun";
  }
  // τῶν Συμεών "of the [ones] of Simeon" (a plural article)
  if (
    nx &&
    (T(u(nx, "plural-article-name")) ||
      (isNameLike(env, nx) &&
        isPersonNoun(env, nx) &&
        !isPluralName(env, nx) &&
        numOf(x) === "P" &&
        numOf(nx) === "S" &&
        !isGentilic(env, nx) &&
        !(p && is(p, "N") && agree(p, x))))
  ) {
    return "the-one";
  }
  // The article before a name is unrendered, but before the name of a
  // people it is "the" (Κύριε ὁ θεός: after a vocative, "the God"; but
  // Μνήσθητι, Κύριε, τοῦ Δαυείδ "Remember, lord, Dauid")
  if (
    nx &&
    isNameLike(env, nx) &&
    !isGentilic(env, nx) &&
    !(p && caseOf(p) === "V" && lemmaIn(nx, "θεός", "κύριος"))
  ) {
    return "unrendered";
  }
  // (also past the noun's possessive: ὁ πατὴρ ὑμῶν ὁ πρεσβύτερος; not an
  // article whose capital opens speech: λέγει Κύριος Ὁ ἀκούων ἀκουέτω)
  if (
    p &&
    !T(u(x, "speech")) &&
    (() => {
      const q = u(p, "role") === "possessive" && noPost(p) && at(i - 2) ? at(i - 2) : p;
      return (
        (is(q, "N") ||
          // (Ἐπικατάρατος ὁ ἀτιμάζων: a curse's predicate takes no article, round 7)
          (is(q, "A") && !lemmaIn(q, "πᾶς") && !(lemmaIn(q, ...BLESSING) && caseOf(q) === "N")) ||
          isParticiple(q) ||
          T(u(q, "phrase"))) &&
        // (τὸ ὄνομα τὸ ἔντιμον τὸ θαυμαστόν: ἔντιμον's masculine tag hides its neuter)
        (agree(q, x) ||
          (is(q, "A") &&
            noPost(q) &&
            numOf(q) === "S" &&
            caseOf(q) === caseOf(x) &&
            numOf(x) === "S" &&
            genOf(q) !== "F" &&
            genOf(x) !== "F" &&
            String(u(q, "greek"))
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "")
              .endsWith("ον")))
      );
    })() &&
    // τοῦ Νῶε, τοῦ δευτέρου μηνός: an adjective with its own noun after it
    // starts a new phrase
    !(() => {
      let k = i + 1;
      while (at(k) && lemmaIn(at(k), ...POSTPOSITIVE)) k++;
      const nn = at(k + 1);
      return (
        nn &&
        is(nx, "A") &&
        is(nn, "N") &&
        !isNameLike(env, nn) &&
        agree(nx, nn) &&
        // (but ὁ θεὸς ὁ ὕψιστος λυτρωτὴς αὐτῶν: the title is God's)
        !(lemmaIn(nx, ...CAPITAL_TITLES) && lemmaIn(p, "θεός", "κύριος"))
      );
    })() &&
    (is(nx, "PREP", "ADV") ||
      (is(nx, "A") &&
        !isParticiple(nx) &&
        // (τῶν, every gender, before an adjective of another gender than the
        // noun: τῶν ψυχῶν τῶν πενήτων σου "the souls of your needy")
        !(
          caseOf(x) === "G" &&
          numOf(x) === "P" &&
          !agree(u(p, "role") === "possessive" && noPost(p) && at(i - 2) ? at(i - 2) : p, nx)
        )) ||
      // (after the name Κύριος (ὁ θεός) a nominative participle is "the
      // [one]": οὕτως λέγει Κύριος ὁ θεὸς ὁ ποιήσας τὸν οὐρανόν)
      (isParticiple(nx) &&
        // (not past a comma: Μιχαὴλ ὁ ἄγγελος ὁ μέγας, ὁ ἑστηκώς "the [one]
        // having stood", an apposition of its own, #224)
        noPost(p) &&
        // (τῶν, every gender, before a participle of another gender than
        // the noun: τῶν ᾠδῶν τῶν ᾀδόντων "of the [ones] singing")
        !(
          caseOf(x) === "G" &&
          numOf(x) === "P" &&
          !agree(u(p, "role") === "possessive" && noPost(p) && at(i - 2) ? at(i - 2) : p, nx)
        ) &&
        !(
          caseOf(x) === "N" &&
          ((T(u(p, "phrase")) && lemma(p) === "θεός") || lemmaIn(p, "κύριος"))
        )) ||
      // τῶν κτηνῶν τῶν μὴ καθαρῶν
      (lemmaIn(nx, "μή", "οὐ") && is(at(i + 2), "A")))
  ) {
    return "attributive";
  }
  // τῷ μὴ θυσιάζοντι "to the [one] not making sacrifice": article + not + participle
  if (lemmaIn(nx, "μή", "οὐ") && isParticiple(at(i + 2)) && agree(x, at(i + 2))) return "the-one";
  // (τῷ ἐπιόντι ἔτει "in the coming year": -οντι is masculine and neuter)
  if (
    isParticiple(nx) &&
    !(at(i + 2) && is(at(i + 2), "N") && (agree(nx, at(i + 2)) || looseAgree(at(i + 2), nx)))
  )
    return "the-one";
  // ταῖς κατὰ τὴν οἰκουμένην φυλαῖς "the tribes according to the inhabited
  // earth": the article's noun after its prepositional phrase (#224)
  if (is(nx, "PREP") && ppAttribute(env, at, i) !== false) return "the";
  // τὰ ἐν αὐτοῖς: "the [things] in them"
  if (is(nx, "PREP")) return "the-one";
  // τὰ ὀπίσω, οἱ κύκλῳ αὐτοῦ: "the [things] behind", "the [ones] round about
  // him" (owner, 2026-12-02, #72 Q7d); not before a noun of its own
  if (
    is(nx, "ADV") &&
    (lemmaIn(nx, ...ARTICLE_ADVERBS) || (lemmaIn(nx, "πλησίον") && u(nx, "sense") === "near")) &&
    !range(3, i + 2).some((k) => {
      const nn = at(k);
      return nn && is(nn, "N", "A") && agree(x, nn);
    }) &&
    // (τὴν ἄνω Βαιθωρών, Βαιθωρὼν τὴν κάτω: a name's attributive)
    !isNameLike(env, at(i + 2)) &&
    !(p && isNameLike(env, p))
  )
    return "the-one";
  // τῆς ἐμῆς φωνῆς "my voice": the possessive adjective takes the article's place
  if (
    nx &&
    ((typeof u(nx, "tag") === "string" && (u(nx, "tag") as string).startsWith("S-")) ||
      // (ὁ ἡμέτερος λόγος "our word", the possessive adjective tagged A)
      lemmaIn(nx, ...POSSESSIVE_ADJECTIVES))
  )
    return "absorbed";
  // Βαλὰκ ὁ τοῦ Σεπφὼρ βασιλεὺς Μωάβ "Balak the [one] of Sepphor king of
  // Moab": after a name, the article + τοῦ + a name is the patronymic, even
  // with a noun after it (but ὁ τοῦ Ἰεσσαὶ υἱός "the son of Iessai")
  if (
    p &&
    isNameLike(env, p) &&
    noPost(p) &&
    (caseOf(p) === false || agree(p, x)) &&
    is(nx, "T") &&
    caseOf(nx) === "G" &&
    isNameLike(env, at(i + 2)) &&
    !(is(at(i + 3), "N") && agree(x, at(i + 3)) && lemmaIn(at(i + 3), ...KIN_NOUNS))
  ) {
    return "the-one";
  }
  // τὰ αὐτοῦ, πάντων τῶν αὐτοῦ: "the [things] of him"
  if (
    nx &&
    caseOf(nx) === "G" &&
    is(nx, "P", "T", "N") &&
    // (a genitive article only after πᾶς)
    (caseOf(x) !== "G" || (p && lemmaIn(p, "πᾶς") && agree(p, x))) &&
    // (no noun of its own follows)
    !range(5, i + 1).some((k) => {
      const nn = at(k);
      return nn && is(nn, "N", "A") && agree(x, nn);
    })
  ) {
    return "the-one";
  }
  return "the";
}

/**
 * Adjectives that take a genitive complement (ἄξιος αὐτοῦ "worthy of him"):
 * a genitive pronoun after one is not its noun's possessive.
 * ponytail: a word list; add one when a diff shows "his worthy".
 */
/** Of ADJ_GENITIVE, those whose genitive pronoun is never a possessive (ὅμοιός σου "like you"). */
const ADJ_COMPLEMENT = ["ὅμοιος", "ἄξιος", "ἀνάξιος", "πλήρης", "μεστός", "ἔνοχος", "γεννητός"];

export const ADJ_GENITIVE = [
  "ἄξιος",
  "ἀνάξιος",
  "πλήρης",
  "μεστός",
  "ἔνοχος",
  "ἐνδεής",
  "κενός",
  "ἀθῷος",
  "μέτοχος",
  "ἔρημος",
  "ὅμοιος",
  "ἐγγύς",
  "καθαρός",
  "ἀπείραστος",
  "ἐλεύθερος",
  "πρότερος",
  "γεννητός",
];

/**
 * Collective nouns of persons, counted: singular πολύς with one is "many"
 * (λαὸς πολύς "many people"), not "much".
 * ponytail: a word list; add a noun when a diff shows "much nation".
 */
const COUNT_NOUNS = ["λαός", "ἔθνος", "ὄχλος", "στρατός", "στρατιά", "ἀνήρ", "ἄνθρωπος"];

/** The possessive adjectives: ἐμός, σός, ἡμέτερος, ὑμέτερος. */
export const POSSESSIVE_ADJECTIVES = ["ἐμός", "σός", "ἡμέτερος", "ὑμέτερος"];

/** Nouns of time: ἐν τῇ ἡμέρᾳ ἐκείνῃ, τῇ ἡμέρᾳ τῇ ἑβδόμῃ (round 7, R7.1). */
const TIME_PHRASE_NOUNS = [
  "ἡμέρα",
  "καιρός",
  "ὥρα",
  "ἔτος",
  "νύξ",
  "μήν",
  "ἐνιαυτός",
  "χρόνος",
  "ἑσπέρα",
  "πρωί",
];

/**
 * Adverbs of place an article makes a noun of, "the [things] behind" (round
 * 7, owner Q7d). Not time adverbs: ἕως τοῦ νῦν "until the now".
 * ponytail: a word list; add an adverb when a diff shows "the behind".
 */
const ARTICLE_ADVERBS = [
  "ὀπίσω",
  "ὄπισθεν",
  "ἔμπροσθεν",
  "κύκλῳ",
  "περικύκλῳ",
  "κυκλόθεν",
  "μακράν",
  "μακρόθεν",
  "ἐγγύς",
  "ἄνω",
  "ἄνωθεν",
  "κάτω",
  "κάτωθεν",
  "ἔξω",
  "ἔξωθεν",
  "ἔσω",
  "ἔσωθεν",
  "ὑποκάτω",
  "ὑποκάτωθεν",
  "ὑπεράνω",
  "ἐπάνω",
  "πέραν",
  "ἀπέναντι",
];

/** Of ARTICLE_ADVERBS, those whose article names a place or part, not persons: "the [things] behind". */
const THING_ADVERBS = [
  "ὀπίσω",
  "ὄπισθεν",
  "ἔμπροσθεν",
  "ἄνω",
  "ἄνωθεν",
  "κάτω",
  "κάτωθεν",
  "ἔξω",
  "ἔξωθεν",
  "ἔσω",
  "ἔσωθεν",
  "ὑποκάτω",
  "ὑποκάτωθεν",
  "ὑπεράνω",
  "ἐπάνω",
  "πέραν",
  "ἀπέναντι",
];

/** The sense of πᾶς in assign-roles: any, all, every. */
function pasSense(env: Env, x: Unit, nx: U, p: U, i: number, at: (i: number) => U): string {
  // οὐ φάγεσθε πᾶν βδέλυγμα "you will not eat any abomination"
  if (
    numOf(x) === "S" &&
    !is(nx, "T") &&
    senseOf(env, "πᾶς", "any") &&
    caseOf(x) !== "N" &&
    !(p && is(p, "N") && agree(p, x)) &&
    !(nx && u(nx, "sense") === "land") &&
    (() => {
      for (let k = i - 1; ; k--) {
        const y = at(k);
        if (!y || !noPost(y)) return false;
        if (lemmaIn(y, "οὐ", "μή", "οὐδέ", "μηδέ", "οὐχί")) return true;
        if (is(y, "R")) return false;
      }
    })()
  ) {
    return "any";
  }
  // διὰ παντός "through all"
  if (
    lemmaIn(p, "διά") &&
    caseOf(x) === "G" &&
    numOf(x) === "S" &&
    !(nx && (is(nx, "T") || (is(nx, "N", "A") && agree(x, nx))))
  ) {
    return "all";
  }
  // τοῦ λαοῦ παντός "all the people": after its article and noun
  if (
    p &&
    is(p, "N") &&
    agree(p, x) &&
    is(at(i - 2), "T") &&
    agree(at(i - 2), p) &&
    !is(nx, "N", "D") &&
    !(is(nx, "T") && agree(x, nx) && is(at(i + 2), "N"))
  )
    return "all";
  // ὁ πᾶς λαός, τὴν πᾶσαν αὐτοῦ συναγωγήν "all his gathering", πᾶς Ἰσραήλ
  // "all Israel", πᾶν τὸ στέαρ αὐτοῦ, πᾶσαν τὴν ἰσχύν σου: after its article,
  // before a name, or with a possessive, πᾶς is "all"
  const possessiveAfter = (k: number): boolean =>
    is(at(k), "P") &&
    caseOf(at(k)) === "G" &&
    lemmaIn(at(k), "ἐγώ", "σύ", "αὐτός", "ἡμεῖς", "ὑμεῖς") &&
    noPost(at(k - 1));
  if (
    numOf(x) === "S" &&
    ((p && is(p, "T") && agree(p, x) && noPost(p)) ||
      // (past its article's adjective: τὸ λοιπὸν πᾶν αἷμα "all the remaining blood", #224)
      // (past δέ: τὸ δὲ λοιπὸν πᾶν αἷμα)
      (p &&
        is(p, "A") &&
        agree(p, x) &&
        noPost(p) &&
        (() => {
          const k = lemmaIn(at(i - 2), ...POSTPOSITIVE) ? i - 3 : i - 2;
          return is(at(k), "T") && agree(at(k), p) && noPost(at(k));
        })() &&
        nx &&
        is(nx, "N") &&
        agree(x, nx)) ||
      (nx && isNameLike(env, nx) && !lemmaIn(nx, "θεός", "κύριος")) ||
      possessiveAfter(i + 1) ||
      (nx && is(nx, "N") && agree(x, nx) && possessiveAfter(i + 2)))
  )
    return "all";
  if (numOf(x) === "S" && !is(nx, "T") && !(nx && u(nx, "sense") === "land")) return "every";
  return "all";
}

/** `np-start?`: whether X begins a noun phrase (P, the word before it, is not in it). */
export function isNpStart(x: U, p: U): boolean {
  if (is(x, "T")) {
    return !(
      u(x, "role") === "attributive" ||
      (p &&
        (lemmaIn(p, "πᾶς", "ὅλος", "ἅπας") || is(p, "D") || T(u(p, "intensive-np"))) &&
        agree(p, x))
    );
  }
  if (!p) return true;
  if (is(x, "N"))
    return !(
      (is(p, "T", "A", "D", "R") || isParticiple(p)) &&
      (agree(p, x) || (isParticiple(p) && looseAgree(x, p)))
    );
  if (is(x, "A", "D")) return !(is(p, "T", "A", "N", "D") && agree(p, x));
  if (isParticiple(x)) return !(is(p, "T", "N") && agree(p, x));
  return true;
}

/**
 * Kin nouns and titles: a genitive right after one is always its own, even
 * when the verb takes a genitive (ἐβασίλευσεν Ἰωαχὰς υἱὸς Εἰού "Ioachas son
 * of Eiou reigned"; ἤκουσεν ... οἱ ἄρχοντες τῆς δυνάμεως).
 */
export const KIN_NOUNS = ["υἱός", "θυγάτηρ", "ἀδελφός", "πατήρ", "μήτηρ"];
const TITLE_NOUNS = ["βασιλεύς", "ἄρχων", "ἡγεμών", "ἀρχηγός", "στρατηγός", "ἀρχιστράτηγος"];

/**
 * `owns-genitive?`: the genitive right after the noun P is P's own: P is a
 * kin noun or title, with no possessive filling its genitive (ὁ πατήρ σου
 * τῆς ἐμῆς φωνῆς), and a title not as "the king" opening its phrase (οὐκ
 * ἤκουσεν ὁ βασιλεὺς τοῦ λαοῦ; but Θοοὺ ὁ βασιλεὺς Ἡμάθ). BEFORE are the
 * words of P's phrase before it, in order.
 */
function ownsGenitive(p: U, before: readonly U[]): boolean {
  return (
    !!p &&
    is(p, "N") &&
    noPost(p) &&
    lemmaIn(p, ...KIN_NOUNS, ...TITLE_NOUNS) &&
    !(
      lemmaIn(p, ...TITLE_NOUNS) &&
      numOf(p) === "S" &&
      (() => {
        const t = before.map((y) => is(y, "T")).lastIndexOf(true);
        return t >= 0 && !(t > 0 && is(before[t - 1], "N"));
      })()
    ) &&
    !before.some((y) => u(y, "role") === "possessive")
  );
}

/**
 * A comparative: an adjective or adverb of degree C (not πρεσβύτερος
 * "elder"), an adjective whose genitive is "than" (ἀνώτερος), or μᾶλλον
 * "more".
 */
export function isComparative(env: Env, y: U): boolean {
  if (!y) return false;
  // (parseTag gives an adverb no degree: Βέλτιον, ADV-C, #224)
  if (is(y, "ADV")) return lemmaIn(y, "μᾶλλον") || String(u(y, "tag")).endsWith("-C");
  return (
    is(y, "A") &&
    // (ἐσώτερος "inner" places, it does not compare: ἐσώτερον τοῦ σπηλαίου)
    !lemmaIn(y, "ἐσώτερος", "ἐξώτερος") &&
    ((tagField(tp(y), "degree") === "C" &&
      !["elder", "old-man"].includes(field(unitSense(env, y), "sense") as string)) ||
      field(unitSense(env, y), "genitive") === "than")
  );
}

/**
 * HEAD and MOD (an adjective, participle or noun next to it) agree in case
 * and number, and their genders differ only as a form can hide: masculine
 * and neuter share most dative and genitive forms; an adjective's masculine
 * or neuter form may serve a feminine noun (two terminations: γῇ ἀκαθάρτῳ);
 * a numeral's form serves every gender (τρισίν). A genitive must agree
 * outright (ἐκ χειρὸς ἐχθροῦ is "of enemy"), save after a numeral or an
 * adjective of the masculine/neuter form (τοῦ πρώτου ἔτους).
 */
export function looseAgree(head: U, mod: U): boolean {
  if (!head || !mod || caseOf(head) === false || caseOf(head) !== caseOf(mod)) return false;
  if (numOf(head) !== numOf(mod)) return false;
  const gh = genOf(head);
  const gm = genOf(mod);
  if (gh === false || gm === false || gh === gm) return true;
  const adj = (y: U): boolean => is(y, "A") && !isParticiple(y);
  if (adj(head) && isNumeral(head)) return true;
  if (caseOf(head) === "G") return adj(head) && gh !== "F" && gm !== "F" && !isParticiple(mod);
  return (gh !== "F" && gm !== "F") || (adj(mod) && gm !== "F");
}

/**
 * An anarthrous adjective or participle right after the noun it describes
 * (past the noun's genitive phrase for a participle), or a noun right after
 * its adjective or numeral, takes no helper of its own: γλώσσῃ ψευδεῖ
 * "with false tongue", ἔθνει παρανόμῳ, ἐν τρισὶν ἔτεσιν "in three years",
 * πνεύματι καύσωνος συνκαίοντι "spirit of burning heat scorching". Not πᾶς,
 * ὅλος, τις, ἕκαστος or ἥμισυς, which head phrases of their own (ἐπὶ
 * προσώπου πάσης τῆς γῆς), and an adjective after a genitive noun only as
 * the genitive's own adjective, which agrees. PREV is the words before,
 * most recent first.
 */
function attributiveAfter(x: Unit, prev: readonly Unit[]): boolean {
  if (lemmaIn(x, "πᾶς", "ἅπας", "ὅλος", "τὶς", "τις", "ἕκαστος", "ἥμισυς")) return false;
  if (is(x, "N") && lemmaIsCapital(lemma(x) as string)) return false;
  const xAdj = is(x, "A") || isParticiple(x);
  if (!(xAdj || is(x, "N"))) return false;
  let k = 0;
  while (k < prev.length && lemmaIn(prev[k], ...POSTPOSITIVE)) k++;
  const p = prev[k];
  if (!p || !noPost(p) || u(p, "role") === "possessive") return false;
  // (nor μέσος: ἐκ μέσου Ἰούδα "out of [the] midst of Ioudas")
  if (lemmaIn(p, "πᾶς", "ἅπας", "ὅλος", "τὶς", "τις", "ἕκαστος", "ἥμισυς", "μέσος")) return false;
  // (a genitive plural participle's form serves every gender, past a
  // singular genitive: ἀνθράκων πυρὸς καιομένων "of coals of fire burning";
  // not right after its noun, which may be a substantive's: ἐκ χειρῶν
  // μισούντων "out of hands of [ones] hating")
  const gplParticiple = (h: U): boolean =>
    isParticiple(x) &&
    caseOf(x) === "G" &&
    numOf(x) === "P" &&
    caseOf(h) === "G" &&
    numOf(h) === "P";
  if (
    xAdj &&
    (is(p, "N") || (isParticiple(x) && is(p, "A"))) &&
    (caseOf(x) === "G" ? agree(p, x) : looseAgree(p, x))
  )
    return true;
  // (not an articular adjective after its own noun: τοῦ μηνὸς τοῦ δευτέρου
  // ἔτους δευτέρου, "of the second month, of year second")
  if (is(x, "N") && is(p, "A") && !isParticiple(p))
    return (
      looseAgree(p, x) &&
      !(is(prev[k + 1], "T") && is(prev[k + 2], "N") && agree(prev[k + 2], p as Unit)) &&
      // (nor an adjective after its own noun: ἔτους πρώτου βασιλέως "of
      // first year of king")
      !(
        is(prev[k + 1], "N") &&
        noPost(prev[k + 1]) &&
        caseOf(prev[k + 1]) === caseOf(p) &&
        numOf(prev[k + 1]) === numOf(p)
      )
    );
  if (!xAdj || caseOf(p) !== "G") return false;
  // (a genitive only as a plural participle past a singular genitive:
  // ἀνθράκων πυρὸς καιομένων "of coals of fire burning")
  if (caseOf(x) === "G") {
    if (!(isParticiple(x) && numOf(x) === "P" && numOf(p) === "S" && is(p, "N"))) return false;
    const j = is(prev[k + 1], "T") && agree(prev[k + 1], p) ? k + 2 : k + 1;
    return !!prev[j] && noPost(prev[j]) && is(prev[j], "N") && gplParticiple(prev[j]);
  }
  // past the head's genitive phrase
  while (
    k < prev.length &&
    noPost(prev[k]) &&
    caseOf(prev[k]) === "G" &&
    (is(prev[k], "T", "N", "A") || u(prev[k], "role") === "possessive")
  )
    k++;
  const h = prev[k];
  return (
    !!h && noPost(h) && is(h, "N") && (caseOf(x) === "G" ? gplParticiple(h) : looseAgree(h, x))
  );
}

/**
 * `assign-helpers`: the English preposition a genitive or dative noun phrase
 * needs ("of", "to"), on the phrase's first word, in Greek order.
 */
function assignHelpers(env: Env, units: Unit[]): Unit[] {
  // εἰσακούσονταί σου τῆς φωνῆς: a possessive standing before its absorbed
  // article takes the phrase's helper, "to your voice"
  const possessiveFirst = (us: Unit[]): Unit[] => {
    const out = [...us];
    for (let k = 0; k + 1 < out.length; k++) {
      const x = out[k];
      const y = out[k + 1];
      if (
        u(x, "role") === "possessive" &&
        T(u(x, "moved")) &&
        u(y, "role") === "absorbed" &&
        u(x, "helper") === "" &&
        u(y, "helper") !== ""
      ) {
        out[k] = uPlus(x, { helper: u(y, "helper") as string });
        out[k + 1] = uPlus(y, { helper: "" });
      } else if (
        // ὅλῳ τῷ στόματι "with the whole mouth": "whole" goes after the
        // article in English, so the article takes the helper
        lemmaIn(x, "ὅλος") &&
        is(y, "T") &&
        agree(x, y) &&
        noPost(x) &&
        !["", false].includes(u(x, "helper")) &&
        u(y, "helper") === ""
      ) {
        out[k] = uPlus(x, { helper: "" });
        out[k + 1] = uPlus(y, { helper: u(x, "helper") as string });
      }
    }
    return out;
  };
  const prev: Unit[] = []; // most recent first
  let lastHelper: [string, string][] = [];
  const acc: Unit[] = [];
  for (let ui = 0; ui < units.length; ui++) {
    const x = units[ui];
    const us = units.slice(ui);
    const c = caseOf(x);
    // The word before, looking past δέ/γάρ (ἀπὸ δὲ τοῦ ξύλου).
    const p = prev.find(
      (y) =>
        !(
          lemmaIn(y, "ἄν", ...POSTPOSITIVE) ||
          // τῶν μὴ καθαρῶν: the adjective is still the article's (so a
          // participle: τῷ μὴ θυσιάζοντι "to the [one] not making sacrifice")
          (lemmaIn(y, "μή", "οὐ") && (is(x, "A") || isParticiple(x))) ||
          // ἐν οὐ θεῷ ἀληθινῷ "in not genuine God": still the preposition's
          (lemmaIn(y, "οὐ", "μή") && noPost(y) && is(prev[prev.indexOf(y) + 1], "PREP"))
        )
    );
    const pIdx = p ? prev.indexOf(p) : -1;
    // ἐν μέσῳ τῷ πυρί "in [the] midst [of] the fire": μέσῳ agrees with the
    // article and noun after it, which take a supplied "[of]" as their helper
    // (#224; Gen 2:9, 37:7, Ezek 5:2, Dan 3:25)
    if (
      c === "D" &&
      is(x, "T") &&
      p &&
      p === prev[0] &&
      lemmaIn(p, "μέσος") &&
      u(p, "sense") === "midst" &&
      T(u(p, "phrase-prep")) &&
      caseOf(p) === "D"
    ) {
      prev.unshift(x);
      acc.push(uPlus(x, { helper: "[of]" }));
      continue;
    }
    const takes =
      (c === "G" || c === "D") &&
      (isNominal(x) || T(u(x, "phrase"))) &&
      !T(u(x, "phrase-prep")) &&
      // a genitive absolute takes no "of": "he being seated"
      !T(u(x, "gabs")) &&
      !T(u(x, "gabs-start")) &&
      u(x, "role") !== "possessive" &&
      // (the article's noun or participle past its prepositional phrase, #224)
      !T(u(x, "pp-head")) &&
      !T(u(x, "pp-part")) &&
      isNpStart(x, p) &&
      !attributiveAfter(x, prev) &&
      // ταῖς ἑαυτοῦ γυναιξίν: the article two back starts the phrase
      !(
        p &&
        is(p, "F", "P", "D") &&
        caseOf(p) === "G" &&
        is(x, "N") &&
        (() => {
          const pp = prev.slice(pIdx + 1).find((y) => y !== p);
          // (or the adjective before a possessive: ταῖς ἐπωνύμοις ὑμῶν ἑορταῖς, #224)
          return (
            pp &&
            (is(pp, "T") || (is(pp, "A") && u(p, "role") === "possessive" && noPost(pp))) &&
            agree(pp, x)
          );
        })()
      );
    if (!takes) {
      prev.unshift(x);
      // ἐν μέσῳ Ἰερουσαλήμ "in [the] midst of Ierousalem": an indeclinable
      // name after ἐν μέσῳ / ἐκ μέσου is its genitive
      acc.push(
        p &&
          lemmaIn(p, "μέσος") &&
          u(p, "sense") === "midst" &&
          T(u(p, "phrase-prep")) &&
          isCaselessName(x) &&
          c === false
          ? uPlus(x, { helper: "of" })
          : x
      );
      continue;
    }
    // ἐμνήσθη εἰς τὸν αἰῶνα διαθήκης αὐτοῦ "he remembered into the age his
    // covenant": the adverbial εἰς (τὸν) αἰῶνα / εἰς τέλος governs nothing
    const adverbial = new Set<Unit>();
    for (let j = 0; j < prev.length; j++) {
      const y = prev[j];
      if (!(lemmaIn(y, "αἰών", "τέλος") && caseOf(y) === "A" && noPost(y))) continue;
      const t = prev[j + 1] && is(prev[j + 1], "T") ? j + 1 : j;
      if (lemmaIn(prev[t + 1], "εἰς")) [y, prev[t], prev[t + 1]].forEach((z) => adverbial.add(z));
    }
    const gov = prev.find(
      (y) =>
        !(
          adverbial.has(y) ||
          (caseOf(y) === "N" && !isParticiple(y)) ||
          // (εἰσάκουσον, Κύριε, τῆς φωνῆς μου: past a vocative, R5.8; not
          // Κύριε ὁ θεὸς Ἰσραήλ, the genitive of the noun right before)
          (caseOf(y) === "V" &&
            !isParticiple(y) &&
            !(p && is(p, "N") && ["N", "V"].includes(caseOf(p) as string) && noPost(p))) ||
          u(y, "role") === "possessive" ||
          // (an indeclinable name: ἀναβλέψας Ἀβραὰμ τοῖς ὀφθαλμοῖς)
          isCaselessName(y) ||
          lemmaIn(y, ...POSTPOSITIVE)
        )
    );
    const key = c === "G" ? "genitive" : "dative";
    const verbK = (() => {
      let k = 1;
      while (
        k < us.length &&
        (is(us[k], "T", "A", "N", "D") || u(us[k], "role") === "possessive") &&
        noPost(us[k - 1])
      )
        k++;
      return us[k] && isFinite(us[k]) && noPost(us[k - 1]) ? k : -1;
    })();
    // (a governing verb across a clause break is not this phrase's)
    // (nor one past a comma and a nominative noun opening a clause of its
    // own: ἐπιλησθήσεται ὁ πτωχός, ἡ ὑπομονὴ τῶν πενήτων "of the needy")
    const govAcross =
      !!gov &&
      (() => {
        const between = prev.slice(0, prev.indexOf(gov) + 1);
        if (between.some((y) => isStrongStop(u(y, "post") as string))) return true;
        const comma = between.findIndex((y) => !noPost(y));
        // (or a phrase before its own verb past a comma: προσκυνήσῃ, αὐτῇ τῇ
        // ὥρᾳ ἐμβαλοῦσιν "in the hour itself they will throw")
        return (
          (comma >= 0 && verbK >= 0 && isFinite(gov)) ||
          (comma > 0 &&
            between
              .slice(0, comma)
              .some((y) => is(y, "N") && caseOf(y) === "N" && !isNameLike(env, y)))
        );
      })();
    // The phrase's own helper comes from its noun (τῇ ἡμέρᾳ "on").
    const phrase: Unit[] = [];
    for (const y of us.slice(0, Math.min(4, us.length))) {
      if (is(y, "T", "A", "D", "R", "N") || lemmaIn(y, "ἄν", ...POSTPOSITIVE)) phrase.push(y);
      else break;
    }
    // with no noun, its adjective: τῇ πρώτῃ τοῦ μηνός "on the first"
    const head =
      phrase.find((y) => is(y, "N") && (caseOf(y) === c || caseOf(y) === false)) ??
      phrase.find((y) => is(y, "A") && caseOf(y) === c) ??
      x;
    // (not a participle's own verb field, ἐξουσιαζόντων "of [ones] exercising
    // authority", nor an adjective's after a verb, πλουσίῳ "to rich")
    // πέμπτῃ τοῦ μηνός, μιᾷ τοῦ μηνός "on fifth of the month": a dative
    // ordinal or numeral with no noun before τοῦ μηνός is a date
    const date =
      c === "D" &&
      is(head, "A") &&
      !phrase.some((y) => is(y, "N") && caseOf(y) === "D") &&
      (us.slice(1, 4).some((y) => lemmaIn(y, "μήν") && caseOf(y) === "G") ||
        // (τῇ μιᾷ τοῦ Νεισά "on the one of Neisa": a feminine one before τοῦ
        // and a month's indeclinable name, #224)
        (genOf(head) === "F" &&
          us
            .slice(1, 4)
            .some(
              (y, k) =>
                is(y, "N") &&
                T(tagField(tp(y), "indeclinable")) &&
                is(us[k], "T") &&
                caseOf(us[k]) === "G" &&
                genOf(us[k]) === "M"
            )));
    // ἡμέρας καὶ νυκτός "by day and by night": the genitive of time
    const dayNight =
      c === "G" &&
      is(x, "N") &&
      lemmaIn(x, "ἡμέρα", "νύξ") &&
      ((lemmaIn(us[1], "καί") && lemmaIn(us[2], "ἡμέρα", "νύξ") && caseOf(us[2]) === "G") ||
        (!!p &&
          lemmaIn(p, "καί") &&
          lemmaIn(prev[pIdx + 1], "ἡμέρα", "νύξ") &&
          caseOf(prev[pIdx + 1]) === "G"));
    const own = dayNight
      ? "by"
      : date
        ? "on"
        : is(head, "V") || (is(head, "A") && head === x && gov && is(gov, "V"))
          ? false
          : field(unitSense(env, head), key);
    // (an adjective's field, or an adverb used as a preposition: ἐγγύς
    // `genitive: ""`, ἔξω τῆς πόλεως "outside the city", ἅμα `dative: "with"`)
    const pField = p && is(p, "A", "ADV") ? field(unitSense(env, p), key) : false;
    // (ἐγγὺς τοῦ καταφυγεῖν με "near my taking refuge": a gerund; after κύκλῳ
    // or another adverb τοῦ + infinitive stays a purpose)
    const advPrep = !!p && lemmaIn(p, "ἐγγύς", "σύνεγγυς") && pField !== false;
    const govField =
      pField !== false
        ? pField
        : gov &&
            is(gov, "V") &&
            !govAcross &&
            // (ἠκούσθη λόγος Κυρίου: a passive of hearing has no genitive object)
            !(
              key === "genitive" &&
              tagField(tp(gov), "voice") === "P" &&
              lemmaIn(gov, "ἀκούω", "εἰσακούω", "ἐπακούω")
            )
          ? field(unitSense(env, gov), key)
          : false;
    // (past a genitive phrase, when it is a verb's object with no helper:
    // συνέταξεν ... τοῖς ἐργοδιώκταις τοῦ λαοῦ καὶ τοῖς γραμματεῦσιν "the
    // taskmasters of the people and the scribes")
    const beforeKai =
      p && lemmaIn(p, "καί", "ἤ")
        ? (() => {
            const rest = prev
              .slice(pIdx + 1)
              .filter((y) => u(y, "role") !== "possessive" && !lemmaIn(y, ...POSTPOSITIVE));
            const g = rest.findIndex((y) => !(caseOf(y) === "G" && is(y, "T", "N", "A")));
            // (not a preposition's object: τοῖς ἐν Ῥαμὰ νότου καὶ τοῖς ...)
            return c !== "G" &&
              g > 0 &&
              caseOf(rest[g]) === c &&
              is(rest[g], "N", "A", "P") &&
              !is(
                rest.slice(g + 1).find((y) => !(is(y, "T", "A") && caseOf(y) === c)),
                "PREP"
              ) &&
              lastHelper.some(([k, hh]) => k === c && hh === "")
              ? rest[g]
              : rest[0];
          })()
        : undefined;
    // τίς οὖν κρίματι αὐτοῦ ἀντιστήσεται "who his decision will withstand":
    // a dative phrase with nothing governing it before, the only dative of
    // its stretch, right before an active finite verb whose dative is its
    // object (dative "") and with no dative after that verb in its clause,
    // is that object, when the noun has no dative of its own (τῷ δακτύλῳ
    // ἐπιθήσει keeps "with", προτέραις ἡμέραις ἤκουσας "on")
    // So is a genitive pronoun right before a verb whose genitive is its
    // object (genitive ""): αὐτοῦ δεήθητι "him beg" (#224, Dan 4:27)
    const genPronoun = c === "G" && is(x, "P") && verbK === 1 && u(x, "role") !== "possessive";
    const verbAfter: string | F = (() => {
      if ((c !== "D" && !genPronoun) || (gov && is(gov, "V", "PREP") && !govAcross) || verbK < 0)
        return false;
      const k = verbK;
      const vb = us[k];
      const f = field(unitSense(env, vb), key);
      if (f !== "" || tagField(tp(vb), "voice") === "P") return false;
      const dat = (y: U): boolean => caseOf(y) === c && is(y, "N", "P", "T", "A");
      // (a genitive pronoun: only a genitive right after the verb is its
      // object instead; περὶ τῶν ἁμαρτιῶν after it is the preposition's)
      if (genPronoun) {
        if (us[k + 1] && dat(us[k + 1])) return false;
      } else
        for (let j = k + 1; j < us.length && !isStrongStop(u(us[j - 1], "post") as string); j++)
          if (dat(us[j])) return false;
      // (the one dative of its stretch: δεινῶς δέ μοι ὀργῇ ἐχρήσατο keeps "with")
      if (
        us
          .slice(1, k)
          .some(
            (y) =>
              dat(y) && u(y, "role") !== "possessive" && (!agree(y, x) || is(y, "P") !== is(x, "P"))
          )
      )
        return false;
      for (const y of prev) {
        if (!noPost(y)) break;
        if (dat(y)) return false;
      }
      // (nor a cognate dative: ἀκοῇ ἀκούσητε "by hearing you hear")
      const stem = (y: U): string =>
        String(lemma(y))
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .slice(0, 3);
      return stem(head) === stem(vb) ? false : f;
    })();
    let h: string;
    let sticky: boolean;
    let lh: [string, string] | undefined;
    let cmpHelper: string | F;
    let listHelper: string | F;
    let oneHelper: string | F;
    let cmpBefore = false;
    if (T(u(x, "intensive-person")) && !T(u(x, "intensive-subject")) && !T(u(x, "intensive-np"))) {
      // ὑμῖν αὐτοῖς "to you yourselves": the intensive shares its pronoun's helper
      [h, sticky] = ["", false];
    } else if (
      // ὑμῖν ἑαυτοῖς "to you yourselves", σοὶ μόνῳ "to you alone"
      p &&
      is(p, "P") &&
      caseOf(p) === c &&
      noPost(p) &&
      (is(x, "F") || (lemmaIn(x, "μόνος", "πᾶς", "ἅπας", "ὅλος") && agree(p, x)))
    ) {
      [h, sticky] = ["", false];
    } else if (p && (is(p, "PREP") || (is(p, "ADV") && prepCase(lemma(p)) !== false))) {
      // after a preposition, or an adverb used as one (ἐπάνω τῆς ἀβύσσου)
      [h, sticky] = ["", true];
    } else if (
      // ἐν γῇ Αἰγύπτῳ "in earth Egypt": a declined name in the dative right
      // after a dative noun is its apposition
      // (or its article before a place's name: ἐν τῇ γῇ τῇ Γαλιλαίᾳ)
      p &&
      (isNameLike(env, x) ||
        (is(x, "T") &&
          !!us[1] &&
          isNameLike(env, us[1]) &&
          looseAgree(x, us[1]) &&
          // (a place's, agreeing outright: not ἐν ἔτει ἑβδόμῳ τῷ Εἰού "to
          // Eiou", ἐν πυρὶ τῷ Ἀδραμέλεχ; ἐν τῷ ὄρει τῷ Γελβουέ "in the
          // mountain Gelboue")
          (field(unitSense(env, us[1]), "place") === true || isGentilic(env, us[1])) &&
          agree(p, x) &&
          genOf(p) === genOf(x))) &&
      c === "D" &&
      (is(p, "N") ||
        // (a substantive adjective with its article: τῇ ἐρήμῳ)
        (is(x, "T") &&
          is(p, "A") &&
          !isParticiple(p) &&
          is(prev[pIdx + 1], "T") &&
          agree(prev[pIdx + 1], p))) &&
      caseOf(p) === "D" &&
      !isNameLike(env, p) &&
      noPost(p)
    ) {
      [h, sticky] = ["", false];
    } else if (
      // τοῦ βασιλέως Δαυείδ "of the king Dauid": a name in apposition to
      // the title before it shares the title's helper
      p &&
      is(x, "N") &&
      is(p, "N") &&
      caseOf(p) === c &&
      noPost(p) &&
      isNameLike(env, x) &&
      isAppositionTitle(env, p, x)
    ) {
      [h, sticky] = ["", false];
    } else if (
      // ἐν χειρὶ δούλου σου Μωυσῆ "in hand of your bondman Moyses": a name
      // after a person noun and its possessive is in apposition to it
      p &&
      u(p, "role") === "possessive" &&
      noPost(p) &&
      isNameLike(env, x) &&
      !lemmaIn(x, "θεός") &&
      (() => {
        const noun = prev[pIdx + 1];
        return (
          !!noun &&
          is(noun, "N") &&
          caseOf(noun) === c &&
          numOf(noun) === "S" &&
          noPost(noun) &&
          !isNameLike(env, noun) &&
          isPersonNoun(env, noun)
        );
      })()
    ) {
      [h, sticky] = ["", false];
    } else if (
      // τῶν παίδων σου τῶν προφητῶν "your servants the prophets": an
      // articular person noun after a person noun and its possessive, in its
      // case and number, is in apposition to it
      p &&
      u(p, "role") === "possessive" &&
      noPost(p) &&
      is(x, "T") &&
      (() => {
        const noun = prev[pIdx + 1];
        const nx = us[1];
        return (
          !!noun &&
          is(noun, "N") &&
          noPost(noun) &&
          isPersonNoun(env, noun) &&
          agree(noun, x) &&
          !!nx &&
          is(nx, "N") &&
          agree(x, nx) &&
          isPersonNoun(env, nx)
        );
      })()
    ) {
      [h, sticky] = ["", false];
    } else if (
      // ἤκουσα αὐτῶν λεγόντων "I heard them saying"
      p &&
      isParticiple(x) &&
      !is(p, "T") &&
      (isNominal(p) || T(u(p, "phrase"))) &&
      agree(p, x) &&
      noPost(p)
    ) {
      [h, sticky] = ["", false];
    } else if (
      // an apposition shares its name's helper: ἀπὸ Ἀβραὰμ τοῦ παιδός μου,
      // ἐπὶ τῷ θεῷ τῷ σωτῆρί μου; after a preposition a place's too: ἐν
      // Σούσοις τῇ πόλει "in Sousa the city", ἐν Ἰερουσαλήμ, πόλει τῇ ἁγίᾳ,
      // ἐν Βαμὰ τῇ ἐν Γαβαών "in Bama the [one] in Gabaon"
      p &&
      (isNameLike(env, p) || (is(p, "N") && lemmaIsCapital(lemma(p) as string))) &&
      // (θεός only before an articular apposition: not θεῷ, θεοῖς οἷς)
      !(lemmaIn(p, "θεός") && (c === "G" || !is(x, "T"))) &&
      (() => {
        const pb = prev[pIdx + 1];
        // (only ἐν and the like: ἐξ Αἰγύπτου νυκτός is "of night")
        const afterPrep = !!pb && is(pb, "PREP") && prepCase(lemma(pb)) === c && c === "D";
        // (a plural name, Σοῦσα, only after a preposition)
        if (!isNameLike(env, p) && !afterPrep) return false;
        const comma = u(p, "post") === ",";
        // (an indeclinable name before an article or a comma: not ἐν
        // Ἰερουσαλὴμ μεθύσματι, "in Ierousalem with intoxicant")
        // (or before its article + kin noun + possessive: Σεμεεὶ τοῦ ἀδελφοῦ
        // αὐτοῦ "Semeei his brother", Ἠλὰ τοῦ υἱοῦ αὐτοῦ)
        // (a genitive only: Ἰσαὰκ τῷ πατρὶ αὐτοῦ after εἶπεν is "to his father")
        const kinPoss =
          c === "G" &&
          caseOf(p) === false &&
          is(x, "T") &&
          lemmaIn(us[1], ...KIN_NOUNS) &&
          agree(x, us[1]) &&
          u(us[2], "role") === "possessive";
        if (!(
          caseOf(p) === c ||
          kinPoss ||
          (afterPrep && caseOf(p) === false && (is(x, "T") || comma))
        ))
          return false;
        const rest = us.slice(1);
        if (afterPrep && is(x, "T") && rest[0] && is(rest[0], "PREP")) return true;
        // (past an adjective or a reflexive: τῷ ἑαυτοῦ ἀρχιευνούχῳ)
        const noun = is(x, "T")
          ? rest.slice(0, Math.min(2, rest.length)).find((y) => !is(y, "T", "A", "F"))
          : x;
        return (
          !!noun &&
          is(noun, "N") &&
          (!isNameLike(env, noun) || (is(x, "T") && isGentilic(env, noun))) &&
          (isPersonNoun(env, noun) ||
            // (not a noun of time: ἐν Χωρὴβ τῇ ἡμέρᾳ "on the day")
            (afterPrep && field(unitSense(env, noun), key) === false))
        );
      })()
    ) {
      [h, sticky] = ["", false];
    } else if (
      // ἐν ὀργάνοις, νάβλαις, κινύραις "in instruments, lutes, lyres": an
      // anarthrous noun after a comma and a noun of its case, with no
      // conjunction, is the next of a list and shares its helper
      // (past the noun's possessive: περὶ τῶν ἀδελφῶν ὑμῶν, υἱῶν ὑμῶν)
      p &&
      is(x, "N") &&
      u(p, "post") === "," &&
      !isNameLike(env, x) &&
      // (not a noun before its own verb, ἄρχοντι, θανάτῳ θανατούσθω, nor
      // one with a helper of its own, ἐν στολῇ, βίᾳ "with violence")
      verbK < 0 &&
      own === false &&
      // (nor one opening a clause with δέ: κρίκον ἐν τῷ μυκτῆρι αὐτοῦ, ψελίῳ δὲ)
      !lemmaIn(us[1], ...POSTPOSITIVE) &&
      (listHelper = (() => {
        const qi = u(p, "role") === "possessive" ? pIdx + 1 : pIdx;
        const q = prev[qi];
        if (!q || !is(q, "N") || caseOf(q) !== c || isNameLike(env, q)) return false;
        if (q !== p && !noPost(q)) return false;
        // the helper on the start of q's phrase
        let k = qi;
        while (
          k + 1 < prev.length &&
          noPost(prev[k + 1]) &&
          caseOf(prev[k + 1]) === c &&
          is(prev[k + 1], "T", "A", "D")
        )
          k++;
        const hq = u(acc[acc.length - 1 - k], "helper");
        return typeof hq === "string" ? hq : false;
      })()) !== false
    ) {
      [h, sticky] = [listHelper as string, true];
    } else if (
      // τοῖς ἐν Βαιθσοὺρ καὶ τοῖς ἐν Ῥαμά "to the [ones] in Baithsour and to
      // the [ones] in Rhama": an article standing for persons, before its
      // preposition, after καί shares the helper of the like article before,
      // not the empty one of that article's preposition's object
      p &&
      lemmaIn(p, "καί") &&
      is(x, "T") &&
      u(x, "role") === "the-one" &&
      !!us[1] &&
      is(us[1], "PREP") &&
      (oneHelper = (() => {
        for (let m = pIdx + 1; m < prev.length; m++) {
          const y = prev[m];
          if (isStrongStop(u(y, "post") as string)) return false;
          if (
            is(y, "T") &&
            u(y, "role") === "the-one" &&
            caseOf(y) === c &&
            !!prev[m - 1] &&
            is(prev[m - 1], "PREP")
          ) {
            const hy = u(acc[acc.length - 1 - m], "helper");
            return typeof hy === "string" ? hy : false;
          }
        }
        return false;
      })()) !== false
    ) {
      [h, sticky] = [oneHelper as string, true];
    } else if (
      // "of the sea and the birds": a phrase joined by καί to one in the
      // same case shares its helper (not a phrase opening a clause of its own
      // after a comma: ἐν τῷ στόματι αὐτῶν, καὶ τῇ γλώσσῃ αὐτῶν ἐψεύσαντο)
      beforeKai &&
      caseOf(beforeKai) === c &&
      !(verbK >= 0 && !noPost(prev[pIdx + 1])) &&
      (lh = lastHelper.find(([k]) => k === c))
    ) {
      [h, sticky] = [lh[1], true];
    } else if (
      // γενοῦ ἐκείνου σοφώτερος "come to be wiser than that", ἄμμου παραλίας
      // βαρυτέρα "heavier than coastal sand": a genitive phrase right before
      // a comparative with no genitive after it (render moves it after)
      c === "G" &&
      is(x, "P", "D", "N", "I") &&
      noPost(x) &&
      !(p && (is(p, "T", "N", "A", "PREP") || T(u(p, "phrase"))) && noPost(p)) &&
      (cmpBefore = (() => {
        let k = 1;
        while (us[k] && is(us[k], "N", "A") && caseOf(us[k]) === "G" && noPost(us[k - 1])) k++;
        const cmp = us[k];
        return (
          !!cmp &&
          is(cmp, "A") &&
          isComparative(env, cmp) &&
          noPost(us[k - 1]) &&
          !(us[k + 1] && caseOf(us[k + 1]) === "G" && isNominal(us[k + 1]))
        );
      })())
    ) {
      [h, sticky] = ["than", false];
    } else if (
      // ἰσχυρότερα ὑμῶν "mightier than you", πικρότερον χολῆς "more bitter
      // than gall", μᾶλλον μαχαίρας "more than knife"; past εἰμί and its
      // subject pronoun (ἀσυνετώτερός εἰμι ὑμῶν, σοφώτερος εἶ σὺ τοῦ Δανιήλ);
      // not a partitive, an articular genitive after an articular comparative
      // (ἡ ἀνωτέρα τῶν πλευρῶν "the higher of the sides", τῷ πρεσβυτέρῳ τῆς
      // οἰκίας αὐτοῦ "the older of his house")
      c === "G" &&
      (cmpHelper = (() => {
        const k = prev.findIndex(
          (y) =>
            !(
              lemmaIn(y, "εἰμί", "οὐ", ...POSTPOSITIVE) ||
              (is(y, "P") && caseOf(y) === "N" && !lemmaIn(y, "αὐτός"))
            )
        );
        const cmp = k >= 0 ? prev[k] : undefined;
        if (!cmp || !isComparative(env, cmp) || !noPost(cmp)) return false;
        if (k > 0 && prev.slice(0, k).some((y) => !noPost(y))) return false;
        const articular = !!prev[k + 1] && is(prev[k + 1], "T") && agree(prev[k + 1], cmp);
        return articular && is(x, "T") ? "of" : "than";
      })()) !== false
    ) {
      [h, sticky] = [cmpHelper as string, true];
    } else if (
      // Ἐλιέζερ ὁ τοῦ Ζεχρεί "Eliezer the [one] of Zechrei": the genitive
      // of an article standing for a person is "of", whatever the verb takes
      c === "G" &&
      p &&
      is(p, "T") &&
      u(p, "role") === "the-one" &&
      caseOf(p) !== c &&
      noPost(p)
    ) {
      [h, sticky] = ["of", false];
    } else if (
      // ἐβασίλευσεν Ἰωαχὰς υἱὸς Εἰού "Ioachas son of Eiou reigned": a
      // genitive right after a kin noun is the noun's, not the verb's
      govField !== false &&
      c === "G" &&
      p &&
      caseOf(p) !== c &&
      ownsGenitive(
        p,
        (() => {
          // p's phrase: the article, possessive or name just before it
          const b = prev.slice(pIdx + 1, pIdx + 4);
          const t = b.findIndex((y) => is(y, "T"));
          return (t === -1 ? b.slice(0, 1) : b.slice(0, t + 2)).reverse();
        })()
      )
    ) {
      [h, sticky] = ["of", false];
    } else if (govField !== false) {
      [h, sticky] = [govField as string, true];
    } else if (verbAfter !== false && own === false) {
      [h, sticky] = [verbAfter, true];
    } else if (own !== false) {
      [h, sticky] = [own as string, true];
    } else if (is(x, "R")) {
      // a relative in its antecedent's case is attracted; a dative not
      // attracted is "to"
      const ante = prev.find((y) => is(y, "N", "A"));
      h = ante && caseOf(ante) === c ? "" : c === "G" ? "of" : "to";
      sticky = false;
    } else if (c === "G") {
      [h, sticky] = ["of", !(gov && (is(gov, "N") || T(u(gov, "phrase"))))];
    } else {
      [h, sticky] = ["to", true];
    }
    const articularInf = is(x, "T") && u(x, "role") === "infinitive";
    // (after a noun too the τοῦ + infinitive is a purpose: στήσονται ἐναντίον
    // τοῦ λαοῦ τοῦ λειτουργεῖν αὐτοῖς "to minister to them", ἔδωκα τὴν
    // καρδίαν μου τοῦ ἐκζητῆσαι "I gave my heart to seek out"; only a noun of
    // time keeps "of": καιρὸς τοῦ περιλαβεῖν "season of embracing")
    const timeNoun = (y: U): boolean => !!y && lemmaIn(y, ...TIME_NOUNS, "χρόνος");
    if (articularInf && h === "of" && !(gov && is(gov, "N") && (timeNoun(gov) || timeNoun(p))))
      h = "";
    prev.unshift(x);
    if (sticky) lastHelper = [[c as string, h], ...lastHelper.filter(([k]) => k !== c)];
    acc.push(
      uPlus(x, {
        helper: h,
        ...(cmpBefore ? { "cmp-before": true } : {}),
        gerund: articularInf && (h !== "" || (!!gov && (is(gov, "PREP") || advPrep) && gov === p)),
      })
    );
  }
  return possessiveFirst(acc);
}

// ---- Verse context (data/AGENTS.md rule 16a) --------------------------------------

/**
 * `assign-verse-context`: mark a third person verb joined by καί to an
 * earlier verb of the same sentence (kai-joined: it gets no pronoun), and a
 * relative pronoun whose nearest agreeing noun is a person (person-ante).
 */
function assignVerseContext(env: Env, units: Unit[]): Unit[] {
  const relativeVerbs = new Set<number | F>();
  // relatives with no antecedent that head the main verb's subject (mark-clauses)
  const relHeads = new Set<number | F>();
  // Each finite verb's expressed nominative subject words, by a first cut of
  // the clauses (mark-clauses on the words as they are now).
  const subjects = new Map<number | F, Unit[]>();
  {
    const v = markClauses(units);
    const n = v.length;
    for (let i = 0; i < n; i++) {
      const x = v[i];
      if (T(u(x, "rel-head"))) relHeads.add(u(x, "idx"));
      if (isFinite(x)) {
        const k = v.findIndex((y) => u(y, "cl") === u(x, "cl"));
        if (is(v[k], "R")) relativeVerbs.add(u(x, "idx"));
        subjects.set(
          u(x, "idx"),
          range(n).flatMap((k) => {
            const y = v[k];
            const p = k > 0 ? v[k - 1] : false;
            return u(y, "cl") === u(x, "cl") &&
              is(y, "N") &&
              !T(u(y, "speech")) &&
              (caseOf(y) === "N" || (isCaselessName(y) && !T(u(y, "prep-obj")))) &&
              !(p && is(p, "PREP"))
              ? [y]
              : [];
          })
        );
      }
    }
  }
  const subjectsOf = (v: Unit): Unit[] => subjects.get(u(v, "idx")) ?? [];
  const passive = (y: U): boolean =>
    tagField(tp(y), "voice") === "P" && !isActiveVoice(unitSense(env, y), tagField(tp(y), "tense"));
  const thingSubject = (v: Unit): boolean => {
    const s = subjectsOf(v);
    return (
      s.length > 0 &&
      s.every((y) => !isPersonNoun(env, y) && !isNameLike(env, y) && !lemmaIn(y, ...COLLECTIVES))
    );
  };
  const otherSubject = (x: Unit, v: Unit, rest: Unit[]): boolean => {
    const dativePronoun = (): U => {
      const y = rest.length > 0 ? rest[0] : false;
      const yp = y ? tagField(tp(y), "person") : false;
      return y && lemmaIn(y, "αὐτός") && caseOf(y) === "D" && (yp === false ? "3" : yp) === "3"
        ? y
        : false;
    };
    if (passive(x) && !passive(v)) {
      const y = dativePronoun();
      if (
        y &&
        subjectsOf(v).some((s) => {
          const g = nounGender(env, s);
          return (
            numOfStar(s) === numOf(y) &&
            (isMnAmbiguous(y) ? ["M", "N"] : [genOf(y)]).includes(g as string)
          );
        })
      ) {
        return true;
      }
    }
    if (lemmaIn(x, "εἰμί") && dativePronoun()) return true;
    return thingSubject(v) && field(unitSense(env, x), "actor") !== false;
  };
  const prev: Unit[] = []; // most recent first
  let verbBefore: Unit | F = false;
  let mainBefore: Unit | F = false;
  const acc: Unit[] = [];
  for (let ui = 0; ui < units.length; ui++) {
    let x = units[ui];
    const restUs = units.slice(ui + 1);
    const subjectVerb = mainBefore || verbBefore;
    // καὶ οὐκ ἐτεκνοποίει: past a negation
    const kai =
      prev.length > 0
        ? lemmaIn(prev[0], "οὐ", "μή") && prev.length > 1
          ? prev[1]
          : prev[0]
        : false;
    const xp = tagField(tp(x), "person");
    const vbp = verbBefore ? tagField(tp(verbBefore), "person") : false;
    if (
      isFinite(x) &&
      (xp === false ? "3" : xp) === "3" &&
      verbBefore &&
      kai &&
      // (or ἤ: ὃς ἂν εὔξηται εὐχὴν ἢ ἀξιώσῃ "or deem worthy")
      lemmaIn(kai, "καί", "ἤ") &&
      noPost(kai) &&
      // joined only to a verb of the same person and number
      tagField(tp(verbBefore), "number") === tagField(tp(x), "number") &&
      (vbp === false ? "3" : vbp) === "3" &&
      !otherSubject(x, subjectVerb as Unit, restUs)
    ) {
      x = uPlus(x, {
        "kai-joined": true,
        "kai-after-thing": thingSubject(subjectVerb as Unit) && !passive(x),
      });
    } else if (is(x, "R")) {
      // The relative's antecedent is the nearest noun of its number and
      // gender; "who" only when that noun is a person.
      const xx = x;
      const a = prev.find(
        (y) =>
          (is(y, "N") || T(u(y, "phrase"))) &&
          caseOf(y) !== false &&
          (isMnAmbiguous(xx) ||
            (numOf(y) === numOf(xx) && (genOf(y) === genOf(xx) || genOf(y) === false)))
      );
      // ὃν τρόπον, ᾗ δ’ ἂν ἡμέρᾳ: the relative's own noun after it
      const own = restUs.find((y) => !lemmaIn(y, "ἄν", "ἐάν", ...POSTPOSITIVE));
      const ownNoun = !!own && is(own, "N") && agree(x, own);
      if (
        !ownNoun &&
        ((a &&
          isPersonNoun(env, a) &&
          numOf(a) === numOf(x) &&
          (genOf(a) === genOf(x) || genOf(a) === false)) ||
          // Φαραὼ ὃς κάθηται: with no agreeing noun, an indeclinable name right before
          (!a &&
            prev.length > 0 &&
            isCaselessName(prev[0]) &&
            isPersonNoun(env, prev[0]) &&
            genOf(x) === "M" &&
            numOf(x) === "S") ||
          // (names joined by καί before a plural)
          (numOf(x) === "P" &&
            prev.length > 2 &&
            isNameLike(env, prev[0]) &&
            isPersonNoun(env, prev[0]) &&
            lemmaIn(prev[1], "καί") &&
            isNameLike(env, prev[2])) ||
          // τοὺς ἔχοντας ..., οἷς: a masculine or feminine participle with its article
          (() => {
            const p = prev.find(
              (y) =>
                (isParticiple(y) || is(y, "N")) &&
                caseOf(y) !== false &&
                numOf(y) === numOf(xx) &&
                genOf(y) === genOf(xx)
            );
            if (!(
              p &&
              isParticiple(p) &&
              numOf(p) === numOf(xx) &&
              ["M", "F"].includes(genOf(p) as string) &&
              genOf(p) === genOf(xx)
            )) {
              return false;
            }
            // the word before p (none when p opens the verse: no article)
            const pi = prev.indexOf(p);
            const t = pi + 1 < prev.length ? prev[pi + 1] : false;
            // (not an attributive one: τοὺς λόγους τοὺς ὄντας ... οὕς)
            const before = pi + 2 < prev.length ? prev[pi + 2] : false;
            return (
              t && is(t, "T") && agree(t, p) && !(before && is(before, "N") && agree(before, p))
            );
          })() ||
          // ὃς κρύπτει ἀδικήματα ζητεῖ, εἰσὶν οἵ: a masculine or feminine
          // relative with no antecedent heading the main verb's subject, or
          // right after εἰμί, is a person ("who")
          (["M", "F"].includes(genOf(x) as string) &&
            !hasAntecedent(prev, x) &&
            (relHeads.has(u(x, "idx")) ||
              // (not after a noun subject of εἰμί: οὗτοι οἱ λόγοι εἰσίν, οὕς)
              (prev.length > 0 &&
                lemmaIn(prev[0], "εἰμί") &&
                !hasAntecedent(
                  prev.slice(1).filter((y) => !is(y, "D")),
                  x
                )))))
      ) {
        x = uPlus(x, { "person-ante": true });
      }
    }
    prev.unshift(x);
    const stop = isStrongStop(u(x, "post") as string);
    // the last finite verb of the sentence, and the last one not in a
    // relative clause
    verbBefore = !stop && (isFinite(x) ? x : verbBefore);
    mainBefore = !stop && (isFinite(x) && !relativeVerbs.has(u(x, "idx")) ? x : mainBefore);
    acc.push(x);
  }
  return acc;
}

/**
 * `resolve-pronouns`: a third person singular oblique pronoun takes 'ante:
 * person when its nearest agreeing noun is a person, thing when it is not,
 * open where the slot is a person's but a thing is nearest. The verse before
 * (PREV_UNITS) is searched as data/literal/README.md says.
 */
/** The lemma of X's first word (a phrase's first). */
const refLemma = (x: Unit): unknown => {
  const r = (u(x, "refs") as Ref[])[0];
  return r.kind === "word" ? r.lemma : false;
};

function resolvePronouns(env: Env, units: Unit[], prevUnits: Unit[]): Unit[] {
  // A noun with its own third person possessive (τὸν παῖδα αὐτοῦ) is the
  // thing owned, never an antecedent.
  const possessedSet = (us: Unit[]): Set<Unit> => {
    const h = new Set<Unit>();
    for (let k = 0; k + 1 < us.length; k++) {
      if (
        u(us[k + 1], "role") === "possessive" &&
        lemmaIn(us[k + 1], "αὐτός", "ἑαυτοῦ") &&
        // (not the name phrase Κυρίῳ θεῷ αὐτῶν, whose Κύριος owns nothing)
        !(T(u(us[k], "phrase")) && lemmaIn(us[k], "θεός") && refLemma(us[k]) === "κύριος")
      )
        h.add(us[k]);
    }
    // τὸ ὄνομα τοῦ υἱοῦ αὐτοῦ: the noun a genitive owned noun depends on is
    // not the owner either
    const rev = [...us].reverse();
    for (let k = 0; k < rev.length; k++) {
      const y = rev[k];
      if (h.has(y) && caseOf(y) === "G") {
        const head = rev.slice(k + 1).find((z) => !is(z, "T"));
        // (not a name it is in apposition to)
        if (head && is(head, "N") && !isPersonNoun(env, head)) h.add(head);
      }
    }
    return h;
  };
  const owned = possessedSet([...prevUnits, ...units]);
  const isPerson = (y: U): boolean =>
    // a person noun, or a pronoun already resolved to one
    lemmaIn(y, "αὐτός")
      ? u(y, "ante") === "person"
      : (is(y, "A") || isParticiple(y)) && !T(u(y, "phrase"))
        ? ["M", "F"].includes(genOf(y) as string)
        : isPersonNoun(env, y);
  const possessedNoun = (us: Unit[], prev: Unit[], x: Unit): U => {
    if (T(u(x, "moved"))) {
      const rest = us.slice(1);
      return rest.slice(0, Math.min(3, rest.length)).find((y) => is(y, "N"));
    }
    return prev.length > 0 && (is(prev[0], "N", "A") || T(u(prev[0], "phrase"))) ? prev[0] : false;
  };
  const slot = (us: Unit[], prev: Unit[], x: Unit): string => {
    const p = prev.length > 0 ? prev[0] : false;
    if (u(x, "role") === "possessive") {
      const noun = possessedNoun(us, prev, x);
      const o = noun ? field(unitSense(env, noun), "owner") : false;
      return o === "person" ? "owner" : o === "body" ? "body" : "thing";
    }
    // Γολιάθ ὄνομα αὐτῷ "name to him"
    if (caseOf(x) === "D" && p && lemmaIn(p, "ὄνομα") && genOf(x) !== "F") return "owner";
    if (u(x, "role") === "inf-subject") return "subject";
    if (caseOf(x) === "D" && !(p && is(p, "PREP")) && !(p && lemmaIn(p, "ὅμοιος", "ἴσος")))
      return "person";
    if (caseOf(x) === "G" && p && lemmaIn(p, "μετά", "περί") && is(p, "PREP")) return "person";
    // the object of a verb done to persons
    if (caseOf(x) === "A" && p && is(p, "V") && field(unitSense(env, p), "object") !== false)
      return "person";
    return "thing";
  };
  // Never an antecedent (round 6): a noun of a time phrase (εἰς τὸν αἰῶνα τὸ
  // ἔλεος αὐτοῦ), one addressed (αἰνεῖτε αὐτόν, ἥλιος καὶ σελήνη· αἰνεῖτε
  // αὐτόν), a one-word heading opening the verse (Δάλεθ.)
  const notAntecedent = (us: readonly Unit[]): Set<Unit> => {
    const h = new Set<Unit>();
    us.forEach((y, k) => {
      if (lemmaIn(y, "αἰών")) {
        let m = k - 1;
        while (m >= 0 && (is(us[m], "T") || lemmaIn(us[m], "αἰών"))) m--;
        if (m >= 0 && is(us[m], "PREP")) h.add(y);
      }
      if (caseOf(y) === "V") h.add(y);
      // (a nominative set off by a comma right after a second person
      // imperative and its pronoun: αἰνεῖτε αὐτόν, ἥλιος)
      if (caseOf(y) === "N" && is(y, "N")) {
        const s0 = k > 0 && is(us[k - 1], "T") ? k - 1 : k;
        const c = s0 - 1;
        if (
          c >= 0 &&
          u(us[c], "post") === "," &&
          us
            .slice(Math.max(0, c - 2), c + 1)
            .some((z) => isFinite(z) && mood(z) === "M" && tagField(tp(z), "person") === "2")
        )
          h.add(y);
      }
      if (k === 0 && us.length > 1 && is(y, "N") && isStrongStop(u(y, "post") as string)) h.add(y);
    });
    return h;
  };
  const excluded = new Set([...notAntecedent(prevUnits), ...notAntecedent(units)]);
  // No antecedent for a thing's slot (R6.2): Κύριος after ἔναντι/ἐναντίον/
  // ἐνώπιον (ἔναντι Κυρίου ... τὸ αἷμα αὐτοῦ), a name after οἱ υἱοί (οἱ υἱοὶ
  // Ἀαρὼν ... τὸ αἷμα αὐτοῦ)
  const notThing = (us: readonly Unit[]): Set<Unit> => {
    const h = new Set<Unit>();
    us.forEach((y, k) => {
      const p = k > 0 ? us[k - 1] : false;
      const pp = k > 1 ? us[k - 2] : false;
      const gov = p && is(p, "T") ? pp : p;
      if (
        (lemmaIn(y, "κύριος", "θεός") || refLemma(y) === "κύριος") &&
        gov &&
        lemmaIn(gov, "ἔναντι", "ἐναντίον", "ἐνώπιον", "ἀπέναντι", "κατέναντι")
      )
        h.add(y);
      if (isNameLike(env, y) && p && lemmaIn(p, "υἱός") && numOf(p) === "P") h.add(y);
    });
    return h;
  };
  const excludedForThing = new Set([...notThing(prevUnits), ...notThing(units)]);
  // ὁ ἄνομος, τῷ ἀνόμῳ, ὁ ποιῶν: a masculine adjective or participle with its
  // article and no noun is a person (R6.5); so a feminine participle (ἡ
  // τίκτουσα). Not a feminine adjective (ἡ ἑβδόμη of a day), not after its
  // noun (attributive), not an ordinal; a genitive or dative article is also
  // neuter, so there only a listed adjective of persons.
  const substantives = (us: readonly Unit[]): Set<Unit> => {
    const h = new Set<Unit>();
    us.forEach((y, k) => {
      const t = k > 0 ? us[k - 1] : false;
      const nx = k + 1 < us.length ? us[k + 1] : false;
      const g = genOf(y);
      if (
        (is(y, "A") || isParticiple(y)) &&
        !isNumeral(y) &&
        !lemmaIn(y, "πᾶς", "ὅλος", "ἅπας", ...ORDINALS) &&
        t &&
        is(t, "T") &&
        agree(t, y) &&
        caseOf(y) !== false &&
        !(nx && is(nx, "N", "A") && agree(nx, y)) &&
        // (not after its noun: τράχηλός σου, ὁ ᾠκοδομημένος)
        !(() => {
          let m = k - 2;
          while (m >= 0 && u(us[m], "role") === "possessive") m--;
          const b = m >= 0 ? us[m] : false;
          return b && is(b, "N") && agree(b, y);
        })() &&
        g === "M" &&
        (["N", "A"].includes(caseOf(y) as string) || lemmaIn(y, ...PERSON_ADJECTIVES))
      )
        h.add(y);
    });
    return h;
  };
  const substs = new Set([...substantives(prevUnits), ...substantives(units)]);
  const prev: Unit[] = []; // most recent first
  const acc: Unit[] = [];
  for (let ui = 0; ui < units.length; ui++) {
    let x = units[ui];
    const us = units.slice(ui);
    const xp = tagField(tp(x), "person");
    if (
      lemmaIn(x, "αὐτός", "ἑαυτοῦ") &&
      !["intensive", "same"].includes(u(x, "sense") as string) &&
      (xp === false ? "3" : xp) === "3" &&
      numOf(x) === "S" &&
      caseOf(x) !== false &&
      caseOf(x) !== "N"
    ) {
      const xx = x;
      const gs: (string | F)[] = isMnAmbiguous(x) ? ["M", "N"] : [genOf(x)];
      const sl = slot(us, prev, x);
      // τὸ αἷμα αὐτοῦ, ἡ κεφαλὴ αὐτοῦ of a victim: the possessive of its
      // blood, fat, skin, meat or head passes over Κύριος after ἔναντι and a name after οἱ υἱοί
      const thingOfVictim =
        u(x, "role") === "possessive" &&
        (() => {
          const noun = prev.length > 0 ? prev[0] : false;
          return (
            !!noun && is(noun, "N") && lemmaIn(noun, "αἷμα", "στέαρ", "δέρμα", "κρέας", "κεφαλή")
          );
        })();
      // δεκτὸν αὐτῷ "acceptable to him": the adjective a dative depends on
      const predicated: U =
        caseOf(x) === "D" && prev.length > 0 && is(prev[0], "A") && !isNumeral(prev[0])
          ? prev[0]
          : false;
      // a reflexive points to its clause's subject, which may follow it
      let pool = [
        ...prev,
        ...(lemmaIn(x, "ἑαυτοῦ")
          ? us.slice(1).filter((y) => caseOf(y) === "N" || caseOf(y) === false)
          : []),
      ];
      // ὁ αἴρων τὰ σκεύη αὐτοῦ: a participle is no antecedent of a pronoun
      // in its own phrase (no finite verb, punctuation or participle between)
      const ownParticiple = (y: Unit): boolean => {
        if (!isParticiple(y)) return false;
        const k = prev.indexOf(y);
        return (
          k >= 0 && prev.slice(0, k + 1).every((z, m) => m === k || (noPost(z) && !is(z, "V")))
        );
      };
      const agreesAny = (y: U, all: boolean): boolean => {
        if (!y) return false;
        if (substs.has(y as Unit) && ownParticiple(y as Unit)) return false;
        const g = nounGender(env, y);
        return (
          (is(y, "N") ||
            T(u(y, "phrase")) ||
            substs.has(y as Unit) ||
            (lemmaIn(y, "αὐτός") &&
              (u(y, "ante") === "person" || (u(y, "ante") === "thing" && !isMnAmbiguous(y))))) &&
          !owned.has(y as Unit) &&
          (all || !excluded.has(y as Unit)) &&
          !(thingOfVictim && excludedForThing.has(y as Unit)) &&
          numOfStar(y) === "S" &&
          gs.includes(g)
        );
      };
      const agrees = (y: U): boolean => agreesAny(y, false);
      const ownSubject = (y: Unit): boolean =>
        !lemmaIn(xx, "ἑαυτοῦ") &&
        caseOf(y) === "N" &&
        (caseOf(xx) === "A" || caseOf(xx) === "D") &&
        u(xx, "role") !== "possessive" &&
        T(u(y, "cl")) &&
        u(y, "cl") === u(xx, "cl");
      const stretch: Unit[] = [];
      for (const y of prev) {
        if (noPost(y)) stretch.push(y);
        else break;
      }
      pool = pool.filter((y) => !(ownSubject(y) && stretch.includes(y)));
      // a person's slot passes over a place for an agreeing noun before it
      // (πρὸς Ἀβειγαίαν εἰς Κάρμηλον καὶ ἐλάλησαν αὐτῇ "to her")
      // A reflexive's antecedent is its clause's subject (R6.8): a nominative
      // noun, participle or αὐτός of its clause, before or after it (φορεῖον
      // ἐποίησεν ἑαυτῷ ὁ βασιλεύς "to himself"; ἀναστὰς ... κατὰ τῆς ἑαυτοῦ
      // ζωῆς; καὶ αὐτὴ ... ἐν ἑαυτῇ "in herself")
      const stretchAfter = (() => {
        const k = us.findIndex((y) => !noPost(y));
        return us.slice(1, k < 0 ? us.length : k + 1);
      })();
      const reflCands = lemmaIn(x, "ἑαυτοῦ")
        ? [...prev, ...stretchAfter].filter(
            (y) =>
              u(y, "cl") === u(xx, "cl") &&
              (caseOf(y) === "N" ||
                // (an indeclinable name, not one after a noun: ὁ οἶκος Ἰούδα)
                (caseOf(y) === false &&
                  isNameLike(env, y) &&
                  !(() => {
                    const all = [...units];
                    const k = all.indexOf(y);
                    return k > 0 && is(all[k - 1], "N");
                  })())) &&
              numOfStar(y) === "S" &&
              u(y, "role") !== "possessive" &&
              (agrees(y) || ((isParticiple(y) || lemmaIn(y, "αὐτός")) && gs.includes(genOf(y))))
          )
        : [];
      // (one in its own stretch first: καί γε ἐμὲ κέχρικεν ὁ οἶκος Ἰούδα ἐφ’
      // ἑαυτόν; else a person before a thing: ἀναστὰς δὲ Ἀβραὰμ τὸ πρωί ...
      // παρέλαβεν δὲ μεθ’ ἑαυτοῦ)
      const inStretch = reflCands.filter((y) => stretchAfter.includes(y) || stretch.includes(y));
      const personish = (y: Unit): boolean =>
        isPerson(y) ||
        ((isParticiple(y) || lemmaIn(y, "αὐτός")) && ["M", "F"].includes(genOf(y) as string));
      const reflSubject = inStretch[0] ?? reflCands.find(personish) ?? reflCands[0];
      // (δεκτὸν αὐτῷ "acceptable to him": not the thing the adjective is said
      // of, but a person of the verse or the verse before)
      const predicatedPerson = predicated
        ? (pool.find((y) => agrees(y) && isPerson(y)) ??
          [...prevUnits].reverse().find((y) => agrees(y) && isPerson(y)))
        : undefined;
      const inVerse =
        reflSubject ??
        predicatedPerson ??
        (sl === "person" ? pool.find((y) => agrees(y) && !isPlace(env, y)) : undefined) ??
        pool.find(agrees);
      const revPrev = [...prevUnits].reverse();
      const prevPerson =
        !inVerse &&
        !lemmaIn(x, "ἑαυτοῦ") &&
        (["person", "owner", "subject", "body"].includes(sl) || genOf(x) === "F") &&
        (() => {
          const b = revPrev.find(agrees);
          return b && isPerson(b) ? b : false;
        })();
      const a: U =
        inVerse ||
        prevPerson ||
        (() => {
          const t =
            !lemmaIn(x, "ἑαυτοῦ") &&
            units.every((y) => !isFinite(y) || tagField(tp(y), "person") === "2") &&
            units.some(isFinite) &&
            !units.some((y) => isParticiple(y) && caseOf(y) === "N") &&
            revPrev.find(agrees);
          const both = [...prevUnits, ...units];
          return t &&
            !isPerson(t) &&
            !both.some(
              (y) =>
                T(u(y, "speech")) ||
                (is(y, "P", "F") && ["1", "2"].includes(tagField(tp(y), "person") as string))
            ) &&
            !both.some(
              (y) =>
                (is(y, "N") || T(u(y, "phrase"))) &&
                isPersonNoun(env, y) &&
                (genOf(y) === false || gs.includes(genOf(y)))
            )
            ? t
            : false;
        })();
      if (
        a &&
        a === reflSubject &&
        (isParticiple(a) || lemmaIn(a, "αὐτός")) &&
        ["M", "F"].includes(genOf(a) as string)
      )
        x = uPlus(x, { ante: "person" });
      else if (a && isPerson(a)) x = uPlus(x, { ante: "person" });
      else if (sl === "owner") x = uPlus(x, { ante: "person" });
      else if (a && sl === "person" && pool.includes(a as Unit))
        x = uPlus(x, { ante: "open", "pronoun-open": true });
      else if (
        a &&
        sl === "body" &&
        // (any person named, a vocative too)
        [...prev, ...prevUnits].some((y) => agreesAny(y, true) && isPerson(y))
      ) {
        x = uPlus(x, { ante: "open", "pronoun-open": true });
      } else if (a) x = uPlus(x, { ante: "thing" });
      else if (genOf(x) === "F" && sl === "thing") x = uPlus(x, { ante: "open" });
    }
    prev.unshift(x);
    acc.push(x);
  }
  return acc;
}

// ---- Noun phrases --------------------------------------------------------------------

/**
 * `nom?`: X can be (part of) a subject: nominative, or with DEFINITE false
 * a neuter accusative; an indeclinable name with no article. A participle
 * or adjective only after its article (or πᾶς, a numeral ...).
 */
export function isNom(x: U, definite: boolean, prev?: U): boolean {
  if (!(x && (isNominal(x) || T(u(x, "phrase"))))) return false;
  const role = u(x, "role");
  if (role === "possessive" || role === "inf-subject") return false;
  // a vocative's apposition, a genitive absolute's or an infinitive's
  // subject is not the verb's
  if (
    T(u(x, "vocative")) ||
    T(u(x, "gabs-subj")) ||
    T(u(x, "inf-np")) ||
    T(u(x, "gabs")) ||
    T(u(x, "prep-obj"))
  ) {
    return false;
  }
  if (!(
    !(isParticiple(x) || (is(x, "A") && !T(u(x, "phrase")))) ||
    (prev && is(prev, "T") && agree(prev, x)) ||
    lemmaIn(x, "πᾶς") ||
    lemmaIn(x, "οὐδείς", "οὐθείς", "μηδείς", "ἕκαστος") ||
    (isNumeral(x) && caseOf(x) === "N") ||
    (prev && lemmaIn(prev, "πᾶς", "ἅπας") && agree(prev, x)) ||
    T(u(x, "moved")) ||
    T(u(x, "subst"))
  )) {
    return false;
  }
  return (
    caseOf(x) === "N" ||
    T(u(x, "subst")) ||
    (is(x, "N") && caseOf(x) === false) ||
    (!definite && caseOf(x) === "A" && genOf(x) === "N" && !T(u(x, "case-fixed")))
  );
}

/** `np-word?`: X can be a word of a noun phrase in case WANT ("N": isNom). */
function isNpWord(x: U, want: string, definite: boolean, prev?: U): boolean {
  if (want === "N") return isNom(x, definite, prev);
  if (!(x && (isNominal(x) || T(u(x, "phrase"))))) return false;
  const role = u(x, "role");
  if (role === "possessive" || role === "inf-subject") return false;
  if (!(
    !(isParticiple(x) || (is(x, "A") && !T(u(x, "phrase")))) ||
    (prev && is(prev, "T") && agree(prev, x)) ||
    lemmaIn(x, "πᾶς") ||
    T(u(x, "moved")) ||
    (isNumeral(x) && caseOf(x) === want) ||
    (prev && lemmaIn(prev, "πᾶς", "ἅπας") && agree(prev, x))
  )) {
    return false;
  }
  return caseOf(x) === want || (is(x, "N") && caseOf(x) === false);
}

export const movedPossessive = (y: U): boolean =>
  ["possessive", "post-demonstrative"].includes(u(y, "role") as string) && T(u(y, "moved"));

/** A word that can open a participle's object: an oblique nominal, a moved possessive, a caseless name. */
const isPcompWord = (x: U): boolean =>
  (!!x &&
    (isNominal(x) || T(u(x, "phrase"))) &&
    ["A", "D"].includes(caseOf(x) as string) &&
    !is(x, "R") &&
    !isParticiple(x) &&
    u(x, "role") !== "inf-subject") ||
  movedPossessive(x) ||
  isCaselessName(x);

/** `np-noun`: the first word from K that is not an article or a moved possessive. */
export function npNoun(span: Unit[], k: number): U {
  return span.slice(Math.min(k, span.length)).find((y) => !(is(y, "T", "A") || movedPossessive(y)));
}

/** `phrase-before`: the word before the noun phrase that K is in. */
export function phraseBefore(span: Unit[], k: number): U {
  for (let m = k - 1; ; m--) {
    const y = m >= 0 ? span[m] : false;
    if (y && (is(y, "T", "A") || movedPossessive(y))) continue;
    return y;
  }
}

/** What scan-np found: [end (exclusive), coordinated?, head, starts], or the symbol name-oblique. */
export type Np = [number, boolean, Unit, number[]] | "name-oblique" | F;

export interface ScanOptions {
  noGenitive?: boolean;
  want?: string;
  cl?: number | F;
  copula?: boolean;
  env?: Env | F;
  /**
   * The finite verb whose subject this is, when an articular participle head
   * may take its object (round 5, R5.1): not when the participle is the
   * verb's own lemma (ἀροτριάσει ὁ ἀροτριῶν τὴν γῆν: the verb's object).
   */
  participleObject?: Unit | F;
}

/**
 * `scan-np`: the whole noun phrase in case WANT starting at J, in the span's
 * current order: its head with article, adjectives, genitives, possessives,
 * attributive phrases, an agreeing participle with its complements, an
 * apposition, and members joined by καί, all inside clause CL (when given).
 */
export function scanNp(
  span: Unit[],
  j: number,
  definite: boolean,
  {
    noGenitive = false,
    want = "N",
    cl = false,
    copula = false,
    env = false,
    participleObject = false,
  }: ScanOptions = {}
): Np {
  const at = (k: number): U => (k >= 0 && k < span.length ? span[k] : false);
  const inCl = (x: U): boolean => !!x && (cl === false || u(x, "cl") === cl);
  const word = (x: U, p: U): boolean => inCl(x) && isNpWord(x, want, definite, p);
  let k = j;
  let state = "pre";
  let coord = false;
  let head: Unit | F = false;
  let starts = [j];
  let arth = false;
  // inside a genitive right after a kin noun (υἱὸς τοῦ Βεώρ), which stays
  // in the phrase even when the verb takes a genitive
  let kinGen = false;
  for (;;) {
    const x = at(k);
    const p = at(k - 1);
    const nx = at(k + 1);
    const done = (): Np => (head ? [k, coord, head, [...starts].reverse()] : false);
    if (state === "pre") {
      if (!inCl(x)) return done();
      // a possessive already moved before its noun: "their adornment"
      if (movedPossessive(x)) {
        k++;
        continue;
      }
      // an interrogative, relative or the first word of direct speech
      // begins a new clause
      if (k === j && (is(x, "I", "R") || T(u(x, "speech")))) return false;
      if (!word(x, p)) return done();
      // οἱ ἐν τῇ οἰκίᾳ "the [ones] in the house": the article is the head
      if (is(x, "T") && u(x, "role") === "the-one" && is(nx, "PREP") && inCl(nx)) {
        k++;
        state = "attr";
        head = head || (x as Unit);
        arth = true;
        continue;
      }
      if (
        // (a numeral phrase too: δέκα ὀκτὼ χιλιάδες "eighteen thousands")
        (!T(u(x, "phrase")) || isNumeral(x)) &&
        ((is(x, "T") && nx) ||
          (is(x, "D") && word(nx, x)) ||
          (is(x, "A") &&
            nx &&
            ((is(nx, "T") && agree(x, nx)) ||
              word(nx, x) ||
              // πᾶς αὐτῶν ὁ κόσμος, the possessive moved forward
              (u(nx, "role") === "possessive" &&
                T(u(nx, "moved")) &&
                (() => {
                  const noun = npNoun(span, k + 1);
                  return noun && agree(x, noun);
                })()))))
      ) {
        arth = arth || is(x, "T");
        k++;
        continue;
      }
      arth = arth || !!(p && is(p, "T") && agree(p, x));
      head = head || (x as Unit);
      k++;
      state = "post";
      continue;
    }
    if (state === "post") {
      if (!inCl(x)) return done();
      const xu = x as Unit;
      // αἱ ἡμέραι τοῦ τεκεῖν αὐτήν: a genitive articular infinitive goes
      // with the noun before it, with its own subject and object words
      if (
        is(x, "T") &&
        u(x, "role") === "infinitive" &&
        caseOf(x) === "G" &&
        want !== "G" &&
        // (not the verb's genitive: ἐμπλησθήσεται ἡ γῆ τοῦ γνῶναι)
        !noGenitive &&
        (() => {
          for (let m = k + 1; ; m++) {
            const y = at(m);
            if (!y) return false;
            if (lemmaIn(y, "μή") || u(y, "role") === "inf-subject") continue;
            return isInfinitive(y) && T(u(y, "gerund"));
          }
        })()
      ) {
        let m = k + 1;
        for (;;) {
          const y = at(m);
          if (
            inCl(y) &&
            (lemmaIn(y, "μή") ||
              isInfinitive(y) ||
              u(y, "role") === "inf-subject" ||
              T(u(y, "inf-np")))
          ) {
            m++;
          } else break;
        }
        k = m;
        continue;
      }
      if (
        env &&
        isCaselessName(head) &&
        p === head &&
        (() => {
          const noun = npNoun(span, k);
          return (
            noun &&
            is(noun, "N") &&
            caseOf(noun) !== false &&
            caseOf(noun) !== want &&
            // (a name is singular; an apposition has its article; a genitive
            // is the verb's)
            numOf(noun) !== "P" &&
            caseOf(noun) !== "G" &&
            span
              .slice(k, span.indexOf(noun as Unit) >= k ? span.indexOf(noun as Unit) : span.length)
              .some((y) => is(y, "T")) &&
            !isNameLike(env, noun) &&
            isPersonNoun(env, noun)
          );
        })()
      ) {
        return "name-oblique";
      }
      // a genitive belongs to the phrase, unless the verb takes a genitive
      // object (NO-GENITIVE) nor after a name with εἰμί
      // (one genitive phrase: its article and adjectives, or a title in
      // apposition, Ἀχὰζ βασιλέως Ἰούδα; not a possessive, not a second
      // genitive, οἱ υἱοὶ Ἰσραὴλ Κυρίου)
      if (u(x, "role") === "possessive") kinGen = false;
      else if (
        caseOf(x) === "G" &&
        p &&
        noPost(p) &&
        (ownsGenitive(p, span.slice(Math.max(j, k - 3), k - 1)) ||
          (kinGen && (is(p, "T", "A") || (is(x, "N") && lemmaIn(x, ...KIN_NOUNS, ...TITLE_NOUNS)))))
      ) {
        kinGen = true;
      } else kinGen = false;
      if (
        (!noGenitive || kinGen) &&
        !(copula && head && T(tagField(tp(head), "indeclinable"))) &&
        // (a pronoun has no genitive; but a later member's noun has)
        !(() => {
          const w = coord ? p : head;
          return is(w, "P", "F") && u(w, "role") !== "possessive";
        })() &&
        caseOf(x) === "G" &&
        (isNominal(x) || T(u(x, "phrase"))) &&
        !is(x, "R") &&
        // (not the article of a τοῦ + infinitive of purpose)
        !(is(x, "T") && u(x, "role") === "infinitive") &&
        // (a possessive moved before its own genitive noun only)
        (u(x, "role") !== "possessive" ||
          (T(u(x, "moved")) &&
            (() => {
              const y = span.slice(k + 1).find((y) => u(y, "role") !== "absorbed");
              return y && caseOf(y) === "G" && is(y, "N", "A");
            })())) &&
        // in a genitive phrase, only a noun (τῶν υἱῶν Χέτ)
        (want !== "G" || is(x, "N"))
      ) {
        k++;
        continue;
      }
      if (
        ["possessive", "post-demonstrative"].includes(u(x, "role") as string) &&
        !T(u(x, "moved"))
      ) {
        k++;
        continue;
      }
      // οἱ Λευεῖται αὐτοί: the intensive goes with its noun
      if (
        T(u(x, "intensive-person")) &&
        !T(u(x, "intensive-subject")) &&
        caseOf(x) === want &&
        is(p, "N")
      ) {
        k++;
        continue;
      }
      if (u(x, "role") === "attributive") {
        k++;
        state = "attr";
        continue;
      }
      // σὰρξ κινουμένη ἐπὶ τῆς γῆς: an anarthrous participle agreeing with
      // an anarthrous common noun, with its complements
      // (so does one moved after its articular noun: οἱ ἐμβάλλοντες αὐτοὺς
      // ὑπηρέται "the underlings throwing them in", #224)
      if (T(u(x, "attr-part")) && caseOf(x) === want && agree(head, x)) {
        k++;
        state = "pcomp";
        continue;
      }
      if (
        isParticiple(x) &&
        caseOf(x) === want &&
        agree(head, x) &&
        !arth &&
        is(head, "N") &&
        !T(tagField(tp(head), "indeclinable")) &&
        !T(u(x, "moved")) &&
        // (after a name it is adverbial: ἠρνήσατο Σάρρα λέγουσα)
        !(env && isNameLike(env, head))
      ) {
        k++;
        state = "pcomp";
        continue;
      }
      // an articular participle heading the phrase takes its object along: οἱ
      // ζητοῦντες τὴν ψυχήν μου, οἱ κατοικοῦντες Χανάαν (round 5, R5.1)
      if (
        p &&
        ((participleObject && !lemmaIn(p, lemma(participleObject) as string)) ||
          T(u(p, "own-object"))) &&
        // (also a later member's: οἱ φοβούμενοί σε καὶ οἱ γινώσκοντες τὰ μαρτύριά σου)
        (p === head || coord) &&
        arth &&
        isParticiple(p) &&
        caseOf(p) === want &&
        tagField(tp(p), "voice") !== "P" &&
        isPcompWord(x)
      ) {
        state = "pobj";
        continue;
      }
      // a substantival participle's complements: τῶν εἰσπορευομένων εἰς τὴν πόλιν
      if (
        isParticiple(p) &&
        is(x, "PREP") &&
        at(k - 2) &&
        is(at(k - 2), "T") &&
        // (ὁ ἀφηγούμενος "the [one] heading" is a title: the phrase is the verb's)
        // ponytail: a word list; extend it when a diff shows a title participle
        !lemmaIn(p, "ἀφηγέομαι", "ἡγέομαι")
      ) {
        state = "pcomp";
        continue;
      }
      // τῶν πετεινῶν καὶ τῶν κτηνῶν: genitives joined by καί stay with the
      // phrase they follow
      if (
        lemmaIn(x, "καί") &&
        p &&
        caseOf(p) === "G" &&
        want !== "G" &&
        inCl(nx) &&
        caseOf(nx) === "G" &&
        is(nx, "T", "N", "A")
      ) {
        k++;
        continue;
      }
      // a name in apposition right after its title stays in the title's
      // phrase: ἦν ὁ βασιλεὺς Σαλωμὼν βασιλεύων "the king Salomon was reigning"
      if (
        env &&
        p === head &&
        is(x, "N") &&
        caseOf(x) === want &&
        isNameLike(env, x) &&
        isAppositionTitle(env, head, x)
      ) {
        k++;
        continue;
      }
      // πάντες οἱ ὑπολελιμμένοι λαοί, οἱ ἐκπορευόμενοι Κίτιοι: an articular
      // participle before its noun (round 5b, R5.1)
      if (
        p === head &&
        arth &&
        isParticiple(head) &&
        noPost(head) &&
        is(x, "N") &&
        // (ὡς ὁ ὑπνῶν Κύριος: the divine name is its own subject)
        !lemmaIn(x, "κύριος", "θεός") &&
        caseOf(x) === want &&
        agree(head, x)
      ) {
        head = xu;
        k++;
        continue;
      }
      // ὁ βασιλεὺς ὁ τοῦ βορρᾶ, ὁ βασιλεὺς ὁ Χαλδαίων: an article agreeing
      // with the head before a genitive; ἡ ἀρχὴ ἡ πρώτη: before an adjective
      // (round 5b, R5.2)
      if (
        is(p, "N") &&
        caseOf(p) === want &&
        is(x, "T") &&
        caseOf(x) === want &&
        agree(x, p) &&
        inCl(nx) &&
        noPost(p) &&
        ((caseOf(nx) === "G" && is(nx, "T", "N")) ||
          (is(nx, "A") && !isParticiple(nx) && caseOf(nx) === want && agree(x, nx)))
      ) {
        k += 2;
        while (
          inCl(at(k)) &&
          caseOf(at(k)) === "G" &&
          is(at(k), "T", "N", "A") &&
          noPost(at(k - 1))
        )
          k++;
        continue;
      }
      // λαοὶ πάντες: πᾶς after its noun (R5.2)
      if (
        p === head &&
        is(head, "N") &&
        lemmaIn(x, "πᾶς", "ἅπας") &&
        caseOf(x) === want &&
        agree(head, x) &&
        noPost(head)
      ) {
        k++;
        continue;
      }
      // οἱ υἱοὶ Ἰσραὴλ οἱ εὑρεθέντες: an article and participle agreeing
      // with the head after its genitive (round 5b, R5.1)
      if (
        !copula &&
        is(x, "T") &&
        caseOf(x) === want &&
        is(head, "N") &&
        // (not οἱ ὄντες πρότεροι ὑμῶν, with its predicate)
        !lemmaIn(nx, "εἰμί") &&
        agree(x, head) &&
        isParticiple(nx) &&
        inCl(nx) &&
        caseOf(nx) === want &&
        agree(x, nx) &&
        p !== head &&
        (caseOf(p) === "G" ||
          // (καὶ πᾶς ὁ λαὸς οἱ εἰσελθόντες: after the last member, agreeing
          // with the whole, R5.2)
          (coord && is(p, "N") && caseOf(p) === want && !agree(x, p)))
      ) {
        // (one prepositional phrase, or an active one's object: οἱ δόντες
        // τὴν ἰσχὺν αὐτοῦ; nothing more, the rest is the verb's)
        k += 2;
        state =
          is(at(k), "PREP") && inCl(at(k))
            ? "attr"
            : tagField(tp(nx), "voice") === "A" && isPcompWord(at(k))
              ? "pobj"
              : "post";
        continue;
      }
      // an apposition: Ἰακὼβ ὁ υἱὸς αὐτοῦ, Ἀβιμέλεχ βασιλεὺς Γεράρων
      // (with a copula only after a name, article first)
      if (
        (!copula ||
          (env &&
            isNameLike(env, head) &&
            !lemmaIn(head, "θεός") &&
            (is(x, "T") || (u(x, "role") === "possessive" && T(u(x, "moved")) && is(nx, "T"))))) &&
        is(head, "N", "P") &&
        // an apposition names a person (Κύριον | τὰς πόλεις is the object)
        env &&
        (() => {
          const noun = npNoun(span, k);
          return noun && isPersonNoun(env, noun);
        })() &&
        (((is(x, "T") || (is(x, "N") && !isCaselessName(x))) &&
          caseOf(x) === want &&
          word(x, p) &&
          // (or its attributive adjective moved before it: Μιχαὴλ ὁ ἄγγελος ὁ
          // μέγας "Michael the great angel", #224)
          (!is(x, "T") ||
            (nx &&
              (is(nx, "N", "A") ||
                (is(nx, "T") && u(nx, "role") === "attributive" && is(at(k + 2), "A")))))) ||
          // ὁ παῖς σου Ἰακώβ "your servant Jacob"
          (isCaselessName(x) &&
            p === head &&
            is(head, "N") &&
            !isNameLike(env, head) &&
            inCl(x) &&
            want === "N") ||
          // ὁ υἱὸς αὐτοῦ, its possessive already moved before it
          (movedPossessive(x) &&
            (() => {
              const y = span.slice(k + 1).find((y) => u(y, "role") !== "absorbed");
              return y && inCl(y) && is(y, "N", "A") && caseOf(y) === want;
            })()))
      ) {
        starts = [k, ...starts];
        arth = false;
        state = "pre";
        continue;
      }
      if (
        definite &&
        lemmaIn(x, "καί") &&
        inCl(nx) &&
        (word(nx, x) ||
          (lemmaIn(nx, "πᾶς") && caseOf(nx) === want) ||
          // καὶ αὐτοῦ αἱ δύο θυγατέρες: a possessive moved before its noun
          (movedPossessive(nx) &&
            (() => {
              const noun = npNoun(span, k + 1);
              return noun && inCl(noun) && caseOf(noun) === want && is(noun, "N");
            })()))
      ) {
        k++;
        state = "pre";
        coord = true;
        starts = [k, ...starts];
        arth = false;
        continue;
      }
      void xu;
      return done();
    }
    if (state === "attr") {
      // After an attributive article: one adjective or participle (with its
      // complements), or one preposition/adverb with its noun phrase.
      if (!inCl(x)) return done();
      if (isParticiple(x)) {
        k++;
        state = "pcomp";
      } else if (is(x, "A")) {
        k++;
        state = "post";
      } else if (is(x, "PREP", "ADV")) {
        k++;
        state = "attr-obj";
      } else state = "post";
      continue;
    }
    if (state === "attr-obj") {
      if (inCl(x) && (isNominal(x) || T(u(x, "phrase"))) && caseOf(x) !== "N") {
        // (past a possessive moved before its noun: τὰ ἐν ταῖς χερσὶν αὐτοῦ
        // "the [things] in his hands", #224)
        state = is(x, "T", "A", "D") || movedPossessive(x) ? "attr-obj" : "post";
        k++;
      } else state = "post";
      continue;
    }
    // pobj: an articular participle's object, one oblique phrase with its
    // genitives and possessives (no prepositional phrase: that is the verb's)
    if (state === "pobj") {
      if (
        inCl(x) &&
        (isPcompWord(x) ||
          (caseOf(x) === "G" && (isNominal(x) || T(u(x, "phrase"))) && !is(x, "R")))
      ) {
        k++;
        continue;
      }
      state = "post";
      continue;
    }
    // pcomp: a participle's complements: prepositional phrases and oblique
    // noun phrases (ὁ πορευόμενος ἐν τῷ πεδίῳ).
    if (!inCl(x)) return done();
    if (is(x, "PREP")) {
      let m = k + 1;
      for (;;) {
        const z = at(m);
        if (inCl(z) && (isNominal(z) || T(u(z, "phrase"))) && caseOf(z) !== "N" && !is(z, "R")) m++;
        else break;
      }
      // (not a phrase whose noun a relative right after it takes up, when the
      // participle opens the subject right after its verb: ἔστησαν οἱ προσγεγραμμένοι
      // κατέναντι τῆς εἰκόνος ἧς ἔστησε "the [ones] enlisted stood opposite the
      // image which ... set up"; the phrase is the verb's, #224)
      if (m > k + 1 && is(at(m), "R") && !inCl(at(m)) && isFinite(at(j - 1))) return done();
      k = m;
      continue;
    }
    if (
      (isNominal(x) || T(u(x, "phrase"))) &&
      ["A", "D"].includes(caseOf(x) as string) &&
      !is(x, "R") &&
      !isParticiple(x)
    ) {
      k++;
      continue;
    }
    state = "post";
  }
}

// ---- Articular infinitives, infinitive subjects, genitive absolutes --------------------

/**
 * `mark-gerunds`: an articular infinitive after a noun or preposition is a
 * gerund ("of knowing", "after begetting"); its subject (a pronoun or a noun
 * phrase) is found by the rules of data/literal/README.md.
 */
/**
 * ἀποστῆναι, στῆναι, ἀναστῆναι: the second aorist active infinitive of a
 * compound of ἵστημι is intransitive ("to withdraw", "to stand").
 */
const isStandAorist = (x: U): boolean =>
  isInfinitive(x) &&
  /(ίστημι|ἵστημι)$/.test(String(lemma(x))) &&
  String(u(x, "tag")).startsWith("V-2AAN");

function markGerunds(env: Env, units: Unit[]): Unit[] {
  const v = [...units];
  const n = v.length;
  const at = (i: number): U => (i >= 0 && i < n ? v[i] : false);
  const accAfter = (k: number): boolean => {
    // an accusative noun phrase (the infinitive's object) starts at K
    // (not past a comma: τοῦ ἐπικαλεῖσθαι τὸν θεόν σου, Ἰσραήλ)
    const y = at(k);
    return (
      !!y &&
      noPost(at(k - 1)) &&
      (caseOf(y) === "A" || isCaselessName(y)) &&
      (isNominal(y) || T(u(y, "phrase"))) &&
      !is(y, "R")
    );
  };
  // the last gerund and the word governing its article, for an infinitive
  // that shares the article (ἐν τῷ ἀποστρέψαι με ... καὶ συναγαγεῖν με)
  let lastGer: { k: number; before: U; subject: U } | false = false;
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    // πρὶν (ἢ) γνῶναι αὐτόν "before his knowing": πρίν (with ἤ after it,
    // unrendered) governs its infinitive as a time preposition and article do
    // (ἕως ἐλθεῖν "until coming" too)
    const prin =
      lemmaIn(x, "πρίν") ||
      (lemmaIn(x, "ἕως") && !is(at(i + 1), "T")) ||
      (lemmaIn(x, "ἤ") && lemmaIn(at(i - 1), "πρίν") && !T(u(x, "sense")));
    if (prin && lemmaIn(x, "πρίν") && lemmaIn(at(i + 1), "ἤ")) continue;
    if (prin && !isInfinitive(at(i + 1)) && !(is(at(i + 1), "P") && isInfinitive(at(i + 2))))
      continue;
    if (prin && lemmaIn(x, "ἤ") && senseOf(env, "ἤ", "prin-phrase"))
      v[i] = setSense(x, "prin-phrase");
    // ἐν τῷ πεποιθέναι σε ... καὶ μὴ πεποιθέναι σε "and your not relying": an
    // infinitive after καί or ἤ shares the gerund's article, with no verb
    // or sentence end between
    const lg = lastGer as { k: number; before: U; subject: U } | false;
    const shared: boolean =
      !prin &&
      lg !== false &&
      lemmaIn(x, "καί", "ἤ") &&
      (isInfinitive(at(i + 1)) || (lemmaIn(at(i + 1), "μή") && isInfinitive(at(i + 2)))) &&
      !range(i - lg.k - 1, lg.k + 1).some((m) => {
        const y = at(m);
        return (
          isFinite(y) ||
          isInfinitive(y) ||
          (is(y, "T") && u(y, "role") === "infinitive") ||
          isStrongStop(String(u(y, "post")))
        );
      }) &&
      isStrongStop(String(u(at(lg.k), "post"))) === false;
    const virt = prin || shared;
    if (!virt && !(is(x, "T") && u(x, "role") === "infinitive")) continue;
    // τοῦ μή με θάψαι, ἐν τῷ σκληρῶς αὐτὴν τίκτειν: past μή and adverbs to
    // the pronoun before the infinitive
    const neg = lemmaIn(at(i + 1), "μή");
    let j = neg ? i + 2 : i + 1;
    const advs: number[] = [];
    while (is(at(j), "ADV") && !isInterrogative(at(j)) && noPost(at(j))) advs.push(j++);
    const preSubj =
      is(at(j), "P") &&
      caseOf(at(j)) === "A" &&
      isInfinitive(at(j + 1)) &&
      (j === i + 1 || noPost(at(j)));
    // διὰ τὸ τὸν κύριον μετ’ αὐτοῦ εἶναι "because of the lord's being with
    // him": the subject before the gerund as a possessive, the rest after it
    const across = preSubj || neg ? false : gerundAcross(at, i);
    if (across !== false) {
      const y = at(i + 1) as Unit;
      const np =
        caseOf(y) === "A" && !is(y, "P") ? scanNp([...v], i + 1, false, { want: "A", env }) : false;
      // (a transitive infinitive's thing before it is its object, after it:
      // ἕνεκεν τοῦ τὴν σύγκρισιν γνωρίσαι "of making known the interpretation")
      const ai = at(across);
      const aSense = unitSense(env, ai);
      const transitive =
        !lemmaIn(ai, "εἰμί", "γίνομαι") &&
        !(aSense !== false && aSense.intransitive === true) &&
        tagField(tp(ai), "voice") !== "P";
      const thing =
        np &&
        np !== "name-oblique" &&
        !lemmaIn(np[2], "κύριος", "θεός") &&
        !isNameLike(env, np[2]) &&
        !isPersonNoun(env, np[2]) &&
        !is(np[2], "P");
      const end =
        is(y, "P") && caseOf(y) === "A"
          ? i + 2
          : np && np !== "name-oblique" && !(transitive && thing)
            ? np[0]
            : i + 1;
      if (end > i + 1 && end <= across) {
        if (is(y, "P")) v[i + 1] = uPlus(y, { role: "inf-subject" });
        else v[end - 1] = uPlus(at(end - 1) as Unit, { "poss-s": true });
      }
      for (const m of range(across - end, end)) v[m] = uPlus(at(m) as Unit, { "after-inf": true });
      // (a gerund after a preposition; a bare τοῦ is a purpose: "to bring")
      const bx = at(i - 1);
      if (bx && (is(bx, "PREP") || prepCase(lemma(bx)) !== false))
        v[across] = uPlus(at(across) as Unit, { gerund: true });
      // (ἀντὶ τοῦ ὀνειδισμὸν ἐθνῶν ἐνέγκαι ὑμᾶς: the object before it, the
      // pronoun after it its subject)
      const sa = at(across + 1);
      if (end === i + 1 && transitive && thing && is(sa, "P") && caseOf(sa) === "A") {
        v[across + 1] = uPlus(sa as Unit, { role: "inf-subject" });
        continue;
      }
      if (end > i + 1) continue;
    }
    const k = across !== false ? across : preSubj ? j + 1 : neg ? i + 2 : i + 1;
    const inf = at(k);
    // (past δέ: ἐν δὲ τῷ ἀκοῦσαι αὐτόν)
    let m = i - 1;
    let before: U = prin ? at(lemmaIn(x, "ἤ") ? i - 1 : i) : shared && lg ? lg.before : at(m);
    while (!virt && before && lemmaIn(before, ...POSTPOSITIVE)) before = at(--m);
    const afterPrep =
      virt || (!!before && (is(before, "PREP") || prepCase(lemma(before)) !== false));
    // (ἐν, μετά, διά ...: not εἰς or πρός, a purpose)
    const afterTimePrep =
      afterPrep &&
      lemmaIn(before, "ἐν", "ἕως", "πρό", "μετά", "ἅμα", "μέχρι", "πρίν", "διά", "παρά");
    // (on no word, (unit-sense env #f) fails in Guile, and here)
    const sense = unitSense(env, inf);
    const intrans =
      lemmaIn(inf, "εἰμί", "γίνομαι") ||
      (sense !== false && sense.intransitive === true) ||
      isStandAorist(inf) ||
      // a true passive (not a passive deponent, V-AON: μνησθῆναι)
      (!!inf &&
        tagField(tp(inf), "voice") === "P" &&
        !isActiveVoice(sense, tagField(tp(inf), "tense")));
    // πρὸ τοῦ σε εἰσελθεῖν: the subject before the infinitive; after μή the
    // pronoun of a transitive infinitive with no other object is its object,
    // after it (τοῦ μή με θάψαι "of not burying me"); adverbs go after it
    if (preSubj) {
      v[j] =
        neg && !intrans && !accAfter(k + 1)
          ? uPlus(at(j) as Unit, { "after-inf": true })
          : uPlus(at(j) as Unit, { role: "inf-subject" });
      for (const a of advs) v[a] = uPlus(at(a) as Unit, { "after-inf": true });
    }
    if (!isInfinitive(inf)) continue;
    const s = at(k + 1);
    const gerund =
      T(u(x, "gerund")) || afterPrep || (preSubj && u(at(j), "role") === "inf-subject");
    const subjectFound = () => {
      if (lastGer !== false && lastGer.k === k) lastGer = { ...lastGer, subject: at(k + 1) };
      // τοῦ ζῆσαι τὴν ψυχήν μου: with a subject the infinitive is a
      // possessive gerund too, "of my soul's living"
      if (!gerund) {
        v[k] = uPlus(at(k) as Unit, { gerund: true });
        if (caseOf(x) === "G" && u(x, "helper") === "")
          v[i] = uPlus(at(i) as Unit, { helper: "of" });
      }
    };
    if (gerund) v[k] = uPlus(inf as Unit, { gerund: true });
    if (gerund)
      lastGer = {
        k,
        before,
        subject: preSubj && u(at(j), "role") === "inf-subject" ? at(j) : false,
      };
    if (preSubj) continue;
    // (τοῦ φαγεῖν ὑμᾶς τοὺς καρπούς, τὸ καταλιπεῖν σε ἐμέ: a first or second
    // person pronoun before another accusative is the subject after any article)
    // (τοῦ γνῶναι αὐτοὺς διότι "of their knowing that", ἀντὶ τοῦ λέγειν σε
    // Οἱ ποταμοί "in place of your saying, The rivers": before ὅτι or speech)
    if (
      s &&
      is(s, "P") &&
      caseOf(s) === "A" &&
      (intrans ||
        ((afterPrep || ["1", "2"].includes(tagField(tp(s), "person") as string)) &&
          accAfter(k + 2)) ||
        (noPost(inf) && noPost(s) && lemmaIn(at(k + 2), "ὅτι", "διότι")) ||
        (noPost(s) && !!at(k + 2) && T(u(at(k + 2), "speech")) && T(u(at(k + 2), "cap"))))
    ) {
      v[k + 1] = uPlus(s, { role: "inf-subject" });
      subjectFound();
    } else if (
      s &&
      is(s, "P") &&
      caseOf(s) === "A" &&
      u(s, "role") !== "possessive" &&
      !accAfter(k + 2) &&
      // (not when the shared article's first gerund has its subject: μετὰ
      // τὸ παραδοῦναι τὸν κύριον ... καὶ φυλάξαι ἡμᾶς "and guarding us")
      !(
        shared &&
        lg !== false &&
        lg.subject !== false &&
        !(
          lemmaIn(lg.subject, lemma(s) as string) &&
          tagField(tp(lg.subject), "person") === tagField(tp(s), "person") &&
          numOf(lg.subject) === numOf(s)
        )
      ) &&
      (lemmaIn(before, "ἐν", "ἕως", "πρό", "μετά", "ἅμα", "μέχρι", "πρίν") ||
        // (a noun of time or dwelling only: αἱ ἡμέραι τοῦ τεκεῖν αὐτήν, οἶκον
        // τοῦ κατοικῆσαί με; after another noun it is a purpose, ἐπὶ τὴν
        // θύραν τοῦ πύργου τοῦ ἐμπρῆσαι αὐτόν "to set it ablaze")
        (lemmaIn(at(i - 1), ...TIME_NOUNS, "χρόνος", "οἶκος", "τόπος") && noPost(at(i - 1)))) &&
      !(
        lemmaIn(s, "αὐτός") &&
        range(i).some((m) => {
          const y = at(m);
          return isFinite(y) && lemma(y) === lemma(inf) && tagField(tp(y), "person") === "3";
        })
      )
    ) {
      v[k + 1] = uPlus(s, { role: "inf-subject", "inf-subject-by-rule": true });
      subjectFound();
    } else if (s && !is(s, "P", "R") && (caseOf(s) === "A" || isCaselessName(s))) {
      const np = scanNp([...v], k + 1, false, { want: "A", env });
      if (np && np !== "name-oblique") {
        // μετὰ τὸ καταπαῦσαι Κύριον τὸν Ἰσραήλ, πρὸ τοῦ καταστρέψαι τὸν θεὸν
        // Σόδομα: κύριος or θεός, then a name (with its article): the subject
        // and the object, not one phrase
        const head = np[2];
        const hi = v.indexOf(head as Unit);
        // (ἐν τῷ ἰδεῖν Ἁμὰν Μαρδοχαῖον τὸν Ἰουδαῖον: an indeclinable name,
        // then a declined accusative name: the subject and the object, #224)
        const nameThenName =
          afterPrep &&
          !intrans &&
          isCaselessName(at(k + 1)) &&
          isNameLike(env, at(k + 2)) &&
          !isCaselessName(at(k + 2)) &&
          caseOf(at(k + 2)) === "A" &&
          k + 2 < np[0];
        const cut = nameThenName
          ? k + 2
          : afterPrep && !intrans && lemmaIn(head, "κύριος", "θεός")
            ? [hi + 1, hi + 2].find(
                (mm) =>
                  mm < np[0] &&
                  ((isNameLike(env, at(mm)) &&
                    !lemmaIn(at(mm), "κύριος", "θεός") &&
                    (mm === hi + 1 || is(at(hi + 1), "T"))) ||
                    // (ἐν τῷ ἐξαίρειν Κύριον τοὺς ἐχθρούς: an article of
                    // another number is no apposition)
                    (mm === hi + 2 &&
                      is(at(hi + 1), "T") &&
                      caseOf(at(hi + 1)) === "A" &&
                      numOf(at(hi + 1)) !== numOf(head)))
              )
            : undefined;
        // (the article of a following τοῦ + infinitive is not the phrase's:
        // ἐν τῷ ἐγγίζειν ἄνδρα τοῦ προσκυνῆσαι αὐτῷ)
        // (nor an anarthrous participle after the noun, a predicate or its
        // own clause: τοῦ εἶναι ὀφθαλμούς σου ἠνεῳγμένους, μετὰ τὸ ἐλθεῖν
        // Ἀμασείαν πατάξαντος; nor a genitive joined by καί to an accusative
        // head: τοῦ ἐξενέγκαι γυναῖκας αὐτῶν καὶ πλημμελείας κριόν)
        const npEnd = (e0: number): number => {
          const h0 = hi < 0 ? k + 1 : hi;
          const stop = range(Math.max(e0 - h0 - 1, 0), h0 + 1).find(
            (mm) =>
              (isParticiple(at(mm)) && !is(at(mm - 1), "T")) ||
              (lemmaIn(at(mm), "καί") &&
                !!at(mm + 1) &&
                caseOf(at(mm + 1)) === "G" &&
                caseOf(head) === "A")
          );
          const e = stop === undefined ? e0 : stop;
          return e > k + 2 && is(at(e - 1), "T") && u(at(e - 1), "role") === "infinitive"
            ? e - 1
            : e;
        };
        const end0 = npEnd(cut === undefined ? np[0] : is(at(cut - 1), "T") ? cut - 1 : cut);
        // (a pronoun: ἀκοῦσαι προσευχὴν δούλου σου keeps δούλου the prayer's)
        const genObj =
          field(sense, "genitive") !== false && is(at(end0), "P") && caseOf(at(end0)) === "G";
        // φείσασθαι Κύριον αὐτοῦ: with a verb taking a genitive, αὐτοῦ is
        // the object, not "his lord"
        const possObj =
          field(sense, "genitive") !== false &&
          (() => {
            const y = at(end0 - 1);
            // (right after its noun: not δούλου σου after προσευχήν; nor
            // after an articular noun, τοῦ ἀκούειν τοὺς λόγους μου "my words")
            return (
              is(y, "P") &&
              u(y, "role") === "possessive" &&
              end0 - 1 > k + 1 &&
              end0 - 1 === hi + 1 &&
              !is(at(hi - 1), "T")
            );
          })();
        const end = possObj ? end0 - 1 : end0;
        // (γίνομαι: not a subject of members joined by καί, τοῦ γενέσθαι
        // φωνὰς θεοῦ καὶ χάλαζαν, which the possessive would split)
        // (nor ὁδός, the way gone: τοῦ πορευθῆναι τὴν ὁδὸν αὐτοῦ "to go his way")
        const intransNp =
          intrans &&
          !(lemmaIn(inf, "γίνομαι") && lemmaIn(at(end), "καί")) &&
          !lemmaIn(head, "ὁδός");
        // ἐν τῷ διδόναι Κύριον ὑμῖν, ἐν τῷ ἰδεῖν τὸν Δαυεὶδ ὅτι: after a
        // preposition of time or cause, κύριος or θεός before a dative, a
        // person before ὅτι, is the subject
        const nx = at(end);
        const personSubject =
          afterTimePrep &&
          ((lemmaIn(head, "κύριος", "θεός") &&
            !!nx &&
            caseOf(nx) === "D" &&
            (isNominal(nx) || T(u(nx, "phrase"))) &&
            !is(nx, "R")) ||
            ((lemmaIn(head, "κύριος", "θεός") ||
              isNameLike(env, head) ||
              isPersonNoun(env, head)) &&
              lemmaIn(nx, "ὅτι")) ||
            // (ἐν τῷ ἀκοῦσαι τὸν βασιλέα ὑμνούντων αὐτῶν, ἐν τῷ πυνθάνεσθαι
            // τὸν βασιλέα περὶ τῆς εὐνοίας: with a verb taking the genitive, a
            // person before a genitive or περί is the subject, #224)
            (field(sense, "genitive") !== false &&
              is(at(k + 1), "T") &&
              (isNameLike(env, head) || isPersonNoun(env, head)) &&
              !!nx &&
              ((caseOf(nx) === "G" && (isNominal(nx) || T(u(nx, "phrase")))) ||
                lemmaIn(nx, "περί"))));
        if (
          intransNp ||
          genObj ||
          possObj ||
          accAfter(end) ||
          (isCaselessName(np[2]) &&
            (afterPrep || (lemmaIn(at(i - 1), ...TIME_NOUNS) && noPost(at(i - 1))))) ||
          personSubject
        ) {
          if (possObj) v[end] = uPlus(at(end) as Unit, { role: false });
          for (const mm of range(end - k - 1, k + 1))
            v[mm] = uPlus(at(mm) as Unit, { "inf-np": true });
          subjectFound();
        }
      }
    } else if (gerund && intrans && is(s, "PREP") && noPost(inf) && noPost(s)) {
      // πρὶν ἢ εἰσελθεῖν πρὸς αὐτὰς τὰς μαίας "before the midwives' going in
      // to them": past a prepositional phrase (a pronoun, or article and
      // noun), an intransitive gerund's articular accusative ending its clause
      // is its subject (#224)
      const o = at(k + 2);
      const pe =
        is(o, "P") && noPost(o)
          ? k + 3
          : is(o, "T") && is(at(k + 3), "N") && agree(o, at(k + 3)) && noPost(at(k + 3))
            ? k + 4
            : false;
      const t = pe === false ? false : at(pe);
      const nn = pe === false ? false : at(pe + 1);
      const after = pe === false ? false : at(pe + 2);
      if (
        pe !== false &&
        is(t, "T") &&
        caseOf(t) === "A" &&
        noPost(t) &&
        is(nn, "N") &&
        agree(t, nn) &&
        (!noPost(nn) || !after || lemmaIn(after, "καί"))
      ) {
        v[pe] = uPlus(t as Unit, { "inf-np": true, "inf-np-far": true });
        v[pe + 1] = uPlus(nn as Unit, { "inf-np": true, "inf-np-far": true });
        subjectFound();
      }
    }
  }
  return v;
}

/**
 * `mark-infinitive-subjects`: the accusative subject of an anarthrous
 * infinitive (acc-inf on the infinitive, inf-np on the phrase).
 */
function markInfinitiveSubjects(env: Env, units: Unit[]): Unit[] {
  const v = [...units];
  const n = v.length;
  const at = (i: number): U => (i >= 0 && i < n ? v[i] : false);
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    if (!(
      isInfinitive(x) &&
      !T(u(x, "gerund")) &&
      !is(at(i - 1), "T") &&
      noPost(x) &&
      !(at(i - 1) && u(at(i - 1), "role") === "inf-subject")
    )) {
      continue;
    }
    const sense = unitSense(env, x);
    const k =
      at(i + 1) && is(at(i + 1), "ADV") && !isInterrogative(at(i + 1)) && noPost(at(i + 1))
        ? i + 2
        : i + 1;
    const intrans =
      (lemmaIn(x, "εἰμί") &&
        !(() => {
          const p = at(i - 1);
          return p && (isNominal(p) || T(u(p, "phrase"))) && !is(p, "T");
        })()) ||
      (tagField(tp(x), "voice") === "P" && !isActiveVoice(sense, tagField(tp(x), "tense"))) ||
      (k === i + 2 && sense !== false && sense.intransitive === true) ||
      // συνέβη εἰς ὁράματα ... ἐμπεσεῖν τὸν βασιλέα "it befell the king to
      // fall in": after the impersonal συμβαίνω of its clause the accusative
      // is the infinitive's subject (#224, Dan 2:1)
      (() => {
        for (let j = i - 1; j >= 0; j--) {
          const y = at(j);
          if (!y || u(y, "cl") !== u(x, "cl") || isStrongStop(u(y, "post") as string)) return false;
          if (isFinite(y)) return lemmaIn(y, "συμβαίνω") && tagField(tp(y), "person") === "3";
        }
        return false;
      })();
    const s = at(k);
    // ζῆν αὐτόν "him to live", μὴ δύνασθαί σε ἰαθῆναι "you not to be able to
    // be healed": the accusative pronoun right after an intransitive
    // infinitive, or after δύναμαι before its infinitive, is the subject
    const pronSubject =
      k === i + 1 &&
      is(s, "P") &&
      ((sense !== false && sense.intransitive === true) ||
        isStandAorist(x) ||
        (lemmaIn(x, "δύναμαι") && isInfinitive(at(k + 1))));
    if (
      (intrans || pronSubject) &&
      s &&
      caseOf(s) === "A" &&
      !is(s, "R") &&
      u(s, "role") !== "possessive" &&
      (is(s, "P") || (is(s, "T") && at(k + 1) && is(at(k + 1), "N", "A")))
    ) {
      const np: Np = is(s, "P")
        ? [k + 1, false, s, []]
        : scanNp([...v], k, false, { want: "A", env });
      if (np && np !== "name-oblique") {
        v[i] = uPlus(x, { "acc-inf": true });
        for (const m of range(np[0] - k, k)) v[m] = uPlus(at(m) as Unit, { "inf-np": true });
      }
    } else if (
      !intrans &&
      s &&
      k === i + 1 &&
      is(s, "P") &&
      caseOf(s) === "A" &&
      u(s, "role") !== "possessive" &&
      at(k + 1) &&
      is(at(k + 1), "P") &&
      caseOf(at(k + 1)) === "A" &&
      ["1", "2"].includes(tagField(tp(at(k + 1)), "person") as string) &&
      noPost(s)
    ) {
      v[i] = uPlus(x, { "acc-inf": true });
      v[k + 1] = uPlus(at(k + 1) as Unit, { "inf-np": true });
    } else if (
      // Βέλτιον δοῦναί με αὐτὴν σοί "Better me to give her to you": a first
      // or second person accusative right after a transitive infinitive,
      // then an accusative αὐτός, is the subject, αὐτός the object (#224)
      !intrans &&
      s &&
      k === i + 1 &&
      is(s, "P") &&
      caseOf(s) === "A" &&
      ["1", "2"].includes(tagField(tp(s), "person") as string) &&
      noPost(s) &&
      lemmaIn(at(k + 1), "αὐτός") &&
      caseOf(at(k + 1)) === "A" &&
      u(at(k + 1), "sense") !== "intensive" &&
      u(at(k + 1), "role") !== "possessive"
    ) {
      v[i] = uPlus(x, { "acc-inf": true });
      v[k] = uPlus(s, { "inf-np": true });
    }
  }
  return v;
}

/**
 * `mark-genitive-absolutes`: an anarthrous genitive participle with a
 * genitive subject agreeing with it, not governed by a preposition, an
 * article, a noun or a verb taking the genitive.
 */
function markGenitiveAbsolutes(env: Env, units: Unit[]): Unit[] {
  const v = [...units];
  const n = v.length;
  const at = (i: number): U => (i >= 0 && i < n ? v[i] : false);
  const skipBack = (k: number): number => {
    while (at(k) && (lemmaIn(at(k), "ἔτι") || lemmaIn(at(k), ...POSTPOSITIVE))) k--;
    return k;
  };
  // (a genitive participle's masculine and neuter forms are one: ὄντος)
  const genAgree = (y: U, x: U): boolean => {
    const gy = genOf(y);
    const gx = genOf(x);
    return gy === false || gy === gx || (gy !== "F" && gx !== "F" && gx !== false);
  };
  const governs = (p: U): boolean =>
    !!p &&
    (is(p, "PREP", "T", "N") ||
      T(u(p, "phrase")) ||
      (is(p, "V", "A") && field(unitSense(env, p), "genitive") !== false) ||
      (is(p, "A") && tagField(tp(p), "degree") === "C"));
  // ἔτι αὐτοῦ λαλοῦντος, ἔτι τούτου λαλοῦντος, σάλπιγγος δὲ σημαινούσης,
  // τοῦ βασιλέως ἐπιτάξαντος, μηδενὸς διώκοντος, γεωργίου μὴ ὑπάρχοντος:
  // the subject before its participle (past δέ or μή), not governed by the
  // word before it
  for (let i = 1; i < n; i++) {
    const x = at(i) as Unit;
    if (!(isParticiple(x) && caseOf(x) === "G")) continue;
    let j = i - 1;
    while (at(j) && lemmaIn(at(j), "μή", ...POSTPOSITIVE)) j--;
    const y = at(j);
    if (
      !y ||
      !noPost(y) ||
      caseOf(y) !== "G" ||
      !is(y, "P", "N", "A", "D") ||
      (j === i - 1 && is(at(j), "T"))
    ) {
      continue;
    }
    let start = j;
    while (
      start > 0 &&
      caseOf(at(start - 1)) === "G" &&
      is(at(start - 1), "T", "N", "A", "D", "P") &&
      noPost(at(start - 1))
    ) {
      start--;
    }
    const run = range(j - start + 1, start);
    // the head: the last word of the run that is no possessive
    const hk = [...run].reverse().find((m) => u(at(m), "role") !== "possessive");
    const h = hk === undefined ? false : at(hk);
    const bk = skipBack(start - 1);
    const b = at(bk);
    // a pronoun, demonstrative or μηδείς is a subject unless governed; a
    // noun phrase only at a clause's start (else it is a genitive with its
    // attributive participle: ἐκ βύσσου κεκλωσμένης "of twisted fine linen")
    const pronominal = run.length === 1 && (is(h, "P", "D") || lemmaIn(h, "μηδείς", "οὐδείς"));
    const clauseStart =
      !b ||
      !noPost(b) ||
      lemmaIn(b, "ἵνα", "ὅπως", "ἐάν", "ὅταν", "εἰ", "ὅτι", "διότι", "ἐπεί", "ὥστε", "ὡς") ||
      (is(b, "CONJ") && !(lemmaIn(b, "καί", "ἤ") && !!at(bk - 1) && caseOf(at(bk - 1)) === "G")) ||
      // (or after a nominative participle that takes no genitive: καὶ
      // φοβηθεὶς τρόμου λαβόντος αὐτόν "trembling having taken him", #224)
      (isParticiple(b) &&
        caseOf(b) === "N" &&
        noPost(b) &&
        field(unitSense(env, b), "genitive") === false) ||
      // (not after εἰμί/γίνομαι with its subject before it, whose genitive
      // is a predicate: τὸ πνεῦμά μου ... ἐγένετο ἐρίθου ἐγγιζούσης "came to
      // be of spinner drawing near"; καὶ ἐγένετο τῆς κιβωτοῦ εἰσπορευομένης
      // stays a genitive absolute)
      (isFinite(b) &&
        field(unitSense(env, b), "genitive") === false &&
        !(
          lemmaIn(b, "εἰμί", "γίνομαι") &&
          (() => {
            for (let k = bk - 1; ; k--) {
              const y = at(k);
              if (!y || !noPost(y)) return false;
              if (caseOf(y) === "N" && is(y, "N", "P", "D")) return true;
            }
          })()
        ));
    if (
      !h ||
      is(h, "T") ||
      numOf(h) !== numOf(x) ||
      (genOf(h) !== genOf(x) && !(is(h, "P", "D", "A") && genAgree(h, x))) ||
      // (ἔτους δευτέρου βασιλεύοντος: a time genitive)
      run.some((m) => lemmaIn(at(m), ...TIME_NOUNS, "χρόνος")) ||
      // (ἐν τῷ στόματι τοῦ βασιλέως ὄντος: a genitive governed before it)
      (governs(b) && noPost(b)) ||
      !(pronominal || clauseStart) ||
      run.some((m) => is(at(m), "R"))
    ) {
      continue;
    }
    // πολλοῦ πλούτου μου γενομένου "my wealth having come to be much":
    // with εἰμί/γίνομαι, an adjective before the noun is the predicate
    const pred =
      lemmaIn(x, "εἰμί", "γίνομαι", "ὑπάρχω") &&
      run.length > 1 &&
      is(at(start), "A") &&
      !lemmaIn(at(start), "πᾶς", "ἅπας");
    run.forEach((m, k) => {
      const w = at(m) as Unit;
      // (δυνατοῦ σου ὄντος "you being mighty": the pronoun after the
      // predicate is the subject, not its possessive)
      const subj = is(w, "P") && (u(w, "role") !== "possessive" || (pred && k === 1));
      v[m] = uPlus(w, {
        "gabs-subj": true,
        "gabs-start": true,
        ...(k > 0 ? { "gabs-in": true } : {}),
        ...(subj ? { "as-nominative": true, role: false } : {}),
        ...(pred && k === 0 ? { "gabs-pred": true } : {}),
      });
    });
    v[i] = uPlus(x, { gabs: true, "gabs-done": true });
  }
  // ἔτι τοῦ λόγου ἐν τῷ στόματι τοῦ βασιλέως ὄντος "the word still being in
  // the mouth of the king": after ἔτι at a clause's start, a genitive
  // subject, then a prepositional phrase, then its participle (gabs-far: the
  // participle goes after the subject, #224)
  for (let i = 1; i < n; i++) {
    const x = at(i) as Unit;
    if (!(isParticiple(x) && caseOf(x) === "G" && !T(u(x, "gabs-done")) && !T(u(x, "gabs"))))
      continue;
    let q = i - 1;
    while (
      at(q) &&
      noPost(at(q)) &&
      is(at(q), "T", "N", "A", "P", "D") &&
      !["N", "V"].includes(caseOf(at(q)) as string)
    )
      q--;
    if (!(q < i - 1 && is(at(q), "PREP") && noPost(at(q)))) continue;
    let start = q;
    while (
      start > 0 &&
      caseOf(at(start - 1)) === "G" &&
      is(at(start - 1), "T", "N", "A", "P") &&
      noPost(at(start - 1))
    )
      start--;
    const run = range(q - start, start);
    const h = at(q - 1);
    const b = at(start - 1);
    const bb = at(start - 2);
    if (
      run.length === 0 ||
      !is(h, "N", "P") ||
      numOf(h) !== numOf(x) ||
      !genAgree(h, x) ||
      !lemmaIn(b, "ἔτι") ||
      !(!bb || !noPost(bb) || is(bb, "CONJ"))
    )
      continue;
    run.forEach((m, k) => {
      v[m] = uPlus(at(m) as Unit, {
        "gabs-subj": true,
        "gabs-start": true,
        ...(k > 0 ? { "gabs-in": true } : {}),
      });
    });
    v[i] = uPlus(x, { gabs: true, "gabs-done": true, "gabs-far": true });
  }
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    const pk = skipBack(i - 1);
    const p = at(pk);
    // (past δέ: ἁδρυνθέντος δὲ τοῦ παιδίου)
    let si = i + 1;
    while (at(si) && lemmaIn(at(si), ...POSTPOSITIVE)) si++;
    const s = at(si);
    // Ἔτους τρίτου βασιλεύοντος Βαλτασάρ: after a time genitive, an
    // indeclinable name is the subject
    const timeName =
      isCaselessName(s) &&
      noPost(x) &&
      !!p &&
      pk === i - 1 &&
      (lemmaIn(p, ...TIME_NOUNS) || lemmaIn(at(pk - 1), ...TIME_NOUNS));
    if (timeName && isParticiple(x) && caseOf(x) === "G" && !T(u(x, "gabs-done"))) {
      v[i] = uPlus(x, { gabs: true });
      v[si] = uPlus(s as Unit, { "gabs-subj": true, "gabs-start": true });
      continue;
    }
    if (
      isParticiple(x) &&
      caseOf(x) === "G" &&
      !T(u(x, "gabs-done")) &&
      !(
        p &&
        (is(p, "PREP", "T") ||
          // (an attributive participle follows its noun directly, agreeing;
          // after a noun of another case it is the noun's genitive: φωνὴ
          // θρηνούντων ποιμένων "voice of shepherds wailing")
          (pk === i - 1 &&
            noPost(p) &&
            ((caseOf(p) === "G" &&
              (isNominal(p) || T(u(p, "phrase"))) &&
              // (Ἔτους δευτέρου βασιλεύοντος Ἀρταξέρξου: a time genitive of
              // another gender is no attribute)
              !(
                genOf(p) !== false &&
                genOf(p) !== genOf(x) &&
                (lemmaIn(p, ...TIME_NOUNS) || lemmaIn(at(pk - 1), ...TIME_NOUNS))
              )) ||
              (is(p, "N") &&
                caseOf(p) === "N" &&
                !isNameLike(env, p) &&
                (pk === 0 || !noPost(at(pk - 1)))))) ||
          (is(p, "V", "A") && field(unitSense(env, p), "genitive") !== false))
      ) &&
      s &&
      caseOf(s) === "G" &&
      is(s, "P", "T", "N") &&
      // (στραφέντος δὲ αὐτοῦ φόβος: the pronoun right after the participle
      // is its subject, not the next noun's possessive)
      (u(s, "role") !== "possessive" || (is(s, "P") && noPost(x))) &&
      numOf(s) === numOf(x) &&
      genAgree(s, x)
    ) {
      const np0 = is(s, "P")
        ? ([si + 1, false, s, [si]] as Np)
        : scanNp([...v], si, true, { want: "G", env });
      // (an anarthrous subject: τελευτήσαντος ἀνδρὸς δικαίου)
      const np = np0 ? np0 : scanNp([...v], si, false, { want: "G", env });
      // (ἐν τῷ ἀκοῦσαι τὸν βασιλέα ὑμνούντων αὐτῶν "in the king's hearing
      // them hymning": past the articular accusative subject of an infinitive
      // that takes the genitive, the participle and its subject are the
      // infinitive's object, in its order but not nominative, #224)
      const ofInf =
        !!p &&
        pk === i - 1 &&
        noPost(p) &&
        is(p, "N") &&
        caseOf(p) === "A" &&
        is(at(pk - 1), "T") &&
        isInfinitive(at(pk - 2)) &&
        field(unitSense(env, at(pk - 2)), "genitive") !== false;
      if (np && np !== "name-oblique") {
        v[i] = uPlus(x, { gabs: true, ...(ofInf ? { "gabs-object": true } : {}) });
        for (const m of range(np[0] - si, si)) {
          v[m] = uPlus(
            at(m) as Unit,
            np[3].includes(m)
              ? {
                  "gabs-subj": true,
                  "gabs-start": true,
                  ...(u(at(m), "role") === "possessive" ? { role: false } : {}),
                }
              : { "gabs-subj": true, "gabs-in": true }
          );
        }
      }
    }
  }
  return v;
}

// ---- μή and οὐ (data/literal/README.md, "Negation") ----------------------------------

/**
 * `mark-mh`: μή opening a question expecting "no" (yn-q, sense question),
 * a prohibition (prohibit), a fear ("lest"), or a plain "not"; οὐ opening a
 * question expecting "yes" (ou-q).
 */
function markMh(env: Env, units: Unit[]): Unit[] {
  const v = [...units];
  const n = v.length;
  const at = (i: number): U => (i >= 0 && i < n ? v[i] : false);
  const prevWord = (i: number): U => {
    // the word before I, past postpositives; false at a sentence start
    for (let k = i - 1; ; k--) {
      const y = at(k);
      if (!y) return false;
      if (isStrongStop(u(y, "post") as string)) return false;
      if (lemmaIn(y, ...POSTPOSITIVE)) continue;
      return y;
    }
  };
  const questionEnd = (i: number): boolean => {
    for (let k = i; ; k++) {
      const y = at(k);
      if (!y) return false;
      if ((u(y, "post") as string).includes(";")) return true;
      if (isStrongStop(u(y, "post") as string)) return false;
    }
  };
  const firstFinite = (i: number): number | F => {
    for (let k = i + 1; ; k++) {
      const y = at(k);
      if (!y) return false;
      if (isFinite(y)) return k;
      if (is(y, "R") || lemmaIn(y, ...MH_SUBORDINATORS)) return false;
      if (isStrongStop(u(y, "post") as string)) return false;
    }
  };
  const backFind = (i: number, test: (y: Unit) => boolean | "stop"): boolean => {
    for (let k = i - 1; ; k--) {
      const y = at(k);
      if (!y || isStrongStop(u(y, "post") as string)) return false;
      const r = test(y);
      if (r === "stop") return false;
      if (r) return true;
    }
  };
  const lest = (i: number, x: Unit) => {
    v[i] = uPlus(setSense(x, "lest"), { opener: true });
  };
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    const p = prevWord(i);
    const nx = at(i + 1);
    let kf: number | F;
    // τίς ἡ λύσις τοῦ λόγου τούτου; "what [is] the untying of this word?",
    // τίνα ἀπόκρισιν "what response": τίς with a thing is "what" (its noun
    // after it, past a possessive; with εἰμί also before it, τὸν ἀριθμὸν ...
    // τίς ἐστιν); τίνα ἐστίν is a neuter plural, "what"
    if (lemmaIn(x, "τίς") && is(x, "I") && genOf(x) !== "N") {
      const isNoun = (y: U): boolean =>
        is(y, "N") && caseOf(y) === caseOf(x) && numOf(y) === numOf(x) && genOf(y) !== "N";
      let m = i + 1;
      while (
        at(m) &&
        m <= i + 2 &&
        (lemmaIn(at(m), ...POSTPOSITIVE) || (is(at(m), "P") && caseOf(at(m)) === "G"))
      )
        m++;
      const be = lemmaIn(at(m), "εἰμί");
      if (be) m++;
      const head = (() => {
        if (isNoun(at(m)) && !be) return at(m);
        if (is(at(m), "T") && caseOf(at(m)) === caseOf(x) && isNoun(at(m + 1))) return at(m + 1);
        if (!be || caseOf(x) !== "N") return false;
        for (let b = i - 1; b >= i - 8; b--) {
          const y = at(b);
          if (!y || isStrongStop(u(y, "post") as string) || isFinite(y)) return false;
          if (is(y, "N") && genOf(y) !== "N" && numOf(y) === numOf(x) && is(at(b - 1), "T"))
            return y;
        }
        return false;
      })();
      if ((head && !isPersonNoun(env, head)) || (be && caseOf(x) === "A"))
        v[i] = uPlus(x, { "tis-what": true });
    }
    // Καὶ σὺ σύνταξον "And you, direct": σύ before its imperative is an
    // address; without the comma it reads as a statement
    if (
      lemmaIn(x, "σύ") &&
      is(x, "P") &&
      caseOf(x) === "N" &&
      noPost(x) &&
      // (not in a relative, subordinate or negated clause: ὃν ὑμεῖς φοβεῖσθε)
      !(
        p &&
        (is(p, "R") ||
          isInterrogative(p) ||
          lemmaIn(p, ...MH_SUBORDINATORS, "ὡς", "καθώς", "οὐ", "μή"))
      ) &&
      !T(u(x, "english")) &&
      (() => {
        for (let k = i + 1; k <= i + 4; k++) {
          const y = at(k);
          if (!y) return false;
          // (an imperative no indicative shares a form with: not the present
          // second plural, ὑμεῖς βλέπετε "you see")
          if (isFinite(y))
            return (
              mood(y) === "M" &&
              tagField(tp(y), "person") === "2" &&
              (tagField(tp(y), "tense") !== "P" || tagField(tp(y), "number") === "S")
            );
          if (
            !noPost(y) ||
            !(lemmaIn(y, ...POSTPOSITIVE) || (is(y, "T", "N", "A", "P") && caseOf(y) !== "N"))
          )
            return false;
        }
        return false;
      })()
    ) {
      v[i] = uPlus(x, { english: "you," });
    }
    if (lemmaIn(x, "μή") && !T(u(x, "sense"))) {
      // (past a postpositive: μὴ γὰρ εἴπῃς "for do not say")
      let ni = i + 1;
      while (at(ni) && lemmaIn(at(ni), ...POSTPOSITIVE)) ni++;
      const nx = at(ni);
      const nx2 = at(ni + 1);
      const sub =
        (p &&
          (lemmaIn(p, ...MH_SUBORDINATORS) ||
            is(p, "T", "R") ||
            // οὐ μή, οὐδὲ μή, οὔτε μή: the emphatic negation (also οὐκ ἔτι μή)
            lemmaIn(p, "οὐ", "οὐδέ", "οὔτε", "οὐκέτι") ||
            (lemmaIn(p, "ἔτι") && lemmaIn(at(i - 2), "οὐ")))) ||
        // a subordinator earlier in the sentence (not before direct speech;
        // a conditional or temporal clause closes at a comma: ἐὰν πέσῃ ὁ
        // ἐχθρός σου, μὴ ἐπιχαρῇς "do not gloat")
        // a relative earlier in its clause too: ἥτις κατὰ ταῦτα μὴ ποιήσῃ)
        (() => {
          let comma = false;
          let verb = false;
          for (let k = i - 1; ; k--) {
            const y = at(k);
            if (!y || isStrongStop(u(y, "post") as string)) return false;
            // (a part opening with καί, ἤ or δέ goes on with the clause: ἐὰν
            // ..., καὶ μὴ καλύψῃ "and do not cover")
            if (
              (u(y, "post") as string).includes(",") &&
              !lemmaIn(at(k + 1), "καί", "ἤ", "οὐδέ", "μηδέ") &&
              !lemmaIn(at(k + 2), "δέ")
            )
              comma = true;
            if (lemmaIn(y, "ἐάν", "ὅταν", "ἄν")) return !comma;
            if (lemmaIn(y, "ἵνα", "ὅπως")) return true;
            if (is(y, "R") && !verb && !comma) return true;
            if (isFinite(y)) verb = true;
            if (T(u(y, "speech"))) return false;
          }
        })();
      let kq: number | F;
      const person = (y: U): string | F => tagField(tp(y), "person");
      if (lemmaIn(nx, "ποτέ")) {
        // μή ποτε with a present or past indicative asks whether it is so,
        // "perhaps" (R12): Μή ποτε οὐ βούλεται ἡ γυνή "perhaps ever the woman
        // does not wish"; with a subjunctive or future, a fear, "lest ever"
        const kv = firstFinite(i);
        const yv = kv === false ? false : at(kv);
        if (
          yv &&
          mood(yv) === "I" &&
          tagField(tp(yv), "tense") !== "F" &&
          senseOf(env, "μή", "perhaps")
        )
          v[i] = uPlus(setSense(x, "perhaps"), { opener: true });
        else lest(i, x);
      } else if (
        // οὐδὲν μὴ ποιήσωσιν "nothing will they make at all": μή after a
        // negative pronoun doubles it, as οὐ μή
        p &&
        lemmaIn(p, "οὐδείς", "οὐθείς", "μηδείς") &&
        isFinite(nx) &&
        (mood(nx) === "S" || tagField(tp(nx), "tense") === "F")
      ) {
        v[i] = setSense(x, "at-all");
      } else if (sub) {
        // stays "not"
      } else if (
        // πρόσεχε σεαυτῷ μὴ ἐπιλάθῃ "give heed ... lest you forget"
        isFinite(nx) &&
        mood(nx) === "S" &&
        senseOf(env, "μή", "lest") &&
        // (not past a καί: φύλαξαι δὴ καὶ μὴ πίῃς "and do not drink")
        backFind(i, (y) =>
          lemmaIn(y, "καί")
            ? "stop"
            : isFinite(y) && mood(y) === "M" && lemmaIn(y, "προσέχω", "φυλάσσω", "ὁράω", "βλέπω")
        )
      ) {
        lest(i, x);
      } else if (
        (!p || lemmaIn(p, "καί") || !noPost(p) || T(u(x, "speech")) || T(u(x, "cap"))) &&
        questionEnd(i) &&
        (kq = firstFinite(i)) !== false &&
        senseOf(env, "μή", "question") &&
        // Οὐκ ἐλάλησα ὑμῖν λέγων Μὴ ἀδικήσητε τὸ παιδάριον; nested speech
        // opening with μή + second person subjunctive is a prohibition
        !(
          T(u(x, "speech")) &&
          isFinite(nx) &&
          mood(nx) === "S" &&
          person(nx) === "2" &&
          backFind(i, (y) => isFinite(y))
        ) &&
        // (nor the question of a speech its prohibition opens: μὴ εἴπῃς Τί
        // ἐγένετο ...; "Do not say, What came to be ...?")
        !(
          isFinite(nx) &&
          mood(nx) === "S" &&
          person(nx) === "2" &&
          (() => {
            for (let k = i + 1; ; k++) {
              const y = at(k);
              if (!y) return false;
              if (T(u(y, "speech"))) return true;
              if ((u(y, "post") as string).includes(";")) return false;
            }
          })()
        )
      ) {
        v[i] = uPlus(setSense(x, "question"), { "yn-q": true });
        v[kq] = uPlus(at(kq) as Unit, { "yn-question": true });
      } else if (
        // μὴ ὀργισθεὶς θυμωθῇ Κύριος: past a nominative participle
        isParticiple(nx) &&
        caseOf(nx) === "N" &&
        noPost(nx) &&
        isFinite(nx2) &&
        mood(nx2) === "S"
      ) {
        if (person(nx2) === "2") v[ni + 1] = uPlus(nx2 as Unit, { prohibit: true });
        else if (senseOf(env, "μή", "lest")) lest(i, x);
      } else if (
        // μή με ἀναγάγῃς "do not lead me up": past an object pronoun; μὴ
        // ἀκύρους ποιήσῃς ἐμοὺς λόγους "do not make my words invalid": past
        // an accusative predicate or object
        ((is(nx, "P", "F") && caseOf(nx) !== "N") ||
          (is(nx, "ADV") && !isInterrogative(nx)) ||
          (is(nx, "A", "N") && caseOf(nx) === "A")) &&
        noPost(nx) &&
        isFinite(nx2) &&
        mood(nx2) === "S" &&
        person(nx2) === "2"
      ) {
        v[ni + 1] = uPlus(nx2 as Unit, { prohibit: true });
      } else if (
        // υἱέ, μή σε πλανήσωσιν ἄνδρες ἀσεβεῖς "son, let not ungodly men lead
        // you astray": opening its sentence or after a vocative, a third
        // person subjunctive past an object pronoun is a command, not "lest"
        is(nx, "P") &&
        caseOf(nx) === "A" &&
        noPost(nx) &&
        isFinite(nx2) &&
        mood(nx2) === "S" &&
        person(nx2) === "3" &&
        (!p || caseOf(p) === "V")
      ) {
        v[ni + 1] = uPlus(nx2 as Unit, { "let-prohibit": true });
      } else if (isFinite(nx) && mood(nx) === "S") {
        if (person(nx) === "2") v[ni] = uPlus(nx as Unit, { prohibit: true });
        // (μὴ οὖν καταπαύσωμεν "therefore let us not rest": a first plural
        // opening its sentence or after καί is hortatory)
        else if (
          person(nx) === "1" &&
          tagField(tp(nx), "number") === "P" &&
          (!p || lemmaIn(p, "καί"))
        ) {
          // stays "not"
        } else if (senseOf(env, "μή", "lest")) lest(i, x);
      } else if (
        // Κύριε, μὴ τῷ θυμῷ σου ἐλέγξῃς με "do not reprove me": past a phrase
        // to its second person subjunctive (no verb, relative or participle
        // between)
        (kq = firstFinite(i)) !== false &&
        mood(at(kq)) === "S" &&
        person(at(kq)) === "2" &&
        range(kq - i - 1, i + 1).every((k) => {
          const y = at(k);
          return (
            noPost(y) &&
            !isParticiple(y) &&
            !isInfinitive(y) &&
            is(y, "T", "N", "A", "P", "PREP", "D", "ADV", "CONJ") &&
            !lemmaIn(y, "καί", "ἤ")
          );
        })
      ) {
        v[kq] = uPlus(at(kq) as Unit, { prohibit: true, "prohibit-far": true });
      }
    } else if (
      // εἰ κρινεῖς τὴν πόλιν τῶν αἱμάτων; "will you judge the city of the
      // bloods?": εἰ opening a question with no other clause is no "if"
      lemmaIn(x, "εἰ") &&
      !T(u(x, "sense")) &&
      (!p || lemmaIn(p, "καί") || T(u(x, "speech")) || T(u(x, "cap")) || !noPost(p)) &&
      questionEnd(i) &&
      senseOf(env, "εἰ", "question") &&
      (kf = firstFinite(i)) !== false &&
      // (its verb in its own span, no command, no existential εἰμί: εἰ δὲ
      // μή, ῥιφήσεται stays "if not", εἰ ἔσται κακία "if [there] will be")
      range(kf - i, i).every((m) => noPost(at(m))) &&
      !lemmaIn(nx, "μή") &&
      mood(at(kf)) !== "M" &&
      mood(at(kf)) !== "O" &&
      !(
        lemmaIn(at(kf), "εἰμί") &&
        tagField(tp(at(kf)), "person") === "3" &&
        is(at(kf + 1), "N") &&
        caseOf(at(kf + 1)) === "N"
      ) &&
      (() => {
        // (a relative clause may follow, ἐν ταῖς ἡμέραις αἷς ἐγὼ ποιῶ; not
        // another question, εἰ οὕτως μοι μέλλει γίνεσθαι, ἵνα τί μοι τοῦτο;)
        let rel = false;
        for (let m = kf + 1; ; m++) {
          const y = at(m);
          if (!y || isInterrogative(y) || (lemmaIn(y, "τίς") && is(y, "I"))) return false;
          if (is(y, "R")) rel = true;
          else if (isFinite(y) && !rel) return false;
          if ((u(y, "post") as string).includes(";")) return true;
        }
      })()
    ) {
      v[i] = uPlus(setSense(x, "question"), { "yn-q": true });
      v[kf] = uPlus(at(kf) as Unit, { "yn-question": true });
    } else if (
      // μήτι πτερνιεῖ ἄνθρωπος θεόν; "Will human supplant God?": as μή
      lemmaIn(x, "μήτι") &&
      u(x, "sense") !== "anything" &&
      (!p || lemmaIn(p, "καί") || T(u(x, "speech")) || T(u(x, "cap"))) &&
      questionEnd(i) &&
      (kf = firstFinite(i)) !== false
    ) {
      v[i] = uPlus(setSense(x, "question"), { "yn-q": true });
      v[kf] = uPlus(at(kf) as Unit, { "yn-question": true });
    } else if (
      lemmaIn(x, "μηδέ") &&
      isFinite(nx) &&
      mood(nx) === "S" &&
      tagField(tp(nx), "person") === "2"
    ) {
      v[i + 1] = uPlus(nx as Unit, { prohibit: true });
    } else if (
      // μηδὲ τῇ ὀργῇ σου παιδεύσῃς με "nor with your wrath discipline me"
      lemmaIn(x, "μηδέ") &&
      (kf = firstFinite(i)) !== false &&
      mood(at(kf)) === "S" &&
      tagField(tp(at(kf)), "person") === "2" &&
      range(kf - i - 1, i + 1).every((m) => {
        const y = at(m);
        return noPost(y) && !isParticiple(y) && !isInfinitive(y);
      })
    ) {
      v[kf] = uPlus(at(kf) as Unit, { prohibit: true });
    } else if (
      // οὐχ οὕτως ἐποίησαν οἱ πατέρες ὑμῶν ...; "Did your fathers not make so?"
      lemmaIn(x, "οὐ", "οὐχί") &&
      !T(u(x, "sense")) &&
      (!p ||
        lemmaIn(p, "καί", "ἤ", "πότερον") ||
        T(u(x, "speech")) ||
        T(u(x, "cap")) ||
        // (after a fronted phrase: ἐκ στόματος Ὑψίστου οὐκ ἐξελεύσεται ...;)
        (() => {
          let m = i - 1;
          while (at(m - 1) && !isStrongStop(u(at(m - 1), "post") as string)) m--;
          return (
            is(at(m), "PREP") &&
            range(i - m, m).every((q) => !isFinite(at(q)) && !isParticiple(at(q)))
          );
        })() ||
        // (after a comma: a conditional clause, καὶ εἰ ... πρὸς σέ, οὐκ ἂν
        // ὑπελίποντο;, a vocative, Υἱὲ ἀνθρώπου, οὐκ εἶπαν ...;, or a fronted
        // topic, καὶ τὰ λοιπὰ ..., οὐκ ἰδοὺ ταῦτα γέγραπται ...;)
        !noPost(p)) &&
      questionEnd(i) &&
      // (not a quoted statement after a negated verb of saying: ὅτι οὐκ εἶπα
      // Οὐ πλανήσεις μετ’ ἐμοῦ; "That I did not say, You will not deceive")
      !(T(u(x, "speech")) && p && isFinite(p) && lemmaIn(prevWord(i - 1), "οὐ")) &&
      // (one question per sentence: Οὐκ εἶπα πρὸς σέ Οὐ προφητεύει οὗτος ...;
      // the quoted statement inside it stays a statement)
      !backFind(i, (y) => T(u(y, "ou-q")) || T(u(y, "yn-q")))
    ) {
      // its verb: the first finite verb of its clause, past a subject, a
      // participle, a phrase or a vocative (Οὐχὶ ἡ καρδία μου ἐπορεύθη ...;
      // "Did my heart not go ...?", οὐχὶ πορευθεὶς λούσομαι, οὐχ ὑμεῖς
      // ἔσθετε), or past a conditional clause (οὐκ ἐὰν ὀρθῶς προσενέγκῃς,
      // ..., ἥμαρτες; "did you not sin, if ...?")
      const interrogative = (y: U) => isInterrogative(y) || (lemmaIn(y, "τίς") && is(y, "I"));
      const k = ((): number | F => {
        // (οὐ μή stays the emphatic statement: οὐ μὴ λάβητε παιδείαν;)
        if (lemmaIn(nx, "μή")) return false;
        let cond = lemmaIn(nx, "ἐάν", "εἰ", "ὅτε", "ὅταν", "ἡνίκα");
        for (let m = i + 1; m <= i + 30; m++) {
          const y = at(m);
          if (!y) return false;
          if (cond) {
            if ((u(y, "post") as string).includes(";")) return false;
            // (the clause after its last comma before the question mark)
            if ((u(y, "post") as string).includes(",")) {
              let c = m + 1;
              for (let q = m + 1; ; q++) {
                const z = at(q);
                if (!z) return false;
                if ((u(z, "post") as string).includes(";")) break;
                if ((u(z, "post") as string).includes(",")) c = q + 1;
              }
              cond = false;
              m = c - 1;
            }
            continue;
          }
          if (isFinite(y)) return m;
          if (
            interrogative(y) ||
            is(y, "R") ||
            (lemmaIn(y, ...MH_SUBORDINATORS, "καί") && !lemmaIn(y, "ἄν")) ||
            isStrongStop(u(y, "post") as string)
          )
            return false;
        }
        return false;
      })();
      const ok =
        k !== false &&
        // (nor the question of a speech opened after it, οὐχ οὕτως
        // λαλήσουσιν Οὐκ ἔστιν ... λέγων Τί ἐποίησα;, or of another clause
        // past a comma, ὅτι Οὐκ ὦπταί σοι ὁ θεός, τί ἐρῶ;)
        !(() => {
          let apart = false;
          for (let m = i + 1; ; m++) {
            const y = at(m);
            if (!y) return false;
            if (T(u(y, "speech"))) apart = true;
            if (apart && interrogative(y)) return true;
            if ((u(y, "post") as string).includes(",")) apart = true;
            if (isStrongStop(u(y, "post") as string)) return false;
          }
        })() &&
        // (nor an interrogative earlier in the sentence)
        !(() => {
          for (let m = i - 1; ; m--) {
            const y = at(m);
            const post = y ? (u(y, "post") as string) : "";
            if (!y || isStrongStop(post) || post.includes(";")) return false;
            if (interrogative(y)) return true;
          }
        })();
      // οὐχὶ σκότος ἡ ἡμέρα τοῦ κυρίου; "[Is] not the day of the lord
      // darkness?": a verbless οὐχί question supplies "[is]"/"[are]"
      if (
        !ok &&
        lemmaIn(x, "οὐχί") &&
        (() => {
          for (let m = i + 1; ; m++) {
            const y = at(m);
            if (!y || isFinite(y) || interrogative(y) || is(y, "R")) return false;
            if ((u(y, "post") as string).includes(";")) return true;
            if (isStrongStop(u(y, "post") as string)) return false;
          }
        })()
      ) {
        // (the first nominative, or a neuter that may be one: ταῦτα)
        const nom = range(6, i + 1).find(
          (m) =>
            at(m) &&
            is(at(m), "N", "A", "P", "D") &&
            (caseOf(at(m)) === "N" || (genOf(at(m)) === "N" && caseOf(at(m)) === "A"))
        );
        const ny = nom === undefined ? false : at(nom);
        const pers = ny && is(ny, "P") ? tagField(tp(ny), "person") : false;
        v[i] = uPlus(setSense(x, "not"), {
          "ou-verbless":
            pers === "1" && ny && numOf(ny) === "S"
              ? "[am]"
              : (ny && numOf(ny) === "P") || pers === "2"
                ? "[are]"
                : "[is]",
        });
      }
      // (past a comma the verb is in another span: Οὐχὶ σύ, κύριέ μου
      // βασιλεῦ, ὤμοσας ...; "you, my lord king, did you not swear ...?";
      // the negation joins it here, its capital going to the next word)
      const far = ok && range((k as number) - i, i).some((m) => !noPost(at(m)));
      if (far) {
        const kk = k as number;
        const neg = lemmaIn(x, "οὐχί") ? setSense(x, "not") : x;
        v[kk] = uPlus(at(kk) as Unit, {
          refs: [...(u(neg, "refs") as Ref[]), ...(u(at(kk), "refs") as Ref[])],
          "neg-q": true,
        });
        v[i + 1] = uPlus(at(i + 1) as Unit, {
          cap: T(u(x, "cap")) || T(u(at(i + 1), "cap")),
          speech: T(u(x, "speech")) || T(u(at(i + 1), "speech")),
        });
        v[i] = uPlus(x, { "merged-away": true });
      } else if (ok) {
        v[i] = uPlus(x, { "ou-q": true });
        v[k as number] = uPlus(at(k as number) as Unit, { "yn-question": true });
      }
    }
  }
  return v.filter((y) => !T(u(y, "merged-away")));
}

// ---- Clauses ---------------------------------------------------------------------------
// Every unit gets 'cl, a number that changes where a clause opens (direct
// speech, a relative, a subordinator, καί before a finite verb). No word
// order rule moves a word into another clause.

/** `mark-questions`: in-question on every unit of a sentence that ends in a Greek question mark. */
function markQuestions(units: Unit[]): Unit[] {
  const acc: Unit[] = new Array(units.length);
  let q = false;
  for (let i = units.length - 1; i >= 0; i--) {
    const x = units[i];
    const post = u(x, "post") as string;
    q = post.includes(";") ? true : isStrongStop(post) ? false : q;
    acc[i] = uPlus(x, { "in-question": q });
  }
  return acc;
}

/**
 * `mark-subject-before`: a third person verb with no nominative in its
 * clause whose subject was stated before a relative clause is marked
 * subject-before: find-subjects gives it no pronoun.
 */
function markSubjectBefore(units: Unit[]): Unit[] {
  const v = [...units];
  const n = v.length;
  const firstOf = new Map<number | F, Unit>();
  for (const x of units) if (!firstOf.has(u(x, "cl"))) firstOf.set(u(x, "cl"), x);
  const relative = (x: Unit): boolean => {
    const f = firstOf.get(u(x, "cl"));
    return !!f && is(f, "R");
  };
  for (let i = 0; i < n; i++) {
    const x = v[i];
    const xp = tagField(tp(x), "person");
    if (!(
      isFinite(x) &&
      (xp === false ? "3" : xp) === "3" &&
      !relative(x) &&
      // (an impersonal verb has none: ἣν ἂν ὁ βασιλεὺς στήσῃ, οὐ δεῖ)
      !lemmaIn(x, "δεῖ", "ἔξεστι", "πρέπω", "συμφέρω") &&
      // (a main clause: not ὅτε ἔβοσκεν, nor speech)
      (() => {
        const f = firstOf.get(u(x, "cl")) as Unit;
        return !(T(u(f, "speech")) || (lemmaIn(f, ...CLAUSE_OPENERS) && f !== x));
      })() &&
      !range(n).some((k) => {
        const y = v[k];
        return (
          u(y, "cl") === u(x, "cl") &&
          caseOf(y) === "N" &&
          isNominal(y) &&
          // (a copula's predicate adjective: ἡ δόξα ἣν ... ἐγενήθη πυρίκαυστος)
          !(lemmaIn(x, "εἰμί", "γίνομαι") && is(y, "A") && k > i)
        );
      })
    )) {
      continue;
    }
    let rel = false;
    for (let k = i - 1; k >= 0; k--) {
      const y = v[k];
      if (isStrongStop(u(y, "post") as string)) break;
      if (isFinite(y) && !relative(y)) break;
      if (is(y, "R")) {
        rel = true;
        continue;
      }
      if (
        rel &&
        // (πᾶς ὃς ἂν ἐπικαλέσηται ... σωθήσεται: πᾶς, or an adjective heading a subject)
        (is(y, "N") || lemmaIn(y, "πᾶς") || T(u(y, "subst"))) &&
        // (a neuter tagged accusative may be nominative: πᾶν ἑρπετὸν ὅ ἐστιν ζῶν ... ἔσται)
        (caseOf(y) === "N" || (caseOf(y) === "A" && genOf(y) === "N" && !T(u(y, "case-fixed")))) &&
        !relative(y) &&
        !(k > 0 && is(v[k - 1], "PREP")) &&
        // (not the subject of a verb of its own clause and stretch: εἰ ἄρα
        // ζῇς, καὶ ὁ θεός σου, ᾧ λατρεύεις, σέσωκε)
        !range(n).some(
          (m) =>
            isFinite(v[m]) &&
            u(v[m], "cl") === u(y, "cl") &&
            v.slice(Math.min(m, k), Math.max(m, k)).every((z) => noPost(z))
        ) &&
        (numOf(y) === numOf(x) || (isNeuterPlural(y) && numOf(x) === "S"))
      ) {
        v[i] = uPlus(x, { "subject-before": true });
        break;
      }
    }
  }
  return v;
}

/** Adjectives that, without a noun, describe the subject rather than name it. */
const PREDICATIVE_ADJECTIVES = [
  "μόνος",
  "πρῶτος",
  "ἔσχατος",
  "ὅλος",
  "πᾶς",
  "ἅπας",
  "ἕκαστος",
  "ὅμοιος",
  "ἄτεκνος",
];
/** Ordinals, predicates of their subject: τρίτος ... ἄρξει "he will rule third". */
const ORDINALS = [
  "δεύτερος",
  "τρίτος",
  "τέταρτος",
  "πέμπτος",
  "ἕκτος",
  "ἕβδομος",
  "ὄγδοος",
  "ἔνατος",
  "δέκατος",
];
/** Nouns of a time an intensive dative names: αὐτῇ τῇ ὥρᾳ "the hour itself". */
const TIME_NOUNS = ["ὥρα", "ἡμέρα", "νύξ", "καιρός", "ἔτος", "μήν", "ἑσπέρα", "πρωί"];
/**
 * Adjectives that, with a masculine genitive or dative article and no noun,
 * name a person (τῷ ἀνόμῳ, τοῦ δικαίου): R6.5's pronoun antecedents.
 * ponytail: a word list; extend it when a diff shows "its" for one of these.
 */
const PERSON_ADJECTIVES = [
  "ἄνομος",
  "ἀσεβής",
  "δίκαιος",
  "ἁμαρτωλός",
  "σοφός",
  "ἄφρων",
  "πτωχός",
  "πένης",
  "ὀρφανός",
  "ἀδύνατος",
  "δυνατός",
  "πονηρός",
  "ὅσιος",
  "ἐχθρός",
  "πλούσιος",
  "ταπεινός",
  "ἀλλότριος",
  "νήπιος",
];
/** Neuters used as adverbs: πολὺ ἐλυπήθη, ἴσα ξύλῳ. */
const ADVERBIAL_NEUTERS = [
  "πολύς",
  "ἴσος",
  "ὀλίγος",
  "μικρός",
  "μέγας",
  "βραχύς",
  "ταχύς",
  "λοιπός",
];
/**
 * After its verb, a state the subject is in (ἐπορεύθη στυγνός "went
 * sullen", ἐκοιμήθη ἄδειπνος). ponytail: a word list, not syntax; add a
 * lemma when the diff shows another predicate read as the subject.
 */
const PREDICATIVE_AFTER = [
  "ἄδειπνος",
  "νῆστις",
  "στυγνός",
  "ἀνυπόδετος",
  "γυμνός",
  "λευκός",
  "πλάγιος",
  "πρεσβύτερος",
  "πλήρης",
  "κενός",
  "ἐλεύθερος",
  "λεπρός",
  "αἰχμάλωτος",
];

/**
 * `mark-substantives` (round 4, R4.1): an anarthrous nominative adjective
 * with no agreeing nominal beside it, in a clause whose finite verbs are all
 * third person and not εἰμί/γίνομαι/ὑπάρχω/φαίνομαι or a passive of naming
 * (there it is the predicate: ὅτι στεῖρα ἦν), with no other nominative of its number in the clause,
 * is a substantive and can head that verb's subject: Φεύγει ἀσεβής "Ungodly
 * flees", κατέφαγον ἀλλότριοι "foreign devoured". A neuter only with its
 * nominative tag set by an override, or with a passive or intransitive
 * verb (κακά, κακόν are as often objects).
 */
function markSubstantives(env: Env, units: Unit[]): Unit[] {
  const n = units.length;
  const at = (k: number): U => (k >= 0 && k < n ? units[k] : false);
  // (also a noun of its number and gender tagged accusative: πόλεις ἔρημοι)
  const nomOf = (x: U, y: U): boolean =>
    !!y &&
    isNominal(y) &&
    numOf(y) === numOf(x) &&
    (caseOf(y) === "N" ||
      // (or an indeclinable: ἕτερα τέσσαρα κέρατα)
      (caseOf(y) === false && is(y, "A")) ||
      (is(y, "N") && caseOf(y) === "A" && genOf(y) !== false && genOf(y) === genOf(x)));
  // (a verb that takes no object: a passive, οὐ κινηθήσεται κακά, or one of
  // coming, falling, being present, ἥξει ἐφ’ ἡμᾶς κακά; other intransitives
  // take an inner object, οὐ προφητεύει ἀγαθά)
  const objectless = (v: Unit): boolean =>
    (tagField(tp(v), "voice") === "P" &&
      !isActiveVoice(unitSense(env, v), tagField(tp(v), "tense"))) ||
    /(έρχομαι|ἔρχομαι|βαίνω|ἥκω|ήκω|πίπτω|πάρειμι)$/.test(lemma(v) as string);
  // (after a preposition, participle or infinitive the neuter is its object:
  // εἰς κενὰ καὶ μάταια, λαλῶν ἄδικα)
  const governed = (i: number): boolean => {
    let k = i - 1;
    while (at(k) && (lemmaIn(at(k), "καί") || (is(at(k), "A") && genOf(at(k)) === "N"))) k--;
    return !!at(k) && (is(at(k), "PREP") || isParticiple(at(k)) || isInfinitive(at(k)));
  };
  return units.map((x, i) => {
    if (!(
      is(x, "A") &&
      !T(u(x, "phrase")) &&
      (caseOf(x) === "N" || (genOf(x) === "N" && caseOf(x) === "A" && !T(u(x, "case-fixed")))) &&
      !isNumeral(x) &&
      !["possessive", "attributive", "absorbed"].includes(u(x, "role") as string) &&
      !lemmaIn(x, ...PREDICATIVE_ADJECTIVES, "οὐδείς", "οὐθείς", "μηδείς") &&
      // (a neuter ordinal is a fraction: τέταρτον σίκλου)
      !(lemmaIn(x, ...ORDINALS) && genOf(x) !== "N")
    )) {
      return x;
    }
    // beside a nominal of its case and number (an article, a noun, another
    // adjective): an attributive or predicate, not a substantive
    if (nomOf(x, at(i - 1))) return x;
    let k = i + 1;
    while (at(k) && lemmaIn(at(k), ...POSTPOSITIVE)) k++;
    if (nomOf(x, at(k))) return x;
    // δεξιὰ καὶ ἀριστερά: joined to a word of another case
    if (
      noPost(x) &&
      lemmaIn(at(k), "καί") &&
      is(at(k + 1), "A") &&
      ![false, "N"].includes(caseOf(at(k + 1)))
    ) {
      return x;
    }
    // its clause, inside its punctuation stretch
    let a = i;
    while (a > 0 && noPost(at(a - 1))) a--;
    let b = i;
    while (b < n - 1 && noPost(at(b))) b++;
    const inCl = units.slice(a, b + 1).filter((y) => u(y, "cl") === u(x, "cl"));
    const verbs = inCl.filter(isFinite);
    if (
      verbs.length === 0 ||
      // (a neuter, nominative or accusative alike, only when tagged by an
      // override or its verbs take no object)
      !(
        genOf(x) !== "N" ||
        T(u(x, "case-fixed")) ||
        (verbs.every(objectless) && !governed(i) && !lemmaIn(x, ...ADVERBIAL_NEUTERS))
      ) ||
      // (not in a list: γονορρυὴς καὶ λεπρός)
      (lemmaIn(x, ...PREDICATIVE_AFTER) &&
        !lemmaIn(at(i - 1), "καί") &&
        units.slice(0, i).some((y) => verbs.includes(y))) ||
      verbs.some((v) => {
        const p = tagField(tp(v), "person");
        return (
          lemmaIn(v, "εἰμί", "γίνομαι", "ὑπάρχω") ||
          /φαίνομαι$/.test(lemma(v) as string) ||
          // ἅγιοι κληθήσονται: a passive of naming takes a predicate
          (tagField(tp(v), "voice") === "P" &&
            lemmaIn(v, "καλέω", "ὀνομάζω", "ἐπονομάζω", "ἐπικαλέω")) ||
          (p !== false && p !== "3") ||
          !(numOf(v) === numOf(x) || (isNeuterPlural(x) && numOf(v) === "S"))
        );
      }) ||
      inCl.some(
        (y) =>
          y !== x &&
          is(y, "N", "P", "D") &&
          (caseOf(y) === "N" ||
            (is(y, "N") && caseOf(y) === false) ||
            // (a neuter noun tagged accusative: ἔθνος ἀνέβη ... ἰσχυρόν)
            (is(y, "N") && genOf(y) === "N" && genOf(x) === "N" && caseOf(y) === "A")) &&
          [false, numOf(x)].includes(numOf(y)) &&
          !T(u(y, "prep-obj"))
      )
    ) {
      return x;
    }
    return uPlus(x, { subst: true });
  });
}

// ποιέω's objects that are deeds done, not things made: "do" (#72, owner
// 2026-12-02). Nouns, and neuter adjectives standing alone (τὸ πονηρόν).
// ponytail: word lists; extend them when a diff shows a deed made.
const DEED_NOUNS = [
  "ἔργον",
  "ἐργασία",
  "ποίημα",
  "ῥῆμα",
  "λόγος",
  "πρᾶγμα",
  "κρίμα",
  "κρίσις",
  "δίκη",
  "ἐκδίκησις",
  "ἔλεος",
  "ἐλεημοσύνη",
  "οἰκτιρμός",
  "χρηστότης",
  "ἀγαθωσύνη",
  "δικαιοσύνη",
  "ἀλήθεια",
  "θέλημα",
  "ἐντολή",
  "νόμος",
  "πρόσταγμα",
  "δικαίωμα",
  "λατρεία",
  "ἐπιτήδευμα",
  "ἀνομία",
  "ἀνόμημα",
  "ἀδικία",
  "ἀδίκημα",
  "ἁμαρτία",
  "ἁμάρτημα",
  "παράπτωμα",
  "παρανομία",
  "ἀσέβεια",
  "πονηρία",
  "κακία",
  "ἀφροσύνη",
  "βδέλυγμα",
  "ἀκαθαρσία",
  "πορνεία",
  "ψεῦδος",
  "δόλος",
  "φόνος",
  "ὕβρις",
  "ὑπερηφανία",
];
const DEED_ADJECTIVES = [
  "πονηρός",
  "κακός",
  "ἀγαθός",
  "καλός",
  "εὐθής",
  "ἀρεστός",
  "δίκαιος",
  "ἄδικος",
  "ἄνομος",
  "μέγας",
  "θαυμάσιος",
  "ἔνδοξος",
  "πολύς",
  "ὅσιος",
  "μάταιος",
  "ψευδής",
];
// a neuter pronoun standing alone is a deed: τί ἐποίησας, τοῦτο ποιήσατε,
// πάντα ὅσα ἐνετείλατο ... ἐποίησεν (not αὐτό "it", which is often a thing)
const DEED_PRONOUNS = [
  "οὗτος",
  "ὅδε",
  "ἐκεῖνος",
  "τοιοῦτος",
  "τίς",
  "τις",
  "ὅς",
  "ὅσος",
  "ὅστις",
  "πᾶς",
  "ἅπας",
  "οὐδείς",
  "οὐθείς",
  "μηδείς",
];
// an accusative of manner or time, not an object: ὃν τρόπον ἐποίησεν
const NOT_OBJECTS = ["τρόπος", "πρωί", "ὀψέ"];
const DEED_ADVERBS = ["εὖ", "κακῶς", "καλῶς"];

/**
 * ποιέω "do" or "make" by its object (#72, owner 2026-12-02): "do" when
 * the object is a deed (τὸ πονηρόν, τὰ ἔργα, κρίμα, ἔλεος, a neuter
 * pronoun standing alone: τί, τοῦτο, πάντα ὅσα), or when it has none
 * (οὕτως ἐποίησεν "so he did"); "make" (the default) for a thing made, a
 * person (ποιήσω σε εἰς ἔθνος), or αὐτό. A passive asks the same of its
 * subject. An override's sense wins.
 */
function markPoieo(env: Env, units: Unit[]): Unit[] {
  if (!units.some((x) => lemmaIn(x, "ποιέω"))) return units;
  const n = units.length;
  const at = (k: number): U => (k >= 0 && k < n ? units[k] : false);
  // (an accusative after a preposition is its object: κατὰ πάντα)
  const governed = (k: number): boolean => {
    // (back over its article and adjectives, not past another noun: ποιήσεις
    // ἐπὶ τὸ λόγιον κροσούς; a relative has its own: ἐν ᾧ)
    let j = k - 1;
    while (
      !is(at(k), "R", "K") &&
      at(j) &&
      ((is(at(j), "T", "A", "D", "S") && agree(at(j), at(k))) ||
        // (past a name in apposition: διὰ Ἰωναθὰν τὸν πατέρα)
        (is(at(j), "N") && caseOf(at(j)) === false))
    )
      j--;
    return is(at(j), "PREP");
  };
  // the head a word stands for: a noun, or an adjective or pronoun with no
  // noun of its case beside it (agreeing within two words)
  const standsAlone = (k: number): boolean =>
    ![-2, -1, 1, 2].some((d) => is(at(k + d), "N") && agree(at(k), at(k + d)));
  // (a genitive or dative masculine form is the neuter's too: ἐν πᾶσιν οἷς)
  const neuterish = (y: U): boolean =>
    genOf(y) === "N" || (genOf(y) === "M" && ["G", "D"].includes(caseOf(y) as string));
  // a relative's antecedent: the nominal before it agreeing in gender and number
  const antecedent = (k: number): number | F => {
    for (let j = k - 1; j >= Math.max(0, k - 6); j--) {
      const y = at(j);
      if (isFinite(y)) return false;
      if (
        is(y, "N", "A", "D", "K") &&
        numOf(y) === numOf(at(k)) &&
        ([false, genOf(at(k))].includes(genOf(y)) ||
          (caseOf(y) === caseOf(at(k)) && neuterish(y) && neuterish(at(k)))) &&
        !is(y, "T")
      )
        // (past an adjective to its noun: τὰ σκεύη τὰ χρυσᾶ ἅ)
        if (is(y, "N") || standsAlone(j)) return j;
    }
    return false;
  };
  // αὐτός's noun: the nearest noun before it of its gender and number
  const noun = (k: number): number | F => {
    for (let j = k - 1; j >= Math.max(0, k - 20); j--) {
      const y = at(j);
      if (
        is(y, "N") &&
        numOf(y) === numOf(at(k)) &&
        genOf(y) !== false &&
        genOf(y) === genOf(at(k))
      )
        return j;
    }
    return false;
  };
  // what a head is: a neuter pronoun standing for a deed ("pronoun"), a deed
  // ("deed"), a noun for a thing or person ("thing"), or neither
  type Kind = "pronoun" | "deed" | "weak" | "predicate" | "thing" | "other" | "none";
  const kind = (k: number, i: number, depth = 0): Kind => {
    const y = at(k);
    // a predicate with ὡς: τὴν γῆν ὡς οὐδὲν ἐποίησεν "made as nothing"; a
    // noun with it is a comparison, no object: ὡσεὶ ξυρὸν ... ἐποίησας δόλον
    if (lemmaIn(at(k - 1), "ὡς", "ὡσεί", "ὥσπερ")) return is(y, "A") ? "other" : "none";
    if (is(y, "N")) return lemmaIn(y, ...DEED_NOUNS) ? "deed" : "thing";
    // a numeral standing alone counts what follows: ποιήσῃ μίαν ἀπὸ πασῶν
    // τῶν ἐντολῶν "do one", ποιήσει μίαν τῶν τρυγόνων "make one"
    if (isNumeral(y)) {
      const j = range(5, k + 1).find((j) => is(at(j), "N"));
      return j !== undefined && lemmaIn(at(j), ...DEED_NOUNS) ? "deed" : "other";
    }
    // a relative stands for its antecedent (ἃ ἐποίησεν after τὰ ἔργα); a
    // pronoun αὐτός for the noun of its gender and number before it
    // (τὰ κρίματα ... ποιήσετε αὐτά)
    const a =
      depth > 0 ? false : is(y, "R", "K") ? antecedent(k) : lemmaIn(y, "αὐτός") ? noun(k) : false;
    if (a !== false) {
      const ka = kind(a, i, 1);
      return ka === "pronoun" ? "pronoun" : ka;
    }
    // (a masculine or feminine adjective standing alone beside the object
    // is its predicate: μὴ ἀκύρους ποιήσῃς ἐμοὺς λόγους "make my words
    // invalid")
    if (
      is(y, "A") &&
      !isNumeral(y) &&
      depth === 0 &&
      ["M", "F"].includes(genOf(y) as string) &&
      !is(at(k - 1), "T") &&
      range(Math.abs(k - i), Math.min(k, i)).every((j) => noPost(at(j)) && !lemmaIn(at(j), "καί"))
    )
      return "predicate";
    if (!neuterish(y) || lemmaIn(y, "αὐτός")) return "other";
    // (with no article, beside another object, a predicate: τὰ σύμπαντα ἃ
    // ἐποίησεν καλά "made good")
    if (is(y, "A") && lemmaIn(y, ...DEED_ADJECTIVES)) return is(at(k - 1), "T") ? "deed" : "weak";
    return lemmaIn(y, ...DEED_PRONOUNS) ? "pronoun" : "other";
  };
  return units.map((x, i) => {
    if (!lemmaIn(x, "ποιέω") || T(u(x, "sense")) || !is(x, "V")) return x;
    const passive = tagField(tp(x), "voice") === "P";
    const inCl = (k: number): boolean =>
      k !== i && !!at(k) && u(at(k), "cl") === u(x, "cl") && Math.abs(k - i) <= 8;
    // its object (a passive's subject): the nominals of its case in its clause
    const heads0 = range(n)
      .filter(inCl)
      .filter((k) => {
        const y = at(k);
        const c = caseOf(y);
        const ok = passive
          ? c === "N" || (c === "A" && genOf(y) === "N")
          : c === "A" ||
            // (a relative attracted to its antecedent's case: πάντων ὧν
            // ἐποίησεν, ταῖς δαμάλεσιν αἷς ἐποίησεν)
            ((c === "G" || c === "D") && is(y, "R", "K") && k < i) ||
            // (a neuter noun after a first or second person, tagged
            // nominative: ποιήσωμεν τείχη)
            (c === "N" &&
              is(y, "N") &&
              genOf(y) === "N" &&
              k > i &&
              ["1", "2"].includes(tagField(tp(x), "person") as string));
        return (
          ok &&
          (is(y, "N", "A", "D", "P", "R", "K", "I", "F") ||
            // (an article before a preposition heads its phrase: ποίησον τὸ
            // περὶ τῆς ἁμαρτίας)
            (is(y, "T") &&
              (is(at(k + 1), "PREP") ||
                // (or before a word with no case: τὸ πάσχα)
                (!!at(k + 1) && caseOf(at(k + 1)) === false && !is(at(k + 1), "V", "ADV"))))) &&
          !lemmaIn(y, ...NOT_OBJECTS) &&
          // (nor a relative before its noun: ὃν τρόπον ἐποίησας)
          !(is(y, "R", "K") && is(at(k + 1), "N") && agree(y, at(k + 1))) &&
          // (not another verb's: no verb between, ποιήσει τὸ πονηρὸν ...
          // παρελθεῖν τὴν διαθήκην)
          // (a passive participle takes none: οἱ εὑρεθέντες τὸ φάσεκ)
          !range(Math.abs(k - i) - 1, Math.min(k, i) + 1).some(
            (j) =>
              is(at(j), "V") &&
              !(k > i && isParticiple(at(j)) && tagField(tp(at(j)), "voice") === "P")
          ) &&
          // (nor past καί after it: ἐποίησεν ... καὶ ἰδοὺ ταῦτα γέγραπται;
          // a second object joined by καί is like the first)
          !(
            k > i &&
            range(k - i - 1, i + 1).some((j) => lemmaIn(at(j), "καί")) &&
            // (a noun, unless a verb follows it: κακὸν καὶ ὀνειδισμὸν οὐκ ἔλαβεν)
            (!is(y, "N") ||
              caseOf(y) === "N" ||
              range(4, k + 1).some(
                (j) => is(at(j), "V") && !range(j - k - 1, k + 1).some((m) => lemmaIn(at(m), "καί"))
              ))
          ) &&
          !governed(k) &&
          (is(y, "N", "R", "K", "P", "F") || standsAlone(k))
        );
      });
    // (a time is not the object beside another: ἓξ ἡμέρας ποιήσεις τὰ ἔργα
    // σου; alone it is, ἐποίησαν ἑπτὰ ἡμέρας)
    const time = (k: number): boolean =>
      lemmaIn(at(k), ...TIME_NOUNS) &&
      [at(k - 1), at(k - 2)].some((z) => isNumeral(z) || lemmaIn(z, "πᾶς"));
    const heads = heads0.every(time) ? heads0 : heads0.filter((k) => !time(k));
    const kinds0 = heads.map((k) => kind(k, i));
    const kinds = kinds0.filter((k) => k !== "none");
    const d =
      // εὖ ποιήσω σε "I will do well to you"
      [i - 2, i - 1, i + 1, i + 2].some((k) => inCl(k) && lemmaIn(at(k), ...DEED_ADVERBS)) ||
      kinds.includes("pronoun") ||
      (!kinds.includes("thing") &&
        !kinds.includes("predicate") &&
        (kinds.includes("deed") ||
          (kinds.includes("weak") &&
            !heads.some((k, j) => kinds0[j] === "other" && !is(at(k), "P", "F"))))) ||
      kinds.length === 0;
    return d && senseOf(env, "ποιέω", "do") ? setSense(x, "do") : x;
  });
}

/**
 * A subjunctive joined by καί or δέ to an ἵνα/ὅπως clause past a comma
 * keeps its "may" (R12.5): ἵνα ... πορεύησθε, καὶ τὰ κρίματά μου
 * φυλάξησθε καὶ ποιήσητε "may go, and may guard and may do". Back to the
 * ἵνα/ὅπως in its sentence, with no finite indicative or imperative, other
 * subordinator or speech between, and a καί or δέ after the last verb.
 */
function markMayCont(units: Unit[]): Unit[] {
  return units.map((x, i) => {
    if (!(is(x, "V") && mood(x) === "S") || T(u(x, "prohibit"))) return x;
    let joined = false;
    for (let k = i - 1; k >= 0; k--) {
      const y = units[k];
      if (isStrongStop(u(y, "post") as string) || T(u(units[k + 1], "speech"))) return x;
      if (lemmaIn(y, "ἵνα", "ὅπως")) return joined ? uPlus(x, { "may-cont": true }) : x;
      if (lemmaIn(y, "καί", "δέ") && !joined && !units.slice(k + 1, i).some((z) => is(z, "V")))
        joined = true;
      if (isFinite(y) && mood(y) !== "S") return x;
      if (lemmaIn(y, ...SUBORDINATORS.filter((s) => !["ἵνα", "ὅπως", "μή"].includes(s)))) return x;
    }
    return x;
  });
}

/**
 * A passive form that is a true passive even where its sense is rendered
 * active or middle (R12.4): one with ὑπό + genitive after it in its clause,
 * within four words (οἱ λελυτρωμένοι ὑπὸ Κυρίου "redeemed by the lord"),
 * and a perfect of a middle sense with no accusative in its clause
 * (ἐπικέκληται τὸ ὄνομά μου "my name has been called upon", λελυτρωμένοι
 * "redeemed").
 */
function markAgents(env: Env, units: Unit[]): Unit[] {
  return units.map((x, i) => {
    if (!(is(x, "V") && tagField(tp(x), "voice") === "P")) return x;
    const agent = range(4, i + 1).some(
      (k) =>
        k + 1 < units.length &&
        lemmaIn(units[k], "ὑπό") &&
        u(units[k], "cl") === u(x, "cl") &&
        caseOf(units[k + 1]) === "G" &&
        // (not past a comma: ἀπέστραπται ὀργήν, ὑπ’ αὐτοῦ ἐκάμφθησαν)
        range(k - i, i).every((j) => noPost(units[j]))
    );
    const perfect = ["R", "L"].includes(tagField(tp(x), "tense") as string);
    const middleNoObject =
      perfect &&
      // ponytail: two verbs whose middle is transitive (an intransitive
      // middle, ἀναπέπαυται "has reposed", stays); list others when a diff
      // shows a perfect passive made active
      lemmaIn(x, "λυτρόω", "ἐπικαλέω") &&
      field(unitSense(env, x), "voice") === "middle" &&
      !units.some(
        (y, k) =>
          y !== x &&
          u(y, "cl") === u(x, "cl") &&
          isNominal(y) &&
          caseOf(y) === "A" &&
          // (not a neuter, which may be its subject: τὸ ὄνομά μου)
          (genOf(y) !== "N" || T(u(y, "case-fixed"))) &&
          // (not a preposition's: ἐφ’ οὓς ἐπικέκληται)
          !is(units[k - 1], "PREP")
      );
    // μιμνῄσκω, rendered active ("remember"), with a thing for subject is
    // remembered: τὸ ὄνομα Ἰσραὴλ οὐ μὴ μνησθῇ "will not be remembered"
    // ponytail: one verb; list others when a diff shows a thing acting
    // (its subject right after it, past an article: a nominative of its
    // number, or a neuter)
    const after = is(units[i + 1], "T") ? units[i + 2] : units[i + 1];
    const thingSubject =
      lemmaIn(x, "μιμνῄσκω") &&
      tagField(tp(x), "person") === "3" &&
      !!after &&
      is(after, "N") &&
      ((caseOf(after) === "N" && numOf(after) === numOf(x)) ||
        (genOf(after) === "N" && ["N", "A"].includes(caseOf(after) as string))) &&
      !isPersonNoun(env, after) &&
      !isNameLike(env, after);
    return agent || middleNoObject || thingSubject ? uPlus(x, { "true-passive": true }) : x;
  });
}

/**
 * A relative X has an antecedent in BEFORE (the units before it, nearest
 * first): a nominal agreeing with it in number and gender back to the last
 * finite verb of its sentence (τὴν σκηνὴν Κυρίου ἥν; ἄνθρωπος ἢ γυνὴ ὅς).
 * None after a verb (εἰσὶν οἵ) or past one (ζητεῖ φιλίαν, ὃς δὲ μισεῖ: "who").
 */
function hasAntecedent(before: readonly Unit[], x: Unit): boolean {
  for (const y of before) {
    if (isStrongStop(u(y, "post") as string) || isFinite(y)) return false;
    if (u(y, "role") === "possessive") continue;
    if (
      (is(y, "N", "A", "P", "D") || isParticiple(y) || T(u(y, "phrase"))) &&
      (numOf(y) === false || numOf(x) === false || numOf(y) === numOf(x)) &&
      (genOf(y) === false ||
        genOf(x) === false ||
        genOf(y) === genOf(x) ||
        // (ὧν is any gender; οὗ, ᾧ, οἷς masculine or neuter)
        (caseOf(x) === "G" && numOf(x) === "P") ||
        (["G", "D"].includes(caseOf(x) as string) && genOf(x) !== "F" && genOf(y) !== "F"))
    )
      return true;
  }
  return false;
}

/**
 * `mark-clauses`: cl, the clause number, on every unit (after mark-questions).
 * A relative clause ends at a finite verb after its own one with no
 * conjunction between (from its last comma, if any): ἡ δόξα ἣν εὐλόγησαν οἱ
 * πατέρες ἡμῶν ἐγενήθη, ὁ θεός σου, ᾧ λατρεύεις, σέσωκέ σε. The words after
 * it are a clause of their own: its subject was stated before the relative
 * (mark-subject-before), or, after a nominative masculine or feminine
 * relative with no antecedent (ὃς κρύπτει ἀδικήματα ζητεῖ φιλίαν), is that
 * relative clause (`subject-before`, `rel-head`: "Who hides wrongdoings
 * seeks friendship").
 */
export function markClauses(units: Unit[]): Unit[] {
  const us = markQuestions(units);
  const acc: Unit[] = [];
  let next = 0;
  let cl = 0;
  // the open relative clause: the clause it interrupts (false: none), its
  // nominative masculine/feminine head, whether its verb came, its last comma
  type Rel = {
    nom: boolean;
    verb: boolean;
    joined: boolean;
    comma: number;
    opened: number;
    lastVerb: number;
  };
  let rel: Rel | F = false;
  let lastOpen = -1;
  for (let i = 0; i < us.length; i++) {
    let x = us[i];
    const rest = us.slice(i + 1);
    const nx = rest.length > 0 ? rest[0] : false;
    const relative = is(x, "R") && u(x, "role") !== "possessive";
    const opens =
      acc.length > 0 &&
      (T(u(x, "speech")) ||
        T(u(x, "opener")) ||
        relative ||
        (lemmaIn(x, ...CLAUSE_OPENERS) &&
          !is(x, "PREP") &&
          // ὅσα ἐάν, οὗ ἐάν: "ever", inside the relative's clause
          !(lemmaIn(x, "ἐάν") && is(acc[acc.length - 1], "R", "ADV"))) ||
        (lemmaIn(x, "ἕως") && !(nx && caseOf(nx) === "G")) ||
        (lemmaIn(x, "καί") &&
          !!nx &&
          (isFinite(nx) || (lemmaIn(nx, "οὐ", "μή") && rest.length > 1 && isFinite(rest[1])))));
    if (opens) {
      next++;
      cl = next;
      lastOpen = i;
    }
    if (rel && T(u(x, "speech"))) rel = false;
    if (relative && (opens || acc.length === 0)) {
      const ante = hasAntecedent([...acc].reverse(), x);
      rel = {
        // (opening its sentence or clause: first, after a stop, after καί
        // or ἀλλά, or after a comma with δέ, γάρ after it: φιλίαν, ὃς δὲ μισεῖ)
        nom:
          !ante &&
          caseOf(x) === "N" &&
          ["M", "F"].includes(genOf(x) as string) &&
          (acc.length === 0 ||
            isStrongStop(u(acc[acc.length - 1], "post") as string) ||
            lemmaIn(acc[acc.length - 1], "καί", "ἀλλά") ||
            (!noPost(acc[acc.length - 1]) && !!nx && lemmaIn(nx, "δέ", "γάρ", "οὖν", "μέν"))),
        verb: false,
        joined: false,
        comma: -1,
        opened: i,
        lastVerb: i,
      };
    } else if (
      rel &&
      rel.verb &&
      isFinite(x) &&
      (lastOpen <= rel.opened || rel.comma > lastOpen) &&
      // no conjunction since the relative's last verb (οὓς σὺ οἶδας καὶ σὺ
      // ἀκήκοας), nor an indirect question (οἷς οὐκ οἶδα πόθεν εἰσίν)
      !rel.joined &&
      !(acc.length > 0 && isInterrogative(acc[acc.length - 1]))
    ) {
      next++;
      // the main clause takes the nominatives right before its verb that the
      // relative clause cannot: its subject pronoun (ἐπ’ αὐτὴν ἐγὼ ἄρχομαι),
      // after a nominative relative any nominative (ὃ πίνεται ἐν παντὶ
      // ἀγγίῳ ἀκάθαρτον ἔσται), else one not agreeing with the relative
      // clause's (ἃς ἀφωρισμένη ἐστὶν ἀκάθαρτος ἔσται)
      const r = rel;
      // (a neuter tagged accusative may be nominative)
      const nomCase = (y: Unit): boolean =>
        caseOf(y) === "N" ||
        (caseOf(y) === "A" && genOf(y) === "N" && !T(u(y, "case-fixed")) && !is(y, "P", "R"));
      const mainNom = (k: number): boolean => {
        const y = acc[k];
        if (!nomCase(y)) return false;
        if (is(y, "P"))
          return lemmaIn(y, "αὐτός")
            ? numOf(y) === numOf(x)
            : tagField(tp(y), "person") === tagField(tp(x), "person");
        if (!isNominal(y)) return false;
        // (ἐφ’ ᾗ ἂν κοιμηθῇ ἀκάθαρτος ἔσται: the copula's predicate)
        if (k === i - 1 && is(y, "A") && lemmaIn(x, "εἰμί", "γίνομαι")) return true;
        if (caseOf(acc[r.opened]) === "N") return true;
        // (οὓς λαλήσουσιν ἀσεβεῖς: the relative verb's own subject stays)
        const earlier = acc
          .slice(r.opened + 1, k)
          .filter((z) => nomCase(z) && (isNominal(z) || is(z, "P")));
        return (
          earlier.length > 0 && !earlier.some((z) => numOf(z) === numOf(y) && genOf(z) === genOf(y))
        );
      };
      let from = r.comma >= 0 ? r.comma + 1 : i;
      while (from - 1 > r.lastVerb && noPost(acc[from - 1])) {
        const k = from - 1;
        // (a possessive goes with its noun: ἀκαθαρσία αὐτοῦ ἐστίν)
        if (u(acc[k], "role") === "possessive" && k - 1 > r.lastVerb && mainNom(k - 1))
          from = k - 1;
        else if (mainNom(k) || (is(acc[k], "T") && from < i && mainNom(from))) from = k;
        else break;
      }
      for (let k = from; k < acc.length; k++) acc[k] = uPlus(acc[k], { cl: next });
      cl = next;
      if (rel.nom) {
        x = uPlus(x, { "subject-before": true });
        acc[rel.opened] = uPlus(acc[rel.opened], { "rel-head": true });
      }
      rel = false;
    }
    if (rel && isFinite(x) && i > rel.opened)
      rel = { ...rel, verb: true, joined: false, lastVerb: i };
    else if (rel && rel.verb && (is(x, "CONJ", "R") || lemmaIn(x, "ἤ")))
      rel = { ...rel, joined: true };
    acc.push(uPlus(x, { cl }));
    const post = u(x, "post") as string;
    if (rel && isStrongStop(post)) rel = false;
    // (a conjunction before the comma joined words before it: ἀλλ’ ἢ παρὰ
    // Δαρείου τοῦ βασιλέως, ῥιφήσεται)
    else if (rel && rel.verb && post !== "") rel = { ...rel, comma: i, joined: false };
  }
  return mergeComparisons(acc);
}

/** The comparison particles: ὡς πῦρ "as fire". */
export const COMPARISONS = ["ὡς", "ὡσεί", "ὥσπερ"];

/**
 * A verbless ὡς/ὡσεί/ὥσπερ comparison right after a finite verb (no
 * punctuation between) is no clause of its own: it stays in the verb's, so
 * the subject after it can move (ἐκκαυθήσεται ὡς πῦρ ὁ ζῆλός σου "your zeal
 * will be kindled as fire"; round 5, R5.3).
 */
function mergeComparisons(us: readonly Unit[]): Unit[] {
  // each comparison's stretch: from ὡς to its clause's first punctuation
  const stretch = (i: number): number[] => {
    const out: number[] = [];
    for (let k = i; k < us.length && u(us[k], "cl") === u(us[i], "cl"); k++) {
      out.push(k);
      if (!noPost(us[k])) break;
    }
    return out;
  };
  const moved = us.flatMap((x, i) => {
    if (!(
      i > 0 &&
      lemmaIn(x, ...COMPARISONS) &&
      u(x, "cl") !== u(us[i - 1], "cl") &&
      isFinite(us[i - 1]) &&
      noPost(us[i - 1]) &&
      !T(u(x, "speech"))
    ))
      return [];
    const ks = stretch(i);
    return ks.some((k) => isFinite(us[k])) ? [] : ks.map((k) => [k, u(us[i - 1], "cl")] as const);
  });
  if (moved.length === 0) return [...us];
  const to = new Map(moved);
  return us.map((y, k) =>
    to.has(k) ? uPlus(y, { cl: to.get(k) as number, comparison: lemmaIn(y, ...COMPARISONS) }) : y
  );
}

/**
 * `mark-oaths`: in a stretch with a verb of swearing, κατά + genitive is
 * "by", and an accusative θεός or κύριος is what one swears by.
 */
function markOaths(env: Env, units: Unit[]): Unit[] {
  const v = [...units];
  const n = v.length;
  const at = (i: number): U => (i >= 0 && i < n ? v[i] : false);
  const stretch = (i: number): U[] => {
    let start = i;
    while (start > 0 && noPost(at(start - 1))) start--;
    let end = i;
    while (end < n - 1 && noPost(at(end))) end++;
    end++;
    return range(end - start, start).map(at);
  };
  for (let i = 0; i < n; i++) {
    const x = at(i) as Unit;
    const sx = u(x, "sense");
    if (
      ((lemmaIn(x, "κατά") &&
        is(x, "PREP") &&
        (sx === false || sx === "against") &&
        at(i + 1) &&
        (caseOf(at(i + 1)) === "G" || caseOf(at(i + 1)) === false) &&
        caseOf(at(i + 1)) !== "A") ||
        (lemmaIn(x, "θεός", "κύριος") && caseOf(x) === "A" && !T(u(x, "phrase-prep")))) &&
      stretch(i).some((y) => is(y, "V") && lemmaIn(y, ...SWEARING))
    ) {
      if (is(x, "PREP")) {
        if (senseOf(env, "κατά", "by")) v[i] = setSense(x, "by");
      } else {
        // the phrase's first word: its article, if any
        const k = at(i - 1) && is(at(i - 1), "T") && agree(at(i - 1), x) ? i - 1 : i;
        if (u(at(k), "helper") === "") v[k] = uPlus(at(k) as Unit, { helper: "by" });
      }
    }
  }
  return v;
}

/** `verse-units`: the analysis passes before pronoun resolution. */
export function verseUnits(env: Env, ref: string, words: WordRow[]): Unit[] {
  return setHelpers(verseUnitsByRule(env, ref, words));
}

/**
 * A word override's `helper:` replaces the case helper the rules left on
 * that word ("" removes it), before word order moves it with its phrase.
 */
function setHelpers(units0: Unit[]): Unit[] {
  // (an article's helper "of" makes its infinitive a gerund: "of knowing")
  const ofArticle = (y: U): boolean =>
    !!y && is(y, "T") && u(y, "role") === "infinitive" && !["", false].includes(u(y, "helper-set"));
  // ἐκ ποίας χώρας "out of what sort of country", ποίᾳ γῇ "to what sort of
  // earth": ποῖος heads its noun phrase, so the words of its case after it
  // (past a postpositive) take no helper of their own
  const units = units0.map((x, i) => {
    let k = i - 1;
    while (k >= 0 && lemmaIn(units0[k], ...POSTPOSITIVE)) k--;
    let j = k;
    while (j >= 0 && is(units0[j], "T") && caseOf(units0[j]) === caseOf(x)) j--;
    const p = j >= 0 ? units0[j] : false;
    return p &&
      lemmaIn(p, "ποῖος") &&
      is(x, "N", "T", "A") &&
      caseOf(p) === caseOf(x) &&
      numOf(p) === numOf(x) &&
      noPost(p)
      ? uPlus(x, { helper: "" })
      : x;
  });
  return units.map((x, i) => {
    const h = u(x, "helper-set");
    const g = isInfinitive(x) && ofArticle(i > 0 ? units[i - 1] : false);
    const y = g ? uPlus(x, { gerund: true }) : x;
    return h === false ? y : uPlus(y, { helper: h });
  });
}

/**
 * `mark-address`: Εὐλόγει ἡ ψυχή μου τὸν κύριον "Bless, my soul, the lord":
 * a nominative or vocative noun phrase right after a second person
 * imperative (not εἰμί, γίνομαι or a passive of naming, which take a
 * predicate) is addressed, not the object; it is vocative and set off by
 * commas (round 5b, R5.8). A neuter only with its case tagged (σαλπίσατε τὰ
 * θεμέλια may be the object) or before the verb's accusative object.
 */
function markAddress(env: Env, units: Unit[]): Unit[] {
  const v = [...units];
  const n = v.length;
  for (let i = 0; i < n - 1; i++) {
    const x = v[i];
    if (!(
      is(x, "V") &&
      mood(x) === "M" &&
      tagField(tp(x), "person") === "2" &&
      noPost(x) &&
      // (κάθου χήρα "sit [as] widow": a predicate; ἴδε ὁ θεός "see, God
      // [is]": a pointer; μὴ παρεκτείνου πένης ὤν: a prohibition's predicate)
      // ponytail: a lemma list; extend it when a diff shows a predicate
      !lemmaIn(x, "εἰμί", "γίνομαι", "κάθημαι", "καθίζω", "μένω", "ὁράω", "εἶδον", "βλέπω") &&
      !(i > 0 && lemmaIn(v[i - 1], "μή", "μηδέ")) &&
      !(tagField(tp(x), "voice") === "P" && lemmaIn(x, "καλέω", "ὀνομάζω", "ἐπονομάζω"))
    ))
      continue;
    // the phrase: article, adjectives, nouns of its case, a possessive
    let e = i + 1;
    let noun: Unit | F = false;
    for (; e < n; e++) {
      const y = v[e];
      const vc = ["N", "V"].includes(caseOf(y) as string);
      if (vc && is(y, "T", "A", "N") && !isParticiple(y)) {
        if (is(y, "N")) noun = y;
        if (!noPost(y)) {
          e++;
          break;
        }
        continue;
      }
      // (its possessive or genitive: τὰ θεμέλια τῆς γῆς)
      if (
        noun &&
        ((is(y, "P") && u(y, "role") === "possessive") ||
          (is(y, "T", "N", "A") &&
            caseOf(y) === "G" &&
            // (μνήσθητι ὁ θεὸς Τωβία: a name is a genitive verb's)
            !(isNameLike(env, y) && field(unitSense(env, x), "genitive") !== false)))
      ) {
        if (!noPost(y)) {
          e++;
          break;
        }
        continue;
      }
      break;
    }
    if (!noun) continue;
    const neuter = genOf(noun) === "N";
    const nx = e < n ? v[e] : false;
    if (
      neuter &&
      !T(u(noun, "case-fixed")) &&
      !(nx && is(nx, "N") && caseOf(nx) === "A" && genOf(nx) !== "N")
    )
      continue;
    for (let k = i + 1; k < e; k++)
      if (["N", "V"].includes(caseOf(v[k]) as string)) v[k] = withCase(v[k], "V");
    v[i] = uPlus(v[i], { post: "," });
    const last = v[e - 1];
    if (noPost(last) && e < n) v[e - 1] = uPlus(last, { post: "," });
    i = e - 1;
  }
  return v;
}

/**
 * `mark-nominal`: the clauses with no finite verb in their sentence, which
 * may take a supplied linking verb (owner, 2026-12-02, #72 Q7: "supply it";
 * render's supplyCopula decides where). A clause counts only when it opens
 * its sentence, speech, or a καί, ὅτι, διότι or ἀλλά clause (a relative
 * clause only for ᾧ ὄνομα), and no later verb of its sentence stands in a
 * clause a relative's closing opened (that verb may be its own: ὁ θεός, ᾧ
 * λατρεύεις, σέσωκέ σε). `nominal-past` when the nearest finite indicative
 * of the verse, back then forward, not across a speech opening, is past
 * (καὶ χεὶρ Κυρίου ἐπὶ τὸν Ἠλειού· καὶ συνέσφιγξεν "[was]").
 */
function markNominal(units: Unit[]): Unit[] {
  const n = units.length;
  // sentence index of each unit: a strong stop ends one
  const sent: number[] = [];
  for (let i = 0, s = 0; i < n; i++) {
    sent.push(s);
    if (isStrongStop(u(units[i], "post") as string)) s++;
  }
  const key = (i: number): string => `${sent[i]}.${u(units[i], "cl")}`;
  const first = new Map<string, number>();
  units.forEach((_, i) => {
    if (!first.has(key(i))) first.set(key(i), i);
  });
  const opensProperly = (i: number): boolean => {
    const x = units[i];
    return (
      i === 0 ||
      sent[i - 1] !== sent[i] ||
      T(u(x, "speech")) ||
      T(u(x, "opener")) ||
      is(x, "R") ||
      lemmaIn(x, "καί", ...CLAUSE_OPENERS)
    );
  };
  const nominalKey = (k: string): boolean => {
    const f = first.get(k) as number;
    const x = units[f];
    const startOk =
      f === 0 ||
      sent[f - 1] !== sent[f] ||
      T(u(x, "speech")) ||
      lemmaIn(x, "καί", "ὅτι", "διότι", "ἀλλά");
    if (!startOk) return false;
    // (καὶ ἐξανέτειλεν ... ξύλον· καὶ τὸ ξύλον τῆς ζωῆς ...: a καί sentence
    // going on with an earlier sentence's clause of another verb is that
    // verb's)
    if (
      f > 0 &&
      lemmaIn(x, "καί") &&
      sent[f - 1] !== sent[f] &&
      units.some((y, m) => m < f && isFinite(y) && u(y, "cl") === u(x, "cl") && !lemmaIn(y, "εἰμί"))
    )
      return false;
    for (let i = 0; i < n; i++) {
      if (!isFinite(units[i]) || sent[i] !== sent[f]) continue;
      if (key(i) === k) return false;
      if (i <= f) continue;
      const o = first.get(key(i)) as number;
      if (!opensProperly(o)) return false;
      // (ἡ παλλακὴ αὐτοῦ ᾗ ὄνομα Ῥεηρά, ἔτεκεν: past a comma inside a
      // relative clause the verb may be the main clause's)
      if (is(units[o], "R") && range(i - o, o).some((m) => !noPost(units[m]))) return false;
    }
    return true;
  };
  // ᾧ ὄνομα Λαβάν, (,) καὶ ὄνομα αὐτῇ Θημάρ: a verbless stretch naming a name
  const named = (i: number): boolean => {
    for (let o = i; o >= 0; o--) {
      const x = units[o];
      if (
        (is(x, "R") && caseOf(x) === "D" && lemmaIn(units[o + 1], "ὄνομα")) ||
        (lemmaIn(x, "καί") &&
          o > 0 &&
          !noPost(units[o - 1]) &&
          lemmaIn(units[o + 1], "ὄνομα") &&
          is(units[o + 2], "P") &&
          caseOf(units[o + 2]) === "D")
      ) {
        for (let m = o; m <= i; m++) if (isFinite(units[m])) return false;
        for (let m = i; m < n; m++) {
          if (isFinite(units[m])) return false;
          if (!noPost(units[m])) return true;
        }
        return true;
      }
      if (o < i && !noPost(units[o])) return false;
    }
    return false;
  };
  const past = (f: number): boolean => {
    // (a ὅτι clause after a verb of knowing, seeing or saying keeps its own
    // time: ἔγνων ὅτι μέγας Κύριος "that [the] lord [is] great")
    const content = lemmaIn(units[f], "ὅτι");
    const indicative = (y: Unit): boolean =>
      isFinite(y) &&
      mood(y) === "I" &&
      !(content && lemmaIn(y, ...SAYING, "εἶπον", "ὁράω", "εἶδον", "γινώσκω", "οἶδα", "ἀκούω"));
    const tense = (y: Unit): boolean => ["A", "I", "L"].includes(String(tagField(tp(y), "tense")));
    // the sentence first, then the verse; not across a speech opening
    for (const same of [true, false]) {
      for (let i = T(u(units[f], "speech")) ? -1 : f - 1; i >= 0; i--) {
        if (same && sent[i] !== sent[f]) break;
        if (indicative(units[i])) return tense(units[i]);
        if (T(u(units[i], "speech"))) break;
      }
      for (let i = f + 1; i < n; i++) {
        if (same && sent[i] !== sent[f]) break;
        if (T(u(units[i], "speech"))) break;
        if (indicative(units[i])) return tense(units[i]);
      }
    }
    return false;
  };
  // ἡ δὲ γῆ ἦν ἀόρατος ..., καὶ σκότος ἐπάνω τῆς ἀβύσσου: past a comma, a καί
  // stretch after the clause's only verbs, a present or past εἰμί,
  // repeats that verb ("[was]"); from its καί on, the clause is nominal
  const gapped = (i: number): [boolean, boolean] | F => {
    if (!(i > 0 && sent[i - 1] === sent[i] && !noPost(units[i - 1]) && lemmaIn(units[i], "καί")))
      return false;
    const verbs = units.filter((y, m) => isFinite(y) && key(m) === key(i));
    const last = range(i, 0).reduce(
      (a, m) => (isFinite(units[m]) && key(m) === key(i) ? m : a),
      -1
    );
    if (
      verbs.length === 0 ||
      units.some((y, m) => m > i && isFinite(y) && key(m) === key(i)) ||
      !verbs.every(
        (y) => lemmaIn(y, "εἰμί") && mood(y) === "I" && tagField(tp(y), "tense") !== "F"
      ) ||
      last < 0
    )
      return false;
    return [true, ["A", "I", "L"].includes(String(tagField(tp(units[last]), "tense")))];
  };
  // καὶ ἔσται ἐν τῇ ἡμέρᾳ ἐκείνῃ ἀποσταλάξει τὰ ὄρη "and it will be in that
  // day [that] the mountains will trickle down": a future ἔσται after καί,
  // then a time phrase (ἐν/μετά/πρό + a noun of time or an articular
  // infinitive, μετὰ ταῦτα, τῇ ἡμέρᾳ) or πᾶς ὅς/ὁ ..., then a clause of its
  // own (a later verb, not λέγει Κύριος) is impersonal (round 7, R7.1)
  const estiIt = (i: number): boolean => {
    const x = units[i];
    if (!(
      lemmaIn(x, "εἰμί") &&
      mood(x) === "I" &&
      tagField(tp(x), "tense") === "F" &&
      tagField(tp(x), "person") === "3" &&
      numOf(x) === "S" &&
      (i === 0 || lemmaIn(units[i - 1], "καί"))
    ))
      return false;
    const y = units[i + 1];
    const z = units[i + 2];
    // the first noun or infinitive after K
    const head = (k: number): U => {
      for (let m = k; m < n && m < k + 4; m++) {
        const w = units[m];
        if (is(w, "N") || isInfinitive(w)) return w;
        if (!is(w, "T", "A", "D")) return false;
      }
      return false;
    };
    const time = (w: U): boolean => !!w && (isInfinitive(w) || lemmaIn(w, ...TIME_PHRASE_NOUNS));
    const ok =
      (lemmaIn(y, "ἐν", "μετά", "πρό", "ἐπί") &&
        (time(head(i + 2)) ||
          (lemmaIn(y, "μετά") && lemmaIn(z, "οὗτος")) ||
          lemmaIn(z, "ἔσχατος"))) ||
      (is(y, "T") && caseOf(y) === "D" && lemmaIn(z, ...TIME_PHRASE_NOUNS)) ||
      (lemmaIn(y, "πᾶς") && caseOf(y) === "N" && (is(z, "R") || is(z, "T")));
    if (!ok) return false;
    // a later verb of its own sentence (not λέγει Κύριος, not a relative's)
    for (let m = i + 1; m < n && sent[m] === sent[i]; m++) {
      const w = units[m];
      if (!isFinite(w)) continue;
      if (lemmaIn(w, ...SAYING) && lemmaIn(units[m + 1], "κύριος")) continue;
      const o = first.get(key(m)) as number;
      if (o > i && is(units[o], "R") && key(m) !== key(i)) continue;
      return true;
    }
    return false;
  };
  // a verse with no verb opening with καί, two or more of its καί members
  // bare nouns (no preposition, adverb, comparison or anarthrous adjective of
  // their own): a list going on from the verse before (καὶ τὰ πρόθυρα καὶ οἱ
  // ἧλοι καὶ αἱ φιάλαι ... χρυσαῖ); not parallel nominal clauses (καὶ τὸ σῶμα
  // αὐτοῦ ὡσεὶ θαρσείς, καὶ τὸ πρόσωπον αὐτοῦ ὡσεὶ ὅρασις ...)
  const listVerse = (() => {
    if (!(n > 0 && lemmaIn(units[0], "καί") && !units.some((y) => isFinite(y)))) return false;
    const members: Unit[][] = [];
    for (const y of units) {
      if (lemmaIn(y, "καί")) members.push([]);
      else if (members.length > 0) members[members.length - 1].push(y);
    }
    const bare = members.filter(
      (m) =>
        m.length > 0 &&
        m.every(
          (y, k) =>
            !is(y, "PREP", "ADV") &&
            !lemmaIn(y, "ὡς", "ὡσεί", "ὥσπερ") &&
            !(is(y, "A") && !(k > 0 && is(m[k - 1], "T")) && !isNumeral(y) && k === m.length - 1)
        )
    );
    return bare.length >= 2;
  })();
  const memo = new Map<string, [boolean, boolean]>();
  let gap: [string, boolean] | F = false;
  return units.map((x0, i) => {
    // ὅπως εὖ σοι ᾖ "in order that it may be well to you": εἰμί/γίνομαι
    // after εὖ (past a dative) is impersonal
    const wellIt =
      lemmaIn(x0, "εἰμί", "γίνομαι") &&
      isFinite(x0) &&
      tagField(tp(x0), "person") === "3" &&
      numOf(x0) === "S" &&
      (lemmaIn(units[i - 1], "εὖ") ||
        (lemmaIn(units[i - 2], "εὖ") && caseOf(units[i - 1]) === "D" && is(units[i - 1], "P"))) &&
      noPost(units[i - 1]);
    const x1 = estiIt(i) || wellIt ? uPlus(x0, { "esti-it": true }) : x0;
    const x =
      isFinite(x1) && !range(i).some((m) => isFinite(units[m]))
        ? uPlus(x1, { "first-verb": true })
        : x1;
    const k = key(i);
    if (!memo.has(k)) {
      const nom = nominalKey(k);
      memo.set(k, [nom, nom && past(first.get(k) as number)]);
    }
    const [nom, p] = memo.get(k) as [boolean, boolean];
    if (nom)
      return uPlus(x, {
        nominal: true,
        "nominal-past": p,
        ...(listVerse && sent[i] === 0 ? { "nominal-list": true } : {}),
      });
    if (named(i)) return uPlus(x, { nominal: true, "nominal-past": past(i) });
    if (gap && gap[0] !== k) gap = false;
    const g = gap ? false : gapped(i);
    if (g) gap = [k, g[1]];
    return gap ? uPlus(x, { nominal: true, "nominal-past": gap[1], "nominal-gap": true }) : x;
  });
}

// ὅτι after these is the content of what is said, known, seen or sworn: "that"
const HOTI_THAT_VERBS = [
  "λέγω",
  "φημί",
  "ἀναγγέλλω",
  "ἀπαγγέλλω",
  "διηγέομαι",
  "γινώσκω",
  "ἐπιγινώσκω",
  "οἶδα",
  "ἐπίσταμαι",
  "συνίημι",
  "νοέω",
  "κατανοέω",
  "μανθάνω",
  "ὁράω",
  "βλέπω",
  "θεωρέω",
  "ἀκούω",
  "μιμνῄσκω",
  "ἐπιλανθάνομαι",
  "πιστεύω",
  "λογίζομαι",
  "νομίζω",
  "ὑπολαμβάνω",
  "ἐνθυμέομαι",
  "διαλογίζομαι",
  "μαρτυρέω",
  "διαμαρτύρομαι",
  "ἐπιμαρτύρομαι",
  "δείκνυμι",
  "ὑποδείκνυμι",
  "δηλόω",
  "γνωρίζω",
  "εὐαγγελίζω",
  "γεύομαι",
  ...SWEARING,
];

/**
 * ὅτι "because" or "that" (#72 Q4, owner 2026-12-02): "that" for the
 * content of a verb of saying, knowing, seeing, hearing, believing,
 * remembering or swearing (the nearest verb before it in its sentence,
 * reaching into the verse before when the verse opens with ὅτι), for an
 * oath (ζῇ Κύριος ὅτι), and before direct speech; "because" otherwise: a
 * reason after a main clause, or opening a sentence or verse. An
 * override's sense wins.
 */
function markHoti(env: Env, units: Unit[], prevUnits: readonly Unit[]): Unit[] {
  if (!units.some((x) => lemmaIn(x, "ὅτι")) || !senseOf(env, "ὅτι", "because")) return units;
  const all = [...prevUnits, ...units];
  const off = prevUnits.length;
  const why = (i: number): string => {
    const x = units[i];
    const nx = units[i + 1];
    const pv = units[i - 1];
    // Ὅτι with Swete's capital opens speech or a sentence: its reason
    // (εἶπεν Κύριος τῷ ὄφει Ὅτι ἐποίησας τοῦτο)
    if (isCapital(u(x, "greek") as string)) return "capital";
    if (T(u(nx, "speech"))) return "speech";
    // τί ὅτι, πλὴν ὅτι "except that", ἀλλ’ ἢ ὅτι
    // μὴ ὅτι "much less"
    if (lemmaIn(pv, "τίς", "πλήν", "ἤ", "μή")) return "after:" + lemma(pv);
    // ἀνθ’ ὧν ὅτι, ὅτι ἀνθ’ ὧν: the phrase already says "because"
    const causal = (y: U): boolean => (!!y && u(y, "fixed") === "because") || lemmaIn(y, "διότι");
    if (causal(pv) || causal(nx)) return "after:because";
    // Οὐχί, ὅτι ἀλλ’ ἤ ... "rather"; ὅτι εἰ μή "except"
    if (lemmaIn(nx, "ἀλλά", "ἤ") || (lemmaIn(nx, "εἰ") && lemmaIn(units[i + 2], "μή")))
      return "after:" + lemma(nx);
    // καὶ ἔσται ὅτι, καὶ ἐγένετο ὅτι "and it will be / it happened that"
    if (
      lemmaIn(pv, "εἰμί", "γίνομαι") &&
      isFinite(pv) &&
      tagField(tp(pv), "person") === "3" &&
      numOf(pv) === "S" &&
      noPost(pv) &&
      lemmaIn(units[i - 2], "καί")
    )
      return "after:" + lemma(pv);
    // καὶ ὅτι goes on as the ὅτι before it
    if (lemmaIn(pv, "καί")) {
      const k = range(i - 1)
        .reverse()
        .find((j) => lemmaIn(units[j], "ὅτι"));
      if (k === undefined) return "kai:first";
      const sk = u(units[k], "sense");
      return "kai:" + (sk === "because" ? "because" : T(sk) ? "that:sense" : why(k));
    }
    for (let j = off + i - 1; j >= 0; j--) {
      const y = all[j];
      if (isStrongStop(u(y, "post") || "")) break;
      // (a question before it: Τί σοι ὅτι σὺ οὕτως ἀσθενής)
      if (lemmaIn(y, "τίς") && j >= off) return "question";
      // (inside speech that opened after the verb: εἶπεν Ἰδοὺ ἐγώ, ὅτι)
      if (T(u(y, "speech")) && !is(y, "V")) return "in-speech";
      // σημεῖον ὅτι "a sign that"; γνωστὸν ἔστω τῷ βασιλεῖ ὅτι "let it be
      // known to the king that"
      if (
        lemmaIn(y, "γνωστός", "φανερός", "δῆλος", "μάρτυς") ||
        (lemmaIn(y, "ἱκανός") && noPost(all[off + i - 1])) ||
        (lemmaIn(y, "σημεῖον", "μαρτύριον", "γνώμη") &&
          caseOf(y) !== "G" &&
          noPost(all[off + i - 1]))
      )
        return "that:" + lemma(y);
      if (!is(y, "V")) continue;
      // (not an attributive participle: ὤμοσε τὸν ζῶντα ... θεὸν ὅτι)
      if (
        isParticiple(y) &&
        is(all[j - 1], "T") &&
        agree(all[j - 1], y) &&
        !lemmaIn(y, ...HOTI_THAT_VERBS)
      )
        continue;
      // (nor a relative clause's verb: ἑωράκασιν πάντα ὅσα ἐποίησεν
      // Κύριος ..., ὅτι)
      if (
        !lemmaIn(y, ...HOTI_THAT_VERBS) &&
        (() => {
          for (let m = j - 1; m >= Math.max(off, j - 4); m--) {
            if (is(all[m], "R") || lemmaIn(all[m], "ὅσος", "ὅστις")) return true;
            if (!noPost(all[m])) return false;
          }
          return false;
        })()
      )
        continue;
      // γνωστὸν ἔστω τῷ βασιλεῖ ὅτι "let it be known to the king that"
      if (
        lemmaIn(y, "εἰμί", "γίνομαι") &&
        all.slice(Math.max(off, j - 3), j).some((z) => lemmaIn(z, "γνωστός", "φανερός", "δῆλος"))
      )
        return "that:known";
      // Τάδε ποιήσαι μοι ὁ θεὸς καὶ τάδε προσθείη, ὅτι: an oath
      if (lemmaIn(y, "προστίθημι", "ποιέω") && mood(y) === "O") return "oath";
      // εὕραμεν ὅτι "we found that" (not εὕροιμι χάριν ..., ὅτι)
      if (lemmaIn(y, "εὑρίσκω") && noPost(all[off + i - 1]) && mood(y) !== "O")
        return "that:" + lemma(y);
      if (lemmaIn(y, ...HOTI_THAT_VERBS)) {
        const between = all.slice(j + 1, off + i);
        // λέγει Κύριος, ὅτι: the verb of saying is a parenthesis
        // (go on past it: ὅτι κατ’ ἐμαυτοῦ ὤμοσα, λέγει Κύριος, ὅτι)
        if (
          lemmaIn(y, "λέγω", "φημί") &&
          isFinite(y) &&
          lemmaIn(between[0], "κύριος") &&
          !noPost(all[j - 1] ?? false) &&
          !noPost(all[off + i - 1])
        )
          continue;
        // set off by a comma, a command, wish or denial gives its reason:
        // ἴδε, Κύριε, τὴν ταπείνωσίν μου, ὅτι; οὐκ ἤκουσεν ὁ βασιλεὺς τοῦ
        // λαοῦ, ὅτι; καθὼς ἂν γνῷς τὴν καρδίαν αὐτοῦ, ὅτι (not Εἰπὸν δὴ
        // πρὸς Σαλωμών, ὅτι: what is said)
        if (!noPost(all[off + i - 1])) {
          const pre = all.slice(Math.max(off, j - 3), j);
          const listen = lemmaIn(y, "ἀκούω");
          // (its object: Ἴδε, Κύριε, ὅτι θλίβομαι is what is seen)
          const object = between.some(
            (z) => is(z, "N", "P", "R", "A", "D") && ["A", "G"].includes(caseOf(z) as string)
          );
          if (
            ((["M", "O"].includes(mood(y) as string) ||
              (mood(y) === "S" && lemmaIn(all[j - 1], "μή"))) &&
              !lemmaIn(y, "λέγω", "φημί", "εὐαγγελίζω", ...SWEARING) &&
              (object || listen)) ||
            (listen && lemmaIn(all[j - 1], "οὐ", "μή")) ||
            pre.some((z) => lemmaIn(z, "καθώς", "ὡς", "ἄν", "ἐάν", "ὅς", "ὅσος"))
          )
            return "comma-command:" + lemma(y);
          // listening to or remembering someone: ἤκουον τῆς φωνῆς, μνήσθητι
          // τῶν οἰκτειρμῶν σου, ὅτι
          const obj = is(between[0], "T") ? between[1] : between[0];
          if (
            lemmaIn(y, "ἀκούω", "μιμνῄσκω", "ἐπιλανθάνομαι") &&
            is(obj, "N", "P") &&
            caseOf(obj) === "G"
          )
            return "comma-genitive:" + lemma(y);
        }
        return "that:" + lemma(y);
      }
      if (lemmaIn(y, "ζάω") && isFinite(y) && tagField(tp(y), "tense") === "P") return "oath";
      // (a question before it: Τί τοῦτο ἐποίησάς μοι, ὅτι οὐκ ἀπήγγειλάς μοι
      // "that you did not tell me")
      for (let m = j - 1; m >= off && !isStrongStop(u(all[m], "post") || ""); m--)
        if (lemmaIn(all[m], "τίς")) return "question";
      return "verb:" + lemma(y);
    }
    // no verb back to the stop: a question (τίς γάρ μου ἡ ἰσχύς, ὅτι
    // ὑπομένω;) or a reason
    for (let m = off + i - 1; m >= off && !isStrongStop(u(all[m], "post") || ""); m--)
      if (lemmaIn(all[m], "τίς")) return "question";
    return "stop";
  };
  return units.map((x, i) => {
    if (!lemmaIn(x, "ὅτι") || T(u(x, "sense"))) return x;
    const r = why(i);
    if (process.env.HOTI_DEBUG) console.error("HOTI " + String(u(x, "n")) + " " + r);
    const that = (r: string): boolean =>
      ["speech", "oath", "question", "kai:first"].includes(r) ||
      r.startsWith("that:") ||
      r.startsWith("after:") ||
      (r.startsWith("kai:") && that(r.slice(4)));
    return that(r) ? x : setSense(x, "because");
  });
}

/**
 * `mark-gender-across`: a third person singular verb right after a comma
 * takes the gender of an adverbial nominative singular participle in the
 * stretches before it in its sentence (καὶ γενηθεῖσα ἐπιφανής,
 * ἐπικαλεσαμένη ..., παρέλαβεν "she took along"), which the render's gender
 * rule, inside one stretch, cannot see (#224). Not past another finite verb,
 * a relative, direct speech or a nominative noun or pronoun.
 */
function markGenderAcross(units: Unit[]): Unit[] {
  const v = [...units];
  for (let i = 1; i < v.length; i++) {
    const x = v[i];
    if (!(
      isFinite(x) &&
      tagField(tp(x), "person") === "3" &&
      numOf(x) === "S" &&
      !noPost(v[i - 1]) &&
      !isStrongStop(u(v[i - 1], "post") as string)
    ))
      continue;
    let part: U = false;
    for (let k = i - 1; k >= 0; k--) {
      const y = v[k];
      if (isStrongStop(u(y, "post") as string) && k < i - 1) break;
      if (T(u(y, "speech")) && k > 0) break;
      if (isFinite(y) || is(y, "R")) {
        part = false;
        break;
      }
      if (caseOf(y) === "N" && is(y, "N", "P", "D") && u(y, "role") !== "possessive") {
        part = false;
        break;
      }
      if (
        isParticiple(y) &&
        caseOf(y) === "N" &&
        numOf(y) === "S" &&
        genOf(y) !== false &&
        !T(u(y, "gabs")) &&
        !(k > 0 && is(v[k - 1], "T"))
      )
        part = part || y;
    }
    if (part) v[i] = uPlus(x, { "gender-across": genOf(part) });
  }
  return v;
}

function verseUnitsByRule(env: Env, ref: string, words: WordRow[]): Unit[] {
  return markGenderAcross(
    markNominal(
      markSubjectBefore(
        markPoieo(
          env,
          markAgents(
            env,
            markMayCont(
              markSubstantives(
                env,
                markClauses(
                  markMh(
                    env,
                    assignVerseContext(
                      env,
                      markInfinitiveSubjects(
                        env,
                        markGerunds(
                          env,
                          markOaths(
                            env,
                            assignHelpers(
                              env,
                              markGenitiveAbsolutes(
                                env,
                                markAddress(
                                  env,
                                  assignRoles(env, collapsePhrases(env, baseUnits(env, ref, words)))
                                )
                              )
                            )
                          )
                        )
                      )
                    )
                  )
                )
              )
            )
          )
        )
      )
    )
  );
}

/**
 * `analyze-verse`: the verse's units with readings, roles, helpers and
 * context, in Greek order; PREV_WORDS the verse before, for pronoun
 * antecedents (with its own pronouns resolved, so a chain carries).
 */
export function analyzeVerse(
  env: Env,
  ref: string,
  words: WordRow[],
  prevWords: WordRow[] = []
): Unit[] {
  const prev = prevWords.length === 0 ? [] : verseUnits(env, "", prevWords);
  return resolvePronouns(
    env,
    markHoti(env, verseUnits(env, ref, words), prev),
    prev.length === 0 ? [] : resolvePronouns(env, prev, [])
  );
}

/** The units verse-problems reads: readings, phrases and roles only. */
export function roleUnits(env: Env, ref: string, words: WordRow[]): Unit[] {
  return assignRoles(env, collapsePhrases(env, baseUnits(env, ref, words)));
}

export { KAI, range };
