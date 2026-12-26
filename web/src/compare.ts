// The compare view (#217): a verse's witnesses side by side. Each witness's
// words are Swete's text (not ours, which leaves words of his out, #452) with its readings from its edition's notes applied,
// place by place, and each place is marked against the first witness picked.
// The editions stay apart: A in Swete's notes and A in Brooke–McLean's are two
// witnesses, never merged. A witness its edition doesn't collate in full on
// the page has only the places its notes give; elsewhere it is "not noted",
// never our text, so silence never reads as agreement.
import type { StudyVerse, Variant } from "./page";

/** Swete's printed text, the first column by default. */
export const SWETE = "Swete";

/**
 * The verse as Swete prints it, which every edition's notes are matched to:
 * our words without those we put in, and with those we leave out or correct (#452).
 */
export function sweteWords(
  verse: Pick<StudyVerse, "words" | "departures">
): { n: number; word: string }[] {
  const changed = new Map(verse.departures?.map((d) => [d.n, d]));
  return [
    ...verse.words.filter((w) => !changed.has(w.n)),
    ...[...changed.values()].flatMap(({ n, swete }) =>
      swete === null ? [] : [{ n, word: swete }]
    ),
  ]
    .map(({ n, word }) => ({ n, word }))
    .sort((a, b) => a.n - b.n);
}

export type Kind = "substitution" | "omission" | "addition" | "transposition";

/** One witness's words at one place: null where its source says nothing there. */
export interface Cell {
  words: readonly string[] | null;
  /** How it differs from the first witness's words there; null where it doesn't, or can't be told. */
  kind: Kind | null;
  /** Swete abbreviates the reading and our words don't complete it (#272). */
  abbreviated: boolean;
}

/** A stretch of the verse (Swete's words FROM..TO), with each picked witness's words there. */
export interface Place {
  from: number;
  to: number;
  cells: Cell[];
}

/** A siglum's letter or number as printed: `Bᵃᵇ` B, `𝐷ˢⁱˡ` 𝐷, `87ᵛⁱᵈ` 87. */
const head = (siglum: string) => /^(?:[0-9]{2,3}|.)/u.exec(siglum)?.[0] ?? "";

/** A siglum's manuscript: `Bᵃᵇ` B, `𝐷ˢⁱˡ` D, `87ᵛⁱᵈ` 87 (`manuscript` in src/gsb/swete-apparatus.ts). */
export function manuscriptOf(siglum: string) {
  const m = head(siglum);
  const cp = m.codePointAt(0) ?? 0;
  return cp >= 0x1d434 && cp <= 0x1d44d ? String.fromCharCode(65 + cp - 0x1d434) : m;
}

/**
 * Whether SIGLUM is MS's first hand (`A`, `A*`, `A?`, `A* ᵛⁱᵈ`, Grabe's
 * silence `𝐷ˢⁱˡ`), not a corrector or its margin.
 */
export const firstHand = (siglum: string, ms: string) =>
  manuscriptOf(siglum) === ms &&
  siglum.slice(head(siglum).length).replace(/ᵛⁱᵈ|ˢⁱˡ|[\s*?()⁽⁾]/gu, "") === "";

/** The editions a witness's readings come from, kept apart. */
export type Source = "swete" | "brooke-mclean" | "holmes-parsons";

/** A witness in the compare view: ID is MS for Swete's notes, else prefixed by its edition. */
export interface Witness {
  id: string;
  source: Source;
  ms: string;
  /** Whether its edition's notes cover the whole verse for it, so a place it doesn't cite reads as printed. */
  full: boolean;
}

const PREFIX: Record<Source, string> = {
  swete: "",
  "brooke-mclean": "bm:",
  "holmes-parsons": "hp:",
};

/** A witness's id in the compare view: MS in Swete's notes, else prefixed by its edition (`bm:o`, `hp:19`). */
export const witnessId = (source: Source, ms: string) => PREFIX[source] + ms;

/** Brooke–McLean's `rell` (the rest of the page's manuscripts) and `omn` (all). */
const BM_ALL = new Set(["rell", "omn"]);

/** A Brooke–McLean siglum's manuscript (`bmManuscript` in src/gsb/brooke-mclean.ts): `c₂*` c₂, `N*` N. */
const bmManuscript = (w: string) =>
  /^(?:[0-9]+|[A-ZΔ][₀-₉]+|[A-ZΘ]|[a-z𝑏𝑖]₂?′?)/u.exec(w)?.[0] ?? w;

