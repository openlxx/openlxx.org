// Our Greek text (#222): Swete's text without the words a Greek manuscript
// has under Origen's asterisk (rule 2, ※), and with the Lucianic readings of
// rule 4 (./lucianic.ts). The asterisked spans are found by ./asterisked.ts;
// here the owner's rulings say which of them are left out. Written by `make
// gsb` (./build.ts) with the report of every span and what became of it;
// formats in data/README.md, "Our text". The literal layer, the database and
// the site read it (`readBookText` in ./translation.ts, #452), but for the
// books listed there that rule 4 changes.

import {
  ASTERISKED_HEADER,
  type AsteriskedSpan,
  asteriskedSpans,
  bookText,
  type Text,
  uniq,
} from "./asterisked.js";
import { readLines, splitTab, tsvLines } from "./core.js";
import { HP } from "./holmes-parsons.js";
import {
  accentKey,
  type Accents,
  type Asterisked,
  type ByHand,
  checkVerses,
  type Dictionary,
  type GreekWord,
  firstLast,
  keptForm,
  lucianicBuildOutputs,
  NOTHING_BY_HAND,
  ourForms,
  pointsAt,
  RULE_ASTERISK,
  RULE_BESIDE,
  RULE_LUCIANIC,
  unsettled,
} from "./lucianic.js";
import { manuscript } from "./swete-apparatus.js";
import { bookField, bookFileStem, readBooks } from "./translation.js";
import { APPARATUS, readApparatusRows } from "./witnesses.js";

export const OUR_TEXT = "data/text";
export const DECISIONS = `${OUR_TEXT}/decisions.tsv`;
export const ACCENTS = `${OUR_TEXT}/accents.tsv`;
export const ASTERISKED = "data/reports/asterisked.tsv";
export const ASTERISKED_COUNTS = "data/reports/asterisked-counts.tsv";

/**
 * Holmes–Parsons' manuscripts whose asterisk does not count alone, by the
 * owner's ruling of 2026-12-25 (#222). Most of what they mark by themselves
 * is long passages and whole verses (Jer 20:7, 21:8, 39:1-2) that neither
 * edition reports under the sign in Q (XII), 86 or 88, so their signs are no
 * sure witness to Origen's. Beside another manuscript they are recorded.
 */
export const NOT_ALONE: ReadonlySet<string> = new Set(["22", "23", "36", "48", "96", "231", "238"]);

/**
 * Our words that rule 2 would leave out and the text keeps (a `hold`, for the
 * owner, or a ruling to `keep` them), or that rule 4 cannot settle: `read 54`
 * (a manuscript of the group) or `read B`; and what is set for one word of the
 * text the rules make (#448): our word for one rule 4 puts in, `read αἴρω for
 * ερω`, and a closing point, `point ,` or `point none`.
 */
export interface Decision {
  readonly book: string;
  readonly ref: string;
  /** `3` or `3-5`, the words' numbers in data/greek; `3.1`, a word rule 4 puts in (with `read 54`, the gap it goes into). */
  readonly words: string;
  readonly decision: string;
  readonly why: string;
}

/** Each decision, and how its words are given. */
const DECISION_SHAPES: readonly (readonly [decision: RegExp, words: RegExp])[] = [
  [/^(?:hold|keep)$/u, /^\d+(?:-\d+)?$/u],
  [/^read \w+$/u, /^\d+(?:-\d+|\.\d+)?$/u],
  [/^read \p{L}[\p{L}\p{M}]* for \p{L}+$/u, /^\d+\.\d+$/u],
  [/^point (?:none|[,.·;])$/u, /^\d+(?:\.\d+)?$/u],
];

