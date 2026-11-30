// The scripted literal layer's checks on the data behind one verse: problems
// (an unknown form, a lemma not in the concordance, a sense it lacks, an
// article that does not agree) and warnings (an ambiguous New Testament
// reading, a καί-joined verb after another person, an unsure subject or
// person, κύριος, pronouns left open ...), and the normalization `compare`
// uses. Part of the port of scripts/lib/gsb-literal.scm in jamesaorson/ursinia
// (see ./literal.ts for how the port is split); the messages must stay
// identical. Function names are the Guile names in camelCase.

import { stringDowncase } from "./guile.js";
import { type F, parseTag, tagField } from "./literal-english.js";
import {
  assq,
  cadr,
  type Env,
  formKey,
  senseDisplay,
  senseOf,
  toSenseVal,
} from "./literal-data.js";
import { analyzeVerse, roleUnits, verseUnits } from "./literal-analyze.js";
import { orderSpan, splitSpans } from "./literal-render.js";
import {
  agree,
  caseOf,
  is,
  isFinite,
  isParticiple,
  isPersonNoun,
  lemma,
  lemmaIn,
  mood,
  noPost,
  type Ref,
  SWEARING,
  T,
  tp,
  type Unit,
  u,
} from "./literal-units.js";
import { display, type Datum } from "./datum.js";
import { stripSupplied, type WordRow } from "./translation.js";

/** A problem or warning: [kind, "ref#n", greek, detail]. */
export type Finding = [string, string, string, string];

const at = (ref: string, n: unknown): string => `${ref}#${n === false ? "#f" : String(n)}`;
const tagDisplay = (t: Datum | F): string => (t === false ? "#f" : display(t));

/**
 * `verse-warnings`: warnings that do not fail the check. PREV_WORDS: the
 * verse before, as the generator passes it.
 */
export function verseWarnings(
  env: Env,
  ref: string,
  words: WordRow[],
  prevWords: WordRow[] = []
): Finding[] {
  const override = (w: WordRow) => env.overrides.get(at(ref, w.n));
  const borrowed = words.flatMap((w): Finding[] => {
    const key = formKey(w.text);
    const nt = !env.forms.has(key) && !override(w) ? env.nt.get(key) : undefined;
    if (!nt || nt.length <= 1) return [];
    const kinds = new Set(
      nt.map((r) => JSON.stringify([r.lemma, tagField(parseTag(r.tag), "pos")]))
    );
    if (kinds.size <= 1) return [];
    return [
      [
        "ambiguous-nt-reading",
        at(ref, w.n),
        w.text,
        nt.map((r) => (r.lemma as string) + " " + (r.tag as string)).join(" | "),
      ],
    ];
  });
  const nOver = words.filter(override).length;
  // καὶ ὕπνωσεν after ἐπέβαλεν ὁ θεὸς ἔκστασιν ἐπὶ τὸν Ἀδάμ: a verb with no
  // pronoun after a clause that names another person in a non-nominative case
  const units = analyzeVerse(env, ref, words, prevWords);
  const kaiAfterPerson: Finding[] = [];
  {
    let sinceVerb: Unit[] = [];
    let seenVerb = false;
    for (const x of units) {
      if (
        isFinite(x) &&
        T(u(x, "kai-joined")) &&
        !T(u(x, "subject")) &&
        seenVerb &&
        sinceVerb.some((y) => isPersonNoun(env, y) && caseOf(y) !== false && caseOf(y) !== "N")
      ) {
        kaiAfterPerson.push([
          "kai-joined-after-another-person",
          at(ref, u(x, "n")),
          u(x, "greek") as string,
          'no pronoun, as the Greek has none; if it reads as the wrong subject, override (subject "he/she/it")',
        ]);
        sinceVerb = [];
        seenVerb = true;
      } else if (isFinite(x)) {
        sinceVerb = [];
        seenVerb = true;
      } else sinceVerb = [x, ...sinceVerb];
    }
  }
  // A verb whose subject the rules could not tell apart: left in Greek order.
  const unsure = splitSpans(units)
    .flatMap((span) => orderSpan(env, span))
    .flatMap((x): Finding[] =>
      T(u(x, "subject-unsure"))
        ? [
            [
              "subject-unsure",
              at(ref, u(x, "n")),
              u(x, "greek") as string,
              "subject not certain: Greek order kept; check the verse states the right actor, else add an override",
            ],
          ]
        : []
    );
  // a form row that carries a sense, overridden here with another
  const formSense = words.flatMap((w): Finding[] => {
    const o = env.overrides.get(at(ref, w.n));
    const so = o ? assq(o, "sense") : false;
    const os = so ? cadr(so) : false;
    const rows = env.forms.get(formKey(w.text));
    const rs = rows && rows.length > 0 ? rows[0].sense : false;
    if (
      os === false ||
      rs === false ||
      toSenseVal(os) === rs ||
      assq(o as Datum[], "tag") ||
      assq(o as Datum[], "lemma")
    ) {
      return [];
    }
    return [
      [
        "form-sense-overridden",
        at(ref, w.n),
        w.text,
        `the form row gives sense ${senseDisplay(rs)}, this verse overrides ${display(os)}: check the row is right for its other verses`,
      ],
    ];
  });
  const flagged = (
    key: keyof Unit,
    kind: string,
    detail: string,
    extra: (x: Unit) => boolean = () => true
  ) =>
    units.flatMap((x): Finding[] =>
      T(u(x, key)) && extra(x) ? [[kind, at(ref, u(x, "n")), u(x, "greek") as string, detail]] : []
    );
  // Εἰ ὄψεται ... ἣν ὤμοσα: εἰ + future indicative in an oath
  const oath = [...units, ...(prevWords.length === 0 ? [] : verseUnits(env, "", prevWords))].some(
    (y) =>
      lemmaIn(y, ...SWEARING) ||
      lemmaIn(y, "ζάω") ||
      (T(u(y, "phrase")) && u(y, "fixed") === "surely")
  );
  const oathIf = units.flatMap((x, k): Finding[] => {
    const stretch: Unit[] = [];
    for (const z of units.slice(k + 1)) {
      if (noPost(z)) stretch.push(z);
      else break;
    }
    const y = stretch.find(isFinite);
    return oath &&
      lemmaIn(x, "εἰ") &&
      u(x, "sense") === false &&
      y &&
      mood(y) === "I" &&
      tagField(tp(y), "tense") === "F"
      ? [
          [
            "oath-if",
            at(ref, u(x, "n")),
            u(x, "greek") as string,
            'εἰ + future in an oath means "surely not"; rendered "If" as the Greek has it: check the verse does not read as a plain condition',
          ],
        ]
      : [];
  });
  return [
    ...borrowed,
    ...kaiAfterPerson,
    ...unsure,
    ...formSense,
    // καὶ οὐκ ἀποθανεῖται after ἡ ἀτμίς ... καλύψει
    ...flagged(
      "kai-after-thing",
      "kai-joined-after-thing",
      'no pronoun after a clause whose subject is a thing: if a person acts here, override (subject "he/she/it")',
      (x) => !T(u(x, "subject"))
    ),
    ...oathIf,
    ...flagged(
      "pronoun-open",
      "pronoun-open",
      "a person's slot (dative, with, concerning, clothe) with a thing nearest: rendered open (him/it); fine unless the verse names who",
      (x) => !T(u(x, "english"))
    ),
    ...flagged(
      "person-unsure",
      "person-unsure",
      "first singular or third plural, nothing in the sentence decides: the first form row is used; check it, else (tag ...) override"
    ),
    ...flagged(
      "kyrios-check",
      "kyrios-check",
      'rendered "Lord" (God); lower case without the article, vocative, plural or with a possessor: confirm God is meant, else override (sense master) for a human lord'
    ),
    ...flagged(
      "inf-subject-by-rule",
      "inf-subject-by-rule",
      'taken as the infinitive\'s subject ("her bearing"); if it is the object, override (role: (english ...)) or pin'
    ),
    ...(words.length > 0 && 2 * nOver > words.length
      ? [["mostly-overrides", ref, "", `${nOver} of ${words.length} words overridden`] as Finding]
      : []),
  ];
}

