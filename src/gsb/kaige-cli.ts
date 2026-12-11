// `npm run gsb:kaige` (#222 rule 3): count the Greek style markers listed in
// data/reports/kaige/README.md chapter by chapter, in B (Swete's text, with
// the grammar tags the literal layer chooses) and in A (B's words with
// Alexandrinus' readings from Swete's apparatus applied), per 1,000 words,
// into data/reports/kaige/markers.tsv. Evidence for the owner only: nothing
// here changes the Greek text.

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chooseReadings } from "./literal-analyze.js";
import { loadLiteralEnv } from "./literal-data.js";
import {
  bookField,
  bookFileStem,
  greekTablePath,
  readBooks,
  readGreekTable,
} from "./translation.js";
import { APPARATUS, type ApparatusRow, readApparatusRows, wordSpan } from "./witnesses.js";

export const REPORT = "data/reports/kaige/markers.tsv";
export const DEFAULT_BOOKS = [
  "gen",
  "judg",
  "1kgdms",
  "2kgdms",
  "3kgdms",
  "4kgdms",
  "1chr",
  "2chr",
] as const;

const USAGE = `Usage: npm run gsb:kaige [-- BOOK ...] [-- -h|--help]

Counts the Greek style markers of #222 rule 3 (data/reports/kaige/README.md)
per chapter, in B (Swete's text) and in A (Swete's text with Alexandrinus'
readings from his apparatus applied), and writes data/reports/kaige/markers.tsv
with each count and its rate per 1,000 words. Evidence for the owner: it
changes no text.

With no BOOK, the books are ${DEFAULT_BOOKS.join(" ")}.
With BOOKs, the report holds only those. Run as \`make gsb/kaige\`.
`;

/**
 * A word for the counters: its letters (unaccented, lowercase, σ for ς),
 * grammar tag, whether it is capitalized (a name, or a sentence's or
 * speech's first word) and whether punctuation follows it.
 */
export interface Token {
  readonly s: string;
  readonly tag: string | false;
  readonly cap: boolean;
  readonly stop: boolean;
}

/** A Token from a word as printed, its tag, and what follows it. */
export const token = (w: string, tag: string | false, post = ""): Token => ({
  s: letters(w),
  tag,
  cap: /^\p{Lu}/u.test(w.normalize("NFD")),
  stop: /[.,·;:]/.test(post),
});

/** The letters of a word: no accents, breathings or punctuation, lowercase, σ for ς. */
export const letters = (w: string): string =>
  w
    .normalize("NFD")
    .replace(/[^\p{L}]/gu, "")
    .toLowerCase()
    .replaceAll("ς", "σ");

/** A Robinson verb tag's tense and mood (`V-2AAI-3S`: A, I), or null. */
const verb = (tag: string | false): { tense: string; mood: string; plural: boolean } | null => {
  const m = tag === false ? null : /^V-\d?([A-Z])[A-Z]([A-Z])(?:-\d([SP]))?/.exec(tag);
  return m ? { tense: m[1], mood: m[2], plural: m[3] === "P" } : null;
};
const finite = (t: Token | undefined): boolean => !!t && "ISOM".includes(verb(t.tag)?.mood ?? "-");
const third = (t: Token | undefined): boolean => !!t && t.tag !== false && /-3[SP]$/.test(t.tag);

/** A marker: an id for the TSV column, and how often it occurs in a verse's words. */
export interface Marker {
  readonly id: string;
  /** whether it reads grammar tags (counted in B only: A's readings have none) */
  readonly tagged: boolean;
  readonly count: (ws: readonly Token[]) => number;
}

const count = (ws: readonly Token[], at: (i: number) => boolean): number =>
  ws.reduce((n, _, i) => (at(i) ? n + 1 : n), 0);
const word =
  (...forms: string[]) =>
  (ws: readonly Token[]) =>
    count(ws, (i) => forms.includes(ws[i].s));
const egoEimi = (ws: readonly Token[], i: number): boolean =>
  ws[i].s === "εγω" && !ws[i].stop && ws[i + 1]?.s === "ειμι";
const OUK = ["ουκ", "ουχ", "ου"];