/** The rows of data/text/decisions.tsv: `book ref words decision why`. */
export function readDecisions(path = DECISIONS): Decision[] {
  return readLines(path)
    .slice(1)
    .filter((l) => l !== "" && !l.startsWith("#"))
    .map((l) => {
      const [book = "", ref = "", words = "", decision = "", why = ""] = splitTab(l);
      const shape = DECISION_SHAPES.find(([d]) => d.test(decision));
      if (!shape?.[1].test(words) || !why)
        throw new Error(
          `${path}: ${l}: expected book, ref, words (3 or 3-5), hold, keep, read <manuscript> (3, 3-5 or 3.1), ` +
            "read <our word> for <the reading's> (3.1) or point <,.·; or none> (3 or 3.1), and why"
        );
      return { book, ref, words, decision, why };
    });
}

/** The rows of data/text/accents.tsv: `form ref n note` (a form for every place has no ref, one for a whole verse no n; a whole n is a word of Swete's). */
export function readAccents(path = ACCENTS): Accents {
  const rows = readLines(path)
    .slice(1)
    .filter((l) => l !== "" && !l.startsWith("#"))
    .map((l) => {
      const [form = "", ref = "", n = ""] = splitTab(l);
      if (
        !/^\p{L}[\p{L}\p{M}]*’?$/u.test(form) ||
        (n !== "" && !/^\d+(?:\.\d+)?$/u.test(n)) ||
        (n && !ref)
      )
        throw new Error(`${path}: ${l}: expected form, ref (or none), n (3.1, 3 or none), note`);
      return [accentKey(form, ref, n), form] as const;
    });
  const accents = new Map(rows);
  const twice = rows.find(([k], i) => rows.findIndex((r) => r[0] === k) !== i);
  if (twice) throw new Error(`${path}: two rows for ${twice[0]}`);
  return accents;
}

/** What a rule 4 decision reads (`read 54`: 54), or null. */
const readOf = (d: Decision): string | null => /^read (\w+)$/u.exec(d.decision)?.[1] ?? null;

/** What DECISIONS set for single words of our text. */
function byHandOf(decisions: readonly Decision[]): ByHand {
  const at = (d: Decision) => `${d.book}.${d.ref.replace(":", ".")}#${d.words}`;
  return {
    points: new Map(
      decisions.flatMap((d) => {
        const point = /^point (.+)$/u.exec(d.decision)?.[1];
        return point ? [[at(d), point === "none" ? "" : point] as const] : [];
      })
    ),
    words: new Map(
      decisions.flatMap((d) => {
        const m = /^read (.+) for (.+)$/u.exec(d.decision);
        return m ? [[at(d), [m[1], m[2]] as const] as const] : [];
      })
    ),
  };
}

/** The manuscript a siglum names, its hands and margins as one: Holmes–Parsons' XII is Swete's Q. */
const identity = (w: string): string =>
  w === "XII" ? "Q" : /^[IVX]+$/u.test(w) ? w : manuscript(w);

export interface Ruled {
  /** The words left out, by their data/greek key (`job.1.1#3`). */
  readonly omitted: Asterisked;
  /** What became of each span: `applied`, `excluded`, `kept`, `held` or `unclear`; of its parts in order where they differ. */
  readonly outcomes: readonly string[];
  /** The same for one word, by its index, of a span that counts. */
  readonly outcome: (i: number) => string;
}

const keyOf = (book: string, cv: string, n: number): string =>
  `${book}.${cv.replace(":", ".")}#${n}`;
const indexes = ({ first, last }: { readonly first: number; readonly last: number }): number[] =>
  Array.from({ length: last - first + 1 }, (_, i) => first + i);

