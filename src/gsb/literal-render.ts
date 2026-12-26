// The scripted literal layer's rendering of one verse: the word-order moves
// inside each punctuation-delimited span (postpositives, negation, noun
// phrase moves, subjects before their verbs, "let", particles, questions),
// the English of each unit (verb phrases, pronouns, nouns, adjectives), the
// segments in translation-file form, and the chapter file. Part of the port
// of scripts/lib/gsb-literal.scm in jamesaorson/ursinia (see ./literal.ts for
// how the port is split); the output must stay identical, byte for byte.
// Function names are the Guile names in camelCase (each doc comment gives the
// Guile name); the rules are in data/literal/README.md and in the comments
// carried over from the Guile.

import { charUpcase, isCharAlphabetic, stringDowncase, stringTrimBoth } from "./guile.js";
import { englishIng, englishPlural, englishS3, type F, tagField } from "./literal-english.js";
import {
  type Env,
  field,
  gloss1,
  glossList,
  isActiveVoice,
  type Sense,
  senseOf,
  verbBase,
} from "./literal-data.js";
import {
  analyzeVerse,
  COMPARISONS,
  isNom,
  ADJ_GENITIVE,
  KIN_NOUNS,
  POSSESSIVE_ADJECTIVES,
  looseAgree,
  movedPossessive,
  npNoun,
  phraseBefore,
  range,
  scanNp,
} from "./literal-analyze.js";
import {
  agree,
  BLESSING,
  CAPITAL_TITLES,
  caseOf,
  CLAUSE_OPENERS,
  COLLECTIVES,
  genOf,
  is,
  isCaselessName,
  isFinite,
  isGentilic,
  isInfinitive,
  isInterrogative,
  isNameLike,
  isNeuterPlural,
  isNominal,
  isNumeral,
  isParticiple,
  isPersonNoun,
  isSentenceEnd,
  isStrongStop,
  lemma,
  lemmaIn,
  mood,
  noPost,
  numOf,
  POSTPOSITIVE,
  pronounEnglish,
  SAYING,
  type Ref,
  setSense,
  str,
  SUBORDINATORS,
  T,
  tp,
  type U,
  type Unit,
  u,
  uPlus,
  unitSense,
} from "./literal-units.js";
import {
  type LiteralItem,
  type LiteralVerse,
  type Ref as DataRef,
  type Segment,
  type VerseNumber,
  yamlDocument,
  yamlText,
} from "./data-yaml.js";
import { quote, type WordRow } from "./translation.js";

// ---- Spans and list moves ------------------------------------------------------------

/** `split-spans`: runs of units ending at Greek punctuation. */
export function splitSpans(units: Unit[]): Unit[][] {
  const acc: Unit[][] = [];
  let cur: Unit[] = [];
  for (const x of units) {
    cur.push(x);
    if (!noPost(x)) {
      acc.push(cur);
      cur = [];
    }
  }
  if (cur.length > 0) acc.push(cur);
  return acc;
}

/** `move`: LST with the element at FROM moved to stand before index TO (TO <= FROM). */
function move<T>(lst: T[], from: number, to: number): T[] {
  const x = listRef(lst, from);
  const rest = [...lst.slice(0, from), ...lst.slice(from + 1)];
  return [...take(rest, to), x, ...rest.slice(to)];
}

/** `move-later`: LST with the element at FROM moved right before the element now at TO (TO > FROM). */
function moveLater<T>(lst: T[], from: number, to: number): T[] {
  const x = listRef(lst, from);
  return [...lst.slice(0, from), ...take(lst.slice(from + 1), to - from - 1), x, ...lst.slice(to)];
}

/** `move-range`: LST with elements [FROM, END) moved before index TO (TO <= FROM). */
function moveRange<T>(lst: T[], from: number, end: number, to: number): T[] {
  const seg = take(lst.slice(from), end - from);
  const rest = [...lst.slice(0, from), ...lst.slice(end)];
  return [...take(rest, to), ...seg, ...rest.slice(to)];
}

/** `take`, which throws when the list is too short, as Guile's does. */
function take<T>(lst: T[], k: number): T[] {
  if (k < 0 || k > lst.length) throw new RangeError(`take: ${k} of ${lst.length}`);
  return lst.slice(0, k);
}

/** `list-ref`, which throws past the end. */
function listRef<T>(lst: T[], k: number): T {
  if (k < 0 || k >= lst.length) throw new RangeError(`list-ref: ${k} of ${lst.length}`);
  return lst[k];
}

/** `index-where`: the index of the first element satisfying PRED, or false. */
function indexWhere<T>(lst: T[], pred: (x: T) => boolean): number | F {
  const i = lst.findIndex(pred);
  return i < 0 ? false : i;
}

/** `list-set-copy` */
function lsc<T>(lst: T[], i: number, x: T): T[] {
  listRef(lst, i);
  return [...lst.slice(0, i), x, ...lst.slice(i + 1)];
}

/** `move-postpositives`: δέ, γάρ, οὖν, μέν, τε move to before the phrase of the word they follow. */
function movePostpositives(span0: Unit[]): Unit[] {
  let span = span0;
  for (let i = 1; i < span.length; i++) {
    const xi = span[i];
    if (!(lemmaIn(xi, ...POSTPOSITIVE) && !T(u(xi, "moved")))) continue;
    // before the whole phrase of the word it follows: τὸν υἱὸν δέ "but the
    // son", μετὰ σοῦ γάρ "for with you"
    let k = i - 1;
    for (;;) {
      const y = k > 0 ? span[k - 1] : false;
      if (
        y &&
        (is(y, "PREP") ||
          (is(y, "T", "A") && u(y, "role") !== "pronoun") ||
          // οὐκ ἐμνήσθη δέ: the negation stays with its verb
          (lemmaIn(y, "οὐ", "μή") && k === i - 1) ||
          // εἰ μὴ γάρ "For if not"
          (lemmaIn(y, "εἰ", "ἐάν") && lemmaIn(span[k], "μή", "οὐ"))) &&
        noPost(y) &&
        !lemmaIn(y, ...POSTPOSITIVE)
      ) {
        k--;
      } else break;
    }
    span = move(lsc(span, i, uPlus(xi, { moved: true })), i, k);
  }
  return span;
}

/** `merge-refs`: unit B absorbing unit A's Greek words (A's refs first, and A's capital). */
function mergeRefs(a: Unit, b: Unit): Unit {
  return uPlus(b, {
    refs: [...(u(a, "refs") as Ref[]), ...(u(b, "refs") as Ref[])],
    speech: T(u(a, "speech")) || T(u(b, "speech")),
    cap: T(u(a, "cap")) || T(u(b, "cap")),
    idx: Math.min(u(a, "idx") as number, u(b, "idx") as number),
  });
}

/** A negation the rules or an override left unrendered (a doubled οὐ). */
const unrendered = (x: Unit): boolean => u(x, "sense") === "unrendered";
/** μή after an unrendered οὐ carries the "at all" alone. */
const atAllIfDoubled = (ou: Unit, mh: Unit): Unit => (unrendered(ou) ? setSense(mh, "at-all") : mh);

/**
 * ἵνα μὴ γένηται ἡ γῆ ἔρημος καὶ πολλὰ γένηται ... τὰ θηρία "so that the
 * land may not come to be wilderness and the beasts may [not] come to be
 * many": a subjunctive joined by καί to the negated subjunctive right after
 * ἵνα or ὅπως, with no punctuation, subordinator, relative, negation or
 * other verb between, keeps the negation, supplied (#224); so does the next
 * one joined to it by καί, past a comma too (negationAcrossComma: ἵνα μὴ ταχύνῃ καὶ καταλάβῃ
 * ἡμᾶς, καὶ ἐξώσῃ ...). Not the same first or second person verb again,
 * an antithesis: ὅπως μὴ λάβητε ἀδικίαν καὶ λάβητε ἀγαθά (ponytail: a form
 * check, not a reading of the sense). Run after mergeNegation, on the Greek order.
 */
function negationAcrossKai(span: Unit[]): Unit[] {
  const subjunctive = (y: U): boolean => isFinite(y) && mood(y) === "S";
  const out: Unit[] = [];
  span.forEach((x, i) => {
    out.push(x);
    if (!subjunctive(x) || T(u(x, "neg"))) return;
    // back to its καί: no punctuation, verb, negation or opener between
    let k = i - 1;
    while (
      k >= 0 &&
      noPost(span[k]) &&
      !lemmaIn(span[k], "καί") &&
      !isFinite(span[k]) &&
      !is(span[k], "R", "CONJ") &&
      !lemmaIn(span[k], "οὐ", "μή")
    )
      k--;
    if (!(k > 0 && lemmaIn(span[k], "καί") && noPost(span[k]))) return;
    const comma = !noPost(span[k - 1]);
    if (comma && isStrongStop(u(span[k - 1], "post") as string)) return;
    // the verb before it: a negated subjunctive right after ἵνα/ὅπως, or
    // (past a comma too) one that took the negation this way
    let v = k - 1;
    while (
      v >= 0 &&
      (v === k - 1 || noPost(span[v])) &&
      !isFinite(span[v]) &&
      !is(span[v], "R", "CONJ")
    )
      v--;
    const y = out[v];
    if (
      !(v >= 0 && subjunctive(y)) ||
      (lemmaIn(y, lemma(x) as string) &&
        u(y, "tag") === u(x, "tag") &&
        tagField(tp(x), "person") !== "3")
    )
      return;
    const first =
      !comma &&
      T(u(y, "neg")) &&
      v > 0 &&
      lemmaIn(span[v - 1], "ἵνα", "ὅπως") &&
      noPost(span[v - 1]);
    if (first || T(u(y, "neg-supplied"))) out[i] = uPlus(x, { "neg-supplied": true });
  });
  return out;
}

/**
 * ἵνα μὴ ταχύνῃ καὶ καταλάβῃ ἡμᾶς, καὶ ἐξώσῃ ... "and may [not] thrust out":
 * negationAcrossKai past a comma, which ends a span. SPAN (Greek order) opens
 * with καί and a subjunctive; the last verb of the span before (PREV, Greek
 * order; PREV_ORDERED, as rendered) is a subjunctive that took the supplied
 * negation (#224). The same guards: no stop, not the same first or second
 * person verb again.
 */
function negationAcrossComma(prev: Unit[], prevOrdered: Unit[], span: Unit[]): Unit[] {
  const last = prev[prev.length - 1];
  if (!lemmaIn(span[0], "καί") || isStrongStop(u(last, "post") as string)) return span;
  let i = 1;
  while (
    i < span.length &&
    noPost(span[i]) &&
    !isFinite(span[i]) &&
    !is(span[i], "R", "CONJ") &&
    !lemmaIn(span[i], "οὐ", "μή")
  )
    i++;
  const x = span[i];
  if (!(isFinite(x) && mood(x) === "S")) return span;
  let v = prev.length - 1;
  while (v >= 0 && !isFinite(prev[v]) && !is(prev[v], "R", "CONJ")) v--;
  const y = prevOrdered.find((z) => v >= 0 && u(z, "n") === u(prev[v], "n"));
  if (
    !y ||
    !isFinite(y) ||
    mood(y) !== "S" ||
    !T(u(y, "neg-supplied")) ||
    (lemmaIn(y, lemma(x) as string) &&
      u(y, "tag") === u(x, "tag") &&
      tagField(tp(x), "person") !== "3")
  )
    return span;
  return lsc(span, i, uPlus(x, { "neg-supplied": true }));
}

/** `merge-negation`: οὐ / μή (and οὐ μή) before a finite verb join the verb: "did not rain". */
function mergeNegation(span0: Unit[]): Unit[] {
  let span = span0;
  let i = 0;
  while (i < span.length) {
    const len = span.length;
    const x = span[i];
    const y = i + 1 < len ? span[i + 1] : false;
    const z = i + 2 < len ? span[i + 2] : false;
    let k: number | F;
    let kmv: [number, number, number] | F;
    if (T(u(x, "neg-q"))) {
      // (an οὐ-question's verb past a comma, the negation joined in mark-mh)
      span = lsc(span, i, uPlus(x, { neg: true, question: true, "neg-q": false }));
      i++;
    } else if (T(u(x, "yn-q"))) {
      // μὴ φύλαξ τοῦ ἀδελφοῦ μού εἰμι ἐγώ; the question's verb comes up to its μή
      k = indexWhere(span, (w) => T(u(w, "yn-question")));
      // μὴ ἡ ὁδός μου οὐ κατευθύνει; "does my way not go straight?": a οὐ
      // before the verb comes with it
      if (k !== false && k > i + 2 && lemmaIn(span[k - 1], "οὐ")) {
        const verb = uPlus(mergeRefs(span[k - 1], span[k]), { neg: true });
        span = [...take(span, i + 1), verb, ...span.slice(i + 1, k - 1), ...span.slice(k + 1)];
      } else if (k !== false && k > i + 2 && lemmaIn(span[i + 1], "οὐ", "οὐχί")) {
        // μὴ οὐχὶ τὸν οὐρανὸν ... ἐγὼ πληρῶ; "Do I not fill the heaven ...?"
        const verb = uPlus(mergeRefs(setSense(span[i + 1], "not"), span[k]), { neg: true });
        span = [...take(span, i + 1), verb, ...span.slice(i + 2, k), ...span.slice(k + 1)];
      } else if (k !== false && k > i + 1) span = move(span, k, i + 1);
      i++;
    } else if (u(x, "sense") === "lest" || u(x, "sense") === "question") {
      i++;
    } else if (T(u(x, "ou-verbless"))) {
      // οὐχὶ σκότος ἡ ἡμέρα; "[Is] not the day darkness?"
      span = [
        ...take(span, i),
        uPlus(supplied(u(x, "ou-verbless") as string), {
          cap: T(u(x, "cap")),
          speech: T(u(x, "speech")),
          idx: u(x, "idx"),
          cl: u(x, "cl") as number,
        }),
        uPlus(x, { cap: false, speech: false, "ou-verbless": false }),
        ...span.slice(i + 1),
      ];
      i += 2;
    } else if (
      T(u(x, "ou-q")) &&
      (k = indexWhere(span.slice(i), (w) => T(u(w, "yn-question")))) !== false
    ) {
      // οὐχ οὕτως ἐποίησαν ...; the question's place (an empty marker), then
      // the verb with its "not", then the adverb; past more words the verb
      // stays in its place (Οὐχὶ ἡ καρδία μου ἐπορεύθη "Did my heart not go")
      k += i;
      const marker: Unit = {
        "supplied-piece": true,
        "yn-q": true,
        text: "",
        refs: [],
        helper: "",
        post: "",
        cap: false,
        idx: u(x, "idx"),
        cl: u(x, "cl") as number,
        "in-question": true,
      };
      const vk = listRef(span, k);
      const between0 = take(span.slice(i + 1), k - i - 1);
      // (οὐκ ἰδοὺ ταῦτα γέγραπται; "behold, have these not been written?")
      const idou = between0.length > 1 && is(between0[0], "INJ") ? [between0[0]] : [];
      const between = between0.slice(idou.length);
      // (εἰμί comes up: Οὐχὶ Κύριος ἐν ἡμῖν ἐστιν; "Is not [the] lord in us?",
      // its punctuation staying in place)
      const up = between.every((y) => is(y, "ADV") || lemmaIn(y, "ἄν")) || lemmaIn(vk, "εἰμί");
      const vpost = u(vk, "post") as string;
      const moved =
        up && vpost !== "" && between.length > 0
          ? [...between.slice(0, -1), uPlus(between[between.length - 1], { post: vpost })]
          : between;
      // (οὐχί with its verb is "not")
      const neg = lemmaIn(x, "οὐχί") ? setSense(x, "not") : x;
      const verb = uPlus(mergeRefs(neg, up && moved !== between ? uPlus(vk, { post: "" }) : vk), {
        neg: true,
        cap: false,
        speech: false,
      });
      const lead = [
        ...idou.map((y) => uPlus(y, { cap: T(u(x, "cap")), speech: T(u(x, "speech")) })),
        uPlus(marker, {
          cap: idou.length === 0 && T(u(x, "cap")),
          speech: idou.length === 0 && T(u(x, "speech")),
        }),
      ];
      span = up
        ? [...take(span, i), ...lead, verb, ...moved, ...span.slice(k + 1)]
        : [...take(span, i), ...lead, ...between, verb, ...span.slice(k + 1)];
      i += 1 + lead.length;
    } else if (
      // οὐ μή σε ἐγκαταλείπω: the pronoun goes after the verb
      lemmaIn(x, "οὐ") &&
      lemmaIn(y, "μή") &&
      z &&
      is(z, "P", "F") &&
      caseOf(z) !== "N" &&
      i + 3 < len &&
      isFinite(span[i + 3])
    ) {
      const w = span[i + 3];
      span = [
        ...take(span, i),
        uPlus(mergeRefs(x, mergeRefs(atAllIfDoubled(x, y as Unit), w)), {
          neg: !unrendered(x),
          "at-all": true,
        }),
        z,
        ...span.slice(i + 4),
      ];
      i++;
    } else if (lemmaIn(x, "οὐ") && lemmaIn(y, "μή") && isFinite(z)) {
      span = [
        ...take(span, i),
        uPlus(mergeRefs(x, mergeRefs(atAllIfDoubled(x, y as Unit), z as Unit)), {
          neg: !unrendered(x),
          "at-all": true,
        }),
        ...span.slice(i + 3),
      ];
      i++;
    } else if (
      // οὐκ ἔτι μὴ ἀναβῇ "will not go up at all further": οὐ μή past ἔτι
      lemmaIn(x, "οὐ") &&
      lemmaIn(y, "ἔτι") &&
      lemmaIn(z, "μή") &&
      i + 3 < len &&
      isFinite(span[i + 3])
    ) {
      span = [
        ...take(span, i),
        uPlus(mergeRefs(x, mergeRefs(z as Unit, span[i + 3])), { neg: true, "at-all": true }),
        y as Unit,
        ...span.slice(i + 4),
      ];
      i++;
    } else if (
      // οὐκέτι μὴ λυτρώσηται "will no longer redeem at all"; οὐκέτι οὐ μὴ
      // ἐκλίπῃ (the doubled οὐ unrendered)
      lemmaIn(x, "οὐκέτι") &&
      u(x, "sense") !== "any-longer" &&
      (lemmaIn(y, "μή")
        ? isFinite(z)
        : lemmaIn(y, "οὐ") &&
          unrendered(y as Unit) &&
          lemmaIn(z, "μή") &&
          i + 3 < len &&
          isFinite(span[i + 3]))
    ) {
      const ou = lemmaIn(y, "οὐ") ? (y as Unit) : false;
      const mh = (ou ? z : y) as Unit;
      const verb = span[ou ? i + 3 : i + 2];
      const merged = mergeRefs(setSense(mh, "at-all"), verb);
      span = [
        ...take(span, i),
        uPlus(mergeRefs(x, ou ? mergeRefs(ou, merged) : merged), {
          neg: true,
          "no-longer": true,
        }),
        ...span.slice(ou ? i + 4 : i + 3),
      ];
      i++;
    } else if (
      // οὐδὲ μή, οὔτε μή, οὐδ’ οὐ μή (+ object pronouns): "nor at all will you serve"
      lemmaIn(x, "οὐδέ", "οὔτε") &&
      (kmv = (() => {
        const kk = lemmaIn(y, "οὐ") ? i + 2 : i + 1;
        const m = kk < len && lemmaIn(span[kk], "μή") ? kk + 1 : false;
        if (m === false) return false;
        for (let v = m; ; v++) {
          if (!(v < len)) return false;
          const w = span[v];
          if (isFinite(w)) return [kk, m, v] as [number, number, number];
          if (is(w, "P", "F") && caseOf(w) !== "N" && noPost(w)) continue;
          return false;
        }
      })()) !== false
    ) {
      const [kk, m, v] = kmv;
      const ou = kk > i + 1 ? span[i + 1] : false;
      const mh = span[kk];
      const verb = span[v];
      const prons = take(span.slice(m), v - m);
      const merged = mergeRefs(
        setSense(x, "nor"),
        ou
          ? mergeRefs(setSense(ou, "unrendered"), mergeRefs(setSense(mh, "at-all"), verb))
          : mergeRefs(setSense(mh, "at-all"), verb)
      );
      span = [
        ...take(span, i),
        uPlus(merged, { neg: true, "at-all": true, nor: true }),
        ...prons,
        ...span.slice(v + 1),
      ];
      i++;
    } else if (
      // οὐδὲ ἤλπισαν "nor did they hope": an indicative with no subject
      // stated in its clause takes "nor" and the question's order
      lemmaIn(x, "οὐδέ") &&
      !T(u(x, "sense")) &&
      isFinite(y) &&
      mood(y) === "I" &&
      !lemmaIn(y, "εἰμί") &&
      noPost(x) &&
      // (no subject after it: a nominative, or a neuter that may be one and
      // is no preposition's)
      !span.slice(i + 2).some(
        (w, j) =>
          u(w, "cl") === u(y, "cl") &&
          is(w, "N", "T", "A", "P", "D") &&
          !isParticiple(w) &&
          (caseOf(w) === "N" ||
            (genOf(w) === "N" &&
              caseOf(w) === "A" &&
              !(() => {
                for (let m = i + 1 + j; m > i + 1; m--) {
                  const b = span[m];
                  if (is(b, "PREP")) return true;
                  if (!is(b, "T", "A", "D", "N")) return false;
                }
                return false;
              })()))
      )
    ) {
      span = [
        ...take(span, i),
        uPlus(mergeRefs(setSense(x, "nor"), y as Unit), { question: true, "nor-plain": true }),
        ...span.slice(i + 2),
      ];
      i++;
    } else if (lemmaIn(x, "οὐ", "μή") && isFinite(y)) {
      span = [
        ...take(span, i),
        // (οὐδὲν μὴ ποιήσωσιν: μή "at all" after a negative pronoun)
        uPlus(
          mergeRefs(x, y as Unit),
          u(x, "sense") === "at-all" ? { "at-all": true } : { neg: !unrendered(x) }
        ),
        ...span.slice(i + 2),
      ];
      i++;
    } else if (lemmaIn(x, "οὐχί") && isFinite(y) && !T(u(x, "sense")) && noPost(x)) {
      // οὐχὶ πολυημερεύσετε "you will not spend long days"
      span = [
        ...take(span, i),
        uPlus(mergeRefs(setSense(x, "not"), y as Unit), { neg: true }),
        ...span.slice(i + 2),
      ];
      i++;
    } else if (
      // μή με ἀναγάγῃς "do not lead me up"; οὐ κακῶς ἐρεῖς "you will not say badly"
      lemmaIn(x, "οὐ", "μή") &&
      y &&
      z &&
      isFinite(z) &&
      noPost(y) &&
      ((is(y, "P", "F") &&
        caseOf(y) !== "N" &&
        (T(u(z, "prohibit")) ||
          T(u(z, "let-prohibit")) ||
          lemmaIn(x, "οὐ") ||
          // μή με ἀνελέτω "let him/her/it not slay me"; Μή σε σώσαι Κύριος
          // "May [the] lord not save you"
          (["M", "O"].includes(mood(z) as string) && tagField(tp(z), "person") === "3"))) ||
        // μὴ ἀκύρους ποιήσῃς "do not make invalid"; μὴ πολὺς ἴσθι "do not be much"
        (lemmaIn(x, "μή") &&
          is(y, "A", "N") &&
          ((T(u(z, "prohibit")) && caseOf(y) === "A") ||
            (mood(z) === "M" && tagField(tp(z), "person") === "2"))) ||
        // οὐκ ἂν ἀπέκτεινα "I would not have killed": past an unrendered ἄν
        (lemmaIn(x, "οὐ") && lemmaIn(y, "ἄν") && u(y, "sense") === "unrendered") ||
        // οὐ χρείαν ἔχομεν "we do not have need": an anarthrous object noun
        (lemmaIn(x, "οὐ") && is(y, "N") && caseOf(y) === "A" && !T(u(y, "phrase"))) ||
        (is(y, "ADV") && !isInterrogative(y) && !lemmaIn(y, "οὐ", "μή", "ἄν", "ποτέ", "πώποτε")))
    ) {
      span = [
        ...take(span, i),
        uPlus(mergeRefs(x, z), { neg: !unrendered(x) }),
        y,
        ...span.slice(i + 3),
      ];
      i++;
    } else if (
      // Εἰ μὴ αὐτὸς σὺ πορεύῃ "If you yourself do not go"
      lemmaIn(x, "μή") &&
      i > 0 &&
      lemmaIn(span[i - 1], "εἰ", "ἐάν") &&
      (k = (() => {
        for (let kk = i + 1; ; kk++) {
          if (!(kk < len)) return false;
          const w = span[kk];
          if (isFinite(w)) return kk > i + 1 ? kk : false;
          if (is(w, "P") && caseOf(w) === "N") continue;
          return false;
        }
      })()) !== false
    ) {
      span = moveLater(span, i, k);
    } else if (
      // ἵνα μὴ ἁμαρτεῖν σε ποιήσωσιν: the negation is the finite verb's
      lemmaIn(x, "μή") &&
      isInfinitive(y) &&
      i > 0 &&
      lemmaIn(span[i - 1], "ἵνα", "ὅπως", "ἐάν", "εἰ") &&
      (k = indexWhere(span.slice(i + 1), (w) => isFinite(w) && u(w, "cl") === u(x, "cl"))) !== false
    ) {
      span = moveLater(span, i, i + 1 + k);
    } else if (
      // Κύριε, μὴ τῷ θυμῷ σου ἐλέγξῃς με "lord, with your fury do not
      // reprove me": the negation goes to its prohibition past the phrase
      lemmaIn(x, "μή") &&
      (k = indexWhere(span, (w) => T(u(w, "prohibit-far")) && u(w, "cl") === u(x, "cl"))) !==
        false &&
      k > i + 1
    ) {
      span = moveLater(span, i, k);
    } else if (
      // ἵνα μὴ πιόντες ἐπιλάθωνται "so that having drunk they may not
      // forget", ἐὰν μὴ τὸ ἐνύπνιον ἀπαγγείλητε "if you do not report the
      // dream": past a nominative participle, an object noun phrase or a
      // prepositional phrase, the negation is the verb's
      lemmaIn(x, "μή") &&
      i > 0 &&
      lemmaIn(span[i - 1], "ἵνα", "ὅπως", "ἐάν", "ὅταν") &&
      y &&
      noPost(y) &&
      ((isParticiple(y) && caseOf(y) === "N") ||
        (is(y, "T", "N") && caseOf(y) === "A") ||
        // (ὅπως μὴ ἀπ’ αὐτῶν ἀρθῇ "in order that from them ... may not be
        // lifted": past a prepositional phrase, #224)
        is(y, "PREP")) &&
      (k = (() => {
        for (let kk = i + 1; kk < len; kk++) {
          const w = span[kk];
          if (u(w, "cl") !== u(x, "cl") || isInfinitive(w) || lemmaIn(w, "καί")) return false;
          if (isFinite(w)) return kk;
          if (!noPost(w)) return false;
        }
        return false;
      })()) !== false
    ) {
      span = moveLater(span, i, k);
    } else i++;
  }
  return span;
}

/** Nouns of direction and measure a numeral follows as its amount: εὖρος πεντήκοντα. */
const MEASURE_NOUNS = [
  "μῆκος",
  "εὖρος",
  "πλάτος",
  "ὕψος",
  "βάθος",
  "βορρᾶς",
  "νότος",
  "λίψ",
  "ἀνατολή",
  "δυσμή",
  "θάλασσα",
  "ἀπηλιώτης",
];

/**
 * A numeral NUM fits the noun X: an indeclinable one in any case (δέκα), a
 * declined one in X's case and number, and in its gender unless the form
 * hides it (τρεῖς, τέσσαρες: γυναῖκας δέκα τέσσαρας "fourteen women"; not
 * μηνὶ μιᾷ, μυριάδες τέσσαρες δισχίλιοι).
 */
const numeralAgree = (x: U, num: U): boolean =>
  indeclinable(num)
    ? caseOf(num) === false || caseOf(num) === caseOf(x)
    : caseOf(num) === caseOf(x) &&
      numOf(num) === numOf(x) &&
      (agree(x, num) || lemmaIn(num, "τρεῖς", "τέσσαρες", "δύο"));

/** An indeclinable word (A-NUI: δέκα, εἴκοσι), whatever case the rules gave it. */
const indeclinable = (y: U): boolean => !!y && String(u(y, "tag")).endsWith("-NUI");

/**
 * An adjective Y agrees with the noun X as far as the forms show: case and
 * number, and gender save masculine against neuter (ἔθνος μέγα καὶ ἰσχυρόν,
 * ἰσχυρόν tagged masculine), an adjective of two endings for a feminine noun
 * (ἐνκρυφίαν κρίθινον), and a neuter's nominative for its accusative.
 */
function adjAgree(x: U, y: U): boolean {
  if (agree(x, y) || neuterAgree(x, y)) return true;
  if (T(u(y as Unit, "no-fem")) && looseAgree(x, y)) return true;
  // (masculine against neuter only where the form hides it: a dative, or
  // -ον; not a genitive, where the adjective is as often a person's,
  // ἀπὸ προσώπου ἐχθροῦ "from face of enemy")
  return (
    caseOf(x) !== false &&
    caseOf(x) === caseOf(y) &&
    numOf(x) === numOf(y) &&
    genOf(x) !== "F" &&
    genOf(y) !== "F" &&
    (caseOf(y) === "D" ||
      (numOf(y) === "S" &&
        String(u(y as Unit, "greek"))
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .endsWith("ον")) ||
      // (an ordinal is no person's: ἔτους πρώτου "of first year")
      lemmaIn(y, ...ORDINALS))
  );
}

/** Ordinal adjectives (ἔτους πρώτου, μηνὶ τρίτῳ). */
const ORDINALS = [
  "πρῶτος",
  "δεύτερος",
  "τρίτος",
  "τέταρτος",
  "πέμπτος",
  "ἕκτος",
  "ἕβδομος",
  "ὄγδοος",
  "ἔνατος",
  "δέκατος",
  "ἑνδέκατος",
  "δωδέκατος",
  "εἰκοστός",
  "τριακοστός",
  "τεσσαρακοστός",
  "πεντηκοστός",
];

/** A neuter's nominative and accusative are one form: θηρίον τέταρτον φοβερόν (tagged nominative). */
const neuterAgree = (a: U, b: U): boolean =>
  genOf(a) === "N" &&
  genOf(b) === "N" &&
  numOf(a) === numOf(b) &&
  ["N", "A"].includes(caseOf(a) as string) &&
  ["N", "A"].includes(caseOf(b) as string);

/**
 * Whether NN, right after the adjective A, is A's own complement (ὅμοιος
 * αὐτῷ, ἄξιος θανάτου), so that A stays after its noun: a dative, unless A
 * is of a material (-ινος, -οῦς: ῥάβδος καλαμίνη τῷ οἴκῳ); a genitive only
 * after an adjective that takes one (ἐν ὄρει ἁγίῳ θεοῦ "in holy mountain of
 * God").
 */
function adjectiveComplement(env: Env, a: U, nn: U, after: U = false): boolean {
  if (!nn || !(isNominal(nn) || T(u(nn, "phrase"))) || u(nn, "role") === "possessive") return false;
  const c = caseOf(nn);
  const l = String(lemma(a));
  // (ἐν ἔτει εἰκοστῷ καὶ τρίτῳ τῷ Ἰωάς: the year's king, not the adjective's)
  if (is(nn, "T") && !!after && isNameLike(env, after)) return false;
  // (nor ἕτερος and adjectives of size: γυνὴ ἑτέρα τῷ Ἰερεμεήλ "other woman to Ieremeel")
  if (c === "D")
    return !(
      l.endsWith("ινος") ||
      l.endsWith("οῦς") ||
      ["ἕτερος", "ἄλλος", "πολύς", "μέγας", "μικρός"].includes(l)
    );
  if (c !== "G") return false;
  return (
    lemmaIn(a, ...ADJ_GENITIVE) ||
    field(unitSense(env, a), "genitive") !== false ||
    tagField(tp(a), "degree") === "C"
  );
}

/**
 * The index of the noun after article + genitive phrase (τὸ τοῦ βασιλέως
 * πρόσταγμα, τὸν τοῦ Βαραχίου υἱόν, τὴν Ἁμὰν κακίαν, τὰ τῆς Ἰουδαίας μέρη),
 * when the article at I agrees with that noun and not with the genitive; or
 * false. A genitive article needs a genitive article inside (τοῦ τοῦ
 * βασιλέως οἴκου), since τοῦ βασιλέως οἴκου is two phrases.
 */