/** The markers, in the order of their columns; each is described in data/reports/kaige/README.md. */
export const MARKERS: readonly Marker[] = [
  {
    id: "kai_ge",
    tagged: false,
    count: (ws) => count(ws, (i) => ws[i].s === "και" && ws[i + 1]?.s === "γε"),
  },
  {
    id: "ego_eimi_finite",
    tagged: true,
    count: (ws) => count(ws, (i) => egoEimi(ws, i) && !ws[i + 1].stop && finite(ws[i + 2])),
  },
  { id: "ego_eimi", tagged: false, count: (ws) => count(ws, (i) => egoEimi(ws, i)) },
  {
    // ἀνήρ, not capitalized (opening a clause or speech), without ὁ or πᾶς
    // and not before a name (ἀνὴρ Ἰσραήλ), with a
    // plural verb in the four words before or the two after, and αὐτοῦ in
    // the eight after: ἀπῆλθον ἀνὴρ εἰς τὸν οἶκον αὐτοῦ
    id: "aner_each",
    tagged: true,
    count: (ws) =>
      count(
        ws,
        (i) =>
          ws[i].s === "ανηρ" &&
          !ws[i].cap &&
          !["ο", "πασ"].includes(ws[i - 1]?.s ?? "") &&
          !ws[i + 1]?.cap &&
          ws
            .slice(Math.max(0, i - 4), i + 3)
            .some((w) => finite(w) && third(w) && verb(w.tag)!.plural) &&
          ws.slice(i + 1, i + 9).some((w) => w.s === "αυτου")
      ),
  },
  {
    id: "hekastos",
    tagged: false,
    count: (ws) => count(ws, (i) => /^εκαστ/.test(ws[i].s)),
  },
  {
    // καί and a present indicative, third person, not of εἰμί and not the
    // oath ζῇ (Ζῇ κύριος καὶ ζῇ ἡ ψυχή σου, spoken)
    id: "kai_present",
    tagged: true,
    count: (ws) =>
      count(ws, (i) => {
        const v = verb(ws[i + 1]?.tag ?? false);
        return (
          ws[i].s === "και" &&
          v?.tense === "P" &&
          v.mood === "I" &&
          third(ws[i + 1]) &&
          !/^(εστ|εισ|ζη$)/.test(ws[i + 1].s)
        );
      }),
  },
  {
    // καί and an aorist or imperfect indicative, third person: the past
    // narrative the present above stands beside
    id: "kai_past",
    tagged: true,
    count: (ws) =>
      count(ws, (i) => {
        const v = verb(ws[i + 1]?.tag ?? false);
        return (
          ws[i].s === "και" && "AI".includes(v?.tense ?? "-") && v?.mood === "I" && third(ws[i + 1])
        );
      }),
  },
  {
    id: "ouk_estin",
    tagged: false,
    count: (ws) => count(ws, (i) => OUK.includes(ws[i].s) && /^εστιν?$/.test(ws[i + 1]?.s ?? "")),
  },
  {
    id: "ouk_en",
    tagged: false,
    count: (ws) => count(ws, (i) => OUK.includes(ws[i].s) && ws[i + 1]?.s === "ην"),
  },
  { id: "epanothen", tagged: false, count: word("επανωθεν") },
  { id: "keratine", tagged: false, count: (ws) => count(ws, (i) => /^κερατιν/.test(ws[i].s)) },
  { id: "salpinx", tagged: false, count: (ws) => count(ws, (i) => /^σαλπιγ/.test(ws[i].s)) },
  { id: "egenethe", tagged: false, count: word("εγενηθη", "εγενηθησαν") },
  { id: "egeneto", tagged: false, count: word("εγενετο", "εγενοντο") },
];

/** A verse's words: ref ("2kgdms.11.1") and each word's number (false for none) and token. */
export type Verse = readonly [
  ref: string,
  words: readonly (readonly [n: number | false, t: Token])[],
];

/**
 * A's words of each verse: B's, with each of A's first-hand readings in the
 * apparatus ROWS applied (substitution and transposition replace the span,
 * omission removes it, addition `pr` goes before it and `+` after). A row
 * is skipped (and counted) where it spans verses, its reading is cut short
 * (`...`, `-μενη`, `γηρ.`), or it overlaps a span already changed.
 */
export function aText(
  verses: readonly Verse[],
  rows: readonly ApparatusRow[]
): { verses: Map<string, Token[]>; skipped: number } {
  const byRef = new Map<string, ApparatusRow[]>();
  for (const r of rows) {
    if ((r.witness !== "A" && r.witness !== "A*") || r.status !== "ok" || !r.common) continue;
    if (!["substitution", "transposition", "omission", "addition"].includes(r.kind)) continue;
    const ref = `${r.book}.${r.common.replace(":", ".")}`;
    byRef.set(ref, [...(byRef.get(ref) ?? []), r]);
  }
  let skipped = 0;
  const out = new Map<string, Token[]>();
  for (const [ref, ws] of verses) {
    // what goes before, in place of, and after each word
    const pre = new Map<number, Token[]>();
    const body = new Map<number, Token[]>();
    const post = new Map<number, Token[]>();
    for (const r of byRef.get(ref) ?? []) {
      const span = wordSpan(r.words);
      const reading = r.reading.split(/\s+/).filter((w) => w !== "");
      if (
        !span ||
        span[1] !== null ||
        reading.some((w) => /\.|^-/.test(w)) ||
        !ws.some(([n]) => n === span[0]) ||
        !ws.some(([n]) => n === span[2])
      ) {
        skipped++;
        continue;
      }
      const [first, , last] = span;
      const range = ws.flatMap(([n]) => (n !== false && n >= first && n <= last ? [n] : []));
      const tokens = reading.map((w) => token(w, false));
      if (r.kind === "addition") {
        const [at, map] = r.op === "pr" ? [first, pre] : [last, post];
        map.set(at, [...(map.get(at) ?? []), ...tokens]);
        continue;
      }
      if (range.some((n) => body.has(n))) {
        skipped++;
        continue;
      }
      for (const n of range) body.set(n, []);
      if (r.kind !== "omission") body.set(first, tokens);
    }
    out.set(
      ref,
      ws.flatMap(([n, t]) =>
        n === false ? [t] : [...(pre.get(n) ?? []), ...(body.get(n) ?? [t]), ...(post.get(n) ?? [])]
      )
    );
  }
  return { verses: out, skipped };
}

