// The rules of the standing Swete audit (`npm run gsb:swete -- audit ...`):
// comparing a blind reading with the page file, seeding known errors into a
// copy of a page to measure how many a checker finds, and linting decision
// rows whose basis does not name the change they record. The method is in
// the gsb-transcribe skill, "Standing audit".

import { diffHunks, lcsOps } from "./core.js";
import { type Page, type PageToken, pageTokens } from "./swete.js";

/** A difference between the page file and a reading: [page line, page words, reader words]. */
export type ReadingDiff = [line: number, page: string, reader: string];

// A reader types the elision mark as ’ or '; the page has the koronis-like ᾽.
const elision = (toks: readonly PageToken[]): PageToken[] =>
  toks.map(([t, ...rest]) => [t.replace(/[’'ʼ]/g, "᾽"), ...rest]);

/** `compare-readings`: where READER's words differ from PAGE's, hunk by hunk. */
export function compareReadings(page: Page, reader: Page): ReadingDiff[] {
  const p = pageTokens(page);
  const r = elision(pageTokens(reader));
  const line = (toks: readonly PageToken[], is: readonly number[], fallback: number) =>
    is.length ? toks[is[0]][1] : fallback;
  return diffHunks(
    lcsOps(
      p.map((t) => t[0]),
      r.map((t) => t[0]),
      (x, y) => x === y
    )
  ).map(([after, dels, ins]) => [
    line(p, dels, after >= 0 ? p[after][1] : 1),
    dels.map((i) => p[i][0]).join(" "),
    ins.map((j) => r[j][0]).join(" "),
  ]);
}

// ---- Seeded errors ---------------------------------------------------------

/** A seeded error: [line, the word as seeded, the word as on the page]. */
export type Seed = [line: number, seeded: string, original: string];

/** A deterministic random source (mulberry32), so a seeding can be replayed from its seed. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The kinds of error a transcriber makes, as edits of a word in NFD: a
// breathing or accent flipped, a circumflex read as an acute, punctuation
// changed, one letter misread for its look-alike.
const MUTATIONS: readonly (readonly [string, string])[] = [
  ["̓", "̔"],
  ["̔", "̓"],
  ["́", "̀"],
  ["̀", "́"],
  ["͂", "́"],
  [",", "."],
  [".", ","],
  ["·", "."],
  ["ν", "υ"],
  ["υ", "ν"],
  ["γ", "τ"],
  ["ο", "ε"],
  ["η", "ν"],
];

/** One mutation of WORD at random, or null when none applies. */
function mutate(word: string, rand: () => number): string | null {
  const d = word.normalize("NFD");
  const options = MUTATIONS.flatMap(([from, to]) => {
    const at: number[] = [];
    // A letter is swapped only where no mark sits on it (no ν with a breathing).
    const bare = (i: number) => !/\p{L}/u.test(from) || !/\p{M}/u.test(d[i + from.length] ?? "");
    for (let i = d.indexOf(from); i >= 0; i = d.indexOf(from, i + 1)) if (bare(i)) at.push(i);
    return at.map((i) => d.slice(0, i) + to + d.slice(i + from.length));
  });
  if (!options.length) return null;
  return options[Math.floor(rand() * options.length)].normalize("NFC");
}

/** A token of a page line: leading markers, the word, and its place in the line. */
const WORD_RX = /(^|\s)((?:\{[^}]*\}|[¶§])*)([^\s{}¶§]*\p{L}[^\s{}]*)/gu;

/**
 * `seed-errors`: LINES (page lines, [n, text]) with COUNT words changed at
 * random, at most one per line, and the key: what was changed where.
 */
export function seedErrors(
  lines: readonly (readonly [number, string])[],
  count: number,
  seed: number
): [lines: [number, string][], key: Seed[]] {
  const rand = random(seed);
  // Fisher-Yates: the lines in random order.
  const order = lines.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  // line index -> the seed and where its word starts in the line
  const picked = new Map<number, readonly [Seed, number]>();
  for (const i of order) {
    if (picked.size >= count) break;
    const [n, text] = lines[i];
    const words = [...text.matchAll(WORD_RX)];
    if (!words.length) continue;
    const m = words[Math.floor(rand() * words.length)];
    const seeded = mutate(m[3], rand);
    if (seeded === null || seeded === m[3]) continue;
    picked.set(i, [[n, seeded, m[3]], (m.index ?? 0) + m[1].length + m[2].length]);
  }
  const out = lines.map(([n, text], i): [number, string] => {
    const p = picked.get(i);
    if (!p) return [n, text];
    const [[, seeded, original], at] = p;
    return [n, text.slice(0, at) + seeded + text.slice(at + original.length)];
  });
  const key = [...picked.values()].map(([s]) => s);
  return [out, key.sort((a, b) => a[0] - b[0])];
}

/**
 * `score-seeds`: which seeded errors the checker FOUND ([line, word] as in
 * the seeded copy) and which findings are not seeded (possible real errors).
 */
export function scoreSeeds(
  key: readonly Seed[],
  found: readonly (readonly [number, string])[]
): { hits: Seed[]; missed: Seed[]; other: [number, string][] } {
  // A checker often names the word without the punctuation next to it.
  const bare = (w: string) => w.replace(/^[^\p{L}\p{M}]+|[^\p{L}\p{M}]+$/gu, "");
  const isHit = (s: Seed, f: readonly [number, string]) =>
    f[0] === s[0] && (f[1] === s[1] || bare(f[1]) === bare(s[1]));
  return {
    hits: key.filter((s) => found.some((f) => isHit(s, f))),
    missed: key.filter((s) => !found.some((f) => isHit(s, f))),
    other: found.filter((f) => !key.some((s) => isHit(s, f))).map(([n, w]) => [n, w]),
  };
}

// ---- Basis lint ------------------------------------------------------------

const marks = (s: string, rx: RegExp) => [...s.normalize("NFD")].filter((c) => rx.test(c)).join("");
const BREATHING = /[̓̔]/;
const ACCENT = /[̀́͂̈ͅ]/;
const POINT = /[.,·;:]/;
const NAMES: Record<string, RegExp> = {
  breathing: /breathing|rough|smooth|diacritic/i,
  accent: /accent|acute|grave|circumflex|iota|subscript|diaeresis|diacritic/i,
  punctuation: /punct|point|period|comma|colon|teleia|stop|question|speck|ring|dot|·/i,
};

/**
 * `basis-gaps`: for a settled decision row whose two OCR readings agree with
 * each other but not with the chosen reading, in marks only (same letters),
 * the kinds of change (breathing, accent, punctuation) the basis does not
 * name. The basis must say what the image shows for the change it records:
 * "smooth breathing, as transcribed" does not explain choosing `·` over the
 * OCR's `:`.
 */
export function basisGaps(d: readonly string[]): string[] {
  const [a, b, chosen, basis] = [d[4], d[5], d[7], d[8]];
  if (a === "-" || a !== b || a === chosen || /^(TODO|class )/.test(basis)) return [];
  const letters = (s: string) => marks(s, /\p{L}/u).toLowerCase();
  if (letters(a) !== letters(chosen)) return [];
  const kinds = [
    ...(marks(a, BREATHING) !== marks(chosen, BREATHING) ? ["breathing"] : []),
    ...(marks(a, ACCENT) !== marks(chosen, ACCENT) ? ["accent"] : []),
    ...(marks(a, POINT) !== marks(chosen, POINT) ? ["punctuation"] : []),
  ];
  return kinds.filter((k) => !NAMES[k].test(basis));
}