function sandwichNoun(env: Env, span: readonly Unit[], i: number): number | F {
  const x = span[i];
  const at = (k: number): U => (k >= 0 && k < span.length ? span[k] : false);
  let j = i + 1;
  const innerArticle = is(at(j), "T") && caseOf(at(j)) === "G";
  if (innerArticle) j++;
  // (a reflexive genitive between: τῶν ἑαυτοῦ φίλων "of the friends of himself", #224)
  const reflexive = !innerArticle && is(at(j), "F") && caseOf(at(j)) === "G";
  if (caseOf(x) === "G" && !innerArticle && !reflexive) return false;
  const adjStart = j;
  while (at(j) && is(at(j), "A") && caseOf(at(j)) === "G" && noPost(at(j))) j++;
  // (the last genitive adjective standing alone, substantival: τὸν πάντων
  // δεσπότην "the master of all", #224)
  const substantival = j > adjStart && !(is(at(j), "N") && caseOf(at(j)) === "G") && is(at(j), "N");
  if (substantival) j--;
  const g = at(j);
  if (!g || !noPost(g) || T(u(g, "moved"))) return false;
  const caseless = isCaselessName(g) && caseOf(g) === false;
  if (!(
    (is(g, "N") && caseOf(g) === "G") ||
    // (a participle after its genitive article: τὴν τῶν ἐπικρατούντων
    // εὐγνωμοσύνην "the fair-mindedness of the [ones] prevailing", #224)
    (innerArticle && isParticiple(g) && caseOf(g) === "G") ||
    substantival ||
    reflexive ||
    (caseless && !innerArticle)
  ))
    return false;
  if (agree(x, g)) return false;
  j++;
  // (genitives joined by καί: τοῖς Περσῶν καὶ Μήδων ἐνδόξοις "the glorious
  // [ones] of Persai and of Medoi", #224)
  while (
    lemmaIn(at(j), "καί") &&
    is(at(j + 1), "N") &&
    caseOf(at(j + 1)) === "G" &&
    noPost(at(j - 1)) &&
    noPost(at(j))
  )
    j += 2;
  // (past the genitive's possessive: τὸ τοῦ ἀδελφοῦ σου ὄνομα)
  if (at(j) && is(at(j), "P") && caseOf(at(j)) === "G" && noPost(at(j - 1))) j++;
  // (past adjectives of the noun: τῷ τῆς κακοηθείας ψευδεῖ παραλογισμῷ "the
  // false fraud of the malignity", #224)
  let m = j;
  while (at(m) && is(at(m), "A") && agree(x, at(m)) && noPost(at(m - 1))) m++;
  if (m > j && caseOf(x) !== "G" && is(at(m), "N") && agree(x, at(m))) j = m;
  const n = at(j);
  if (
    !n ||
    !(
      is(n, "N") ||
      (reflexive && is(n, "A")) ||
      // (an adjective with no noun after it, substantival: τοῖς Περσῶν καὶ
      // Μήδων ἐνδόξοις)
      // (ending its phrase: before punctuation, καί or nothing; not ἀκυμάτους
      // διὰ παντὸς καταστῆσαι βίους, whose noun comes later)
      (is(n, "A") && !isNumeral(n) && (!noPost(n) || !at(j + 1) || lemmaIn(at(j + 1), "καί")))
    ) ||
    isNameLike(env, n) ||
    !agree(x, n) ||
    T(u(n, "moved")) ||
    !range(j - i, i).every((k) => noPost(span[k]))
  )
    return false;
  return j;
}

/**
 * Article + participle + personal pronoun + a noun the article agrees with
 * (οἱ ἐμβάλλοντες αὐτοὺς ὑπηρέται, τοὺς συντρεφομένους ὑμῖν νεανίας): the end
 * of the noun and its genitive phrase, or false. Not a name, κύριος or θεός
 * (ὁ ῥυσάμενός σε Κύριος), and not an accusative noun an active participle
 * may take as its object (τὸν διδόντα ἡμῖν ὑετόν).
 */
function attributivePronounParticiple(env: Env, span: readonly Unit[], i: number): number | F {
  const at = (k: number): U => (k >= 0 && k < span.length ? span[k] : false);
  const [x, part, pron, noun] = [at(i), at(i + 1), at(i + 2), at(i + 3)];
  if (!(
    x &&
    is(x, "T") &&
    !T(u(x, "moved")) &&
    ["the-one", "the"].includes(u(x, "role") as string) &&
    isParticiple(part) &&
    agree(x, part) &&
    is(pron, "P") &&
    ["A", "D"].includes(caseOf(pron) as string) &&
    u(pron, "role") !== "possessive" &&
    is(noun, "N") &&
    agree(x, noun) &&
    !isNameLike(env, noun) &&
    !lemmaIn(noun, "κύριος", "θεός") &&
    [x, part, pron].every((y) => noPost(y)) &&
    (caseOf(noun) !== "A" || caseOf(pron) === "A" || tagField(tp(part), "voice") !== "A")
  ))
    return false;
  // the noun's genitives: article + noun (τοῦ βασιλέως, τῆς κατεργασίας τοῦ
  // παραδείγματος)
  let e = i + 4;
  while (
    noPost(at(e - 1)) &&
    is(at(e), "T") &&
    caseOf(at(e)) === "G" &&
    is(at(e + 1), "N", "A") &&
    agree(at(e), at(e + 1))
  )
    e += 2;
  return e;
}

/**
 * `np-internal-moves`: possessive and demonstrative pronouns before their
 * noun (absorbing its article), attributive adjectives before their noun.
 */
function npInternalMoves(env: Env, span0: Unit[]): Unit[] {
  const transferHelper = (lst: Unit[], toIdx: number, fromIdx: number): Unit[] => {
    // The phrase's helper (and a speech-opening capital) move to its new first word.
    const from = listRef(lst, fromIdx);
    const to = listRef(lst, toIdx);
    return lsc(lsc(lst, fromIdx, uPlus(from, { helper: "", speech: false })), toIdx, {
      ...to,
      helper: u(from, "helper") as string,
      speech: T(u(to, "speech")) || T(u(from, "speech")),
      cap: T(u(to, "cap")) || T(u(from, "cap")),
    });
  };
  let span = span0;
  let i = 0;
  let sandwich: number | F;
  let demStart: [number, boolean] | F;
  let partAt: number | F;
  while (i < span.length) {
    const cur = span;
    const x = cur[i];
    const at = (k: number): U => (k >= 0 && k < cur.length ? cur[k] : false);
    const p = at(i - 1);
    const pp = at(i - 2);
    const nx = at(i + 1);
    if (T(u(x, "moved"))) {
      i++;
    } else if (
      // αὐτὸς σύ: "you yourself", the intensive after its pronoun
      T(u(x, "intensive-person")) &&
      !T(u(x, "intensive-subject")) &&
      nx &&
      is(nx, "P") &&
      ["1", "2"].includes(tagField(tp(nx), "person") as string) &&
      noPost(x)
    ) {
      const s = move(lsc(span, i, uPlus(x, { moved: true, cap: false, speech: false })), i + 1, i);
      span = lsc(s, i, uPlus(s[i], { cap: T(u(x, "cap")), speech: T(u(x, "speech")) }));
      i += 2;
    } else if (T(u(x, "after-inf"))) {
      // ἐν τῷ σκληρῶς αὐτὴν τίκτειν: an adverb (or μή's object pronoun)
      // between the article and the infinitive goes after the infinitive
      // (the run up to the infinitive moves whole, its own moves still to come)
      const k = cur.findIndex((y, m) => m > i && isInfinitive(y));
      let e = i;
      while (e < k && T(u(cur[e], "after-inf"))) e++;
      if (k < 0) i++;
      else {
        // (past the subject after it, which moves before it next)
        let z = k + 1;
        while (z < cur.length && (T(u(cur[z], "inf-np")) || u(cur[z], "role") === "inf-subject"))
          z++;
        const run = cur.slice(i, e).map((y) => uPlus(y, { "after-inf": false }));
        span = [...cur.slice(0, i), ...cur.slice(e, z), ...run, ...cur.slice(z)];
      }
    } else if (u(x, "role") === "inf-subject" && !T(u(x, "moved")) && p && isInfinitive(p)) {
      // an articular infinitive's subject goes before it as a possessive
      const t0 = pp && lemmaIn(pp, "μή") ? i - 2 : i - 1;
      span = move(lsc(span, i, uPlus(x, { moved: true })), i, t0 - silentArticle(span, t0));
      i++;
    } else if (
      // ὅπως εὖ σοι ᾖ "in order that it may be well to you": the impersonal
      // verb goes before εὖ
      lemmaIn(x, "εὖ") &&
      noPost(x) &&
      (() => {
        const k = is(nx, "P") && caseOf(nx) === "D" && noPost(nx) ? i + 2 : i + 1;
        return !!at(k) && T(u(at(k), "esti-it")) && lemmaIn(at(k), "εἰμί", "γίνομαι");
      })()
    ) {
      const k = is(nx, "P") && caseOf(nx) === "D" ? i + 2 : i + 1;
      const v = cur[k];
      span = move(
        lsc(
          lsc(span, i, uPlus(x, { cap: false, speech: false, moved: true })),
          k,
          uPlus(v, { cap: T(u(x, "cap")), speech: T(u(x, "speech")) })
        ),
        k,
        i
      );
      i = k + 1;
    } else if (
      // τούτου ἕνεκεν "on account of this", Τίνος ἕνεκεν "On account of what":
      // the preposition after its genitive goes before it
      is(x, "D", "I", "P", "N") &&
      caseOf(x) === "G" &&
      u(x, "role") !== "possessive" &&
      noPost(x) &&
      lemmaIn(nx, "ἕνεκα") &&
      !T(u(nx, "moved")) &&
      !(p && is(p, "T", "N", "A", "PREP") && noPost(p)) &&
      // (not one governing the genitive after it: τούτου ἕνεκεν τοῦ λόγου)
      !(at(i + 2) && caseOf(at(i + 2)) === "G" && isNominal(at(i + 2)))
    ) {
      span = move(
        lsc(
          lsc(
            span,
            i,
            // (τίνος ἕνεκεν asks the reason: "what", not "whom")
            uPlus(x, {
              helper: "",
              cap: false,
              speech: false,
              ...(is(x, "I") ? { fixed: "what" } : {}),
            })
          ),
          i + 1,
          uPlus(nx as Unit, { moved: true, speech: T(u(x, "speech")), cap: T(u(x, "cap")) })
        ),
        i + 1,
        i
      );
      i += 2;
    } else if (
      // ἐν σίτου πράσει "in sale of grain", εἰς γῆς βάθος "into deepness of
      // earth": after a preposition that takes no genitive, a genitive noun
      // before the preposition's own noun follows it
      lemmaIn(x, "ἐν", "εἰς", "πρός", "σύν") &&
      noPost(x) &&
      nx &&
      is(nx, "N") &&
      caseOf(nx) === "G" &&
      !isNameLike(env, nx) &&
      noPost(nx) &&
      !T(u(nx, "moved")) &&
      at(i + 2) &&
      is(at(i + 2), "N") &&
      ["D", "A"].includes(caseOf(at(i + 2)) as string) &&
      !isNameLike(env, at(i + 2)) &&
      !T(u(at(i + 2), "moved"))
    ) {
      const head = at(i + 2) as Unit;
      span = move(
        lsc(
          lsc(span, i + 1, uPlus(nx as Unit, { helper: "of" })),
          i + 2,
          uPlus(head, { helper: "", moved: true })
        ),
        i + 2,
        i + 1
      );
      i += 3;
    } else if (
      // τὸ τοῦ βασιλέως πρόσταγμα "the ordinance of the king", τὸν τοῦ
      // Βαραχίου υἱόν "the son of Barachias", τὴν Ἁμὰν κακίαν "the evil of
      // Aman": a genitive between an article and its noun goes after the noun
      is(x, "T") &&
      ["the", "unrendered"].includes(u(x, "role") as string) &&
      noPost(x) &&
      (sandwich = sandwichNoun(env, cur, i)) !== false
    ) {
      const k = sandwich;
      const g = cur[i + 1];
      const s0 =
        isCaselessName(g) && caseOf(g) === false
          ? lsc(span, i + 1, uPlus(g, { helper: "of" }))
          : span;
      // (the article is "the" before its noun; the noun takes no helper of its own)
      // (an adjective with no noun takes "[things]"/"[ones]": τὰ ἑαυτῶν κακά
      // "the bad [things] of themselves", #224)
      // (not one whose sense lists its plural as a noun's: τῶν ἑαυτοῦ φίλων
      // "of the friends of himself")
      const hn = cur[k];
      const hs = unitSense(env, hn);
      const hg = glossList(hs);
      const nounLike =
        numOf(hn) === "P" &&
        hg.length > 0 &&
        hg.includes(
          field(hs, "plural") !== false ? str(field(hs, "plural")) : englishPlural(hg[0])
        );
      const hnx = cur[k + 1];
      const s1a =
        is(hn, "A") &&
        !isNumeral(hn) &&
        !nounLike &&
        u(hn, "after") === false &&
        (!noPost(hn) || !hnx || lemmaIn(hnx, "καί"))
          ? lsc(
              s0,
              k,
              uPlus(hn, {
                after:
                  "[" +
                  (genOf(hn) === "N" ? "thing" : "one") +
                  (numOf(hn) === "P" ? "s" : "") +
                  "]",
              })
            )
          : s0;
      const s1 = lsc(s1a, i, uPlus(x, { role: "the" }));
      // (the noun's adjectives move with it)
      let a0 = k;
      while (a0 - 1 > i + 1 && caseOf(x) !== "G" && is(cur[a0 - 1], "A") && agree(x, cur[a0 - 1]))
        a0--;
      const s2 = range(k + 1 - a0, a0).reduce(
        (s, m) => lsc(s, m, uPlus(s[m], { moved: true, helper: "" })),
        s1
      );
      span = moveRange(s2, a0, k + 1, i + 1);
      i = k + 1;
    } else if (
      // ταῖς κατὰ τὴν οἰκουμένην φυλαῖς "the tribes according to the inhabited
      // earth", τοῖς ὑπὸ Ἁμὰν ἀποσταλεῖσι γράμμασιν "the letters having been
      // sent by Haman": the article's noun goes right after it, then its
      // participle, then the prepositional phrases (#224)
      is(x, "T") &&
      u(x, "role") === "the" &&
      is(nx, "PREP") &&
      (partAt = cur.findIndex((y, m) => m > i && m < i + 16 && T(u(y, "pp-head")))) > i &&
      !T(u(cur[partAt], "moved"))
    ) {
      const k = partAt;
      const pi = cur.findIndex((y, m) => m > i && m < k && T(u(y, "pp-part")));
      // (the noun's genitives, possessive and adjectives go with it: οἱ ἐν
      // τῇ ὁμίχλῃ ὀφθαλμοὶ τυφλῶν "the eyes of blind in the mist", τὴν ἐξ
      // ἀρχῆς κληρονομίαν σου, τὰ ἐπ’ αὐτῆς σκεύη τὰ χρυσᾶ)
      let e = k + 1;
      while (
        at(e) &&
        noPost(at(e - 1)) &&
        ((caseOf(x) !== "G" && is(at(e), "T", "N", "A") && caseOf(at(e)) === "G") ||
          u(at(e), "role") === "possessive" ||
          (is(at(e), "A") && !isParticiple(at(e)) && agree(cur[k], at(e))) ||
          (is(at(e), "T") &&
            u(at(e), "role") === "attributive" &&
            is(at(e + 1), "A") &&
            agree(cur[k], at(e))))
      )
        e++;
      const head0 = [uPlus(cur[k], { moved: true, helper: "" }), ...cur.slice(k + 1, e)];
      const mid0 =
        pi > 0
          ? [uPlus(cur[pi], { helper: "" }), ...cur.slice(i + 1, pi), ...cur.slice(pi + 1, k)]
          : cur.slice(i + 1, k);
      // (the noun's punctuation stays at the phrase's end)
      const last = head0[head0.length - 1];
      const post = u(last, "post");
      const head = noPost(last) ? head0 : [...head0.slice(0, -1), uPlus(last, { post: "" })];
      const mid = noPost(last)
        ? mid0
        : [...mid0.slice(0, -1), uPlus(mid0[mid0.length - 1], { post: post as string })];
      span = [...cur.slice(0, i + 1), ...head, ...mid, ...cur.slice(e)];
      i += 2;
    } else if (is(x, "R") && caseOf(x) === "G" && lemmaIn(nx, "ἕνεκα") && !T(u(nx, "moved"))) {
      // οὗ εἵνεκεν: "on account of which"
      span = move(
        lsc(
          lsc(span, i, uPlus(x, { helper: "" })),
          i + 1,
          uPlus(nx as Unit, {
            moved: true,
            speech: T(u(x, "speech")),
            cap: T(u(x, "cap")),
          })
        ),
        i + 1,
        i
      );
      i += 2;
    } else if (
      // article + reflexive genitive + noun: "the women of himself"; so a
      // demonstrative of another gender or number: τῆς τούτου ψυχῆς "the soul of this"
      is(x, "T") &&
      (is(nx, "F") || (is(nx, "D") && !agree(nx, at(i + 2)))) &&
      caseOf(nx) === "G" &&
      !T(u(nx, "moved")) &&
      at(i + 2) &&
      is(at(i + 2), "N") &&
      agree(x, at(i + 2))
    ) {
      span = move(lsc(span, i + 1, uPlus(nx as Unit, { moved: true })), i + 2, i + 1);
      i++;
    } else if (
      // ἅπας ὁ λαός: "the entire people"; ὅλος: "the whole"
      lemmaIn(x, "ἅπας", "ὅλος") &&
      is(nx, "T") &&
      agree(x, nx) &&
      !T(u(x, "moved")) &&
      at(i + 2) &&
      is(at(i + 2), "N")
    ) {
      // (the phrase's helper goes to the article now first: "of the entire nations")
      const s = move(lsc(span, i, uPlus(x, { moved: true, cap: false, speech: false })), i + 1, i);
      span = str(u(x, "helper")) !== "" ? transferHelper(s, i, i + 1) : s;
      i += 2;
    } else if (
      // δίκαιον πᾶν ἔθνος "every righteous nation", τὸ λοιπὸν πᾶν αἷμα "all
      // the remaining blood": πᾶς between an adjective and their noun goes
      // before the adjective and its article (#224)
      is(x, "A") &&
      !lemmaIn(x, "πᾶς", "ἅπας", "ὅλος", ...BLESSING) &&
      !isNumeral(x) &&
      // (not a predicate opening its clause: Ἐπικατάρατος πᾶς ἄνθρωπος)
      !!p &&
      noPost(p) &&
      !T(u(x, "moved")) &&
      noPost(x) &&
      lemmaIn(nx, "πᾶς") &&
      agree(x, nx) &&
      !T(u(nx, "moved")) &&
      noPost(nx) &&
      is(at(i + 2), "N") &&
      agree(nx, at(i + 2))
    ) {
      const to =
        p && is(p, "T") && ["the", "unrendered"].includes(u(p, "role") as string) && agree(p, x)
          ? i - 1
          : i;
      const s = move(
        lsc(span, i + 1, uPlus(nx as Unit, { moved: true, cap: false, speech: false })),
        i + 1,
        to
      );
      span = transferHelper(s, to, to + 1);
      i += 2;
    } else if (
      // τοῦ λαοῦ παντός: "all the people", πᾶς before the article
      is(x, "T") &&
      ["the", "unrendered"].includes(u(x, "role") as string) &&
      is(nx, "N") &&
      agree(x, nx) &&
      noPost(nx) &&
      lemmaIn(at(i + 2), "πᾶς") &&
      agree(nx, at(i + 2)) &&
      !T(u(at(i + 2), "moved")) &&
      !T(u(at(i + 2), "speech")) &&
      // (not a πᾶς of its own phrase after it: τὸν Λευίτην πάντα τὸν χρόνον,
      // τὸν βασιλέα πάντα Ἰσραήλ, τὰ ῥήματα πάντα ταῦτα)
      !is(at(i + 3), "N", "D") &&
      !(is(at(i + 3), "T") && agree(at(i + 2), at(i + 3)) && is(at(i + 4), "N"))
    ) {
      const s = move(lsc(span, i + 2, uPlus(at(i + 2) as Unit, { moved: true })), i + 2, i);
      span = transferHelper(s, i, i + 1);
      i += 3;
    } else if (is(x, "T") && lemmaIn(nx, "πᾶς") && agree(x, nx) && !T(u(nx, "moved"))) {
      // article + πᾶς: "all the" (τὰ πάντα); with no noun "all the [things]"
      // (τὴν πᾶσαν αὐτοῦ συναγωγήν "all his gathering": a genitive pronoun
      // between takes the article's place)
      const possBetween =
        !!at(i + 2) &&
        is(at(i + 2), "P") &&
        caseOf(at(i + 2)) === "G" &&
        !!at(i + 3) &&
        is(at(i + 3), "N") &&
        agree(nx, at(i + 3));
      const nn = possBetween ? at(i + 3) : at(i + 2);
      const alone =
        !T(u(x, "after")) &&
        !(nn && (isNominal(nn) || T(u(nn, "phrase"))) && agree(nx, nn)) &&
        !(nn && is(nn, "R", "K"));
      let s = alone
        ? lsc(
            span,
            i,
            uPlus(x, {
              after:
                "[" + (genOf(nx) === "N" ? "thing" : "one") + (numOf(nx) === "P" ? "s" : "") + "]",
            })
          )
        : possBetween
          ? lsc(span, i, uPlus(x, { role: "absorbed" }))
          : span;
      s = move(lsc(s, i + 1, uPlus(nx as Unit, { moved: true })), i + 1, i);
      span = transferHelper(s, i, i + 1);
      i += 2;
    } else if (
      // οἱ ἐμβάλλοντες αὐτοὺς ὑπηρέται τοῦ βασιλέως "the underlings of the
      // king throwing them in": article + participle + its pronoun + the
      // article's noun; the noun (and its genitive) goes right after the
      // article, the participle with its pronoun after them (#224)
      (partAt = attributivePronounParticiple(env, cur, i)) !== false
    ) {
      const e = partAt;
      const noun = cur.slice(i + 3, e).map((y, k) => (k === 0 ? uPlus(y, { moved: true }) : y));
      span = [
        ...cur.slice(0, i),
        uPlus(x, { role: "the" }),
        ...noun,
        uPlus(nx as Unit, { moved: true, "attr-part": true }),
        cur[i + 2],
        ...cur.slice(e),
      ];
      i += e - i;
    } else if (
      // ὁ τὸν ὅρκον φοβούμενος "the [one] fearing the oath": an article, its
      // participle's object between them, then the participle: the participle
      // goes right after the article
      is(x, "T") &&
      !["infinitive", "absorbed"].includes(u(x, "role") as string) &&
      !T(u(x, "moved")) &&
      noPost(x) &&
      nx &&
      // (also a first or second person pronoun or a bare adjective: τοῖς ἡμῖν
      // ἐπιβουλεύουσιν "to the [ones] plotting against us", ὁ ἐμοὶ ἀντιστάς
      // "the [one] having withstood to me", #224)
      ((((is(nx, "T") && caseOf(nx) === "A") || (is(nx, "A") && caseOf(nx) === "A")) &&
        !agree(x, nx)) ||
        // (a first or second person pronoun, which has no gender to disagree)
        (is(nx, "P") &&
          ["A", "D", "G"].includes(caseOf(nx) as string) &&
          ["1", "2"].includes(tagField(tp(nx), "person") as string))) &&
      (partAt = (() => {
        let k = i + 1;
        while (
          at(k) &&
          noPost(at(k)) &&
          (is(at(k), "T", "N", "A", "D") ||
            u(at(k), "role") === "possessive" ||
            (k === i + 1 && is(at(k), "P"))) &&
          !isParticiple(at(k))
        )
          k++;
        const y = at(k);
        // (a pronoun right before the participle: not διὰ τὸ αὐτὸν τὸν ταῦτα
        // ἐξεργασάμενον; nor an attributive participle before its noun: ὁ
        // πάντα δυναστεύων θεός)
        const bare = !is(nx, "T");
        return (bare ? (is(nx, "P") ? k === i + 2 : k >= i + 2) : k >= i + 3) &&
          !(bare && is(at(k + 1), "N") && agree(x, at(k + 1))) &&
          !!y &&
          isParticiple(y) &&
          (agree(x, y) || looseAgree(y, x))
          ? k
          : false;
      })()) !== false
    ) {
      const k = partAt as number;
      const s = lsc(
        lsc(span, i, uPlus(x, { role: "the-one" })),
        k,
        // (its object goes with it when the phrase moves as a subject: ὁ τὸ
        // πῦρ ἐκκαύσας "the [one] having kindled the fire will make good")
        uPlus(cur[k], { moved: true, helper: "", "own-object": true })
      );
      span = move(s, k, i + 1);
      i += 2;
    } else if (
      // ἐπὶ τὴν ἡμίονον τὴν ἐμήν "upon my mule": noun + article + possessive
      // adjective, the adjective before the noun in its articles' place
      is(x, "T") &&
      !T(u(x, "moved")) &&
      nx &&
      (String(u(nx, "tag")).startsWith("S-") || lemmaIn(nx, ...POSSESSIVE_ADJECTIVES)) &&
      p &&
      is(p, "N") &&
      agree(x, p) &&
      pp &&
      is(pp, "T") &&
      ["the", "unrendered"].includes(u(pp, "role") as string) &&
      agree(pp, p) &&
      noPost(pp) &&
      noPost(p) &&
      noPost(x)
    ) {
      const s = lsc(
        lsc(lsc(span, i - 2, uPlus(pp, { role: "absorbed" })), i, uPlus(x, { role: "absorbed" })),
        i + 1,
        uPlus(nx as Unit, { moved: true, "has-noun": true })
      );
      span = transferHelper(move(s, i + 1, i - 2), i - 2, i - 1);
      i += 2;
    } else if (
      // οἱ τρεῖς οὗτοι ἄνδρες "these three men": a demonstrative between the
      // article + numeral and the noun goes before them, in the article's place
      is(x, "D") &&
      !T(u(x, "moved")) &&
      p &&
      isNumeral(p) &&
      pp &&
      is(pp, "T") &&
      ["the", "unrendered"].includes(u(pp, "role") as string) &&
      agree(pp, x) &&
      nx &&
      is(nx, "N") &&
      agree(x, nx) &&
      noPost(pp) &&
      noPost(p) &&
      noPost(x)
    ) {
      const s = move(
        lsc(lsc(span, i - 2, uPlus(pp, { role: "absorbed" })), i, uPlus(x, { moved: true })),
        i,
        i - 2
      );
      span = transferHelper(s, i - 2, i - 1);
      i++;
    } else if (
      // οἱ πάντες οὗτοι ἄνδρες "all these men": after article + πᾶς the
      // demonstrative takes the article's place
      is(x, "D") &&
      !T(u(x, "moved")) &&
      p &&
      is(p, "T") &&
      ["the", "unrendered"].includes(u(p, "role") as string) &&
      agree(p, x) &&
      lemmaIn(pp, "πᾶς") &&
      T(u(pp as Unit, "moved")) &&
      nx &&
      is(nx, "N") &&
      agree(x, nx) &&
      noPost(p)
    ) {
      span = transferHelper(
        lsc(lsc(span, i - 1, uPlus(p, { role: "absorbed" })), i, uPlus(x, { moved: true })),
        i,
        i - 1
      );
      i++;
    } else if (
      u(x, "role") === "post-demonstrative" &&
      p &&
      (demStart = (() => {
        // τὰ ῥήματα τοῦ ἀλλοφύλου ταῦτα "these utterances of the Phylistieim",
        // οἱ παῖδές σου οὗτοι "these your servants": the demonstrative goes
        // before its whole phrase, past the noun's genitive, its moved
        // possessive and adjectives
        let k = i - 1;
        while (k >= 0) {
          const y = cur[k];
          if (!noPost(y) && k !== i - 1) return false;
          // the noun's article: the phrase starts there
          if (is(y, "T") && ["the", "unrendered"].includes(u(y, "role") as string) && agree(y, x))
            return k < i - 2 ? ([k, true] as [number, boolean]) : false;
          // a possessive moved before the noun's absorbed article
          if (
            u(y, "role") === "possessive" &&
            T(u(y, "moved")) &&
            is(cur[k + 1], "T") &&
            u(cur[k + 1], "role") === "absorbed"
          )
            return [k, false] as [number, boolean];
          const inPhrase =
            (!lemmaIn(y, "πᾶς", "ἅπας", "ὅλος") &&
              (is(y, "T", "N", "A") || isParticiple(y)) &&
              (agree(y, x) || (caseOf(x) !== "G" && caseOf(y) === "G"))) ||
            (is(y, "P") && u(y, "role") === "possessive") ||
            (is(y, "T") && ["attributive", "absorbed"].includes(u(y, "role") as string)) ||
            isNumeral(y) ||
            // (past a first or second person dative right before it: ἡ ἡμέρα
            // ὑμῖν αὕτη "this day to you", #224)
            (k === i - 1 &&
              is(y, "P") &&
              caseOf(y) === "D" &&
              ["1", "2"].includes(tagField(tp(y), "person") as string));
          if (!inPhrase) return false;
          k--;
        }
        return false;
      })()) !== false
    ) {
      const [start, absorb] = demStart as [number, boolean];
      let s = absorb ? lsc(span, start, uPlus(cur[start], { role: "absorbed" })) : span;
      s = lsc(s, i, uPlus(x, { moved: true }));
      s = move(s, i, start);
      span = transferHelper(s, start, start + 1);
      i++;
    } else if (["possessive", "post-demonstrative"].includes(u(x, "role") as string) && p) {
      // noun + possessive pronoun / demonstrative: before the article.
      const art =
        !!pp &&
        is(pp, "T") &&
        // (also an attributive article before an adjective as a noun)
        (["the", "unrendered"].includes(u(pp, "role") as string) ||
          (u(pp, "role") === "attributive" && is(p, "A"))) &&
        (u(x, "role") === "possessive" || agree(pp, p));
      // τοῖς δυσὶν ἀδελφοῖς αὐτοῦ: past a numeral (or an attributive adjective)
      const ppp = at(i - 3);
      const numArt =
        !art &&
        !!pp &&
        (isNumeral(pp) || (is(pp, "A") && agree(pp, p) && !lemmaIn(pp, "πᾶς", "ἅπας"))) &&
        !!ppp &&
        is(ppp, "T") &&
        ["the", "unrendered"].includes(u(ppp, "role") as string) &&
        (u(x, "role") === "possessive" || agree(ppp, p));
      // ἡ οἰκία ἡ πατρικὴ αὐτοῦ: past the moved adjective to the noun's article
      const movedArt =
        !art && !numArt
          ? (() => {
              for (let k = i - 2; ; k--) {
                const y = at(k);
                if (!y) return false;
                if (
                  (is(y, "A") && T(u(y, "moved"))) ||
                  (is(y, "T") && u(y, "role") === "attributive")
                )
                  continue;
                if (
                  k < i - 2 &&
                  is(y, "T") &&
                  ["the", "unrendered"].includes(u(y, "role") as string) &&
                  agree(y, p)
                ) {
                  return k;
                }
                return false;
              }
            })()
          : false;
      // ἐν ὄρει ἁγίῳ μου: past the moved adjective of an anarthrous noun, "my holy mountain"
      const movedAdj =
        !art && !numArt && movedArt === false
          ? (() => {
              let k = i - 2;
              while (at(k) && is(at(k), "A") && T(u(at(k), "moved")) && agree(at(k), p)) k--;
              return k < i - 2 ? k + 1 : false;
            })()
          : false;
      const start = art
        ? i - 2
        : numArt
          ? i - 3
          : movedArt !== false
            ? movedArt
            : movedAdj !== false
              ? movedAdj
              : i - 1;
      let s =
        art || numArt || movedArt !== false
          ? lsc(span, start, uPlus(at(start) as Unit, { role: "absorbed" }))
          : span;
      s = lsc(s, i, uPlus(x, { moved: true }));
      s = move(s, i, start);
      span = transferHelper(s, start, start + 1);
      i++;
    } else if (
      u(x, "role") === "attributive" &&
      lemmaIn(nx, "μή", "οὐ") &&
      at(i + 2) &&
      is(at(i + 2), "A") &&
      p
    ) {
      // noun + attributive article + not + adjective: "the not clean livestock"
      const art = !!pp && is(pp, "T") && agree(pp, p);
      const to = i - 1;
      const s = moveRange(
        lsc(span, i + 2, uPlus(at(i + 2) as Unit, { moved: true })),
        i,
        i + 3,
        to
      );
      span = art ? s : transferHelper(s, to, to + 3);
      i += 3;
    } else if (
      u(x, "role") === "attributive" &&
      is(nx, "A") &&
      p &&
      // (ἡ ἀδελφή σου ἡ νεωτέρα σου: an adjective with a possessive of its own
      // after a noun with one stays after it, "your sister your younger")
      // (nor one with a genitive complement: ἀνδρὶ τῷ ὁμοίῳ σου "to man the like of you")
      !(
        lemmaIn(nx, ...ADJ_GENITIVE) &&
        !!at(i + 2) &&
        caseOf(at(i + 2)) === "G" &&
        isNominal(at(i + 2)) &&
        u(at(i + 2), "role") !== "infinitive"
      ) &&
      // (nor before a name phrase: Κύριος ὁ θεὸς ὁ ἅγιος ὑμῶν "the lord God your holy")
      !(T(u(p, "phrase")) && is(at(i + 2), "P")) &&
      !(
        at(i + 2) &&
        u(at(i + 2), "role") === "possessive" &&
        [p, at(i - 2), at(i - 3)].some(
          (y) => !!y && u(y, "role") === "possessive" && lemma(y) === lemma(at(i + 2))
        )
      )
    ) {
      // noun + attributive article + adjective: "the sixth day".
      const art = !!pp && is(pp, "T") && agree(pp, p);
      const to = i - 1;
      // οἱ λεπτοὶ καὶ ἀνεμόφθοροι: adjectives joined by καί move together
      let end = i + 2;
      while (
        at(end + 1) &&
        lemmaIn(at(end), "καί") &&
        is(at(end + 1), "A") &&
        agree(nx, at(end + 1)) &&
        noPost(at(end - 1)) &&
        noPost(at(end))
      ) {
        end += 2;
      }
      let s = span;
      for (const k of range(end - i - 1, i + 1))
        s = lsc(s, k, uPlus(listRef(s, k), { moved: true }));
      s = moveRange(s, i, end, to);
      span = art ? s : transferHelper(s, to, to + (end - i));
      i = end;
    } else if (
      // anarthrous noun + adjective (or one-word participle): before it.
      is(x, "N") &&
      !T(u(x, "phrase")) &&
      !(p && is(p, "T") && agree(p, x)) &&
      nx &&
      // (an adjective's masculine or neuter form for a feminine noun, ἐνκρυφίαν
      // κρίθινον; an indeclinable numeral, κέρατα δέκα "ten horns")
      (agree(x, nx) ||
        (is(nx, "A") && !isParticiple(nx) && !isNumeral(nx) && adjAgree(x, nx)) ||
        (isNumeral(nx) &&
          numeralAgree(x, nx) &&
          (!indeclinable(nx) || caseOf(x) !== "G") &&
          !isNameLike(env, x))) &&
      !T(u(nx, "moved")) &&
      // (not into direct speech: εἶπεν Λεία Μακαρία ἐγώ)
      !T(u(nx, "speech")) &&
      // (nor an adjective after a name: Ἰερεμίαν δεύτερον "Ieremias a second [time]")
      !(
        isNameLike(env, x) &&
        isPersonNoun(env, x) &&
        !lemmaIn(x, "θεός", "κύριος") &&
        !isNumeral(nx)
      ) &&
      // (nor an adjective of the noun after it: ἐν τῷ τριακοστῷ ἔτει τετάρτῳ
      // μηνί "in the fourth month")
      !(
        is(nx, "A") &&
        at(i + 2) &&
        is(at(i + 2), "N") &&
        noPost(nx) &&
        adjAgree(at(i + 2), nx) &&
        !agree(x, nx)
      ) &&
      // (nor a divine title after the name: Κύριος Ὕψιστος "[the] lord Most high")
      !(lemmaIn(nx, ...CAPITAL_TITLES) && (lemmaIn(x, "κύριος", "θεός") || isNameLike(env, x))) &&
      // (ἰδοὺ δύο γυναῖκες ἐκπορευόμεναι "behold two women going out": a
      // predicate participle, round 7 R7.2)
      !(isParticiple(nx) && [at(i - 1), at(i - 2)].some((y) => !!y && is(y, "INJ"))) &&
      // (not υἱὸς εἴκοσι ἐτῶν: an indeclinable numeral before a noun of its own)
      !(
        isNumeral(nx) &&
        ((indeclinable(nx) && lemmaIn(x, "υἱός", "θυγάτηρ") && numOf(x) === "S") ||
          // (a declined numeral that agrees is the noun's, save one whose
          // gender hides: οἱ τρεῖς πυθμένες τρεῖς ἡμέραι)
          ((indeclinable(nx) || lemmaIn(nx, "δύο", "τρεῖς", "τέσσαρες")) &&
            (() => {
              let k = i + 2;
              const fits = (y: U): boolean => isNumeral(y) && numeralAgree(x, y);
              while (
                at(k) &&
                (fits(at(k)) || (lemmaIn(at(k), "καί") && fits(at(k + 1)))) &&
                noPost(at(k - 1))
              )
                k++;
              const nn = at(k);
              // (nor one going on into a numeral of another case: πλευρὸν ἐπὶ
              // πλευρὸν τριάκοντα τρεῖς; nor before a noun or adjective of its
              // own: ἐν Σοδόμοις πεντήκοντα δικαίους)
              // (nor a date: μηνὶ μιᾷ τοῦ μηνός "on one of the month")
              return (
                !!nn &&
                noPost(at(k - 1)) &&
                ((isNumeral(nn) && !indeclinable(nn) && caseOf(nn) === caseOf(x)) ||
                  (is(nn, "N", "A") &&
                    !isNumeral(nn) &&
                    !adjAgree(x, nn) &&
                    // (for τρεῖς, a noun of its own case and number: τρεῖς ἡμέραι)
                    (indeclinable(nx) || (caseOf(nn) === caseOf(nx) && numOf(nn) === numOf(nx))) &&
                    // (a genitive of measure after the numerals: θυίσκην μίαν δέκα χρυσῶν)
                    !(caseOf(nn) === "G" && caseOf(x) !== "G" && !indeclinable(nx))) ||
                  (lemmaIn(x, "μήν") &&
                    is(nn, "T") &&
                    caseOf(nn) === "G" &&
                    lemmaIn(at(k + 1), "μήν")))
              );
            })()))
      ) &&
      // (nor after a noun of direction or measure: πρὸς βορρᾶν ἑκατόν, εὖρος
      // πεντήκοντα "width fifty")
      !(isNumeral(nx) && lemmaIn(x, ...MEASURE_NOUNS)) &&
      // (nor a plural numeral after a singular noun: πλευρὸν ἐπὶ πλευρὸν τριάκοντα)
      !(isNumeral(nx) && indeclinable(nx) && numOf(x) === "S") &&
      ((is(nx, "A") &&
        !lemmaIn(nx, "πᾶς") &&
        // (nor a verbal adjective: ὄστρακον ἡγητέον "potsherd to be regarded")
        !String(lemma(nx)).endsWith("τέος") &&
        // not an adjective with its own complement (ὅμοιος αὐτῷ); a numeral has none
        (isNumeral(nx) || !adjectiveComplement(env, nx, at(i + 2), at(i + 3)))) ||
        // (a possessive adjective: χειρῶν σῶν "of your hands")
        (String(u(nx, "tag")).startsWith("S-") && agree(x, nx)) ||
        // (with a complement it stays after: σὰρξ κινουμένη ἐπὶ τῆς γῆς)
        (isParticiple(nx) &&
          (() => {
            const nn = at(i + 2);
            return !nn || is(nn, "CONJ");
          })()))
    ) {
      // a compound numeral moves whole: ἔτη τετρακόσια τριάκοντα
      const adj = (y: U): boolean =>
        !!y &&
        is(y, "A") &&
        !isNumeral(y) &&
        !lemmaIn(y, "πᾶς", "ἅπας", "ὅλος") &&
        !T(u(y, "speech")) &&
        adjAgree(x, y);
      let end: number;
      if (isNumeral(nx)) {
        let k = i + 2;
        for (;;) {
          const y = at(k);
          // (a declined numeral's gender may hide: γυναῖκας δέκα τέσσαρας)
          // (not an indeclinable numeral of a genitive after it: θυίσκην μίαν
          // δέκα χρυσῶν "one incense-pan of ten golden")
          const ofGenitive = (): boolean => {
            let m = k;
            while (at(m) && (indeclinable(at(m)) || lemmaIn(at(m), "καί")) && noPost(at(m - 1)))
              m++;
            const g = at(m);
            return (
              caseOf(x) !== "G" && !!g && caseOf(g) === "G" && (isNominal(g) || T(u(g, "phrase")))
            );
          };
          if (
            y &&
            isNumeral(y) &&
            numeralAgree(x, y) &&
            noPost(at(k - 1)) &&
            !(indeclinable(y) && ofGenitive())
          )
            k++;
          else if (y && lemmaIn(y, "καί") && isNumeral(at(k + 1)) && caseOf(at(k + 1)) === false)
            k += 2;
          else break;
        }
        // (and an adjective after it: εἰς ἄγγος ἓν ὀστράκινον "into one earthen vessel")
        end =
          adj(at(k)) && noPost(at(k - 1)) && !adjectiveComplement(env, at(k), at(k + 1), at(k + 2))
            ? k + 1
            : k;
      } else {
        // πόλεις μεγάλας καὶ καλάς "great and good cities"; ἵπποι πυρροὶ καὶ
        // ψαροὶ καὶ ποικίλοι καὶ λευκοί; θηρίον τέταρτον φοβερόν "fourth
        // fearful beast"
        let k = i + 2;
        if (is(nx, "A")) {
          for (;;) {
            if (
              lemmaIn(at(k), "καί") &&
              adj(at(k + 1)) &&
              noPost(at(k - 1)) &&
              noPost(at(k)) &&
              !adjectiveComplement(env, at(k + 1), at(k + 2), at(k + 3))
            )
              k += 2;
            else if (
              k === i + 2 &&
              adj(at(k)) &&
              noPost(at(k - 1)) &&
              // (not a predicate before its object: ἔκγονον κακὸν δίκαιον ἑαυτὸν κρίνει)
              !(noPost(at(k)) && is(at(k + 1), "P", "F")) &&
              !adjectiveComplement(env, at(k), at(k + 1), at(k + 2))
            )
              k++;
            else break;
          }
        }
        end = k;
      }
      // (not when a καί-joined adjective is left behind: καρδία ἀνήκοος καὶ ἀπειθής)
      if (
        !isNumeral(nx) &&
        lemmaIn(at(end), "καί") &&
        is(at(end + 1), "A") &&
        !isNumeral(at(end + 1)) &&
        !lemmaIn(at(end + 1), "πᾶς", "ἅπας", "ὅλος") &&
        tagField(tp(at(end + 1)), "degree") !== "C" &&
        caseOf(at(end + 1)) === caseOf(x) &&
        numOf(at(end + 1)) === numOf(x) &&
        // (not one with a noun of its own after it: εἰκοστῷ καὶ τρίτῳ ἔτει)
        !(is(at(end + 2), "N") && adjAgree(at(end + 2), at(end + 1))) &&
        noPost(at(end - 1))
      ) {
        i++;
        continue;
      }
      // (the adjectives after the first take no helper of their own: "with
      // great and evil examinations")
      // (before their noun, plural adjectives are no substantives: "seven
      // other days", not "others")
      // (and take their noun's case where a neuter's form hid it: εἰς ἄγγια
      // ὀστράκινα, ὀστράκινα tagged nominative)
      const ownCase = (y: Unit): Partial<Unit> =>
        is(y, "A") &&
        !!p &&
        is(p, "PREP") &&
        caseOf(x) !== false &&
        caseOf(y) !== caseOf(x) &&
        neuterAgree(x, y)
          ? { tp: { ...(tp(y) || {}), case: caseOf(x) } as Unit["tp"] }
          : {};
      let s0 = lsc(
        span,
        i + 1,
        uPlus(nx as Unit, { moved: true, "has-noun": true, ...ownCase(nx as Unit) })
      );
      for (let k = i + 2; k < end; k++)
        s0 = lsc(
          s0,
          k,
          uPlus(s0[k], {
            helper: "",
            ...(is(s0[k], "A") ? { "has-noun": true, ...ownCase(s0[k]) } : {}),
          })
        );
      const s = moveRange(s0, i + 1, end, i);
      span = transferHelper(s, i, i + (end - i - 1));
      i = end;
    } else i++;
  }
  return span;
}

