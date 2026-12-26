// Swete's apparatus (#218): the variant notes at the foot of each page,
// transcribed as printed into data/sources/swete/apparatus/<book>/
// vN-LLLL.txt, one line per verse entry. This module parses those files,
// matches each note's lemma (the words before `]`) to a word span of our
// verse text, and turns every note into rows (one per witness). The format
// is in data/sources/swete/README.md ("The apparatus"). Pure functions: the
// commands are `npm run gsb:swete -- apparatus ...` (./swete-cli.ts).

import { type Box, baseLetters, bookVerses, type LeafPage, type OcrLine } from "./swete.js";

/** One reading of a note: an operator, the words printed, the witnesses that read them, and marks. */
export interface Reading {
  /** `om` (omit), `pr` (add before), `+` (add after), or "" (the words replace the lemma). */
  readonly op: "om" | "pr" | "+" | "";
  readonly words: readonly string[];
  readonly witnesses: readonly string[];
  /** Editorial words, parenthesized remarks and signs, as printed: `sup ras`, `(item 2)`, `※`. */
  readonly marks: readonly string[];
  /** Brooke–McLean: the words of the reading these are a variant of, printed inside it (`τας (τους m)`). */
  readonly printed?: readonly string[];
  /**
   * A reading printed inside the lemma (`πιειν (πειν B*) και φαγειν]`):
   * the index of the printed lemma word it stands for.
   */
  readonly at?: number;
  /**
   * A reading with no witness in a note with its own lemma that another
   * note follows (3 Kgdms 11:5 `Μωαβ (...)] + εν τω ορει ... (λ sup ras Aᵃ)
   * | ...`): Swete leaves its witness unstated; one row, no witness, the
   * status `unattributed` (round 8).
   */
  readonly unattributed?: true;
}

/** One note: the lemma as printed (or supplied by us, `{...}`), the witnesses printed with it, its readings. */
export interface Note {
  readonly lemma: readonly string[];
  /** The lemma is ours (`{...}`): Swete prints none, the reading alone. */
  readonly ours: boolean;
  /** Witnesses printed before `]`: they read the lemma (`επιστραφητι B*A]`). */
  readonly lemmaWitnesses: readonly string[];
  readonly readings: readonly Reading[];
  /**
   * A note with its own lemma and no witness at all (judg 7:4 `συν σοι]
   * μετα σου (bis) | πας] ...`): Swete leaves the witness unstated; its
   * rows have none and the status `unattributed`.
   */
  readonly unattributed?: true;
}

/** A text line of an apparatus file: the verse entry it is (`1:11`, `inscr`, `subscr`) and its notes. */
export interface EntryLine {
  readonly line: number;
  readonly ref: string;
  readonly text: string;
  readonly notes: readonly Note[];
}

/** A parsed apparatus file: header values and the entry lines; problems instead of a throw. */
export interface ApparatusFile {
  readonly scan: string | null;
  readonly leaf: number | null;
  readonly printedPage: string | null;
  readonly box: readonly number[] | null;
  readonly done: readonly string[] | null;
  /**
   * The margin siglum as printed (`# collated ℵAQΓ`): the manuscripts the
   * leaf's notes collate besides the text's own; `-` for none (Daniel's
   * `Syr`); null where the header line is not written yet.
   */
  readonly collated: string | null;
  /**
   * Sigla Swete misprinted (`# misprint 1:8 Eᵃ`, owner, 2026-12-07, #217):
   * on the verse line REF, the witness SIGLUM as printed names no
   * manuscript the leaf collates. Its rows keep the siglum, with the status
   * `misprint`, and are no witness's reading.
   */
  readonly misprints: readonly { readonly ref: string; readonly siglum: string }[];
  readonly lines: readonly EntryLine[];
  readonly problems: readonly string[];
}

/**
 * A Greek witness siglum as printed, with its correctors and marks (A, B*,
 * Bᵃᵇ, ℵᶜ·ᵃ, Aᵐᵍ, Dˢⁱˡ, 87ᵛⁱᵈ). Swete's lists of sigla (vol. I leaf 32, vol.
 * II leaf 20, vol. III leaf 24) and the leaves print: a Latin capital (A B C
 * D E F G ... O Q R T U V Z), ℵ, the Greek capitals Γ Δ Θ Λ Π that are not
 * Latin look-alikes, and a number of two or three digits (87, Chisianus, in
 * Daniel). Swete's italic capitals (𝐷, Grabe's readings of the lost parts of
 * Cotton Genesis, beside the roman D of its fragments) are the mathematical
 * italic letters 𝐴-𝑍. The Psalms of Solomon have lower-case sigla (c h i l m p r v):
 * `parseApparatus(text, { lowerSigla: true })`.
 */
const UPPER = String.raw`(?:[A-Z𝐴-𝑍]|ℵ|[ΓΔΘΛΠ]|[0-9]{2,3})`;
const LOWER = String.raw`(?:[A-Z𝐴-𝑍]|ℵ|[ΓΔΘΛΠ]|[0-9]{2,3}|[chilmprv])`;
// A comma joins two correctors of one manuscript: ℵᶜ·ᵃ,ᶜ·ᵇ (Isa leaf 150).
// Superscript parentheses are printed (Bᵃ⁽ᵛⁱᵈ⁾ᵇ, F¹⁽ᵐᵍ⁾), and a space inside
// one superscript (`Bᵃᵇ ᵐᵍ`, Swete's "ab mg").
// (round 8: a comma and a space, `ℵᶜ·ᵃ, ᶜ·ᵇ ᵐᵍ ⁱⁿᶠ` (esth 800), and a doubt
// spaced between two hands, `B¹ ? ᵃ?`)
const MOD = String.raw`(?:[*?·¹²³⁰-⁹⁽⁾]|\p{Lm}|, ?(?=\p{Lm})| (?=[\p{Lm}⁽¹²³])| (?=\? \p{Lm})|(?<=\p{Lm}) (?=\*))*`;
const siglumRx = (lower: boolean) => new RegExp(`${lower ? LOWER : UPPER}${MOD}`, "gu");
const siglaRx = (lower: boolean) => new RegExp(`^(?:${lower ? LOWER : UPPER}${MOD})+$`, "u");

/**
 * Citations of a version or of the Three, which rule 21 (data/AGENTS.md)
 * keeps out: drop them from the file and record each in the leaf's
 * decisions. A capitalized Latin word (Syr, Syrᵛⁱᵈ, Syr-hex, Aq, Arm), not a
 * siglum, or a siglum of the Three (α′ σ′ θ′, and οἱ γ′ λ′ π′), but not ο′,
 * the Seventy (`κατα τους ο′ 87`, Daniel's title), nor another primed
 * letter, a numeral (`ιʹ χρυσω̄`). Inside a note `readings` also tells a
 * numeral α′ σ′ θ′ in a reading from the siglum (`threeAt`).
 */
