// Imperial Koine pronunciation of Greek words and lemmas, for the Greek
// Source Bible's audio (data/audio/README.md). A spelling as printed
// (polytonic) is turned into phones by the sound rules of Greek around the
// first century AD, following the reconstruction in Horrocks, Greek: A
// History of the Language and its Speakers (2nd ed., 2010), ch. 6, Gignac, A
// Grammar of the Greek Papyri of the Roman and Byzantine Periods I (1976), and
// Buth's "Koine era" teaching pronunciation:
//
//   vowels        α a, ε αι ɛ, η e, ι ει i, ο ω o, ου u, υ οι y
//                 (length lost; iota subscript silent; diaeresis splits a pair)
//   αυ ευ ηυ      av ɛv ev, af ɛf ef before a voiceless consonant
//   consonants    β v, γ ɣ (ʝ before a front vowel), δ ð, ζ z, θ θ, φ f,
//                 χ x, κ k, π p, τ t, ξ ks, ψ ps,
//                 λ l, μ m, ν n, ρ r, σ s (z before a voiced consonant)
//   γγ γκ γξ γχ   ŋg ŋk ŋks ŋx
//   breathing     rough breathing silent (h was lost)
//   doubled       a doubled consonant is said once
//   accent        a stress accent on the syllable bearing the written accent
//                 (the first, when an enclitic has thrown back a second); an
//                 unaccented word of several syllables is stressed on its last
//
// Each phone is a pair of IPA and the espeak-ng phoneme mnemonic (voice `grc`)
// that says it. Ported from scripts/lib/gsb-koine.scm in jamesaorson/ursinia;
// the output must stay identical, which koine.test.ts checks against every
// spelling in data/audio/words.tsv. Pure functions. The letter tables are
// exported for the listen page (web/listen.ts), which lists them as rules.

type Mark = "accent" | "diaeresis" | "iota" | "smooth" | "rough";

const MARKS: Record<string, Mark> = {
  "́": "accent",
  "̀": "accent",
  "͂": "accent",
  "̈": "diaeresis",
  "ͅ": "iota",
  "̓": "smooth",
  "̔": "rough",
};

function isGreekLetter(c: string): boolean {
  const i = c.codePointAt(0) ?? 0;
  return (i >= 0x03b1 && i <= 0x03c9) || (i >= 0x0391 && i <= 0x03a9) || i === 0x03c2;
}

/**
 * The part of a lemma that is said: the homonym number " (II)" and an
 * optional ending "(ν)" dropped. null when what is left is not Greek letters
 * and spaces (a numeral such as σνʹ).
 */
export function koineLemma(lemma: string): string | null {
  const s = lemma
    .replace(/ *\([IVX]+\)$/, "")
    .replace(/\([^)]*\)/g, "")
    .trim();
  const d = Array.from(s.normalize("NFD"));
  if (s === "") return null;
  if (!d.every((c) => c === " " || isGreekLetter(c) || c in MARKS)) return null;
  if (!d.some(isGreekLetter)) return null;
  return s;
}

/**
 * The key a spelling (a lemma or a word as printed) is said and filed under:
 * koineLemma's said part, without an elision mark, lowercase, grave as acute,
 * final sigma as σ. Spellings with the same key sound the same and share one
 * audio file. null when the spelling is not said (a numeral).
 */