/**
 * 1 when the word before index K is an infinitive's silent article (ἐν τῷ
 * διδόναι: no English, no helper): the subject goes before it, so that the
 * article stays aligned with its infinitive ("in [the] lord's giving").
 */
const silentArticle = (span: Unit[], k: number): number => {
  const t = k > 0 ? span[k - 1] : undefined;
  return t && is(t, "T") && u(t, "role") === "infinitive" && str(u(t, "helper")) === "" ? 1 : 0;
};

/**
 * `move-verbal-subjects`: the subject phrase of an articular infinitive goes
 * before it as a possessive ("after Lot's being separated"); a genitive
 * absolute's subject goes before its participle in the nominative ("he being
 * seated").
 */
function moveVerbalSubjects(span0: Unit[]): Unit[] {
  const blockEnd = (span: Unit[], k: number, key: "inf-np" | "gabs-subj"): number => {
    let m = k;
    while (m < span.length && T(u(span[m], key))) m++;
    return m;
  };
  let span = span0;
  let i = 0;
  while (i < span.length) {
    const x = span[i];
    let s: number | F;
    if (
      isInfinitive(x) &&
      T(u(x, "gerund")) &&
      i + 1 < span.length &&
      T(u(span[i + 1], "inf-np"))
    ) {
      const end = blockEnd(span, i + 1, "inf-np");
      const sp = lsc(span, end - 1, uPlus(span[end - 1], { "poss-s": true }));
      const t0 = i > 0 && lemmaIn(sp[i - 1], "μή") ? i - 1 : i;
      const to = t0 - silentArticle(sp, t0);
      span = moveRange(sp, i + 1, end, to);
      i = i + 1 + (end - i - 1);
    } else if (
      // πρὶν ἢ εἰσελθεῖν πρὸς αὐτὰς τὰς μαίας "before the midwives' going in
      // to them": the subject past the gerund's prepositional phrase (#224)
      isInfinitive(x) &&
      T(u(x, "gerund")) &&
      (s = (() => {
        const k = indexWhere(span.slice(i + 1, i + 5), (y) => T(u(y, "inf-np-far")));
        return k !== false ? i + 1 + k : false;
      })()) !== false
    ) {
      const end = blockEnd(span, s, "inf-np");
      // (the phrase's punctuation stays at the end, on the word before it)
      const sp = lsc(
        lsc(span, end - 1, uPlus(span[end - 1], { "poss-s": true, post: "" })),
        s - 1,
        uPlus(span[s - 1], { post: u(span[end - 1], "post") as string })
      );
      const to = i - silentArticle(sp, i);
      span = moveRange(sp, s, end, to);
      i = i + 1 + (end - s);
    } else if (
      // ἐπικληθῆναι τὸ ὄνομα αὐτοῦ ἐκεῖ: "his name to be called upon there"
      T(u(x, "acc-inf")) &&
      !T(u(x, "gerund")) &&
      (s = (() => {
        const k = indexWhere(span.slice(i + 1), (y) => T(u(y, "inf-np")));
        return k !== false && k <= 1 ? i + 1 + k : false;
      })()) !== false
    ) {
      const end = blockEnd(span, s, "inf-np");
      span = moveRange(span, s, end, i);
      i = i + 1 + (end - s);
    } else if (
      // ἔτι τοῦ λόγου ἐν τῷ στόματι ... ὄντος "Further the word being in the
      // mouth": the participle goes right after its subject (#224)
      T(u(x, "gabs-far")) &&
      !T(u(x, "moved")) &&
      (s = (() => {
        for (let m = i - 1; m >= 0; m--) if (T(u(span[m], "gabs-subj"))) return m + 1;
        return false;
      })()) !== false
    ) {
      span = move(lsc(span, i, uPlus(x, { moved: true })), i, s);
      i++;
    } else if (T(u(x, "gabs-pred")) && !T(u(x, "moved"))) {
      // πολλοῦ πλούτου μου γενομένου "my wealth having come to be much"
      const k = span.findIndex((y, m) => m > i && T(u(y, "gabs")));
      if (k < 0) i++;
      else {
        span = move(lsc(span, i, uPlus(x, { moved: true, "gabs-subj": false })), i, k);
        // (the subject's first word takes the phrase's capital)
        if (T(u(x, "cap")))
          span = lsc(
            lsc(span, i, uPlus(span[i], { cap: true })),
            k,
            uPlus(span[k], { cap: false })
          );
      }
    } else if (T(u(x, "gabs")) && i + 1 < span.length && T(u(span[i + 1], "gabs-subj"))) {
      const end = blockEnd(span, i + 1, "gabs-subj");
      const to = i > 0 && lemmaIn(span[i - 1], "ἔτι") ? i - 1 : i;
      let sp = [
        ...take(span, i + 1),
        ...take(span.slice(i + 1), end - i - 1).map((y) =>
          // (not a possessive: πληρουμένων τῶν ἁμαρτιῶν αὐτῶν "their sins")
          is(y, "P", "F") && u(y, "role") !== "possessive" && !T(u(x, "gabs-object"))
            ? uPlus(y, { "as-nominative": true })
            : y
        ),
        ...span.slice(end),
      ];
      sp = moveRange(sp, i + 1, end, to);
      // the participle's capital (a sentence start) goes to the subject
      if (!T(u(listRef(sp, to), "cap"))) sp = lsc(sp, to, uPlus(sp[to], { cap: T(u(x, "cap")) }));
      span = sp;
      i = i + 1 + (end - i - 1);
    } else i++;
  }
  return span;
}

// ---- Subjects -------------------------------------------------------------------------

/** `personal-subject` */
function personalSubject(person: string | F, number: string | F): string | F {
  if (person === "1") return number === "P" ? "we" : "I";
  if (person === "2") return "you";
  return number === "P" ? "they" : false;
}

/** `neg-ref?`: a ref of a negation (οὐ, μή, οὐχί). */
const isNegRef = (r: Ref): boolean =>
  r.kind === "word" && ["οὐ", "μή", "οὐχί"].includes(r.lemma as string);

/**
 * `insert-let`: a third person imperative at VI with its subject before it:
 * "let" (owning the verb's Greek) goes in at AT, the verb itself becomes its
 * (cont) rest.
 */
function insertLet(span0: Unit[], vi: number, at: number, x: Unit): Unit[] {
  // (a wish's negation stays with the rest: "may" | "my soul" | "not come")
  const marker: Unit = {
    "let-marker": true,
    wish: T(u(x, "wish")),
    refs: T(u(x, "wish"))
      ? (u(x, "refs") as Ref[]).filter((r) => !isNegRef(r))
      : (u(x, "refs") as Ref[]),
    idx: u(x, "idx"),
    helper: "",
    post: "",
    cap: T(u(x, "cap")),
    speech: T(u(x, "speech")),
    greek: u(x, "greek") as string,
    neg: T(u(x, "neg")),
  };
  const span = lsc(span0, vi, uPlus(x, { "let-rest": true, cap: false, speech: false }));
  // αὐτοὶ πορευέσθωσαν: "let them go", the pronoun after "let" takes the object form
  // (not after a wish's "may": πτοηθείησαν αὐτοί "may they be terrified")
  const objective = (y: Unit): Unit =>
    is(y, "P") && caseOf(y) === "N" && !T(u(x, "wish"))
      ? uPlus(y, { tp: { ...(tp(y) || {}), case: "A" } as Unit["tp"] })
      : y;
  return [
    ...take(span, at),
    marker,
    ...take(span.slice(at), vi - at).map(objective),
    ...span.slice(vi),
  ];
}

/**
 * `participle-subjects`: a subject that follows the adverbial participle it
 * agrees with moves before it, as for a finite verb.
 */
function participleSubjects(env: Env, span0: Unit[]): Unit[] {
  let span = span0;
  let i = 0;
  while (i < span.length) {
    const x = span[i];
    const p = i > 0 ? span[i - 1] : false;
    if (
      isParticiple(x) &&
      caseOf(x) === "N" &&
      !(p && is(p, "T")) &&
      !T(u(x, "moved")) &&
      // a perfect only before a finite verb of its clause
      (tagField(tp(x), "tense") !== "R" ||
        span.slice(i + 1).some((y) => isFinite(y) && u(y, "cl") === u(x, "cl")))
    ) {
      let j = i + 1;
      for (let left = 2; ; j++, left--) {
        const y = j < span.length ? span[j] : false;
        if (
          y &&
          left > 0 &&
          is(y, "P", "F") &&
          caseOf(y) !== "N" &&
          u(y, "cl") === u(x, "cl") &&
          u(y, "role") !== "possessive"
        ) {
          continue;
        }
        break;
      }
      const np = scanNp(span, j, true, { cl: u(x, "cl"), env });
      // οὐχ εὑροῦσα ἡ περιστερά: the subject goes before the negation
      const to = p && lemmaIn(p, "οὐ", "μή") && u(p, "cl") === u(x, "cl") ? i - 1 : i;
      if (
        Array.isArray(np) &&
        (caseOf(np[2]) === "N" || isCaselessName(np[2])) &&
        (numOf(np[2]) === numOf(x) || numOf(np[2]) === false) &&
        (genOf(np[2]) === genOf(x) || genOf(np[2]) === false)
      ) {
        const end = np[0];
        span = moveRange(lsc(span, i, uPlus(x, { moved: true })), j, end, to);
        i = i + (end - j) + 1;
      } else i++;
    } else i++;
  }
  return span;
}

const PARTICLES = [
  "out",
  "up",
  "away",
  "back",
  "forth",
  "in",
  "down",
  "off",
  "apart",
  "on",
  "near",
  "ablaze",
  // (not particles, but the object pronoun goes before them too: "strung me
  // together", "make me like", "put me to death", "handed us over")
  "together",
  "aside",
  "over",
  "in return",
  "alive",
  "fast",
  "utterly",
  "fully",
  "strong",
  "firm",
  "open",
  "known",
  "to death",
  "to pieces",
  "like",
  "loose",
];

/**
 * Last words of a multi-word gloss that take the object after them, as a
 * preposition: "look upon him", "have mercy on him", "listen to me". Any
 * other multi-word gloss puts an object pronoun after its first word (R12.1):
 * "set it ablaze", "make me live", "give them to drink", "call you happy".
 */
const PREPOSITION_LAST = [
  "between",
  "upon",
  "on",
  "with",
  "against",
  "to",
  "for",
  "at",
  "of",
  "by",
  "after",
  "under",
  "before",
  "beside",
  "into",
  "from",
  "among",
  "toward",
  "within",
  "over",
  "through",
  "around",
  "in",
];
// (nor a gloss whose first word takes no object: "be wary", "become angry",
// "come to be", "keep feast", or is an adverb: "utterly consume them")
const NO_OBJECT_HEADS = [
  "be",
  "become",
  "come",
  "go",
  "grow",
  "get",
  "keep",
  "fall",
  "stay",
  "seem",
  "escape",
];
const takesObjectBefore = (head: string, tail: string): boolean =>
  PARTICLES.includes(tail) ||
  (tail !== "" &&
    !PREPOSITION_LAST.includes(tail.split(" ").slice(-1)[0] as string) &&
    !NO_OBJECT_HEADS.includes(head) &&
    !head.endsWith("ly"));

/** Verbs whose last word is a preposition taking the object: "step over it". */
// ponytail: a word list; extend it when a diff shows "watch her over"
const PREPOSITION_TAILS = [
  "step over",
  "watch over",
  "come over",
  "cross over",
  "go over",
  "stand over",
  "preside over",
  "lord over",
  "flow over",
  "gloat over",
  "laugh over",
  "yearn over",
  "muse over",
  "look over",
];

/**
 * `place-particles`: a verb whose English ends in a particle ("send out")
 * puts an object pronoun before it: "sent him out".
 */
function placeParticles(env: Env, span0: Unit[]): Unit[] {
  let span = span0;
  let i = 0;
  // (to the last unit: a verb ending its span drops a stranded preposition)
  while (i < span.length) {
    const x = span[i];
    // (past an unrendered ἄν: ἐξαπέστειλα ἄν σε "would have sent you out")
    const skip =
      lemmaIn(span[i + 1], "ἄν") && u(span[i + 1], "sense") === "unrendered" && i + 2 < span.length
        ? 1
        : 0;
    const nx = i + 1 + skip < span.length ? listRef(span, i + 1 + skip) : false;
    const base =
      is(x, "V") && !T(u(x, "let-rest")) && !T(u(x, "english")) && unitSense(env, x)
        ? verbBase(unitSense(env, x))
        : false;
    const tail =
      base !== false && !PREPOSITION_TAILS.includes(`${base[0]} ${base[1]}`) ? base[1] : false;
    if (
      tail !== false &&
      takesObjectBefore(base === false ? "" : base[0], tail) &&
      is(nx, "P", "F") &&
      // (not a pronoun with a supplied word of its own: "hold sway [over] them")
      (PARTICLES.includes(tail) || !T(u(nx, "before"))) &&
      caseOf(nx) === "A" &&
      u(nx, "role") !== "possessive" &&
      // (not an infinitive's subject moved before it: "drew near him to die")
      !T(u(nx, "inf-np")) &&
      u(nx, "role") !== "inf-subject"
    ) {
      // οὐ μὴ καθελῶ αὐτούς "will not take them down at all": "at all" goes
      // with the particle (not with "nor at all will")
      const atAll = (T(u(x, "at-all")) || T(u(x, "no-longer"))) && !T(u(x, "nor"));
      const piece: Unit = {
        "tail-piece": true,
        n: u(x, "n"),
        refs: [],
        idx: u(x, "idx"),
        text: atAll ? `${tail} at all` : tail,
        helper: "",
        post: "",
        cap: false,
      };
      span = [
        ...take(span, i),
        uPlus(x, { "no-tail": true, ...(atAll ? { "at-all-after": true } : {}) }),
        ...take(span.slice(i + 1), skip + 1),
        piece,
        ...span.slice(i + 2 + skip),
      ];
      i += 3 + skip;
    } else if (
      // ἐλεέω with no object: "I will not have mercy." (not "have mercy
      // on."): a gloss ending in a preposition drops it at the end of its
      // clause when nothing in the clause but its subject could be its object
      tail !== false &&
      tail !== "" &&
      !PARTICLES.includes(tail) &&
      // (only these, which do not stand without an object; "pass by", "go
      // through" do, and a passive keeps its own: "will be had mercy on")
      ["on", "at", "to", "of", "from", "with"].includes(tail.split(" ").slice(-1)[0] as string) &&
      !(
        tagField(tp(x), "voice") === "P" &&
        (!isActiveVoice(unitSense(env, x), tagField(tp(x), "tense")) || T(u(x, "true-passive")))
      ) &&
      // (at a sentence's end or before καί; not before a comma, past which
      // the object may come: εἰσάκουσον, δέσποτα, τῆς προσευχῆς)
      (isStrongStop(u(x, "post") as string) || (noPost(x) && is(span[i + 1], "CONJ"))) &&
      !span.some(
        (y) =>
          y !== x &&
          u(y, "cl") === u(x, "cl") &&
          isNominal(y) &&
          !isParticiple(y) &&
          caseOf(y) !== "N" &&
          caseOf(y) !== false
      )
    ) {
      span = lsc(span, i, uPlus(x, { "no-prep": true }));
      i++;
    } else i++;
  }
  return span;
}

/**
 * `who-object-after`: Τίς σε κατέστησεν; "Who installed you?": with the
 * nominative τίς as the subject, object pronouns between it and its verb go
 * after the verb.
 */
function whoObjectAfter(span: Unit[]): Unit[] {
  const t = indexWhere(
    span,
    (y) => lemmaIn(y, "τίς") && is(y, "I") && caseOf(y) === "N" && T(u(y, "in-question"))
  );
  if (t === false) return span;
  const rest = span.slice(t + 1);
  const k = indexWhere(
    rest,
    (y) => !(is(y, "P", "F") && caseOf(y) !== "N" && u(y, "role") !== "possessive")
  );
  const v = k !== false && k > 0 ? rest[k] : false;
  if (v && isFinite(v) && u(v, "cl") === u(span[t], "cl") && !T(u(v, "let-rest"))) {
    return [...take(span, t + 1), v, ...take(rest, k as number), ...rest.slice((k as number) + 1)];
  }
  return span;
}

const supplied = (text: string): Unit => ({
  "supplied-piece": true,
  text,
  refs: [],
  helper: "",
  post: "",
  cap: false,
});

/** σὺ τίς εἶ; "who are you?": a pronoun before a nominative τίς goes after its εἰμί. */
function whoAreYou(span: Unit[]): Unit[] {
  const t = indexWhere(
    span,
    (y) => lemmaIn(y, "τίς") && caseOf(y) === "N" && T(u(y, "in-question"))
  );
  if (t === false || t === 0 || t + 1 >= span.length) return span;
  const pr = span[t - 1];
  const x = span[t + 1];
  if (!(is(pr, "P") && caseOf(pr) === "N" && noPost(pr) && noPost(span[t]) && lemmaIn(x, "εἰμί")))
    return span;
  return [
    ...take(span, t - 1),
    uPlus(span[t], { cap: T(u(pr, "cap")) || T(u(span[t], "cap")), speech: T(u(pr, "speech")) }),
    x,
    uPlus(pr, { cap: false, speech: false }),
    ...span.slice(t + 2),
  ];
}

/**
 * `invert-questions`: in a question (Greek ;) an interrogative followed by
 * its verb inverts English-style: ποῦ εἶ "where are you".
 */
function invertQuestions(span0: Unit[]): Unit[] {
  const span = whoObjectAfter(whoAreYou(span0));
  const yn = indexWhere(span, (y) => T(u(y, "yn-q")));
  const q =
    yn !== false
      ? yn
      : span.some((y) => T(u(y, "in-question")))
        ? indexWhere(span, isInterrogative)
        : false;
  if (q === false) return span;
  const qcl = u(span[q], "cl");
  // (only a verb of the interrogative's own clause)
  const k = indexWhere(
    span.slice(q + 1),
    yn !== false ? (y) => T(u(y, "yn-question")) : (y) => isFinite(y) && u(y, "cl") === qcl
  );
  if (k === false) {
    // Τί τὸ ἐνύπνιον τοῦτο ...; "What [is] this dream": a verbless question
    if (
      yn === false &&
      lemmaIn(span[q], "τίς") &&
      q + 1 < span.length &&
      (() => {
        const y = span[q + 1];
        return (
          is(y, "T", "D", "N") && ["N", "A"].includes(caseOf(y) as string) && u(y, "cl") === qcl
        );
      })()
    ) {
      return [
        ...take(span, q + 1),
        supplied(numOf(span[q + 1]) === "P" ? "[are]" : "[is]"),
        ...span.slice(q + 1),
      ];
    }
    return span;
  }
  const vi = q + 1 + k;
  const x = span[vi];
  const between = take(span.slice(q + 1), k);
  if (T(u(x, "let-rest"))) return span;
  // Τί ἐγένετο "What came to be": τί/τίς is the subject of γίνομαι
  if (
    yn === false &&
    k === 0 &&
    lemmaIn(span[q], "τίς") &&
    !(q > 0 && is(span[q - 1], "PREP")) &&
    // (τί is often tagged accusative; γίνομαι takes no object)
    (caseOf(span[q]) === "N" || genOf(span[q]) === "N") &&
    lemmaIn(x, "γίνομαι") &&
    tagField(tp(x), "person") === "3"
  )
    return span;
  // (an unrendered ἄν between: πῶς ἂν κλέψαιμεν "how would we steal")
  if (between.every((y) => lemmaIn(y, "ἄν") && u(y, "sense") === "unrendered")) {
    return lsc(span, vi, uPlus(x, { question: true }));
  }
  // Τί τοῦτο ἐποίησας ἡμῖν; "What [is] this you did to us?"
  if (
    yn === false &&
    lemmaIn(span[q], "τίς") &&
    between.length > 0 &&
    is(between[0], "D") &&
    genOf(between[0]) === "N" &&
    // (also with its noun: Τί τὸ πρᾶγμα τοῦτο ἐποιήσατε "What [is] this matter you did")
    ((["1", "2"].includes(tagField(tp(x), "person") as string) &&
      between.every(
        (y) =>
          (is(y, "D", "T", "N") && agree(y, between[0])) ||
          // (Τί τὸ ῥῆμα τοῦτο ὑμεῖς ποιεῖτε "What [is] this utterance you make")
          (is(y, "P") && caseOf(y) === "N")
      )) ||
      (T(u(x, "subj-moved")) &&
        between.length > 1 &&
        !lemmaIn(x, "εἰμί") &&
        // (not one moved before its own noun: εἰς τί εὗρεν ἡμᾶς τὰ κακὰ ταῦτα)
        u(between[0], "role") !== "post-demonstrative"))
  ) {
    return [...take(span, q + 1), supplied("[is]"), ...span.slice(q + 1)];
  }
  if (
    yn !== false &&
    lemmaIn(x, "εἰμί") &&
    between.length > 0 &&
    is(between[0], "D") &&
    !T(u(between[0], "moved"))
  ) {
    // Οὐ τοῦτό ἐστιν τὸ ῥῆμα; "Is this not the utterance?": the auxiliary, the
    // demonstrative, "not", then a subject moved before the verb as predicate
    const marker: Unit = {
      "let-marker": true,
      "question-aux": true,
      refs: (u(x, "refs") as Ref[]).filter((r) => !isNegRef(r)),
      idx: u(between[0], "idx"),
      helper: "",
      post: "",
      cap: T(u(x, "cap")) || T(u(between[0], "cap")) || (q === yn && T(u(span[q], "cap"))),
      speech:
        T(u(x, "speech")) || T(u(between[0], "speech")) || (q === yn && T(u(span[q], "speech"))),
      greek: u(x, "greek") as string,
      verb: uPlus(x, { question: true }),
    };
    return [
      ...take(span, q),
      ...(q === yn ? [] : [span[q]]),
      marker,
      uPlus(between[0], { cap: false, speech: false }),
      uPlus(x, {
        question: true,
        "let-rest": true,
        "question-rest": true,
        cap: false,
        speech: false,
      }),
      ...between.slice(1),
      ...span.slice(vi + 1),
    ];
  }
  if (
    between.every(
      (y) =>
        // (a neuter before a first or second person verb is its object:
        // Οὐ ταῦτα ἤκουσα "Did I not hear these")
        (isNom(y, false) &&
          !(
            yn !== false &&
            genOf(y) === "N" &&
            ["1", "2"].includes(tagField(tp(x), "person") as string)
          )) ||
        // (a neuter subject of a yes/no question with a passive or εἰμί:
        // οὐκ ἰδοὺ ταῦτα γέγραπται;)
        (yn !== false &&
          genOf(y) === "N" &&
          is(y, "D", "T", "N", "A") &&
          tagField(tp(x), "person") === "3" &&
          (tagField(tp(x), "voice") === "P" || lemmaIn(x, "εἰμί", "γίνομαι"))) ||
        ["possessive", "attributive", "absorbed"].includes(u(y, "role") as string) ||
        T(u(y, "phrase")) ||
        (caseOf(y) === "G" && is(y, "N", "T"))
    ) ||
    // τί ἡ ἠγαπημένη ἐν τῷ οἴκῳ μου ἐποίησεν; a subject with its phrase
    (yn === false &&
      isNom(between[0], false) &&
      is(between[0], "T", "N") &&
      between.every(
        (y) =>
          u(y, "cl") === u(x, "cl") &&
          !isFinite(y) &&
          !isParticiple(y) &&
          !lemmaIn(y, ...CLAUSE_OPENERS)
      )) ||
    // the whole subject phrase find-subjects moved there (not past a subordinator)
    (T(u(x, "subj-moved")) &&
      between.every((y) => u(y, "cl") === u(x, "cl") && !lemmaIn(y, ...CLAUSE_OPENERS)) &&
      !between.some(isFinite))
  ) {
    // The auxiliary goes before the subject, the rest after it.
    // (a negation stays with the rest: "Did" | "your fathers" | "not make")
    const marker: Unit = {
      "let-marker": true,
      "question-aux": true,
      refs: (u(x, "refs") as Ref[]).filter((r) => !isNegRef(r)),
      idx: u(x, "idx"),
      helper: "",
      post: "",
      cap: false,
      greek: u(x, "greek") as string,
      verb: uPlus(x, { question: true }),
    };
    return [
      ...take(span, q + 1),
      marker,
      ...between,
      uPlus(x, { question: true, "let-rest": true, "question-rest": true }),
      ...span.slice(vi + 1),
    ];
  }
  if (
    // Ἵνα τί οὕτως ποιεῖς; "Why do you do so?": adverbs between go after the verb
    yn === false &&
    between.every(
      (y) =>
        is(y, "ADV") &&
        !isInterrogative(y) &&
        noPost(y) &&
        !isNegRef(listRef(u(y, "refs") as Ref[], 0))
    )
  ) {
    const marker: Unit = {
      "let-marker": true,
      "question-aux": true,
      refs: (u(x, "refs") as Ref[]).filter((r) => !isNegRef(r)),
      idx: u(x, "idx"),
      helper: "",
      post: "",
      cap: false,
      greek: u(x, "greek") as string,
      verb: uPlus(x, { question: true }),
    };
    // (past the verb's object pronouns: "Why did you cheat me so")
    let e = vi + 1;
    // (and a verb particle placed after them: "bring me in so")
    while (
      e < span.length &&
      ((is(span[e], "P") && ["A", "D"].includes(caseOf(span[e]) as string)) ||
        T(u(span[e], "tail-piece")))
    )
      e++;
    return [
      ...take(span, q + 1),
      marker,
      uPlus(x, { question: true, "let-rest": true, "question-rest": true }),
      ...span.slice(vi + 1, e),
      ...between,
      ...span.slice(e),
    ];
  }
  // a yes/no question past a phrase, a participle or a clause: the verb asks
  // in its place (οὐκ ἐν τούτοις μοιχεύουσιν; "in these do they not commit
  // adultery?")
  if (yn !== false && between.length > 0 && !T(u(x, "subj-moved")))
    return lsc(span, vi, uPlus(x, { question: true }));
  return span;
}