/** Rule 2 on the SPANS of BOOK, by the owner's rulings of 2026-12-25 and DECISIONS. */
export function rule2(
  book: string,
  t: Text,
  spans: readonly AsteriskedSpan[],
  decisions: readonly Decision[]
): Ruled {
  const counts = (s: AsteriskedSpan) => s.clear && s.witnesses.some((w) => !NOT_ALONE.has(w));
  const covering = new Map<number, AsteriskedSpan[]>();
  for (const s of spans.filter(counts))
    for (const i of indexes(s)) covering.set(i, [...(covering.get(i) ?? []), s]);
  // Another manuscript's obelus on a word keeps it.
  const kept = new Set(
    [...covering].flatMap(([i, over]) => {
      const own = new Set(over.flatMap((s) => s.witnesses.map(identity)));
      const obelized = over.some((s) =>
        s.obeli.some((o) => o.first <= i && i <= o.last && !own.has(identity(o.witness)))
      );
      return obelized ? [i] : [];
    })
  );
  const decided = new Map(
    decisions
      .filter((d) => d.book === book && /^(?:hold|keep)$/u.test(d.decision))
      .flatMap((d) =>
        indexes(firstLast(d.words)).map((n) => {
          const i = t.index.get(`${d.ref}#${n}`) ?? -1;
          if (!covering.has(i) || kept.has(i))
            throw new Error(`${DECISIONS}: ${book} ${d.ref}#${n} is not a word rule 2 leaves out`);
          return [i, d.decision === "hold" ? "held" : "kept"] as const;
        })
      )
  );
  const outcome = (i: number): string => (kept.has(i) ? "kept" : (decided.get(i) ?? "applied"));
  return {
    omitted: new Map(
      [...covering]
        .filter(([i]) => outcome(i) === "applied")
        .map(([i, over]) => [
          keyOf(book, t.words[i].cv, t.words[i].n),
          {
            witness: uniq(over.flatMap((s) => s.witnesses)).join(", "),
            apparatus: uniq(over.flatMap((s) => s.places)).join(", "),
          },
        ])
    ),
    outcome,
    outcomes: spans.map((s) =>
      !s.clear ? "unclear" : counts(s) ? uniq(indexes(s).map(outcome)).join(", ") : "excluded"
    ),
  };
}

/**
 * Our text of a book rule 2 alone changes: the verse table (`chapter verse
 * text`) and the word provenance table. The words that stay are set as in rule
 * 4's books (#448, #452): BYHAND's points, then each accent for what now
 * follows the word (DICT: `ourForms`) or by ACCENTS.
 */
export function ourText(
  words: readonly GreekWord[],
  omitted: Asterisked,
  dict: Dictionary,
  accents: Accents = new Map(),
  byHand: ByHand = NOTHING_BY_HAND
): { verses: string; provenance: string } {
  const out = words.map((w) => omitted.get(`${w.ref}#${w.n}`));
  // A left-out span's closing point (`σκεύη·`), or the last that closes a verse
  // in it, passes to the word before it where that word has none, so the
  // sentence still ends. A comma the print has there stays (the sentence may
  // go on after the span: Job 22:23), but for a question left out to the end
  // of its verse, whose mark passes (Job 19:23).
  const post = words.map((w, i) => {
    if (out[i] || !out[i + 1] || !/^,?$/u.test(w.post)) return w.post;
    const next = out.findIndex((o, j) => j > i && !o);
    const end = next < 0 ? words.length : next;
    const span = words.slice(i + 1, end);
    const stop = span.filter((x, j) => x.ref !== span[j + 1]?.ref && x.post).at(-1)?.post ?? "";
    const toVerseEnd = words[end]?.ref !== span.at(-1)?.ref;
    return w.post === "" || (stop === ";" && toVerseEnd) ? stop : w.post;
  });
  const kept = new Map<string, { n: number; word: string; post: string; i: number }[]>();
  words.forEach(({ ref, n, word }, i) => {
    const verse = kept.get(ref) ?? [];
    kept.set(ref, verse);
    if (!out[i])
      verse.push({ n, word: accents.get(accentKey(word, ref, `${n}`)) ?? word, post: post[i], i });
  });
  const book = words[0]?.ref.split(".")[0] ?? "";
  checkVerses(book, byHand, new Set(kept.keys()));
  const putIn = [...byHand.words.keys()].find((k) => k.startsWith(`${book}.`));
  if (putIn) throw new Error(`${putIn}: no such word put in`);
  const text = [...kept].flatMap(([ref, verse]) => {
    const points = pointsAt(ref, verse, byHand.points);
    return verse.map((w, j) => ({ ...w, ref, post: points[j] }));
  });
  // (the next word may stand in the next verse: an accent there is set for it too)
  const set = new Map(
    text.map(({ i, ref, n, post }, j) => {
      const row = accents.get(accentKey(words[i].word, ref, `${n}`));
      const [word] = keptForm(words[i], post, text[j + 1]?.word, words[i + 1]?.word, row, dict);
      return [i, { word, post }] as const;
    })
  );
  return {
    verses: tsvLines(
      ["chapter", "verse", "text"],
      [...kept].map(([ref, verse]) => [
        ...ref.split(".").slice(1),
        verse
          .map(({ i }) => `${words[i].pre}${set.get(i)?.word ?? ""}${set.get(i)?.post ?? ""}`)
          .join(" "),
      ])
    ),
    provenance: tsvLines(
      ["ref", "n", "word", "status", "source", "rule", "witness", "apparatus"],
      words.map((w, i) => {
        const o = out[i];
        const word = set.get(i)?.word ?? w.word;
        return [w.ref, w.n, word, o ? "omitted" : "kept", "swete"].concat(
          o
            ? [RULE_ASTERISK, o.witness, o.apparatus]
            : word === w.word
              ? ["", "", ""]
              : [RULE_BESIDE, "", `swete ${w.word}`]
        );
      })
    ),
  };
}