export function koineKey(s: string): string | null {
  const said = koineLemma(s.replace(/[’ʼ᾽']/g, ""));
  if (said === null) return null;
  return Array.from(said.toLowerCase().normalize("NFD"))
    .map((c) => (c === "̀" ? "́" : c === "ς" ? "σ" : c))
    .join("")
    .normalize("NFC");
}

// ---- Letters ---------------------------------------------------------------

interface Letter {
  base: string;
  marks: Mark[];
}

/** One word (no spaces) as letters, each with its marks. */
function letters(word: string): Letter[] {
  const out: Letter[] = [];
  for (const c of word.normalize("NFD")) {
    const m = MARKS[c];
    if (m) {
      // a mark before any letter is dropped
      if (out.length) out[out.length - 1].marks.unshift(m);
    } else {
      out.push({ base: c === "ς" ? "σ" : c.toLowerCase(), marks: [] });
    }
  }
  return out;
}

function hasMark(l: Letter, m: Mark): boolean {
  return l.marks.includes(m);
}

// ---- Phones ----------------------------------------------------------------

export interface Phone {
  ipa: string;
  espeak: string;
  vowel: boolean;
  stressed: boolean;
}

const V = (ipa: string, espeak: string): Phone => ({ ipa, espeak, vowel: true, stressed: false });
const C = (ipa: string, espeak: string): Phone => ({ ipa, espeak, vowel: false, stressed: false });
const stress = (p: Phone): Phone => (p.vowel ? { ...p, stressed: true } : p);

const A = V("a", "a");
const OPEN_E = V("ɛ", "E");
const E = V("e", "e");
const I = V("i", "i");
const O = V("o", "o");
const U = V("u", "u");
const Y = V("y", "y");

export const SINGLE: Record<string, Phone> = { α: A, ε: OPEN_E, η: E, ι: I, ο: O, ω: O, υ: Y };
export const PAIRS: Record<string, Phone> = { αι: OPEN_E, ει: I, οι: Y, ου: U };
export const FRONT = ["i", "e", "ɛ", "y"];
export const VOICELESS = ["p", "t", "k", "f", "θ", "x", "s"];
export const VOICED = ["v", "ɣ", "ʝ", "ð", "z", "m", "n", "l", "r", "ŋ", "g"];

export const CONSONANTS: Record<string, Phone[]> = {
  β: [C("v", "v")],
  γ: [C("ɣ", "Q")],
  δ: [C("ð", "D")],
  ζ: [C("z", "z")],
  θ: [C("θ", "T")],
  κ: [C("k", "k")],
  λ: [C("l", "l")],
  μ: [C("m", "m")],
  ν: [C("n", "n")],
  ξ: [C("k", "k"), C("s", "s")],
  π: [C("p", "p")],
  ρ: [C("r", "r")],
  σ: [C("s", "s")],
  τ: [C("t", "t")],
  φ: [C("f", "f")],
  χ: [C("x", "x")],
  ψ: [C("p", "p"), C("s", "s")],
};

const isFront = (p: Phone | undefined): boolean => !!p && p.vowel && FRONT.includes(p.ipa);

/** The phones of one word, stress marked. */
function wordPhones(word: string): Phone[] {
  const ls = letters(word);
  const acc: Phone[] = [];
  const accented = (...xs: Letter[]) => xs.some((l) => hasMark(l, "accent"));
  const push = (p: Phone, accent: boolean) => acc.push(accent ? stress(p) : p);
  let k = 0;
  while (k < ls.length) {
    const l1 = ls[k];
    const l2 = ls[k + 1];
    // vowel pairs: not when the second letter carries a diaeresis or the
    // first a breathing or accent (those sit on the second of a pair)
    if (
      l2 &&
      !(
        hasMark(l2, "diaeresis") ||
        hasMark(l1, "accent") ||
        hasMark(l1, "smooth") ||
        hasMark(l1, "rough")
      )
    ) {
      const pair = l1.base + l2.base;
      if (PAIRS[pair]) {
        push(PAIRS[pair], accented(l1, l2));
        k += 2;
        continue;
      }
      if (pair === "αυ" || pair === "ευ" || pair === "ηυ") {
        push(l1.base === "α" ? A : l1.base === "ε" ? OPEN_E : E, accented(l1, l2));
        acc.push(C("v", "v"));
        k += 2;
        continue;
      }
      if (pair === "υι") {
        push(Y, accented(l1));
        acc.push(accented(l2) ? stress(I) : I);
        k += 2;
        continue;
      }
    }
    const single = SINGLE[l1.base];
    if (single) push(single, accented(l1));
    else acc.push(...(CONSONANTS[l1.base] ?? []));
    k += 1;
  }
  return finish(acc);
}

/** Context rules over a word's phones, then the default stress. */
function finish(phones: Phone[]): Phone[] {
  const v = phones.slice();
  for (let k = 0; k < v.length; k++) {
    const p = v[k];
    const next = v[k + 1];
    if (p.ipa === "ɣ") {
      // γ before a velar: ŋ, and a second γ after it is the stop g
      if (next && ["ɣ", "k", "x"].includes(next.ipa)) {
        v[k] = C("ŋ", "N");
        if (next.ipa === "ɣ") v[k + 1] = C("g", "g");
      } else if (isFront(next)) {
        v[k] = C("ʝ", "j");
      }
    } else if (p.ipa === "s") {
      if (next && VOICED.includes(next.ipa)) v[k] = C("z", "z");
    } else if (p.ipa === "v") {
      // the v of αυ ευ ηυ: f before a voiceless consonant
      if (k > 0 && v[k - 1].vowel && next && VOICELESS.includes(next.ipa) && !next.vowel)
        v[k] = C("f", "f");
    }
  }
  // a doubled consonant is said once
  const ps: Phone[] = [];
  for (const p of v) {
    const prev = ps[ps.length - 1];
    if (prev && !p.vowel && !prev.vowel && p.ipa === prev.ipa) continue;
    ps.push(p);
  }
  const stressedCount = ps.filter((p) => p.stressed).length;
  if (stressedCount > 1) {
    // a second written accent is an enclitic's, thrown back onto this word
    // (σπέρματός): the word's own stress is the first
    const first = ps.findIndex((p) => p.stressed);
    return ps.map((p, k) => (p.stressed && k > first ? { ...p, stressed: false } : p));
  }
  if (stressedCount > 0 || ps.filter((p) => p.vowel).length < 2) return ps;
  let last = -1;
  ps.forEach((p, k) => {
    if (p.vowel) last = k;
  });
  return ps.map((p, k) => (k === last ? stress(p) : p));
}

/** The phones of each word of a spelling, or null when it is not said. */
function koineWords(spelling: string): Phone[][] | null {
  const s = koineKey(spelling);
  if (s === null) return null;
  return s
    .split(" ")
    .filter((w) => w !== "")
    .map(wordPhones);
}

// ---- Output ----------------------------------------------------------------

// consonant pairs that begin a syllable (Greek words begin with them)
const ONSETS = new Set([
  "p r",
  "p l",
  "p n",
  "p s",
  "t r",
  "t l",
  "k r",
  "k l",
  "k n",
  "k s",
  "k t",
  "p t",
  "f r",
  "f l",
  "f θ",
  "θ r",
  "θ l",
  "θ n",
  "x r",
  "x l",
  "x θ",
  "v r",
  "v l",
  "ɣ r",
  "ɣ l",
  "ɣ n",
  "ð r",
  "m n",
  "t m",
  "s p",
  "s t",
  "s k",
  "s f",
  "s θ",
  "s x",
  "s m",
  "z m",
  "z v",
]);
const ONSETS3 = new Set(["s t r", "s p r", "s k l"]);

/** Indexes where a syllable begins (the first is 0). */
function syllableStarts(ps: Phone[]): number[] {
  const vowels = ps.flatMap((p, k) => (p.vowel ? [k] : []));
  if (vowels.length === 0) return [0];
  const starts = [0];
  for (let j = 1; j < vowels.length; j++) {
    const prev = vowels[j - 1];
    const cur = vowels[j];
    // consonants between two vowels: the onset is the longest tail of them
    // that can begin a word (one, or a known pair, or s + pair)
    const cs = ps.slice(prev + 1, cur).map((p) => p.ipa);
    const n = cs.length;
    if (n === 0) starts.push(cur);
    else if (n >= 3 && ONSETS3.has(cs.slice(n - 3).join(" "))) starts.push(cur - 3);
    else if (n >= 2 && ONSETS.has(cs.slice(n - 2).join(" "))) starts.push(cur - 2);
    else starts.push(cur - 1);
  }
  return starts;
}

function render(ps: Phone[], mark: string, get: (p: Phone) => string): string {
  const starts = syllableStarts(ps);
  const vowels = ps.filter((p) => p.vowel).length;
  return ps
    .map((p, k) => {
      let m = "";
      if (starts.includes(k) && vowels > 1) {
        const end = starts.find((s) => s > k) ?? ps.length;
        if (ps.slice(k, end).some((q) => q.stressed)) m = mark;
      }
      return m + get(p);
    })
    .join("");
}

/**
 * The spelling in IPA, a stressed syllable marked ˈ (only in words of several
 * syllables), or null when it is not said.
 */
export function koineIpa(spelling: string): string | null {
  const ws = koineWords(spelling);
  return ws && ws.map((ps) => render(ps, "ˈ", (p) => p.ipa)).join(" ");
}

/**
 * The spelling as espeak-ng phoneme input for the grc voice (without the
 * [[ ]]), or null. A single syllable is marked stressed so it is said in full.
 */
export function koineEspeak(spelling: string): string | null {
  const ws = koineWords(spelling);
  return (
    ws &&
    ws
      .map((ps) =>
        ps.filter((p) => p.vowel).length > 1
          ? render(ps, "'", (p) => p.espeak)
          : "'" + ps.map((p) => p.espeak).join("")
      )
      .join(" ")
  );
}

// ---- File names ------------------------------------------------------------

// The audio file of a spelling is named by its key in ASCII, keeping every
// letter and mark apart, so two keys never share a name: the letters as in
// Beta Code (lowercase; keys have no capitals and no final ς) and the marks
// as digits.
const BETA: Record<string, string> = {
  α: "a",
  β: "b",
  γ: "g",
  δ: "d",
  ε: "e",
  ζ: "z",
  η: "h",
  θ: "q",
  ι: "i",
  κ: "k",
  λ: "l",
  μ: "m",
  ν: "n",
  ξ: "c",
  ο: "o",
  π: "p",
  ρ: "r",
  σ: "s",
  τ: "t",
  υ: "u",
  φ: "f",
  χ: "x",
  ψ: "y",
  ω: "w",
  "̓": "1",
  "̔": "2",
  "́": "3",
  "͂": "5",
  "̈": "6",
  "ͅ": "7",
  " ": "-",
};

/**
 * The file name (without directory) of a spelling's audio: its key in ASCII,
 * plus .mp3; null when it is not said.
 */
export function koineAudioName(spelling: string): string | null {
  const k = koineKey(spelling);
  if (k === null) return null;
  return (
    Array.from(k.normalize("NFD"))
      .map((c) => BETA[c] ?? "x" + (c.codePointAt(0) ?? 0).toString(16))
      .join("") + ".mp3"
  );
}