/** `gender-pronoun` */
function genderPronoun(y: U): string {
  if (numOf(y) === "P") return "they";
  const g = genOf(y);
  return g === "F" ? "she" : g === "N" ? "it" : "he";
}

/**
 * `predicate-person?`: the word at K is an anarthrous nominative common noun
 * naming a person: with εἰμί or γίνομαι, the predicate.
 */
function isPredicatePerson(env: Env, span: Unit[], k: number): boolean {
  const y = listRef(span, k);
  const p = k > 0 ? span[k - 1] : false;
  return (
    is(y, "N") &&
    caseOf(y) === "N" &&
    !T(u(y, "phrase")) &&
    !isNameLike(env, y) &&
    isPersonNoun(env, y) &&
    !(p && is(p, "T") && agree(p, y)) &&
    u(y, "role") !== "absorbed"
  );
}

/** ὅτι θεός ἐστιν "that he/she/it is God": an anarthrous θεός right before εἰμί (round 7). */
function isPredicateGod(span: Unit[], k: number): boolean {
  const y = listRef(span, k);
  const p = k > 0 ? span[k - 1] : false;
  return (
    lemmaIn(y, "θεός") &&
    caseOf(y) === "N" &&
    !T(u(y, "phrase")) &&
    !(p && is(p, "T") && agree(p, y)) &&
    lemmaIn(span[k + 1], "εἰμί")
  );
}

/**
 * `plural-agreement`: VERB, a third singular, with agree-number P when the
 * nouns of its subject WORDS are neuter plural.
 */
function pluralAgreement(verb: Unit, words: U[]): Unit {
  // (also an article's adjective or participle with no noun: τὰ χειροποίητα,
  // τὰ ἐκπορευόμενα)
  const nouns = words.filter(
    (y, k) =>
      // (a neuter plural relative: τοῖς δαιμονίοις ἃ οὐκ ἔστιν "which are not")
      (is(y, "N", "D", "R") ||
        ((is(y, "A") || isParticiple(y)) &&
          k > 0 &&
          is(words[k - 1], "T") &&
          !words.slice(k + 1).some((z) => is(z, "N")))) &&
      ["N", "A"].includes(caseOf(y) as string) &&
      u(y, "role") !== "possessive"
  );
  const p = tagField(tp(verb), "person");
  return numOf(verb) === "S" &&
    (p === "3" || p === false) &&
    nouns.length > 0 &&
    nouns.every(isNeuterPlural)
    ? uPlus(verb, { "agree-number": "P" })
    : verb;
}

/**
 * The word before K's phrase, in its clause, is an active participle (not
 * an accusative one) or an infinitive that takes the phrase as its object.
 */
function governedBy(span: Unit[], k: number): boolean {
  const p = phraseBefore(span, k);
  return (
    !!p &&
    u(p, "cl") === u(span[k], "cl") &&
    (isInfinitive(p) || (isParticiple(p) && tagField(tp(p), "voice") !== "P" && caseOf(p) !== "A"))
  );
}

/**
 * `nominative-run`: start of the run of subject words that ends right
 * before index I (I when there is none): nominatives with their genitives.
 */
function nominativeRun(
  span: Unit[],
  i: number,
  clauseStart: number,
  definite0: boolean,
  relativeOk = false,
  members = false
): number {
  const prevOf = (k: number): U => (k > 0 ? span[k - 1] : false);
  const nomAt = (k: number): boolean =>
    k >= clauseStart && isNom(listRef(span, k), false, prevOf(k));
  const at2 = (k: number): U => (k >= clauseStart && k < span.length ? span[k] : false);
  let k = i - 1;
  let start = i;
  let found = false;
  let definite = definite0;
  for (;;) {
    if (
      k >= clauseStart &&
      (() => {
        const y = listRef(span, k);
        return (
          (isNom(y, definite, prevOf(k)) &&
            !is(phraseBefore(span, k), "PREP") &&
            // (a neuter accusative after a participle is its object:
            // καταλείπων τὰ ἱμάτια αὐτοῦ ἔφυγεν)
            !(caseOf(y) !== "N" && governedBy(span, k)) &&
            // (μηδὲ ὕδωρ πιέτωσαν: a singular neuter accusative is no plural
            // verb's subject, round 5b R5.5)
            !(
              caseOf(y) === "A" &&
              genOf(y) === "N" &&
              numOf(y) === "S" &&
              tagField(tp(span[i]), "number") === "P" &&
              // (not a member, θάνατος καὶ αἷμα, nor in a comparison, ὡς ἔλαιον)
              !span.slice(Math.max(0, k - 3), k).some((z) => lemmaIn(z, "καί", "πᾶς")) &&
              !lemmaIn(prevOf(k), ...COMPARISONS) &&
              !lemmaIn(prevOf(k - 1), ...COMPARISONS) &&
              !lemmaIn(listRef(span, k + 1), "καί")
            ) &&
            (definite || !is(y, "R", "P", "K") || (relativeOk && is(y, "R")))) ||
          ["possessive", "post-demonstrative", "attributive"].includes(u(y, "role") as string) ||
          (members &&
            found &&
            is(y, "A") &&
            caseOf(y) === "N" &&
            lemmaIn(listRef(span, k + 1), "καί")) ||
          // (σου οἱ ὀφθαλμοί: the article a moved possessive absorbed)
          (found && u(y, "role") === "absorbed") ||
          (caseOf(y) === "G" && is(y, "N", "T", "A")) ||
          // οἱ ἱερεῖς καὶ ὁ λαός: members joined by καί
          // (a "let" goes before all the members: MEMBERS)
          (found &&
            (definite || members) &&
            lemmaIn(y, "καί") &&
            (nomAt(k - 1) ||
              // (ζυγὸς δίκαιος καὶ μέτρον δίκαιον: a member ending in its adjective)
              (members && is(at2(k - 1), "A") && caseOf(at2(k - 1)) === "N")))
        );
      })()
    ) {
      const y = span[k];
      // (πτωχὸς καὶ πένης: an adjective member before καί, with MEMBERS)
      const nom: boolean =
        isNom(y, definite, prevOf(k)) ||
        (members &&
          found &&
          is(y, "A") &&
          caseOf(y) === "N" &&
          lemmaIn(listRef(span, k + 1), "καί"));
      // (a possessive moved before the subject starts it: μου ὁ θεός)
      start =
        nom || (found && u(y, "role") === "possessive" && T(u(y, "moved")) && k < start)
          ? k
          : start;
      const wasFound = found;
      found = found || nom;
      definite = definite && !(wasFound && lemmaIn(y, "καί"));
      k--;
    } else {
      // (genitives and possessives alone are no subject)
      return found ? start : i;
    }
  }
}

/**
 * `find-subjects`: move a whole subject phrase that follows its finite verb
 * in the same clause to stand before the verb; give a verb with no subject
 * in its clause the pronoun of its ending; mark third person imperatives for
 * "let". Where the subject cannot be told apart, leave the Greek order and
 * mark the verb subject-unsure.
 */
function findSubjects(env: Env, span0: Unit[]): Unit[] {
  let span = span0;
  let i = 0;
  while (i < span.length) {
    const x0 = span[i];
    if (!isFinite(x0) || T(u(x0, "subj-done"))) {
      i++;
      continue;
    }
    const orig = span;
    const cl = u(x0, "cl");
    const n = orig.length;
    const at = (k: number): U => (k >= 0 && k < n ? orig[k] : false);
    const inCl = (y: U): boolean => !!y && u(y, "cl") === cl;
    const person = tagField(tp(x0), "person");
    const number = tagField(tp(x0), "number");
    // (υἱέ, μή σε πλανήσωσιν ἄνδρες: a third person subjunctive command)
    const imper = mood(x0) === "M" || T(u(x0, "let-prohibit"));
    const copula = lemmaIn(x0, "εἰμί", "γίνομαι");
    // The clause runs back to its opening word (inclusive: ὃ ἦν), a
    // conjunction or another finite verb (exclusive).
    const clauseStart = (() => {
      for (let k = i - 1; ; k--) {
        const y = at(k);
        if (!inCl(y)) return k + 1;
        if (is(y, "R")) return k;
        // οἱ δὲ ἱερεῖς καὶ ὁ λαός μὴ βιαζέσθωσαν: καί between two nominatives
        // (also δίκαιος ἀνὴρ καὶ ἄμεμπτος: an adjective of the case after it)
        if (
          lemmaIn(y, "καί") &&
          isNom(at(k - 1), false, at(k - 2)) &&
          // (an imperative's neuter members too: τὰ παιδία ὑμῶν καὶ τὰ κτήνη ὑμῶν)
          (isNom(at(k + 1), !imper, y) ||
            // (καὶ ὑμῶν τὰ κτήνη: a member with its moved possessive)
            (movedPossessive(at(k + 1)) && isNom(npNoun(orig, k + 1), !imper)) ||
            (is(at(k + 1), "A") &&
              caseOf(at(k + 1)) === "N" &&
              caseOf(at(k - 1)) === "N" &&
              numOf(at(k - 1)) === numOf(at(k + 1))))
        )
          continue;
        // (πτωχὸς καὶ πένης εἰμί: a copula's predicate members, round 7)
        if (
          lemmaIn(y, "καί") &&
          copula &&
          is(at(k - 1), "A") &&
          caseOf(at(k - 1)) === "N" &&
          caseOf(at(k + 1)) === "N" &&
          numOf(at(k - 1)) === numOf(at(k + 1))
        )
          continue;
        // (ἐντείνοντες καὶ βάλλοντες: two participles of one case)
        if (
          lemmaIn(y, "καί") &&
          isParticiple(at(k - 1)) &&
          isParticiple(at(k + 1)) &&
          caseOf(at(k - 1)) === caseOf(at(k + 1))
        )
          continue;
        if (is(y, "CONJ") || isFinite(y)) return k + 1;
      }
    })();
    let clauseEnd = i + 1;
    while (inCl(at(clauseEnd))) clauseEnd++;
    // the clause's first word past a conditional opener (εἰ τεῖχός ἐστιν)
    const c0 =
      clauseStart < i && lemmaIn(at(clauseStart), "εἰ", "ἐάν") ? clauseStart + 1 : clauseStart;
    const before = take(orig.slice(clauseStart), i - clauseStart);
    const after = take(orig.slice(i + 1), clauseEnd - i - 1);
    const beforeNoms = range(i - clauseStart, clauseStart).filter(
      (k) =>
        isNom(at(k), true, at(k - 1)) &&
        // (καὶ ἐγὼ ... οὐ στήσεται ἐν ἐμοὶ ἰσχύς: a first or second person
        // pronoun is no third person verb's subject, round 5b R5.3)
        !(
          (person === false || person === "3") &&
          is(at(k), "P") &&
          ["1", "2"].includes(tagField(tp(at(k) as Unit), "person") as string) &&
          // (ἐγὼ ἀνήγαγον: an aorist read as third plural is still the first singular's)
          tagField(tp(at(k) as Unit), "number") === (number === false ? "S" : number) &&
          // (with its own subject after it; not ὡς σὺ οὐ γέγονεν)
          take(orig.slice(i + 1), clauseEnd - i - 1).some((y) => isNom(y, true))
        ) &&
        // (not a preposition's object: μετὰ δὲ ταῦτα ἐξελεύσονται)
        !is(phraseBefore(orig, k), "PREP") &&
        // καὶ Λὼτ τὸν ἀδελφὸν αὐτοῦ ἀπέστρεψεν: a name with an oblique apposition
        !(
          isCaselessName(at(k)) &&
          (() => {
            const noun = npNoun(orig, k + 1);
            return (
              noun &&
              is(noun, "N") &&
              ["A", "D"].includes(caseOf(noun) as string) &&
              isPersonNoun(env, noun) &&
              !isNameLike(env, noun) &&
              is(at(k + 1), "T", "P")
            );
          })()
        )
    );
    const spanBefore = take(orig, i);
    let x = uPlus(x0, {
      "subj-done": true,
      may:
        mood(x0) === "S" &&
        (spanBefore.some((y) => lemmaIn(y, "ἵνα", "ὅπως")) || T(u(x0, "may-cont"))),
      // an optative of wish in a main clause: "may God give"
      wish:
        mood(x0) === "O" &&
        !T(u(x0, "would")) &&
        !spanBefore.some((y) => lemmaIn(y, ...SUBORDINATORS.filter((s) => s !== "μή"))) &&
        // (τίς δῴη "who may give"; nor past ὡσεί)
        !spanBefore.some(
          (y) => (lemmaIn(y, "τίς") && is(y, "I")) || lemmaIn(y, "ὡσεί", "ὡς", "ὥσπερ")
        ),
    });
    const wish = T(u(x, "wish"));
    const dativePossessor = (): boolean =>
      // καὶ τῷ Σὴθ ἐγένετο υἱός: a bare dative (it has "to")
      [...before, ...after].some((y) => caseOf(y) === "D" && str(u(y, "helper")) !== "");
    const genderCue = (): string | F => {
      // συλλαβοῦσα ἔτεκεν "she bore", ἦν οἰκοδομῶν "he was building"
      const afterRun: Unit[] = [];
      for (const y of after) {
        // (not past a comparison: ἥξει ὡς ὑετὸς ἡμῖν "he/she/it will come as rain")
        if (isFinite(y) || lemmaIn(y, "καί", ...COMPARISONS)) break;
        afterRun.push(y);
      }
      // (back past a postpositive or a καί inside the clause and its stretch: γνοὺς δὲ ...
      // παρέδωκεν, μηρυομένη ἔρια καὶ λίνον ἐποίησεν; not past another verb)
      const beforeRun: Unit[] = [];
      for (let k = i - 1; inCl(at(k)) && !isFinite(at(k)) && noPost(at(k)); k--) {
        // (a καί only between two oblique words; ἡ κεφαλὴ αὐτοῦ ἀκάλυπτος καί
        // ... περιβαλέσθω is another subject's)
        if (
          lemmaIn(at(k), "καί") &&
          k < clauseStart &&
          [at(k - 1), at(k + 1)].some((y) => !y || caseOf(y) === "N" || !isNominal(y))
        )
          break;
        beforeRun.push(at(k) as Unit);
      }
      const w = [...beforeRun, ...afterRun].find(
        (y) =>
          (isParticiple(y) || is(y, "A", "P", "D")) &&
          u(y, "role") !== "possessive" &&
          !T(u(y, "gabs-subj")) &&
          !T(u(y, "gabs")) &&
          caseOf(y) === "N" &&
          numOf(y) === "S" &&
          genOf(y) !== false
      );
      if (w) return genderPronoun(w);
      // (a participle in a stretch before, past a comma: mark-gender-across)
      const across = u(x0, "gender-across");
      if (typeof across === "string") return across === "F" ? "she" : across === "N" ? "it" : "he";
      if (copula && !dativePossessor()) {
        const k = [...range(i - clauseStart, clauseStart), ...range(after.length, i + 1)].find(
          (k) =>
            isPredicatePerson(env, orig, k) && numOf(at(k)) === (number === false ? "S" : number)
        );
        if (k !== undefined) return genderPronoun(at(k));
      }
      return false;
    };
    if (typeof u(x, "subject") === "string") {
      // A word override's (subject ...) always wins.
      const p = i > 0 ? orig[i - 1] : false;
      if (
        copula &&
        u(x, "subject") !== "" &&
        p &&
        i - 1 === clauseStart &&
        is(p, "N") &&
        caseOf(p) === "N" &&
        noPost(p) &&
        !T(u(p, "phrase")) &&
        !(i > 1 && is(orig[i - 2], "T") && agree(orig[i - 2], p))
      ) {
        // λέων ἐγένετο with the override's "he/she/it": the noun is the
        // predicate, "he/she/it came to be lion" (round 7, R7.5)
        span = [
          ...take(orig, i - 1),
          uPlus(x, { subj: u(x, "subject"), speech: T(u(p, "speech")), cap: T(u(p, "cap")) }),
          uPlus(p, { speech: false, cap: false }),
          ...orig.slice(i + 1),
        ];
      } else span = lsc(orig, i, uPlus(x, { subj: u(x, "subject") }));
      i++;
    } else if (person === "1" || person === "2") {
      // An explicit ἐγώ / σύ in the clause, or a nominative relative before
      // the verb, is the subject; after the verb it moves before it with its phrase.
      const own = (y: Unit): boolean =>
        is(y, "P") &&
        caseOf(y) === "N" &&
        (tagField(tp(y), "person") === person ||
          // αὐτοὶ ἑωράκατε: the intensive "you yourselves"
          (T(u(y, "intensive-subject")) && u(y, "intensive-person") === person));
      const explicitBefore =
        before.some(own) || before.some((y) => is(y, "R") && caseOf(y) === "N");
      // (an imperative keeps it after: Πίε σύ; nor after an interrogative)
      // (not inside a comparison: γένησθε ὡς ἡμεῖς καὶ ὑμεῖς)
      const cmpAt = after.findIndex((y) => T(u(y, "comparison")));
      let pk: number | F =
        !explicitBefore && !imper && !before.some((y) => is(y, "I"))
          ? indexWhere(cmpAt < 0 ? after : take(after, cmpAt), own)
          : false;
      pk = pk !== false ? i + 1 + pk : false;
      // ἐπακούσομαι ὁ θεὸς Ἰσραήλ: an articular nominative right after a
      // first person verb is the subject's apposition, not its object; it
      // goes before the verb like a stated subject (round 5b, R5.7)
      if (
        pk === false &&
        person === "1" &&
        !imper &&
        inCl(at(i + 1)) &&
        is(at(i + 1), "T") &&
        caseOf(at(i + 1)) === "N" &&
        ["M", "F"].includes(genOf(at(i + 1)) as string) &&
        is(at(i + 2), "N") &&
        caseOf(at(i + 2)) === "N" &&
        !explicitBefore
      )
        pk = i + 1;
      // (with εἰμί the nominative after the subject is the predicate)
      const np = pk !== false ? scanNp(orig, pk, true, { cl, env, copula }) : false;
      // καὶ ἡμεῖς καὶ σύ: the first καί, "both", goes with it
      const both =
        pk !== false &&
        Array.isArray(np) &&
        np[1] &&
        pk > i + 1 &&
        lemmaIn(at(pk - 1), "καί") &&
        inCl(at(pk - 1)) &&
        !T(u(at(pk - 1), "sense")) &&
        !!senseOf(env, "καί", "both");
      let sp = both
        ? lsc(orig, (pk as number) - 1, setSense(at((pk as number) - 1) as Unit, "both"))
        : orig;
      if (both) pk = (pk as number) - 1;
      const end: number | F = Array.isArray(np) ? np[0] : pk !== false ? pk + 1 : false;
      // ἀδελφὴ αὐτοῦ εἰμι: a nominative before a first/second person εἰμί
      // is its predicate and goes after it
      const runStart =
        copula &&
        !explicitBefore &&
        beforeNoms.length > 0 &&
        !before.some((y) => is(y, "I")) &&
        (() => {
          // (πτωχὸς καὶ πένης εἰμὶ ἐγώ "I am poor and needy": members too)
          let r = nominativeRun(sp, i, clauseStart, true, false, true);
          for (;;) {
            const y = at(r - 1);
            if (
              r > clauseStart &&
              y &&
              T(u(y, "moved")) &&
              ["possessive", "post-demonstrative"].includes(u(y, "role") as string)
            ) {
              r--;
            } else break;
          }
          return r <= Math.min(...beforeNoms) && r < i ? r : false;
        })();
      // ὑμεῖς δὲ ἱερεῖς Κυρίου κληθήσεσθε "but you will be called priests of
      // [the] lord": after a passive of naming, the nominatives between the
      // stated subject and the verb are the name given (round 5b, R5.7)
      const namedStart = (() => {
        if (
          runStart !== false ||
          !explicitBefore ||
          tagField(tp(x), "voice") !== "P" ||
          !lemmaIn(x, "καλέω", "ὀνομάζω", "ἐπονομάζω", "ἐπικαλέω")
        )
          return false;
        const p = range(i - clauseStart, clauseStart)
          .filter((k) => own(at(k) as Unit))
          .pop();
        if (p === undefined) return false;
        let q = p + 1;
        while (q < i && lemmaIn(at(q), ...POSTPOSITIVE)) q++;
        return q < i && isNom(at(q), true, at(q - 1)) && !is(at(q), "P") ? q : false;
      })();
      const i0 = runStart !== false ? runStart : namedStart !== false ? namedStart : i;
      if (namedStart !== false) {
        sp = move(sp, i, namedStart);
        x = listRef(sp, i0);
      } else if (runStart !== false) {
        const firstWord = at(runStart) as Unit;
        const s1 = T(u(firstWord, "speech"));
        sp = lsc(
          sp,
          runStart,
          uPlus(firstWord, { speech: false, cap: !s1 && T(u(firstWord, "cap")) })
        );
        sp = lsc(sp, i, uPlus(x, { speech: s1 || T(u(x, "speech")), cap: s1 || T(u(x, "cap")) }));
        sp = move(sp, i, runStart);
        x = listRef(sp, i0);
      }
      if (pk !== false) sp = moveRange(sp, pk, end as number, i0);
      const vi = pk !== false ? i0 + ((end as number) - pk) : i0;
      const spBefore = take(sp, i);
      span = lsc(
        sp,
        vi,
        uPlus(x, {
          subj:
            explicitBefore ||
            (cmpAt < 0 ? after : take(after, cmpAt)).some(own) ||
            imper ||
            T(u(x, "prohibit"))
              ? false
              : personalSubject(person, number),
          hortatory:
            mood(x) === "S" &&
            person === "1" &&
            number === "P" &&
            !T(u(x, "yn-question")) &&
            // (οὐ μὴ ἀποστραφῶμεν "we will not turn back at all")
            !T(u(x, "at-all")) &&
            !T(u(x, "no-longer")) &&
            !T(u(x, "nor")) &&
            // (within its own speech: οἵτινες εἶπαν Κληρονομήσωμεν "who
            // said, Let us inherit")
            !(
              T(u(x, "speech"))
                ? []
                : spBefore.slice(spBefore.reduce((a, y, j) => (T(u(y, "speech")) ? j : a), 0))
            ).some((y) => lemmaIn(y, ...SUBORDINATORS)) &&
            // (τί ποιήσωμεν; "what shall we make?"; οὐκ οἴδαμεν τί
            // λατρεύσωμεν "what we may serve": deliberative)
            !spBefore.some((y) => isInterrogative(y) && u(y, "cl") === u(x, "cl")),
          may:
            mood(x) === "S" &&
            (spBefore.some((y) => lemmaIn(y, "ἵνα", "ὅπως")) ||
              T(u(x, "may-cont")) ||
              (!T(u(x, "in-question")) &&
                spBefore.some((y) => isInterrogative(y) && u(y, "cl") === u(x, "cl")))),
          // (ἢ τί λαλήσωμεν; "or what shall we speak?": a deliberative
          // subjunctive past the span's first question)
          ...(mood(x) === "S" &&
          T(u(x, "in-question")) &&
          spBefore.some((y) => isInterrogative(y) && u(y, "cl") === u(x, "cl"))
            ? { question: true }
            : {}),
        })
      );
      i = vi + 1;
    } else if (
      beforeNoms.length > 0 &&
      copula &&
      !T(u(x, "neg")) &&
      !dativePossessor() &&
      beforeNoms.every(
        (k) =>
          (isPredicatePerson(env, orig, k) || isPredicateGod(orig, k)) &&
          // (Κύριος ἔσται ἐπ’ αὐτούς "[the] lord will be upon them": the divine
          // name is the subject, round 7 R7.3)
          !lemmaIn(at(k), "κύριος") &&
          // (a plural with a plural verb, alone and not a people's name: ὅτι
          // τέκτονες ἦσαν "that they were artisans", round 7 R7.3)
          numOf(at(k)) === (number === "P" ? "P" : "S") &&
          (numOf(at(k)) === "S" || (beforeNoms.length === 1 && !isGentilic(env, at(k))))
      ) &&
      // right before the verb, and no subject after it (Γυνὴ αὐτοῦ ἐστιν αὕτη)
      Math.min(...beforeNoms) >= nominativeRun(orig, i, clauseStart, true) &&
      !after.some((y) => isNom(y, true))
    ) {
      // ὅτι προφήτης ἐστίν: an anarthrous person noun before εἰμί is the
      // predicate; its gender is the subject's, and it goes after the verb.
      let runStart = nominativeRun(orig, i, clauseStart, true);
      for (;;) {
        // with its possessive moved before it (σου γυνή)
        const y = at(runStart - 1);
        if (
          runStart > clauseStart &&
          (T(u(y, "moved")) || u(y, "role") === "absorbed") &&
          ["possessive", "absorbed", "post-demonstrative"].includes(u(y, "role") as string)
        ) {
          runStart--;
        } else break;
      }
      x = uPlus(x, { subj: genderPronoun(at(beforeNoms[0])) });
      // (past a negation: ὅτι οὐ θεοί εἰσιν "that they are not gods")
      if (runStart - 1 >= clauseStart && lemmaIn(at(runStart - 1), "οὐ", "οὐχί", "μή")) runStart--;
      const firstWord = at(runStart) as Unit;
      let sp = orig;
      // the run's speech capital passes to the verb
      if (T(u(firstWord, "speech"))) {
        x = uPlus(x, { speech: true, cap: true });
        sp = lsc(sp, runStart, uPlus(firstWord, { speech: false, cap: false }));
      }
      span = move(lsc(sp, i, x), i, runStart);
      i++;
    } else if (
      // θυσία ἐστίν "he/she/it is sacrifice": an anarthrous common noun
      // opening its clause right before a present or future εἰμί, with
      // nothing after but datives and genitives, is the predicate
      lemmaIn(x, "εἰμί") &&
      !T(u(x, "neg")) &&
      !imper &&
      (person === false ? "3" : person) === "3" &&
      ["P", "F"].includes(tagField(tp(x), "tense") as string) &&
      // (past εἰ: εἰ τεῖχός ἐστιν "if he/she/it is wall", round 7)
      c0 < i &&
      (() => {
        const y = at(c0);
        return (
          is(y, "N") &&
          !T(u(y, "phrase")) &&
          !isNameLike(env, y) &&
          !isPersonNoun(env, y) &&
          (caseOf(y) === "N" || (genOf(y) === "N" && caseOf(y) === "A"))
        );
      })() &&
      range(i - c0 - 1, c0 + 1).every((k) => {
        const y = at(k);
        return (
          (caseOf(y) === "G" && (isNominal(y) || T(u(y, "phrase")))) ||
          u(y, "role") === "possessive" ||
          lemmaIn(y, ...POSTPOSITIVE) ||
          // (οἶκος παραπικραίνων ἐστίν "he/she/it is house exasperating": its
          // agreeing participle or adjective right after it, round 7 R7.2)
          (k === c0 + 1 && (is(y, "A") || isParticiple(y)) && agree(y, at(c0)) && !isNumeral(y))
        );
      }) &&
      !after.some((y) => isNom(y, true)) &&
      // (a future only with nothing after)
      after.every(
        (y) =>
          (["D", "G"].includes(caseOf(y) as string) &&
            (isNominal(y) || T(u(y, "phrase"))) &&
            tagField(tp(x), "tense") === "P") ||
          lemmaIn(y, ...POSTPOSITIVE)
      )
    ) {
      const y = at(c0) as Unit;
      let sp = lsc(
        orig,
        i,
        uPlus(x, {
          subj: number === "P" ? "they" : "he/she/it",
          cap: T(u(y, "cap")) || T(u(x, "cap")),
          speech: T(u(y, "speech")) || T(u(x, "speech")),
        })
      );
      sp = lsc(sp, c0, uPlus(y, { cap: false, speech: false }));
      span = move(sp, i, c0);
      i++;
    } else if (
      beforeNoms.length > 0 &&
      copula &&
      !imper &&
      !wish &&
      (person === false || person === "3") &&
      predicateBefore(env, orig, i, clauseStart, beforeNoms) !== false
    ) {
      // ἰδὲ τοῦτο καινόν ἐστιν "See this is new", ἡ τράπεζα Κυρίου
      // ἐξουδενωμένη ἐστίν "the table of [the] lord is polluted": with the
      // subject before it, a predicate right before the copula goes after
      // it (round 7, R7.3)
      const s0 = predicateBefore(env, orig, i, clauseStart, beforeNoms) as number;
      x = pluralAgreement(x, range(s0 - clauseStart, clauseStart).map(at));
      // (αἱ ἑπτὰ βόες ... ἑπτὰ ἔτη ἐστίν: a plural subject takes "are")
      if (
        numOf(x) === "S" &&
        beforeNoms.some((k) => k < s0 && is(at(k), "N") && numOf(at(k)) === "P")
      )
        x = uPlus(x, { "agree-number": "P" });
      // (a negation before the predicate joins the verb: "are not sons")
      if (lemmaIn(orig[s0], "οὐ") && !T(u(x, "neg"))) {
        x = uPlus(mergeRefs(orig[s0], x), { neg: true });
        span = [...take(orig, s0), x, ...orig.slice(s0 + 1, i), ...orig.slice(i + 1)];
      } else {
        span = [...take(orig, s0), x, ...orig.slice(s0, i), ...orig.slice(i + 1)];
        i++;
      }
    } else if (beforeNoms.length > 0) {
      // Subject already before the verb; a third person imperative's "let"
      // goes before the nominative run touching the verb.
      let runStart = nominativeRun(orig, i, clauseStart, true, false, imper || wish);
      // with words between the subject and the verb, "let" goes before the subject
      if (imper && runStart === i) runStart = Math.min(...beforeNoms);
      // (past its moved possessive: "let your eyes", not "Your let eyes")
      while (runStart > clauseStart && movedPossessive(at(runStart - 1))) runStart--;
      x = pluralAgreement(x, beforeNoms.map(at));
      if ((imper || wish) && runStart < i) {
        span = insertLet(orig, i, runStart, x);
        i += 2;
      } else {
        span = lsc(orig, i, x);
        i++;
      }
    } else {
      [span, i] = subjectAfter(env, orig, i, x, {
        at,
        inCl,
        cl,
        person,
        number,
        imper,
        copula,
        clauseStart,
        clauseEnd,
        before,
        after,
        wish,
        dativePossessor,
        genderCue,
      });
    }
  }
  return span;
}

/**
 * The start of a predicate right before the copula at I, with its subject
 * before it in the clause: an anarthrous nominative adjective, participle
 * or common noun (with a numeral or adjective before a noun, and its
 * genitives after it), not after an anarthrous noun it agrees with (οἶκος
 * παραπικραίνων: one phrase). False when there is none.
 */