// (`Stich`, the Psalms' count of stichoi in each manuscript, is no version)
export const NOT_GREEK_WITNESS =
  /^(?:(?!Stich$)[A-Z][a-z]+(?:-[a-z]+)?\.?(?:[*?]|\p{Lm})*|[ασθγλπ][′'ʹ]|Ακ\.|Σ[υύ]\.|Θε\.)$/u;
/** The labels of the Three in F's margin: `Ακ.`, `Συ.`, `Θε.` (Aquila, Symmachus, Theodotion). */
const THREE_LABEL = /^(?:Ακ|Σ[υύ]|Θε)\.$/u;

/**
 * Whether TOKS[I], a primed α σ θ γ λ π, is a siglum of the Three: γ′ λ′ π′
 * after οἱ (`οἱ γ′`); α′ σ′ θ′ alone, before a reading (`σ′ ο ταραξας`) or
 * after one (`ενι α′`), but not a numeral inside a reading, with words of
 * the reading on both sides (`+ α′ ετη`, `hab θ′ χρυσω̄`). (ponytail: a
 * numeral α′ σ′ θ′ that ends a reading is taken for the Three; the agent
 * flags it.)
 */
function threeAt(toks: readonly string[], i: number, lemma: readonly string[] = []): boolean {
  const t = toks[i];
  if (!/^[ασθγλπ][′'ʹ]$/u.test(t)) return false;
  // a number for a number word of the lemma or the reading (exod 30:23
  // `και καλ. ευωδ. διακοσιους] ϗ καλ. ευωδ. σ′ Aᵃ ᵐᵍ`: σ′ is 200)
  if ([...lemma, ...toks].some((w) => NUMBER_WORD.test(baseLetters(w)))) return false;
  // `adscr α′ Bᵃ ᵐᵍ`, `adscr δ′ Bᵃ ᵐᵍ γ′ A¹ ᵐᵍ` (exod 175): numbers written in
  // a margin, the commandments', after `adscr`
  if (toks.slice(0, i).some((x) => ADSCR.test(x))) return false;
  const prev = baseLetters(toks[i - 1] ?? "");
  // (but `οι γ′ στιχοι`, "the three lines", is a numeral: Isa 3:24, round 9)
  if (/^[γλπ]/u.test(t)) return prev === "οι" && !/^στιχ/u.test(baseLetters(toks[i + 1] ?? ""));
  const three = (s: string) => /^[ασθ][′'ʹ]$/u.test(s);
  const before = ["+", "pr", "om", "hab"].includes(prev) || (GREEK.test(prev) && !three(prev));
  // (a count after the word it counts, beside another numeral: Ps subscr
  // `ψαλμοι ρν′ και ιδιογραφος α′ A`, round 9)
  if (
    GREEK.test(prev) &&
    !three(prev) &&
    toks.some((x, j) => j !== i && NUMERAL.test(x) && !/^[ασθγλπ][′'ʹ]$/u.test(x))
  )
    return false;
  const next = toks[i + 1] ?? "";
  const after = GREEK.test(next) && !three(next) && !next.startsWith("(");
  return !(before && after);
}

/** Origen's signs, as printed (`※`, `÷`, `↙`, `∸`). */
const SIGN = /^[※÷↙∸]$/u;

/** Roman D or italic 𝐷, as the cleanup leaves it for the transcriber to read on the image. */
const DD = "⟨D/𝐷⟩";

const GREEK = /\p{Script=Greek}/u;
/** A Greek number word, unaccented (`διακοσιους`, `πεντηκοντα`, `χιλιαδας`). */
const NUMBER_WORD =
  /^(?:δυο|τρει[ςσ]|τρια|τεσσαρ|τεσσερ|πεντε|εξ(?=$)|επτα|οκτω|εννεα|δεκα|ενδεκα|δωδεκα|εικοσι|τριακοντα|τεσσαρακοντα|πεντηκοντα|εξηκοντα|εβδομηκοντα|ογδοηκοντα|ενενηκοντα|εκατον|(?:δια|τρια|τετρα|πεντα|εξα|επτα|οκτα|ενα)κοσι|χιλι|μυρι)\p{L}*$/u;
const ADSCR = /^adscr\.?$/u;
/** The Greek article, unaccented. */
const ARTICLE = /^(?:ο|η|το|του|της|τω|τη|τον|την|οι|αι|τα|των|τοις|ταις|τους|τας)$/u;
/** A numeral, a Greek letter or two with the numeral sign: `α′`, `ιβʹ`. */
const NUMERAL = /^\p{Script=Greek}{1,3}[′'ʹ]$/u;
/** A gap: `...` (or more dots, `......`, or two, `..`), `…` or `—`. */
const isGap = (t: string) => /^(?:—|\.{2,}|…)$/u.test(t);
/**
 * The verse a span ends in, printed after its dash where it is another
 * (Brooke–McLean's `και 2°—(8) στερεωμα`): `(8)`, a lettered one `(24 z)`,
 * one of another chapter `(xvi. 15)`.
 */
const PLACE = String.raw`\((?:([ivxlcIVXLC]+)\.? )?([0-9]+) ?([a-z]?)\)`;
export const PLACE_TOKEN = new RegExp(`^${PLACE}$`, "u");
/** A lemma's words with its dashes and the verse after one (`PLACE`) as tokens of their own. */
export const lemmaTokens = (s: string): string[] =>
  s.replace(/—/gu, " — ").match(new RegExp(`${PLACE}(?=\\s|$)|\\S+`, "gu")) ?? [];
/** An occurrence: `2°`, `(2°)` after a manuscript's spelling, `1°,` in a list (`ουτε 1°, 2°, 3°`). */
// (Swete's misprint `2ᶜ` for 2°, exod 34:21 `καταπαυσις 2ᶜ]`, read as 2°)
const OCC = /^\(?[0-9]+[°ᶜ]\)?,?$/u;
const occN = (t: string) => Number(t.replace(/\D/g, ""));

/** The printed words of a lemma: no occurrence, gap or remark. */
const lemmaWords = (lemma: readonly string[]) =>
  lemma.filter((t) => !OCC.test(t) && !t.startsWith("(") && GREEK.test(t));

/** How the sigla of one book are read. */
interface Sigla {
  /** The Psalms of Solomon's lower-case sigla are read too. */
  readonly lower: boolean;
  /** A primed letter is a numeral, never the Three (the Psalms of Solomon, the Odes, the Maccabees). */
  readonly numerals: boolean;
  readonly is: (t: string) => boolean;
  readonly split: (t: string) => string[];
}
const siglaOf = (lower: boolean, numerals = lower): Sigla => {
  const one = siglumRx(lower);
  const all = siglaRx(lower);
  return {
    lower,
    numerals,
    // (round 11) `codd`, all the manuscripts, is a witness too (Ps Sol 18:4
    // `{υἱοὺς} υιον codd`)
    is: (t) => t === CODD || (all.test(t) && !NOT_GREEK_WITNESS.test(t)),
    split: (t) => (t === CODD ? [t] : (t.match(one) ?? []).flatMap(hands)),
  };
};
/** `codd`: all the manuscripts Swete collates, a witness (round 11). */
const CODD = "codd";

/** Swete's raised Latin words in a siglum (iam, ante, antea, salt, vix, comm, ...). */
const RAISED_LATIN = "(?:ⁱᵃᵐ|ᵃⁿᵗᵉᵃ?|ˢᵃˡᵗ|ᵛⁱˣ|ᶜᵒᵐᵐ|ᵗˣᵗ|ᵖᵒˢᵗᵉᵃ|ⁿⁱˢⁱ|ᵉᵗ)(?!\\p{Lm})";

/**
 * One siglum's superscript naming two hands, as two witnesses: the first
 * hand and a corrector (`B*ᵛⁱᵈᶜ` B*ᵛⁱᵈ and Bᶜ, `B*⁽ᵛⁱᵈ⁾ ᵇ?`, `B*?ᵃᵇ`), or
 * two doubtful correctors (`A¹?ᵃ?` A¹? and Aᵃ?). Correctors that agree stay
 * one witness (`Bᵃᵇ`, `Bᵃ?ᵇ`, `B¹ᵇ`).
 */
function hands(s: string): string[] {
  const m = /^((?:[0-9]{2,3}|\P{M}))(.*)$/su.exec(s) as RegExpExecArray;
  const [, base, mods] = m;
  // (round 8) two hands printed apart in one superscript, each a witness:
  // spaced (`ℵ¹ ᶜ·ᵃ`, `B¹ ? ᵃ?`, `Aᵃ? ᵇ?`), with `et` (`ℵᶜ·ᵃ ᵉᵗ ᶜ·ᶜ`, `B* ᵉᵗ
  // ᵇ ᵛⁱᵈ`) or a comma (`ℵᶜ·ᵃ,ᶜ·ᵇ`, `ℵᶜ·ᵃ, ᶜ·ᵇ ᵐᵍ ⁱⁿᶠ`); set close they
  // agree and stay one (`Bᵃᵇ`, `B¹ᵇ`)
  // (a comma only before a whole corrector, `ᶜ·ᵇ`: esth 1:12 `ℵᶜ,ᵃ ᵐᵍ` is one)
  // (never inside a raised parenthesis, and a comma and a space before any
  // hand: Isa 28:8 `ℵ¹, ᵃ ⁽ᵛᵉˡ ᵃ·ᵇ⁾, ᶜ·ᵇ` is ℵ¹, ℵᵃ ⁽ᵛᵉˡ ᵃ·ᵇ⁾ and ℵᶜ·ᵇ)
  // (round 9) Raised Latin words are never a hand: a mark on the hand they
  // qualify, kept in its siglum (`ℵⁱᵃᵐ ᵃⁿᵗᵉ ᶜ·ᵃ`, "already before c.a",
  // one witness; `ℵᶜ·ᵃ ᵉᵗ ᵃⁿᵗᵉᵃ`, `ℵ* ᶜᵒᵐᵐ`, `ℵˢᵃˡᵗ ᶜ·ᵃ` one each)
  const hand = String.raw`(?=[ᵃᵇᶜ¹²³])(?!${RAISED_LATIN})`;
  const apart = mods.split(
    new RegExp(
      String.raw`(?:, ?(?=ᶜ·|[¹²³])|, ${hand}|,? ᵉᵗ (?:${hand}|(?=ⁱᵃᵐ))|(?<!${RAISED_LATIN}) ${hand})(?![^⁽]*⁾)`,
      "u"
    )
  );
  if (apart.length > 1) return apart.flatMap((x) => hands(base + x.replace(/ \?$/u, "?")));
  const two =
    new RegExp(String.raw`^(\*(?:\?|⁽[^⁾]*⁾|ᵛⁱᵈ| )*)(${hand}.*)$`, "u").exec(mods) ??
    /^([¹²³]\?)([ᵃᵇᶜ].*)$/u.exec(mods);
  return two ? [base + two[1].trimEnd(), ...hands(base + two[2])] : [s];
}

/**
 * The tokens of a note: words, with a parenthesized remark `(item 2)` or a
 * quoted one (`"adest litura sed fortuita vid"`) kept whole. A parenthesis
 * printed against a siglum (`B*F(α.|για)`) is its own token, a superscript
 * printed after a space (`Bᵃᵇ ᵐᵍ`, `ℵᶜᵉʳᵗᵉ *`) joins its siglum, and a gap
 * `...` (or `......`) printed without spaces (`αρχειν...νυκτος`) is its own
 * token. A word printed with dots for its lost end or start (`κακ...`,
 * `ενε...`, `.αι`, `...πορ.`) stays one word.
 */
function tokens(s: string): string[] {
  const out: string[] = [];
  // (a bracketed remark of several words, `[ν superscr]`, is one token)
  // (a quoted remark, straight or curly, is one token, `"εις saltem ει"`;
  // a bracket of several words is a remark unless letters follow it:
  // `[τη ημε]ρα` is words)
  // (a group may hold one more, Joel 2:17 `(καταρξε (-ξαι ℵᶜ·ᵇ) αυτων ℵᶜ·ᵃ, ᶜ·ᵇ)`, round 8)
  const rx =
    /"[^"]*"|“[^”]*”|‘[^’]*’|\((?:[^()]|\([^()]*\))*\)|\[[^\]\s]* [^\]]*\](?![^\s|])|[^\s(]+/gu;
  // a doubtful restoration in brackets set close to the letters before it
  // (num 21:16 `συναγαγ—|[συναγαγειν ?]`) is a remark of its own
  const all = s.replace(/(?<=\S)(\[[^\]\s]* \?\])/gu, " $1").match(rx) ?? [];
  for (const [k, tok] of all.entries()) {
    // a doubt spaced between two hands, `B¹ ? ᵃ?` (round 8): one siglum
    if (
      tok === "?" &&
      out.length > 0 &&
      /[\p{Lm}¹²³*]$/u.test(out[out.length - 1]) &&
      /^\p{Lm}/u.test(all[k + 1] ?? "")
    ) {
      out.push(`${out.pop() as string} ?`);
      continue;
    }
    // A bracket of Greek words with no Latin is letters a manuscript has
    // lost, words (gen 24:33 `ο]υ μη [φαγω εως του] λα..`); a remark has
    // Latin (`[ν superscr]`, `[sic]`).
    if (/^\[.*\s.*\]$/u.test(tok) && tok.split(" ").every((w) => GREEK.test(w))) {
      out.push(...tok.split(" "));
      continue;
    }
    // A superscript printed after a space ends where a siglum begins:
    // `Bᵃᵇ ᵐᵍAF`, `Bᵃᵇ ⁽ᵛⁱᵈ⁾AF`, `Bᵃ ᵐᵍ ⁱⁿᶠA` (the raised letters join the
    // siglum before, the rest are sigla of their own).
    const close =
      // (a comma inside, Zeph 3:15 `ℵᶜ·ᵃ ⁽ᵛⁱᵈ⁾,ᶜ·ᵇA`: A is its own)
      /^([\p{Lm}⁽⁾¹²³?·*,]*[\p{Lm}⁽¹²³][\p{Lm}⁽⁾¹²³?·*,]*)((?:[A-Z𝐴-𝑍ℵΓΔΘΛΠ]|[0-9]{2,3}).*)$/u.exec(
        tok
      );
    if (close && out.length > 0) out.push(`${out.pop() as string} ${close[1]}`);
    const t = close && out.length > 0 ? close[2] : tok;
    // (and a comma after, `ᵃ·ᵇ⁾,`, `ℵ¹ᶠᵒʳᵗ, ᶜ·ᵃ, ᶜ·ᵇ`, round 9)
    const raised = /^[\p{Lm}⁽⁾¹²³?·*]+,?$/u.test(t) && /[\p{Lm}⁽¹²³]/u.test(t);
    if (out.length > 0 && (raised || (t === "*" && /\p{Lm}$/u.test(out[out.length - 1])))) {
      out.push(`${out.pop() as string} ${t}`);
      continue;
    }
    // `αυγ..Bᵃ`, `ε...F`: letters lost, then the siglum set close
    // (and a single point, deut 22:26 `+ αυτου.AF`: a point, then the sigla)
    // (or a raised point, Zech 8:19 `ει·ℵ*`, round 8)
    const lost =
      /^(\p{L}[^.\s]*\.+)((?:[A-Z𝐴-𝑍ℵ]|[0-9]{2,3}).*)$/u.exec(t) ??
      /^(\p{Script=Greek}[^.·\s]*·)((?:[A-Z𝐴-𝑍ℵ]|[0-9]{2,3}).*)$/u.exec(t);
    // (sigla, then `+` set close, Isa 32:14 `QΓ+ποιμνιων`, `ℵᶜ·ᵇ+ παντα`, round 9)
    const plus = /^([^+]+)(\+(?:\p{Script=Greek}.*)?)$/u.exec(t);
    if (lost && siglaRx(false).test(lost[2])) out.push(lost[1], lost[2]);
    else if (plus && siglaRx(false).test(plus[1])) out.push(plus[1], plus[2]);
    // (restored letters starting a gap, `[επακου]σατε...παλιν`, split too,
    // Isa 8:9, round 9)
    else if (
      /^[("“‘]|^\[(?![^\]\s]*\]\p{L})/u.test(t) ||
      /^(?:\p{L}[^.…]*(?:\.{3,}|…)|(?:\.+|…)[^.…]+\.?)$/u.test(t)
    )
      out.push(t);
    else out.push(...t.split(/(\.{3,}|…)/u).filter((x) => x !== ""));
  }
  return out;
}

/** S split at C where no parenthesis is open (` | ` inside `(ν αυτω | συν Bᵃᵇᵐᵍᵍ)` is not a separator). */
function splitTop(s: string, c: RegExp): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")") depth = Math.max(0, depth - 1);
    else if (depth === 0) {
      const m = c.exec(s.slice(i));
      if (m?.index === 0) {
        out.push(s.slice(from, i));
        from = i + m[0].length;
        i = from - 1;
      }
    }
  }
  return [...out, s.slice(from)];
}

/**
 * The `]` that ends a lemma: the first not closing a `[` (Swete's brackets
 * mark letters a manuscript has lost: `ευλ[ογησεν] D`, `[sic]`), -1 if none.
 */
function lemmaEnd(s: string): number {
  const open: number[] = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "[") open.push(i);
    else if (s[i] === "]") {
      if (open.length === 0) return i;
      open.pop();
    }
  }
  // Swete's `[` misprinted for `]` (gen 61 `εισεσπασαντο [επεσπασαντο E`):
  // a `[` after a word that nothing closes ends the lemma.
  const k = open[0] ?? -1;
  return k > 0 && /\s/u.test(s[k - 1]) && /\S/u.test(s.slice(0, k)) ? k : -1;
}

/**
 * A ref: Swete's `c:v`, a range (`3:91-92`, across chapters `1:29-2:3`),
 * verses a note names together (`2:22,24`), or a title.
 */
const REF =
  /^(?:[0-9A-Z]+:[0-9]+[a-z]*(?:-(?:[0-9A-Z]+:)?[0-9]+[a-z]*)?(?:,[0-9]+[a-z]*(?:-[0-9]+[a-z]*)?)*|inscr|subscr)$/;

/**
 * Whether TOKS[I] is a witness: a siglum, but not a count of letters (`seq
 * ras 10 litt`, `sup ras 10 vel 11 litt`).
 */
const witnessAt = (toks: readonly string[], i: number, sg: Sigla) =>
  sg.is(toks[i]) &&
  // (a Greek capital beside `pro` or after `inter` is a letter: 2 Chr 7:6
  // `Λευειται] Δ pro Λ B* ᵛⁱᵈ`)
  !(
    /^[ΓΔΘΛΠ]$/u.test(toks[i]) &&
    (toks[i + 1] === "pro" ||
      toks[i - 1] === "pro" ||
      toks[i - 1] === "inter" ||
      // (or written over an erasure or above, Jer 41:16 `Γαβαων] Γ sup ras
      // B? (prius Ψ)`, round 10)
      (toks[i + 1] === "sup" && toks[i + 2] === "ras" && sg.is(toks[i + 3] ?? "")) ||
      (/^(?:rescr|superscr)$/u.test(toks[i + 1] ?? "") && sg.is(toks[i + 2] ?? "")))
  ) &&
  // (a letter whose traces are seen is a letter, 1 Chr 8:36 `Μαισα] sup M
  // vestigia appar ras et litur in B`, #217)
  !(/^\S$/u.test(toks[i]) && toks[i + 1] === "vestigia") &&
  !(
    /^[0-9]+$/.test(toks[i]) &&
    (/^(?:lit|vel|circ|fere)/.test(toks[i + 1] ?? "") || toks[i - 1] === "vel" || verseAt(toks, i))
  ) &&
  !placeAt(toks, i);

/**
 * Whether TOKS[I] is a place, never a siglum (round 8): a chapter's Roman
 * numeral or a verse after `usque` or `ad` (`usque XX 14`, `usque ad XVI
 * 21`, `usque 19`), a verse after `cf.` (`(cf. 21 : om A)`), `post` or
 * `ante` (Joel 2:18 `post 18 dist B`, a division after the verse), and a
 * chapter after `exc` (1 Esd 8:1 `(Εζρ ubique exc IX 1)`).
 */
const placeAt = (toks: readonly string[], i: number): boolean =>
  (/^(?:[0-9]+|[IVXLC]+)$/u.test(toks[i]) &&
    /^(?:usque|ad|cf\.?|post|ante|exc)$/u.test(toks[i - 1] ?? "")) ||
  // (a chapter and verse after `a`/`ab`, "from", Odes 10:57 `a IX 1
  // repetito T`)
  (/^[IVXLC]+$/u.test(toks[i]) &&
    /^ab?$/u.test(toks[i - 1] ?? "") &&
    /^[0-9]+$/u.test(toks[i + 1] ?? "")) ||
  // (a gap to another chapter, Ps 65:20 `ος ουκ...LXVIII 3 υποστασις`)
  (/^[IVXLC]{2,}$/u.test(toks[i]) &&
    /(?:\.{2,}|…|—)$/u.test(toks[i - 1] ?? "") &&
    /^[0-9]+$/u.test(toks[i + 1] ?? "")) ||
  (/^[0-9]+$/u.test(toks[i]) && i > 0 && /^[IVXLC]+$/u.test(toks[i - 1]) && placeAt(toks, i - 1));

/**
 * Whether TOKS[I], a number, is a verse after `item` or `ita` (`item 14`,
 * `(ita 9, 17)`, `(item 5, 6, 7, 8)`): verses, never sigla.
 */
function verseAt(toks: readonly string[], i: number): boolean {
  let j = i - 1;
  // (and `N bis,`, Ezek 46:5 `item 7, 11, 14 bis, 15, 20`, round 10)
  while (
    j >= 0 &&
    (/^[0-9]+,$/.test(toks[j]) ||
      (/^(?:bis|ter),$/u.test(toks[j]) && /^[0-9]+$/.test(toks[j - 1] ?? "")) ||
      // (and `N (remark),`, Odes 10:77 `item 80, 81, 84 (ut vid), 85`)
      (toks[j] === "," &&
        /^\(.*\)$/u.test(toks[j - 1] ?? "") &&
        /^[0-9]+$/.test(toks[j - 2] ?? "")))
  )
    j -= /^[0-9]+,$/.test(toks[j]) ? 1 : toks[j] === "," ? 3 : 2;
  // (and after an order's `:`, 3 Kgdms 7:7-10 `hunc ord sequitur A: 8, 9, 7, 10`;
  // and after `vv.`, Num 35:4 `(ita infra vv. 7, 8, 13, 14 bis)`, #217)
  return /^(?:\(?(?:item|ita|vv?\.)|:)$/.test(toks[j] ?? "");
}

/** The parts of codex ℵ Swete names (`Cod Sin-Petr`, `Cod Frid-Aug`): not versions. */
const CODEX_PART = /^(?:Sin-Petr|Frid-Aug)$/u;
/** Latin of a witness lacking the text, resuming it, or not legible there (`hiat C`, `de C non liq`). */
const LACUNA =
  /^(?:hiat|deest|desunt|periit|perier|hactenus|inc|liq|superest|supersunt|legi|perobscura|extersa|absciss[ae]?|desiderantur|evan|liquet)$/u;

/** Latin words after which Swete names a place in our text: `συ post ενποιη A`, `usque Ισραηλ 2°`. */
// (round 7: `forte`, an alternative reading Swete offers, `Ιοδ vel forte Ιολ
// B?`; `pro`, letters written for others, `Δ pro Λ B*`, `pro χ 2° ω B*`;
// `inter`, a place inside a word, `inter με et τρων ins ...`)
// (round 8: `ab`, where a lacuna begins, Ps 34:1-2 `omnia perier in U ab
// αδ[ικουντας] usque ...`)
const NAMING: ReadonlySet<string> = new Set([
  "post",
  "ante",
  "usque",
  "forte",
  "pro",
  "inter",
  "ab",
]);

/**
 * The note parts of NOTE's tokens after `]` (or the whole note without one):
 * groups of words ended by their witnesses. A group starts at `om`, `pr` or
 * `+`, or at a Greek word after witnesses; editorial words and remarks go
 * with the group they stand in. LEMMA, where the note has one, places a
 * parenthesized reading of part of a reading (`υμιν τουτο (τουτο Aᶜ?ᵐᵍ) A`)
 * on its own lemma word.
 */
function readings(
  given: readonly string[],
  where: string,
  problems: string[],
  sg: Sigla,
  lemma: readonly string[] = []
): Reading[] {
  // (round 8) `in X` before a remark of X's that names no other witness
  // (`in C superest tantum σσευσεν ...`, `quae seq in A vix possunt legi usque
  // 19`): X is the witness of the remark, read as printed after it
  // (round 10: `de X` before the letters it keeps, Isa 51:7 `(de Q* φ
  // tantum superest)`, "of Q* only φ survives")
  const k0 = given.findIndex(
    (t, i) =>
      (t === "in" || (t === "de" && GREEK.test(given[i + 2] ?? ""))) &&
      witnessAt(given, i + 1, sg) &&
      // (or the letters it keeps first, Job 31:23 `(in C σω tantum superest)`)
      (/^[a-z]/u.test(given[i + 2] ?? "") ||
        (i + 2 < given.length && given.slice(i + 2).some((x) => LACUNA.test(x)))) &&
      !given.some((_, j) => j > i + 1 && witnessAt(given, j, sg))
  );
  let toks = k0 < 0 ? given : [...given.slice(0, k0 + 1), ...given.slice(k0 + 2), given[k0 + 1]];
  type Open = {
    op: Reading["op"];
    words: string[];
    witnesses: string[];
    marks: string[];
    at?: number;
  };
  // `(sed 𝐷 ατεκνωθω)` (gen 27:45): the siglum printed before its reading
  // inside a `sed` remark; read as the reading, then its witnesses.
  const w = toks.findIndex((t, i) => i > 0 && !witnessAt(toks, i, sg));
  if (
    toks[0] === "sed" &&
    w > 1 &&
    toks.slice(w).every((t, i) => GREEK.test(t) && !witnessAt(toks, w + i, sg))
  )
    toks = ["sed", ...toks.slice(w), ...toks.slice(1, w)];
  // (`(sed om 𝐷)`, gen 37:5: `sed` before an operator is a mark of its reading)
  else if (toks[0] === "sed" && ["om", "pr", "+"].includes(toks[1] ?? ""))
    toks = [toks[1], "sed", ...toks.slice(2)];
  // (round 7) the same with no `sed`, in a group: what a witness shows of a
  // word (gen 35:2 `καθαρισασθε A𝐷 (D ...ισασθε)]`), and a witness `sine`
  // words, which has the rest (gen 40:11 `τας χειρας AD (𝐷 sine τας)]`: 𝐷
  // omits τας)
  else if (
    w > 0 &&
    witnessAt(toks, 0, sg) &&
    toks
      .slice(w)
      .every(
        (t, i) => (GREEK.test(t) || isGap(t)) && !/^[(["“]/u.test(t) && !witnessAt(toks, w + i, sg)
      )
  )
    toks = [...toks.slice(w), ...toks.slice(0, w)];
  else if (
    w > 0 &&
    witnessAt(toks, 0, sg) &&
    toks[w] === "sine" &&
    toks.slice(w + 1).every((t) => GREEK.test(t) && !/^[(["“]/u.test(t))
  )
    toks = ["om", ...toks.slice(w + 1), ...toks.slice(0, w)];
  // (round 10) Daniel's sign, then `(om 87)` (`÷ (om 87) τη χρυση 87ᵛⁱᵈ`):
  // 87 lacks the sign, not the words; the mark `(om ÷)` on its reading
  toks = toks.flatMap((t, i) =>
    SIGN.test(t) && /^\(om \S+\)$/u.test(toks[i + 1] ?? "")
      ? [`(om ${t})`]
      : SIGN.test(toks[i - 1] ?? "") && /^\(om \S+\)$/u.test(t)
        ? []
        : [t]
  );
  const out: Open[] = [];
  let cur: Open | null = null;
  // readings of one witness at their own places (num 21:19 `.α—|ηλ (1°)
  // .α.|λιηλ (2°) F`): waiting for the witness after the last
  let pending: Open[] = [];
  // after `post`, `ante`, `usque`: the Greek words name a place, they are not read
  let naming = false;
  let namedBy = "";
  const fresh = (op: Reading["op"]) => {
    cur = { op, words: [], witnesses: [], marks: [] };
    out.push(cur);
    return cur;
  };
  /**
   * A parenthesized remark or spelling with no sigla after a witness of C
   * (TOKS[I]). A remark with Latin in it, or a spelling nothing follows,
   * is of the witness before it only (`αυτας Bᵃᵇ (sup ras) AF`, `αερος B*
   * Fᵛⁱᵈ (.ερος)`); a Greek spelling with sigla after it is theirs
   * (`βασιλειων B?A (βασιλιω̄) F`, `ατειχιστοις Bᵃᵇ et (ατιχ.) AF`): a
   * whole word is their reading, a part (`(-ται)`, `(..τε)`, `(ατιχ.)`)
   * a mark on it.
   */
  const scoped = (c: Open, t: string, i: number) => {
    const et = c.marks.at(-1) === "et";
    if (et) c.marks.pop();
    const next = toks[i + 1] === "et" ? i + 2 : i + 1;
    const follows = next < toks.length && witnessAt(toks, next, sg);
    const inner = tokens(t.slice(1, -1));
    const spelling = inner.every((w) => GREEK.test(w)) && !/[a-z?]/u.test(t);
    const rest = { op: c.op, words: [...c.words], marks: c.marks.filter((m) => m !== "et") };
    // `A et (om διαγλυψεις) F` (exod 28:11): a remark between `et` and a
    // siglum is of the sigla after it
    if (et && follows && !spelling) {
      cur = { ...rest, witnesses: [], marks: [...rest.marks, t] };
      out.push(cur);
      return;
    }
    // (a spelling with letters lost is what the witness before shows, gen
    // 34:16 `οικησομεν D (...κησομ[εν]) E`: D's)
    const lost = inner.some((x) => /^[.…]|[[\]]/u.test(x));
    if (spelling && follows && !lost) {
      const whole = inner.every((w) => /^\p{L}/u.test(w) && !/[.-]/u.test(w));
      cur = {
        ...rest,
        ...(whole ? { words: inner } : {}),
        witnesses: [],
        marks: whole ? rest.marks : [...rest.marks, t],
      };
      out.push(cur);
      return;
    }
    if (c.witnesses.length === 1 && !follows) {
      c.marks.push(t);
      return;
    }
    const w = c.witnesses.pop() as string;
    if (c.witnesses.length === 0) out.splice(out.indexOf(c), 1);
    out.push({ ...rest, witnesses: [w], marks: [...rest.marks, t] });
    if (follows) {
      cur = { ...rest, witnesses: [] };
      out.push(cur);
    } else cur = out[out.length - 1];
  };
  /** Whether TOKS[I] starts Latin words, then Greek words with a witness of their own. */
  const latinThenOwn = (i: number) => {
    let j = i;
    while (j < toks.length && /^[a-z]+\.?$/u.test(toks[j])) j++;
    return (
      j > i && j < toks.length && GREEK.test(toks[j]) && !witnessAt(toks, j, sg) && ownWitness(j)
    );
  };
  /** Whether the Greek words from TOKS[I] are followed by a witness of their own. */
  const ownWitness = (i: number) => {
    let j = i;
    while (j < toks.length && (GREEK.test(toks[j]) || isGap(toks[j])) && !witnessAt(toks, j, sg))
      j++;
    return j < toks.length && witnessAt(toks, j, sg);
  };
  /**
   * Whether TOKS[I] starts a remark that a witness lacks or resumes the
   * text, or cannot be read, with that witness after it (round 8: `hiat
   * C`, `de C non liq`, `cett desunt in U usque XX 14`, `quae seq
   * perobscura sunt in usque 19 inc A`): the remark is that witness's alone.
   */
  const lacunaRun = (i: number) => {
    if (
      !/^[a-z]+\.?$/u.test(toks[i]) ||
      /^(?:et|sed|hab|corr|sine|bis|ter|item|ita|om|pr)$/u.test(toks[i])
    )
      return false;
    let j = i;
    while (
      j < toks.length &&
      !witnessAt(toks, j, sg) &&
      toks[j] !== "|" &&
      !citesWitness(toks[j], sg)
    )
      j++;
    if (j >= toks.length || !witnessAt(toks, j, sg)) return false;
    let k = j + 1;
    while (k < toks.length && /^[a-z]+\.?$/u.test(toks[k])) k++;
    // (round 11: or a hand that undoes another's again, Jer 30:4 `superscr
    // σου ℵᶜ·ᵃ rurs extinx ℵᶜ·ᵇ`; or one that keeps the order, Odes 10:58
    // `om R: 58, 59 suum ordinem servant in T`)
    return toks.slice(i, k).some((t) => LACUNA.test(t) || t === "extinx" || t === "servant");
  };
  // `... (sed in ι parva ras latet inferius)` after a witness, with no
  // witness after: one remark of that witness (round 8: `Σαρ. B¹ ᵃ ᵛⁱᵈ sed
  // σ superscr post α`, 1 Chr 22:8 `εποι B¹ sed in ι ...`)
  let tail: { to: Open; marks: string[] } | null = null;
  // an ending in a group inside a reading, of a hand that also reads the
  // rest (Joel 2:17 `(καταρξε (-ξαι ℵᶜ·ᵇ) αυτων ℵᶜ·ᵃ, ᶜ·ᵇ)`): that hand
  // reads the word with the ending, round 8
  const endings: { to: Open; at: number; r: Reading }[] = [];
  toks.forEach((printed, i) => {
    if (tail !== null) {
      tail.marks.push(printed);
      return;
    }
    const c = cur as Open | null;
    const ended = c !== null && c.witnesses.length > 0;
    // A bracket with a witness among a reading's sigla is a group like a
    // parenthesized one (num 21:19 `Fᵐᵍ [Μανθαναειν F¹ ᵐᵍ]`: F¹ ᵐᵍ reads
    // Μανθαναειν)
    const bracket =
      ended && /^\[.*\s.*\]$/u.test(printed) && citesWitness(`(${printed.slice(1, -1)})`, sg);
    const t = bracket ? `(${printed.slice(1, -1)})` : printed;
    const wasNaming = naming;
    naming = false;
    if (
      // (and `postea`, `mox`: what a hand did later, Job 13:24 `(σοι ℵᶜ·ᵃ
      // postea restit σου)`, or words before it, 20:23 `ει 2° postea revoc`)
      // (round 10: and `rurs`, Isa 51:22 `(-τως ℵᶜ·ᵃ: ς rurs ras)`, the ς
      // erased again; and `in notis`, Dan 3:47 `δεηχειτο 87ᵉᵈ διηχ. in
      // notis`, the edition's notes)
      (/^(?:sed|postea|mox)$/u.test(t) ||
        toks.slice(i + 1).some((x) => /^(?:postea|mox|rurs|notis)$/u.test(x))) &&
      ended &&
      i + 1 < toks.length &&
      !toks.some((_, j) => j > i && witnessAt(toks, j, sg))
    ) {
      tail = { to: c, marks: [t] };
    } else if (t === "οι" && /^ο[′'ʹ]$/u.test(toks[i + 1] ?? "")) {
      // (round 8) Q's margin naming the Seventy, `οι ο′ ου σ. Qᵐᵍ` (Hos
      // 4:14): an attribution, a mark of the reading, never its words
      (c === null || ended ? fresh("") : c).marks.push(`${t} ${toks[i + 1]}`);
      naming = true;
      namedBy = "οι";
    } else if (wasNaming && namedBy === "οι" && /^ο[′'ʹ]$/u.test(t)) {
      // (its ο′, taken with οι)
    } else if (
      /^\([0-9]+\)$/.test(t) &&
      (GREEK.test(toks[i + 1] ?? "") || toks[i - 1] === "seqq")
    ) {
      // `+ (26) και απηλθεν ...`: a verse number printed inside a reading;
      // also after `seqq` (1 Macc 10:57 `cum seqq (58) coniung ℵ`)
      (c ?? fresh("")).marks.push(t);
    } else if (/^\(.+\)$/u.test(t) && sg.is(t.slice(1, -1))) {
      // `(Dᵛⁱᵈ)`: more witnesses for the reading, in parentheses
      (c ?? fresh("")).witnesses.push(...sg.split(t.slice(1, -1)));
    } else if (
      citesWitness(t, sg) &&
      c !== null &&
      !ended &&
      (c.op === "pr" || c.op === "+") &&
      c.words.length > 0
    ) {
      // Inside an addition, a parenthesized group with sigla is about its
      // words before it: `+ ... τη Λεβμνα (Λεμνα F) και ... AF` (F's
      // spelling), `+ και τας θυσιας υμων (om F* hab F¹ ᵐᵍ) και ... F`. It
      // rides on the addition as a mark. (ponytail: its witnesses get no rows
      // of their own; they are hands of the addition's witnesses so far.)
      c.marks.push(t);
    } else if (citesWitness(t, sg)) {
      // `(τις BᵃᵇA)`: the readings of other witnesses, in parentheses, or a
      // remark with its own sigla (`(om B*A)`, `(hab Aᵃ)`). Sigla printed
      // after it go with the reading before it: `πολις ℵ* (-λεις ℵᶜ·ᵇ) Q*`
      // is πολις in ℵ* and Q* (Isa leaf 150).
      const part = c !== null && !ended && c.op === "" && c.words.length > 0;
      // `pr σεμιδαλις Bᵃ?F (om B*ᵛⁱᵈA)`: they lack the addition, so read our text
      const added = c !== null && (c.op === "pr" || c.op === "+");
      const inner = itemsForAll(readings(tokens(t.slice(1, -1)), where, problems, sg, lemma));
      // `και παρακαλουντας (ita et R) και ... ℵᶜ·ᵃ` (Ps 68:21): R reads the
      // words so far too
      if (
        c !== null &&
        !ended &&
        c.words.length > 0 &&
        inner.length === 1 &&
        inner[0].words.length === 0 &&
        inner[0].marks[0] === "ita"
      ) {
        out.push({
          op: c.op,
          words: [...c.words],
          witnesses: [...inner[0].witnesses],
          marks: [...inner[0].marks],
        });
        cur = c;
        return;
      }
      // (round 10) Daniel's sign placed otherwise in 87, partway into the
      // reading (`※ ο λογος απ εμου (※ 87) απεστη 87`, `και τιμωριαν
      // (superscr ÷ 87) ζητησαι 87`): a mark on the reading, not a row of
      // its own over the whole span. (ponytail: the mark's place among the
      // words is not kept; the group as printed says which sign.)
      if (
        part &&
        inner.length === 1 &&
        inner[0].words.length === 0 &&
        inner[0].op === "" &&
        inner[0].marks.length > 0 &&
        inner[0].marks.every((m) => SIGN.test(m) || m === "superscr")
      ) {
        (c as Open).marks.push(t);
        return;
      }
      // (round 10) a reading with no witness, then a group whose only
      // content is a letter written in it by one witness, nothing after
      // (Jer 8:17 `επιλαλησαι (λα superscr A¹)`): that witness's reading,
      // the group a mark
      const letters = inner[0]?.words[0] ?? "";
      if (
        part &&
        inner.length === 1 &&
        inner[0].op === "" &&
        inner[0].witnesses.length === 1 &&
        inner[0].words.length === 1 &&
        inner[0].marks.length > 0 &&
        inner[0].marks.every((m) => /^(?:superscr|sup|ras|rescr|ins)$/u.test(m)) &&
        bare(letters).length < bare((c as Open).words.join("")).length &&
        bare((c as Open).words.join("")).includes(bare(letters)) &&
        !toks.some((_, j) => j > i && (witnessAt(toks, j, sg) || citesWitness(toks[j], sg)))
      ) {
        (c as Open).witnesses.push(...inner[0].witnesses);
        (c as Open).marks.push(`(${[letters, ...inner[0].marks].join(" ")})`);
        return;
      }
      // `του πατρος (π..F) σου AF` (num 18:1): what a witness shows of the
      // reading's word before it, a mark on the reading
      const last = c?.words.at(-1);
      if (
        part &&
        last !== undefined &&
        inner.every(
          (r) =>
            r.op === "" &&
            r.words.length === 1 &&
            // (or the end of the word, gen 33:15 `συμπορευση (-ρευη F) μεθ
            // ημων AF`: F's spelling rides on F's reading)
            ((/\.\./u.test(r.words[0]) && sameWord(r.words[0], last)) || /^-/u.test(r.words[0]))
        )
      ) {
        (c as Open).marks.push(t);
        for (const r of inner)
          if (/^-/u.test(r.words[0]))
            endings.push({ to: c as Open, at: (c as Open).words.length - 1, r });
        return;
      }
      out.push(
        ...inner.map((r): Open => {
          // (an omission of part of the lemma, `(hab ... et sine αυτω AF)`, is on its words)
          const at =
            ((part || bracket) && r.op === "") || (r.op === "om" && r.words.length > 0)
              ? partOf(r.words, lemma)
              : r.at;
          const lacks = added && r.op === "om" && r.words.length === 0;
          // `pro χ 2° ω B*ᵛⁱᵈ (χ B¹)` (2 Chr 4:17): the letters our text has,
          // restored, agree
          const pro = c?.marks.indexOf("pro") ?? -1;
          const restored =
            c !== null &&
            pro >= 0 &&
            r.op === "" &&
            r.words.length > 0 &&
            bare(r.words.join("")) === bare(c.marks[pro + 1] ?? "");
          // letters erased from the reading before that give our lemma (gen
          // 31:44 `σου A* (ο ras A¹?ᵃ?)`, 33:14 `προσελθατω A* (σ ras Aᵃ?)`)
          // (in each word once at most: gen 11:27 `Θαρρα Θαρρα A*ᵛⁱᵈ (ρ 1° ras
          // bis A¹?ᵃ?)`)
          const erased = bare(r.words.join(""));
          const ways = (w: string) => [
            w,
            ...Array.from(w).flatMap((_, k) =>
              w.startsWith(erased, k) ? [w.slice(0, k) + w.slice(k + erased.length)] : []
            ),
          ];
          // (ponytail: every combination, so only for a reading of 3 words at most)
          const forms = (
            (c?.words.length ?? 0) <= 3 && erased !== "" ? (c?.words ?? []) : []
          ).reduce<string[]>((acc, w) => acc.flatMap((a) => ways(bare(w)).map((x) => a + x)), [""]);
          const was = bare((c?.words ?? []).join(""));
          const back =
            c !== null &&
            r.op === "" &&
            erased !== "" &&
            r.marks.includes("ras") &&
            !r.marks.some((m) => /^(?:sup|rescr|superscr)$/u.test(m)) &&
            forms.some((f) => f !== was && f === bare(lemma.join("")));
          if (restored || back)
            return {
              op: "",
              words: [],
              witnesses: [...r.witnesses],
              marks: [...r.words, ...r.marks],
            };
          // `+ και ησαν ... 𝐷ˢⁱˡ (...ν αυτου...ο αγαπ....D) E` (gen 29:20): what a
          // witness shows of the addition, its letters lost, adds it too
          // (and a corrector's spelling of the added word, gen 31:38 `pr ετι
          // E* (ετη E¹?ᵃ?)`: an addition too)
          // (but not a reading with the lemma's own words, exod 5:11 `+ υμεις
          // ... (αυτοι ϋ|μενοι F*)`: F*'s whole reading)
          const shows =
            added &&
            r.op === "" &&
            (r.words.length === 1 || r.words.some((w) => /\.\.|…/u.test(w))) &&
            !r.marks.includes("hab") &&
            // (but not a mark on the added word, Nah 2:2 `pr το Q* (improb το Qᵃ)`)
            !r.marks.some((m) => REMARK.test(m)) &&
            !r.words.some((w) => lemma.some((l) => sameWord(w, l)));
          return {
            op: lacks ? "" : shows ? (c as Open).op : r.op,
            words: [...r.words],
            witnesses: [...r.witnesses],
            marks: lacks ? ["om", ...r.marks] : [...r.marks],
            ...(at === undefined ? {} : { at }),
          };
        })
      );
      cur = c ?? out[out.length - 1];
    } else if (/^\([0-9]+°\)$/.test(t) && c !== null && !ended && c.words.length > 0) {
      // `.α—|ηλ (1°) .α.|λιηλ (2°) F`: the words before it are read at that place
      c.marks.push(t);
    } else if (/^\([0-9]+°\)$/.test(t) && c !== null && ended && !c.marks.includes("item")) {
      // `πηχεων B?A (bis) F (2°)`: the witness before it reads at that place only
      const w = c.witnesses.pop() as string;
      out.push({ op: c.op, words: [...c.words], witnesses: [w], marks: [...c.marks, t] });
    } else if (t === "om" || t === "pr" || t === "+") {
      // `επι των sup ras et pr και επιθησει Aᵃ` (exod 30:10): two
      // statements of one witness joined by `et`; the first waits for it
      // (round 8: or `dein`, `mox`, Latin after it: 4 Kgdms 15:35 `ζ superscr
      // dein om εθ. και (1°) Bᵃᵛⁱᵈ`, Song 3:4 `pr ... ειπεν: mox in txt pr
      // ευρουσα αυτον ℵ`)
      const join =
        c === null ? -1 : c.marks.map((m) => /^(?:et|dein|mox)$/u.test(m)).lastIndexOf(true);
      if (
        c !== null &&
        !ended &&
        // (or a remark of the same witness: Song 5:2 `(unc incl et pr ο νυμφιος ℵ¹)`)
        (c.words.length > 0 || join > 0) &&
        join >= 0 &&
        c.marks.slice(join + 1).every((m) => /^[a-z]+\.?$/u.test(m))
      )
        pending = [...pending, c];
      // `(hab pr αι ℵᶜ·ᵃ [superscr] A)` (2 Esd 16:17): what they have is an addition
      if (
        c !== null &&
        c.op === "" &&
        c.words.length === 0 &&
        c.witnesses.length === 0 &&
        c.marks.length > 0 &&
        // (or a remark that names a place, 2 Chr 28:18 `(cf. 21 : om A)`)
        // (or `cett om`, the rest left out: Job 16:19 `cett om ℵ* usque XVII 12`)
        (c.marks.every((m) => m === "hab" || m === "cett") || (c.marks[0] === "cf." && join < 0))
      )
        c.op = t;
      else fresh(t);
    } else if (t.startsWith("+") && GREEK.test(t)) {
      // `+και` printed without a space
      fresh("+").words.push(t.slice(1));
    } else if (witnessAt(toks, i, sg)) {
      (c ?? fresh("")).witnesses.push(...sg.split(t));
      for (const p of pending) p.witnesses.push(...sg.split(t));
      if (!(i + 1 < toks.length && witnessAt(toks, i + 1, sg))) pending = [];
    } else if (
      NOT_GREEK_WITNESS.test(t) &&
      (/^[A-Z]/.test(t) ||
        // (but not a word's capitalized half before its witness, Jer 30:4
        // `Ενακειμ (εν Ακ. Bᵇ)`: Bᵇ divides the name, round 10)
        (THREE_LABEL.test(t) && !(GREEK.test(toks[i - 1] ?? "") && witnessAt(toks, i + 1, sg))) ||
        // (round 10: the Three never made the Psalms of Solomon, so there a
        // primed letter is a numeral, the psalm's own, `α′ om r`; nor the
        // Odes, the ode's own, `(θ′ T)`; nor the Maccabees, the book's own,
        // `inscr Μακκαβαιων α′ ℵAV`)
        (!sg.numerals && threeAt(toks, i, lemma))) &&
      // (round 8) the two parts of codex ℵ named in a remark, `hactenus Cod
      // Sin-Petr`, `inc Cod Frid-Aug` (1 Chr 11:22): not a version
      !(t === "Cod" && CODEX_PART.test(toks[i + 1] ?? "")) &&
      !(CODEX_PART.test(t) && toks[i - 1] === "Cod")
    ) {
      problems.push(
        `${where}: ${t} is not a Greek manuscript: drop the citation (rule 21) and record it with apparatus flag ... 'dropped: ...'`
      );
    } else if (wasNaming && namedBy !== "οι" && (GREEK.test(t) || OCC.test(t))) {
      // `post καρδιαν A`, `hiat F ... usque Ισραηλ 2°`: a place named, a mark
      // (after `pro`, one: `pro χ 2° ω B*`, ω is B*'s)
      naming = namedBy !== "pro";
      (c ?? fresh("")).marks.push(t);
    } else if (t === "|" && c !== null && !ended) {
      // a thin line-end stroke printed spaced inside a reading (josh 481
      // `ους | κατεκληρ.`): one of its words
      c.words.push(t);
    } else if ((t === "hab" || t === "corr") && c !== null && ended) {
      // `(om περι αυτων A* hab Aᵃᵐᵍ)`: the witness after hab has the words;
      // `(συλλεγοντες B* corr Bᵃᵇ)`: a corrector restored our text
      fresh("").marks.push(t);
    } else if (t === "sine" && c !== null && ended) {
      // `(hab Bᵃᵇ ⁽ᵛⁱᵈ⁾ et sine αυτω AF)` (num 16:40): they have the words
      // but W, so they omit W
      const r = fresh("om");
      if (c.marks.at(-1) === "et") r.marks.push(c.marks.pop() as string);
      r.marks.push(t);
    } else if (
      /^\(.+\)$/u.test(t) &&
      c !== null &&
      ended &&
      !/^\((?:item\b|ita\b|bis\b|ter\b)/u.test(t)
    ) {
      scoped(c, t, i);
    } else if ((GREEK.test(t) && !/^[("“‘]/u.test(t) && !/^\[.*\s.*\]$/u.test(t)) || isGap(t)) {
      // (a gap is among the words: `θειβ...F`; a word with letters Swete
      // brackets, `[Χ]οδολλα[γομορ]`, is a word; `(hab F .αι)`: the letters
      // the witness has, after it)
      // (but in `(hab Bᵃᵇ ᵐᵍ ⁱⁿᶠF και ... εν ... A)`, num 19:19, words with
      // a witness after them are that witness's own, after hab too)
      const habOwn =
        c !== null && ended && c.marks.includes("hab") && c.words.length === 0 && ownWitness(i);
      // (`.α—|ηλ (1°) .α.|λιηλ (2°) F`, num 21:19: after a place, another reading)
      const placed =
        c !== null && !ended && c.words.length > 0 && /^\([0-9]+°\)$/.test(c.marks.at(-1) ?? "");
      if (placed) pending = [...pending, c];
      const goOn = c !== null && (!ended || c.marks.includes("hab")) && !habOwn && !placed;
      const r = goOn ? c : fresh(placed ? c.op : "");
      if (habOwn) r.marks.push("hab");
      r.words.push(t);
      // `adscr δ′ Bᵃ ᵐᵍ γ′ A¹ ᵐᵍ` (exod 20:8): the next number is written beside too
      const adscr = c?.marks.find((m) => ADSCR.test(m));
      if (!goOn && adscr !== undefined && NUMERAL.test(t)) r.marks.push(adscr);
    } else {
      // (`inter lineas`, written between the lines, Sir 30:14: not a place)
      const between = t === "inter" && toks[i + 1] === "lineas";
      naming = (NAMING.has(t) && !between) || (t === "et" && namedBy === "inter" && wasNaming);
      if (NAMING.has(t)) namedBy = t;
      // `τυφλος η χωλος BᵃF non inst η χ. Bᵇ` (lev 21:18): Latin after a
      // reading's witnesses, before words with a witness of their own, is
      // that witness's remark
      // (`Ιεμενι A hiat R`: R lacks the text, a reading of its own)
      const lacks = ended && lacunaRun(i);
      // (round 11) Origen's sign after a reading's witnesses, before words
      // with a witness of their own, starts their reading (Jer 30:4 `...
      // ℵᶜ·ᵇ ※ διερευσε ... Qᵐᵍ`)
      const signed = ended && SIGN.test(t) && GREEK.test(toks[i + 1] ?? "") && ownWitness(i + 1);
      const own =
        lacks ||
        signed ||
        (ended &&
          /^[a-z]+\.?$/u.test(t) &&
          !["et", "sed", "hab", "corr", "sine", "bis", "ter", "item", "ita"].includes(t) &&
          latinThenOwn(i));
      (own ? fresh("") : (c ?? fresh(""))).marks.push(t);
    }
  });
  for (const { to, at, r } of endings) {
    const own = r.witnesses.filter((w) => to.witnesses.includes(w));
    if (own.length === 0 || own.length === to.witnesses.length) continue;
    to.witnesses = to.witnesses.filter((w) => !own.includes(w));
    out.splice(out.indexOf(to) + 1, 0, {
      ...to,
      words: to.words.map((w, k) => (k === at ? ending(r.words[0], w) : w)),
      witnesses: own,
    });
  }
  // (a second statement of a witness that has the text, with none of its
  // own: Obad 1:4 `(hab Qᵃ om ανα ut vid)`, a mark of what Qᵃ has)
  for (const [k, r] of [...out.entries()].reverse())
    if (
      k > 0 &&
      r.witnesses.length === 0 &&
      out[k - 1].witnesses.length > 0 &&
      out[k - 1].marks.includes("hab") &&
      out[k - 1].words.length === 0
    ) {
      out[k - 1].marks.push([r.op, ...r.words, ...r.marks].filter((x) => x !== "").join(" "));
      out.splice(k, 1);
    }
  // (Sir 30:14 `inter lineas pr tit ... Bᵃ?ᵇ`) `inter lineas` alone before a
  // reading says where that reading is written: its marks
  for (const [k, r] of [...out.entries()].reverse())
    if (
      k + 1 < out.length &&
      r.witnesses.length === 0 &&
      r.words.length === 0 &&
      r.op === "" &&
      r.marks.join(" ") === "inter lineas"
    ) {
      out[k + 1].marks.unshift(...r.marks);
      out.splice(k, 1);
    }
  const done = tail as { to: Open; marks: string[] } | null;
  if (done !== null) done.to.marks.push(done.marks.join(" "));
  for (const r of out) {
    if (r.witnesses.length === 0 && !r.marks.some((m) => /^\([0-9]+°\)$/.test(m)))
      problems.push(`${where}: a reading with no witness: ${r.words.join(" ")}`);
  }
  // (round 8) the copy written twice taken out again (4 Kgdms 15:35
  // `εθυσιαζεν και bis scr B* ...: ... dein om εθ. και (1°) Bᵃᵛⁱᵈ`): the
  // corrector leaves our text
  const twice = out.find((r) => r.marks.some((m, i) => m === "bis" && r.marks[i + 1] === "scr"));
  return out.map((r) =>
    twice !== undefined &&
    r.op === "om" &&
    r.marks.some((m) => /^\([12]°\)$/u.test(m)) &&
    r.words.length > 0 &&
    r.words.every((w, k) => twice.words[k] !== undefined && sameWord(w, twice.words[k]))
      ? { ...r, op: "" as const, words: [], marks: ["om", ...r.words, ...r.marks] }
      : r
  );
}

/**
 * An `item` list ending a parenthesized group is of every reading in it
 * (3 Kgdms 16:5 `ουκ (ουχ B* ουκ Bᵃᵇ: item 14, 20, 27) ιδου]`: B* reads ουχ
 * at 14, 20 and 27 too), round 8.
 */
function itemsForAll(rs: Reading[]): Reading[] {
  const last = rs.at(-1);
  const k = last?.marks.indexOf("item") ?? -1;
  if (last === undefined || k < 0) return rs;
  const list = last.marks.slice(k);
  return rs.map((r) =>
    r === last || r.marks.includes("item") ? r : { ...r, marks: [...r.marks, ...list] }
  );
}

/**
 * The index among LEMMA's printed words of the last of the words WORDS
 * gives (`τουτο` of `τουτο ημιν`), or undefined where they are not there.
 */
function partOf(words: readonly string[], lemma: readonly string[]): number | undefined {
  const ws = lemmaWords(lemma);
  if (words.length === 0 || words.length >= ws.length) return undefined;
  const i = ws.findIndex((_, j) =>
    words.every((w, k) => ws[j + k] && (sameWord(w, ws[j + k]) || sameWord(ws[j + k], w)))
  );
  return i < 0 ? undefined : i + words.length - 1;
}

/**
 * A parenthesized remark that gives other witnesses' readings, `(τις BᵃᵇA)`,
 * `(εγκ. Bᵇ)`, or says what they have (`(om B*A)`, `(hab Aᵃ)`, `(superscr
 * F¹)`): a siglum among its words, but not sigla alone (`(Dᵛⁱᵈ)`) or a place
 * (`(item 42, 45)`, `(bis: item 11 bis)`).
 */
const citesWitness = (t: string, sg: Sigla) => {
  if (!/^\(.+\)$/u.test(t) || /^\((?:item\b|bis:|(?:bis|ter)\))/u.test(t) || sg.is(t.slice(1, -1)))
    return false;
  const ts = tokens(t.slice(1, -1));
  return ts.some((_, i) => witnessAt(ts, i, sg));
};

/**
 * A word with its place printed before `om`, with no `]` (`εως 3° om E`,
 * `εκαστος 2° om A*ᵛⁱᵈ`): read as `om εως 3° E`.
 */
function omFirst(toks: readonly string[], sg: Sigla): readonly string[] {
  const j = toks.indexOf("om");
  const before = toks.slice(0, j);
  // (and a gap, round 8: 1 Chr 11:18 `και διερρηξαν...πυλη om ℵ*`)
  return j > 0 &&
    GREEK.test(toks[0]) &&
    before.every(
      (t) => (GREEK.test(t) && !/^[([]/u.test(t) && !sg.is(t)) || OCC.test(t) || isGap(t)
    )
    ? ["om", ...before, ...toks.slice(j + 1)]
    : toks;
}

/**
 * A word with its place, then its reading and witnesses, with no `]` (1 Chr
 * 3:22 `υιος 2° υιοι A`): read as `υιος 2°] υιοι A`. Null otherwise.
 */
function placeFirst(s: string, sg: Sigla): string | null {
  const toks = tokens(s);
  const j = toks.findIndex((t) => OCC.test(t) && !t.startsWith("("));
  const before = toks.slice(0, j);
  const after = toks.slice(j + 1);
  return j > 0 &&
    !s.startsWith("{") &&
    lemmaEnd(s) < 0 &&
    before.every((t) => GREEK.test(t) && !/^[([]/u.test(t) && !sg.is(t)) &&
    GREEK.test(after[0] ?? "") &&
    !sg.is(after[0]) &&
    after.some((t, k) => witnessAt(after, k, sg))
    ? `${toks.slice(0, j + 1).join(" ")}] ${after.join(" ")}`
    : null;
}

/**
 * A word with its place printed before `pr` or `+`, with no `]` (`ταυτα pr
 * και Aᵇ`, lev 11:31): the lemma, as `ταυτα] pr και Aᵇ`. Null otherwise.
 */
function addFirst(s: string, sg: Sigla): string | null {
  const toks = tokens(s);
  const j = toks.findIndex((t) => t === "pr" || t === "+");
  const before = toks.slice(0, j);
  return j > 0 &&
    !s.startsWith("{") &&
    lemmaEnd(s) < 0 &&
    GREEK.test(toks[0]) &&
    // (and a spelling with its witness, Hab 1:6 `Χαλδαιους (-δεους ℵ) + ... AQ`)
    before.every(
      (t, k) =>
        (GREEK.test(t) && !/^[([]/u.test(t) && !sg.is(t)) ||
        OCC.test(t) ||
        (k > 0 && citesWitness(t, sg))
    )
    ? `${before.join(" ")}] ${toks.slice(j).join(" ")}`
    : null;
}

/**
 * TEXT's notes: split at ` | ` outside parentheses. A piece with no
 * witness is joined to the next by what the next is (round 7):
 * - a note with its own lemma (`πας]`, `{...}`): never joined; the piece
 *   is a note whose witness Swete leaves unstated (judg 7:4 `συν σοι]
 *   μετα σου (bis) | πας] παν B παντα A`), with no witness rows;
 * - `om`, `pr` or `+` after a piece with its own lemma: one siglum printed
 *   for both notes (1 Kgdms 11:2 `ταυτη]+τη διαθηκη | om διαθηκην A`: A
 *   adds and omits); the piece takes the next one's sigla;
 * - `om`, `pr`, `+` or Latin after Greek words with no lemma: a stroke
 *   misprinted for `]` (judg 4:13 `τον μετ αυτου | om τον A`, num 14:30
 *   `Ναυη | inter υ et η ras 1 lit A?`);
 * - anything else: a reading cut by a thin line-end stroke Swete prints
 *   spaced (josh 481 `ους | κατεκληρ.`), joined to it.
 * A note naming two places with their own witnesses, `om οτι 1° DE : 2°,
 * 𝐷E` (gen 63), is two.
 */
function pieces(text: string, sg: Sigla): string[] {
  // a stroke set close between a siglum and the next note's word (exod
  // 27:21 `αυτον AF|εναντιον]`) separates them, and a stroke set close on
  // one side only (num 338 `F |Ιαχειρανει]`, `Ζαραι F|{Σαουλεί}`)
  const spaced = text
    // (round 8) a gap printed with spaces, Job 32:12 `ανταποκρινομενος . . . υμων`
    // (two points too, as many as printed, Ps 72:17 `εισελθω . . συνω`, #217)
    .replace(/(?<=\s)\.(?: \.){1,2}(?=\s|$)/gu, (m) => m.replaceAll(" ", ""))
    // (and points set close after an occurrence, 4 Kgdms 12:4 `συντιμησεως
    // 1°.. συντ. 2°`, #217)
    .replace(/(?<=[0-9]°)\.{2,}(?=\s)/gu, " ...")
    // (round 8) a stroke set close after a siglum, then a space: a separator
    // (Job 33:26 `ευξετε A| και δεκτα αυτω εσται] ...`; not `A|ραβωθ`)
    .replace(/(?<=[A-Z𝐴-𝑍ℵΓΔΘΛΠ¹²³*?\p{Lm}])\|(?=\s)/gu, " |")
    // the Psalms' stichometry printed after the last note (`σε] σοι A — Stich
    // 44 BA 42 ℵ 41 R`, round 8): a note of its own, its numbers counts
    .replace(/(?<=\S) (?=— ?Stich )/gu, " | ")
    // two witnesses joined by `+` (gen 32:24 `𝐷+𝐷ˢⁱˡ`, 36:23 `𝐷 (+ 𝐷ˢⁱˡ)`):
    // each its own
    .replace(/(?<=[A-Z𝐴-𝑍ℵΓΔΘΛΠ¹²³*?\p{Lm}])\+(?=[A-Z𝐴-𝑍ℵ])/gu, " ")
    .replace(/\(\+ ([^()\s]+)\)/gu, (m, x: string) => (sg.is(x) ? `(${x})` : m))
    // a colon set close after a siglum (4 Kgdms 1:11 `προσεθηκεν A: item 13`,
    // 2 Chr `A: sup ras`) is its own token, not part of the siglum
    .replace(/(?<=[A-Z𝐴-𝑍ℵΓΔΘΛΠ¹²³*?\p{Lm}]):(?=\s|$)/gu, " :")
    // (and lower-case sigla, Ps Sol 8:3 `ειπον chlmpv: item 7`, round 10)
    .replace(/(?<=\s[chilmprv]+):(?=\s|$)/gu, (m) => (sg.lower ? " :" : m))
    // (round 11) and `+` set close after them, Ps Sol 10:1 `τω Σαλομων
    // chilpv+ψαλμος ι′ i`, as round 9 did after capitals
    .replace(/(?<=\s[chilmprv]+)\+(?=\p{Script=Greek})/gu, (m) => (sg.lower ? " +" : m))
    // (round 11) a doubt set close in parentheses, Ezek 39:7 `(?Γ)`, as the
    // spaced `(? R)`
    .replace(/\(\?([^()\s]+)\)/gu, (m, x: string) => (sg.is(x) ? `(? ${x})` : m))
    // (but not a stroke inside a word after its capital, 4:10-11 `Εσδ εν
    // A|ραβωθ`: one capital, then a word, and no lemma after it)
    .replace(
      /(?<=[A-Z𝐴-𝑍ℵΓΔΘΛΠ¹²³*?\p{Lm}])\|(?=[\p{Script=Greek}{])/gu,
      (m, k: number, all: string) =>
        /(?:^|\s)[AΑ]$/u.test(all.slice(0, k)) && !/^[^|]*[\]}]/u.test(all.slice(k + 1)) ? m : " | "
    )
    .replace(/(?<=\S) \|(?=[\p{Script=Greek}{][^|]*[\]}])/gu, " | ");
  // a new `word]` after a reading and its siglum starts a note, stroke or
  // none (2 Kgdms 18:18 `στηλην 2°] στηλωσιν A οτι] pr ως A`)
  const split = spaced.replace(
    /(?<=\S) (?=\p{Script=Greek}[^\s\]|()[{]*\] )/gu,
    (m, k: number, all: string) => {
      const head = all.slice(0, k);
      const note = head.slice(head.lastIndexOf(" | ") + 1);
      const prev = head.split(" ").at(-1) ?? "";
      return note.includes("]") && sg.is(prev) && depth(head) === 0 ? " | " : m;
    }
  );
  const parts = splitTop(split, /^(?:\s+\|\s+|\s*\|\s*$)/);
  const has = (x: string) => tokens(x).some((t, k, ts) => witnessAt(ts, k, sg));
  const ownLemma = (x: string) => /^\s*\{/u.test(x) || lemmaEnd(x) >= 0;
  const opFirst = (x: string) => /^\s*(?:om|pr|\+)(?:\s|\p{Script=Greek})/u.test(x);
  const joined = parts.reduce<string[]>((acc, p, i) => {
    const prev = acc.at(-1);
    if (prev === undefined || has(prev) || i === 0 || p.trim() === "" || /^\s*\[/u.test(prev))
      return [...acc, p];
    if (ownLemma(p)) return [...acc, p];
    // (round 10) a bare lemma, nothing after its `]`, never borrows the next
    // note's sigla (Ezek 33:24 `τας ηρημωμενας (τας ηρημωμεν sup ras Aᵃ)] |
    // om εσμεν Qᵃ`); before a plain reading the stroke is still in the note
    // (2 Kgdms 5:4 `βασιλευσαι] | βασιλευειν A`)
    if (lemmaEnd(prev) >= 0 && prev.slice(lemmaEnd(prev) + 1).trim() === "" && opFirst(p))
      return [...acc, p];
    if (ownLemma(prev) && opFirst(p) && !/^\s*\{/u.test(prev)) {
      const ts = tokens(p.trim());
      let k = ts.length;
      while (k > 0 && witnessAt(ts, k - 1, sg)) k--;
      if (k < ts.length)
        return [...acc.slice(0, -1), `${prev.trimEnd()} ${ts.slice(k).join(" ")}`, p];
    }
    if (!ownLemma(prev) && !opFirst(prev) && (opFirst(p) || /^\s*[a-z]/u.test(p)))
      return [...acc.slice(0, -1), `${prev.trimEnd()}] ${p.trim()}`];
    return [...acc.slice(0, -1), `${prev} | ${p.trim()}`];
  }, []);
  return joined.flatMap((p) => {
    // Swete's `]` misprinted for `|` after an om note (gen 29:35 `om ετι 1°
    // E] om τουτο 1° E`): two notes
    const stray = /^(om\s[^\]]*?)\]\s+(.*)$/u.exec(p.trim());
    if (stray && lemmaEnd(stray[1]) < 0) {
      const ts = tokens(stray[1]);
      if (witnessAt(ts, ts.length - 1, sg)) return [stray[1], stray[2]];
    }
    const m = /^(.*?)\s([0-9]+°)\s(.*?)\s:\s([0-9]+°),?\s(.*)$/u.exec(p.trim());
    return m ? [`${m[1]} ${m[2]} ${m[3]}`, `${m[1]} ${m[4]} ${m[5]}`] : [p];
  });
}

/** How many parentheses are open at the end of S. */
const depth = (s: string) =>
  Array.from(s).reduce((d, c) => (c === "(" ? d + 1 : c === ")" ? Math.max(0, d - 1) : d), 0);

/**
 * Swete's `]` misprinted for `)` (round 8): a `]` inside a `(` still open
 * after `closeRaised`, with no `[` to close (1 Chr 12:40 `om των ημιονων
 * και επι A* (hab sup ras et in mg Aᵃ]`), read as `)`.
 */
function bracketParen(given: string): string {
  let paren = 0;
  let square = 0;
  return Array.from(given, (c, i) => {
    if (c === "(") paren++;
    else if (c === ")") {
      // (and a `)` with none open is dropped: Job 20:19 `... superscr ε vel σ
      // C?)`, 1 Chr `hab ℵᶜ·ᵃ ᵐᵍ)`)
      if (paren === 0) return "";
      paren--;
    } else if (c === "[") square++;
    else if (c === "]") {
      if (square > 0) square--;
      // (only where the note ends there: 1 Chr 7:7 `Ουρει (Ουρι A,] pr και
      // ...` is a lemma whose `)` is misprinted a comma)
      else if (paren > 0 && /^\s*(?:\||$)/u.test(given.slice(i + 1))) {
        paren--;
        return ")";
      }
    }
    return c;
  }).join("");
}

/**
 * Swete's raised `⁽ᵐᵍ⁾` that also closes an outer parenthesis (deut 18:22
 * `om εκεινος 2° A* (hab A¹?ᵃ?⁽ᵐᵍ⁾ F | ...`, one closing mark printed): a
 * `(` nothing closes ends at the first raised `⁾` after it that ends a word.
 */
function closeRaised(s: string): string {
  const open: number[] = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") open.push(i);
    else if (s[i] === ")") open.pop();
  }
  const k = open[0];
  if (k === undefined) return s;
  // (or, with no raised mark, before the next ` | `: deut 22:23 `om εν πολει
  // A* ᵛⁱᵈ (εν πολει κοιμηθη sup ras Aᵃ | μετ αυτης] ...`, never closed)
  const m = /⁾(?=\s|$)/u.exec(s.slice(k));
  const bar = / \| /u.exec(s.slice(k));
  if (m === null && bar === null) return s;
  const at = m === null ? k + (bar as RegExpExecArray).index : k + m.index + 1;
  return closeRaised(s.slice(0, at) + ")" + s.slice(at));
}

/**
 * A stroke `|` Swete misprints for `]` (num 14:30 `Ναυη | inter υ et η ras 1
 * lit A?`): Greek words with no witness, then a stroke and a Latin remark,
 * read as `Ναυη] inter ...`.
 */
function strokeLemma(s: string, sg: Sigla): string {
  const m = /^([^|{}[\]]*\p{Script=Greek}[^|{}[\]]*?) \| ((?!om\b|pr\b)[a-z].*)$/u.exec(s);
  if (m === null || lemmaEnd(s) >= 0) return s;
  const toks = tokens(m[1]);
  return toks.some((_, k) => witnessAt(toks, k, sg)) ? s : `${m[1]}] ${m[2]}`;
}

/** Parse one entry line's notes (the text after its ref). */
function parseNotes(text: string, where: string, problems: string[], sg: Sigla): Note[] {
  // Swete's `[` and a space misprinted for the stroke (Isa 58:3 `ιδες ℵ [
  // ουκ εγνως] ου προσεσχες A`; never `[επακου]σατε`, which opens a word),
  // round 9
  const stroked = text
    .replace(/(^|\s)\[ (?=\S)/gu, (_, a: string) => (a === "" ? "" : " | "))
    // (a point set close before the stroke after a siglum, Jer 51:8 `om εν
    // A.| om πασιν Q`, round 10)
    // (never a Greek capital's abbreviation, Judg 20:10 `τη Γ.| του Β. A`)
    .replace(/(?<=\s)(\S+)\.\|(?=\s)/gu, (m, w: string) =>
      sg.is(w) && !/[ΓΔΘΛΠ]/u.test(w) ? `${w} |` : m
    );
  const ps = pieces(bracketParen(closeRaised(stroked)), sg);
  return ps.flatMap((raw, i): Note[] => {
    const local: string[] = [];
    const notes = parseNote(raw, `${where} note ${i + 1}`, local, sg);
    // (round 10) the line's last note too, where another note comes before
    // it on the line and its readings are Greek words alone (Ezek 22:26
    // `... | εβεβηλουμην] τα σαββατα μου εβεβηλουν`, Swete prints no
    // siglum); a line of one note, or a reading ending in what may be a
    // siglum misread (`θεε c h`), is still refused
    const last = (n: Note) =>
      i > 0 &&
      n.readings
        .filter((r) => r.witnesses.length === 0)
        .every((r) => r.words.length > 0 && r.words.every((w) => GREEK.test(w)));
    // (a supplied lemma too, as the last note after others: 4 Macc 13:22
    // `{συντροφίας} συντροφιαν ℵ | {συνηθείας} συνηθιας ℵ | {παιδίας} παιδειας`)
    const lastOurs = (n: Note) => n.ours && i === ps.length - 1 && last(n);
    const silent = notes.map(
      (n) =>
        // (another note follows: at the line's end a lost siglum is likelier)
        (i < ps.length - 1 || last(n)) &&
        n.lemma.length > 0 &&
        (!n.ours || lastOurs(n)) &&
        n.lemmaWitnesses.length === 0 &&
        n.readings.length > 0 &&
        n.readings.every((r) => r.witnesses.length === 0)
    );
    // (round 8) some readings of such a note with no witness, the rest with
    // their own: those readings alone are unattributed
    // (round 10: or an omission a named hand restores, at the line's end
    // too, Jer 16:10 `om Κυριος (hab ℵᶜ·ᵃ⁽?⁾ ⁽ᵐᵍ⁾)`: the omitting hand is
    // implied, never supplied)
    const lone = (n: Note, r: Reading) =>
      (i < ps.length - 1 ||
        last(n) ||
        (r.op === "om" &&
          n.readings.some((x) => x.marks.includes("hab") && x.witnesses.length > 0))) &&
      n.lemma.length > 0 &&
      (!n.ours || lastOurs(n)) &&
      r.witnesses.length === 0 &&
      !r.marks.some((m) => /^\([0-9]+°\)$/.test(m));
    const quiet = new Set(
      notes.flatMap((n) =>
        n.readings
          .filter((r) => lone(n, r))
          .map((r) => `a reading with no witness: ${r.words.join(" ")}`)
      )
    );
    problems.push(
      ...local.filter(
        (p) =>
          !(silent.some(Boolean) && p.includes("a reading with no witness")) &&
          ![...quiet].some((q) => p.endsWith(q))
      )
    );
    return notes.map((n, k) =>
      silent[k]
        ? { ...n, unattributed: true }
        : n.readings.some((r) => lone(n, r))
          ? {
              ...n,
              readings: n.readings.map((r) =>
                lone(n, r) ? { ...r, unattributed: true as const } : r
              ),
            }
          : n
    );
  });
}

/**
 * A word set close to `*` and raised Latin, with no manuscript (Isa 40:28
 * `πιναση ℵ*ᵗˣᵗ (-σι* ᶜᵒᵐᵐ -σει ℵᶜ·ᵇ)`): Swete leaves out the manuscript
 * of the `*` printed before in the note, so `-σι ℵ* ᶜᵒᵐᵐ` (round 10).
 * Without such a siglum before it, it is left as printed (and refused).
 */
function impliedStar(s: string): string {
  return s.replace(
    new RegExp(
      String.raw`(?<=(?:^|[\s(])-?\p{Script=Greek}[^\s*()]*)\*(?= ?${RAISED_LATIN})`,
      "gu"
    ),
    (star, i: number) => {
      const ms = [...s.slice(0, i).matchAll(/([A-Zℵ])\*(?=\p{Lm}| \p{Lm})/gu)];
      return ms.length ? ` ${ms[ms.length - 1][1]}*` : star;
    }
  );
}

/**
 * A head group of the witnesses' own numbering before a note's lemma (the
 * Odes, `7:1 (η′ T) Εζεκιου] ...`, `10:1 ([η′] R ια′ T) ...`, after our
 * `{lemma}` too, `{Μαννασσή} (θ′ T) Μανασση T`): T numbers the ode η′. One
 * remark per numeral and siglum, and the note without the group; null
 * where there is none. Only where a primed letter is a numeral (`numerals`).
 */
function headGroup(s: string, sg: Sigla): { rest: string; readings: Reading[] } | null {
  const m = /^(\{[^}]+\}\s*)?\(([^()]+)\)\s+(\S.*)$/u.exec(s);
  if (!sg.numerals || m === null) return null;
  const toks = tokens(m[2]);
  const unbracket = (t: string) => t.replace(/^\[(.*)\]$/u, "$1");
  if (!NUMERAL.test(unbracket(toks[0]))) return null;
  const rs = toks.reduce<{ num: string; rs: Reading[] } | null>(
    (acc, t) => {
      if (acc === null) return null;
      if (NUMERAL.test(unbracket(t))) return { ...acc, num: t };
      if (!sg.is(unbracket(t))) return null;
      const marks = t === unbracket(t) ? [acc.num] : [acc.num, t];
      return {
        ...acc,
        rs: [...acc.rs, { op: "", words: [], witnesses: sg.split(unbracket(t)), marks }],
      };
    },
    { num: "", rs: [] }
  );
  return rs === null || rs.rs.length === 0 ? null : { rest: (m[1] ?? "") + m[3], readings: rs.rs };
}

/** One piece's notes (`parseNotes`). */
function parseNote(given: string, at: string, problems: string[], sg: Sigla): Note[] {
  const head = headGroup(given.trim(), sg);
  if (head) {
    const [first, ...more] = parseNote(head.rest, at, problems, sg);
    return [{ ...first, readings: [...head.readings, ...first.readings] }, ...more];
  }
  {
    const raw = impliedStar(given);
    const s = strokeLemma(addFirst(raw.trim(), sg) ?? placeFirst(raw.trim(), sg) ?? raw.trim(), sg);
    if (s === "") return [];
    // The Psalms' stichometry (`— Stich 15 BℵA 7 Rᵃ`): each count, then the
    // manuscripts that give it; the numbers are counts, never sigla
    const stich = /^(?:—\s*)?Stich\s+(.*)$/u.exec(s);
    if (stich) {
      const rs = tokens(stich[1]).reduce<Reading[]>((acc, t) => {
        if (/^[0-9]+$/.test(t))
          return [...acc, { op: "", words: [t], witnesses: [], marks: ["Stich"] }];
        // (a corrector's count in parentheses, Ps 13:7 `14 A* (17 Aᵃ)`, round 8)
        const own = /^\(([0-9]+) (\S+)\)$/u.exec(t);
        if (own && sg.is(own[2]))
          return [
            ...acc,
            { op: "", words: [own[1]], witnesses: sg.split(own[2]), marks: ["Stich"] },
          ];
        const last = acc.at(-1);
        // (a remark on the counts, rides on the last; with a witness of its
        // own, Ps 66:5 `(de R non liquet)`, that witness's remark)
        if (last !== undefined && /^\(.*\)$/u.test(t))
          return citesWitness(t, sg)
            ? [
                ...acc,
                ...readings(tokens(t.slice(1, -1)), at, problems, sg).map((r) => ({
                  ...r,
                  marks: ["Stich", ...r.marks],
                })),
              ]
            : [...acc.slice(0, -1), { ...last, marks: [...last.marks, t] }];
        if (last === undefined || !sg.is(t)) {
          problems.push(`${at}: read Stich as \`Stich N SIGLA N SIGLA\`: ${t}`);
          return acc;
        }
        return [...acc.slice(0, -1), { ...last, witnesses: [...last.witnesses, ...sg.split(t)] }];
      }, []);
      for (const r of rs)
        if (r.witnesses.length === 0)
          problems.push(`${at}: a Stich count with no siglum: ${r.words[0]}`);
      return [{ lemma: [], ours: false, lemmaWitnesses: [], readings: rs }];
    }
    // (only a note wholly in brackets: `[επακου]σατε...παλιν 1°] pr obelos
    // Bᵃ` is Swete's restored letters in a lemma, Isa 8:9, round 9)
    if (s.startsWith("[") && [-1, s.length - 2].includes(lemmaEnd(s.slice(1))))
      problems.push(
        `${at}: a bracketed note (${s}): write it without the brackets and flag it 'ambiguous: format: ...'`
      );
    const ours = /^\{([^}]+)\}\s*(.*)$/.exec(s);
    if (ours) {
      if (lemmaEnd(ours[2]) >= 0) problems.push(`${at}: a supplied {lemma} with a printed lemma]`);
      // (Swete's lemma printed with no `]`, then a spelling in parentheses,
      // Isa 11:2 `{εὐσεβείας} ευσεβειας (-βιας ℵ)`: the words are the lemma,
      // round 9)
      const lw = tokens(ours[1]);
      const rt = tokens(ours[2]);
      const restated =
        rt.length > lw.length &&
        lw.every((w, j) => bare(w) === bare(rt[j])) &&
        rt.slice(lw.length).every((t) => /^\(.*\)$/u.test(t) && citesWitness(t, sg));
      return [
        {
          lemma: tokens(ours[1]),
          ours: true,
          lemmaWitnesses: [],
          readings: readings(
            omFirst(
              restated
                ? tokens(
                    rt
                      .slice(lw.length)
                      .map((t) => t.slice(1, -1))
                      .join(" ")
                  )
                : rt,
              sg
            ),
            at,
            problems,
            sg,
            lw
          ),
        },
      ];
    }
    const k = lemmaEnd(s);
    if (k >= 0) {
      // Sigla in the lemma read it, wherever printed: at its end
      // (`επιστραφητι B*A]`), before a parenthesized reading or remark
      // (`Μοολει Bᵃᵇ (Μοολι AF)]`, `λιβα BAᵃ (sup ras)]`), or in
      // parentheses (`Ιορδανην (Bᵃ ᵐᵍ)]`).
      const left = tokens(s.slice(0, k));
      // (a Greek capital after an article is a name's abbreviation, not a
      // siglum: Ps 29:1 `του Δ ]`, David, #217)
      const sigla = (t: string, i = -1) =>
        !(/^[ΓΔΘΛΠ]$/u.test(t) && ARTICLE.test(left[i - 1] ?? "")) &&
        (sg.is(t) || (/^\(.+\)$/u.test(t) && sg.is(t.slice(1, -1))));
      const lemma = left.filter((t, i) => !sigla(t, i));
      if (lemma.length === 0) problems.push(`${at}: no lemma before ]`);
      // `πιειν (πειν B*) και φαγειν]`: a reading inside the lemma stands for
      // the lemma word before it (its index among the printed words).
      const inner = lemma.flatMap((t, j) =>
        citesWitness(t, sg)
          ? itemsForAll(readings([t], at, problems, sg)).map((r) =>
              // a remark with no words (`τω θεω σου (in mg et sup ras Aᵃ)]`)
              // is on the whole lemma before it; an omission of words of the
              // lemma (`παν εφ ο 1° B¹?ᵇ (om εφ B*)]`) is on them
              r.words.length === 0 && r.marks.length > 0
                ? r
                : {
                    ...r,
                    at:
                      (r.op === "om" ? partOf(r.words, lemma.slice(0, j)) : undefined) ??
                      lemmaWords(lemma.slice(0, j)).length - 1,
                  }
            )
          : []
      );
      // (round 7) a spelling with no siglum after the lemma's sigla is the
      // last one's (ps `αποστρεψεις BℵU (αποστεψις)]`: U spells αποστεψις)
      const spelt = left.flatMap((t, i): [string, string[], number][] => {
        const ws = /^\(.+\)$/u.test(t) ? tokens(t.slice(1, -1)) : [];
        const before = left[i - 1] ?? "";
        return ws.length > 0 &&
          ws.every((w) => GREEK.test(w) && !sg.is(w)) &&
          !/[a-z.|[\]…]/u.test(t) &&
          sigla(before, i - 1) &&
          !before.startsWith("(")
          ? [
              [
                sg.split(before).at(-1) as string,
                ws,
                lemmaWords(left.slice(0, i).filter((x, j) => !sigla(x, j))).length - 1,
              ],
            ]
          : [];
      });
      const spellers = new Set(spelt.map(([w]) => w));
      return [
        {
          lemma,
          ours: false,
          lemmaWitnesses: left
            .filter(sigla)
            .flatMap((t) => sg.split(t.startsWith("(") ? t.slice(1, -1) : t))
            .filter((w) => !spellers.has(w)),
          // (Swete's doubled `]`, `μετ αυτου] μετ αυτων] AF`, num 13:32: the
          // reading's word, without it)
          readings: [
            ...readings(
              tokens(s.slice(k + 1)).map((t) =>
                GREEK.test(t) && /^[^[\]]*[^\s\]]\]$/u.test(t) ? t.slice(0, -1) : t
              ),
              at,
              problems,
              sg,
              lemma
            ),
            ...spelt.map(([w, ws, j]): Reading => ({
              op: "",
              words: ws,
              witnesses: [w],
              marks: [],
              at: j,
            })),
            ...inner,
          ],
        },
      ];
    }
    // (a title's prefix with no lemma, Isa 23:1 `tit pr ορασις ιδ′ Qᵐᵍ`: the
    // reading, marked `tit`, round 9; and what a witness omits of it, Jer
    // 21:1 `tit om παρα Κυριου Q`, round 10)
    if (/^tit (?:pr|om) /u.test(s)) {
      const [r, ...rest] = parseNote(s.slice(4), at, problems, sg)[0].readings;
      return [
        {
          lemma: [],
          ours: false,
          lemmaWitnesses: [],
          readings: [{ ...r, marks: ["tit", ...r.marks] }, ...rest],
        },
      ];
    }
    const toks = omFirst(tokens(s), sg);
    // `om X A`: the omitted words are the lemma, with an occurrence (`om
    // αυτη 1° A`, `om ... ο θεος ημων (2°) B*`) or a gap (`om εν
    // λυπαις...ζωης σου E`) as printed.
    const end = toks.findIndex(
      (t, j) => j > 0 && (sg.is(t) || (t.startsWith("(") && !OCC.test(t)))
    );
    const omitted =
      toks[0] === "om"
        ? toks
            .slice(1, end < 0 ? undefined : end)
            .filter((t) => GREEK.test(t) || isGap(t) || OCC.test(t))
        : [];
    const rs = readings(toks, at, problems, sg, omitted);
    const om = rs.length > 0 && rs[0].op === "om" && rs[0].words.length > 0;
    return [{ lemma: om ? omitted : [], ours: false, lemmaWitnesses: [], readings: rs }];
  }
}

/**
 * Parse an apparatus file. LOWERSIGLA: the book's sigla are lower-case
 * letters too (the Psalms of Solomon's c h i l m p r v).
 */
export function parseApparatus(
  text: string,
  opts: { lowerSigla?: boolean; numerals?: boolean } = {}
): ApparatusFile {
  const sg = siglaOf(opts.lowerSigla === true, opts.numerals ?? opts.lowerSigla === true);
  const problems: string[] = [];
  let scan: string | null = null;
  let leaf: number | null = null;
  let printedPage: string | null = null;
  let box: number[] | null = null;
  let done: string[] | null = null;
  let collated: string | null = null;
  const misprints: { ref: string; siglum: string }[] = [];
  const lines: EntryLine[] = [];
  let n = 0;
  if (text !== text.normalize("NFC"))
    problems.push(
      "not NFC (a combining mark, ι̅ or ῡ, not precomposed): run apparatus done again, which writes it NFC"
    );
  if (text.includes(DD))
    problems.push(
      `${DD} left from the OCR cleanup: read roman D or italic 𝐷 on the image and write it`
    );
  for (const raw of text.normalize("NFC").split("\n")) {
    if (raw.startsWith("#")) {
      const h = /^# (\S+) leaf ([0-9]+) \(printed page ([^)]*)\)$/.exec(raw);
      const b = /^# box ([0-9]+) ([0-9]+) ([0-9]+) ([0-9]+)$/.exec(raw);
      const d = /^# done (\S+) (\S+)$/.exec(raw);
      const c = /^# collated (\S+)$/u.exec(raw);
      const mp = /^# misprint (\S+) (.+)$/u.exec(raw);
      if (mp) misprints.push({ ref: mp[1], siglum: mp[2] });
      if (c) {
        collated = c[1];
        if (c[1] !== "-" && !siglaRx(opts.lowerSigla === true).test(c[1]))
          problems.push(
            `# collated ${c[1]}: write the margin siglum as printed (ℵAQΓ, DE, AF), or - for none`
          );
      }
      if (h) [scan, leaf, printedPage] = [h[1], Number(h[2]), h[3]];
      else if (b) box = b.slice(1).map(Number);
      else if (d) done = [d[1], d[2]];
      continue;
    }
    if (raw.trim() === "") continue;
    n++;
    const where = `line ${n}`;
    const m = /^(\S+) (.+)$/.exec(raw);
    if (!m || !REF.test(m[1])) {
      problems.push(
        `${where}: start with the verse, 1:11 (or inscr, subscr), then the notes: ${raw}`
      );
      continue;
    }
    if (/\s$/.test(raw) || /\s\s/.test(raw)) problems.push(`${where}: extra spaces`);
    lines.push({ line: n, ref: m[1], text: m[2], notes: parseNotes(m[2], where, problems, sg) });
  }
  if (scan === null) problems.push("no `# <scan> leaf LLLL (printed page N)` header line");
  if (box === null) problems.push("no `# box Y0 Y1 X0 X1` header line");
  for (const m of misprints)
    if (!lines.some((e) => e.ref === m.ref && witnessesOf(e).includes(m.siglum)))
      problems.push(
        `# misprint ${m.ref} ${m.siglum}: no verse line ${m.ref} cites ${m.siglum}: give the verse and the siglum as written in the note`
      );
  return { scan, leaf, printedPage, box, done, collated, misprints, lines, problems };
}

/** Every witness an entry line cites, as printed: before `]` and with its readings. */
const witnessesOf = (e: EntryLine): string[] =>
  e.notes.flatMap((n) => [...n.lemmaWitnesses, ...n.readings.flatMap((r) => r.witnesses)]);

/** Whether FILE records WITNESS on its verse line REF as Swete's misprint (`# misprint`). */
export const misprinted = (file: ApparatusFile, ref: string, witness: string): boolean =>
  file.misprints.some((m) => m.ref === ref && m.siglum === witness);

// ---- Collated manuscripts ----------------------------------------------------

/**
 * Where Codex Sinaiticus (ℵ) survives in Swete's books (his lists, vol. I
 * leaf 32, vol. II leaf 20, vol. III leaf 24), as [first, last] chapter and
 * verse (c * 1000 + v): fragments in Genesis and Numbers, 1 Chronicles
 * 9:27-19:17, 2 Esdras from 9:9, Lamentations to 2:20, and whole books.
 * Every other book (Exodus to 4 Kingdoms, 2 Chronicles, Hosea, Amos,
 * Micah, Ezekiel, Daniel, the Psalms of Solomon) has no ℵ.
 */
const WHOLE: [number, number] = [0, Infinity];
const ALEPH: Readonly<Record<string, readonly [number, number]>> = {
  gen: [23019, 24046],
  num: [5026, 7020],
  "1chr": [9027, 19017],
  "2esd": [9009, Infinity],
  lam: [0, 2020],
  ...Object.fromEntries(
    [
      "esth",
      "tob",
      "jdt",
      "1macc",
      "4macc",
      "ps",
      "prov",
      "eccl",
      "song",
      "job",
      "wis",
      "sir",
      "isa",
      "jer",
      "joel",
      "obad",
      "jonah",
      "nah",
      "hab",
      "zeph",
      "hag",
      "zech",
      "mal",
    ].map((b) => [b, WHOLE])
  ),
};

/** Whether BOOK's ℵ survives anywhere from chapter:verse FROM to TO (c * 1000 + v). */
export function alephIn(book: string, from: number, to: number): boolean {
  const r = ALEPH[book];
  return r !== undefined && from <= r[1] && to >= r[0];
}

/** The manuscript of Swete's text where it is not B (Genesis to 46:28: A; Daniel's, Susanna's and Bel's Seventy: 87). */
const TEXT_MS: Readonly<Record<string, readonly string[]>> = {
  gen: ["A"],
  dan: ["87"],
  sus: ["87"],
  bel: ["87"],
  // Tobit: ℵ's text is printed in full under B's, and the one apparatus
  // cites it whatever the margin siglum (tob-s has no apparatus of its own)
  tob: ["ℵ"],
  // (Swete's text of the Psalms of Solomon is r, round 10)
  pssol: ["r"],
  // Swete's text of the Odes is A (B has no Odes)
  odes: ["A"],
  // (B lacks the Maccabees: Swete's text is A)
  "1macc": ["A"],
  "2macc": ["A"],
  "3macc": ["A"],
  "4macc": ["A"],
};

/**
 * The manuscripts of Swete's text at AT (c * 1000 + v): B and `TEXT_MS`;
 * where B is lacking, Ps 105:27 to 137:6, ℵ alone (round 9).
 */
const textMs = (book: string, at: number): readonly string[] =>
  book === "ps" && at >= 105027 && at <= 137006 ? ["ℵ"] : ["B", ...(TEXT_MS[book] ?? [])];

/** A witness's manuscript: `Bᵃᵇ` B, `ℵᶜ·ᵃ` ℵ, `𝐷ˢⁱˡ` D, `87ᵛⁱᵈ` 87. */
export const manuscript = (w: string) => {
  if (w === CODD) return w;
  const m = /^(?:[0-9]{2,3}|.)/u.exec(w)?.[0] ?? "";
  const cp = m.codePointAt(0) ?? 0;
  return cp >= 0x1d434 && cp <= 0x1d44d ? String.fromCharCode(65 + cp - 0x1d434) : m;
};

/** A ref's first verse as c * 1000 + v (`3:91-92` 3091; a title 0). */
const refAt = (ref: string) => {
  const m = /^([0-9]+):([0-9]+)/.exec(ref);
  return m ? Number(m[1]) * 1000 + Number(m[2]) : 0;
};

/**
 * The witnesses of FILE (a leaf of BOOK) whose manuscript the leaf does not
 * collate: not in its `# collated` margin siglum, not B and not the text's
 * own (`TEXT_MS`); where the header is not written, ℵ where Sinaiticus
 * does not survive (`ALEPH`). One message per line and manuscript, with
 * the note, for `check/data`, `apparatus status` and `apparatus done`.
 */
export function uncollated(book: string, file: ApparatusFile): string[] {
  const sg = siglaOf(lowerSigla(book));
  const margin =
    file.collated === null
      ? null
      : file.collated === "-"
        ? []
        : sg.split(file.collated).map(manuscript);
  return file.lines.flatMap((e) => {
    const at = refAt(e.ref);
    const text = textMs(book, at);
    const ok = (ms: string) =>
      ms === CODD ||
      text.includes(ms) ||
      (margin !== null
        ? margin.includes(ms)
        : ms !== "ℵ" || alephIn(book, at || 0, at || Infinity));
    // (a siglum recorded as Swete's misprint is no manuscript)
    const ws = witnessesOf(e).filter((w) => !misprinted(file, e.ref, w));
    // (and ℵ anywhere in the line, in a remark too: `cod ℵ supersunt ...`)
    const all = [...ws.map(manuscript), ...(e.text.includes("ℵ") ? ["ℵ"] : [])];
    return [...new Set(all.filter((ms) => !ok(ms)))].map((ms) =>
      ms === "B" && !text.includes("B")
        ? `line ${e.line} (${e.ref}): B is lacking at ${book} ${e.ref} (Swete prints ℵ as his text): read the siglum again against the image: ${e.text}`
        : margin !== null
          ? `line ${e.line} (${e.ref}): ${ms} is not collated on this leaf (# collated ${file.collated}): read the siglum again against the image (an OCR Δ or δ is A, not ℵ), or correct the # collated line: ${e.text}`
          : `line ${e.line} (${e.ref}): ℵ is not collated here (Sinaiticus does not survive at ${book} ${e.ref}): read the siglum again against the image (an OCR Δ or δ is A), or write the margin siglum in a # collated line: ${e.text}`
    );
  });
}

/**
 * The margin siglum from Tesseract's English OCR of the margin beside the
 * first apparatus line (`AF`, `DE`; ℵ read as S, R, N or X before another
 * siglum: `SAQ` ℵAQ, `RAF` ℵAF, `RAR` ℵAR; AF as `Ak`, `LF`, `\F`), or null
 * where it reads none. A suggestion: `apparatus collated` corrects it.
 */
export function marginSiglum(ocr: string): string | null {
  const t = ocr
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/^[|.,;:'"‘’\]}{)(=_-]+|[|.,;:'"‘’\]}{)(=_-]+$/gu, ""))
    .find((w) => /^\\?[A-Z][A-Za-z]{0,4}$/u.test(w));
  if (t === undefined) return null;
  const fixed = t
    .replace(/^(?:Ak|LF|\\F|Ar)$/u, "AF")
    .replace(/^[SRNX8](?=[ADQ][A-Z]{0,2}$)/u, "ℵ");
  return /^ℵ?[A-Z]{1,4}$/u.test(fixed) ? fixed : null;
}

/** Whether BOOK's sigla include lower-case letters (the Psalms of Solomon). */
export const lowerSigla = (book: string) => book === "pssol";
/** Whether BOOK's primed letters are numerals, never the Three, who never made its text (the Psalms of Solomon, the Odes, the Maccabees). */
export const numerals = (book: string) =>
  book === "pssol" || book === "odes" || /^[1-4]macc$/u.test(book);
/** How `parseApparatus` reads BOOK. */
export const parseOpts = (book: string) => ({
  lowerSigla: lowerSigla(book),
  numerals: numerals(book),
});

// ---- Matching ----------------------------------------------------------------

/** A word compared as Swete's apparatus prints it: no accents or breathings, no punctuation. */
// The numeral sign is printed ′ (U+2032) and written ʹ (U+02B9) in the page files.
// ϗ (capital Ϗ) is the scribes' sign for και.
// A raised letter inside a word is its letter (`καᶿα`, gen 61: θ written above).
// (and a raised ι `ᶥ`, and Latin raised letters for the Greek with none in
// Unicode, `ᵏ` for κ, against Greek letters: round 7)
const RAISED: Readonly<Record<string, string>> = {
  ᵏ: "κ",
  ᵒ: "ο",
  ᵗ: "τ",
  ᵐ: "μ",
  ⁿ: "ν",
  ᵉ: "ε",
  ᵃ: "α",
};
/** A bar over a word's last letter is a final ν (`Καδω̄` Καδων, `πολλη̄`), round 8. */
const finalNu = (w: string) =>
  w
    .normalize("NFD")
    .replace(/\u0304(?=[^\p{L}\p{M}]*$)/u, "ν")
    .normalize("NFC");
const bare = (w: string) =>
  baseLetters(
    finalNu(w)
      .replace(/[ᵝᵞᵟᵠᵡᶿ]/gu, (c) => c.normalize("NFKC"))
      // (ᶥ is NFKC Latin ɩ: Greek ι here)
      .replace(/ᶥ/gu, "ι")
      .replace(/(?<=\p{Script=Greek})[ᵏᵒᵗᵐⁿᵉᵃ]|[ᵏᵒᵗᵐⁿᵉᵃ](?=\p{Script=Greek})/gu, (c) => RAISED[c])
  )
    .replace(/[^\p{L}]|ʹ/gu, "")
    .replace(/^[ϗϏ]$/u, "και");

/** A or B written with an abbreviation mark: an overline (κ̅ς̅) or a macron (Δᾱδ). */
const barred = (w: string) => /[̄̅]/u.test(finalNu(w).normalize("NFD"));

/**
 * Whether Swete prints W with an accent or breathing (round 8): he does so
 * only where it is the point of the note (`{οὐ} οὗ Bᵇ`, `inst tant ἀ Bᵇ`).
 */
const accented = (w: string) => /[\u0300\u0301\u0313\u0314\u0342\u0345]/u.test(w.normalize("NFD"));
/** W compared with its accents and breathings (a grave as an acute), no punctuation or case. */
const accents = (w: string) =>
  finalNu(w)
    .normalize("NFD")
    .toLowerCase()
    .replace(/\u0300/gu, "\u0301")
    .replace(/ς/gu, "σ")
    .replace(/[^\p{L}\u0301\u0308\u0313\u0314\u0342\u0345]/gu, "")
    .normalize("NFC");

/** The letters of A in order in B, with the same first and last letter. */
function contracts(a: string, b: string): boolean {
  if (a === "" || a.length >= b.length || a[0] !== b[0] || a.at(-1) !== b.at(-1)) return false;
  let i = 0;
  for (const c of b) if (c === a[i]) i++;
  return i === a.length;
}

/**
 * The words Greek scribes write as nomina sacra (κ̅ς̅ κύριος, θ̅ς̅ θεός,
 * π̅ρ̅ς̅ πατρός, ι̅η̅λ̅ Ἰσραήλ ...): the word's stem and a case ending of
 * three letters at most, so a word made from it is not one (num 31:28
 * `α̅ν̅ο̅υ̅` ἀνθρώπου is not our ἀνθρωπίνου; lev 24:10 Ισραηλιτιδος is not
 * Ἰσραηλείτιδος). Swete sometimes prints the short form without its bar
 * (`κς (2°) sup ras B?ᵛⁱᵈ`).
 */
const SACRA =
  /^(?:κυρι|θε(?=[οωε])|ιησο|χριστ|πνευμα|πατ(?:ηρ|ερ|ρ)|μητ(?:ηρ|ερ|ρ)|υι(?=[οω])|σωτηρ|ανθρωπ|ουραν|ισραηλ|ιερουσαλημ)\p{L}{0,3}$/u;

/** Whether short form A (barred or not) is the nomen sacrum of word B. */
// (unbarred, two letters short at least: `ουρανιον` is not a contraction of
// our οὐρανόν, round 7)
const sacrum = (a: string, b: string) =>
  SACRA.test(bare(b)) &&
  contracts(bare(a), bare(b)) &&
  (barred(a) || bare(a).length <= bare(b).length - 2);

/**
 * Whether lemma word L (as printed) can stand for verse word W of WORDS:
 * where a note applies. A lemma that is itself a word of the verse is that
 * word, never an unbarred nomen sacrum (jdt 13:18 `ος 2°` is ὃς, not οὐρανούς).
 */
function wordMatches(given: string, w: string, words: readonly string[] = []): boolean {
  const l = abbr(given, true);
  const b = bare(w);
  // θυγ. = θυγατέρες; κακ... (its end lost or left out) = κακώσουσιν
  if (l.endsWith(".")) return b.startsWith(bare(l)) && bare(l) !== "";
  // (a Greek capital alone is a name's first letter, Ps 29:1 `του Δ ]` for
  // τοῦ Δαυείδ, #217)
  if (/^[ΓΔΘΛΠ]$/u.test(l)) return b.startsWith(bare(l)) && b.length > 1;
  // Any abbreviation with a bar (κ̅ς̅, Δᾱδ = Δαυειδ), or a nomen sacrum without one (κς).
  if (barred(l) || (sacrum(l, w) && !words.some((x) => bare(x) === bare(l))))
    return contracts(bare(l), b);
  return bare(l) === b;
}

/**
 * Whether reading word R gives lemma word L (what the note says): the same
 * letters, or L's nomen sacrum. Another abbreviation is a different form
 * (Δᾱδ for Δαυειδ is a substitution, not agreement).
 */
const sameWord = (given: string, l: string) =>
  ((r) =>
    bare(r) === bare(l) ||
    sacrum(r, l) ||
    sacrum(l, r) ||
    // `(ευθ. Rᵃ)`: an abbreviation with its point; letters with the start
    // lost (`.αι` for και, `...πορ.`)
    (bare(r) !== "" &&
      (r.startsWith(".")
        ? r.endsWith(".")
          ? bare(l).includes(bare(r))
          : bare(l).endsWith(bare(r))
        : r.endsWith(".") && bare(l).startsWith(bare(r)))))(abbr(given));

/**
 * The hooked stroke after a word's last letters (`εστ͵`, U+0375) and a
 * raised point ending a lemma word (POINT: `πεντ·]`; in a reading it is a
 * point): an abbreviation, as `.`
 * (round 8).
 */
function abbr(w: string, point = false): string {
  return w.replace(point ? /(?<=\p{L})(?:\u0375|·)$/u : /(?<=\p{L})\u0375$/u, ".");
}

/**
 * Where LEMMA (printed tokens, perhaps with an occurrence `2°` after a word,
 * a gap `—` or `...` inside, and a parenthesized remark, which is skipped)
 * matches WORDS: the 1-based [first, last] word of each place, TIMES places
 * (2 for a note marked `(bis)`, 3 for `(ter)`), or why it does not. An
 * occurrence at the end is of the whole lemma (`την χ. αυτου 2°`), or, where
 * the lemma stands fewer times, of its last word (`γην Βασαν 2°`: the second
 * Βασαν); several at the end are as many places (`ουτε 1°, 2°, 3°`); inside
 * the lemma, of the word before it (`υδατος 2°...εποιησεν`), or where that
 * finds none, of the words before it (`και εζησεν Καιναν 1°...`). `(2°)`
 * after a manuscript's spelling is an occurrence too (`πληθῡ|θεντων (2°)`),
 * and two words joined by a comma are apart (`Ισαακ, Ιακωβ`: a gap).
 */
export function matchLemma(
  lemma: readonly string[],
  words: readonly string[],
  times = 1
): { spans: [number, number][] } | { fail: "unmatched" | "ambiguous"; candidates: number } {
  const m = matchPrinted(lemma, words, times);
  if (!("fail" in m) || m.fail !== "unmatched") return m;
  // (#217) two lemma words our text writes as one (Job 4:20 `ουκ ετι]`,
  // οὐκέτι), where one such pair alone matches
  const plain = (t: string) => GREEK.test(t) && /^\p{L}+$/u.test(bare(t)) && !/[.(]/u.test(t);
  const joined = lemma
    .flatMap((t, i) =>
      i + 1 < lemma.length && plain(t) && plain(lemma[i + 1])
        ? [
            matchPrinted(
              [...lemma.slice(0, i), t + lemma[i + 1], ...lemma.slice(i + 2)],
              words,
              times
            ),
          ]
        : []
    )
    .filter((x) => !("fail" in x));
  return joined.length === 1 ? joined[0] : m;
}

function matchPrinted(
  lemma: readonly string[],
  words: readonly string[],
  times = 1
): { spans: [number, number][] } | { fail: "unmatched" | "ambiguous"; candidates: number } {
  const first = caseDecides(matchSpans(lemma, words, times), () =>
    matchSpans(lemma, words, times, false, true)
  );
  // (a gap ending in one word and its place, where the nearest end is not
  // that place: exod 29:9-10 `{αἰῶνα ... μαρτυρίου 2°}`, every end counted)
  const m =
    "fail" in first && first.fail === "unmatched" && OCC.test(lemma.at(-1) ?? "")
      ? matchSpans(lemma, words, times, true)
      : first;
  // `Ισαακ, Ιακωβ`: where the words do not stand together, one comma
  // between two of them (and no gap) is a gap.
  // (or after the first word's place, lev 24:10 `Ισραηλειτιδος 2°, Ισραηλειτης`)
  const comma = (t: string, i: number) =>
    i < lemma.length - 1 &&
    t.endsWith(",") &&
    (GREEK.test(t) || (OCC.test(t) && GREEK.test(lemma[i - 1] ?? ""))) &&
    GREEK.test(lemma[i + 1]);
  const k = lemma.findIndex(comma);
  if (!("fail" in m) || m.fail !== "unmatched" || k < 0 || lemma.some(isGap)) return m;
  if (lemma.some((t, i) => i > k && comma(t, i))) return m;
  return matchSpans([...lemma.slice(0, k + 1), "...", ...lemma.slice(k + 1)], words, times);
}

/**
 * (round 11) Where a case-blind match is ambiguous, the match with case
 * (CASED) if that finds the places: Swete marks with the lemma's capital
 * which word he means (Ezek `λέγει κύριος Κύριος`: `Κυριος]`, `κυριος]`).
 */
function caseDecides(
  m: ReturnType<typeof matchSpans>,
  cased: () => ReturnType<typeof matchSpans>
): ReturnType<typeof matchSpans> {
  if (!("fail" in m) || m.fail !== "ambiguous") return m;
  const c = cased();
  return "fail" in c ? m : c;
}

/**
 * Whether lemma word L can be WORDS[J] by its case: a capital in the lemma
 * only a capital; a lower-case lemma word anything but a capitalized nomen
 * sacrum (`Κύριος`, `Θεός`), since Swete prints his lemmas in lower case and
 * our text capitalizes a sentence or a speech (`εἶπεν Πορεύεσθε`). A word
 * that begins a sentence (the verse's first, or after a point) is either.
 */
const sameCase = (l: string, words: readonly string[], j: number) => {
  const upper = (w: string) => /^[^\p{L}]*\p{Lu}/u.test(w);
  if (j === 0 || /[.;·]$/u.test(words[j - 1])) return true;
  return upper(l) ? upper(words[j]) : !upper(words[j]) || !SACRA.test(bare(words[j]));
};

function matchSpans(
  lemma: readonly string[],
  words: readonly string[],
  times: number,
  allEnds = false,
  cased = false
): { spans: [number, number][] } | { fail: "unmatched" | "ambiguous"; candidates: number } {
  // (a Latin remark in the lemma, `παντος sup ras Aᵃ]`, is skipped too)
  // Dots against a word are a gap here: `...ην αυτης` (a gap, then ην),
  // `κακ... αυτους 1°` (κακ., a word begun, then a gap)
  const printed = lemma
    .filter(
      (t) => (!t.startsWith("(") || OCC.test(t)) && (GREEK.test(t) || isGap(t) || OCC.test(t))
    )
    // (two points before a word too, `Αλουα.. Θεκουμ`, josh 15:58-59)
    .flatMap((t, i, all) =>
      /^(?:\.{2,}|…)\p{L}/u.test(t)
        ? ["...", t.replace(/^(?:\.+|…)/u, "")]
        : /\p{L}(?:\.{3,}|…)$/u.test(t) || (/\p{L}\.{2}$/u.test(t) && i < all.length - 1)
          ? [t.replace(/(?:\.+|…)$/u, "."), "..."]
          : [t]
    );
  // Each occurrence: [the index of the word before it among TOKS, N].
  const occs: [number, number][] = [];
  const toks: string[] = [];
  for (const t of printed) {
    if (OCC.test(t) && toks.length > 0) occs.push([toks.length - 1, occN(t)]);
    else toks.push(t);
  }
  const gap = toks.findIndex((t) => isGap(t));
  if (occs.length === 0 && toks.filter(isGap).length > 1)
    return gapsSpans(toks, words, times, cased);
  const head = gap < 0 ? toks : toks.slice(0, gap);
  const tail = gap < 0 ? [] : toks.slice(gap + 1);
  const lasts = occs.every(([k]) => k === toks.length - 1) ? occs.map(([, n]) => n) : [];
  // An occurrence after a gap's end of two or more words counts that phrase
  // (num 11:20-22 `εξ Αιγυπτου...αρκεσει αυτοις 2°`): every end is a
  // place, not the nearest only. (After one word it counts the word, as
  // before: `και καταλυσατε ... υμων 2°`.)
  // (and every end where an occurrence inside the lemma finds none at the
  // nearest, 3 Kgdms 18:36 `επακουσον 1°...μου 2°`: the first ἐπάκουσον to
  // the second μου, #217)
  const ends = gap >= 0 && ((lasts.length > 0 && tail.length >= 2) || allEnds);
  const at = (part: readonly string[], i: number) =>
    part.length > 0 &&
    i + part.length <= words.length &&
    part.every(
      (l, k) => wordMatches(l, words[i + k], words) && (!cased || sameCase(l, words, i + k))
    );
  const spans: [number, number][] = [];
  for (let i = 0; i < words.length; i++) {
    if (!at(head, i)) continue;
    if (gap < 0) {
      spans.push([i + 1, i + head.length]);
      continue;
    }
    // The nearest end after the head.
    for (let j = i + head.length; j < words.length; j++) {
      if (at(tail, j)) {
        spans.push([i + 1, j + tail.length]);
        if (!ends) break;
      }
    }
  }
  if (!ends && lasts.length > 0 && lasts.every((n) => n <= spans.length))
    return { spans: lasts.map((n) => spans[n - 1]) };
  if (occs.length > 0) {
    // The place of lemma token K in SPAN, and how many times its word stands up to there.
    const pos = ([a, b]: [number, number], k: number) =>
      gap < 0 || k < gap ? a + k : b - (toks.length - 1 - k);
    const nth = (k: number, p: number) =>
      words
        .slice(0, p)
        .filter((w, j) => wordMatches(toks[k], w, words) && (!cased || sameCase(toks[k], words, j)))
        .length;
    // Or of the words before it, from the start of its part of the lemma.
    const phrase = (k: number, p: number) => {
      const s = gap < 0 || k < gap ? 0 : gap + 1;
      const part = toks.slice(s, k + 1);
      return Array.from({ length: Math.max(0, p - (k - s)) }, (_, i) => i).filter((i) =>
        at(part, i)
      ).length;
    };
    const by = (count: (k: number, p: number) => number) =>
      spans.filter((sp) => occs.every(([k, n]) => count(k, pos(sp, k)) === n));
    const [first, then] = ends ? [phrase, nth] : [nth, phrase];
    const word = by(first);
    const hit = word.length > 0 ? word : by(then);
    return hit.length === 1
      ? { spans: hit }
      : { fail: hit.length === 0 ? "unmatched" : "ambiguous", candidates: spans.length };
  }
  if (spans.length === times) return { spans };
  return { fail: spans.length < times ? "unmatched" : "ambiguous", candidates: spans.length };
}

/**
 * A lemma with two gaps or more (josh 19:18-21 `Ιαζηλ...και Ρεηρωθ (...)...και
 * Βηρσαφης`): each part the nearest after the one before.
 */
function gapsSpans(
  toks: readonly string[],
  words: readonly string[],
  times: number,
  cased: boolean
): { spans: [number, number][] } | { fail: "unmatched" | "ambiguous"; candidates: number } {
  const parts = toks
    .join(" ")
    .split(/ ?(?:—|\.{2,}|…) ?/u)
    .map((p) => p.split(" ").filter((w) => w !== ""));
  const at = (part: readonly string[], i: number) =>
    part.length > 0 &&
    i + part.length <= words.length &&
    part.every(
      (l, k) => wordMatches(l, words[i + k], words) && (!cased || sameCase(l, words, i + k))
    );
  const spans: [number, number][] = [];
  for (let i = 0; i < words.length; i++) {
    if (!at(parts[0], i)) continue;
    let end = i + parts[0].length;
    for (const part of parts.slice(1)) {
      let j = end;
      while (j < words.length && !at(part, j)) j++;
      end = j < words.length ? j + part.length : -1;
      if (end < 0) break;
    }
    if (end >= 0) spans.push([i + 1, end]);
  }
  if (spans.length === times) return { spans };
  return { fail: spans.length < times ? "unmatched" : "ambiguous", candidates: spans.length };
}

// ---- Rows --------------------------------------------------------------------

export const ROWS_HEADER =
  "book\tref\tleaf\tline\tnote\tlemma\tcommon\twords\tmatched\twitness\tkind\top\treading\tmarks\tstatus";

/**
 * Each note's kind: what the reading does to the lemma, or `remark` for a
 * note that says something else of the witness (a marginal scholion, `adnot
 * σχολ. ...`; a gap in it, `hiat F`; a note written beside, `adscr ...`).
 */
export type Kind =
  "substitution" | "omission" | "addition" | "transposition" | "agrees" | "punctuation" | "remark";

/**
 * Latin words that make a reading a remark (see `Kind`): also `aliq deesse
 * ind` (a corrector marks something lacking), `uncis incl` (bracketed),
 * `nonnulla desiderantur`, `paene evan` (faded), `cod ℵ supersunt fragmm
 * tantum levissima` (only scraps of ℵ are left, gen 24:17-18), `non inst`
 * (Bᵇ did not retrace the letters, lev 21:18).
 */
// (round 7: `retractavit`, `adpinx(it)` (retraced, added accents), `perier`
// (lost), `abscissa`, `mutila` (cut away, damaged), `sign veluti apicem`, `vid
// aliq passum esse`, `seq ras 2 linearum`, `improb` (a corrector marks
// letters wrong), `ord sequitur`, `anteponit` (verses in another order:
// those are `transposition`))
const REMARK =
  /^(?:adnot|hiat|adscr\.?|ind|deesse|desiderantur|evan|uncis|supersunt|inst|retractavit|adpinx(?:it)?\.?|perier(?:e)?|abscissa|mutila|apicem|passum|linearum|improb|aliq|Stich|deest|latet|coep|unc|dist|penitus|extinx)$/u;
/** Latin words that say the witness has our text: over an erasure, written over, above the line. */
const WRITTEN = /\b(?:ras|rescr|superscr)\b/u;

/**
 * A reading of a word's ending (`(-λεις ℵᶜ·ᵇ)`, `(-σησθαι ℵ¹AC)`) as the
 * whole word: the lemma word to the last place the longest start of the
 * ending stands, then the ending (πολις, -λεις: πολεις; φυλασσεις, -σσεις).
 * Other words as they are.
 */
function ending(w: string, l: string | undefined): string {
  if (!/^-\p{L}/u.test(w) || l === undefined) return w;
  const [e, b] = [bare(w), bare(l)];
  // (round 8) at the last place of the longest start of the ending, not its
  // first letter only: Job 10:14 `(-σσεις ℵᶜ·ᵃ)` on φυλάσσεις
  const n = Array.from(e, (_, i) => e.length - i).find((m) => b.includes(e.slice(0, m))) ?? 1;
  const k = b.lastIndexOf(e.slice(0, n));
  // (an ending abbreviated with its point stays an abbreviation, Job 15:22 `(-στραφ. ℵᶜ·ᵃ)`)
  return k < 0 ? w : b.slice(0, k) + e + (w.endsWith(".") ? "." : "");
}

function kindOf(lemma: readonly string[], given: Reading): Kind {
  // (round 7) an ending, on the last lemma word
  const read: Reading =
    given.words.length === 1 ? { ...given, words: [ending(given.words[0], lemma.at(-1))] } : given;
  // A gap in the reading, spaced or not (`αυτους...βασιλεια`), as in the lemma.
  // (and a printed point, `εντραπησεται·επτα`, and a line-end stroke `|`)
  const r: Reading = {
    ...read,
    // (and an abbreviation set close to the next word, lev 23:34 `εβδ.τουτου`)
    words: read.words
      // (letters lost at a word's start or end keep their dots: gen 35:2 `(D
      // ...ισασθε)` is the end of καθαρισασθε)
      .flatMap((w) => w.split(/(?<=\p{L})(?:\.\.\.|…)|·|(?<=\p{L}\.)(?=\p{L})/u))
      .filter((w) => w !== "" && w !== "|" && !isGap(w)),
  };
  // A printed point the words differ by and nothing else (num 314, deut
  // 405 `αυτου· εκει AF`): Swete gives the witnesses' punctuation.
  // (a point after a whole word is a point too, not an abbreviation: `αρχων.
  // ει και AF`, num 16:13-14)
  // (letters over an erasure are what is written there, its points with
  // them: num 22:4 `πεδιου· και sup ras Bᵃᵇ` is not punctuation)
  const pointed =
    !read.marks.some((m) => WRITTEN.test(m)) &&
    (read.words.some((w) => /[·;]/u.test(w)) ||
      r.words.some((w, i) => fullStop(w, lemma[i] ?? "")));
  // (round 8) corrections of a letter, not readings of the word: a letter
  // left out (`(om ω ℵ¹)`, `(om ο 1° C*)`) that is no word of the lemma, a
  // letter written for another (`(Σ A¹)`, `ο 2° A¹`), letters put in (`post
  // τους ins υ A*`), letters erased by count (`pr ras 1 lit A`, `(seq ras 6
  // fere litt in ℵ)`, `ante ου ras 1 lit A`)
  const letter = (w: string) => bare(w).length === 1 && !lemma.some((l) => sameWord(w, l));
  // (but a letter written for another, `pro χ 2° ω B*`, `Δ pro Λ B*`, is the
  // witness's own spelling of the word: a substitution, as round 7 has it)
  const pro = r.marks.includes("pro");
  const placed = r.marks.some((m) => OCC.test(m));
  if (
    (r.op === "om" && r.words.length > 0 && r.words.every(letter)) ||
    (r.op === "" &&
      r.words.length === 1 &&
      letter(r.words[0]) &&
      !pro &&
      // (a letter of ours over an erasure or above the line, `η 1° sup ras`,
      // `Η superscr`, gives our text: below)
      !r.marks.some((m) => WRITTEN.test(m)) &&
      (placed || /^\p{Lu}$/u.test(r.words[0]) || r.marks.includes("ins"))) ||
    // (Job 20:19 `superscr ε vel σ C?`: one letter or another)
    (r.op === "" && r.words.length > 0 && r.words.every(letter) && r.marks.includes("vel")) ||
    (r.marks.includes("ins") && r.words.length > 0 && r.words.every((w) => bare(w).length <= 2)) ||
    (r.marks.some((m) => /^ras$/u.test(m)) &&
      r.marks.some((m) => /^litt?\.?$/u.test(m)) &&
      !r.marks.includes("sup")) ||
    // (Q's margin naming the Seventy with no reading of its own, Hos 6:5 `(οι ο′ Qᵐᵍ)`)
    (r.words.length === 0 && r.marks.some((m) => /^οι ο[′'ʹ]$/u.test(m))) ||
    // (a witness's own number for the ode, a head group, Odes 7:1 `(η′ T)`)
    (r.words.length === 0 && r.marks.some((m) => NUMERAL.test(m.replace(/^\[(.*)\]$/u, "$1"))))
  )
    return "remark";
  if (r.op === "om") return "omission";
  if (r.op === "pr" || r.op === "+") return "addition";
  // `γης bis scr F`, `(... bis scr A*)`: written twice (dittography)
  const twice = r.marks.some((m, i) => m === "bis" && r.marks[i + 1] === "scr");
  // (but `deest interpunct in B`, num 16:13-14: B lacks the point, our text)
  if (
    twice ||
    r.marks.some(
      (m) =>
        // (`?` alone with no words, `(? R)`: R doubtful, a remark, never
        // agreement, round 9)
        (REMARK.test(m) ||
          (m === "?" && r.words.length === 0) ||
          (LACUNA.test(m) && (m !== "inc" || r.words.length === 0))) &&
        !(m === "deest" && r.marks.includes("interpunct"))
    ) ||
    // (a quoted remark, `“vid aliq passum esse”`)
    r.marks.some((m) => /^["“]/u.test(m) && m.split(/[\s"“”]+/u).some((w) => REMARK.test(w)))
  )
    return "remark";
  // (round 7) letters erased, with none written there (`ras των A?ᵛⁱᵈ`, `υ
  // ras A?`, `in ς med ras aliq B?`): a remark (an erasure that gives our
  // text back is read as agreeing where it is parsed, `readings`)
  if (
    r.words.length > 0 &&
    r.marks.includes("ras") &&
    !r.marks.some((m) => /^(?:sup|rescr|superscr|mg|seq|post|\(sup ras\))$/u.test(m))
  )
    return "remark";
  // (round 7) a manuscript that breaks off inside a word (2 Kgdms `την Γα|
  // B`, `Γαλααδει||... B`): its last word a stroke after the start of ours
  const end = read.words.at(-1) ?? "";
  // (round 11: but a word with its final ν barred is whole, Ezek 44:15
  // `εφυλαξᾱ| Q`, and words in an order of their own are a reading, 41:7
  // `κατα το προσθεμα των πλευρω| Q`: it breaks off only after the lemma's
  // own first words)
  const before = read.words.slice(0, -1).filter((w) => w !== "|" && !isGap(w));
  if (
    /\|(?:\||\.{2,}|…)*$/u.test(end) &&
    !/[̄̅]/u.test(end.normalize("NFD")) &&
    before.every((w, k) => lemma[k] !== undefined && sameWord(w, lemma[k])) &&
    !read.marks.some((m) => WRITTEN.test(m)) &&
    bare(end).length > 0 &&
    lemma.some((l) => bare(l).length > bare(end).length && bare(l).startsWith(bare(end)))
  )
    return "remark";
  // `post χρυσιου ras 1 lit A`, `post ταυτης ras και| A?`: an erasure after a word
  // (but not letters written there too, deut 2:7 `α sup ras ut vid post θ vero ras`)
  if (
    r.marks.includes("post") &&
    r.marks.some((m) => /\bras\b/.test(m)) &&
    !r.marks.some((m) => /^(?:sup|rescr|superscr)$/.test(m))
  )
    return "remark";
  // `συ post ενποιη A`, `post καρδιαν A`: the lemma (or the words) put after
  // another word; `23:24,25 transp ut vid Aᵃ`: verses put in another order
  if (
    (r.marks.includes("post") && !r.marks.some((m) => /\bras\b/.test(m))) ||
    // (and `ante 54 pos T`, put before verse 54, Odes 10:55)
    r.marks.some((m) => /^(?:transp|ord|anteponit|postponit|pos)$/u.test(m))
  )
    return "transposition";
  // Witnesses with no words after `]` (`επιστραφητι B*A]`) read the lemma,
  // and so does a witness that has it (`(hab ιʹ χρυσω̄ A¹ ᵐᵍ)`, `(hab F .αι)`).
  // A witness that has the lemma with more words (num 18:3 `(hab και τας
  // φυλ. της σκ. σου AF¹ ᵐᵍ ⁱⁿᶠ)`) adds them.
  // (with a word inside it too, num 19:19 `και αφαγν. εν τη ημ. τη εβδ. A`)
  if (
    lemma.length > 0 &&
    r.words.length > lemma.length &&
    (r.marks.includes("hab") ||
      (r.marks.some((m) => WRITTEN.test(m)) &&
        r.words.some((_, j) =>
          lemma.every((l, k) => j + k < r.words.length && sameWord(r.words[j + k], l))
        )))
  )
    return "addition";
  if (r.words.length === 0 || r.marks.includes("hab")) return "agrees";
  // Swete cites witnesses for the text itself (`θυγατηρ BA`), a nomen sacrum
  // perhaps without its bar (`κς (2°) sup ras B?ᵛⁱᵈ`).
  // Over an erasure Swete may print only the letters written there: the
  // start of the last word (`τον τοπον οπου κοι sup ras`), or, for a lemma
  // of one word, any of its letters (`εποιησαν] α sup ras Aᵃ`).
  // Or the end of the first word (gen 24:21 `οδωκεν κ̅ς̅ την sup ras A¹` for
  // εὐόδωκεν Κύριος τὴν).
  const ras = r.marks.some((m) => /\bras\b/.test(m));
  const last = (w: string, l: string, i: number) =>
    ras &&
    ((i === lemma.length - 1 && bare(w).length >= 3 && bare(l).startsWith(bare(w))) ||
      // (two letters too before a nomen sacrum, gen 31:3 `ου π̅ρ̅ς̅ sup ras A¹`)
      (i === 0 && bare(w).length >= (lemma.length > 1 ? 2 : 3) && bare(l).endsWith(bare(w))) ||
      (lemma.length === 1 && bare(w) !== "" && bare(l).includes(bare(w))));
  if (
    r.words.length === lemma.length &&
    r.words.every((w, i) => sameWord(w, lemma[i]) || last(w, lemma[i], i))
  )
    return pointed ? "punctuation" : "agrees";
  // Letters written over an erasure, rewritten or written above the line,
  // each among our words' letters, give our text (`ε 1° et ς sup ras Aᵃ`,
  // `rescr τηριου και εγραψεν Ιησους Aᵇ?`, `(ε superscr F¹)`).
  // (round 7) whole words of ours over an erasure in another order: a
  // transposition, below, not agreement
  const whole = r.words.length > 0 && r.words.every((w) => lemma.some((l) => sameWord(w, l)));
  const letters = bare(lemma.join(""));
  if (
    !(whole && r.words.length === lemma.length) &&
    r.marks.some((m) => WRITTEN.test(m)) &&
    r.words.every((w) => bare(w) !== "" && letters.includes(bare(w)))
  )
    return "agrees";
  // (round 7) a letter or two written over an erasure in a word of the
  // witness's own (1 Chr 2:29 `Μωδαδ A (δ 2° sup ras Aᵃ)`), not of ours: a remark
  if (
    r.marks.some((m) => WRITTEN.test(m)) &&
    r.words.length === 1 &&
    r.words.every((w) => bare(w).length <= 2) &&
    !r.words.every((w) => letters.includes(bare(w)))
  )
    return "remark";
  // The same words in another order (κ̅ς̅ μοι for μοι Κύριος).
  if (lemma.length > 1 && lemma.length === r.words.length) {
    const left = [...lemma];
    const same = r.words.every((w) => {
      const i = left.findIndex((l) => sameWord(w, l) || wordMatches(w, l) || wordMatches(l, w));
      return i >= 0 && left.splice(i, 1).length === 1;
    });
    if (same) return "transposition";
  }
  return "substitution";
}

/**
 * Whether a `hab` reading's words beyond the lemma MATCHED (at SPAN of WS)
 * are our own words beside it (deut 2:14 `hab ... αποθν. εκ της παρεμβ.`
 * for ἀποθνήσκοντες ἐκ τῆς παρεμβολῆς: the corrector wrote the next words
 * again), so the witness has our text.
 */
function ourNeighbors(
  r: Reading,
  matched: readonly string[],
  ws: readonly string[],
  span: [number, number]
): boolean {
  if (!r.marks.includes("hab") && !r.marks.some((m) => WRITTEN.test(m))) return false;
  const rw = r.words.flatMap((w) => w.split(/\.\.\.|…/u)).filter((w) => w !== "");
  const j = rw.findIndex((_, i) =>
    matched.every((m, k) => i + k < rw.length && sameWord(rw[i + k], m))
  );
  if (j < 0) return false;
  const before = rw.slice(0, j);
  const after = rw.slice(j + matched.length);
  const prev = ws.slice(Math.max(0, span[0] - 1 - before.length), span[0] - 1);
  const next = ws.slice(span[1], span[1] + after.length);
  // (over an erasure, the end of the word before and the start of the word
  // after: deut 17:4 `λυγμα| τουτο` for βδέλυγμα τοῦτο)
  const part = (w: string, our: string, end: boolean) =>
    !r.marks.includes("hab") &&
    bare(w).length >= 2 &&
    (end ? bare(our).endsWith(bare(w)) : bare(our).startsWith(bare(w)));
  return (
    prev.length === before.length &&
    next.length === after.length &&
    before.every((w, i) => sameWord(w, prev[i]) || (i === 0 && part(w, prev[i], true))) &&
    after.every(
      (w, i) => sameWord(w, next[i]) || (i === after.length - 1 && part(w, next[i], false))
    )
  );
}

/** Whether W is word L with a point after it, not an abbreviation (`αρχων.` for ἄρχων). */
const fullStop = (w: string, l: string) =>
  /\p{L}\.$/u.test(w) && bare(w) !== "" && bare(w) === bare(l);

/**
 * Whether the reading's WORDS print the points (`·`, `;`) our MATCHED
 * words print, word by word (a gap's two sides each against their end):
 * a `punctuation` reading that our text punctuates the same agrees.
 */
function samePoints(words: readonly string[], matched: readonly string[]): boolean {
  const pat = (s: string) =>
    s
      .normalize("NFC")
      .replace(/;/gu, ";")
      .replace(/[^\s·;]+/gu, "w")
      .replace(/\s+/gu, "");
  const [head, tail] = words.join(" ").split(/\s*(?:\.{2,}|…|—)\s*/u);
  const n = (p: string) => p.replace(/[·;]/gu, "").length;
  if (tail === undefined) return pat(head) === pat(matched.join(" "));
  const [h, t] = [pat(head), pat(tail)];
  return (
    h === pat(matched.slice(0, n(h)).join(" ")) &&
    (n(t) === 0 || t === pat(matched.slice(-n(t)).join(" ")))
  );
}

/**
 * The words of SPAN a reading inside the lemma stands for: as many as it has
 * words (at least one), ending at lemma word AT (`τον δευτερον (του δευτερου
 * B*) του ιλαστηριου]`: τον δευτερον).
 */
function inner(span: [number, number], at: number, n: number): [number, number] {
  const end = span[0] + at;
  return [Math.max(span[0], end - Math.max(1, n) + 1), end];
}

/** Swete's Latin multiplicatives: `(bis)` two places, `(ter)` three ... `(septies)` seven. */
const TIMES: Readonly<Record<string, number>> = {
  bis: 2,
  ter: 3,
  quater: 4,
  quinquies: 5,
  sexies: 6,
  septies: 7,
};

/**
 * The verses of a list after `item` or `ita` (`9, 14 bis, 15`), each with
 * how many places it has there: a multiplicative after the number (`30
 * bis`), a bracketed remark skipped (`9 [pro Αδωνειου], 11`); the list
 * ends where a piece is not a verse (`3 et infra` is 3; `infra ubique`,
 * none).
 */
function itemList(s: string, verse: (v: string) => string): [string, number][] {
  const out: [string, number][] = [];
  for (const piece of s.replace(/\[[^\]]*\]/gu, "").split(",")) {
    const m = /^\s*([0-9]+(?::[0-9]+)?[a-z]?)(?:\s+([a-z]+))?/u.exec(piece);
    if (m === null) break;
    out.push([verse(m[1]), TIMES[m[2] ?? ""] ?? 1]);
    if (m[2] !== undefined && !(m[2] in TIMES)) break;
  }
  return out;
}

/**
 * The verses a note applies to besides its own, with how many places each
 * has: `(item N)` (`(item 2)` = the same chapter's verse 2; `(item 42,
 * 45)` two; `(bis: item 11 bis)`, `(ter : item 29)`, `(item 29, 30 bis,
 * 34)`, `(item 9 [pro Αδωνειου], 11)`; `(ita 9, 17)`; `item 14` in a
 * remark, `(Λευιτ. BᵇAF item 14)`, `A : item 13`).
 */
function itemRefs(ref: string, r: Reading): [string, number][] {
  const c = ref.split(":")[0];
  const verse = (v: string) => (v.includes(":") ? v : `${c}:${v}`);
  return r.marks.flatMap((m, i) => {
    const x = /^\((?:[a-z]+ ?: ?)?(?:item|ita) (.+)\)$/u.exec(m);
    if (x) return itemList(x[1], verse);
    if (!/^(?:item|ita)$/.test(m)) return [];
    return itemList(r.marks.slice(i + 1).join(" "), verse);
  });
}

/**
 * A row's status: matched, or why not. `verse`: a note on whole verses, with
 * no lemma: a verse our text lacks (`23:2 ουκ εισελευσεται ... Bᵃᵇ ᵐᵍ ... (om
 * B*F)`: an addition, and an omission there agrees), verses added or put
 * in another order (`pr vv 21—22 F`, `23:24,25 transp ut vid Aᵃ`).
 */
export type Status =
  | "ok"
  | "unmatched"
  | "ambiguous"
  | "no-lemma"
  | "title"
  | "no-verse"
  | "verse"
  | "unattributed"
  | "misprint";

/** A word of Swete's own verse as the common numbering has it: its verse and its number there. */
export type CommonWord = readonly [ref: string, n: number];

/**
 * Swete's own `c:v` -> its text, and the common place of each of its words:
 * built from the same page files twice, once by his own numbers (`{=c:v}`
 * removed) and once by the common ones (versification.tsv applied), so the
 * two word streams are the same words. Null where they are not (a page with
 * text before Swete's first own verse number).
 */
export function ownToCommon(
  own: readonly (readonly [string, string])[],
  common: readonly (readonly [string, string])[]
): Map<string, readonly CommonWord[]> | null {
  const split = (t: string) => t.split(" ").filter((w) => w !== "");
  const stream = common.flatMap(([ref, t]) => split(t).map((_, i): CommonWord => [ref, i + 1]));
  const out = new Map<string, CommonWord[]>();
  let k = 0;
  for (const [ref, t] of own) {
    const ws = split(t);
    out.set(ref, [...(out.get(ref) ?? []), ...stream.slice(k, k + ws.length)]);
    k += ws.length;
  }
  return k === stream.length ? out : null;
}

/**
 * Swete's own verses from OWN, his page files with the `{=c:v}` markers
 * taken out: `c:v` -> text, in printed order. A number he prints twice (2
 * Kgdms 23:31 after 29 and again after 39; Job 2:9 before 9a and after 9d,
 * `{31!!}`, `{9!!}` in the page files) is keyed apart, the second `c:v#2`,
 * and STARTS gives the leaf each printing begins on, so a note is read
 * against the one printed on its leaf (round 8).
 */
export function ownVerses(own: readonly LeafPage[]): {
  rows: [string, string][];
  starts: Map<string, number[]>;
} {
  const pairs = (ps: readonly LeafPage[]) =>
    bookVerses(ps)[0].map(([c, v, t]): [string, string] => [`${c}:${v}`, t]);
  const seen = new Map<string, number>();
  const rows = pairs(own).map(([r, t]): [string, string] => {
    const n = (seen.get(r) ?? 0) + 1;
    seen.set(r, n);
    return [n > 1 ? `${r}#${n}` : r, t];
  });
  const twice = [...seen].filter(([, n]) => n > 1).map(([r]) => r);
  const starts = new Map<string, number[]>();
  // (ponytail: the leaves read again from the first for each, only in a book with a number printed twice)
  for (const [i, [leaf]] of twice.length > 0 ? own.entries() : []) {
    const upTo = pairs(own.slice(0, i + 1)).map(([r]) => r);
    for (const r of twice) {
      const had = starts.get(r) ?? [];
      const n = upTo.filter((x) => x === r).length;
      starts.set(r, [...had, ...Array.from({ length: Math.max(0, n - had.length) }, () => leaf)]);
    }
  }
  return { rows, starts };
}

/** A span's common place: its verse and `n`, `n-m`, or `n-c:v#m` across two verses. */
function commonPlace(
  ref: string,
  span: [number, number],
  places: readonly CommonWord[] | undefined
): [string, string] {
  const [a, b] = span;
  if (!places || !places[a - 1] || !places[b - 1]) return [ref, a === b ? String(a) : `${a}-${b}`];
  const [r1, n1] = places[a - 1];
  const [r2, n2] = places[b - 1];
  if (r1 !== r2) return [r1, `${n1}-${r2}#${n2}`];
  return [r1, n1 === n2 ? String(n1) : `${n1}-${n2}`];
}

/**
 * The rows of one book's apparatus: one per witness of each reading (and
 * one `agrees` row per witness printed with the lemma). VERSES maps Swete's
 * own `c:v` to the verse text; LEAVES are the parsed files with their leaf;
 * COMMON (from `ownToCommon`) gives each word's place in the common
 * numbering (`data/greek/`), the same as Swete's own where it is absent.
 */
export function apparatusRows(
  book: string,
  leaves: readonly [number, ApparatusFile][],
  verses: ReadonlyMap<string, string>,
  common: ReadonlyMap<string, readonly CommonWord[]> | null = null,
  starts: ReadonlyMap<string, readonly number[]> = new Map()
): { rows: string[][]; status: Status[] } {
  const first = rowsPass(book, leaves, verses, common, starts, null);
  // (#273) An ambiguous lemma, read again between the notes on either side
  // of it: Swete prints a verse's notes in the order of its words.
  return first.status.includes("ambiguous")
    ? rowsPass(book, leaves, verses, common, starts, first.matched)
    : first;
}

/** A Roman numeral's number (`xvi` 16). */
const roman = (s: string): number =>
  [...s.toLowerCase()]
    .map((c) => ({ i: 1, v: 5, x: 10, l: 50, c: 100 })[c] ?? 0)
    .reduce((n, x, i, all) => n + (x < (all[i + 1] ?? 0) ? -x : x), 0);

/**
 * Where LEMMA of a note on REF runs into another verse, printed after its
 * dash (`και 2° — (8) στερεωμα`): the token that names the verse and the
 * verse, `c:v`; null where it does not.
 */
export function runsInto(lemma: readonly string[], ref: string): { k: number; to: string } | null {
  if (/[-,]/u.test(ref)) return null;
  const k = lemma.findIndex((t, i) => i > 0 && isGap(lemma[i - 1]) && PLACE_TOKEN.test(t));
  const m = k < 0 ? null : PLACE_TOKEN.exec(lemma[k]);
  return m ? { k, to: `${m[1] ? roman(m[1]) : ref.split(":")[0]}:${m[2]}${m[3]}` } : null;
}

/**
 * Where such a LEMMA, its verse named by token K, stands in VERSES (each
 * one's words, from the note's to the one it ends in): its beginning in the
 * first and its end in the last, an occurrence counted in its own verse.
 */
function matchAcross(
  lemma: readonly string[],
  k: number,
  verses: readonly (readonly string[])[]
): ReturnType<typeof matchLemma> {
  const last = verses.at(-1) ?? [];
  const a = matchLemma(lemma.slice(0, k - 1), verses[0] ?? []);
  const b = matchLemma(lemma.slice(k + 1), last);
  if ("fail" in a) return a;
  if ("fail" in b) return b;
  const before = verses.reduce((n, v) => n + v.length, 0) - last.length;
  return { spans: [[a.spans[0][0], before + b.spans[0][1]]] };
}

/** Where a note matched one place: its order among the book's notes, the verses read, the span. */
type Placed = { readonly seq: number; readonly within: string; readonly span: [number, number] };

/**
 * (#217) Where NOTE's lemma is not in WS but a spelling Swete prints inside
 * it is (Deut 12:3 `κατασκεψατε B* (κατασκαψ. Bᵃᵇ)]`, our κατασκάψατε;
 * an ending, Prov 17:8 `παιδια B*ℵ (-δεια BᵃᵇA)]`, our παιδεία): the
 * places of the lemma read with it, and that reading, which is our text.
 */
function spelledInLemma(
  note: Note,
  ws: readonly string[],
  times: number
): { m: { spans: [number, number][] }; r: Reading } | null {
  const greek = note.lemma.flatMap((t, i) =>
    GREEK.test(t) && !t.startsWith("(") && !OCC.test(t) ? [i] : []
  );
  for (const r of note.readings) {
    const k = r.at === undefined ? undefined : greek[r.at];
    if (k === undefined || r.op !== "" || r.words.length === 0) continue;
    const words = r.words.length === 1 ? [ending(r.words[0], note.lemma[k])] : r.words;
    const m = matchLemma(
      [...note.lemma.slice(0, k), ...words, ...note.lemma.slice(k + 1)],
      ws,
      times
    );
    if (!("fail" in m)) return { m, r };
  }
  return null;
}

/**
 * (#217) Where a `bis` or a `(2°)` printed with a reading (Lam 1:21
 * `ομοιοι εμοι] οιμμοι οιμμοι AQ (οιμοι bis Qᵃ)`) asks for more places
 * than our text has, and the lemma names none by occurrence: the places it
 * has, fewer than TIMES.
 */
function fewerPlaces(
  lemma: readonly string[],
  ws: readonly string[],
  times: number
): { spans: [number, number][] } | null {
  if (times < 2 || lemma.some((t) => OCC.test(t))) return null;
  const m = matchLemma(lemma, ws, times - 1);
  return !("fail" in m) ? m : m.fail === "unmatched" ? fewerPlaces(lemma, ws, times - 1) : null;
}

/**
 * Where LEMMA, ambiguous in WS, stands once between the places of the notes
 * before and after note SEQ on the same verses (PLACED, from a first pass):
 * the words outside them blanked, so their numbers hold. Not for a lemma
 * with an occurrence or a gap, which counts the words before it.
 */
function byOrder(
  lemma: readonly string[],
  ws: readonly string[],
  seq: number,
  within: string,
  placed: readonly Placed[]
): { spans: [number, number][] } | null {
  if (lemma.some((t) => OCC.test(t) || isGap(t) || /\.{2,}|…/u.test(t))) return null;
  const here = placed.filter((p) => p.within === within);
  const before = here.filter((p) => p.seq < seq).at(-1);
  const after = here.find((p) => p.seq > seq);
  if (before === undefined && after === undefined) return null;
  const [lo, hi] = [before?.span[0] ?? 1, after?.span[1] ?? ws.length];
  const m = matchLemma(
    lemma,
    ws.map((w, j) => (j + 1 < lo || j + 1 > hi ? "" : w))
  );
  return "fail" in m ? null : m;
}

function rowsPass(
  book: string,
  leaves: readonly [number, ApparatusFile][],
  verses: ReadonlyMap<string, string>,
  common: ReadonlyMap<string, readonly CommonWord[]> | null,
  starts: ReadonlyMap<string, readonly number[]>,
  order: readonly Placed[] | null
): { rows: string[][]; status: Status[]; matched: Placed[] } {
  const rows: string[][] = [];
  const status: Status[] = [];
  const matched: Placed[] = [];
  let seq = 0;
  const keys = [...verses.keys()];
  /**
   * The printing of REF read on LEAF, where Swete prints its number twice
   * (`ownVerses`): the last begun by that leaf; null where two begin there.
   */
  const printing = (ref: string, leaf: number): string | null => {
    const s = starts.get(ref);
    if (s === undefined) return ref;
    const k = s.filter((l) => l <= leaf).length - 1;
    if (k > 0 && s[k - 1] === s[k]) return null;
    return k <= 0 ? ref : `${ref}#${k + 1}`;
  };
  /** The verses of REF, a verse or a range (`3:91-92`, `1:29-2:3`), read on LEAF. */
  const refs = (ref: string, leaf = Infinity) => {
    if (!ref.includes("-")) return [printing(ref, leaf) ?? ref];
    const [first, to] = ref.split("-");
    const c = first.split(":")[0];
    const from = printing(first, leaf) ?? first;
    const last = printing(to.includes(":") ? to : `${c}:${to}`, leaf) ?? `${c}:${to}`;
    const [i, j] = [keys.indexOf(from), keys.indexOf(last)];
    if (i >= 0 && j >= i) return keys.slice(i, j + 1);
    const [a, b] = [parseInt(from.split(":")[1]), parseInt(last.split(":")[1])];
    return Array.from({ length: Math.max(0, b - a + 1) }, (_, k) => `${c}:${a + k}`);
  };
  /** The verses a note names together (`2:22,24`), each a place of its own. */
  const named = (ref: string) => {
    const [first, ...more] = ref.split(",");
    const c = first.split(":")[0];
    return [first, ...more.map((v) => `${c}:${v}`)];
  };
  for (const [leaf, file] of leaves) {
    for (const e of file.lines) {
      e.notes.forEach((note, i) => {
        seq++;
        const across = runsInto(note.lemma, e.ref);
        const emit = (
          ref: string,
          witness: string,
          kind: Kind,
          r: Reading | null,
          // (at a verse named by `item`: how many places there)
          item?: number,
          // (the verses to look in, where not REF: its lettered verses, or
          // those a span runs across)
          within: string = across === null ? ref : `${ref}-${across.to}`,
          // (#217) the kind and reading already set against a spelling in the
          // lemma: `lemma` for a witness of the lemma's own spelling
          settled: "" | "spelt" | "lemma" = ""
        ): void => {
          const one = within.includes("-") ? within : printing(within, leaf);
          const words =
            one === null
              ? undefined
              : within.includes("-")
                ? refs(within, leaf)
                    .map((x) => verses.get(x) ?? "")
                    .join(" ")
                : verses.get(one);
          const ws = words === undefined ? [] : words.split(" ").filter((w) => w !== "");
          const places = common
            ? refs(within, leaf).flatMap((x) => common.get(x) ?? [])
            : undefined;
          // Swete's number over lettered verses (1 Kgdms 2:10 for 10a-10b,
          // round 7): where the lemma is not in the verse itself, in them too
          const lettered =
            within === ref && /^[0-9A-Z]+:[0-9]+$/.test(ref)
              ? keys.filter((k) => k.startsWith(ref) && /^[a-z]+$/.test(k.slice(ref.length)))
              : [];
          const wider =
            lettered.length > 0
              ? `${verses.has(ref) ? ref : (lettered[0] as string)}-${(lettered.at(-1) as string).split(":")[1]}`
              : null;
          // `(bis)`, or `bis` printed without parentheses (Gen 7:12), but not
          // `bis scr` (written twice, Lev 1:13)
          // (`(bis: item 11 bis)`, but not `ras bis`, erased twice)
          // (`Λεβνα bis]`, `ουτος bis]`: unparenthesized in the lemma, josh 474, deut 396)
          // (and every multiplicative, `(quater)` ... `(septies)`, `(bis ?)`,
          // `(ter : item 29)`, round 7)
          const has = (m: string) =>
            note.lemma.includes(`(${m})`) ||
            note.lemma.some((x, i) => x === m && note.lemma[i + 1] !== "scr") ||
            note.readings.some(({ marks }) =>
              marks.some(
                (x, i) =>
                  x === `(${m})` ||
                  x === `(${m} ?)` ||
                  new RegExp(`^\\(${m} ?:`, "u").test(x) ||
                  (x === m &&
                    marks[i + 1] !== "scr" &&
                    marks[i - 1] !== "ras" &&
                    // (round 10: never one in an `item` list, Ezek 44:10
                    // `ληψονται BᵇQᵃ: item 13, 22 bis`: 22's)
                    !marks.slice(0, i).some((y) => /^(?:item|ita)$/u.test(y)))
              )
            );
          // (and places printed after readings, 1 Chr 6:7 `Αμαριαν (1°)
          // Αμαριας (2°) A`: as many as the last)
          const placed = note.readings.flatMap((x) =>
            x.marks.flatMap((m) => (/^\([0-9]+°\)$/.test(m) ? [occN(m)] : []))
          );
          const times =
            item ??
            Math.max(1, ...placed, ...Object.entries(TIMES).map(([m, n]) => (has(m) ? n : 0)));
          // `F (2°)`: this witness reads at one of the places only.
          const only = r?.marks.find((m) => /^\([0-9]+°\)$/.test(m));
          // (round 11) a witness that lacks the whole title, Ps Sol 2:1
          // `(deest tit in m)`: a remark on the title, never on the lemma's word
          const titled =
            r !== null &&
            r.words.length === 0 &&
            r.marks.includes("tit") &&
            r.marks.some((m) => /^(?:deest|desunt|om)$/u.test(m));
          const row = (printed: Status, span: [number, number] | null, as: Kind = kind): void => {
            // (#219: a word only the edition prints, `withDaggers`, is no word of ours)
            if (span?.some((n) => ws[n - 1]?.startsWith("†"))) return row("unmatched", null, as);
            // (a note whose witness Swete leaves unstated: one row, no witness)
            // (a siglum Swete misprinted, `# misprint`: no witness's reading)
            const st = misprinted(file, e.ref, witness)
              ? "misprint"
              : (note.unattributed || r?.unattributed) && printed === "ok"
                ? "unattributed"
                : printed;
            const [cref, cwords] = span === null ? ["", ""] : commonPlace(ref, span, places);
            const matched =
              span === null ? [] : ws.slice(span[0] - 1, span[1]).filter((w) => !w.startsWith("†"));
            // (a reading of our own words where the lemma abbreviates them,
            // num 21:19 `Μανθ.` and F¹ ᵐᵍ's Μανθαναειν, agrees)
            // (never a witness of a lemma our text spells otherwise, #217:
            // 2 Esd 8:3 `Σᾱ||ναχια B*ᵛⁱᵈ`, its bar a letter more than our Σαναχιὰ)
            const ours =
              as === "substitution" &&
              settled !== "lemma" &&
              r !== null &&
              r.words.length === matched.length &&
              r.words.every((w, j) => bare(w) !== "" && bare(w) === bare(matched[j]));
            // (round 8) a reading printed with accents or breathings is
            // compared with them: `{οὐ} οὗ Bᵇ` is not our οὐ
            const marked =
              r !== null &&
              (as === "agrees" || as === "substitution") &&
              r.words.some(accented) &&
              r.words.length === matched.length;
            // (round 8) the whole of a gapped span had again (1 Chr 11:18 `και
            // διερρηξαν...πυλη om ℵ* (hab ϗ διερρηξαν οι γ ... πυλη ℵᵃ ᵐᵍ ˢᵘᵖ)`):
            // read against the span, not the lemma's printed words
            const whole =
              as === "addition" &&
              r !== null &&
              r.op === "" &&
              note.lemma.some(isGap) &&
              span !== null;
            const k = whole
              ? r.words.length === matched.length &&
                r.words.every((w, j) => sameWord(w, matched[j]))
                ? "agrees"
                : "substitution"
              : marked
                ? r.words.every((w, j) =>
                    accented(w) ? accents(w) === accents(matched[j]) : sameWord(w, matched[j])
                  )
                  ? "agrees"
                  : "substitution"
                : ours
                  ? "agrees"
                  : as === "addition" &&
                      span !== null &&
                      r !== null &&
                      ourNeighbors(r, matched, ws, span)
                    ? "agrees"
                    : as === "punctuation" &&
                        span !== null &&
                        samePoints(
                          // (where our word has a comma or a point, `ἁμαρτίας,`, the
                          // witness's point is not counted against it)
                          (r?.words ?? []).map((w, j) =>
                            fullStop(w, matched[j] ?? "")
                              ? w.slice(0, -1) + (/[,.·]$/u.test(matched[j]) ? "" : "·")
                              : w
                          ),
                          matched
                        )
                      ? "agrees"
                      : as;
            rows.push([
              book,
              ref,
              String(leaf),
              String(e.line),
              String(i + 1),
              // (a remark on the whole title has no lemma of its own, round 11)
              titled ? "" : note.ours ? "{" + note.lemma.join(" ") + "}" : note.lemma.join(" "),
              cref,
              cwords,
              matched.join(" "),
              witness,
              k,
              r?.op ?? "",
              r?.words.join(" ") ?? "",
              // (round 8) our words with a stroke inside one, the
              // manuscript's line or word division (`προσ|αγαγετε B*
              // προσα|γαγετε Bᵇ`): agrees, the division a mark
              [
                ...(r?.marks ?? []),
                ...(k === "agrees" && r?.words.some((w) => /\p{L}\|\p{L}/u.test(w))
                  ? ["division"]
                  : []),
              ].join(" "),
              st,
            ]);
            status.push(st);
          };
          if (ref === "inscr" || ref === "subscr" || titled) return row("title", null);
          // (two printings of the number begun on this leaf: not settled)
          if (one === null) return row("ambiguous", null);
          if ((words === undefined || ws.length === 0) && wider !== null)
            return emit(ref, witness, kind, r, item, wider);
          if (words === undefined || ws.length === 0)
            return note.lemma.length > 0 || r === null
              ? row("no-verse", null)
              : row(
                  "verse",
                  null,
                  r.op === "om" && r.words.length === 0
                    ? "agrees"
                    : r.op === "" && r.words.length > 0 && kind !== "remark"
                      ? "addition"
                      : kind
                );
          // (round 7) a note on whole verses our text has: in another order
          // (`7:7-10 hunc ord sequitur A: 8, 9, 7, 10`, `7:38-50 anteponit
          // A`), or left out (`6:2-5 om A`, `om B* (hab Bᵃᵇ ᵐᵍ ⁱⁿᶠ)`)
          const first = note.readings[0];
          const wholeOm = first !== undefined && first.op === "om" && first.words.length === 0;
          if (note.lemma.length === 0)
            return row(
              (r !== null &&
                r.marks.some(
                  (m) =>
                    /^(?:vv?|transp|ord|anteponit|postponit|Stich|dist)$/u.test(m) ||
                    LACUNA.test(m) ||
                    // (a verse put elsewhere, Odes 10:55 `ante 54 pos T`)
                    (m === "pos" && r.words.length === 0)
                )) ||
                wholeOm
                ? "verse"
                : "no-lemma",
              null
            );
          const exact =
            across === null
              ? matchLemma(note.lemma, ws, times)
              : matchAcross(
                  note.lemma,
                  across.k,
                  refs(within, leaf).map((x) =>
                    (verses.get(x) ?? "").split(" ").filter((w) => w !== "")
                  )
                );
          // At a verse named by `item`, a word whose ending changes there
          // (4 Kgdms 1:8 `{Θεσβείτην}`, Θεσβείτης at 1:3; a name spelled
          // otherwise): its stem, as an abbreviation (`Θεσβειτ.`).
          const stem = (t: string) =>
            GREEK.test(t) && !t.endsWith(".") && bare(t).length > 4
              ? `${Array.from(bare(t)).slice(0, -2).join("")}.`
              : t;
          // (#217) and there the lemma without its occurrence, which counts
          // in the note's own verse (Ezek 10:2 `{χερουβείν 2°} ... item 3, 5`)
          const loose =
            item !== undefined && "fail" in exact
              ? [note.lemma.map(stem), note.lemma.filter((t) => !OCC.test(t))]
                  .map((l) => matchLemma(l, ws, times))
                  .find((x) => !("fail" in x))
              : undefined;
          const missed = loose ?? exact;
          const spelt =
            "fail" in missed && missed.fail === "unmatched"
              ? spelledInLemma(note, ws, times)
              : null;
          // Against a spelling in the lemma that is our text, that reading
          // agrees, and a witness of the lemma's own spelling differs.
          if (spelt !== null && !settled) {
            const as = r === spelt.r ? "agrees" : kind === "agrees" ? "substitution" : kind;
            const read: Reading = r ?? {
              op: "",
              words: lemmaWords(note.lemma),
              witnesses: [witness],
              marks: [],
            };
            return emit(ref, witness, as, read, item, within, r === null ? "lemma" : "spelt");
          }
          const found =
            spelt?.m ??
            ("fail" in missed && missed.fail === "unmatched" && item === undefined
              ? fewerPlaces(note.lemma, ws, times)
              : null) ??
            missed;
          const ordered =
            "fail" in found && found.fail === "ambiguous" && order !== null && times === 1
              ? byOrder(note.lemma, ws, seq, within, order)
              : null;
          const m = ordered ?? found;
          if ("fail" in m && wider !== null)
            return emit(ref, witness, kind, r, item, wider, settled);
          if ("fail" in m) return row(m.fail, null);
          const spans =
            only !== undefined && m.spans.length > 1
              ? m.spans.slice(Number(only.slice(1, -2)) - 1, Number(only.slice(1, -2)))
              : m.spans;
          if (spans.length === 1 && item === undefined)
            matched.push({ seq, within, span: spans[0] });
          for (const span of spans) {
            // A reading inside the lemma stands for its own word of the span
            // (ponytail: only where the lemma has no gap; with one, the whole span).
            const gapless = !note.lemma.some(
              (t) => isGap(t) || /^(?:\.{2,}|…)\p{L}|\p{L}(?:\.{3,}|…)$/u.test(t)
            );
            // (on the lemma's last word, after a gap too: josh 4:10-11
            // `Εσωθ ...Ταβληθει (Ταβληθλει Bᵃᵇ ᵛⁱᵈ [λ superscr])]`)
            const lastAt = r?.at !== undefined && r.at === lemma.length - 1;
            row(
              "ok",
              r?.at !== undefined && gapless
                ? inner(span, r.at, r.words.length)
                : lastAt && r !== null
                  ? [Math.max(span[0], span[1] - Math.max(1, r.words.length) + 1), span[1]]
                  : span
            );
          }
        };
        const lemma = lemmaWords(note.lemma);
        const places = named(e.ref);
        for (const ref of places) for (const w of note.lemmaWitnesses) emit(ref, w, "agrees", null);
        for (const r of note.readings) {
          const part =
            r.at === undefined ? null : inner([0, lemma.length - 1], r.at, r.words.length);
          const kind = kindOf(part === null ? lemma : lemma.slice(part[0], part[1] + 1), r);
          const all: [string, number | undefined][] = [
            ...places.map((p): [string, undefined] => [p, undefined]),
            ...itemRefs(e.ref, r),
          ];
          for (const [ref, item] of all) {
            for (const w of note.unattributed || r.unattributed ? [""] : r.witnesses)
              emit(ref, w, kind, r, item);
          }
        }
      });
    }
  }
  return { rows, status, matched };
}

// ---- OCR quality -------------------------------------------------------------

/** The characters an edit-distance comparison counts: no spaces, digits, refs or supplied lemmas. */
export function comparable(s: string, isFile: boolean): string[] {
  const t = s
    .normalize("NFC")
    .split("\n")
    .filter((l) => !l.startsWith("#"))
    .map((l) => (isFile ? l.replace(/^\S+ /, "").replace(/\{[^}]*\}\s*/g, "") : l))
    .join("");
  return Array.from(t.replace(/[\s0-9:-]/g, ""));
}

/** Levenshtein distance between two arrays of characters. */
export function editDistance(a: readonly string[], b: readonly string[]): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++)
      row.push(
        Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      );
    prev = row;
  }
  return prev[b.length];
}

// ---- OCR cleanup ---------------------------------------------------------------

/** Greek capitals Tesseract reads for Latin sigla, and the Latin they stand for. */
const LOOKALIKE: Readonly<Record<string, string>> = {
  Α: "A",
  Β: "B",
  Ε: "E",
  Ζ: "Z",
  Η: "H",
  Ι: "I",
  Κ: "K",
  Μ: "M",
  Ν: "N",
  Ο: "O",
  Ρ: "P",
  Τ: "T",
  Υ: "Y",
  Χ: "X",
};
const CAPS = /^[A-ZℵΑ-Ω]+$/u;

/**
 * Tesseract's misreadings of Swete's Latin apparatus words, by token (after
 * the accents are stripped), found on the Ruth pilot (#218). Kept small and
 * exact: a wrong guess here costs the transcriber more than none.
 */
const TOKENS: Readonly<Record<string, string>> = {
  // om
  οιη: "om",
  οη: "om",
  οπι: "om",
  οπλ: "om",
  οηλ: "om",
  οια: "om",
  οιαη: "om",
  οιχ: "om",
  ΟΙ: "om",
  // (wave 1, Exodus-Joshua)
  οπη: "om",
  οηι: "om",
  οτχ: "om",
  οιχα: "om",
  οιιη: "om",
  ουΙ: "om",
  οαι: "om",
  οτη: "om",
  ουι: "om",
  οηχ: "om",
  Οιη: "om",
  ΟΠ: "om",
  // (wave 2)
  ογη: "om",
  ομη: "om",
  οιχη: "om",
  οπ: "om",
  ρΥ: "pr",
  ΗΓ: "pr",
  // (wave 4)
  οχχ: "om",
  οχη: "om",
  ουη: "om",
  ουλ: "om",
  ουιη: "om",
  ΟΙη: "om",
  "(51ς.)": "(sic)",
  "(51:.)": "(sic)",
  "(515)": "(sic)",
  "(519)": "(sic)",
  // in, sup, ras, (sic), (bis), (hab
  ιη: "in",
  "1η": "in",
  "510": "sup",
  "5ΕΡ": "sup",
  "50Ρ": "sup",
  "5800": "sup",
  ταϑ: "ras",
  Ταϑ: "ras",
  τα5: "ras",
  ταβ: "ras",
  "(510)": "(sic)",
  "(51ς)": "(sic)",
  "(516)": "(sic)",
  "(015)": "(bis)",
  // (wave 5) om, ras, post, ϗ
  "ΟΠ]": "om",
  "ΟΙ]": "om",
  οηΙ: "om",
  ΟηΙ: "om",
  οΠΙ: "om",
  "οη]": "om",
  οΟη: "om",
  OIH: "om",
  τα8: "ras",
  Ροβι: "post",
  "ς:": "ϗ",
  "(μα": "(hab",
  "(ΠΔ]": "(hab",
  "(Π4Α": "(hab",
  "(ΠαΟ": "(hab",
  "[510]": "[sic]",
  "[51ς]": "[sic]",
  // Ι̅σ̅λ̅ (Ἰσραήλ), its bars lost (wave 2)
  Ισλ: "Ι̅σ̅λ̅",
  // (wave 3)
  ουο: "ου",
  Αι: "A*",
  ΒΙΑ: "B*A",
  Αϑ: "Aᵃ",
  κε: "κ̅ε̅",
  οθς: "ο θ̅ς̅",
  οκς: "ο κ̅ς̅",
  Τσλ: "Ι̅σ̅λ̅",
  // nomina sacra, their bars lost
  κς: "κ̅ς̅",
  Κς: "κ̅ς̅",
  κξ: "κ̅ς̅",
  ΚΞ: "κ̅ς̅",
  κυ: "κ̅υ̅",
  κν: "κ̅ν̅",
  κω: "κ̅ω̅",
  θς: "θ̅ς̅",
  θυ: "θ̅υ̅",
  θν: "θ̅ν̅",
  θω: "θ̅ω̅",
  // pr
  ΡΥ: "pr",
  ΡΓ: "pr",
  ΡΟΥ: "pr",
  ΤΥ: "pr",
  ΟΓ: "pr",
  // the separator
  "[": "|",
  "|,": "|",
  "|.": "|",
  "|Ι": "|",
  Ι: "|",
  "]": "|",
  "||": "|",
  "|[": "|",
  "[|": "|",
  "[||": "|",
  "!": "|",
  // +
  "-": "+",
  "--": "+",
  "-ι": "+",
};

/**
 * E or F (vol. I) as Tesseract reads it before a stroke or a verse number
 * (wave 5): `Και`, `"α`, `Ια`, `Τα`, `Εξ`, `EK`, `HE` ...
 */
const EF_READ = /^(?:Ει|Και|"αι?|Ια|Ιω|Τ[αιηυ]|αι|Εξ|E[ΣK]|Ε[ΣΚα]|Εαι|T|HE|ΗΕ|ΕΠ[.,])$/u;

/** Roman chapter numerals, as Tesseract gives them (Ι for I). */
const ROMAN = /^[ΙIVXΧ]+$/u;

/**
 * The OCR of an apparatus band made ready to correct: the accents and
 * breathings Tesseract adds to Swete's unaccented apparatus stripped, Greek
 * look-alike capitals in a siglum mapped to Latin (Α → A), the common
 * misreadings of `om`, `pr`, `+`, `|`, `1°` and `(item N)` fixed, words
 * hyphenated at a line end joined, and the margin siglum (the manuscript
 * Swete prints beside the first line, outside the notes) dropped; ALEPH
 * (volumes II and III, which cite ℵ) maps its misreadings. Returns
 * the text and what it dropped, for the transcriber to check.
 */
export function normalizeOcr(
  raw: string,
  opts: {
    aleph?: boolean;
    alephI?: boolean;
    /** Δ is a siglum of the book's own (Daniel's Bodleian fragment): never A. */
    keepDelta?: boolean;
    ef?: "E" | "F" | null;
    italicD?: boolean;
  } = {}
): { text: string; dropped: string[] } {
  const ef = opts.ef ?? null;
  const dropped: string[] = [];
  const pre = raw
    .normalize("NFC")
    .replace(/(\p{L})-\n(\S+) ?/gu, "$1$2\n")
    // Before the accents go: `Ἔ`/`Ἐ` is `+`, `ἃ` is A, `Β᾽` is B*.
    .replace(/(?<!\S)-?[ἜἘ](?!\S)/gu, "+")
    .replace(/(?<!\S)[ἃἅ](?!\S)/gu, "A")
    // (wave 3) om read with an accent no article bears in Swete's notes:
    // οἵ, οὶ, οὔ, ΟἹ; `Ἐκαι` is + και
    .replace(/(?<!\S)(?:ο[ἵὶὔ]|Ο[ἹἿ])(?!\S)/gu, "om")
    .replace(/(?<!\S)[ἜἘ](?=και(?!\S))/gu, "+ ")
    // Genesis: Swete's italic 𝐷 read as ἢ, 7), 2)
    // (round 7: roman D and italic 𝐷 are read alike; the cleanup leaves a
    // marker the parser refuses, `⟨D/𝐷⟩`, so each is read on the image)
    .replace(opts.italicD ? /(?<!\S)(?:ἢ|[27]\))(?!\S)/gu : /$^/u, DD)
    // Daniel (leaves 522, 524): ※ read as ΑΧ', Syr as ϑγυ7η, ογυ1, ϑυγιβ, Θγγε.
    .replace(/(?<!\S)[“"]?Α?Χ['᾽’](?!\S)/gu, "※")
    .replace(/(?<!\S)(?:ϑγ|ϑυγ|ογ[γυ]|Θγγ)\S*/gu, "Syr")
    .replace(/(?<=(?<!\S)[ΑΒA-Z])[᾽'΄’"ʼ](?!\S)/gu, "*");
  const stripped = Array.from(pre.normalize("NFD"))
    .filter((c) => !/[̀-̃̆-ͯ᾽᾿῾΄´`’ʼ]/u.test(c))
    .join("")
    .normalize("NFC");
  const fixed = stripped
    // (wave 5) final ς read as 9, 5 or Ξ before a lemma's ] (ποιησηΞ], υιος9]);
    // 2°] as 297, 1° as τ9, 1° as 10 before ]; sup as 800, 810, ΞAP before ras;
    // superscr spaced (`Ξ ρουβου`, `Ξυ ρευξου`)
    .replace(/(?<=[α-ω])ς?[95Ξ](?=\])/gu, "ς")
    .replace(/(?<!\S)([123])97(?!\S)/gu, "$1°]")
    .replace(/(?<!\S)1?τ9(?=[\])])/gu, "1°")
    .replace(/(?<!\S)(?:8[01]0|Ξ[AΑ][PΡ])(?=\s+ras(?!\S))/gu, "sup")
    .replace(/(?<=^|\s|\()[Ξ5Σ]υ? [ρΡ][^\s()]{2,5}(?:ου|οσ)(?=[\s)\]]|$)/gmu, "superscr")
    .replace(/\][-7]+(?!\S)/gu, "] +")
    .replace(/\]\)/gu, "]")
    .replace(/(?<=\S)\}(?=\s|$)/gu, "]")
    .replace(/\(\[*[^\s()]{2,6}\s+([0-9]{1,2})[)}\]]/gu, "(item $1)")
    .replace(/(?<!\S)([123])(?:9[057]?|7|ο|5|0)(?=[\])])/gu, "$1°")
    .replace(/\(([123])(?:9|7)\)/gu, "($1°)")
    .replace(/(?<!\S)5\S{0,3}\s+[ΓγτΤ]{1,2}α{1,2}[5βϑ8](?!\S)/gu, "sup ras")
    .replace(/(?<!\S)(?:ιη|1η|in) (?:τηρ|την|τη|ηηρ)(?!\S)/gu, "in mg")
    .replace(/(?<=in mg )(?:ει|οι)(?!\S)/gu, "et")
    .replace(/(?<!\S)56\S\s+τ\S{1,3}(?!\S)/gu, "seq ras")
    // (wave 4) `+` read as -Ε or Ε glued to the word after it: `φυλης]-Ε`,
    // `-Εκς`, `Εσυ`, `Εαπο` (only before a word no name begins with)
    .replace(/\]-[ΕE](?=\s|$)/gmu, "] +")
    .replace(/(?<=^|\s|\])-[ΕE](?=\p{Ll})/gmu, " + ")
    .replace(
      /(?<=^|\s|\])Ε(?=(?:συ|σου|σοι|οι|ο|απο|αυτου|αυτω|αυτον|αυτοις|αυτων|μου|ημων|υμων|ημιν|υμιν|τω|του|τον|την|της|τοις|των|υδατι)(?:\s|$))/gmu,
      "+ "
    )
    // Ι read as Τ at the start of names (Τησους, Τωσηφ, Τακωβ)
    .replace(
      /(?<!\S)Τ(?=(?:ησου|ωσηφ|ακωβ|ουδα|σραηλ|ορδαν|ερουσαλ|σαακ|ερειχω|εριχω)\p{L}*)/gu,
      "Ι"
    )
    // adscr (exod 20) as δαϑογ, δαβογ, δαϑβου, Δαϑου, δαβοσ.
    .replace(/(?<!\S)[δΔ]α[ϑβξ]{1,2}[οσ][υΥγισ]?(\.?)(?!\S)/gu, "adscr$1")
    .replace(/([A-ZΑ-Ωℵ])[[|]([A-ZΑ-Ωℵ])/gu, "$1 | $2")
    // B's correctors ᵃᵇ read as capitals: ΒΑΡΑ, Β8Ρ, ΒΡ (Bᵃᵇ, then A).
    // (wave 5: ΒαΡ, ΒΑ0, Β80)
    .replace(/(?<!\S)Β(?:[ΑΔ8α][ΡΟ0]|80)(?=[ΑA]?(?:\s|$|\)))/gmu, "Bᵃᵇ")
    // ΒΡ with no Α is Bᵇ far more often than Bᵃᵇ (32 to 10 on waves 1-3)
    .replace(/(?<!\S)[ΒB][ΡP](?=[ΑA]?(?:\s|$|\)))/gmu, "Bᵇ")
    .replace(/(?<=Bᵃ?ᵇ)Α(?=\s|$|\))/gmu, "A")
    .replace(/\(\S{1,2} [ΡρP]ε[Υγ]βου\)/gu, "(superscr)")
    // A doubled vowel from an accent read as a letter (θυγατηηρ, αυυτον).
    .replace(/ηη/gu, "η")
    .replace(/υυ/gu, "υ")
    .replace(/ωω/gu, "ω")
    .replace(/ιι/gu, "ι")
    // υι- read as νι- (νιος, νιων), η- lost before μ- (μων, μιν)
    .replace(/(?<!\S)νι(?=(?:ος|ου|ω|ον|οι|ων|οις|ους)(?:[\])|.]|$|\s))/gmu, "υι")
    .replace(/(?<!\S)μ(?=(?:ων|ιν|ας)(?:[\])|.]|$|\s))/gmu, "ημ")
    .replace(/αα(?=[\])|.,]|$|\s)/gmu, "α");
  const lines = fixed.split("\n").map((line) =>
    line
      .split(/\s+/)
      .filter((t) => t !== "")
      .flatMap((t, k, ts): string[] => {
        const next = () => ts[k + 1] ?? "";
        const prev = ts[k - 1] ?? "";
        // (wave 5) om read as οι, ου, ουχ at a note's start, the note with no ]
        if (/^(?:[οΟ]ι|ουχ?)$/u.test(t) && (k === 0 || prev === "|" || /^[0-9]+\.?$/.test(prev))) {
          const end = ts.findIndex((x, j) => j > k && (x === "|" || /^[0-9]+\.?$/.test(x)));
          if (
            GREEK.test(next()) &&
            !ts.slice(k + 1, end < 0 ? undefined : end).some((x) => x.includes("]"))
          )
            return ["om"];
        }
        // pr read as ρ, ργ, Ργ, ρχ after a lemma's ]
        if (/^(?:ρ|[ρΡ]γ|ρχ)$/u.test(t) && prev.endsWith("]")) return ["pr"];
        // + glued to the word after a lemma's ] (`Εεν`, `Ετι`, `ΕΕκαι`, `ΕΤΙακωβ`),
        // where the lemma does not begin with Ε (`Εφρων] Εφρωμ` is a spelling)
        const plus = /^Ε(Ε|Τ(?=Ι))?((?:Ι)?[α-ω].*)$/u.exec(t);
        if (plus && prev.endsWith("]") && (plus[1] === "Ε" || !/^[ΕE]/u.test(prev)))
          return ["+", plus[2]];
        // E or F before a stroke or a verse number, read as a word (vol. I)
        const ends = k === ts.length - 1 || next() === "|" || /^[0-9]+\.?$/.test(next());
        if (ef !== null && ends && GREEK.test(prev) && EF_READ.test(t)) return [ef];
        if (ef !== null && /^(?:EΞ|EΦ|ΕΒ\]|Ε\|[:.]?|ΕΠ\.)$/u.test(t) && GREEK.test(prev))
          return next() === "|" ? [ef] : [ef, "|"];
        if (ef !== null && /^ΕΠ[“"]$/u.test(t)) return [`${ef}*`];
        // Genesis: 𝐷ˢⁱˡ read as 7)5}, 751], 7518; 𝐷 as 7)", 79]; 𝐷E as 2Ε
        if (opts.italicD && /^[27][)}\]]*5\S*$/u.test(t) && (/\D/u.test(t) || t.length >= 4))
          return [`${DD}ˢⁱˡ`];
        if (opts.italicD && /^(?:[27][)\]"}]+|79\])$/u.test(t)) return [DD];
        if (opts.italicD && t === "2Ε") return [`${DD}E`];
        if (t in TOKENS) return [TOKENS[t]];
        if (t.startsWith("(") && t.slice(1) in TOKENS) return ["(" + TOKENS[t.slice(1)]];
        // ℵ (volumes II and III, where the leaf collates it) is read as δ,
        // ℵᶜ·ᵃ as δες, δεο, δοα (Ps leaf 240); but a δ before a word is a
        // bold verse number 5 (1 Chr 3:5 `δ Σαμα`), and δ0-δ9 are 50-59.
        // (round 7: where ℵ is not collated, δ and Δ are never ℵ: 5, or A)
        const sigSlot = !/^[\p{Script=Greek}{]/u.test(next());
        if (opts.aleph && t === "δ") return [sigSlot ? "ℵ" : "5"];
        if (opts.aleph && /^δ[0-9]$/u.test(t)) return [`5${t.slice(1)}`];
        if (opts.aleph && t === "Δ" && sigSlot && GREEK.test(prev)) return ["ℵ"];
        if (opts.aleph === false && !opts.keepDelta && t === "Δ" && sigSlot && GREEK.test(prev))
          return ["A"];
        if (opts.aleph && /^δ(?:ες|εο|οα)\S{0,2}$/u.test(t)) return ["ℵᶜ·ᵃ"];
        // Vol. I where ℵ is collated (Num 5:26-7:20): ℵ as δ, Ν, Δ, Ξ, δα;
        // ℵᶜ·ᵃ as δας.8, ωδ.
        if (opts.alephI && /^(?:Ν|Δ|Ξ|δα)$/u.test(t)) return ["ℵ"];
        if (opts.alephI && /^(?:δας\.?8?|ωδ[.:])\)$/u.test(t)) return ["ℵᶜ·ᵃ)"];
        // hab, (sic), superscr and ᵐᵍ as Tesseract reads them (wave 2)
        if (/^\([Πημ][4Δα6]{0,2}[}\]]?[0ΟΑ]?\)?$/u.test(t)) return ["(hab"];
        const sup =
          /^(\(?)(?=\S*[ρΡ])(?=[5:ΞϑΒΘ]|\S*[0-9A-ZΑ-Ω])[^\s()]{2,9}[βΒξ][οΟ][υΥσςχΓ]{1,2}(\)?)$/u.exec(
            t
          );
        if (sup) return [`${sup[1]}superscr${sup[2]}`];
        // bis as Ο]5, ΟΙ5, Ο15 (wave 3)
        const bis = /^(\(?)Ο[Ι1\]]5[3}]*(\)?)(\]?)$/u.exec(t);
        if (bis) return [`${bis[1]}bis${bis[2]}${bis[3]}`];
        // Genesis: roman D read as 1), O
        if (opts.italicD && (t === "1)" || t === "O" || t === "Ο")) return [DD];
        const mg = /^π[ι|][ρβξε6]ε?([)\]]?)$/u.exec(t);
        if (mg) return [`ᵐᵍ${mg[1]}`];
        // (wave 4) `(π|ρ)`, `π|5`, `π|6`, `πιρ'`; a siglum glued to it, `ΒΑΡπιρ`, `Βαπιρ`
        if (/^\(π[ι|][ρ56]\)$/u.test(t)) return ["⁽ᵐᵍ⁾"];
        const mg2 = /^π[ι|][ρ56]'?([)\]]?)$/u.exec(t);
        if (mg2) return [`ᵐᵍ${mg2[1]}`];
        const sigMg = /^(Β(?:ΑΡ|Βαυ|αυ|α|ϑ|δ)|Α)π[ι|][ρβξε6]$/u.exec(t);
        if (sigMg) {
          const head = { ΒΑΡ: "Bᵃᵇ", Βαυ: "Bᵃᵇ", Βα: "Bᵃ", Βϑ: "Bᵃ", Βδ: "Bᵃ", Α: "A" }[sigMg[1]];
          if (head !== undefined) return [head, "ᵐᵍ"];
        }
        // ϛ′ and the other numbers after adscr: `5“`, `ι'`, `β`
        if (ts[k - 1] === "adscr" || ts[k - 1] === "adscr.") {
          const n = /^([α-ωϛ5])[“"'’′]?$/u.exec(t);
          if (n) return [`${n[1] === "5" ? "ϛ" : n[1]}′`];
        }
        if (/^\[\p{L}/u.test(t)) return ["|", t.slice(1)];
        if (ROMAN.test(t) && t.length > 1) return [t.replaceAll("Ι", "I").replaceAll("Χ", "X")];
        // (round 7) chapter numerals: V read as N, IV as IN, before a verse number
        if (
          /^[ΙI]?[NΝ]$/u.test(t) &&
          /^[0-9]{1,3}$/.test(next()) &&
          (k === 0 || prev === "|" || /^[A-Zℵ]/u.test(prev))
        )
          return [t.length === 2 ? "IV" : "V"];
        if (opts.aleph !== true) {
          // Vol. I's bold verse numbers 5 and 6 read as δ, θ (ℵ, where it is
          // collated, when no word follows)
          if (t === "δ") return [opts.alephI && !/^\p{Script=Greek}/u.test(next()) ? "ℵ" : "5"];
          if (t === "θ") return ["6"];
          // (wave 4) and glued to a figure: δ1, δ2 (51, 52)
          if (/^δ[0-9]$/u.test(t)) return [`5${t.slice(1)}`];
        }
        const sig = ef === null ? null : siglumCluster(t, ef);
        if (sig !== null) return sig;
        // A siglum cluster, perhaps with a `|` (or `Ι`) run on: ΑΙ, ΒΑ, Α|.
        const m = /^(.+?)([|Ι!]?)$/u.exec(t) as RegExpExecArray;
        const body = m[1].replace(/[*?]+$/u, "");
        if (!CAPS.test(body) || !/[ΑΒΕΖΗΚΜΝΟΡΤΥΧ]/u.test(body) || body.length > 4) return [t];
        const latin = Array.from(m[1], (c) => LOOKALIKE[c] ?? c).join("");
        return m[2] === "" ? [latin] : [latin, "|"];
      })
  );
  // (wave 4) A at a line's end read as Δ (not where ℵ is collated)
  if (opts.alephI !== true && opts.aleph !== true)
    lines.forEach((l) => {
      if (l.at(-1) === "Δ") l[l.length - 1] = "A";
    });
  // A lemma's `]` read as `)` where no parenthesis is open (wave 4, `ρηματα)`)
  let depth = 0;
  lines.forEach((l) =>
    l.forEach((t, k) => {
      const opened = (t.match(/\(/gu) ?? []).length;
      const closed = (t.match(/\)/gu) ?? []).length;
      if (depth === 0 && opened === 0 && closed === 1 && /^\p{Script=Greek}+\)$/u.test(t))
        l[k] = t.slice(0, -1) + "]";
      else depth = Math.max(0, depth + opened - closed);
    })
  );
  // `+` (Ἐ) where no words follow it is E or F (vol. I)
  if (ef !== null)
    lines.forEach((l, i) =>
      l.forEach((t, k) => {
        const next = l[k + 1] ?? lines[i + 1]?.[0];
        if (t === "+" && (next === undefined || next === "|" || /^[0-9]/.test(next))) l[k] = ef;
      })
    );
  // `και 29 AF`: an occurrence, between a word and its witnesses (`25`
  // for 2°, `45` for 4°, only before a siglum or `]`)
  lines.forEach((l) =>
    l.forEach((t, k) => {
      const m = /^([123])[9ο7]$/u.exec(t);
      if (m && GREEK.test(l[k - 1] ?? "") && !GREEK.test(l[k + 1] ?? "α")) l[k] = `${m[1]}°`;
      const n = /^([1-4])5(\]?)$/u.exec(t);
      if (n && GREEK.test(l[k - 1] ?? "") && (n[2] || /^[A-Z𝐴-𝑍ℵ]/u.test(l[k + 1] ?? "")))
        l[k] = `${n[1]}°${n[2]}`;
    })
  );
  // A second `]` in a note is its separator read against the sigla:
  // `... AF]` after the lemma's `]` is `AF |` (wave 3).
  lines.forEach((l) => {
    let closed = false;
    l.forEach((t, k) => {
      if (t === "|" || /^[0-9]+$/.test(t)) closed = false;
      else if (t.endsWith("]")) {
        const sig = /^((?:[A-Z𝐴-𝑍ℵ][*?¹²]?)+)\]$/u.exec(t);
        if (closed && sig) {
          l.splice(k, 1, sig[1], "|");
          closed = false;
        } else closed = true;
      }
    });
  });
  fixVerseNumbers(lines);
  // The margin siglum: alone before the first verse number (left, even
  // pages), or after the last note of the first line (right, odd pages).
  const first = lines.findIndex((l) => l.length > 0);
  if (first >= 0) {
    const l = lines[first];
    const lone = (t: string | undefined) =>
      t !== undefined && /^(?:[A-Zℵ]{1,3}|[^\s0-9]{1,2})$/u.test(t) && !/^[|+]$/.test(t);
    // (a chapter numeral before its first verse, `IX 1`, is not one)
    if (
      l.length > 1 &&
      lone(l[0]) &&
      !/^(?:[IVX]{2,}|[IXV])$/.test(l[0]) &&
      /^(?:[0-9]+\.?|[IVX]+)$/.test(l[1])
    ) {
      dropped.push(`the margin siglum ${l[0]} before the first note`);
      l.shift();
    }
    // (round 7: or read with a stroke, `... A A |`, `... ] AF |`)
    const m = l.length;
    if (
      m > 2 &&
      l[m - 1] === "|" &&
      /^[A-Zℵ]{1,3}$/.test(l[m - 2]) &&
      (l[m - 3] === "|" || /\]$/.test(l[m - 3]) || /^[A-Zℵ][A-Zℵ*?¹²]{0,3}$/u.test(l[m - 3]))
    ) {
      dropped.push(`the margin siglum ${l[m - 2]} after the first line's last note`);
      l.splice(m - 2, 2);
    }
    const n = l.length;
    if (n > 1 && /^[A-Zℵ]{1,3}$/.test(l[n - 1]) && (l[n - 2] === "|" || /\]$/.test(l[n - 2]))) {
      dropped.push(`the margin siglum ${l[n - 1]} after the first line's last note`);
      l.pop();
    }
  }
  return { text: lines.map((l) => l.join(" ")).join("\n"), dropped };
}

/**
 * A siglum cluster as Tesseract reads vol. I's sigla, where the leaf
 * collates EF (E in Genesis, F in Exodus to Joshua, never both): B's
 * correctors (`ΒΑΡ`, `ΒΒΡ`, `Β8Ο` Bᵃᵇ, `ΒΑΤΡ` Bᵃ?ᵇ, `Β8`, `ΒΔ`, `Βα` Bᵃ), B*
 * (`Βη`, `ΒΒ"`), A* (`Αυ`), Aᵃ? (`Αδ`, `Α8`), and E or F as `Ε'`, `Ει`, `ΕΠ`,
 * `K`, `Κι` (and AF as `AE`, `AK`, `ΔΕ`). Null when T is not one.
 */
function siglumCluster(t: string, ef: "E" | "F"): string[] | null {
  const m = /^(\(?)(.+?)([*?]?)([)\]]?)(\|?)$/u.exec(t);
  const body = m === null ? null : clusterBody(m[2], ef);
  if (m === null || body === null) return null;
  const out = m[1] + body + m[3] + m[4];
  return m[5] ? [out, "|"] : [out];
}

function clusterBody(body: string, ef: "E" | "F"): string | null {
  if (/^(?:[ΕE](?:'|ι|Ι|Π|Γ|Σ|\|){0,2}|[ΚK](?:ι|Ε|E)?)$/u.test(body))
    return /^[ΚK]/u.test(body) && ef !== "F" ? null : ef;
  if (/^[ΕE](?:[υπ]|")$/u.test(body)) return `${ef}*`;
  const b =
    /^[ΒB](?:([ΑA]Τ[ΡP])|([ΑAΕE][ΡP]|[ΒB][ΡP]|8[ΡPΟO]|Δ[ΡP]|[ΘΡP][ΡP]|[ΕE][ΟO])|([ΡP])|(8|Δ|α)|(η|ΒΒ?"|"))?(.*)$/u.exec(
      body
    );
  const a = b === null ? /^([ΑAΔ])(υ|δ'?|8)?(.*)$/u.exec(body) : null;
  if (b === null && (a === null || (a[1] === "Δ" && a[3] === ""))) return null;
  const head = b
    ? "B" + (b[1] ? "ᵃ?ᵇ" : b[2] ? "ᵃᵇ" : b[3] ? "ᵇ" : b[4] ? "ᵃ" : b[5] ? "*" : "")
    : "A" + (a?.[2] === "υ" ? "*" : a?.[2] ? "ᵃ?" : "");
  const rest = b ? b[6] : (a as RegExpExecArray)[3];
  // (AB is AF: Swete orders his sigla B A F; ΒΑΡΑΤ, ΒΑΡΑΓ are BᵃᵇAF)
  const fs = ef === "F" ? "ΕEΚKΒBΤTΓ" : "ΕE";
  if (!new RegExp(`^(?:[ΑA]|[${fs}]['ιΙ"]?)*$`, "u").test(rest)) return null;
  return (
    head +
    rest
      .replace(/['ιΙ"]/gu, "")
      .replace(/[ΑA]/gu, "A")
      .replace(new RegExp(`[${fs}]`, "gu"), ef)
  );
}

/**
 * Verse numbers out of their order (vol. I's bold figures: 832 for 32, 138
 * for 13, 80 82 84 for 30 32 34): a number before a word, more than 15
 * past the last one, made the nearest it could be (a digit dropped, 8 for
 * 3). Changes LINES in place.
 */
function fixVerseNumbers(lines: string[][]): void {
  let last = 0;
  lines.forEach((l) =>
    l.forEach((t, k) => {
      if (
        !/^[0-9]{1,3}$/.test(t) ||
        !/^[\p{Script=Greek}{]|^(?:om|pr|inscr|subscr)$/u.test(l[k + 1] ?? "")
      )
        return;
      const n = Number(t);
      if (last > 0 && n > last + 15) {
        // (wave 5: 380 for 30, 206 for 26, a figure inside read)
        const tries = [t.slice(1), t.slice(0, -1), t.replace(/^8/, "3"), t[0] + t.slice(2)]
          .filter((x) => x !== "")
          .map(Number)
          .filter((x) => x >= last && x <= last + 5);
        if (tries.length > 0) {
          l[k] = String(Math.min(...tries));
          last = Math.min(...tries);
          return;
        }
      }
      if (n >= last && n <= last + 15) last = n;
      else if (last === 0) last = n;
    })
  );
  // A bold 3 read as 8 that stays in range (wave 4: 18 for 13, 38 for 33):
  // a number past the next one, where 3 for 8 puts it between its neighbors.
  const at = lines.flatMap((l, i) =>
    l.flatMap((t, k): [number, number][] =>
      /^[0-9]{1,3}$/.test(t) &&
      /^[\p{Script=Greek}{]|^(?:om|pr|inscr|subscr)$/u.test(l[k + 1] ?? "")
        ? [[i, k]]
        : []
    )
  );
  const num = ([i, k]: [number, number]) => Number(lines[i][k]);
  at.forEach((p, j) => {
    if (j === 0 || j === at.length - 1) return;
    const [a, n, b] = [num(at[j - 1]), num(p), num(at[j + 1])];
    if (!(n > b && a < b)) return;
    const x = Number(lines[p[0]][p[1]].replace(/8/g, "3"));
    if (x >= a && x <= b) lines[p[0]][p[1]] = String(x);
  });
  // (wave 5) A number between two that are two apart is the one between
  // them (16 for 15, 21 for 27 ... and vol. I's bold 5 read as ο after a
  // note's siglum): its neighbors make it certain.
  const all = lines.flatMap((l, i) =>
    l.flatMap((t, k): [number, number][] =>
      (/^[0-9]{1,3}$/.test(t) || (t === "ο" && /^[A-Z𝐴-𝑍ℵ]/u.test(l[k - 1] ?? ""))) &&
      /^[\p{Script=Greek}{]|^(?:om|pr|inscr|subscr)$/u.test(l[k + 1] ?? "")
        ? [[i, k]]
        : []
    )
  );
  const val = ([i, k]: [number, number]) => Number(lines[i][k]);
  all.forEach((p, j) => {
    if (j === 0 || j === all.length - 1) return;
    const [a, b] = [val(all[j - 1]), val(all[j + 1])];
    if (b - a === 2 && val(p) !== a + 1) lines[p[0]][p[1]] = String(a + 1);
  });
}

/**
 * The apparatus band of a leaf from its OCR LINES (page pixels): every line
 * below the main text (the lowest of MAINS, the main-text boxes of every
 * book on the leaf, so a leaf shared by two books has one band below both),
 * less the page number, the signature line (`SEPT.`, `N 2`, `339 Y 2`) and
 * the margin siglum (a line of its own outside the main text's measure).
 * Its left and right edges are the measure of the notes' lines after the
 * first, so the margin siglum beside the first line stays out; null when
 * there is no line below the text.
 */
export function apparatusBand(lines: readonly OcrLine[], mains: readonly Box[]): Box | null {
  const bottom = Math.max(...mains.map((b) => b[1]));
  const main = mains[0];
  const centre = (main[2] + main[3]) / 2;
  // The page number and the signature: digits, `SEPT.` (ΣΕΡΤ., ΞΕΡΤ.), or a
  // line of a few short words with a figure or a capital letter alone
  // (`259 Β 2`, `105 Ν2`); or one short word centered below the notes
  // (Tesseract grc reads 60 as οο).
  // (`5ΕΡΊ. 253 Ζ`, `4138 35Ἐ:2`: a few short words with a figure, wave 2)
  // (but not a short last line of notes: one that starts at the notes'
  // left edge, `2107 του}` gen 65, or reads BᵃᵇAF as ΒΕΡΙΑ, josh 482)
  const below = lines.filter((l) => (l[0] + l[1]) / 2 > bottom + 10);
  const median = (xs: number[], or: number) =>
    [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? or;
  const full = below.filter(([, , ws]) => ws.length >= 5);
  const left = median(
    full.map(([, , ws]) => ws[0][0]),
    main[2]
  );
  const right = median(
    full.map(([, , ws]) => (ws.at(-1) as (typeof ws)[number])[2]),
    main[3]
  );
  const footer = ([, , ws]: OcrLine) =>
    ws.every(([, , , , t]) => /^[0-9]+$/.test(t)) ||
    (ws.length <= 4 &&
      // (`ΘΕΡΊΤ.` exod 193)
      ws.some(([, , , , t]) => /^[ΣΞSΒBE5Θ][ΕE][ΡP][ΙΤT]/u.test(t.normalize("NFD")))) ||
    // (the page number read with a mark, `2, ὃ` lev 260, `“277` deut 409)
    (ws.length <= 4 &&
      ws[0][0] > left + 100 &&
      // (and `28]`, `3.2`: deut 419's page number and signature 2 B 2)
      ws.some(([, , , , t]) => /^[“"'‘’]?[0-9]+(?:[,.\]]|\.[0-9]+)?$/u.test(t)) &&
      ws.reduce((n, [, , , , t]) => n + t.length, 0) <= 12) ||
    (ws.length === 1 &&
      ws[0][2] - ws[0][0] < 150 &&
      Math.abs((ws[0][0] + ws[0][2]) / 2 - centre) < 150);
  // A line wholly in a margin, outside the notes' measure: the margin
  // siglum, or specks (a short last line of notes, `ηΕ` lev 245, is in it).
  const margin = ([, , ws]: OcrLine) =>
    ws[0][0] > Math.min(main[3], right) - 60 ||
    (ws.at(-1) as (typeof ws)[number])[2] < Math.max(main[2], left) - 10;
  // Below the text: its middle below the main box (its top may overlap it).
  // Nothing of the notes follows the page number or signature: specks
  // beside them (`[Ὁ`, `ἰ`) stay out too, and the band stops above them.
  // (a figure in the margin beside the notes, gen 88's `1`, is no footer)
  const foot = Math.min(...below.filter((l) => footer(l) && !margin(l)).map(([y0]) => y0));
  const band = below.filter((l) => (l[0] + l[1]) / 2 < foot && !footer(l) && !margin(l));
  if (band.length === 0) return null;
  // (specks in the gutter or at the page edge, `,` `᾿` deut 414, are no
  // words of the notes and do not widen the measure)
  const rest = band
    .slice(1)
    .flatMap(([, , ws]) => ws)
    .filter(([, , , , t]) => !/^[,.'’‘᾿΄`]{1,2}$/u.test(t));
  return [
    // (never past the page's edge: X0 -15 on job 582, -6 on esth 776, round 8)
    Math.max(0, Math.min(...band.map(([y0]) => y0)) - 12),
    Math.min(Math.max(...band.map(([, y1]) => y1)) + 12, foot - 4),
    // ponytail: the measure from the OCR's word boxes; a junk word in the
    // margin widens it (set the band by hand), and one line of notes falls
    // back on the main box.
    Math.max(0, rest.length ? Math.min(...rest.map(([x0]) => x0)) - 15 : main[2] - 25),
    rest.length ? Math.max(...rest.map(([, , x1]) => x1)) + 15 : main[3] + 70,
  ];
}