const HEADER = [
  "book",
  "chapter",
  "witness",
  "words",
  ...MARKERS.flatMap((m) => [m.id, `${m.id}/1k`]),
];

/** The report's rows for one book and witness: per chapter, words, then each marker's count and rate. */
export function chapterRows(
  book: string,
  witness: "B" | "A",
  verses: ReadonlyMap<string, readonly Token[]>,
  chapters?: ReadonlySet<string>
): string[] {
  const byChapter = new Map<string, Token[][]>();
  for (const [ref, ws] of verses) {
    const ch = ref.split(".")[1];
    byChapter.set(ch, [...(byChapter.get(ch) ?? []), [...ws]]);
  }
  return [...byChapter].map(([ch, vs]) => {
    const words = vs.reduce((n, ws) => n + ws.length, 0);
    const cells = MARKERS.flatMap((m) => {
      if ((witness === "A" && m.tagged) || (chapters && !chapters.has(ch))) return ["", ""];
      const c = vs.reduce((n, ws) => n + m.count(ws), 0);
      return [String(c), words ? (c / (words / 1000)).toFixed(2) : "0.00"];
    });
    const blank = chapters !== undefined && !chapters.has(ch);
    return [book, ch, witness, blank ? "" : String(words), ...cells].join("\t");
  });
}

/** The whole report for BOOKS (ids), and how many A readings were skipped per book. */
export function report(books: readonly string[]): { text: string; skipped: Map<string, number> } {
  const { env, problems } = loadLiteralEnv();
  if (problems.length > 0)
    throw new Error(
      `data/literal/ has problems; run \`make gsb/literal/check\` first:\n${problems.join("\n")}`
    );
  const all = readBooks();
  const skipped = new Map<string, number>();
  const lines = books.flatMap((id) => {
    const book = all.find((b) => bookField(b, "id") === id);
    if (!book) throw new Error(`no book ${id} in data/books.tsv; give an id such as 2kgdms`);
    const verses: Verse[] = readGreekTable(greekTablePath(book)).map(([ref, ws]) => {
      const rs = chooseReadings(env, ref, ws);
      return [
        ref,
        ws.map((w, i) => {
          const r = rs[i];
          return [w.n, token(w.text, r === false ? false : r.tag, w.post)] as const;
        }),
      ];
    });
    const rows = readApparatusRows(`${APPARATUS}/${bookFileStem(book)}.tsv`);
    const a = aText(verses, rows);
    skipped.set(id, a.skipped);
    // A is counted only in chapters where Swete cites A at least once
    const cited = new Set(
      rows.filter((r) => r.witness.startsWith("A") && r.common).map((r) => r.common.split(":")[0])
    );
    const b = new Map(verses.map(([ref, ws]) => [ref, ws.map(([, t]) => t)]));
    return [...chapterRows(id, "B", b), ...chapterRows(id, "A", a.verses, cited)];
  });
  return { text: [HEADER.join("\t"), ...lines].join("\n") + "\n", skipped };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
  const args = process.argv.slice(2);
  if (args.includes("-h") || args.includes("--help")) {
    process.stdout.write(USAGE);
  } else if (args.some((a) => a.startsWith("-"))) {
    process.stderr.write(USAGE);
    process.exitCode = 2;
  } else {
    try {
      const { text, skipped } = report(args.length > 0 ? args : DEFAULT_BOOKS);
      writeFileSync(REPORT, text);
      const skips = [...skipped].map(([b, n]) => `${b} ${n}`).join(", ");
      process.stdout.write(`gsb-kaige: wrote ${REPORT} (A readings skipped: ${skips})\n`);
    } catch (e) {
      process.stderr.write(`gsb-kaige: ${(e as Error).message}\n`);
      process.exitCode = 1;
    }
  }
}