function predicateBefore(
  env: Env,
  span: Unit[],
  i: number,
  clauseStart: number,
  beforeNoms: number[]
): number | F {
  const at = (k: number): U => (k >= clauseStart && k < span.length ? span[k] : false);
  // (not with a predicate after the copula: ἱμάτιον ἐν αἵματι πεφυρμένον οὐκ
  // ἔσται καθαρόν)
  const nx = at(i + 1);
  if (
    nx &&
    u(nx, "cl") === u(span[i], "cl") &&
    ((is(nx, "A", "N") &&
      (caseOf(nx) === "N" ||
        (caseOf(nx) === "A" && genOf(nx) === "N" && !T(u(nx, "case-fixed"))))) ||
      // (an adjective the readings left accusative: οὐκ ἔσται καθαρόν A-ASM)
      (is(nx, "A") && caseOf(nx) === "A" && !T(u(nx, "case-fixed")))) &&
    !isNumeral(nx)
  )
    return false;
  let k = i - 1;
  while (
    k > clauseStart &&
    ((caseOf(at(k)) === "G" && is(at(k), "N", "T", "A")) ||
      (u(at(k), "role") === "possessive" && !T(u(at(k), "moved"))))
  )
    k--;
  const h = at(k);
  if (!(
    h &&
    (caseOf(h) === "N" || (caseOf(h) === "A" && genOf(h) === "N" && !T(u(h, "case-fixed")))) &&
    noPost(h) &&
    (is(h, "A", "N") || isParticiple(h)) &&
    !T(u(h, "phrase")) &&
    !isNameLike(env, h) &&
    !lemmaIn(h, ...NOT_PREDICATE) &&
    !T(u(h, "moved")) &&
    !T(u(h, "speech")) &&
    !(is(at(k - 1), "T") && agree(at(k - 1), h))
  ))
    return false;
  // (not a preposition's object: Ἰδουμαία εἰς πεδίον ἀφανισμοῦ ἔσται)
  if (is(phraseBefore(span, k), "PREP")) return false;
  // its own words before it: an agreeing adjective, numeral or πᾶς (πᾶς οἶκος
  // Ἰσραήλ), an anarthrous noun before a participle or adjective (πῦρ
  // καταναλίσκον), members joined by καί (ματαιότης καὶ περισπασμὸς πονηρός)
  let s0 = k;
  for (;;) {
    const w = at(s0 - 1);
    // (its moved possessive: αἷμα αὐτοῦ ἐστιν "is his blood")
    if (w && noPost(w) && (movedPossessive(w) || u(w, "role") === "absorbed")) {
      s0--;
      continue;
    }
    if (
      w &&
      noPost(w) &&
      caseOf(w) === caseOf(h) &&
      numOf(w) === numOf(h) &&
      ((is(w, "A") && !lemmaIn(w, "οὐδείς", "οὐθείς", "μηδείς")) ||
        isNumeral(w) ||
        (is(w, "N") && !is(h, "N") && !isNameLike(env, w))) &&
      !(is(at(s0 - 2), "T") && agree(at(s0 - 2), w))
    ) {
      s0--;
      continue;
    }
    if (
      lemmaIn(w, "καί") &&
      is(at(s0 - 2), "N", "A") &&
      caseOf(at(s0 - 2)) === "N" &&
      !isNameLike(env, at(s0 - 2)) &&
      // (a bare member: not ζυγὰ δίκαια καὶ στάθμια δίκαια, a list of subjects)
      !is(at(s0 - 3), "T", "A") &&
      noPost(at(s0 - 2))
    ) {
      s0 -= 2;
      continue;
    }
    break;
  }
  // (past a negation, which stays with the verb: οἱ Γαβαωνῖται οὐχ υἱοὶ
  // Ἰσραήλ εἰσιν "the Gabaoneitai are not sons of Israel")
  if (lemmaIn(at(s0 - 1), "οὐ", "οὐχί", "μή")) s0--;
  const p = at(s0 - 1);
  // (the subject before it, another phrase: not the article or a word of
  // the predicate's own phrase, not a member before καί)
  if (!beforeNoms.some((b) => b < s0) || !p || !noPost(p)) return false;
  if (lemmaIn(p, "καί", "ἤ")) return false;
  if (is(p, "T", "A", "D", "I") && agree(p, h)) return false;
  // (nor one whose case alone differs: ὁ μανιάκης ὁ χρυσοῦς, χρυσοῦς read A-APM)
  if (is(p, "T", "A", "D") && genOf(p) === genOf(h) && numOf(p) === numOf(h)) return false;
  if (is(p, "I") || lemmaIn(p, "ποῖος")) return false;
  return s0;
}

/** The words of AFTER before its first καί (a clause's own words, not the next member's). */
function untilKai(after: Unit[]): number {
  const k = after.findIndex((y) => lemmaIn(y, "καί"));
  return k < 0 ? after.length : k;
}

interface SubjectContext {
  at: (k: number) => U;
  inCl: (y: U) => boolean;
  cl: number | F;
  person: string | F;
  number: string | F;
  imper: boolean;
  copula: boolean;
  clauseStart: number;
  clauseEnd: number;
  before: Unit[];
  after: Unit[];
  wish: boolean;
  dativePossessor: () => boolean;
  genderCue: () => string | F;
}

/**
 * Verbs that take a second accusative (a thing given, put on, offered, a
 * name or predicate) after the object pronoun: ἐψώμισέν σε τὸ μάννα,
 * ἀνήνεγκεν αὐτὸν ὁλοκαύτωμα, ἐνέδυσέ με ἱμάτιον. After any other verb a
 * neuter after its object pronoun is the subject: ἀνέλαβέν με πνεῦμα
 * "spirit took me up" (round 4, R4.2). ponytail: a word list; add a verb
 * when the diff shows its second object moved as the subject.
 */
const DOUBLE_ACCUSATIVE = [
  "ψωμίζω",
  "ποτίζω",
  "ἐνδύω",
  "περιβάλλω",
  "περιτίθημι",
  "ἐκδύω",
  "στολίζω",
  "ἀναφέρω",
  "προσφέρω",
  "ἀφορίζω",
  "ἐπιτίθημι",
  "τίθημι",
  "καλέω",
  "ἐπικαλέω",
  "ὀνομάζω",
  "ἐπονομάζω",
  "πλάσσω",
  "ἀλλάσσω",
  "ἀφαιρέω",
  "ἐμπίμπλημι",
  "ἐμπίπλημι",
  "πίμπλημι",
  "ποιέω",
  "διδάσκω",
  "αἰτέω",
  "ἐρωτάω",
  "χρίω",
];

const OBJECT_CASE_FIRST = [
  "καί",
  "ἐκ",
  "ἀπό",
  "εἰς",
  "ἐν",
  "ἐπί",
  "πρός",
  "παρά",
  "μετά",
  "διά",
  "κατά",
  "περί",
  "ὑπό",
];

/**
 * The last case of find-subjects: the subject may follow object pronouns,
 * an adverb or one prepositional phrase, or a plain object; it moves before
 * the verb, or the verb gets its pronoun. Returns the span and the next index.
 */
