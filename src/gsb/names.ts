// Proper names rendered from the Greek (data/AGENTS.md rule 8): the
// transliteration scheme the owner approved on 2026-12-01 (#182), and the
// check that every name gloss in the concordance follows it.
//
// The scheme, letter by letter: α ε ι ο a e i o; η ω e o (length not
// marked); υ y; αι ει οι υι ai ei oi yi; ου ou; αυ ευ ηυ au eu eu; a
// diaeresis breaks a diphthong and is dropped (Μωϋσῆς Moyses); β γ δ ζ κ λ μ
// ν ξ π σ ς τ b g d z k l m n x p s t; θ φ χ ψ th ph ch ps; γ before γ κ ξ χ
// is n (Ἁγγαῖος Hangaios); double letters stay double (θθ thth); a rough
// breathing is an initial h, also on the second vowel of a diphthong (Εὕα
// Heua); ῥ is rh; accents, smooth breathing and iota subscript are dropped.
// The lemma is transliterated whole, ending and all, as one word with an
// initial capital. A gentilic's plural is its Greek nominative plural,
// transliterated (Χαναναῖος Chananaios, Chananaioi). θεός "God", κύριος
// "lord" and the other lowercase lemmas are not names here.

const ROUGH = "̔";
const DIAERESIS = "̈";

const CONSONANTS: Readonly<Record<string, string>> = {
  β: "b",
  γ: "g",
  δ: "d",
  ζ: "z",
  θ: "th",
  κ: "k",
  λ: "l",
  μ: "m",
  ν: "n",
  ξ: "x",
  π: "p",
  ρ: "r",
  σ: "s",
  ς: "s",
  τ: "t",
  φ: "ph",
  χ: "ch",
  ψ: "ps",
};
const VOWELS: Readonly<Record<string, string>> = {
  α: "a",
  ε: "e",
  η: "e",
  ι: "i",
  ο: "o",
  υ: "y",
  ω: "o",
};
const DIPHTHONGS: Readonly<Record<string, string>> = {
  αι: "ai",
  ει: "ei",
  οι: "oi",
  υι: "yi",
  αυ: "au",
  ευ: "eu",
  ηυ: "eu",
  ου: "ou",
};

/** A Greek letter with the two marks the scheme reads. */
interface Letter {
  readonly c: string;
  readonly rough: boolean;
  readonly diaeresis: boolean;
}

/** A homonym marker on a lemma: "Βαλτασάρ (II)". */
const HOMONYM = /\s*\([IVX]+\)$/;

/** The letters of WORD, lowercase, with their rough breathing and diaeresis. */
function letters(word: string): Letter[] {
  return Array.from(word.normalize("NFD").toLowerCase()).reduce<Letter[]>((acc, ch) => {
    if (!/\p{M}/u.test(ch)) return [...acc, { c: ch, rough: false, diaeresis: false }];
    const last = acc.at(-1);
    if (!last) return acc;
    return [
      ...acc.slice(0, -1),
      { ...last, rough: last.rough || ch === ROUGH, diaeresis: last.diaeresis || ch === DIAERESIS },
    ];
  }, []);
}

/** LETTERS in the scheme's Latin letters, lowercase. */
function render(ls: readonly Letter[], lemma: string): string {
  const step = (i: number): [string, number] => {
    const { c, rough } = ls[i];
    const next = ls[i + 1] as Letter | undefined;
    const pair = next && !next.diaeresis ? DIPHTHONGS[c + next.c] : undefined;
    const h = i === 0 && (rough || (pair !== undefined && next!.rough)) ? "h" : "";
    if (pair !== undefined) return [h + pair, 2];
    if (c in VOWELS) return [h + VOWELS[c], 1];
    if (c === "γ" && next && "γκξχ".includes(next.c)) return ["n", 1];
    if (c === "ρ") return [rough ? "rh" : "r", 1];
    if (c in CONSONANTS) return [CONSONANTS[c], 1];
    throw new Error(`transliterate: no rule for ${JSON.stringify(c)} in ${lemma}`);
  };
  const go = (i: number): string => {
    if (i >= ls.length) return "";
    const [s, used] = step(i);
    return s + go(i + used);
  };
  return go(0);
}