/** A siglum's manuscript in SOURCE's notation; null for `rell` and `omn`. */
function manuscriptIn(source: Source, siglum: string): string | null {
  if (source === "swete") return manuscriptOf(siglum);
  if (source === "holmes-parsons") return siglum;
  return BM_ALL.has(siglum) ? null : bmManuscript(siglum);
}

/** A verse's notes from SOURCE. */
const notesOf = (verse: StudyVerse, source: Source): readonly Variant[] =>
  (source === "swete"
    ? verse.variants
    : source === "brooke-mclean"
      ? verse.brookeMcLean
      : verse.holmesParsons) ?? [];

/**
 * Whether witness W's first hand reads a reading with sigla WS, in NOTE:
 * its own siglum, or for Brooke–McLean `omn`, and `rell` where the note
 * doesn't name it, if it is extant on the page.
 */
function reads(verse: StudyVerse, w: Witness, ws: readonly string[], note: Variant) {
  if (w.source === "swete") return ws.some((s) => firstHand(s, w.ms));
  if (w.source === "holmes-parsons") return ws.includes(w.ms);
  if (ws.some((s) => bmManuscript(s) === w.ms && /^[*?]*$/u.test(s.slice(w.ms.length))))
    return true;
  if (!(verse.brookeMcLeanExtant ?? []).includes(w.ms)) return false;
  const named = note.readings.some(([, all]) =>
    all.some((s) => !BM_ALL.has(s) && bmManuscript(s) === w.ms)
  );
  return ws.includes("omn") || (ws.includes("rell") && !named);
}

/**
 * A verse's witnesses in the compare view, edition by edition. Swete's: the
 * text he prints and those his margin says he collates are `full` (he notes
 * only differences), any other his notes cite has its noted places only.
 * Brooke–McLean's: those printed above its notes on the page are `full`
 * (it prints B, as Swete does), any other cited has its noted places only.
 * Holmes–Parsons's: noted places only, since it notes against the Sixtine.
 */
export function witnessesOf(verse: StudyVerse): Witness[] {
  const of = (source: Source, mss: readonly string[], full: (ms: string) => boolean) =>
    [...new Set(mss)].map((ms) => ({ id: witnessId(source, ms), source, ms, full: full(ms) }));
  const cited = (source: Source) =>
    notesOf(verse, source).flatMap((v) =>
      v.readings.flatMap(([, ws]) => ws.flatMap((s) => manuscriptIn(source, s) ?? []))
    );
  const c = verse.coverage;
  const extant = verse.brookeMcLeanExtant ?? [];
  return [
    ...(c
      ? of(
          "swete",
          [c.text, ...(c.collated ?? []), ...cited("swete")],
          (ms) => ms === c.text || (c.collated ?? []).includes(ms)
        ).filter((w) => !c.lacking.includes(w.ms))
      : []),
    ...of("brooke-mclean", [...extant, ...cited("brooke-mclean")], (ms) => extant.includes(ms)),
    ...of("holmes-parsons", cited("holmes-parsons"), () => false),
  ];
}

/** A reading's words: printed `|` (a manuscript's line end) left out. */
const tokens = (s: string) =>
  s
    .replace(/\|/g, "")
    .split(/\s+/)
    .filter((t) => t);

/** A word for comparing: no accents, breathings, case or punctuation; final sigma as σ. */
const plain = (t: string) =>
  t
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/ς/g, "σ")
    .replace(/[^\p{L}\p{N}]/gu, "");

/** Two words the same, a nomen sacrum (θ̅ς̅) matching its word by first and last letter (θεός). */
export function same(a: string, b: string) {
  const [x, y] = [plain(a), plain(b)];
  if (x === y) return true;
  if (!/̅/u.test(a + b) || !x || !y) return false;
  return x[0] === y[0] && x.at(-1) === y.at(-1);
}

/** Whether A's words appear in B in order. */
const within = (a: readonly string[], b: readonly string[]) => {
  let i = 0;
  for (const t of b) if (i < a.length && same(a[i], t)) i++;
  return i === a.length;
};