interface RuledBook extends Ruled {
  readonly id: string;
  readonly t: Text;
  readonly spans: readonly AsteriskedSpan[];
}

/** The report of every span with its outcome, and the counts by book. RULE4: the words of a book rule 4 leaves out. */
export function reportOf(
  books: readonly RuledBook[],
  rule4: (book: string) => ReadonlySet<string>
): { report: string; counts: string } {
  const at = ASTERISKED_HEADER.indexOf("class") + 1;
  const tables = books.map(({ id, t, spans, omitted, outcomes, outcome }) => {
    const gone = rule4(id);
    const keys = t.words.map((w) => keyOf(id, w.cv, w.n));
    const met = (s: AsteriskedSpan) =>
      uniq(indexes(s).map((i) => (gone.has(keys[i]) ? "rule 4" : outcome(i)))).join(", ");
    const rows = spans.map((s, i) => [
      ...s.row.slice(0, at),
      /^(?:unclear|excluded)$/u.test(outcomes[i]) ? outcomes[i] : met(s),
      ...s.row.slice(at),
    ]);
    const words = keys.filter((k) => omitted.has(k) && !gone.has(k));
    const verses = uniq(words.map((k) => k.split("#")[0]));
    const standing = new Set(
      keys.filter((k) => !omitted.has(k) && !gone.has(k)).map((k) => k.split("#")[0])
    );
    const having = (o: string) => rows.filter((r) => r[at].split(", ").includes(o)).length;
    return {
      id,
      rows,
      counts: [
        spans.filter((s) => s.clear).length,
        ...["unclear", "applied", "excluded", "kept", "held", "rule 4"].map(having),
        words.length,
        verses.filter((v) => !standing.has(v)).length,
      ],
    };
  });
  const total = COUNTS.slice(1).map((_, i) => tables.reduce((sum, b) => sum + b.counts[i], 0));
  return {
    report: tsvLines(
      [...ASTERISKED_HEADER.slice(0, at), "outcome", ...ASTERISKED_HEADER.slice(at)],
      tables.flatMap((b) => b.rows)
    ),
    counts: tsvLines(COUNTS, [...tables.map((b) => [b.id, ...b.counts]), ["TOTAL", ...total]]),
  };
}
const COUNTS = [
  "book",
  "clear",
  "unclear",
  "applied",
  "excluded",
  "kept",
  "held",
  "rule 4",
  "words",
  "verses",
] as const;