function subjectAfter(
  env: Env,
  orig0: Unit[],
  i: number,
  x0: Unit,
  c: SubjectContext
): [Unit[], number] {
  // (reassigned only to set the helpers of a subject's genitive, R5.4)
  let orig = orig0;
  const {
    at,
    inCl,
    cl,
    person,
    number,
    imper,
    copula,
    clauseStart,
    clauseEnd,
    before,
    after,
    wish,
  } = c;
  let x = x0;
  // καὶ ἔσται ἐν τῇ ἡμέρᾳ ἐκείνῃ + a clause: "it will be" (round 7, R7.1)
  if (T(u(x, "esti-it"))) return [lsc(orig0, i, uPlus(x, { subj: "it" })), i + 1];
  const voice = tagField(tp(x), "voice");
  // the subject may follow object pronouns, one adverb, one prepositional
  // phrase, and one plain object when a nominative follows it
  let pastComparison = false;
  const genitiveVerb = field(unitSense(env, x), "genitive") !== false || voice === "P";
  // a prepositional phrase from K: the end of its object (words in its
  // first word's case and their genitives)
  const ppEnd = (k: number): number => {
    let m = k + 1;
    let cc: string | F = false;
    for (;;) {
      const z = at(m);
      if (
        inCl(z) &&
        (isNominal(z) || T(u(z, "phrase"))) &&
        caseOf(z) !== "N" &&
        // (a pronoun object is one word: ἐπὶ σὲ | τὰ θηρία)
        !(m > k + 1 && is(at(m - 1), "P", "F") && u(at(m - 1), "role") !== "possessive") &&
        (cc !== false ? caseOf(z) === cc || caseOf(z) === "G" : true) &&
        // μετὰ κράτους | αὐτῶν τὰ τόξα; ἐν ἀγαθοῖς | ὑμῶν ἡ ψυχή
        !(
          u(z, "role") === "possessive" &&
          T(u(z, "moved")) &&
          (is(at(m - 1), "N") ||
            (() => {
              const h = npNoun(orig, m);
              return !!h && caseOf(h) === "N";
            })())
        )
      ) {
        if (cc === false) cc = u(z, "role") !== "possessive" ? caseOf(z) : false;
        m++;
        continue;
      }
      break;
    }
    return m;
  };
  const skip = (k0: number): number => {
    let k = k0;
    let left = 2;
    let pp = 2;
    let inf = 1;
    let adv = 1;
    let obl = 1;
    let cmp = 1;
    pastComparison = false;
    for (;;) {
      const y = at(k);
      if (!inCl(y)) return k;
      if (
        obl > 0 &&
        (is(y, "T", "N", "A") || (u(y, "role") === "possessive" && T(u(y, "moved")))) &&
        // (μου ἡ ψυχή: a possessive moved before the subject is the subject's)
        !(
          movedPossessive(y) &&
          (() => {
            const h = npNoun(orig, k);
            return h && caseOf(h) === "N";
          })()
        ) &&
        ((() => {
          const noun = npNoun(orig, k);
          return (
            noun &&
            inCl(noun) &&
            is(noun, "N") &&
            !isCaselessName(noun) &&
            (caseOf(noun) === "D" ||
              (caseOf(noun) === "A" && ["M", "F"].includes(genOf(noun) as string)) ||
              // πλυνεῖ τὰ ἱμάτια αὐτοῦ ὁ ἱερεύς: an articular neuter
              (caseOf(noun) === "A" &&
                genOf(noun) === "N" &&
                (is(y, "T") || u(y, "role") === "possessive") &&
                voice === "A" &&
                // (not a name given)
                !lemmaIn(noun, "ὄνομα") &&
                !lemmaIn(x, "καλέω", "ἐπονομάζω", "ὀνομάζω", "ἐπικαλέω")) ||
              // ἐκάλυψεν ὄρη ἡ σκιὰ αὐτῆς: an anarthrous neuter, before an
              // articular nominative of another gender (checked below)
              (caseOf(noun) === "A" &&
                genOf(noun) === "N" &&
                is(y, "N") &&
                voice === "A" &&
                !lemmaIn(x, ...DOUBLE_ACCUSATIVE)) ||
              // εἰσήκουσεν τῶν πενήτων ὁ κύριος: the verb's genitive object
              (caseOf(noun) === "G" && genitiveVerb))
          );
        })() ||
          (caseOf(y) === "G" && genitiveVerb && !movedPossessive(y)))
      ) {
        const bareNeuter = is(y, "N") && caseOf(y) === "A" && genOf(y) === "N";
        let m = k;
        let cc: string | F = false;
        const neutNoun = npNoun(orig, k);
        const neut = !!neutNoun && genOf(neutNoun) === "N";
        for (;;) {
          const z = at(m);
          if (
            inCl(z) &&
            (is(z, "T", "N", "A") || u(z, "role") === "possessive") &&
            caseOf(z) !== "N" &&
            !isCaselessName(z) &&
            (cc !== false ? caseOf(z) === cc || caseOf(z) === "G" : true) &&
            // τῷ ἐδάφει | μου ἡ ψυχή: the subject's moved possessive
            !(
              m > k &&
              movedPossessive(z) &&
              (() => {
                const h = npNoun(orig, m);
                return h && caseOf(h) !== "G";
              })()
            )
          ) {
            if (cc === false) cc = u(z, "role") !== "possessive" ? caseOf(z) : false;
            m++;
            continue;
          }
          break;
        }
        // (past the subject's possessive moved before it: μου ἡ ψυχή)
        let zi = m;
        while (inCl(at(zi)) && (movedPossessive(at(zi)) || u(at(zi), "role") === "absorbed")) zi++;
        // (and a prepositional phrase: ἐκάλεσεν τὴν δίκην ἐν πυρὶ Κύριος,
        // round 5b R5.3)
        if (pp > 0 && is(at(zi), "PREP") && inCl(at(zi))) {
          const e = ppEnd(zi);
          // (a declined nominative; not past a participle of naming: ἐπὶ τοῦ
          // καλουμένου τόπου Βουνός)
          if (
            isNom(at(e), true, at(e - 1)) &&
            caseOf(at(e)) === "N" &&
            !bareNeuter &&
            !orig.slice(zi, e).some((y) => isParticiple(y))
          )
            zi = e;
        }
        const z = at(zi);
        // only if a nominative comes next (or a neuter after a passive); a
        // name right after an object with a possessive is its apposition
        if (
          inCl(z) &&
          (!bareNeuter ||
            range(zi - m + 1, m).some((q) => is(at(q), "T")) ||
            // (ἔστησαν ῥῆμα υἱοὶ Ἰωναδάβ: a person noun, surely nominative)
            (is(z, "N") &&
              caseOf(z) === "N" &&
              ["M", "F"].includes(genOf(z) as string) &&
              isPersonNoun(env, z))) &&
          !(isCaselessName(z) && range(m - k, k).some((q) => u(at(q), "role") === "possessive")) &&
          ((isNom(z, true, at(zi - 1)) &&
            // (after a neuter object only a nominative of another gender is surely the subject)
            !(
              neut &&
              !(T(u(z, "case-fixed")) && caseOf(z) === "N") &&
              (genOf(z) === "N" ||
                (() => {
                  const h = npNoun(orig, m);
                  return h && genOf(h) === "N";
                })())
            )) ||
            (!neut && voice === "P" && isNom(z, false, at(zi - 1))))
        ) {
          k = m;
          obl = 0;
          continue;
        }
        return k;
      }
      if (left > 0 && is(y, "P", "F") && caseOf(y) !== "N" && u(y, "role") !== "possessive") {
        k++;
        left--;
        continue;
      }
      // a comparison: ἐκκαυθήσεται ὡς πῦρ ὁ ζῆλός σου
      if (cmp > 0 && T(u(y, "comparison"))) {
        // (past an attributive moved before its noun: ὡς μεθύων κῆπος)
        let q = k + 1;
        while (inCl(at(q)) && T(u(at(q), "moved")) && !T(u(at(q), "phrase"))) q++;
        const w = at(q);
        const np =
          inCl(w) &&
          caseOf(w) !== false &&
          (isNominal(w) || T(u(w, "phrase"))) &&
          // (ὡσεὶ τρισχίλιοι ἄνδρες "about three thousand men" is the subject)
          !isNumeral(w)
            ? scanNp(orig, q, true, { want: caseOf(w) as string, cl, env })
            : false;
        // (ὡς Ναβάλ: a name alone)
        const end = Array.isArray(np) ? np[0] : isCaselessName(w) ? q + 1 : false;
        if (end !== false) {
          k = end;
          cmp = 0;
          pastComparison = true;
          continue;
        }
        if (!isNumeral(w)) return k;
      }
      // (also a particle: λημφθήτω δὴ ὕδωρ)
      if (
        adv > 0 &&
        is(y, "ADV", "PRT") &&
        !isInterrogative(y) &&
        !lemmaIn(y, "οὐ", "μή", "οὐδέ", "μηδέ", "τέ")
      ) {
        k++;
        adv--;
        continue;
      }
      if (pp > 0 && is(y, "PREP")) {
        const m = ppEnd(k);
        // (a second one only before the subject: ἦλθον πρὸς μὲ ἐκ τῶν
        // πρεσβυτέρων ἄνδρες, round 5b R5.3)
        // (a declined nominative, not a caseless name: ἐν τῇ ἐρήμῳ Μαάν)
        if (
          pp === 1 &&
          !(
            isNom(at(m), true, at(m - 1)) &&
            caseOf(at(m)) === "N" &&
            !orig.slice(k, m).some((y) => isParticiple(y))
          )
        )
          return k;
        k = m;
        pp--;
        continue;
      }
      // οὐκ ἠθέλησεν πατάξαι ὁ ἄνθρωπος αὐτόν: past a complementary
      // infinitive to an articular nominative (round 5b, R5.3)
      if (
        inf > 0 &&
        isInfinitive(y) &&
        !T(u(y, "gerund")) &&
        inCl(at(k + 1)) &&
        is(at(k + 1), "T") &&
        isNom(at(k + 1), true, y) &&
        // (a neuter is the infinitive's object: πράσσειν τὰ δίκαια)
        (genOf(at(k + 1)) !== "N" || T(u(at(k + 1), "case-fixed")))
      ) {
        k++;
        inf--;
        continue;
      }
      return k;
    }
  };
  let j = skip(i + 1);
  // (also τε of ὅ τε Ἀδὰμ καὶ ἡ γυνή, moved before its article)
  const kaiK =
    lemmaIn(at(j), "καί", "τέ") &&
    inCl(at(j + 1)) &&
    isNom(at(j + 1), true, at(j)) &&
    // (not one with its own verb: κατηνέχθη ... καὶ ἡ τιμὴ ἀφῃρέθη, R5.5)
    !(() => {
      const np0 = scanNp(orig, j + 1, true, { cl, env });
      if (!Array.isArray(np0)) return false;
      const nv = at(np0[0]);
      return !!nv && isFinite(nv) && !T(u(nv, "speech")) && noPost(at(np0[0] - 1));
    })()
      ? j
      : false;
  if (kaiK !== false) j++;
  const sense = unitSense(env, x);
  const intransitive = sense !== false && sense.intransitive === true;
  // A neuter noun may be the subject when the verb is not active, is εἰμί
  // or an imperative, or its object is already taken by a relative or a pronoun.
  const neuterOk =
    (imper && voice !== "A") ||
    copula ||
    voice === "P" ||
    intransitive ||
    before.some((y) => is(y, "R") && caseOf(y) === "A") ||
    // (not a preposition's object: ἐπέχεεν ἐπ’ αὐτὴν ἔλαιον)
    [...range(i - clauseStart, clauseStart), ...range(clauseEnd - i - 1, i + 1)].some((k) => {
      const y = at(k);
      return (
        is(y, "P") &&
        caseOf(y) === "A" &&
        !["inf-subject", "possessive"].includes(u(y, "role") as string) &&
        !is(at(k - 1), "PREP")
      );
    }) ||
    // δότω ... ; παρελθάτω τὰ πρόβατά σου: an active imperative's neuter
    // plural with a singular verb, or a people with a plural
    (imper &&
      (() => {
        const np = scanNp(orig, j, false, { cl, env });
        if (!Array.isArray(np)) return false;
        const h = np[2];
        return (
          (isNeuterPlural(h) && number === "S") || (number === "P" && lemmaIn(h, ...COLLECTIVES))
        );
      })());
  // (unless its genitive object already stands between)
  const genObject =
    field(unitSense(env, x), "genitive") !== false &&
    // (ἀκουσθήσεται ... ἀτιμία ἐθνῶν: a passive of hearing takes no genitive, R5.2)
    !(voice === "P" && lemmaIn(x, "ἀκούω", "εἰσακούω", "ἐπακούω")) &&
    !range(Math.max(0, j - i - 1), i + 1).some((k) => {
      const y = at(k);
      return caseOf(y) === "G" && (isNominal(y) || T(u(y, "phrase")));
    });
  // (a passive of naming takes a predicate, not an apposition)
  const noAppos = copula || (voice === "P" && lemmaIn(x, "καλέω", "ὀνομάζω", "ἐπονομάζω"));
  // an articular participle subject takes its object along when the verb
  // needs none: not active, or with its object pronoun before
  // (ἐπαισχυνθήτωσαν οἱ ζητοῦντες τὴν ψυχήν μου; καταράσαιτο αὐτὴν ὁ
  // καταρώμενος τὴν ἡμέραν; not πίεται ὁ ηὐξάμενος οἶνον, ἐπιθήσουσιν οἱ
  // ἀκούσαντες τὰς χεῖρας αὐτῶν)
  const participleObject =
    (voice === "P" ||
      // (τεθνήκασιν πάντες οἱ ζητοῦντές σου τὴν ψυχήν: an intransitive verb
      // takes no object, round 5b)
      intransitive ||
      // (εἶδεν ὁ αἴρων τὰ σκεύη αὐτοῦ ὅτι, ἀκούουσιν οἱ κατοικοῦντες Ἰαβεὶς
      // ... ἅ: a verb of perceiving whose object is the clause that follows)
      (lemmaIn(x, "ὁράω", "εἶδον", "ἀκούω", "γινώσκω", "οἶδα") &&
        (() => {
          for (let k = i + 1; k < orig.length; k++) {
            const y = orig[k];
            if (isFinite(y)) return false;
            if (lemmaIn(y, "ὅτι") || (is(y, "R") && caseOf(y) === "A")) return true;
          }
          return false;
        })()) ||
      (voice !== "A" && !lemmaIn(x, "πίνω", "ἐσθίω")) ||
      // (or with a prepositional phrase of its own before the subject:
      // ἐλπισάτωσαν ἐπὶ σὲ οἱ γινώσκοντες τὸ ὄνομά σου, #224)
      range(Math.max(0, j - i - 1), i + 1).some((k) => is(at(k), "PREP")) ||
      range(Math.max(0, j - i - 1), i + 1).some((k) => {
        const y = at(k);
        return (
          is(y, "P") &&
          ["A", "D"].includes(caseOf(y) as string) &&
          u(y, "role") !== "possessive" &&
          !is(at(k - 1), "PREP")
        );
      })) &&
    x;
  // The genitive after the subject is still the subject's when the verb's
  // object is elsewhere (round 5b, R5.4): an active verb's
  // accusative follows (ἔπλησεν δόξα Κυρίου τὸν οἶκον), or it is a name
  // after a verb of filling (ἐπλήσθη ὁ οἶκος τοῦ Βάαλ). KEEP is [end of
  // the subject, start of its genitive, start of the verb's genitive or -1].
  const verbGenitive = field(unitSense(env, x), "genitive");
  const keep: [number, number, number] | F =
    genObject &&
    (() => {
      const base = { cl, copula: noAppos, env, participleObject };
      const without = scanNp(orig, j, true, { ...base, noGenitive: true });
      const withGen = scanNp(orig, j, true, base);
      if (!Array.isArray(without) || !Array.isArray(withGen) || withGen[0] <= without[0])
        return false;
      const g0 = without[0];
      const nx = at(withGen[0]);
      const gen = orig.slice(g0, withGen[0]);
      // (not an articular infinitive or a participle, which take the
      // accusative: ἀνέσχεν ὁ οὐρανὸς τοῦ στάξαι ὑετόν, ἤκουσαν ... τοῦ
      // Ἰερεμίου λαλοῦντος τοὺς λόγους)
      if (gen.some((y) => isInfinitive(y) || isParticiple(y) || u(y, "role") === "infinitive"))
        return false;
      // (a member joined by καί after it: the genitive is inside the
      // subject, πλησθήσονταί σου αἱ οἰκίαι καὶ αἱ οἰκίαι τῶν θεραπόντων
      // σου καὶ πᾶσαι αἱ οἰκίαι ..., #224)
      if (withGen[1] && withGen[3].some((k) => k > g0)) return [withGen[0], g0, -1];
      return (inCl(nx) &&
        voice === "A" &&
        caseOf(nx) === "A" &&
        (isNominal(nx) || T(u(nx, "phrase"))) &&
        !is(nx, "P", "R")) ||
        (verbGenitive === "with" && gen.some((y) => is(y, "N") && isNameLike(env, y)))
        ? ([withGen[0], g0, -1] as [number, number, number])
        : false;
    })();
  const opts = {
    noGenitive: genObject && !keep,
    cl,
    copula: noAppos,
    env,
    participleObject,
  };
  let np = scanNp(orig, j, true, opts);
  if (keep && Array.isArray(np)) {
    // the subject's genitive takes "of", the verb's its own helper
    const [end, g0, g1] = keep;
    const helperOf = (k: number, h: string): void => {
      const y = at(k);
      if (y && !T(u(y, "helper-set"))) orig = lsc(orig, k, uPlus(y, { helper: h }));
    };
    helperOf(g0, "of");
    if (g1 >= 0 && typeof verbGenitive === "string") helperOf(g1, verbGenitive);
    np = [end, np[1], np[2], np[3]];
  }
  // (past a comparison only a nominative, or a neuter after a passive:
  // ἐγκατέλιπεν ὥσπερ λέων κατάλυμα αὐτοῦ is the object)
  if (np === false && (neuterOk || imper) && (!pastComparison || voice === "P")) {
    const np2 = scanNp(orig, j, false, opts);
    np =
      neuterOk ||
      // an accusative or neuter object after it
      (Array.isArray(np2) &&
        (() => {
          const y = at(np2[0]);
          return (
            inCl(y) &&
            (isNominal(y) || T(u(y, "phrase"))) &&
            ["A", "N"].includes(caseOf(y) as string) &&
            !is(y, "R")
          );
        })())
        ? np2
        : false;
  }
  // ἐξηράνθη ὁ χόρτος καὶ τὸ ἄνθος ἐξέπεσεν: a last member with its own verb
  // right after it is that verb's subject, not this one's (round 5b, R5.5)
  if (Array.isArray(np) && np[1] && np[3].length > 1) {
    const last = np[3][np[3].length - 1];
    const nv = at(np[0]);
    if (
      nv &&
      isFinite(nv) &&
      // (not the first word of speech: εἶπον οἱ πρεσβύτεροι καὶ πᾶς ὁ λαὸς Μὴ ἀκούσῃς)
      !T(u(nv, "speech")) &&
      !T(u(nv, "cap")) &&
      noPost(at(np[0] - 1)) &&
      last > j &&
      lemmaIn(at(last - 1), "καί") &&
      noPost(at(last - 2))
    )
      np = [last - 1, np[3].length > 2, np[2], np[3].slice(0, -1)];
  }
  // κληθήσεται Σωτήριον τὰ τείχη σου "your walls will be called Salvation":
  // after a passive of naming, an anarthrous nominative then an articular
  // one: the articular is the subject, the first the name (round 5b, R5.7)
  if (
    Array.isArray(np) &&
    voice === "P" &&
    lemmaIn(x, "καλέω", "ὀνομάζω", "ἐπονομάζω", "ἐπικαλέω") &&
    !range(np[0] - j, j).some((k) => is(at(k), "T")) &&
    (() => {
      // (past its moved possessive: σου τὰ τείχη)
      let k = np[0];
      while (inCl(at(k)) && movedPossessive(at(k))) k++;
      return inCl(at(k)) && is(at(k), "T") && caseOf(at(k)) === "N";
    })()
  ) {
    const np2 = scanNp(orig, np[0], true, opts);
    if (Array.isArray(np2)) {
      j = np[0];
      np = np2;
    }
  }
  const s = at(j);
  // After εἰμί an anarthrous common noun is the predicate: not moved. After
  // γίνομαι an anarthrous person noun is the predicate, a thing the subject.
  const nominativeAfter =
    Array.isArray(np) &&
    ((lemmaIn(x, "εἰμί") &&
      !(
        is(s, "T", "D", "P") ||
        (u(s, "role") === "possessive" && T(u(s, "moved"))) ||
        // ἔσονται ὀκτὼ στῦλοι "eight columns will be"
        (isNumeral(s) && is(np[2], "N")) ||
        isNameLike(env, s) ||
        // ἦν Κύριος μετὰ Ἰωσήφ: the divine name
        lemmaIn(s, "κύριος") ||
        // τῷ δὲ Λαβὰν ἦσαν δύο θυγατέρες: with a dative possessor it is existential
        c.dativePossessor()
      )) ||
      // Ταῦτα τὰ θηρία τὰ μεγάλα εἰσὶ τέσσαρες βασιλεῖαι: after a neuter
      // subject before it, the nominative after εἰμί is the predicate (round 7)
      (lemmaIn(x, "εἰμί") &&
        before.some(
          (y, m) =>
            is(y, "T", "D", "N") &&
            caseOf(y) === "A" &&
            genOf(y) === "N" &&
            !T(u(y, "case-fixed")) &&
            !is(phraseBefore(orig, clauseStart + m), "PREP") &&
            !governedBy(orig, clauseStart + m)
        ) &&
        !before.some((y) => is(y, "R"))) ||
      (lemmaIn(x, "γίνομαι") && isPredicatePerson(env, orig, j) && !c.dativePossessor()));
  // οὐκ ἔστιν ὁ σώζων "[there] is not the [one] saving": a negated εἰμί's
  // articular participle after it stays there, existential (round 7, R7.4)
  // (thereBase: all but the καί-join, which an articular participle after a
  // negated εἰμί overrides: καὶ οὐκ ἦν ὁ ἀπαγγέλλων αὐτό, #224)
  const thereBase =
    lemmaIn(x, "εἰμί", "γίνομαι") &&
    (person === false || person === "3") &&
    !imper &&
    !T(u(x, "subject-before")) &&
    u(x, "before") === false &&
    // (no nominative before it: ὅτι ἐμά ἐστιν πάντα τὰ θηρία, ἑξήκοντά εἰσιν;
    // nor ἐκεῖ, "there" already: ἰδοὺ ἐκεῖ ἦν δόξα)
    !before.some(
      (y, m) =>
        caseOf(y) === "N" ||
        T(u(y, "subst")) ||
        (isNumeral(y) && caseOf(y) === false) ||
        (caseOf(y) === "A" &&
          genOf(y) === "N" &&
          is(y, "A", "N", "D", "T") &&
          !T(u(y, "case-fixed")) &&
          !is(phraseBefore(orig, clauseStart + m), "PREP")) ||
        lemmaIn(y, "ἐκεῖ")
    ) &&
    // (not in a question: Μὴ δοῦλός ἐστιν Ἰσραήλ;)
    !T(u(x, "in-question")) &&
    // (nor with its subject a pronoun after: οὐκ ἔστιν βασιλεὺς Ἰσραὴλ οὗτος)
    !after.some((y) => is(y, "D", "P") && caseOf(y) === "N") &&
    // (nor a linking word an override supplies in its clause)
    !orig.some(
      (y) =>
        inCl(y) &&
        [u(y, "before"), u(y, "after"), u(y, "subject")].some(
          (t) => typeof t === "string" && LINKING.test(t)
        )
    );
  // (a negated εἰμί, one prepositional phrase, then an anarthrous present
  // participle or adjective that ends its stretch (or goes on with οὐδέ, ἤ or
  // a comparison): existential, the participle or adjective its subject: καὶ
  // οὐκ ἦν ἐν ταῖς φυλαῖς αὐτῶν ἀσθενῶν "and [there] was not in their tribes
  // being weak", οὐκ ἔσται ἐν ὑμῖν ἄγονος οὐδὲ στεῖρα, #224. Not a participle
  // with words of its own after it, which may be periphrastic: "was not ...
  // X-ing" with its subject in an earlier clause.)
  const negPastPp =
    thereBase &&
    lemmaIn(x, "εἰμί") &&
    T(u(x, "neg")) &&
    number !== "P" &&
    is(at(i + 1), "PREP") &&
    inCl(at(i + 1)) &&
    (() => {
      const k = ppEnd(i + 1);
      const y = at(k);
      const nx = at(k + 1);
      return (
        k > i + 2 &&
        inCl(y) &&
        caseOf(y) === "N" &&
        numOf(y) === "S" &&
        !T(u(y, "phrase")) &&
        !isNumeral(y) &&
        !lemmaIn(y, "πᾶς", "αὐτός", "μόνος") &&
        ((isParticiple(y) && tagField(tp(y), "tense") === "P") || is(y, "A")) &&
        (!noPost(y) ||
          !inCl(nx) ||
          lemmaIn(nx, "οὐδέ", "ἤ") ||
          (is(y, "A") &&
            lemmaIn(nx, "ὑπέρ", "ὡς", "ὥσπερ", "πλήν", "παρέξ", "πάρεξ", "χωρίς", "παρά")))
      );
    })();
  // (a negated εἰμί with its anarthrous noun after it is existential past a
  // καί-join too: καὶ οὐκ ἦν βασιλεὺς ἐν Ἰσραήλ "and [there] was not king",
  // not "and was not king", #224)
  const thereOk =
    thereBase &&
    (!T(u(x, "kai-joined")) ||
      (lemmaIn(x, "εἰμί") && T(u(x, "neg")) && (nominativeAfter || negPastPp)));
  // (a dative after the participle is its own, not a possessor: οὐκ ἦν ὁ
  // ἀπαγγέλλων μοι "[there] was not the [one] reporting to me", #224)
  const possessorBefore = (): boolean =>
    [...before, ...after.slice(0, Math.max(0, after.indexOf(at(j) as Unit)))].some(
      (y) => caseOf(y) === "D" && str(u(y, "helper")) !== ""
    );
  const negArticular =
    thereBase &&
    lemmaIn(x, "εἰμί") &&
    T(u(x, "neg")) &&
    !possessorBefore() &&
    is(at(j), "T") &&
    caseOf(at(j)) === "N" &&
    isParticiple(at(j + 1)) &&
    inCl(at(j + 1));
  if (nominativeAfter || negArticular) np = false;
  // (past a comparison an active verb's neuter is no sure subject:
  // ἐνκατέλιπεν ὥσπερ λέων κατάλυμα αὐτοῦ)
  if (
    pastComparison &&
    voice === "A" &&
    Array.isArray(np) &&
    genOf(np[2]) === "N" &&
    !T(u(np[2], "case-fixed"))
  )
    np = false;
  const end = Array.isArray(np) ? np[0] : false;
  const head = Array.isArray(np) ? np[2] : false;
  // Two candidates: a name with a declined nominative after it, or a second
  // nominative after a non-copula verb's subject. Stiff Greek order beats a
  // wrong actor.
  const unsure =
    np === "name-oblique" ||
    (Array.isArray(np) &&
      !copula &&
      voice !== "P" &&
      isCaselessName(head) &&
      range(Math.max(0, clauseEnd - (end as number)), end as number).some((k) => {
        const y = at(k);
        const w = phraseBefore(orig, k);
        return (
          isNom(y, true, at(k - 1)) &&
          caseOf(y) !== false &&
          !isParticiple(y) &&
          !is(y, "P", "R", "T") &&
          // (the name given: ἐκάλεσεν Ἀδὰμ τὸ ὄνομα ... Ζωή)
          !T(u(y, "keep-cap")) &&
          genOf(y) !== "N" &&
          !T(u(y, "phrase")) &&
          !(w && lemmaIn(w, ...OBJECT_CASE_FIRST)) &&
          !is(phraseBefore(orig, k), "PREP")
        );
      }));
  const ok =
    Array.isArray(np) &&
    !unsure &&
    // ἀνήνεγκεν αὐτὰ ἀφαίρεμα, ἐψώμισέν σε τὸ μάννα: a neuter right after an
    // object pronoun is a second object or a predicate
    !(
      genOf(head) === "N" &&
      // (a nominative tag set by an override is the subject: καταφάγεταί σε πῦρ)
      !(T(u(head, "case-fixed")) && caseOf(head) === "N") &&
      j > 1 &&
      (() => {
        const p = at(j - 1);
        return (
          is(p, "P") && caseOf(p) === "A" && u(p, "role") !== "possessive" && !is(at(j - 2), "PREP")
        );
      })() &&
      (lemmaIn(x, ...DOUBLE_ACCUSATIVE) || field(unitSense(env, x), "object") !== false)
    ) &&
    // (ἐγώ is no third person verb's subject)
    !(is(head, "P") && ["1", "2"].includes(tagField(tp(head), "person") as string)) &&
    // before another finite verb of its clause, the nominative is that verb's
    !(
      field(unitSense(env, x), "subject") !== false &&
      (() => {
        for (let k = end as number; ; k++) {
          if (!(k < clauseEnd && !lemmaIn(at(k), "καί"))) return false;
          if (isFinite(at(k))) return true;
        }
      })()
    ) &&
    (np[1] ||
      numOf(head) === number ||
      (numOf(head) === false && !(isCaselessName(head) && number === "P")) ||
      // περιείλαντο πᾶς ὁ λαός: a collective, or a whole with πᾶς, takes a plural verb
      (number === "P" &&
        numOf(head) === "S" &&
        (lemmaIn(head, ...COLLECTIVES) || lemmaIn(at(j), "πᾶς", "ἅπας")) &&
        // (a καί before a verb opens the next clause)
        !(lemmaIn(at(np[0]), "καί") && !isFinite(at(np[0] + 1)))) ||
      (genOf(head) === "N" && number === "S"));
  const pronounObject = after.some(
    (y) =>
      is(y, "P") &&
      caseOf(y) === "A" &&
      !["inf-subject", "possessive"].includes(u(y, "role") as string) &&
      tagField(tp(y), "person") !== "1" &&
      tagField(tp(y), "person") !== "2"
  );
  const runStart =
    !ok &&
    !unsure &&
    // (αἳ τὸ ὄνομά σου οὐκ ἐπεκαλέσαντο: a nominative relative of the verb's
    // number is its subject, and the neuter after it the object; R5.7)
    !before.some(
      (y) =>
        is(y, "R") &&
        caseOf(y) === "N" &&
        T(u(y, "case-fixed")) === false &&
        ["M", "F"].includes(genOf(y) as string) &&
        numOf(y) === number
    ) &&
    // (not for a pronoun object: τί καλέσει αὐτά)
    (imper ||
      lemmaIn(x, "εἰμί") ||
      voice !== "A" ||
      intransitive ||
      before.some((y) => is(y, "R") && caseOf(y) === "A") ||
      // τὰ πετεινὰ ... κατήσθιεν αὐτά
      (pronounObject &&
        person === "3" &&
        before.some((y) => is(y, "N") && isNeuterPlural(y)) &&
        !after.some((y) => isNom(y, true))))
      ? nominativeRun(
          orig,
          i,
          clauseStart,
          false,
          imper ||
            lemmaIn(x, "εἰμί") ||
            (voice !== "A" &&
              // (ὃ ἐνετείλατο, ἃ ἐνεθυμήθη: an accusative relative before a
              // deponent that takes an object is its object, round 5b R5.7)
              !(
                ["D", "O", "N"].includes(voice as string) &&
                !copula &&
                !intransitive &&
                // (not ἃ συμβήσεται, an impersonal verb, nor ὃ οὐ δυνήσεται
                // ἰαθῆναι, with an infinitive)
                field(unitSense(env, x), "subject") === false &&
                !isInfinitive(at(i + 1)) &&
                before.some((y) => is(y, "R") && caseOf(y) === "A")
              )),
          imper || wish
        )
      : false;
  // ὅσα τῷ πλησίον σού ἐστιν: a neuter subject before εἰμί, not next to it
  // (also γίνομαι: εἰ δέ τι ῥῆμα ἀληθινὸν ἐγεγόνει, no impersonal "it")
  // (not a preposition's object: διὰ τοῦτο ἐγενήθη)
  const neuterBefore =
    !ok &&
    copula &&
    range(i - clauseStart, clauseStart).some(
      (k) =>
        isNom(at(k), false) &&
        !is(at(k), "P") &&
        (lemmaIn(x, "εἰμί") || is(at(k), "R", "K") || !is(phraseBefore(orig, k), "PREP"))
    );
  const subj = !ok ? personalSubject(person, number) : false;
  if (runStart !== false && runStart < i) {
    x = pluralAgreement(x, range(i - runStart, runStart).map(at));
    if (imper || wish) return [insertLet(orig, i, runStart, x), i + 2];
    return [lsc(orig, i, x), i + 1];
  }
  if (ok) {
    const npa = np as [number, boolean, Unit, number[]];
    const start = kaiK !== false ? kaiK : j;
    let span =
      kaiK !== false && !T(u(at(kaiK), "sense")) && senseOf(env, "καί", "also")
        ? lsc(orig, kaiK, setSense(at(kaiK) as Unit, "also"))
        : orig;
    // (Μελχὰ καὶ αὐτή "Milcah, also she": not two subjects)
    if (
      number === "S" &&
      ((npa[1] && !npa[3].some((k) => lemmaIn(at(k), "αὐτός") && caseOf(at(k)) === "N")) ||
        isNeuterPlural(head))
    ) {
      x = uPlus(x, { "agree-number": "P" });
    }
    // καὶ ἔσται τὸ ὕδωρ ὃ ἐὰν λάβῃς ἀπὸ τοῦ ποταμοῦ αἷμα "and the water
    // which ever you take from the river will be blood": a copula's subject
    // takes along its relative clause (an agreeing relative, its verb and its
    // prepositional phrases) when the copula's predicate follows it (#224)
    const relEnd = ((): number | F => {
      const e = npa[0];
      const r = at(e);
      if (
        !copula ||
        imper ||
        wish ||
        !is(r, "R") ||
        !inCl(at(e - 1)) ||
        !noPost(at(e - 1)) ||
        genOf(r) !== genOf(head) ||
        numOf(r) !== numOf(head)
      )
        return false;
      const joined = (k: number): boolean => !!at(k) && noPost(at(k - 1));
      let k = e + 1;
      while (joined(k) && lemmaIn(at(k), "ἐάν", "ἄν", "οὐ", "μή")) k++;
      if (!(joined(k) && isFinite(at(k)))) return false;
      const rv = at(k);
      k++;
      while (joined(k) && is(at(k), "PREP")) {
        const c0 = caseOf(at(k + 1));
        k++;
        while (joined(k) && is(at(k), "T", "N", "A", "P") && c0 !== "N" && caseOf(at(k)) === c0)
          k++;
      }
      const p = at(k);
      // (after a third person verb a nominative may be its own subject: τὸ
      // ῥῆμα ὃ ἐλάλησεν Κύριος; only a neuter or a numeral is the predicate)
      const third = tagField(tp(rv), "person") === "3";
      return joined(k) &&
        inCl(p) === false &&
        is(p, "N", "A") &&
        nominativeLike(p) &&
        (!third || genOf(p) === "N" || isNumeral(p))
        ? k
        : false;
    })();
    // κατέφαγον αἱ ἑπτὰ βόες αἱ αἰσχραὶ καὶ λεπταὶ ταῖς σαρξίν "the seven
    // ugly and thin oxen in the fleshes devoured": a dative of respect right
    // after the subject's closing adjective (moved before its noun or not)
    // goes with it (an article and a noun of a thing, for a verb taking no
    // dative, #224)
    const respectEnd = ((): number | F => {
      const e = npa[0];
      const [a, t, nn] = [at(e - 1), at(e), at(e + 1)];
      const adjective = (y: U): boolean =>
        is(y, "A") &&
        caseOf(y) === "N" &&
        !isNumeral(y) &&
        genOf(y) === genOf(head) &&
        numOf(y) === numOf(head);
      return (adjective(a) || (is(a, "N") && adjective(at(e - 2)))) &&
        noPost(a) &&
        is(t, "T") &&
        noPost(t) &&
        caseOf(t) === "D" &&
        is(nn, "N") &&
        inCl(nn) &&
        agree(t, nn) &&
        !isPersonNoun(env, nn) &&
        !isNameLike(env, nn) &&
        caseOf(nn) === "D" &&
        // (a verb of saying takes its hearer: εἶπεν ὁ ἕτερος ἅγιος τῷ φελμουνί)
        !lemmaIn(x, ...SAYING, "εἶπον") &&
        field(unitSense(env, x), "dative") === false
        ? e + 2
        : false;
    })();
    const subjEnd = relEnd !== false ? relEnd : respectEnd !== false ? respectEnd : npa[0];
    span = moveRange(lsc(span, i, uPlus(x, { "subj-moved": true })), start, subjEnd, i);
    if (relEnd !== false) return [span, i + (npa[0] - start)];
    let vi = i + (subjEnd - start);
    // ἕως μέγας γένηται Σηλὼμ ὁ υἱός μου: a predicate adjective right before
    // εἰμί/γίνομαι goes after it once the subject has moved
    const adj =
      copula &&
      !imper &&
      i > clauseStart &&
      at(i - 1) &&
      !(lemmaIn(at(i - 2), "καί") && is(at(i - 3), "A"))
        ? at(i - 1)
        : false;
    const pred =
      !!adj &&
      // (also a participle: Ποιμαίνων ἦν ὁ δοῦλός σου "your bondman was
      // tending", round 7 R7.2)
      (is(adj, "A") || isParticiple(adj)) &&
      caseOf(adj) === "N" &&
      !T(u(adj, "moved")) &&
      !isNumeral(adj) &&
      !lemmaIn(adj, "πᾶς", "οὐδείς", "οὐθείς", "μηδείς") &&
      !(at(i - 2) && is(at(i - 2), "T")) &&
      // (a speech's first word only as a participle: Ποιμαίνων ἦν ὁ δοῦλός σου)
      (!T(u(adj, "speech")) || isParticiple(adj));
    if (pred) {
      const rest = [...take(span, i - 1), ...span.slice(i)];
      const a0 = adj as Unit;
      const sp0 = T(u(a0, "speech")) || T(u(a0, "cap"));
      span = [
        ...take(rest, vi),
        sp0 ? uPlus(a0, { speech: false, cap: false }) : a0,
        ...rest.slice(vi),
      ];
      // (its speech capital passes to the subject now first)
      if (sp0)
        span = lsc(
          span,
          i - 1,
          uPlus(span[i - 1], { speech: T(u(a0, "speech")), cap: T(u(a0, "cap")) })
        );
    }
    // ὅταν ὑμᾶς καταλάβῃ τὰ κακά "whenever the bad overtake you": object
    // pronouns right before the verb go after it once its subject has moved
    const p0 =
      !pred && !imper && !wish
        ? (() => {
            let k = i;
            for (;;) {
              const y = k > clauseStart ? at(k - 1) : false;
              if (
                y &&
                is(y, "P") &&
                ["A", "D"].includes(caseOf(y) as string) &&
                u(y, "role") !== "possessive" &&
                !T(u(y, "speech")) &&
                noPost(y)
              ) {
                k--;
              } else break;
            }
            const w = k > 0 ? at(k - 1) : false;
            return !(w && (is(w, "PREP") || isInfinitive(w) || isParticiple(w))) ? k : false;
          })()
        : false;
    if (p0 !== false && p0 < i) {
      const pron = take(span.slice(p0), i - p0);
      const rest = [...take(span, p0), ...span.slice(i)];
      const v2 = vi - (i - p0);
      span = [...take(rest, v2 + 1), ...pron, ...rest.slice(v2 + 1)];
      vi = vi - (i - p0);
    }
    if (imper || wish) return [insertLet(span, vi, i, x), vi + 2];
    return [span, vi + 1];
  }
  if (unsure) return [lsc(orig, i, uPlus(x, { subj: "", "subject-unsure": true })), i + 1];
  // ἐπιποθεῖ καὶ ἐκλείπει ἡ ψυχή μου "my soul yearns and fails": two verbs
  // joined by καί share the subject after the second; it moves before both
  // (round 5, R5.3)
  const shared = ((): [number, number] | F => {
    // the verb joined by the καί at K: right after it, or past a predicate
    // adjective before γίνομαι (ἐσαλεύθη καὶ ἔντρομος ἐγενήθη ἡ γῆ, round 5b)
    const nextVerb = (k: number): number | F => {
      if (!lemmaIn(at(k), "καί")) return false;
      if (joined(k + 1)) return k + 1;
      const a = at(k + 1);
      return is(a, "A") &&
        caseOf(a) === "N" &&
        noPost(a) &&
        lemmaIn(at(k + 2), "γίνομαι") &&
        joined(k + 2, k)
        ? k + 2
        : false;
    };
    const joined = (k: number, kai = k - 1): boolean => {
      const v = at(k);
      return (
        lemmaIn(at(kai), "καί") &&
        isFinite(v) &&
        noPost(v) &&
        // (not a negated or existential verb: καὶ οὐκ ἦν ὁ ἐκζητῶν)
        !T(u(v, "neg")) &&
        !lemmaIn(v, "εἰμί") &&
        mood(v) === mood(x) &&
        tagField(tp(v), "person") === person &&
        tagField(tp(v), "number") === number
      );
    };
    if (!(
      person === "3" &&
      !imper &&
      !wish &&
      (runStart === false || runStart >= i) &&
      !neuterBefore &&
      noPost(x) &&
      nextVerb(i + 1) !== false
    ))
      return false;
    // (a chain: ἀπῆρεν καὶ ἐπορεύθη καὶ ἀπέστρεψεν Σενναχηρείμ)
    let vk = nextVerb(i + 1) as number;
    for (;;) {
      const nv = noPost(at(vk)) ? nextVerb(vk + 1) : false;
      if (nv === false) break;
      vk = nv;
    }
    const v2 = at(vk) as Unit;
    const passive2 = tagField(tp(v2), "voice") === "P";
    // (a neuter after a passive too: ἤχησαν καὶ ἐταράχθησαν τὰ ὕδατα αὐτῶν)
    const np2 = scanNp(orig, vk + 1, !passive2, {
      cl: u(v2, "cl"),
      env,
      participleObject: tagField(tp(v2), "voice") !== "A" ? v2 : false,
    });
    if (!Array.isArray(np2)) return false;
    const [e2, coord2, h2] = np2;
    return !is(h2, "P") &&
      // (an active verb's neuter is its object: οὐ βεβηλώσει τὸ ἡγίασμα)
      !(genOf(h2) === "N" && !passive2 && !(T(u(h2, "case-fixed")) && caseOf(h2) === "N")) &&
      // (a member left behind: πλατεῖα καὶ τεῖχος)
      !(lemmaIn(at(e2), "καί") && u(at(e2), "cl") === u(v2, "cl") && !isFinite(at(e2 + 1))) &&
      (coord2 ||
        numOf(h2) === number ||
        (numOf(h2) === false && number === "S") ||
        (isNeuterPlural(h2) && number === "S"))
      ? [vk + 1, e2]
      : false;
  })();
  if (shared !== false) {
    const [s0, s1] = shared;
    const np2 = orig.slice(s0, s1).map((y) => uPlus(y, { cl: cl as number }));
    // (the later verbs share it: no pronoun, not even γίνομαι's "it")
    const rest = [...take(orig, s0), ...orig.slice(s1)].map((y, k) =>
      k > i && k < s0 && isFinite(y) && !T(u(y, "subj-done")) ? uPlus(y, { subject: "" }) : y
    );
    const agree2 = isNeuterPlural(np2.find((y) => is(y, "N")) ?? false) && number === "S";
    const xv = uPlus(x, { "subj-moved": true, ...(agree2 ? { "agree-number": "P" } : {}) });
    return [[...take(rest, i), ...np2, ...lsc(rest, i, xv).slice(i)], i + 1 + np2.length];
  }
  // Rule 16a: the pronoun of a verb ending is never chosen from a nearby noun's meaning.
  // Existentials (owner, 2026-12-02, #72 Q7c): οὐκ ἦν βασιλεύς "[there] was not
  // king", οὐκ ἔστιν ὁ σώζων, οὐκ ἔστιν βοηθῶν, οὐκ ἔστιν ὃς ..., οὐκ ἔστιν
  // ὡς ...; not negated only a present or past εἰμί with its anarthrous
  // noun right after it (Καὶ ἦν ἄνθρωπος "And [there] was human")
  // (Καὶ ἐγένετο ἀνὴρ ἐξ ὄρους Ἐφράιμ "And [there] came to be man", the
  // verse's first verb with a person after it, R7.5)
  const there =
    (thereOk || negArticular) &&
    (lemmaIn(x, "γίνομαι")
      ? nominativeAfter &&
        !T(u(x, "neg")) &&
        j === i + 1 &&
        mood(x) === "I" &&
        // (or the first verb of a later sentence opening Καὶ ἐγένετο: ... ἐν
        // Ἰσραήλ. Καὶ ἐγένετο ἀνὴρ Λευείτης "And [there] came to be man", #224)
        (T(u(x, "first-verb")) || (i === 1 && lemmaIn(at(0), "καί") && T(u(at(0), "cap")))) &&
        isPredicatePerson(env, orig, j) &&
        !lemmaIn(at(j), ...KIN_NOUNS)
      : T(u(x, "neg"))
        ? nominativeAfter ||
          negArticular ||
          negPastPp ||
          (() => {
            // (right after it, or past a dative pronoun: οὐκ ἔστιν αὐτοῖς παρακαλῶν)
            const y = is(at(i + 1), "P") && caseOf(at(i + 1)) === "D" ? at(i + 2) : at(i + 1);
            const k0 = (w: U): number => orig.indexOf(w as Unit);
            // (a substantive participle, present, with a singular verb: οὐκ
            // ἔστιν βοηθῶν; not οὐκ ἦσαν διατεταγμένοι, οὐκ εἰσὶν ἐπιγινώσκοντες;
            // an adjective only before a comparison: οὐκ ἔστιν ἅγιος ὡς Κύριος,
            // not οὐκ ἔσται ἐπίγνωστος)
            const nx = at(k0(y) + 1);
            return (
              (inCl(y) &&
                caseOf(y) === "N" &&
                !is(y, "T", "P", "D") &&
                !T(u(y, "phrase")) &&
                ((isParticiple(y) && number !== "P" && tagField(tp(y), "tense") === "P") ||
                  (is(y, "A") &&
                    (lemmaIn(y, "ὅμοιος") ||
                      lemmaIn(nx, "ὡς", "ὥσπερ", "πλήν", "παρέξ", "πάρεξ", "χωρίς"))))) ||
              (!!y && is(y, "R") && caseOf(y) === "N") ||
              lemmaIn(y, "ὡς", "ὥσπερ")
            );
          })()
        : nominativeAfter &&
          j === i + 1 &&
          tagField(tp(x), "tense") !== "F" &&
          mood(x) === "I" &&
          // (not a list of sons: καὶ ἦσαν υἱοὶ Ἰερεμεὴλ ... Ῥάμ)
          !lemmaIn(at(i + 1), ...KIN_NOUNS) &&
          // (the verse's first verb: καὶ ἦν σφυροκόπος after ἔτεκεν may be Thobel's)
          T(u(x, "first-verb")));
  if (there) return [lsc(orig, i, uPlus(x, { subj: "", before: "[there]" })), i + 1];
  // ἔστιν ὀλισθάνων, καὶ ἔστιν σιωπῶν: a present ἔστιν, not negated, opening
  // its clause (the verse's first verb or after καί), then an anarthrous
  // masculine singular present participle: existential, "[there] is [one]
  // slipping", not a periphrastic "he is slipping" (#66, Sirach)
  const y1 = at(i + 1);
  if (
    thereBase &&
    !T(u(x, "neg")) &&
    lemmaIn(x, "εἰμί") &&
    number === "S" &&
    mood(x) === "I" &&
    tagField(tp(x), "tense") === "P" &&
    (T(u(x, "first-verb")) || lemmaIn(at(i - 1), "καί")) &&
    noPost(x) &&
    inCl(y1) &&
    isParticiple(y1) &&
    caseOf(y1) === "N" &&
    numOf(y1) === "S" &&
    genOf(y1) === "M" &&
    tagField(tp(y1), "tense") === "P" &&
    u(y1, "before") === false
  ) {
    const xs = lsc(orig, i, uPlus(x, { subj: "", before: "[there]" }));
    return [lsc(xs, i + 1, uPlus(y1 as Unit, { before: "[one]" })), i + 1];
  }
  const impersonal = number === "S" ? field(unitSense(env, x), "subject") : false;
  const v: string | F =
    nominativeAfter && lemmaIn(x, "γίνομαι")
      ? genderPronoun(s)
      : nominativeAfter || neuterBefore
        ? ""
        : impersonal !== false && !(T(u(x, "subject-before")) && !imper)
          ? // (ἐγενήθη ἠτιμωμένη "she came to be disgraced": a nominative
            // participle or adjective right after it beats "it")
            (copula &&
              (() => {
                const y = at(i + 1);
                return (
                  inCl(y) &&
                  (isParticiple(y) || is(y, "A")) &&
                  !isNumeral(y) &&
                  caseOf(y) === "N" &&
                  numOf(y) === "S" &&
                  ["M", "F"].includes(genOf(y) as string) &&
                  // (not πᾶς ὁ βλέπων, ὅμοιός σοι, ἄλλος θεός)
                  !lemmaIn(y, "πᾶς", "ὅμοιος") &&
                  !(at(i + 2) && caseOf(at(i + 2)) === "N" && isNominal(at(i + 2))) &&
                  genderPronoun(y)
                );
              })()) ||
            impersonal
          : // καὶ ἔσται ὅταν ... "and it will be whenever"
            number === "S" &&
              lemmaIn(x, "εἰμί") &&
              !T(u(x, "neg")) &&
              at(i + 1) &&
              lemmaIn(at(i + 1), "ὅταν", "ἐάν", "ὡς", "ἡνίκα", "ἐπάν", "ὅτε")
            ? "it"
            : T(u(x, "kai-joined")) && !imper
              ? ""
              : (T(u(x, "subject-before")) ||
                    // (ὅστις τὸ ῥῆμα ... δυνήσεται: a nominative relative of
                    // its number before it is the subject)
                    before.some(
                      (y) =>
                        is(y, "R") &&
                        caseOf(y) === "N" &&
                        ["M", "F"].includes(genOf(y) as string) &&
                        numOf(y) === number
                    )) &&
                  !imper
                ? ""
                : subj !== false
                  ? subj
                  : c.genderCue() || "he/she/it";
  // ὅτι ἅγιοί εἰσιν "that they are holy", ὅτι συντετελεσμένον ἦν "that
  // he/she/it was completed": with no subject, a predicate adjective or
  // participle right before the copula goes after it (round 7, R7.2/R7.3)
  const a = at(i - 1);
  if (
    copula &&
    !imper &&
    !wish &&
    i - 1 >= clauseStart &&
    a &&
    (is(a, "A") || isParticiple(a)) &&
    (caseOf(a) === "N" || (caseOf(a) === "A" && genOf(a) === "N" && !T(u(a, "case-fixed")))) &&
    !isNumeral(a) &&
    !lemmaIn(a, ...NOT_PREDICATE, "σός", "ἐμός", "ἡμέτερος", "ὑμέτερος") &&
    !T(u(a, "moved")) &&
    !T(u(a, "phrase")) &&
    noPost(a) &&
    !(is(at(i - 2), "T") && agree(at(i - 2), a)) &&
    !lemmaIn(at(i - 2), "καί", "ἤ") &&
    !(is(at(i - 2), "N", "A") && agree(at(i - 2), a)) &&
    (numOf(a) === (number === false ? "S" : number) || isNeuterPlural(a)) &&
    // (not before a headless relative, its subject: ὅτι θαυμαστά ἐστιν ἃ ...)
    !is(at(i + 1), "R") &&
    // (nor with a subject after it: Ἔρημος ἔσται πᾶσα ἡ γῆ; nor γινομένη
    // ἐγενήθη; nor a predicate after it: ἱμάτιον ... πεφυρμένον οὐκ ἔσται
    // καθαρόν)
    !take(after, untilKai(after)).some((y) => isNom(y, true)) &&
    !after
      .slice(0, 1)
      .some(
        (y) =>
          (is(y, "A", "N") &&
            (caseOf(y) === "N" ||
              (caseOf(y) === "A" && genOf(y) === "N" && !T(u(y, "case-fixed"))))) ||
          (is(y, "A") && caseOf(y) === "A" && !T(u(y, "case-fixed")) && !isNumeral(y))
      ) &&
    !lemmaIn(a, lemma(x) as string) &&
    !is(phraseBefore(orig, i - 1), "PREP")
  ) {
    // (past a negation, which joins the verb: οὐκ ἐξαίρετοι ἔσονται "they
    // will not be exempt")
    const ng = lemmaIn(at(i - 2), "οὐ") && i - 2 >= clauseStart && !T(u(x, "neg"));
    const t = ng ? i - 2 : i - 1;
    const first = orig[t];
    // (a neuter subject before it: ὧν τὰ βέλη ὀξέα ἐστίν "the shafts are keen")
    const neutSubj = range(i - 1 - clauseStart, clauseStart).find(
      (k) =>
        is(at(k), "N") &&
        genOf(at(k)) === "N" &&
        caseOf(at(k)) === "A" &&
        !T(u(at(k), "case-fixed")) &&
        !is(phraseBefore(orig, k), "PREP") &&
        !governedBy(orig, k)
    );
    // (the adjective was the neuter that took the pronoun away: μάταιά ἐστιν "they are vain")
    const v2 =
      neutSubj !== undefined
        ? ""
        : v === "" &&
            !T(u(x, "kai-joined")) &&
            !T(u(x, "subject-before")) &&
            !range(i - 1 - clauseStart, clauseStart).some((k) => isNom(at(k), false))
          ? isNeuterPlural(a)
            ? "they"
            : personalSubject(person, number) || "he/she/it"
          : v;
    const xv = uPlus(ng ? uPlus(mergeRefs(orig[i - 2], x), { neg: true }) : x, {
      subj: v2,
      speech: T(u(x, "speech")) || T(u(first, "speech")),
      cap: T(u(x, "cap")) || T(u(first, "cap")),
      ...((v2 === "they" && v !== "they" && number === "S") ||
      (neutSubj !== undefined && isNeuterPlural(at(neutSubj)) && number === "S")
        ? { "agree-number": "P" }
        : {}),
    });
    const moved = orig.slice(ng ? i - 1 : t, i).map((y) => uPlus(y, { speech: false, cap: false }));
    return [[...take(orig, t), xv, ...moved, ...orig.slice(i + 1)], ng ? i : i + 1];
  }
  return [lsc(orig, i, uPlus(x, { subj: v })), i + 1];
}

// ---- English for one unit ---------------------------------------------------------------

/** `be-form` */
function beForm(tense: "present" | "past", person: string, number: string): string {
  if (tense === "present") {
    if (person === "1" && number === "S") return "am";
    if (person === "3" && number === "S") return "is";
    return "are";
  }
  return (person === "1" || person === "3") && number === "S" ? "was" : "were";
}

/** The non-empty strings of PARTS (false and "" left out; anything else is an error, as in Guile). */
function nonEmpty(parts: unknown[]): string[] {
  return parts.filter((s) => s !== false && str(s) !== "") as string[];
}

/** `split-first`: (first-word . rest) of S. */
function splitFirst(s: string): [string, string] {
  const i = s.indexOf(" ");
  return i >= 0 ? [s.slice(0, i), s.slice(i + 1)] : [s, ""];
}

/** English for a verb unit: [let-part, rest], LET-PART "let" for a third person imperative, else false. */
type VerbEnglish = [string | F, string];

/** `verb-english`: the verb phrase words for verb unit X. */
function verbEnglish(env: Env, x: Unit): VerbEnglish {
  const sense = unitSense(env, x);
  const [head, tail, past, pp] = verbBase(sense);
  const t = tp(x);
  const tense0 = tagField(t, "tense");
  const voice = tagField(t, "voice");
  const m = tagField(t, "mood");
  const tp0 = tagField(t, "person");
  const person = tp0 === false ? "3" : tp0;
  // τὰ ἔντερα συνεστρέφετο: a singular verb with a neuter plural subject is plural
  const an = u(x, "agree-number");
  const tn = tagField(t, "number");
  // (an override's subject "they" on a singular verb: "they were", not "they was")
  const number = an !== false ? an : u(x, "subject") === "they" ? "P" : tn !== false ? tn : "S";
  const be = head === "be";
  // (a sense rendered active keeps a true passive: one with ὑπό + genitive,
  // οἱ λελυτρωμένοι ὑπὸ Κυρίου "redeemed by the lord"; a neuter perfect
  // participle, a thing acted on, τὰ κεκρυμμένα "the hidden [things]")
  const truePassive =
    T(u(x, "true-passive")) ||
    (m === "P" && (tense0 === "R" || tense0 === "L") && genOf(x) === "N");
  const passive = voice === "P" && (!isActiveVoice(sense, tense0) || truePassive) && !be;
  const neg = T(u(x, "neg"));
  // (ἔοικα too, a perfect with a present sense: ὡς ἔοικεν "as it is likely")
  const oida = lemmaIn(x, "οἶδα", "ἔοικα");
  const tense = oida && tense0 === "R" ? "P" : oida && tense0 === "L" ? "A" : tense0;
  // (a negation supplied across καί: "may [not] come to be", negationAcrossKai)
  const not = T(u(x, "neg-supplied")) ? "[not]" : neg ? "not" : false;
  const subj = u(x, "subj");
  // no-tail: the particle ("out" of "send out") goes after the object pronoun
  const w = (...parts: unknown[]): string =>
    nonEmpty([
      ...parts,
      T(u(x, "no-tail")) ? "" : T(u(x, "no-prep")) ? tail.split(" ").slice(0, -1).join(" ") : tail,
    ]).join(" ");
  const negAux = (aux: string, ...rest: unknown[]): string => w(aux, not, ...rest);
  const simple = (form: string, doForm: string): string =>
    // one-word finite form; negation and a question take do-support
    // (ποιέω "do" in a question not inverted: "what did?", not "what did do?")
    (neg || T(u(x, "question"))) &&
    !(head === "do" && !neg && !T(u(x, "let-rest")) && !(typeof subj === "string" && subj !== ""))
      ? w(doForm, not, head)
      : w(form);
  const participial = (): string => {
    if (tense === "A") return passive ? w(not, "having been", pp) : w(not, "having", pp);
    if (tense === "R") return passive ? w(not, pp) : w(not, "having", pp);
    // (a future passive stays passive: ποιηθησόμενον "about to be done")
    if (tense === "F") return passive ? w(not, "about to be", pp) : w(not, "about to", head);
    return passive ? w(not, "being", pp) : w(not, englishIng(head));
  };
  const infinitival = (): string => {
    if (T(u(x, "gerund"))) return passive ? w("being", pp) : w(not, englishIng(head));
    if (tense === "R") return w(not, "to have", passive ? "been" : false, pp);
    return passive ? w(not, "to be", pp) : w(not, "to", head);
  };
  const baseForm = (): string => (passive ? w("be", pp) : w(head));
  // (a doubled οὐ unrendered: οὐδὲ ἰατροὶ οὐ μὴ ἀναστήσουσιν "will raise at all")
  const will = neg ? "will not" : "will";
  const atAll = T(u(x, "at-all-after")) ? "" : " at all";
  // οὐδὲ μή / οὐ μή with a future indicative too
  if (T(u(x, "nor")) && (m === "I" || m === "S" || m === "O")) {
    return [
      false,
      passive ? w("nor at all will", subj, "be", pp) : w("nor at all will", subj, head),
    ];
  }
  if (T(u(x, "no-longer"))) {
    return [false, (passive ? w("will no longer be", pp) : w("will no longer", head)) + atAll];
  }
  if (T(u(x, "at-all")) && m === "I") {
    return [false, (passive ? w(will, "be", pp) : w(will, head)) + atAll];
  }
  if (m === "P") return [false, participial()];
  if (m === "N") return [false, infinitival()];
  if (m === "M") {
    if (person === "3") {
      if (T(u(x, "let-rest"))) return ["let", passive ? w("be", pp) : w(head)];
      return ["let", passive ? w(not, "be", pp) : w(not, head)];
    }
    return [false, neg ? (passive ? w("do not be", pp) : w("do not", head)) : baseForm()];
  }
  if (m === "S" || m === "O") {
    if (T(u(x, "nor")))
      return [
        false,
        passive ? w("nor at all will", subj, "be", pp) : w("nor at all will", subj, head),
      ];
    if (T(u(x, "at-all"))) return [false, (passive ? w(will, "be", pp) : w(will, head)) + atAll];
    if (neg && T(u(x, "hortatory"))) return [false, w("not", head)];
    // υἱέ, μή σε πλανήσωσιν "son, let them not lead you astray"
    if (T(u(x, "let-prohibit"))) {
      if (T(u(x, "let-rest"))) return ["let", passive ? w("be", pp) : w(head)];
      return ["let", passive ? w(not, "be", pp) : w(not, head)];
    }
    if (T(u(x, "would")) && m === "O")
      return [false, passive ? w("would", not, "be", pp) : w("would", not, head)];
    if (T(u(x, "may")) || m === "O")
      return [false, passive ? w("may", not, "be", pp) : w("may", not, head)];
    // a deliberative question: Μὴ κρύψω ἐγώ "Shall I hide"
    if (T(u(x, "yn-question")) || T(u(x, "question"))) {
      return [false, passive ? w("shall", not, "be", pp) : w("shall", not, head)];
    }
    // ἐὰν μὴ ᾖ "if he/she/it not be" (a prohibition stays "do not be")
    if (be && neg && !T(u(x, "prohibit"))) return [false, w("not", head)];
    // (μὴ πτοηθῆτε "do not be terrified": a passive prohibition takes "do")
    // (ὃς ἂν μὴ ἔλθῃ "who ever does not come": a third singular that is no
    // prohibition takes "does", not the command's "do", R12)
    const doNot = neg
      ? person === "3" && number === "S" && !T(u(x, "prohibit"))
        ? "does not"
        : "do not"
      : false;
    return [false, passive ? w(T(u(x, "prohibit")) ? doNot : not, "be", pp) : w(doNot, head)];
  }
  if (T(u(x, "would"))) {
    // ἄν + past indicative: "would have sent", "would be sending"
    if (tense === "I") {
      if (be) return [false, negAux("would", "be")];
      if (passive) return [false, negAux("would", "be being", pp)];
      return [false, negAux("would", "be", englishIng(head))];
    }
    return [false, passive ? negAux("would", "have been", pp) : negAux("would", "have", pp)];
  }
  switch (tense) {
    case "P":
      if (be) return [false, negAux(beForm("present", person, number))];
      if (passive) return [false, negAux(beForm("present", person, number), pp)];
      if (person === "3" && number === "S") return [false, simple(englishS3(head), "does")];
      return [false, simple(head, "do")];
    case "I":
      // a state, "be able": the imperfect is "was able"
      if (be) return [false, negAux(beForm("past", person, number))];
      if (passive) return [false, negAux(beForm("past", person, number), "being", pp)];
      return [false, negAux(beForm("past", person, number), englishIng(head))];
    case "F":
      if (be) return [false, negAux("will", "be")];
      if (passive) return [false, negAux("will", "be", pp)];
      return [false, negAux("will", head)];
    case "R": {
      const aux = person === "3" && number === "S" ? "has" : "have";
      return [false, passive ? negAux(aux, "been", pp) : negAux(aux, pp)];
    }
    case "L":
      return [false, passive ? negAux("had", "been", pp) : negAux("had", pp)];
    default:
      if (be) return [false, negAux(beForm("past", person, number))];
      if (passive) return [false, negAux(beForm("past", person, number), pp)];
      return [false, simple(past, "did")];
  }
}