/** `transliterate`: a Greek name (a lemma, homonym marker allowed) in the #182 scheme. */
export function transliterate(greek: string): string {
  const out = render(letters(greek.replace(HOMONYM, "")), greek);
  return out.charAt(0).toUpperCase() + out.slice(1);
}

// Third-declension gentilics, whose plural stem is not in the nominative
// singular: the Greek nominative plural.
const THIRD_DECLENSION: Readonly<Record<string, string>> = {
  Αἰθίοψ: "Αἰθίοπες",
  Ἄραψ: "Ἄραβες",
  Ἕλλην: "Ἕλληνες",
  Καππάδοξ: "Καππάδοκες",
  Κρής: "Κρῆτες",
  Λίβυς: "Λίβυες",
  Μακεδών: "Μακεδόνες",
  Τιτάν: "Τιτᾶνες",
  Θρᾷξ: "Θρᾷκες",
  Φοῖνιξ: "Φοίνικες",
  Φρύξ: "Φρύγες",
};

// The regular endings, matched on the lemma without accents.
const ENDINGS: readonly (readonly [RegExp, string])[] = [
  [/ος$/u, "οι"], // Χαναναῖος Χαναναῖοι, Αἰγύπτιος Αἰγύπτιοι
  [/ης$/u, "αι"], // Ἰσραηλίτης Ἰσραηλῖται, Πέρσης Πέρσαι
  [/τις$/u, "τιδες"], // Μωαβῖτις Μωαβίτιδες
  [/ευς$/u, "εις"], // Κιτιεύς Κιτιεῖς
  [/[αη]$/u, "αι"], // Ἀράβισσα Ἀράβισσαι, Ἀστάρτη Ἀστάρται
  [/ον$/u, "α"], // σάββατον σάββατα, τάλαντον τάλαντα (neuter loanwords)
];

/** LEMMA without accents, keeping the breathing and diaeresis the scheme reads. */
const unaccented = (lemma: string): string =>
  lemma
    .normalize("NFD")
    .replace(/\p{M}/gu, (m) => (m === ROUGH || m === DIAERESIS ? m : ""))
    .normalize("NFC");

/**
 * `greek-plural`: the Greek nominative plural of a declinable LEMMA (accents
 * dropped but for a listed third-declension one), or false for an
 * indeclinable name or a lemma already plural.
 */
export function greekPlural(lemma: string): string | false {
  const bare = lemma.replace(HOMONYM, "");
  if (bare in THIRD_DECLENSION) return THIRD_DECLENSION[bare];
  const u = unaccented(bare);
  const hit = ENDINGS.find(([re]) => re.test(u));
  return hit ? u.replace(hit[0], hit[1]) : false;
}

/**
 * `name-plurals`: the plurals a name gloss of LEMMA may have: its Greek
 * plural transliterated, and the singular itself (an indeclinable name, or
 * a lemma already plural: Σόδομα, Φυλιστιείμ).
 */
export function namePlurals(lemma: string): string[] {
  const p = greekPlural(lemma);
  const t = transliterate(lemma);
  return p === false || transliterate(p) === t ? [t] : [transliterate(p), t];
}

/** A concordance sense, as the name check reads it. */
export interface NameSense {
  readonly sense: string;
  readonly gloss: readonly string[];
  readonly plural?: string;
  /** a name's marks (data/literal/README.md): one person, a woman's name, a place, one of a people */
  readonly person?: true;
  readonly female?: true;
  readonly place?: true;
  readonly gentilic?: true;
  /** a declined foreign word kept in Greek letters (σάββατον sabbaton): checked as a loanword */
  readonly transliterated?: true;
  /** a title's mark: the name after it is in apposition */
  readonly apposition?: true | "person";
}

/** A listed exception (data/name-exceptions.tsv): a sense rendered by hand. */
export interface NameException {
  readonly lemma: string;
  readonly sense: string;
}

const isUpper = (s: string): boolean => /^\p{Lu}/u.test(s);

/**
 * `name-sense?`: whether the scheme governs SENSE of LEMMA: a capitalized
 * lemma whose sense has a capitalized first gloss. Lowercase lemmas (θεός
 * "God", κύριος "lord", ἀλλόφυλος) are ordinary words, translated.
 */
export const isNameSense = (lemma: string, sense: NameSense): boolean =>
  isUpper(lemma) && sense.gloss.length > 0 && isUpper(sense.gloss[0]);