/** Every [path, text] of our text and its reports, for ./build.ts, from GREEK: a data/greek table's text by its path (the build's own, before it writes them). */
export function ourTextOutputs(
  greek: (path: string) => string,
  decisions: readonly Decision[] = readDecisions(),
  accents: Accents = readAccents()
): [string, string][] {
  const books = readBooks().flatMap((b) => {
    const [id, stem] = [bookField(b, "id"), bookFileStem(b)];
    const rows = {
      swete: readApparatusRows(`${APPARATUS}/${stem}.tsv`),
      "holmes-parsons": readApparatusRows(`${HP}/${stem}.tsv`),
    };
    if (rows.swete.length + rows["holmes-parsons"].length === 0) return [];
    const words = greek(`data/greek/${stem}.tsv`)
      .split("\n")
      .slice(1)
      .filter((l) => l !== "")
      .map((l) => {
        const [ref = "", n = "", pre = "", word = "", post = ""] = splitTab(l);
        return { ref, n: Number(n), pre, word, post };
      });
    const t = bookText(
      words.map(({ ref, n, word }) => ({ cv: ref.split(".").slice(1).join(":"), n, word }))
    );
    const spans = asteriskedSpans(id, t, rows);
    return spans.length === 0
      ? []
      : [{ id, stem, words, t, spans, ...rule2(id, t, spans, decisions) }];
  });
  // Rule 4's books: its change stands, and rule 2 takes the words it leaves.
  const dict = ourForms(greek);
  const byHand = byHandOf(decisions);
  const lucianic = lucianicBuildOutputs(
    greek,
    dict,
    new Map(books.flatMap((b) => [...b.omitted])),
    decisions.flatMap((d) => {
      const reading = readOf(d);
      return reading === null ? [] : [{ ...d, reading }];
    }),
    accents,
    byHand
  );
  const ofRule4 = new Map(lucianic);
  const rule4 = (id: string): Set<string> => {
    const stem = books.find((b) => b.id === id)?.stem;
    return new Set(
      (ofRule4.get(`${OUR_TEXT}/${stem}.words.tsv`) ?? "")
        .split("\n")
        .map(splitTab)
        .filter((f) => f[3] === "omitted" && f[5] === RULE_LUCIANIC)
        .map((f) => `${f[0]}#${f[1]}`)
    );
  };
  const { report, counts } = reportOf(books, rule4);
  const texts = [
    ...books
      .filter((b) => b.omitted.size > 0 && !ofRule4.has(`${OUR_TEXT}/${b.stem}.tsv`))
      .flatMap((b): [string, string][] => {
        const { verses, provenance } = ourText(b.words, b.omitted, dict, accents, byHand);
        return [
          [`${OUR_TEXT}/${b.stem}.tsv`, verses],
          [`${OUR_TEXT}/${b.stem}.words.tsv`, provenance],
        ];
      }),
    ...lucianic,
  ];
  // Every row set by hand is of a book with a text of our own, and changes it.
  const ours = new Set(texts.map(([path]) => path));
  const stems = new Map(readBooks().map((b) => [bookField(b, "id"), bookFileStem(b)]));
  const stray = [...byHand.points.keys(), ...byHand.words.keys()].find(
    (k) => !ours.has(`${OUR_TEXT}/${stems.get(k.split(".")[0])}.tsv`)
  );
  if (stray)
    throw new Error(`${DECISIONS}: ${stray}: a word set by hand in a book we do not change`);
  const faults = unsettled(
    texts.filter(([p]) => p.endsWith(".words.tsv")).map(([, text]) => text),
    accents
  );
  if (faults.length > 0)
    throw new Error(`${ACCENTS}: ${faults.length} to settle\n${faults.join("\n")}`);
  return [...texts, [ASTERISKED, report], [ASTERISKED_COUNTS, counts]];
}