/** `reflexive-english` */
function reflexiveEnglish(x: Unit): string {
  const t = tp(x);
  const person = tagField(t, "person");
  const n = tagField(t, "number");
  const g = tagField(t, "gender");
  const ante = u(x, "ante");
  if (person === "1") return n === "P" ? "ourselves" : "myself";
  if (person === "2") return n === "P" ? "yourselves" : "yourself";
  if (n === "P") return "themselves";
  if (ante === "thing") return "itself";
  if (ante === "open" && g === "F") return "herself/itself";
  if (ante === "open" && g !== "N") return "himself/itself";
  if (isMnAmbiguousUnit(x) && ante === "person") return "himself";
  if (isMnAmbiguousUnit(x)) return "himself/itself";
  if (g === "F") return "herself";
  if (g === "N") return "itself";
  return "himself";
}

function isMnAmbiguousUnit(x: Unit): boolean {
  const c = caseOf(x);
  const g = genOf(x);
  return (c === "G" || c === "D") && (g === "M" || g === "N") && numOf(x) === "S";
}

/** `noun-english`: a noun's gloss, plural by its (plural ...) field, the rules, or a listed gloss. */
function nounEnglish(sense: Sense | F, number: string | F): string {
  const g = gloss1(sense);
  if (number === "P" && g !== "") {
    const pf = field(sense, "plural");
    const pl = pf !== false ? str(pf) : englishPlural(g);
    const listed = glossList(sense).find((s) => stringDowncase(str(s)) === stringDowncase(pl));
    return listed !== undefined ? (listed as string) : pl;
  }
  return g;
}

/**
 * `unit-english`: the English of unit X itself, without helper or subject
 * pronoun; for a verb [let-part, rest].
 */
function unitEnglish(env: Env, x: Unit): string | VerbEnglish {
  const sense = unitSense(env, x);
  const fixed = u(x, "fixed");
  if (fixed !== false) return fixed;
  if (!sense) return "{" + (u(x, "greek") as string) + "}";
  if (is(x, "V")) return verbEnglish(env, x);
  if (is(x, "T")) {
    const role = u(x, "role");
    if (role === "the") return "the";
    if (role === "the-one")
      return (
        "the [" +
        (genOf(x) === "N" || T(u(x, "the-thing")) ? "thing" : "one") +
        (numOf(x) === "P" ? "s" : "") +
        "]"
      );
    if (role === "pronoun")
      return numOf(x) === "P" ? "they" : genOf(x) === "F" ? "she" : genOf(x) === "N" ? "it" : "he";
    return "";
  }
  const g1 = gloss1(sense);
  if (g1 === "") return "";
  if (is(x, "N")) return nounEnglish(sense, numOf(x));
  // the intensive: "yourselves"; standing for the verb's subject, "you yourselves"
  if (is(x, "P", "A") && T(u(x, "intensive-person"))) {
    const ip = u(x, "intensive-person") as string;
    const r = reflexiveEnglish(uPlus(x, { tp: { ...(tp(x) || {}), person: ip } as Unit["tp"] }));
    return T(u(x, "intensive-subject")) ? str(personalSubject(ip, numOf(x))) + " " + r : r;
  }
  if (is(x, "P")) return lemmaIn(x, "αὐτός", "ἐγώ", "σύ") ? pronounEnglish(x) : g1;
  if (is(x, "F")) return reflexiveEnglish(x);
  if (is(x, "D")) {
    if (numOf(x) === "P") {
      const g = glossList(sense);
      return str(g.length > 1 ? g[1] : g[0]);
    }
    return g1;
  }
  // μικρὸν ὅσον ὅσον "small as much as as much as": a singular ὅσος is a
  // quantity, its gloss list's "as much as"; the plural "as many as" (#277)
  if (lemmaIn(x, "ὅσος") && numOf(x) === "S" && glossList(sense).includes("as much as"))
    return "as much as";
  // ὅς: "who"/"whom" when its nearest agreeing noun is a person, else "which"
  if (is(x, "R"))
    return lemmaIn(x, "ὅς") && T(u(x, "person-ante")) ? (caseOf(x) === "N" ? "who" : "whom") : g1;
  if (is(x, "I"))
    // (τίνα, ἐπὶ τίνα "upon whom", τίνι "to whom"; τίς of a thing "what")
    return lemmaIn(x, "τίς") && sense.sense === "who"
      ? genOf(x) === "N" || T(u(x, "tis-what"))
        ? "what"
        : caseOf(x) === "N"
          ? "who"
          : "whom"
      : g1;
  if (is(x, "A")) {
    const degree = tagField(tp(x), "degree");
    // (a gloss already superlative, "most high" or πλεῖστα "most", is not doubled)
    if (degree === "S") return g1 === "most" || g1.startsWith("most ") ? g1 : "most " + g1;
    if (degree === "C") {
      const c = field(sense, "comparative");
      if (c !== false) return c as string;
      return g1.endsWith("er") || g1 === "more" || g1.startsWith("more ") ? g1 : "more " + g1;
    }
    // ὕδωρ πολύ "much water": singular πολύς takes its gloss list's "much"
    if (
      lemmaIn(x, "πολύς") &&
      numOf(x) === "S" &&
      !T(u(x, "count-noun")) &&
      glossList(sense).includes("much")
    )
      return "much";
    // οἱ ὑπεναντίοι "the adversaries": a plural adjective whose sense lists a
    // plural form of its gloss (not beside its noun, nor a possessive adjective);
    // a (plural ...) field gives it, as for a noun (οἱ Ἰουδαῖοι "the Ioudaioi")
    const tag = u(x, "tag");
    const pf = field(sense, "plural");
    const pl =
      numOf(x) === "P" && !T(u(x, "has-noun")) && !(typeof tag === "string" && tag.startsWith("S-"))
        ? pf !== false
          ? str(pf)
          : englishPlural(g1)
        : false;
    return pl !== false && glossList(sense).some((s) => s === pl) && pl !== g1 ? pl : g1;
  }
  return g1;
}

/** `punct-english`: Greek punctuation as English (· is ;, ; is ?). */
function punctEnglish(p: string): string {
  return Array.from(p, (c) => (c === "·" ? ";" : c === ";" ? "?" : c)).join("");
}

/** `capitalize-text`: S with its first letter uppercased. */
function capitalizeText(s: string): string {
  const cs = Array.from(s);
  const i = cs.findIndex(isCharAlphabetic);
  if (i < 0) return s;
  cs[i] = charUpcase(cs[i]);
  return cs.join("");
}

/** A piece of a span's English: its text, refs, whether it opens speech, whether it is an article's. */
interface Piece {
  text: string;
  refs: Ref[];
  speech: boolean;
  prefix: boolean;
  /** an empty piece that joins the piece before it (πρὶν ἤ: ἤ with "before") */
  back?: boolean;
}

/** A generated segment: its English and its refs. */
export type Seg = [string, ...Ref[]];

const HELPER_PRONOUNS = [
  "him/it",
  "his/its",
  "himself/itself",
  "him",
  "her",
  "it",
  "them",
  "his",
  "its",
  "he/it",
  "her/it",
  "her/its",
  "herself/itself",
  "herself",
  "himself",
  "itself",
];

/**
 * `span->segments`: SPAN (units in English order) as segments (text ref
 * ...): ref (n sense lemma) or (cont n).
 */
function spanToSegments(env: Env, span0: Unit[], spanCap: boolean): Seg[] {
  // An article's role is its concordance sense.
  let span = span0.map((x) => {
    const role = u(x, "role");
    return is(x, "T") && lemmaIn(x, "ὁ") && role !== false && !T(u(x, "sense"))
      ? uPlus(x, {
          refs: (u(x, "refs") as Ref[]).map((r) =>
            r.kind === "word" ? { ...r, sense: role === "the-one" ? "the" : role } : r
          ),
        })
      : x;
  });
  // Direct speech opens at the first English word of its clause, also when
  // the opening Greek word moved.
  for (const s of span.filter((x) => T(u(x, "speech")))) {
    const sIdx = u(s, "idx") as number;
    const k = indexWhere(span, (y) => u(y, "idx") !== false && (u(y, "idx") as number) >= sIdx);
    if (k !== false && u(span[k], "idx") !== sIdx) {
      span = span.map((y, j) =>
        j === k
          ? uPlus(y, { speech: true, cap: true })
          : u(y, "idx") === sIdx
            ? uPlus(y, { speech: false })
            : y
      );
    }
  }
  const words = span.filter(
    (x) => !(T(u(x, "let-marker")) || T(u(x, "tail-piece")) || T(u(x, "supplied-piece")))
  );
  const greekOrder = [...words].sort((a, b) => (u(a, "idx") as number) - (u(b, "idx") as number));
  const firstGreek = listRef(greekOrder, 0);
  // (only the span's last Greek word has punctuation, but a merged unit may
  // carry it from further on)
  const lastPunct = [...greekOrder].reverse().find((y) => {
    const p = u(y, "post");
    return (p === false ? "" : p) !== "";
  });
  const punct = punctEnglish(lastPunct ? (u(lastPunct, "post") as string) : "");
  const pieces: Piece[] = span.flatMap((x, k) => {
    let e: string | VerbEnglish;
    if (T(u(x, "question-aux"))) {
      // with a pronoun subject after the auxiliary: "Of whom are you daughter?"
      const verb = u(x, "verb") as Unit;
      const ve = unitEnglish(env, verb);
      // (a verb with no sense has a string, "{ἐτόλμησεν}", and no auxiliary:
      // the verb shows as unknown and `check` reports the missing sense)
      if (!Array.isArray(ve)) return [];
      const aux = splitFirst(ve[1])[0];
      const s = u(verb, "subj");
      e = typeof s === "string" && s !== "" ? aux + " " + s : aux;
    } else if (T(u(x, "let-marker")))
      e = T(u(x, "wish")) ? "may" : T(u(x, "neg")) ? "let not" : "let";
    else if (T(u(x, "tail-piece")) || T(u(x, "supplied-piece"))) e = u(x, "text") as string;
    else e = unitEnglish(env, x);
    // an infinitive's noun subject: "after Lot's being separated"
    if (T(u(x, "poss-s")) && typeof e === "string" && e !== "") {
      e = e + (numOf(x) === "P" && e.endsWith("s") ? "'" : "'s");
    }
    const speech =
      T(u(x, "speech")) && T(u(x, "cap")) && u(x, "idx") !== u(firstGreek, "idx") && k > 0;
    const helper = str(u(x, "helper"));
    // a crasis with καί takes its helper after "and": κἀκείνοις "and to those"
    const crasis =
      helper !== "" &&
      String(lemma(x)).startsWith("κἀ") &&
      typeof e === "string" &&
      e.startsWith("and ");
    const compose = (core: unknown, subj: unknown): string =>
      crasis && core === e && subj === false && u(x, "before") === false
        ? nonEmpty([u(x, "pre"), "and", helper, (e as string).slice(4)]).join(" ")
        : nonEmpty([u(x, "pre"), helper, helper !== "" ? u(x, "before") : false, subj, core]).join(
            " "
          );
    // a kept capital is the word's, not its helper's ("of Most high")
    const lead = nonEmpty([u(x, "pre"), helper]).join(" ");
    const keepCap = (t: string): string =>
      lead !== "" && t.startsWith(lead + " ")
        ? lead + " " + capitalizeText(t.slice(lead.length + 1))
        : capitalizeText(t);
    const mk = (text: string, refs: Ref[]): Piece => ({
      text: T(u(x, "keep-cap")) && refs.length > 0 ? keepCap(text) : text,
      refs,
      speech,
      prefix: is(x, "T") && refs.length > 0,
      back: lemmaIn(x, "ἤ") && u(x, "sense") === "prin-phrase",
    });
    const refs = u(x, "refs") as Ref[];
    const subj = u(x, "subj");
    const main = ((): Piece[] => {
      const english = u(x, "english");
      if (english !== false) {
        // an (english ...) override of a pronoun keeps its case helper
        const h = is(x, "P", "F") && HELPER_PRONOUNS.includes(english as string) ? helper : "";
        // with the override's own subject on a verb: "he/she/it" + its English
        const os = u(x, "subject");
        let t =
          is(x, "V") && typeof os === "string" && os !== ""
            ? os + " " + str(english)
            : str(english);
        const b = helper !== "" ? u(x, "before") : false;
        if (b !== false) t = str(b) + " " + t;
        if (!(h === "" || t.startsWith(h + " ") || h === t)) t = h + " " + t;
        return [mk(t, refs)];
      }
      if (T(u(x, "tail-piece"))) return [mk(e as string, [{ kind: "cont", n: u(x, "n") }])];
      if (T(u(x, "supplied-piece"))) return [mk(e as string, [])];
      if (Array.isArray(e)) {
        const [lead, rest] = e;
        if (T(u(x, "let-rest"))) {
          // (a wish's "may" went before its subject: "may my soul not come")
          return [
            mk(
              T(u(x, "question-rest")) || (T(u(x, "wish")) && rest.startsWith("may "))
                ? splitFirst(rest)[1]
                : rest,
              [
                ...(T(u(x, "wish")) || T(u(x, "question-rest")) ? refs.filter(isNegRef) : []),
                { kind: "cont", n: u(x, "n") },
              ]
            ),
          ];
        }
        // a wish with a pronoun subject: "May it not come to be"
        if (T(u(x, "wish")) && typeof subj === "string" && subj !== "" && rest.startsWith("may ")) {
          return [mk(compose("may " + subj + " " + splitFirst(rest)[1], false), refs)];
        }
        // ποῦ εἶ: "where are you" (auxiliary, subject, rest)
        if (T(u(x, "question"))) {
          const ar = splitFirst(rest);
          if (T(u(x, "nor-plain"))) {
            // "nor did they hope"; with no pronoun subject "nor hoped"
            if (typeof subj === "string" && subj !== "")
              return [mk(compose(nonEmpty(["nor", ar[0], subj, ar[1]]).join(" "), false), refs)];
            const plain = unitEnglish(env, uPlus(x, { question: false }));
            const pr = Array.isArray(plain) ? plain[1] : plain;
            return [mk(compose("nor " + pr, false), refs)];
          }
          return [mk(compose(nonEmpty([ar[0], subj, ar[1]]).join(" "), false), refs)];
        }
        if (lead === "let") {
          const obj =
            numOf(x) === "P"
              ? "them"
              : subj === "he"
                ? "him"
                : subj === "she"
                  ? "her"
                  : subj === "he/she/it"
                    ? "him/her/it"
                    : subj === false
                      ? "it"
                      : subj;
          return [
            mk(compose(["let", obj, rest].filter((s) => str(s) !== "").join(" "), false), refs),
          ];
        }
        return [
          mk(
            compose(
              T(u(x, "hortatory")) ? "let us " + rest : rest,
              !T(u(x, "hortatory")) && !T(u(x, "nor")) ? subj : false
            ),
            refs
          ),
        ];
      }
      return [mk(compose(e, false), refs)];
    })();
    // (a participle subject's "'s" on its last piece: "the [one] heading's entering")
    const mainS =
      T(u(x, "poss-s")) && typeof e !== "string" && main.length > 0
        ? main.map((pc, j) =>
            j === main.length - 1 && pc.text !== ""
              ? { ...pc, text: pc.text + (numOf(x) === "P" && pc.text.endsWith("s") ? "'" : "'s") }
              : pc
          )
        : main;
    const all = [
      // a supplied word before the word goes after its case helper: "of [the] lord"
      ...(T(u(x, "before")) && helper === "" ? [mk(str(u(x, "before")), [])] : []),
      ...mainS,
      ...(T(u(x, "after")) ? [mk(str(u(x, "after")), [])] : []),
    ];
    // only the first piece opens direct speech
    return all.map((p, j) => (j === 0 ? p : { ...p, speech: false }));
  });
  // Empty pieces (unrendered words) join the next piece, else the last; an
  // article's "the" (with its helper) joins its noun: "of the waters".
  const merged: Piece[] = [];
  let carry: Ref[] = [];
  let text = "";
  let sp = false;
  for (let pi = 0; pi < pieces.length; pi++) {
    const p = pieces[pi];
    const more = pi + 1 < pieces.length;
    if (stringTrimBoth(p.text) === "" && p.back && merged.length > 0 && carry.length === 0) {
      const last = merged[merged.length - 1];
      merged[merged.length - 1] = { ...last, refs: [...last.refs, ...p.refs] };
    } else if (stringTrimBoth(p.text) === "") {
      carry = [...carry, ...p.refs];
      sp = sp || p.speech;
    } else if (
      p.refs.length === 0 &&
      carry.length > 0 &&
      more &&
      text === "" &&
      p.text.startsWith("[")
    ) {
      // a supplied word ("[the]") passes the carried Greek on to the next word
      merged.push({ ...p, speech: sp || p.speech });
      text = "";
      sp = false;
    } else if (p.prefix && more) {
      carry = [...carry, ...p.refs];
      text = stringTrimBoth(text + " " + p.text);
      sp = sp || p.speech;
    } else {
      merged.push({
        ...p,
        refs: [...carry, ...p.refs],
        speech: sp || p.speech,
        text: stringTrimBoth(text + " " + p.text),
      });
      carry = [];
      text = "";
      sp = false;
    }
  }
  if (carry.length > 0 && merged.length > 0) {
    const last = merged[merged.length - 1];
    merged[merged.length - 1] = {
      ...last,
      refs: [...last.refs, ...carry],
      text: stringTrimBoth(last.text + " " + text),
    };
  }
  const n = merged.length;
  return merged.map((p, k): Seg => {
    let t = p.text;
    if ((k === 0 && spanCap) || p.speech) t = capitalizeText(t);
    if (k + 1 < n && merged[k + 1].speech) t = t + ",";
    if (k === n - 1) t = t + punct;
    return [t, ...p.refs];
  });
}

/**
 * ἐγὼ δὲ ἄλογός εἰμι "But I am speechless": an anarthrous nominative
 * adjective right before a first or second person εἰμί (no imperative) goes
 * after it; the subject is the ending or a pronoun before it.
 */
function firstSecondPredicates(span0: Unit[]): Unit[] {
  let span = span0;
  for (let i = 1; i < span.length; i++) {
    const x = span[i];
    const adj = span[i - 1];
    const before = i > 1 ? span[i - 2] : false;
    if (
      lemmaIn(x, "εἰμί") &&
      isFinite(x) &&
      mood(x) !== "M" &&
      ["1", "2"].includes(tagField(tp(x), "person") as string) &&
      is(adj, "A") &&
      caseOf(adj) === "N" &&
      numOf(adj) === numOf(x) &&
      !T(u(adj, "moved")) &&
      !isNumeral(adj) &&
      // (not a possessive adjective: Σός εἰμι ἐγώ "Your I am")
      !lemmaIn(adj, "πᾶς", "οὐδείς", "οὐθείς", "μηδείς", "σός", "ἐμός", "ἡμέτερος", "ὑμέτερος") &&
      !T(u(adj, "speech")) &&
      !T(u(x, "question")) &&
      noPost(adj) &&
      u(adj, "cl") === u(x, "cl") &&
      // (nor one of two adjectives: Ὅλη καλὴ εἶ)
      !(before && (is(before, "T", "A") || lemmaIn(before, "καί", "οὐ", "μή")))
    ) {
      span = [...span.slice(0, i - 1), x, adj, ...span.slice(i + 1)];
      i++;
    } else if (
      // ἐγὼ δὲ πτωχὸς καὶ πένης εἰμί "But I am poor and needy": two members
      // joined by καί (round 7, R7.3)
      i > 2 &&
      lemmaIn(x, "εἰμί") &&
      isFinite(x) &&
      mood(x) !== "M" &&
      ["1", "2"].includes(tagField(tp(x), "person") as string) &&
      !T(u(x, "question")) &&
      lemmaIn(before, "καί") &&
      is(adj, "A", "N") &&
      is(span[i - 3], "A") &&
      [adj, span[i - 3]].every(
        (y) =>
          caseOf(y) === "N" &&
          numOf(y) === numOf(x) &&
          noPost(y) &&
          !T(u(y, "moved")) &&
          !T(u(y, "speech")) &&
          !isNumeral(y) &&
          u(y, "cl") === u(x, "cl") &&
          !lemmaIn(y, "πᾶς", "οὐδείς", "σός", "ἐμός", "ἡμέτερος", "ὑμέτερος")
      ) &&
      !(i > 3 && is(span[i - 4], "T", "A", "N"))
    ) {
      span = [...span.slice(0, i - 3), x, ...span.slice(i - 3, i), ...span.slice(i + 1)];
      i++;
    }
  }
  return span;
}

/**
 * Pronouns around εἰμί (round 7, R7.2/R7.3): σύ μου εἶ καταφυγή "you are my
 * refuge" (an enclitic genitive before εἰμί is the predicate noun's
 * possessive); οὐκ ἔσῃ αὐτὸν κατεπείγων "you will not be pressing him" (an
 * object pronoun between εἰμί and its participle goes after the participle).
 */
function periphrasticPronouns(span0: Unit[]): Unit[] {
  let span = span0;
  for (let i = 0; i < span.length - 1; i++) {
    const x = span[i];
    if (!(lemmaIn(x, "εἰμί") && isFinite(x) && noPost(x))) continue;
    const g = i > 0 ? span[i - 1] : false;
    const nn = span[i + 1];
    if (
      is(g, "P") &&
      caseOf(g) === "G" &&
      u(g, "role") !== "possessive" &&
      noPost(g) &&
      i >= 2 &&
      is(span[i - 2], "P") &&
      caseOf(span[i - 2]) === "N" &&
      is(nn, "N") &&
      caseOf(nn) === "N" &&
      u(nn, "cl") === u(x, "cl")
    ) {
      const poss = uPlus(g as Unit, { role: "possessive", moved: true, helper: "" });
      span = [...span.slice(0, i - 1), x, poss, ...span.slice(i + 1)];
      continue;
    }
    let k = i + 1;
    while (
      k < span.length &&
      is(span[k], "P") &&
      ["A", "D"].includes(caseOf(span[k]) as string) &&
      u(span[k], "role") !== "possessive" &&
      noPost(span[k])
    )
      k++;
    const pt = span[k];
    if (
      k > i + 1 &&
      pt &&
      isParticiple(pt) &&
      caseOf(pt) === "N" &&
      numOf(pt) === (tagField(tp(x), "number") || "S") &&
      u(pt, "cl") === u(x, "cl")
    ) {
      span = [...span.slice(0, i + 1), pt, ...span.slice(i + 1, k), ...span.slice(k + 1)];
      i = k;
    }
  }
  return span;
}

/**
 * βοηθός μου καὶ ὑπερασπιστής μου σὺ εἶ "you are my helper and my
 * protector": a first or second person εἰμί with its pronoun right before
 * it, after its predicate nouns, goes before them (round 7, R7.3).
 */
function pronounBeforePredicate(span0: Unit[]): Unit[] {
  let span = span0;
  for (let i = 2; i < span.length; i++) {
    const x = span[i];
    const pr = span[i - 1];
    const person = tagField(tp(x), "person") as string;
    if (!(
      lemmaIn(x, "εἰμί") &&
      isFinite(x) &&
      mood(x) !== "M" &&
      ["1", "2"].includes(person) &&
      !T(u(x, "question")) &&
      is(pr, "P") &&
      caseOf(pr) === "N" &&
      tagField(tp(pr), "person") === person &&
      noPost(pr)
    ))
      continue;
    let r = i - 1;
    while (
      r > 0 &&
      u(span[r - 1], "cl") === u(x, "cl") &&
      noPost(span[r - 1]) &&
      ((is(span[r - 1], "N", "A") && caseOf(span[r - 1]) === "N" && !T(u(span[r - 1], "phrase"))) ||
        movedPossessive(span[r - 1]) ||
        u(span[r - 1], "role") === "absorbed" ||
        (lemmaIn(span[r - 1], "καί") && r - 2 >= 0 && caseOf(span[r - 2]) !== false))
    )
      r--;
    // (a whole run of nominatives, opening with one: not a lone καί; and
    // opening its clause: not Γυνὴ ἡ σκληρὰ ἡμέρα ἐγώ εἰμι, Ὡσεὶ κύων ἐγώ εἰμι)
    if (r >= i - 1 || lemmaIn(span[r], "καί") || !span.slice(r, i - 1).some((y) => is(y, "N", "A")))
      continue;
    if (
      r > 0 &&
      u(span[r - 1], "cl") === u(x, "cl") &&
      !(lemmaIn(span[r - 1], ...NOMINAL_OPENERS) || is(span[r - 1], "INJ"))
    )
      continue;
    const first = span[r];
    const moved = [uPlus(pr, { speech: T(u(first, "speech")), cap: T(u(first, "cap")) }), x];
    span = [
      ...span.slice(0, r),
      ...moved,
      uPlus(first, { speech: false, cap: false }),
      ...span.slice(r + 1, i - 1),
      ...span.slice(i + 1),
    ];
    i++;
  }
  return span;
}

/**
 * `lord-possessive`: Κύριος (ὁ) θεὸς αὐτοῦ: the possessive moved before the
 * name phrase goes inside it, "the lord his God", not "his the lord God".
 */
function lordPossessive(span: Unit[]): Unit[] {
  const lordGod = (z: U): RegExpExecArray | null =>
    z && T(u(z, "phrase")) && lemma(z) === "θεός" && typeof u(z, "fixed") === "string"
      ? /^((?:the |\[the\] )?lord) God$/.exec(u(z, "fixed") as string)
      : null;
  // (past the article it absorbed: τῷ κυρίῳ θεῷ ὑμῶν)
  const after = (k: number): number => {
    let j = k + 1;
    while (
      j < span.length &&
      is(span[j], "T") &&
      ["absorbed", "unrendered"].includes(u(span[j], "role") as string)
    )
      j++;
    return j;
  };
  const i = span.findIndex(
    (y, k) => u(y, "role") === "possessive" && T(u(y, "moved")) && lordGod(span[after(k)]) !== null
  );
  if (i < 0) return span;
  const y = span[i];
  const zi = after(i);
  const z = span[zi];
  const refs = u(z, "refs") as Ref[];
  const lord = uPlus(z, {
    fixed: (lordGod(z) as RegExpExecArray)[1],
    refs: refs.slice(0, -1),
    helper: u(y, "helper") as string,
    cap: T(u(y, "cap")) || T(u(z, "cap")),
    speech: T(u(y, "speech")) || T(u(z, "speech")),
    post: "",
  });
  const god = uPlus(z, {
    fixed: "God",
    refs: refs.slice(-1),
    helper: "",
    cap: false,
    speech: false,
  });
  return lordPossessive([
    ...span.slice(0, i),
    ...span.slice(i + 1, zi),
    lord,
    uPlus(y, { helper: "", cap: false, speech: false }),
    god,
    ...span.slice(zi + 1),
  ]);
}

/**
 * Object pronouns right before a finite verb go after it (and after its
 * subject pronoun): ἐγώ σε αὐξανῶ "I will grow you", ἵνα σε περιλάβῃ "so
 * that he/she/it may embrace you" (round 5, R5.6). Not a preposition's,
 * an infinitive's or a participle's pronoun, nor one opening speech.
 */
function objectPronounsAfter(span0: Unit[]): Unit[] {
  let span = span0;
  for (let i = 1; i < span.length; i++) {
    const x = span[i];
    if (!isFinite(x) || u(x, "cl") === false) continue;
    let k = i;
    for (;;) {
      const y = k > 0 ? span[k - 1] : false;
      if (
        y &&
        is(y, "P") &&
        ["A", "D"].includes(caseOf(y) as string) &&
        !["possessive", "inf-subject"].includes(u(y, "role") as string) &&
        u(y, "cl") === u(x, "cl") &&
        // (αὐτὸ συμπροσέσται: a neuter may be the subject; not after a
        // nominative noun: πῦρ αὐτὸ ἀναλώσῃ "fire consume it")
        !(
          genOf(y) === "N" &&
          caseOf(y) === "A" &&
          !(k > 1 && is(span[k - 2], "N") && caseOf(span[k - 2]) === "N")
        ) &&
        !T(u(y, "speech")) &&
        !T(u(y, "moved")) &&
        // (Κύριον αὐτὸν ἁγιάσατε: an intensive "himself" stays by its noun)
        u(y, "sense") !== "intensive" &&
        noPost(y)
      )
        k--;
      else break;
    }
    const w = k > 0 ? span[k - 1] : false;
    if (
      k === i ||
      (w &&
        (is(w, "PREP") ||
          isInfinitive(w) ||
          isParticiple(w) ||
          // (ἐξαποστείλω σε πορεύσῃ: the verb before's object)
          isFinite(w) ||
          is(w, "T") ||
          // (ὅμοιος αὐτῷ οὐκ ἐγενήθη, δεκτὸν ὑμῖν θύσετε, ἐν πᾶσιν αὐτοῖς:
          // an adjective's dative, but for εἰμί/γίνομαι)
          lemmaIn(w, "ὅμοιος") ||
          // (πάντας αὐτοὺς ἡττήσεις "all them": πᾶς with its pronoun;
          // μήτε ἐμοὶ μήτε αὐτῇ ἔστω: one of a pair)
          (lemmaIn(w, "πᾶς", "ἅπας") && caseOf(w) === caseOf(span[k])) ||
          lemmaIn(w, "μήτε", "οὔτε") ||
          (is(w, "A") && caseOf(span[k]) === "D" && !lemmaIn(x, "εἰμί", "γίνομαι")) ||
          T(u(w, "let-marker")))) ||
      // (μοι μέλλει γίνεσθαι, σε δεῖ παρασκευάσαι, με ἠθέλησαν ἀποκτεῖναι:
      // the infinitive's pronoun; but σοι ἐντέλλομαι ποιεῖν is the verb's)
      (i + 1 < span.length &&
        isInfinitive(span[i + 1]) &&
        lemmaIn(x, "μέλλω", "δεῖ", "θέλω", "βούλομαι", "ζητέω"))
    )
      continue;
    const pron = span.slice(k, i).map((y) => uPlus(y, { moved: true }));
    // (σοὶ δώσω αὐτήν "I will give it to you": a dative after the verb's
    // accusative pronoun)
    const nx = i + 1 < span.length ? span[i + 1] : false;
    const accAfter =
      nx &&
      is(nx, "P") &&
      caseOf(nx) === "A" &&
      u(nx, "role") !== "possessive" &&
      u(nx, "cl") === u(x, "cl") &&
      pron.every((y) => caseOf(y) === "D")
        ? 1
        : 0;
    const capFirst = T(u(span[k], "cap")) || T(u(span[k], "speech"));
    const verb = capFirst
      ? uPlus(x, { cap: true, speech: T(u(span[k], "speech")) || T(u(x, "speech")) })
      : x;
    const pron2 = capFirst
      ? [uPlus(pron[0], { cap: false, speech: false }), ...pron.slice(1)]
      : pron;
    span = [
      ...take(span, k),
      verb,
      ...span.slice(i + 1, i + 1 + accAfter),
      ...pron2,
      ...span.slice(i + 1 + accAfter),
    ];
  }
  return span;
}