/** `verse-problems`: problems with the analyses behind one verse. */
export function verseProblems(env: Env, ref: string, words: WordRow[]): Finding[] {
  const units = roleUnits(env, ref, words);
  const out: Finding[] = [];
  for (const x of units) {
    const a = at(ref, u(x, "n"));
    const lem = lemma(x);
    const phrase = T(u(x, "phrase"));
    if (!phrase && !T(u(x, "tag")))
      out.push(["unknown-form", a, u(x, "greek") as string, lem !== false ? lem : ""]);
    if (!(phrase || lem === false || lem === "" || env.senses.has(lem))) {
      out.push(["lemma-not-in-glosses", a, u(x, "greek") as string, lem]);
    }
    const r = (u(x, "refs") as Ref[])[0];
    if (r.kind !== "word") throw new TypeError("ref-sense*: a (cont n)");
    const s = r.sense;
    if (s !== false && !phrase && lem !== false && env.senses.has(lem) && !senseOf(env, lem, s)) {
      out.push(["no-such-sense", a, u(x, "greek") as string, `${lem} ${senseDisplay(s)}`]);
    }
  }
  units.forEach((ua, k) => {
    const b = k + 1 < units.length ? units[k + 1] : false;
    if (
      is(ua, "T") &&
      u(ua, "role") === "the" &&
      (is(b, "N", "A") || isParticiple(b)) &&
      caseOf(b) !== false &&
      !agree(ua, b)
    ) {
      out.push([
        "article-disagrees",
        at(ref, u(ua, "n")),
        (u(ua, "greek") as string) + " " + (u(b, "greek") as string),
        `${tagDisplay(u(ua, "tag"))} / ${tagDisplay(u(b, "tag"))}`,
      ]);
    }
  });
  return out;
}

/**
 * `normalize-for-compare`: TEXT lowercased with punctuation removed;
 * brackets removed, and with DROP_SUPPLIED the bracketed words too.
 */
export function normalizeForCompare(text: string, dropSupplied: boolean): string {
  const t = dropSupplied
    ? stripSupplied(text)
    : Array.from(text)
        .filter((c) => c !== "[" && c !== "]")
        .join("");
  const mapped = Array.from(t, (c) =>
    /^\p{L}$/u.test(c) || c === "-" || c === "'" ? stringDowncase(c) : " "
  ).join("");
  return (mapped.match(/[\p{L}'-]+/gu) ?? []).join(" ");
}