/** Whether A and B are the same words in some order. */
const reordered = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length &&
  b.reduce<string[] | null>(
    (rest, t) => {
      const i = rest?.findIndex((r) => same(r, t)) ?? -1;
      return i < 0 ? null : rest!.filter((_, j) => j !== i);
    },
    [...a]
  )?.length === 0;

/** How W's words differ from REF's: null where they are the same words. */
export function kindOf(ref: readonly string[], w: readonly string[]): Kind | null {
  if (ref.length === w.length && ref.every((t, i) => same(t, w[i]))) return null;
  if (within(w, ref)) return "omission";
  if (within(ref, w)) return "addition";
  if (reordered(ref, w)) return "transposition";
  return "substitution";
}

/**
 * A verse's places for the witnesses PICKED (SWETE, or a witness's id): Swete's
 * words cut where any picked witness's readings start and end (notes that
 * overlap are one place), each witness's words there, and how they differ
 * from the first picked witness's.
 */
export function compare(verse: StudyVerse, picked: readonly string[]): Place[] {
  const byId = new Map(witnessesOf(verse).map((w) => [w.id, w]));
  const printed = sweteWords(verse);
  const swete = new Map(printed.map((w) => [w.n, w.word]));
  const last = printed.at(-1)?.n ?? 0;
  // Each picked witness's first-hand readings, edition by edition, in note order.
  const notes = (["swete", "brooke-mclean", "holmes-parsons"] as const).flatMap((source) =>
    notesOf(verse, source).flatMap((v) =>
      v.readings.flatMap(([t, ws, resolved]) =>
        picked
          .filter((id) => {
            const w = byId.get(id);
            return w?.source === source && reads(verse, w, ws, v);
          })
          .map((ms) => ({ ms, from: v.from, to: Math.min(v.to, last), t, resolved }))
      )
    )
  );
  // Places: the notes' spans, overlapping ones merged, and the stretches between.
  const spans = [...notes]
    .sort((a, b) => a.from - b.from)
    .reduce<[number, number][]>((acc, n) => {
      const prev = acc.at(-1);
      return prev && n.from <= prev[1]
        ? [...acc.slice(0, -1), [prev[0], Math.max(prev[1], n.to)]]
        : [...acc, [n.from, n.to]];
    }, []);
  const cuts = spans.flatMap(([f, t]) => [f, t + 1]);
  const bounds = [...new Set([printed[0]?.n ?? 1, ...cuts, last + 1])].sort((a, b) => a - b);
  const places = bounds
    .slice(0, -1)
    .map((from, i) => ({ from, to: bounds[i + 1] - 1 }))
    .filter((p) => p.from <= p.to);
  return places.map(({ from, to }) => {
    const words = picked.map((ms): Omit<Cell, "kind"> => {
      const base = Array.from({ length: to - from + 1 }, (_, i) => swete.get(from + i) ?? "");
      if (ms === SWETE) return { words: base, abbreviated: false };
      const here = notes.filter((n) => n.ms === ms && n.from >= from && n.to <= to);
      if (!here.length) return { words: byId.get(ms)?.full ? base : null, abbreviated: false };
      // Each of Swete's words with what the witness reads before, for and after it.
      // ponytail: overlapping readings of one witness apply in note order, the later winning.
      const slots = base.map((w) => ({ pre: [] as string[], word: [w], post: [] as string[] }));
      const abbreviated = here.some((n) => n.resolved === null);
      for (const n of here) {
        const [a, b] = [n.from - from, n.to - from];
        if (n.t === "=") continue;
        if (n.t === "om") {
          for (let i = a; i <= b; i++) slots[i].word = [];
          continue;
        }
        const add = /^(pr|\+) (.*)$/s.exec(n.t);
        const read = tokens(n.resolved ?? (add ? add[2] : n.t));
        if (add?.[1] === "pr") slots[a].pre = read;
        else if (add) slots[b].post = read;
        else for (let i = a; i <= b; i++) slots[i].word = i === a ? read : [];
      }
      return { words: slots.flatMap((s) => [...s.pre, ...s.word, ...s.post]), abbreviated };
    });
    const ref = words[0].words;
    return {
      from,
      to,
      cells: words.map((c) => ({
        ...c,
        kind: ref && c.words ? kindOf(ref, c.words) : null,
      })),
    };
  });
}