/**
 * αἳ τὸ ὄνομά σου οὐκ ἐπεκαλέσαντο "which did not call upon your name": in a
 * clause opened by a nominative relative (its subject), an accusative noun
 * phrase between it and the verb goes after the verb (round 5b, R5.7).
 */
function relativeObjectAfter(span0: Unit[]): Unit[] {
  let span = span0;
  for (let i = 2; i < span.length; i++) {
    const x = span[i];
    if (!isFinite(x)) continue;
    let r = i - 1;
    while (
      r > 0 &&
      u(span[r], "cl") === u(x, "cl") &&
      noPost(span[r]) &&
      (caseOf(span[r]) === "A" ||
        u(span[r], "role") === "possessive" ||
        // (and its genitive: τὸ ῥῆμα τοῦ βασιλέως)
        (caseOf(span[r]) === "G" && is(span[r], "T", "N"))) &&
      is(span[r], "T", "N", "A", "P") &&
      !(is(span[r], "P") && u(span[r], "role") !== "possessive")
    )
      r--;
    const rel = span[r];
    if (
      r === i - 1 ||
      !is(rel, "R") ||
      caseOf(rel) !== "N" ||
      !["M", "F"].includes(genOf(rel) as string) ||
      u(rel, "cl") !== u(x, "cl") ||
      numOf(rel) !== tagField(tp(x), "number") ||
      !span.slice(r + 1, i).some((y) => is(y, "N") && caseOf(y) === "A")
    )
      continue;
    // (after its infinitive: ὅστις τὸ ῥῆμα δυνήσεται γνωρίσαι "who will be
    // able to make known the utterance")
    let e = i + 1;
    while (e < span.length && isInfinitive(span[e]) && u(span[e], "cl") === u(x, "cl")) e++;
    span = [...take(span, r + 1), ...span.slice(i, e), ...span.slice(r + 1, i), ...span.slice(e)];
  }
  // καὶ ταύτην νεφέλη καλύψει "and cloud will cover this": an accusative
  // demonstrative before a nominative subject and its verb is the object
  for (let i = 2; i < span.length; i++) {
    const x = span[i];
    const d = span[i - 2];
    const n = span[i - 1];
    if (
      isFinite(x) &&
      is(d, "D") &&
      caseOf(d) === "A" &&
      // (not a preposition's: ἡ πρὸς τούτους διαθήκη)
      !(i > 2 && is(span[i - 3], "PREP", "T")) &&
      ["M", "F"].includes(genOf(d) as string) &&
      noPost(d) &&
      is(n, "N") &&
      caseOf(n) === "N" &&
      noPost(n) &&
      u(d, "cl") === u(x, "cl") &&
      u(n, "cl") === u(x, "cl")
    )
      span = [...take(span, i - 2), n, x, d, ...span.slice(i + 1)];
  }
  return span;
}

/** `order-span`: one punctuation-delimited span of units in English order. */
/**
 * αὐτῇ τῇ ὥρᾳ ἐκείνῃ "that hour itself": an intensive before its article and
 * noun goes after them (and an agreeing demonstrative or adjective), last of
 * the moves, so the rules before see the Greek order (round 6).
 */
function intensiveAfterNoun(span0: Unit[]): Unit[] {
  let span = span0;
  for (let i = 0; i < span.length; i++) {
    const x = span[i];
    if (!(T(u(x, "intensive-np")) && is(span[i + 1], "T", "D"))) continue;
    // the noun phrase: from the article to the noun, past what moved inside it
    let e = span.findIndex((y, k) => k > i + 1 && k <= i + 4 && is(y, "N") && agree(y, x));
    if (e < 0) continue;
    while (
      e + 1 < span.length &&
      noPost(span[e]) &&
      is(span[e + 1], "D", "A") &&
      agree(span[e + 1], span[e])
    )
      e++;
    const moved = move(span, i, e);
    const first = moved[i];
    span = lsc(
      lsc(moved, e, uPlus(x, { cap: false, speech: false, helper: "", "intensive-np": false })),
      i,
      uPlus(first, {
        cap: T(u(first, "cap")) || T(u(x, "cap")),
        speech: T(u(first, "speech")) || T(u(x, "speech")),
        helper: (u(first, "helper") || u(x, "helper") || "") as string,
      })
    );
  }
  return span;
}

/**
 * καλὰ λίαν "very good", χρηστὰ λίαν "very excellent": λίαν right after an
 * adjective (not a participle) goes before it, last of the moves (#224).
 * After a verb or adverb it stays (ἐλύπησεν ... λίαν, σφόδρα λίαν).
 */
function lianBeforeAdjective(span0: Unit[]): Unit[] {
  let span = span0;
  for (let i = 1; i < span.length; i++) {
    const a = span[i - 1];
    const x = span[i];
    if (!(lemmaIn(x, "λίαν") && is(a, "A") && !isParticiple(a) && noPost(a))) continue;
    span = [
      ...span.slice(0, i - 1),
      uPlus(x, { cap: u(a, "cap"), speech: u(a, "speech"), post: "" }),
      uPlus(a, { cap: false, speech: false, post: u(x, "post") as string }),
      ...span.slice(i + 1),
    ];
  }
  return span;
}

export function orderSpan(env: Env, span: Unit[]): Unit[] {
  return lianBeforeAdjective(supplyCopula(env, intensiveAfterNoun(orderSpanBase(env, span))));
}

/** A supplied linking word an override already gives: the rule leaves its clause alone. */
const LINKING =
  /^\[(am|is|are|was|were|be|will be|it is|it was|is it|there|there is|there was|there are|there were)\]$/i;

/** Words a nominal clause may open with before its subject or predicate. */
const NOMINAL_OPENERS = ["καί", "δέ", "γάρ", "οὖν", "μέν", "ἰδού", "ὅτι", "διότι", "ἀλλά"];

/** Adjectives of quantity or identity, never the predicate of a supplied "[is]". */
const NOT_PREDICATE = [
  "πᾶς",
  "ἅπας",
  "ὅλος",
  "μόνος",
  "ἕκαστος",
  "οὐδείς",
  "οὐθείς",
  "μηδείς",
  "ἄλλος",
  "ἕτερος",
  "αὐτός",
  "τοιοῦτος",
  "τοσοῦτος",
  "ὅσος",
  "πρῶτος",
  "ἔσχατος",
];

/** Adverbs of place that can be a nominal clause's predicate: ἰδοὺ αὐτὸς ὀπίσω ἡμῶν. */
const PLACE_ADVERBS = ["ἐκεῖ", "ὧδε", "ἐνταῦθα", "ἐγγύς", "μακράν", "ὀπίσω", "ἔμπροσθεν"];

/**
 * A predicate of place: a prepositional phrase, an adverb of place, or an
 * adverb before a genitive (ἐπάνω τῆς ἀβύσσου, ἐνώπιον Κυρίου).
 */
function placePredicate(y: U, nx: U): boolean {
  return (
    // (not εἰς, κατά: ἐγὼ εἰς δεξιά "I [go] into right", υἱοὶ ... κατὰ δήμους)
    (is(y, "PREP") && !lemmaIn(y, "εἰς", "κατά")) ||
    lemmaIn(y, ...PLACE_ADVERBS) ||
    (is(y, "ADV") && !!nx && caseOf(nx) === "G" && (isNominal(nx) || T(u(nx, "phrase"))))
  );
}

/** "[am]", "[is]", "[are]", "[was]", "[were]". */
function linkingWord(person: string, number: string, past: boolean): string {
  if (past) return person === "2" || number === "P" ? "[were]" : "[was]";
  if (person === "1" && number === "S") return "[am]";
  if (person === "3" && number === "S") return "[is]";
  return "[are]";
}

/** A word that can open a nominative predicate or subject phrase. */
function nominativeStart(env: Env, y: U, span: Unit[] = []): boolean {
  if (!y) return false;
  // (a possessive moved before a nominative noun: σου ἡ καρδία; not ὄνομα
  // τῷ ἀδελφῷ αὐτοῦ)
  if (movedPossessive(y)) {
    const noun = npNoun(span, span.indexOf(y as Unit) + 1);
    return !!noun && nominativeStart(env, noun, span);
  }
  const c = caseOf(y);
  const nomCase = c === "N" || (c === "A" && genOf(y) === "N" && !T(u(y, "case-fixed")));
  return (
    (nomCase && (is(y, "T", "N", "A", "D") || isParticiple(y) || T(u(y, "phrase")))) ||
    (c === false && (isNameLike(env, y) || T(u(y, "phrase")))) ||
    isCaselessName(y)
  );
}

/** A nominative, or a neuter read as accusative whose case no rule fixed. */
const nominativeLike = (y: U): boolean =>
  caseOf(y) === "N" || (caseOf(y) === "A" && genOf(y) === "N" && !T(u(y, "case-fixed")));

/**
 * `supply-copula` (round 7, owner 2026-12-02, #72 Q7: "supply it"): a
 * verbless clause (`nominal`, mark-nominal) gets a bracketed linking verb
 * between its subject and predicate, in the span's English order:
 * - a nominative pronoun or demonstrative subject, then its predicate (a
 *   nominative, a prepositional phrase, an adverb of place): ἐγὼ Κύριος "I
 *   [am] [the] lord", Αὕτη ἡ σύγκρισις "This [is] the interpretation", ἰδοὺ
 *   ἐγὼ μετὰ σοῦ "behold I [am] with you";
 * - a predicate first: an adjective or noun before ἐγώ/σύ (Μακαρία ἐγώ
 *   "Blessed [am] I", Μάρτυρες ὑμεῖς), a blessing or curse before any
 *   subject (Εὐλογητὸς Κύριος "Blessed [is] [the] lord"), an adjective before
 *   an articular subject (μέγας ὁ θεός);
 * - a subject phrase, then an anarthrous predicate adjective (ὁ κύριος
 *   δίκαιος "the lord [is] righteous") or a prepositional phrase (ὁ θεὸς
 *   μετὰ σοῦ "God [is] with you");
 * - a name given: ᾧ ὄνομα Λαβάν "to whom name [was] Laban", ὄνομα αὐτῇ
 *   Θημάρ, Κύριος ὄνομα αὐτῷ;
 * - a verbless τίς/τί/ποῦ question: Τίς ὁ λόγος οὗτος "Who [is] this word",
 *   τίς ὅμοιός σοι "who [is] like you", ποῦ ὁ θεός.
 * The third person takes "[was]"/"[were]" when the clause's nearest verb is
 * past (`nominal-past`). Not in a clause where an override supplies a
 * linking word already. ponytail: patterns on the English order, not a
 * parse; add one when a diff shows a verbless clause they miss.
 */
function supplyCopula(env: Env, span: Unit[]): Unit[] {
  const inserts: [number, string][] = [];
  // a name given after ὄνομα is the predicate, no genitive: ᾧ ὄνομα Λαβάν
  const named: number[] = [];
  const articles: number[] = [];
  const nominal = (y: U): boolean => !!y && T(u(y, "nominal"));
  for (let b = 0; b < span.length; b++) {
    if (!nominal(span[b]) || (b > 0 && u(span[b - 1], "cl") === u(span[b], "cl"))) continue;
    const cl = u(span[b], "cl");
    const inCl = (y: U): boolean => !!y && u(y, "cl") === cl && nominal(y);
    if (
      span.some(
        (y) =>
          inCl(y) &&
          [u(y, "before"), u(y, "after"), u(y, "subject")].some(
            (t) => typeof t === "string" && LINKING.test(t)
          )
      )
    )
      continue;
    let k = b;
    while (
      inCl(span[k]) &&
      (lemmaIn(span[k], ...NOMINAL_OPENERS) || is(span[k], "INJ")) &&
      !T(u(span[k], "phrase"))
    )
      k++;
    const x = span[k];
    if (!inCl(x)) continue;
    const at = (m: number): U => (m < span.length ? span[m] : false);
    const past = T(u(x, "nominal-past"));
    const question = span.some((y) => T(u(y, "in-question")));
    const personOf = (y: U): string => String(tagField(tp(y), "person") || "3");
    const numberOf = (y: U): string => (numOf(y) === "P" ? "P" : "S");
    const add = (m: number, person: string, number: string, tense = past): void => {
      if (m > 0 && !noPost(span[m - 1])) return;
      inserts.push([m, linkingWord(person, number, person === "3" && tense)]);
    };
    // the subject phrase from M: [end, person, number] or false
    const np = (m: number): [number, string, string] | F => {
      const r = scanNp(span, m, false, { cl, env, copula: true });
      if (!Array.isArray(r)) return false;
      const head = r[2];
      return [
        r[0],
        is(head, "P") ? personOf(head) : "3",
        r[1] || isNeuterPlural(head) ? "P" : numberOf(head),
      ];
    };
    // a verbless question: τίς, τί, ποῦ, ποῖος + article
    if (
      question &&
      ((lemmaIn(x, "τίς") && is(x, "I") && ["N", "A"].includes(caseOf(x) as string)) ||
        lemmaIn(x, "ποῦ"))
    ) {
      const y = at(k + 1);
      if (!y || T(u(y, "supplied-piece"))) continue;
      const pron = is(y, "P") && caseOf(y) === "N";
      // τίς ὠφελία ἐν τῷ αἵματί μου; "What benefit [is] in my blood?": τίς
      // with its noun
      if (
        lemmaIn(x, "τίς") &&
        is(y, "N") &&
        inCl(y) &&
        noPost(x) &&
        caseOf(y) === caseOf(x) &&
        numOf(y) === numOf(x) &&
        // (τίς is one form for masculine and feminine)
        (genOf(y) === "N") === (genOf(x) === "N") &&
        !isPersonNoun(env, y)
      ) {
        if (inCl(at(k + 2)) || !noPost(y)) add(k + 2, "3", numberOf(y), false);
        continue;
      }
      if (
        (inCl(y) &&
          (nominativeStart(env, y, span) ||
            pron ||
            // (Τίς ἐν τῇ αὐλῇ; "Who [is] in the court?")
            is(y, "PREP") ||
            (is(y, "P") && caseOf(y) === "D" && !lemmaIn(x, "ποῦ")))) ||
        lemmaIn(y, "ὡς", "ὥσπερ")
      ) {
        const n0 = pron ? numberOf(y) : numberOf(x) === "P" ? "P" : "S";
        const r = pron ? false : nominativeStart(env, y, span) ? np(k + 1) : false;
        add(k + 1, pron ? personOf(y) : "3", r ? r[2] : n0, false);
      }
      continue;
    }
    if (question) continue;
    // ᾧ ὄνομα Λαβάν "to whom name [was] Laban"
    if (is(x, "R") && caseOf(x) === "D") {
      const y = at(k + 1);
      const z = at(k + 2);
      if (
        lemmaIn(y, "ὄνομα") &&
        inCl(y) &&
        (nominativeStart(env, z, span) || isNameLike(env, z)) &&
        inCl(z)
      ) {
        add(k + 2, "3", "S");
        named.push(k + 2);
      }
      continue;
    }
    // a pronoun or demonstrative subject, then its predicate
    const pron =
      is(x, "P") &&
      caseOf(x) === "N" &&
      (["1", "2"].includes(personOf(x)) ||
        (lemmaIn(x, "αὐτός") &&
          !T(u(x, "intensive-subject")) &&
          !T(u(x, "intensive-person")) &&
          !T(u(x, "intensive-np"))));
    const demo =
      is(x, "D") &&
      caseOf(x) === "N" &&
      u(x, "role") !== "post-demonstrative" &&
      !T(u(x, "moved")) &&
      lemmaIn(x, "οὗτος", "ὅδε", "ἐκεῖνος");
    if (pron || demo) {
      const y = at(k + 1);
      if (
        inCl(y) &&
        !(is(y, "P") && caseOf(y) === "N" && personOf(y) !== "3") &&
        // (αὐτὸς Βαναίας: the name is his apposition; ἐγὼ Δανιὴλ ἀσθενήσας)
        !(lemmaIn(x, "αὐτός") && isNameLike(env, y) && !isGentilic(env, y)) &&
        !(isNameLike(env, y) && isParticiple(at(k + 2)) && inCl(at(k + 2))) &&
        (nominativeStart(env, y, span) || placePredicate(y, at(k + 2)))
      ) {
        // (a demonstrative's is present: Αὕτη ἡ διαστολὴ τοῦ νόμου, ὅσα
        // συνέταξεν Κύριος "This [is] the distinction")
        add(k + 1, personOf(x), numberOf(x), personOf(x) === "3" && past && !demo);
        // (Οὗτος ὁ νόμος "This [is] the law": the article the demonstrative
        // took is the predicate's again)
        if (
          demo &&
          is(y, "T") &&
          u(y, "role") === "absorbed" &&
          !span.slice(k + 2, k + 4).some((z) => u(z, "role") === "possessive")
        )
          articles.push(k + 1);
        continue;
      }
    }
    // a predicate first: Μακαρία ἐγώ, Εὐλογητὸς Κύριος, μέγας ὁ θεός
    const perfectPassive =
      isParticiple(x) && tagField(tp(x), "tense") === "R" && tagField(tp(x), "voice") === "P";
    if (
      (caseOf(x) === "N" ||
        // (ὅτι καλὸν τὸ ξύλον: a neuter pair read as accusative)
        (is(x, "A") && !T(u(x, "moved")) && nominativeLike(x) && is(at(k + 1), "T"))) &&
      ((is(x, "A") && !lemmaIn(x, ...NOT_PREDICATE) && !isNumeral(x)) ||
        perfectPassive ||
        (is(x, "N") && !isNameLike(env, x) && !T(u(x, "phrase"))))
    ) {
      const y = at(k + 1);
      if (inCl(y) && is(y, "P") && caseOf(y) === "N" && personOf(y) !== "3") {
        add(k + 1, personOf(y), numberOf(y), false);
        continue;
      }
      const blessing = lemmaIn(x, ...BLESSING) && (is(x, "A") || perfectPassive);
      if (
        (inCl(y) &&
          (blessing
            ? nominativeStart(env, y, span) || (is(y, "P") && caseOf(y) === "N")
            : is(x, "A") &&
              is(y, "T") &&
              nominativeLike(y) &&
              (caseOf(y) === "N") === (caseOf(x) === "N"))) ||
        // (Θυσία τὸ πάσχα τοῦτο Κυρίῳ "Sacrifice [is] this pascha to [the]
        // lord": a common noun before a subject with its demonstrative)
        (is(x, "N") &&
          !blessing &&
          caseOf(x) === "N" &&
          !isPersonNoun(env, x) &&
          is(y, "D") &&
          T(u(y, "moved")) &&
          lemmaIn(y, "οὗτος") &&
          nominativeLike(y) &&
          inCl(at(k + 2)) &&
          is(at(k + 2), "T"))
      ) {
        const r = np(k + 1);
        if (r && (blessing || numberOf(x) === r[2])) {
          add(k + 1, r[1], r[2], false);
          continue;
        }
      }
      if (!is(x, "N")) continue;
    }
    // a subject phrase, then its predicate
    if (!(nominativeStart(env, x, span) || is(x, "P"))) continue;
    const r = np(k);
    if (!r) continue;
    // (members joined by καί the scan left: ἐγὼ δὲ καὶ ὁ λαός μου ἀσεβεῖς)
    let [e, person, number] = r;
    for (;;) {
      const r2 =
        lemmaIn(at(e), "καί") && inCl(at(e + 1)) && nominativeStart(env, at(e + 1), span)
          ? np(e + 1)
          : false;
      if (!r2) break;
      person = [person, r2[1]].includes("1") ? "1" : [person, r2[1]].includes("2") ? "2" : "3";
      number = "P";
      e = r2[0];
    }
    const y = at(e);
    if (!inCl(y)) continue;
    // (an articular subject, a pronoun, κύριος, θεός; not a name, which
    // heads the verbless lists of Chronicles: Οὐρεὶ ἐκ Γαβαάθ, nor an
    // anarthrous noun heading a title: Λῆμμα λόγου Κυρίου ἐπὶ τὸν Ἰσραήλ)
    const headOf = scanNp(span, k, false, { cl, env, copula: true });
    const h = Array.isArray(headOf) ? headOf[2] : false;
    const arthrous =
      (span.slice(k, e).some((z) => is(z, "T") && caseOf(z) === caseOf(h)) ||
        // (a repeated εἰμί: καὶ σκότος ἐπάνω τῆς ἀβύσσου "[was]")
        (T(u(x, "nominal-gap")) && is(h, "N")) ||
        lemmaIn(h, "κύριος", "θεός") ||
        (T(u(h, "phrase")) && !isNameLike(env, h)) ||
        is(h, "P", "D")) &&
      !isNameLike(env, h) &&
      !isNumeral(h) &&
      !(is(h, "A") && !lemmaIn(h, "πᾶς") && !T(u(h, "subst")) && is(span[k], "T"));
    // (not in a list verse: καὶ τὰ πρόθυρα ... καὶ αἱ θυΐσκαι χρυσαῖ, a verse
    // with no verb going on with the things the verse before made)
    const listVerse = T(u(x, "nominal-list"));
    // the name given: ὄνομα αὐτῇ Θημάρ, ὄνομα τῷ ἀδελφῷ αὐτοῦ Ἰουβάλ; Κύριος
    // ὄνομα αὐτῷ
    if (lemmaIn(span[e - 1], "ὄνομα")) {
      let d = e;
      while (
        inCl(at(d)) &&
        (caseOf(at(d)) === "D" || movedPossessive(at(d)) || u(at(d), "role") === "absorbed")
      )
        d++;
      if (inCl(at(d)) && (nominativeStart(env, at(d), span) || isNameLike(env, at(d)))) {
        add(d, "3", "S");
        named.push(d);
      }
      continue;
    }
    if (lemmaIn(y, "ὄνομα") && is(at(e + 1), "P") && caseOf(at(e + 1)) === "D") {
      add(e, "3", "S");
      continue;
    }
    if (
      arthrous &&
      !listVerse &&
      is(y, "A") &&
      // (a neuter read as accusative: τὸ δὲ χρυσίον τῆς γῆς ἐκείνης καλόν)
      nominativeLike(y) &&
      // (not an adjective moved before its noun, nor a gentilic: καὶ τὰ
      // διαφανῆ Λακωνικά)
      !(caseOf(y) === "A" && (T(u(y, "moved")) || /^\p{Lu}/u.test(String(lemma(y))))) &&
      !lemmaIn(y, ...NOT_PREDICATE) &&
      !isNumeral(y) &&
      numberOf(y) === number &&
      // (οἱ προφῆται οἱ γεγονότες πρότεροί μου: a participle's complement)
      !isParticiple(span[e - 1])
    ) {
      add(e, person, number);
      continue;
    }
    // (not before the clause's own nominative: ἡ ἐπίσκεψις αὐτῶν ἐκ τῆς φυλῆς
    // Ῥουβὴν ἓξ καὶ τεσσαράκοντα χιλιάδες, the number is the predicate)
    const ppEnd = (() => {
      let m = e + 1;
      while (
        inCl(at(m)) &&
        noPost(at(m - 1)) &&
        (isNominal(at(m)) || is(at(m), "PREP", "ADV") || T(u(at(m), "phrase"))) &&
        caseOf(at(m)) !== "N" &&
        !(isNumeral(at(m)) && caseOf(at(m)) === false)
      )
        m++;
      return m;
    })();
    if (
      arthrous &&
      !listVerse &&
      placePredicate(y, at(e + 1)) &&
      !lemmaIn(y, ...PLACE_ADVERBS) &&
      !(person !== "3" && is(x, "P")) &&
      !(
        inCl(at(ppEnd)) &&
        (caseOf(at(ppEnd)) === "N" || (isNumeral(at(ppEnd)) && caseOf(at(ppEnd)) === false)) &&
        isNominal(at(ppEnd))
      )
    )
      add(e, person, number);
  }
  if (inserts.length === 0) return span;
  const out = span.map((y, m) =>
    named.includes(m) && isNameLike(env, y) && !T(u(y, "helper-set"))
      ? uPlus(y, { helper: "" })
      : articles.includes(m)
        ? uPlus(y, { role: "the" })
        : y
  );
  for (const [m, w] of [...inserts].sort((a, c) => c[0] - a[0])) out.splice(m, 0, supplied(w));
  return out;
}

/**
 * γενοῦ ἐκείνου σοφώτερος "come to be wiser than that", ἄμμου παραλίας
 * βαρυτέρα ἔσται "she will be heavier than coastal sand": a genitive phrase
 * marked cmp-before (assignHelpers gave it "than") goes after its comparative,
 * wherever the other moves put that.
 */
function comparativeGenitiveAfter(span0: Unit[]): Unit[] {
  let span = span0;
  for (let i = 0; i < span.length; i++) {
    // (not a question's τίνος: "than whom are you better?")
    if (!T(u(span[i], "cmp-before")) || is(span[i], "I")) continue;
    // (with the adjectives moved before its noun: "than coastal sand")
    let b = i;
    while (
      b > 0 &&
      is(span[b - 1], "A") &&
      caseOf(span[b - 1]) === "G" &&
      T(u(span[b - 1], "moved")) &&
      noPost(span[b - 1])
    )
      b--;
    let e = i + 1;
    while (
      e < span.length &&
      is(span[e], "N", "A") &&
      caseOf(span[e]) === "G" &&
      noPost(span[e - 1])
    )
      e++;
    const k = span.findIndex((y, m) => m >= e && is(y, "A") && tagField(tp(y), "degree") === "C");
    if (k < 0) continue;
    const x = span[b];
    const run = [
      uPlus(x, { cap: false, speech: false }),
      ...span.slice(b + 1, e).map((y) => uPlus(y, { "cmp-before": false })),
    ];
    // (the phrase's capital and the comparative's punctuation)
    const first = uPlus(span[e], {
      cap: T(u(span[e], "cap")) || T(u(x, "cap")),
      speech: T(u(span[e], "speech")) || T(u(x, "speech")),
    });
    const rest = [first, ...span.slice(e + 1)];
    const kk = k - e;
    const cmp = rest[kk];
    const last = uPlus(run[run.length - 1], { post: u(cmp, "post") as string });
    const run2 = [...run.slice(0, -1), last];
    span = [
      ...span.slice(0, b),
      ...rest.slice(0, kk),
      uPlus(cmp, { post: u(span[e - 1], "post") as string }),
      ...run2,
      ...rest.slice(kk + 1),
    ];
  }
  return span;
}

/**
 * καὶ πολλὰ γένηται ἐπὶ σὲ τὰ θηρία "and the beasts may come to be many upon
 * you": an anarthrous predicate adjective right before a third person
 * copula goes after the verb once the subject that followed the verb has
 * moved before it (#224). The adjective agrees with the subject's
 * article in gender and number, and is not one of quantity or identity.
 */
function predicateAfterCopula(span0: Unit[]): Unit[] {
  let span = span0;
  for (let i = 2; i < span.length; i++) {
    const x = span[i];
    if (!(
      isFinite(x) &&
      lemmaIn(x, "εἰμί", "γίνομαι") &&
      T(u(x, "subj-moved")) &&
      tagField(tp(x), "person") === "3"
    ))
      continue;
    const n = u(x, "n");
    // (the word before in the Greek: a word our text puts in has its number between, 3.001)
    const before = span.flatMap((y) => {
      const m = u(y, "n");
      return typeof n === "number" && typeof m === "number" && m < n && m >= n - 1 ? [m] : [];
    });
    const p = span.findIndex((y, k) => k < i - 1 && u(y, "n") === Math.max(...before));
    if (p < 0) continue;
    const a = span[p];
    const t = span[p + 1];
    if (
      is(a, "A") &&
      !isParticiple(a) &&
      !T(u(a, "cap")) &&
      !T(u(a, "speech")) &&
      !lemmaIn(a, ...NOT_PREDICATE) &&
      (caseOf(a) === "N" || (genOf(a) === "N" && caseOf(a) === "A")) &&
      is(t, "T") &&
      caseOf(t) !== "G" &&
      numOf(t) === numOf(a) &&
      genOf(t) === genOf(a) &&
      // (the subject's last word keeps the punctuation it had after the verb)
      span
        .slice(p, i)
        .every(
          (y, k) => (noPost(y) || p + k === i - 1) && !isFinite(y) && u(y, "cl") === u(x, "cl")
        )
    )
      span = move(span, p, i);
  }
  return span;
}

function orderSpanBase(env: Env, span: Unit[]): Unit[] {
  return comparativeGenitiveAfter(
    lordPossessive(
      invertQuestions(
        placeParticles(
          env,
          firstSecondPredicates(
            pronounBeforePredicate(
              periphrasticPronouns(
                objectPronounsAfter(
                  relativeObjectAfter(
                    predicateAfterCopula(
                      findSubjects(
                        env,
                        participleSubjects(
                          env,
                          moveVerbalSubjects(
                            npInternalMoves(
                              env,
                              negationAcrossKai(mergeNegation(movePostpositives(span)))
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
 * `render-verse`: segments for one verse (WORDS: rows of readGreekTable),
 * and whether it ends a sentence. PREV_WORDS, the verse before, is where a
 * pronoun may find its antecedent. Pinned verses are the caller's business.
 */
export function renderVerse(
  env: Env,
  ref: string,
  words: WordRow[],
  prevFullStop: boolean,
  prevWords: WordRow[] = []
): [Seg[], boolean] {
  const units = analyzeVerse(env, ref, words, prevWords);
  let cap = prevFullStop;
  // Κύριος opening the verse after a verb of saying that ends the verse
  // before (Deut 3:23-24 λέγων | Κύριε κύριε) opens speech: its capital is
  // Swete's for the name, so `lower-cap` does not see it
  const last = prevWords[prevWords.length - 1];
  const kyriosSpeech =
    !!last && last.post === "" && SAYING.includes(last.lemma) && words[0]?.lemma === "κύριος";
  const segs: Seg[] = [];
  let prev: [Unit[], Unit[]] | F = false;
  for (const [si, span0] of splitSpans(units).entries()) {
    const span: Unit[] = prev === false ? span0 : negationAcrossComma(prev[0], prev[1], span0);
    const firstCap = T(u(span[0], "lower-cap")) || (si === 0 && kyriosSpeech);
    const ordered = orderSpan(env, span);
    prev = [span, ordered];
    const c = cap || firstCap;
    cap = isSentenceEnd(u(span[span.length - 1], "post") as string);
    segs.push(...spanToSegments(env, ordered, c));
  }
  return [segs, words.length > 0 && isSentenceEnd(words[words.length - 1].post)];
}

/** `explain-verse`: one line per Greek word: the reading chosen and the roles assigned. */
export function explainVerse(env: Env, ref: string, words: WordRow[]): string[] {
  return analyzeVerse(env, ref, words).map((x) => {
    const n = u(x, "n");
    const lem = lemma(x);
    const tag = u(x, "tag");
    const sense = u(x, "sense");
    const role = u(x, "role");
    return [
      n === false ? "#f" : String(n),
      u(x, "greek") as string,
      lem !== false ? lem : "",
      tag !== false ? tag : "?",
      sense !== false ? sense : "",
      role !== false ? role : "",
      (u(x, "helper") as string) +
        (T(u(x, "phrase")) ? "\tphrase " + quote(u(x, "fixed") as string) : ""),
    ].join("\t");
  });
}

// ---- Output -------------------------------------------------------------------------------

/**
 * `segments->sexp`: segments as the data files write them: refs as N,
 * [N, sense] or [N, sense, "lemma"], the lemma written only when it differs
 * from the table's (TABLE_LEMMAS: word number → the table's lemma).
 */
export function segmentsToYaml(
  env: Env,
  segs: Seg[],
  tableLemmas: Map<number | F, string>
): Segment[] {
  return segs.map(([text, ...refs]): Segment => [
    text,
    ...refs.map((r): DataRef => {
      const n = r.n as number;
      if (r.kind === "cont") return { cont: n };
      const lem = r.lemma as string;
      const ss = env.senses.get(lem);
      const dflt = ss && ss.length > 0 ? ss[0].sense : false;
      const sense = r.sense !== false ? r.sense : dflt;
      const table = tableLemmas.get(r.n) ?? "";
      if (lem === table && (sense === false || sense === dflt)) return n;
      if (lem === table) return [n, sense as string];
      if (sense === false) return [n, "unknown", lem];
      return [n, sense, lem];
    }),
  ]);
}

/**
 * `write-chapter`: the text of the chapter file PATH: its schema line and
 * HEADER (comment lines), then each verse (number, literal layer), a blank
 * line between verses.
 */
export function writeChapter(
  path: string,
  header: string[],
  verses: [VerseNumber, readonly LiteralItem[]][]
): string {
  const doc = yamlDocument(
    verses.map(([verse, literal]): LiteralVerse => ({ verse, status: "draft", literal }))
  );
  doc.contents!.items.forEach((v, i) => {
    if (i > 0) (v as { spaceBefore?: boolean }).spaceBefore = true;
  });
  return yamlText(path, doc, header);
}
