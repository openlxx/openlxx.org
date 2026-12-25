// Holmes–Parsons (#220, part of #217): the Greek manuscripts' readings in
// Holmes and Parsons, Vetus Testamentum Graecum cum variis lectionibus
// (Oxford 1798-1827), as our own transcription of its notes
// (data/sources/holmes-parsons/notes/<book>/v<vol>-<leaf>.tsv, written by
// hand from the scans) matched to our text and written as rows in the
// Swete apparatus's row format (ROWS_HEADER), source `holmes-parsons`, in
// data/sources/holmes-parsons/NN-<id>.tsv. Its notes are given against the
// Sixtine text, not Swete's: a lemma that is not our text is matched by its
// spelling where one span of ours is close, and reported.
//
//   npm run gsb:holmes-parsons -- rows ruth     # write the rows, report every lemma not our text
//   npm run gsb:holmes-parsons -- check ruth    # fail where the committed rows are stale

import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readLines, readText, splitTab, writeIfChanged } from "./core.js";
import { editDistance, matchLemma, ROWS_HEADER } from "./swete-apparatus.js";
import { baseLetters } from "./swete.js";
import { bookField, bookFileStem, type BookRow, readBooks } from "./translation.js";

export const HP = "data/sources/holmes-parsons";
export const NOTES_HEADER = "ref\tlemma\top\treading\twitnesses\tmarks";

/** One transcribed note line: a reading of a lemma and the witnesses that have it. */
export interface NoteLine {
  readonly ref: string;
  readonly lemma: string;
  readonly op: "" | "om" | "pr" | "+";
  readonly reading: string;
  readonly witnesses: readonly string[];
  readonly marks: string;
}

/**
 * The Greek Fathers and catenae Holmes and Parsons cite, as printed. Every
 * other non-manuscript witness (the versions, Latin Fathers, the printed
 * editions Compl. Ald. Alex., and the Three) is left out of the notes files
 * (rule 21, #217); a witness outside this list and the manuscript numbers
 * is refused, so one cannot slip in. Add a Greek Father here when a book
 * cites a new one.
 */
export const GREEK_FATHERS: ReadonlySet<string> = new Set([
  "Cat. Nic.",
  "Theodoret.",
  "Chrysost.",
  "Cyril.",
  "Procop.",
  "Euseb.",
  "Athanas.",
  "Basil.",
  "Greg. Nyss.",
  "Greg. Naz.",
  "Orig.",
  "Theophylact.",
  // Opera Graeca Ephraemi Syri: the Greek works under Ephrem's name (1 Kingdoms on)
  "Op. Gr. Ephr. Syr.",
  "Didym.",
  "Constit. Apost.",
  "Ignat.",
  "Epiphan.",
  "Clem. Alex.",
  "Clem. Rom.", // 1 Clement (Wisdom 12:12, printed Clem. Rom. Ep. ad Corinth. i.)
  "Iren.",
  "Hesych.",
  "Justin.",
  "Hippol.",
  "Method.",
  "Maxim.",
  "Euthym.",
  "Greg. Thaum.",
  "Basil. Sel.",
  "Eustath.",
  "Cyril. Hieros.",
  "Theodor. Mops.",
  "Diodor.",
  "Severian.",
  "Isid. Pelus.",
  "Joh. Damasc.",
  "Anast. Sin.",
  "Amphiloch.",
  "Apollinar.",
  "Polychron.",
  "Olympiod.",
  "Procl.",
  "Antioch.",
  "Macar.",
  "Barnab.", // the Epistle of Barnabas (Wisdom 2:12, printed S. Barnab. Ep. Cath.)
  "Philo Carp.", // Philo of Carpasia, Greek commentary on the Song (its appendix)
  "Clem. Epitom.", // the Clementine Epitome (Proverbs 1:7, printed Clem. Epitom. §. 97.)
  "Martyr. Clem.", // the Martyrdom of Clement (Isaiah 7:14, printed Martyr. Clem. §. 2)
  "Clem. Homil.", // the Clementine Homilies (Isaiah 44:6, printed Clem. Homil. 16. §. 7)
  "Mar. Cass.", // the letter of Mary of Cassobola to Ignatius (Jeremiah 1:7, printed Mar. Cass.)
  "Cosm.", // Cosmas, probably Indicopleustes (Numbers 15:37, printed Cosm. pag. 159)
  "Theophil.", // Theophilus of Antioch, To Autolycus (Exodus 20)
  "Adamant.", // the dialogue of Adamantius (Exodus 21)
  "Chron. Pasch.", // the Paschal Chronicle (Exodus 12:40; 2:16, printed Chronic. Alexandrinum)
  "Syncell.", // George Syncellus's chronicle (Exodus 12:40)
  "Gregent.", // Gregentius of Taphar (Exodus 15:23)
  "Zonar.", // John Zonaras (Exodus 32:32)
  "Georg. Nicomed.", // George of Nicomedia (Genesis 4:4)
  "Aster.", // Asterius (Genesis 2:23)
  "Polycarp.", // the text under Polycarp's name (Genesis 2:24, printed Polycarp. qui dicitur)
  "Auct. de Virgin.", // On Virginity, among Basil's works (Genesis 2:24, printed Auctor de Virgin.)
  "Nicet.", // Nicetas, in Possinus's catena (Genesis 3:6)
  "Athenagor.", // Athenagoras, the Embassy (Genesis 6:3)
  "Eulog.", // Eulogius of Alexandria, in Photius (Genesis 6:4)
  "Cedren.", // George Cedrenus (Genesis 49:10)
  "Philopon.", // John Philoponus (Genesis 2:2, printed Philop.)
  "Andr. Cret.", // Andrew of Crete (Genesis 3:17)
  "Canon. Ap.", // the Apostolic Canons (Genesis 9:4)
  "Leo Aug.", // the emperor Leo, in Combefis's Auctarium (Genesis 11:7)
  "Greg. Thessalon.", // Gregory of Thessalonica (Genesis 12:1)
  "Mich. Syncell.", // Michael Syncellus (Genesis 48:15)
  "Ephr. de Mirac. Clem.", // Ephraim of Cherson on the miracle of Clement (Psalms 67:35)
]);

/**
 * A Holmes–Parsons manuscript: a Roman uncial number (II, III, X) or an
 * Arabic one (15-311); in Esther 93 and 108 each hold two texts of the
 * book, printed "93. a." and "93. b." and written 93a, 93b (preface).
 */
const MS = /^(?:[IVX]+|[0-9]{1,3}[ab]?)$/u;

/** Whether W is a witness the notes may name (a manuscript or a Greek Father). */
export const allowedWitness = (w: string): boolean => MS.test(w) || GREEK_FATHERS.has(w);

/** The note lines of a notes file's TEXT; throws on a malformed line or a witness not allowed. */
export function parseNotes(text: string, where = ""): NoteLine[] {
  const lines = text
    .replaceAll("\r", "")
    .split("\n")
    .filter((l) => l !== "" && !l.startsWith("#"));
  if (lines[0] !== NOTES_HEADER)
    throw new Error(`${where}: the first line must be: ${NOTES_HEADER}`);
  return lines.slice(1).map((l, i) => {
    const f = splitTab(l);
    const at = `${where}:${i + 2}`;
    // (marks may be left off with their tab)
    if (f.length !== 5 && f.length !== 6) throw new Error(`${at}: ${f.length} fields, not 6: ${l}`);
    const [ref, lemma, op, reading, ws, marks = ""] = f;
    if (!/^[0-9]+:[0-9]+$/u.test(ref)) throw new Error(`${at}: ref ${ref} is not c:v`);
    if (op !== "" && op !== "om" && op !== "pr" && op !== "+")
      throw new Error(`${at}: op ${op} is not om, pr, + or empty`);
    if (lemma.trim() === "") throw new Error(`${at}: no lemma`);
    const witnesses = ws.split(",").map((w) => w.trim());
    const bad = witnesses.filter((w) => !allowedWitness(w));
    if (bad.length > 0)
      throw new Error(
        `${at}: not a Greek manuscript or Greek Father: ${bad.join(", ")} (leave versions, Latin Fathers, editions and the Three out; a new Greek Father goes in GREEK_FATHERS)`
      );
    return { ref, lemma, op, reading, witnesses, marks };
  });
}

/** The readings the edition's appendix credits to an interpreter (`readFlags`). */
export const FLAGS = `${HP}/interpreters.tsv`;
const FLAGS_HEADER = "book\tref\tlemma\top\treading\twitnesses";

/**
 * BOOK's entries in interpreters.tsv (TEXT): note lines, each with the
 * witnesses whose reading the edition's appendix credits to an interpreter.
 * Their rows are kept with the status `interpreter`, hidden on the site and
 * no evidence for our text (owner, 2026-12-25, #220).
 */
export function readFlags(book: string, text = readText(FLAGS)): NoteLine[] {
  const [header, ...lines] = text.split("\n").filter((l) => l !== "");
  if (header !== FLAGS_HEADER) throw new Error(`${FLAGS}: the first line must be: ${FLAGS_HEADER}`);
  const entries = lines.map((l) => [l.slice(0, l.indexOf("\t")), l.slice(l.indexOf("\t") + 1)]);
  for (const id of new Set(entries.map(([id]) => id)))
    if (!existsSync(`${HP}/notes/${id}`)) throw new Error(`${FLAGS}: no notes for ${id}`);
  return parseNotes(
    [NOTES_HEADER, ...entries.filter(([id]) => id === book).map(([, note]) => note)].join("\n"),
    `${FLAGS} (${book})`
  );
}

/** One witness of a reading, for matching interpreters.tsv to the notes. */
const witnessKey = (n: NoteLine, w: string): string =>
  [n.ref, n.lemma, n.op, n.reading, w].join("\t");

/** A phrase's letters for comparing: no accents, breathings or punctuation, lower case. */
const letters = (s: string): string =>
  baseLetters(s)
    .replace(/[^\p{L}\s]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();

/**
 * Close enough to be the same word spelled otherwise (Sixtine Ἐλιμέλεχ, our
 * Ἀβειμέλεχ): ει as ι, then a letter changed per three; a word under six
 * letters must keep its first letter too, so δύο is never ἀπό.
 * (ponytail: a spelling heuristic; a misjudged pair shows in the report.)
 */
function close(a: string, b: string): boolean {
  const [x, y] = [letters(a).replaceAll("ει", "ι"), letters(b).replaceAll("ει", "ι")];
  const n = Math.max(x.length, y.length);
  return (
    (n >= 6 || x[0] === y[0]) && editDistance([...x], [...y]) <= Math.max(1, Math.floor(n / 3))
  );
}

const GAP = /^(?:—|\.{2,}|…)$/u;

/** Each place (0-based) where our words from there on are each close to WS. */
const closeAt = (ws: readonly string[], words: readonly string[], from = 0): number[] =>
  words
    .map((_, i) => i)
    .filter(
      (i) =>
        i >= from && i + ws.length <= words.length && ws.every((w, k) => close(w, words[i + k]))
    );

/**
 * Where a lemma that is not our text stands, by spelling: the one place
 * (or its Nth, `2°`) where as many of our words in a row are each close to
 * the lemma's words; with a gap (`Μὴ δὴ — Νωεμίν`), its first part at one
 * place and the nearest place of its last part after it. Null where there
 * is none or more than one.
 */
export function matchBySpelling(lemma: string, words: readonly string[]): [number, number] | null {
  const toks = lemma.split(/\s+/u);
  const occ = /^([0-9]+)°$/u.exec(toks.at(-1) ?? "");
  const ws = occ ? toks.slice(0, -1) : toks;
  const gap = ws.findIndex((t) => GAP.test(t));
  if (gap > 0) {
    const [head, tail] = [ws.slice(0, gap), ws.slice(gap + 1)];
    const starts = closeAt(head, words);
    const end = starts.length === 1 ? closeAt(tail, words, starts[0] + head.length)[0] : undefined;
    return end === undefined ? null : [starts[0] + 1, end + tail.length];
  }
  const at = closeAt(ws, words);
  const pick = occ ? at[Number(occ[1]) - 1] : at.length === 1 ? at[0] : undefined;
  return pick === undefined ? null : [pick + 1, pick + ws.length];
}

/**
 * Where a lemma stands in our text: in its own verse, as printed or by
 * spelling; or, where Holmes–Parsons divides the verses otherwise (Ruth
 * 2:23 and its 3:1), as printed near the end of the verse before (within
 * its last EDGE words) or the start of the verse after.
 * (ponytail: EDGE is a guess at how far a verse division moves; a wrong
 * neighbor shows in the report as `verse c:v`.)
 */
const EDGE = 8;
/** The books whose notes `hpRows` places in text order (`locate`'s AFTER). */
const ORDERED: ReadonlySet<string> = new Set(["esth", "josh", "num", "deut", "gen"]);
/**
 * 2 Esdras: Holmes–Parsons print Ezra and Nehemiah as two books, in vol. III's
 * leaves 15–44 and 45–82. The notes write our chapter (Nehemiah 1–13 is our
 * 11–23), so a Nehemiah leaf with an Ezra chapter (or the reverse) is a slip.
 * Leaves past 82 (the appendix, the Addenda, the Corrigenda) may hold either.
 */
const [NEHEMIAH_LEAF, LAST_NEHEMIAH_LEAF] = [45, 82];
/** A place in our text: a verse and the span of its words (1-based). */
export interface Place {
  readonly ref: string;
  readonly span: [number, number];
}
/**
 * AFTER (books in ORDERED only): the previous note's place in the same
 * Holmes–Parsons verse, or "start" for its first note. Where the lemma is
 * found in more than one of our verses, the place nearest it (in words) is
 * taken: Esther prints its additions unnumbered inside one verse's notes,
 * which run in the order of the text.
 */
export function locate(
  lemma: string,
  ref: string,
  verses: ReadonlyMap<string, readonly string[]>,
  ours?: readonly string[],
  after?: Place | "start"
): Place | { fail: "unmatched" | "ambiguous" } {
  // Our verse REF and its lettered or joined parts (1 Kgdms 2:10a, 2:10b;
  // 3 Kgdms 6:17-19); or OURS, where we number otherwise than the Sixtine:
  // each that is one of our verses exactly (Esth 8:12 is not 8:12a-x),
  // else its parts.
  const refs = [...verses.keys()];
  const owns = (ours ?? [ref]).flatMap((o) =>
    ours && verses.has(o) ? [o] : refs.filter((r) => sameVerse(r, o))
  );
  const nearest = (ps: readonly Place[]): Place | undefined => {
    if (ps.length < 2 || after === undefined) return ps.length === 1 ? ps[0] : undefined;
    const offset = new Map<string, number>();
    refs.reduce((n, r) => (offset.set(r, n), n + (verses.get(r)?.length ?? 0)), 0);
    const at = (p: Place) => (offset.get(p.ref) ?? 0) + p.span[0];
    const from = after === "start" ? (offset.get(owns[0]) ?? 0) : at(after);
    const d = ps.map((p) => Math.abs(at(p) - from));
    const min = Math.min(...d);
    return d.filter((x) => x === min).length === 1 ? ps[d.indexOf(min)] : undefined;
  };
  const words = lemma.split(/\s+/u);
  // `∧ Tot. com.`: the whole verse.
  if (lemma === "Tot. com.")
    return owns.length === 1
      ? { ref: owns[0], span: [1, verses.get(owns[0])?.length ?? 0] }
      : { fail: "unmatched" };
  const found = owns.flatMap((r) => {
    const m = matchLemma(words, verses.get(r) ?? []);
    return "fail" in m ? [] : m.spans.map((span) => ({ ref: r, span }));
  });
  if (found.length > 0) return nearest(found) ?? { fail: "ambiguous" };
  const spelled = owns.flatMap((r) => {
    const s = matchBySpelling(lemma, verses.get(r) ?? []);
    return s ? [{ ref: r, span: s }] : [];
  });
  const one = nearest(spelled);
  if (one) return one;
  const ambiguous = owns.some((r) => {
    const m = matchLemma(words, verses.get(r) ?? []);
    return "fail" in m && m.fail === "ambiguous";
  });
  if (ambiguous || spelled.length > 1) return { fail: "ambiguous" };
  // Mapped to itself: the words stand in a neighbor, but the note is not on them.
  if (ours?.length === 1 && ours[0] === ref) return { fail: "unmatched" };
  const [i, j] = [refs.indexOf(owns[0]), refs.indexOf(owns.at(-1) ?? "")];
  const near = [refs[i - 1], refs[j + 1]].flatMap((r, k) => {
    if (owns.length === 0 || r === undefined) return [];
    const ws = verses.get(r) ?? [];
    const x = matchLemma(words, ws);
    if ("fail" in x || x.spans.length !== 1) return [];
    const [a, b] = x.spans[0];
    return (k === 0 ? a > ws.length - EDGE : b <= EDGE) ? [{ ref: r, span: x.spans[0] }] : [];
  });
  return near.length === 1 ? near[0] : { fail: "unmatched" };
}

/**
 * Whether our verse OURS is the Sixtine's REF, a lettered part of it (`2:10a`
 * of `2:10`), or a joined verse that holds it (`6:17-19` holds `6:18`).
 */
export const sameVerse = (ours: string, ref: string): boolean => {
  if (ours === ref) return true;
  if (ours.startsWith(ref) && /^[a-z]+$/u.test(ours.slice(ref.length))) return true;
  const m = /^([0-9]+):([0-9]+)-([0-9]+)$/u.exec(ours);
  const [c, v] = ref.split(":").map(Number);
  return m !== null && Number(m[1]) === c && Number(m[2]) <= v && v <= Number(m[3]);
};

/**
 * Our verses for a Sixtine verse we number otherwise, by book (undefined:
 * the same number). 3 Kingdoms: Holmes–Parsons' 3:1 (the Sixtine's "Καὶ
 * ἐπληθύνθη ἡ φρόνησις") is our 2:35a–o, and its chapters 20 (Naboth) and
 * 21 (the Aramean war) are our 21 and 20. Lamentations: its 4:17 ends
 * with our 4:18's first word, its 4:18 with our 4:19's first clauses. Song:
 * its 5:1 begins with the end of our 4:16, its 5:17 is our 6:1, so chapter
 * 6 is one behind ours, and its 7:1 begins with our 6:13. Baruch: its 3:34 runs on through
 * our 3:35, so the chapter's last verses are one behind ours. The Epistle
 * of Jeremiah: 73 verses with no chapter (written `1:<verse>`), mostly one
 * ahead of our 1:1-72.
 */
const BARUCH_3: Readonly<Record<string, readonly string[]>> = {
  "3:34": ["3:34", "3:35"],
  "3:35": ["3:36"],
  "3:36": ["3:37"],
  "3:37": ["3:38"],
};
/** The Epistle's verses that are not ours less one: its verse, then ours. */
const EPISTLE: Readonly<Record<number, readonly number[]>> = {
  1: [1],
  5: [4, 5],
  16: [14],
  17: [15, 16],
  27: [25, 26],
  40: [39, 40],
  43: [42, 43],
  44: [44],
  45: [45],
  46: [46, 47],
  47: [47],
  48: [48],
  49: [49],
  50: [50],
  54: [53, 54],
  56: [55, 56],
};
/** Exodus: runs of its verses that are ours by one shift: [chapter, first, last, our chapter, shift]. */
const EXODUS_RUNS: readonly (readonly [number, number, number, number, number])[] = [
  [20, 13, 14, 20, 1],
  [25, 6, 24, 25, 1],
  [25, 26, 32, 25, 1],
  [25, 35, 39, 25, 1],
  [28, 27, 39, 28, 4],
  [35, 8, 11, 35, 1],
  [36, 9, 22, 39, -7],
  [36, 27, 37, 39, -8],
  [37, 7, 10, 38, 2],
  [37, 14, 17, 38, 2],
  [37, 19, 21, 38, 2],
  [38, 5, 9, 37, 1],
  [40, 10, 25, 40, 2],
  [40, 27, 32, 40, 6],
];
/** Exodus: its other verses that are not ours by number. */
const EXODUS: Readonly<Record<string, readonly string[]>> = {
  "20:15": ["20:13"],
  "21:16": ["21:17"],
  "21:17": ["21:16"],
  "25:25": ["25:26", "25:27"],
  "25:33": ["25:34a"],
  "25:34": ["25:35", "25:34b"],
  "27:20": ["27:20", "27:21"],
  "28:23": ["28:29"],
  "28:26": ["28:30"],
  "30:2": ["30:1", "30:2"],
  "31:3": ["31:3", "31:4"],
  "32:9": ["32:8"],
  "35:12": ["35:17"],
  "35:13": ["35:17"],
  "35:14": ["35:17"],
  "35:15": ["35:13"],
  "35:16": ["35:14"],
  "35:17": ["35:16"],
  "35:18": ["35:19"],
  "35:19": ["35:19", "35:15"],
  "35:23": ["35:22", "35:23"],
  "36:8": ["36:7", "39:1a"],
  "36:23": ["39:16"],
  "36:24": ["39:16"],
  "36:25": ["39:17", "39:18"],
  "36:26": ["39:18"],
  "36:38": ["39:30"],
  "36:39": ["39:30"],
  "36:40": ["39:31"],
  "37:1": ["36:8"],
  "37:2": ["36:9"],
  "37:3": ["36:35"],
  "37:4": ["36:36a"],
  "37:5": ["36:37"],
  "37:6": ["36:38"],
  "37:11": ["38:13"],
  "37:12": ["38:13", "38:14"],
  "37:13": ["38:15"],
  "37:18": ["38:20a"],
  "38:1": ["37:1"],
  "38:2": ["37:2"],
  "38:3": ["37:3"],
  "38:4": ["37:4-5"],
  "38:10": ["37:13"],
  "38:11": ["37:14-15"],
  "38:12": ["37:16"],
  "38:13": ["37:17"],
  "38:14": ["37:17", "37:18"],
  "38:15": ["37:18"],
  "38:16": ["37:19-22"],
  "38:17": ["37:23-24"],
  "38:18": ["36:34,36b"],
  "38:19": ["36:34,36b"],
  "38:20": ["36:34,36b"],
  "38:21": ["38:20b"],
  "38:22": ["38:1-2"],
  "38:23": ["38:3"],
  "38:24": ["38:4", "38:5-6", "38:7"],
  "38:25": ["37:29"],
  "38:26": ["38:8"],
  "38:27": ["40:30-31", "40:32"],
  "39:1": ["38:24"],
  "39:2": ["38:25", "38:26"],
  "39:3": ["38:26"],
  "39:4": ["38:27"],
  "39:5": ["38:27"],
  "39:6": ["38:28"],
  "39:7": ["38:29"],
  "39:8": ["38:30"],
  "39:9": ["38:30", "38:31"],
  "39:10": ["38:31"],
  "39:11": ["39:32"],
  "39:12": ["39:32"],
  "39:13": ["39:1b"],
  "39:14": ["39:33"],
  "39:15": ["39:35", "39:38"],
  "39:16": ["39:38", "39:37"],
  "39:17": ["39:37"],
  "39:18": ["39:36"],
  "39:19": ["39:41"],
  "39:20": ["39:40a"],
  "39:21": ["39:40a", "39:34", "39:40b"],
  "39:22": ["39:42"],
  "39:23": ["39:43"],
  "40:6": ["40:6", "40:8"],
  "40:7": ["40:9"],
  "40:8": ["40:10"],
  "40:9": ["40:10"],
  "40:26": ["40:29"],
};
/**
 * Tobit 6:11–7:18: its 6:11 is the middle of our 6:12, its 6:12 the end of
 * 6:12 with 6:13, its 6:13–16 our 6:14–17, its 6:17 our 6:18 with 7:1's
 * first clause (Καὶ ἦλθεν εἰς Ἐκβάτανα); its 7:8 runs on through our 7:9,
 * its 7:9 is our 7:10's first half, its 7:12 our 7:11's end, its 7:13–18 our
 * 7:12–17.
 */
const TOBIT_6_7: Readonly<Record<string, readonly string[]>> = {
  "6:11": ["6:12"],
  "6:12": ["6:12", "6:13"],
  "6:13": ["6:14"],
  "6:14": ["6:15"],
  "6:15": ["6:16"],
  "6:16": ["6:17"],
  "6:17": ["6:18", "7:1"],
  "7:8": ["7:8", "7:9"],
  "7:9": ["7:10"],
  "7:12": ["7:11"],
  "7:13": ["7:12"],
  "7:14": ["7:13"],
  "7:15": ["7:14"],
  "7:16": ["7:15"],
  "7:17": ["7:16"],
  "7:18": ["7:17"],
};
export function sixtineRefs(book: string, ref: string): readonly string[] | undefined {
  // Tobit: its 1:6, 1:16 and 2:11 run on through the first clause of our
  // next verse; its 13:15 begins with the end of our 13:14 (Ἡ ψυχή μου).
  if (book === "tob" && ref === "13:15") return ["13:14", "13:15"];
  // Tobit 10–11: its 10:8 is our 10:7's end (Ἐξαπόστειλόν με), its 10:9–13
  // our 10:8–12; its 11:18 begins with our 11:17's end (καὶ ἐγένετο χαρά).
  if (book === "tob" && ref === "10:8") return ["10:7"];
  if (book === "tob" && /^10:(9|1[0-3])$/u.test(ref)) return [`10:${Number(ref.slice(3)) - 1}`];
  if (book === "tob" && ref === "11:18") return ["11:17", "11:18"];
  // Tobit 5–6: its 5:5 begins with our 5:4's end (Καὶ οὐκ ᾔδει), its 5:8
  // runs on through our 5:9, its 5:9–15 are our 5:10–16, its 5:16–17 our
  // 5:17, its 5:23 our 6:1, its 6:1–9 our 6:2–10, and its 6:10 our 6:11 with
  // 6:12's first clause.
  if (book === "tob" && /^[56]:/u.test(ref)) {
    const [c, v] = ref.split(":").map(Number);
    if (ref === "5:5") return ["5:4", "5:5"];
    if (ref === "5:8") return ["5:8", "5:9"];
    if (ref === "6:10") return ["6:11", "6:12"];
    if (ref === "5:16") return ["5:17"];
    if (ref === "5:23") return ["6:1"];
    if ((c === 5 && v >= 9 && v <= 15) || (c === 6 && v <= 9)) return [`${c}:${v + 1}`];
  }
  if (book === "tob" && TOBIT_6_7[ref]) return TOBIT_6_7[ref];
  if (book === "tob")
    return ["1:6", "1:16", "2:11"].includes(ref)
      ? [ref, `${ref.split(":")[0]}:${Number(ref.split(":")[1]) + 1}`]
      : undefined;
  if (book === "lam" && (ref === "4:17" || ref === "4:18"))
    return [ref, `4:${Number(ref.slice(2)) + 1}`];
  if (book === "song") {
    const [c, v] = ref.split(":").map(Number);
    if (ref === "5:1") return ["4:16", "5:1"];
    if (ref === "5:17") return ["6:1"];
    if (ref === "6:11") return ["6:11", "6:12"];
    if (ref === "7:1") return ["6:13", "7:1"];
    return c === 6 ? [`6:${v + 1}`] : undefined;
  }
  if (book === "eccl") {
    // Its 1:6 begins with our 1:5's last word (Ἐκεῖ); its 4:17 is our 5:1
    // (ch. 5 one ahead); its 7:1 is the end of our 6:11 and 6:12, its 7:30
    // our 7:29 and 8:1's first clause (ch. 7 one behind).
    const [c, v] = ref.split(":").map(Number);
    if (ref === "1:6") return ["1:5", "1:6"];
    // Its 1:16 ends with καὶ ἔδωκα … γνῶσιν, which our text has in 1:17,
    // and its 1:17 begins with Καὶ καρδία μου … γνῶσιν, our 1:16's end.
    if (ref === "1:16" || ref === "1:17") return ["1:16", "1:17"];
    if (ref === "4:17") return ["5:1"];
    if (ref === "7:1") return ["6:11", "6:12"];
    if (ref === "7:30") return ["7:29", "8:1"];
    // Its 8:17 runs on through ὅτι σύμπαν … εἶδε τοῦτο, the start of our 9:1.
    if (ref === "8:17") return ["8:17", "9:1"];
    return c === 5 ? [`5:${v + 1}`] : c === 7 ? [`7:${v - 1}`] : undefined;
  }
  if (book === "bar") return BARUCH_3[ref];
  // Wisdom: each of these begins inside the verse before ours (3:13 with
  // Ἐπικατάρατος, 17:17 runs on through μιᾷ γὰρ ἁλύσει ... ἐδέθησαν, ...).
  if (book === "wis") {
    const prev = ["3:13", "4:15", "7:2", "12:6", "13:18", "14:26"];
    const next = ["4:18", "10:13", "12:3", "17:17"];
    const [c, v] = ref.split(":").map(Number);
    return prev.includes(ref)
      ? [`${c}:${v - 1}`, ref]
      : next.includes(ref)
        ? [ref, `${c}:${v + 1}`]
        : undefined;
  }
  if (book === "epjer") {
    const v = Number(ref.split(":")[1]);
    return (EPISTLE[v] ?? [v - 1]).map((n) => `1:${n}`);
  }
  if (book === "esth") {
    // Esther: HP numbers addition D as 5:1 (our 5:1a–k, to Πρόσελθε) and
    // 5:2 (our 5:1l–p), and prints E inside its 8:13 (Ὧν ἐστιν ἀντίγραφον:
    // our 8:12a–x and 8:13), so its 8:12 is our 8:12 alone. A, B, C and F
    // are unnumbered inside 1:1, 3:13, 4:17 and 10:3: the default covers them.
    const l = [..."abcdefghijklmnopqrstuvwx"];
    if (ref === "5:1") return l.slice(0, 11).map((x) => `5:1${x}`);
    if (ref === "5:2") return l.slice(11, 16).map((x) => `5:1${x}`);
    if (ref === "8:12") return ["8:12"];
    if (ref === "8:13") return [...l.map((x) => `8:12${x}`), "8:13"];
    return undefined;
  }
  if (book === "jdt") {
    // Judith: its 6:1 runs on through καὶ πρὸς πάντας υἱοὺς Μωάβ (in our
    // 6:2), and its 6:3 begins with Οὗτος ἀποστελεῖ, our 6:2's end.
    // Its 4:11 runs on through καὶ τὸ θυσιαστήριον σάκκῳ περιέβαλλον (our 4:12).
    const judith: Readonly<Record<string, readonly string[]>> = {
      "4:11": ["4:11", "4:12"],
      "6:1": ["6:1", "6:2"],
      "6:3": ["6:2", "6:3"],
      // Its 9:7 runs on through Κύριος ὄνομά σοι (our 9:8's first words).
      "9:7": ["9:7", "9:8"],
      // Its 16:1 is our 15:14 (Καὶ ἐξῆρχεν Ἰουδίθ), so 16:2–7 are our
      // 16:1–6, and its 16:8 is our 16:7–8; from 16:9 the numbers agree.
      "16:1": ["15:14"],
      ...Object.fromEntries([2, 3, 4, 5, 6, 7].map((v) => [`16:${v}`, [`16:${v - 1}`]])),
      "16:8": ["16:7", "16:8"],
    };
    return judith[ref];
  }
  if (book === "1esd") {
    // 1 Esdras: its 1:6 begins with Ἐν τάξει (our 1:5's end); its 1:7 runs
    // on through ταῦτα … Λευίταις (our 1:8's start), its 1:17 through ἐν
    // ἐκείνῃ … ἀχθῆναι τὸ πάσχα (our 1:18's start).
    const esdras: Readonly<Record<string, readonly string[]>> = {
      "1:6": ["1:5", "1:6"],
      "1:7": ["1:7", "1:8"],
      "1:17": ["1:17", "1:18"],
      // Its 1:53 runs on through ἀλλὰ πάντας … χεῖρας αὐτῶν (our 1:54's
      // start); its 2:3 begins with Λέγων (our 2:2's end), its 2:9 with Καὶ
      // οἱ περικύκλῳ αὐτῶν (our 2:8's end), its 2:17 with Βασιλεῖ Ἀρταξέρξῃ
      // (our 2:16's end); its 2:30 runs on through our 2:31.
      "1:53": ["1:53", "1:54"],
      "2:3": ["2:2", "2:3"],
      "2:9": ["2:8", "2:9"],
      "2:17": ["2:16", "2:17"],
      "2:30": ["2:30", "2:31"],
      // Its 3:19 begins with Τὴν διάνοιαν (our 3:18's end); its 4:14 runs on
      // through αὐτῶν; οὐχ αἱ γυναῖκες (our 4:15's start).
      "3:19": ["3:18", "3:19"],
      "4:14": ["4:14", "4:15"],
      // Its 5:8 begins with Καὶ ἐπέστρεψαν εἰς Ἱερουσαλὴμ (our 5:7's end),
      // its 5:22 runs on through υἱοὶ Ἱεριχοῦ … τεσσαρακονταπέντε (our 5:23's
      // start); its 5:24 begins with Οἱ ἱερεῖς (our 5:23's end), left to the
      // verse-before match, since a 5:23–24 range makes its διακόσιοι
      // ambiguous. We have no 5:27, so its 5:27 (Οἱ ἱεροψάλται) is our 5:28.
      "5:8": ["5:7", "5:8"],
      "5:22": ["5:22", "5:23"],
      "5:27": ["5:28"],
      // Its 5:28 (Οἱ θυρωροὶ) is our 5:29; its 5:29 (Οἱ ἱερόδουλοι … υἱοὶ
      // Ἀγραβὰ) and 5:30 (Υἱοὶ Ἀκοὺδ … Γεδδοὺρ) are our 5:30. Its 5:38 runs on
      // through καὶ ἐκλήθη … αὐτοῦ (our 5:39's start), its 5:63 through πρὸς
      // τὴν τούτου οἰκοδομὴν … μεγάλης (our 5:64's start).
      "5:28": ["5:29"],
      "5:29": ["5:30"],
      "5:30": ["5:30"],
      "5:38": ["5:38", "5:39"],
      "5:63": ["5:63", "5:64"],
      // Its 5:70 runs on through Οὐχ ἡμῖν … Θεῷ ἡμῶν (our 5:71's start); its
      // 6:2 through συνόντων … βοηθούντων αὐτοῖς (our 6:3's start), its 6:3
      // through καὶ εἶπαν αὐτοῖς (our 6:4's start); its 6:9 begins with
      // Οἰκοδομοῦντας … καινόν (our 6:8's end).
      "5:70": ["5:70", "5:71"],
      "6:2": ["6:2", "6:3"],
      "6:3": ["6:3", "6:4"],
      "6:9": ["6:8", "6:9"],
      // Its 7:11 begins with Ἅμα (our 7:10's last word); its 8:6 runs on
      // through our 8:7, and its 8:7-8:15 are our 8:8-8:16. Its 8:16 is our
      // 8:17,20, its 8:17 our 8:18, its 8:18 (Δώσεις) our 8:19's end; its 8:19
      // and 8:20 are our 8:21 (8:20 running on into our 8:22), its 8:21 our
      // 8:23, its 8:22 our 8:24-25; its 8:23-8:38 are three ahead of ours
      // (34 and 35 printed as one line), its 8:39 and 8:40 are our 8:42, its
      // 8:41-8:43 our 8:43-8:45.
      "7:11": ["7:10", "7:11"],
      "8:6": ["8:6", "8:7"],
      ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`8:${i + 7}`, [`8:${i + 8}`]])),
      "8:16": ["8:17,20"],
      "8:17": ["8:18"],
      "8:18": ["8:19"],
      "8:19": ["8:21"],
      "8:20": ["8:21", "8:22"],
      "8:21": ["8:23"],
      "8:22": ["8:24", "8:25"],
      ...Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`8:${i + 23}`, [`8:${i + 26}`]])),
      "8:39": ["8:42"],
      "8:40": ["8:42"],
      "8:41": ["8:43"],
      "8:42": ["8:44"],
      "8:43": ["8:45"],
      // From its 8:44 (Καὶ Ἀλναθὰν … ἐπιστήμονας, in our 8:45) to 8:92 it is
      // one behind ours; its 8:48 runs on through our 8:49, its 8:69 begins
      // with Οὐκ ἐχώρισαν (our 8:69's end), its 8:74 with Ἔλεγον (our 8:74's
      // last word), and its 8:82 runs on through λέγων (our 8:84's first word).
      ...Object.fromEntries(Array.from({ length: 49 }, (_, i) => [`8:${i + 44}`, [`8:${i + 45}`]])),
      "8:48": ["8:48", "8:49"],
      "8:69": ["8:69", "8:70"],
      "8:74": ["8:74", "8:75"],
      "8:82": ["8:83", "8:84"],
      // Its 8:92 runs on through καὶ νῦν … πᾶς Ἰσραήλ (our 8:94's start), so
      // its 8:93 is the rest of our 8:94; its 8:94 is our 8:95 to Κυρίου, its
      // 8:95 begins with Ἀναστὰς ἐπιτέλει (our 8:95's end) and runs through
      // our 8:96, and its 8:96 is our 8:97. Its 9:12 runs on through
      // παραγενηθήτωσαν λαβόντες χρόνον (our 9:13's start).
      "8:92": ["8:93", "8:94"],
      "8:93": ["8:94"],
      "8:94": ["8:95"],
      "8:95": ["8:95", "8:96"],
      "8:96": ["8:97"],
      "9:12": ["9:12", "9:13"],
      // Its 9:48 runs on through ἅμα τὴν ἀνάγνωσιν (our 9:49), so its 9:49-53
      // are our 9:50-54; its 9:54 (Καὶ ᾤχοντο) and 9:55 (Ὅτι γὰρ) are our 9:55.
      "9:48": ["9:48", "9:49"],
      ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`9:${i + 49}`, [`9:${i + 50}`]])),
    };
    return esdras[ref];
  }
  // 2 Esdras: its 1:9 runs on through κεφουρῆς χρυσοῖ τριάκοντα (our 1:10's
  // start); its Neh 8:1 (our 18:1) begins with our 17:73's end (Καὶ ἔφθασεν ὁ
  // μὴν ὁ ἕβδομος ... ἐν πόλεσιν αὐτῶν).
  // Its 4:22 begins with our 4:21's last words (ἀπὸ τῆς γνώμης). Its Neh 4 has
  // no verse 6: its 4:4 holds our 14:4 and 14:5, and its 4:5 is our 14:6. Its
  // Neh 7:72 begins in our 17:71, its 9:24 with our 19:23's end (Καὶ
  // ἐκληρονόμησαν αὐτήν), and its 11:27 runs on with καὶ ἐπαύλεις αὐτῶν (the
  // start of our 21:30).
  if (book === "2esd") {
    const esdras: Readonly<Record<string, readonly string[]>> = {
      "1:9": ["1:9", "1:10"],
      "4:22": ["4:21", "4:22"],
      "14:4": ["14:4", "14:5"],
      "14:5": ["14:6"],
      "17:72": ["17:71", "17:72"],
      "18:1": ["17:73", "18:1"],
      "19:24": ["19:23", "19:24"],
      "21:27": ["21:27", "21:30"],
    };
    return esdras[ref];
  }
  if (book === "2macc") {
    // 2 Maccabees: its 1:20 runs on through ὡς δὲ διεσάφησαν … ὕδωρ παχύ (the
    // start of our 1:21), and its 1:21 begins with Ἐκέλευσεν.
    const maccabees: Readonly<Record<string, readonly string[]>> = {
      "1:20": ["1:20", "1:21"],
      // Its 4:27 runs on through ποιουμένου … ἐπάρχου (our 4:28's start).
      "4:27": ["4:27", "4:28"],
      // Its 6:19 runs on through προπτύσας δὲ (our 6:20's first words).
      "6:19": ["6:19", "6:20"],
      // Its 13:7 runs on through πάνυ δικαίως (our 13:8's first words); its 13:8
      // begins with Ἐπεὶ γὰρ.
      "13:7": ["13:7", "13:8"],
      // Its 13:10 runs on through τοῖς τοῦ νόμου … μέλλουσι (our 13:11's start).
      "13:10": ["13:10", "13:11"],
      // Its 13:22 runs on through προσέβαλε … ἥττων ἐγένετο (our 13:23's start).
      "13:22": ["13:22", "13:23"],
    };
    return maccabees[ref];
  }
  if (book === "prov") {
    // Proverbs: the notes on 24:22a–e and the start of our 30:1 (Λόγον
    // φυλασσόμενος … μετανόει), which HP numbers XXIX. 27 after 24:22, are
    // filed at 24:22. Its 31:24 runs on through our 31:26 (Στόμα αὐτῆς
    // διήνοιξε), its 31:26 is our 31:27's Τὸ στόμα δὲ ἀνοίγει, and its 31:28
    // begins with our 31:27's end (Ἡ δὲ ἐλεημοσύνη αὐτῆς).
    const proverbs: Readonly<Record<string, readonly string[]>> = {
      "7:2": ["7:1a", "7:2"], // its 7:2 begins Υἱὲ τίμα τὸν Κύριον (our 7:1a)
      "8:32": ["8:32", "8:34"], // runs on through μακάριος ἀνὴρ … φυλάξει
      "11:10": ["11:10", "11:11"], // runs on through στόμασι δὲ ἀσεβῶν κατεσκάφη
      "15:5": ["15:5", "15:6"], // runs on through ἐν πλεοναζούσῃ … ἐκ γῆς ἀπολοῦνται
      "15:27": ["15:27", "16:6"], // runs on through ἐλεημοσύναις … ἀπὸ κακοῦ
      "15:28": ["15:28", "16:7"], // runs on through δεκταὶ παρὰ Κυρίῳ … φίλοι γίνονται
      "15:29": ["15:29", "16:8", "16:9"], // with κρείσσων ὀλίγη … and its notes on Καρδία ἀνδρὸς
      "16:5": ["16:5", "16:4"], // runs on through Πάντα τὰ ἔργα τοῦ Κυρίου … κακήν
      "16:27": ["16:26", "16:27"], // begins Ὁ μέντοι σκολιὸς (our 16:26's end)
      "17:16": ["17:16", "17:19a", "17:20a"], // runs on through ἐμπεσεῖται εἰς κακά
      "17:19": ["17:19b"], // Φιλαμαρτήμων χαίρει μάχαις
      "17:20": ["17:20b"], // Ὁ δὲ σκληροκάρδιος … ἐμπεσεῖται εἰς κακά
      "23:7": ["23:7", "23:8"], // runs on through καὶ φάγῃς (our 23:8's start)
      "23:30": ["23:30", "23:31"], // runs on through μὴ μεθύσκεσθε … ἐν περιπάτοις
      "24:7": ["24:7", "24:8"], // HP prints no 24:8: its 24:7 runs on through our 24:8
      "24:22": ["24:22", ...[..."abcde"].map((x) => `24:22${x}`), "30:1"],
      "31:3": ["31:3", "31:4"], // runs on through μετὰ βουλῆς πάντα ποίει … οἰνοπότει
      "31:24": ["31:24", "31:26"],
      "31:26": ["31:27"],
      "31:28": ["31:27", "31:28"],
    };
    return proverbs[ref];
  }
  if (book === "sir") {
    // Sirach: HP prints Sixtine numbers in the Latin chapter order, with its
    // own verse division in places. Its 1:18 runs on through our 1:19's start
    // (καὶ εἶδε καὶ ἐξηρίθμησεν αὐτήν), its 1:21-27 are our 1:22-28, its
    // 19:5 holds our 19:5-6, its 19:31 is our 20:1 and its 20:1 our 20:2;
    // chapters 31-33 divide otherwise throughout, its 41:3 runs into our
    // 41:4, its 44:24 is our 44:23's end and its 46:6 begins in our 46:5. Where it numbers a second run
    // again (XXX 16-31 for our 30:25-40; XXXVI 12-26 after Κἀγὼ ἔσχατος for
    // our 36:17-31) the notes carry our ref and an hp-ref: mark.
    const shift = (c: number, from: number, to: number, by: number) =>
      Array.from({ length: to - from + 1 }, (_, i) => [
        `${c}:${from + i}`,
        [`${c}:${from + i + by}`],
      ]);
    const sirach: Readonly<Record<string, readonly string[]>> = {
      "1:18": ["1:18", "1:19"],
      ...Object.fromEntries(shift(1, 21, 27, 1)),
      "19:5": ["19:5", "19:6"],
      "19:31": ["20:1"],
      "20:1": ["20:2"],
      "31:10": ["31:10", "31:11"],
      "31:11": ["31:12"],
      "31:12": ["31:13"],
      "31:13": ["31:14", "31:15"],
      "31:14": ["31:16"],
      "31:15": ["31:17", "31:18"],
      "31:16": ["31:19"],
      "31:17": ["31:20"],
      "31:18": ["31:21", "31:22"],
      ...Object.fromEntries(shift(31, 19, 21, 4)),
      "31:22": ["31:26", "31:27"],
      ...Object.fromEntries(shift(31, 23, 26, 5)),
      "32:1": ["32:1", "32:2"],
      "32:2": ["32:3", "32:4"],
      ...Object.fromEntries(shift(32, 3, 11, 2)),
      "32:12": ["32:14", "32:15"],
      ...Object.fromEntries(shift(32, 13, 14, 3)),
      "32:15": ["32:18", "32:19"],
      "32:16": ["32:20"],
      "32:17": ["32:21", "32:22"],
      "32:18": ["32:22", "32:23"],
      "32:19": ["32:24", "32:25"],
      "32:20": ["32:26"],
      "33:1": ["33:1", "33:2"],
      "33:6": ["33:6", "33:7"],
      "33:7": ["33:8", "33:9"],
      ...Object.fromEntries(shift(33, 8, 10, 2)),
      "33:11": ["33:13a"],
      "41:3": ["41:3", "41:4"],
      "44:24": ["44:23"],
      "46:6": ["46:5", "46:6"],
    };
    return sirach[ref];
  }
  if (book === "job") {
    // Job: its 16:5 is our 16:4's end (Εἶτ' ἐναλοῦμαι ὑμῖν ῥήμασι), so its
    // 16:6-23 are our 16:5-22; its 39:27 runs on through καθεσθεὶς αὐλίζεται
    // (our 39:28's start). Chapters 39-41 follow the Latin division: its
    // 39:31-35 are our 40:1-5, its 40:1-19 our 40:6-24, its 40:20-27 our
    // 41:1-8, its 41:1 our 41:9-11's start and its 41:2-25 our 41:11-34. Its 2:9
    // (our 2:9a-b) and 42:17 (our 42:17, 17a-e) are found by sameVerse.
    // Elsewhere a verse of theirs begins or ends a few words off ours (the
    // table), their 23:14 and 23:15 are ours in the other order, and their
    // 35:3-5 are our 35:4-6.
    const job: Readonly<Record<string, readonly string[]>> = {
      "11:2": ["11:2", "11:3"],
      "12:5": ["12:5", "12:6"],
      "15:32": ["15:31", "15:32"],
      "18:12": ["18:11", "18:12"],
      "18:20": ["18:19", "18:20"],
      "19:2": ["19:2", "19:3"],
      "23:14": ["23:15"],
      "23:15": ["23:14"],
      "24:18": ["24:18", "24:19"],
      "30:13": ["30:13", "30:14"],
      "34:16": ["34:16", "34:17"],
      "34:24": ["34:23", "34:24"],
      "34:31": ["34:31", "34:32"],
      "35:3": ["35:4"],
      "35:4": ["35:5"],
      "35:5": ["35:6"],
      "35:14": ["35:13", "35:14", "35:15"],
      "36:4": ["36:3", "36:4"],
      "36:5": ["36:4", "36:5"],
      "36:28": ["36:28", "36:28a", "36:28b"],
      "37:13": ["37:12", "37:13"],
      "39:27": ["39:27", "39:28"],
      "41:1": ["41:9", "41:10", "41:11"],
    };
    if (job[ref]) return job[ref];
    const [c, v] = ref.split(":").map(Number);
    if (c === 16 && v >= 5) return [`16:${v - 1}`];
    if (c === 39 && v >= 31) return [`40:${v - 30}`];
    if (c === 40) return v <= 19 ? [`40:${v + 5}`] : [`41:${v - 19}`];
    return c === 41 ? [`41:${v + 9}`] : undefined;
  }
  if (book === "1chr") {
    // 1 Chronicles: its 4:37 begins at Καὶ Ζουζὰ υἱὸς Σαφαΐ (our 4:36's end)
    // and its 6:46 at Υἱοῦ Ἀμεσσία (our 6:45's end). Its 5:5, 5:6, 18:11,
    // 21:9, 27:4 and 28:12 divide otherwise than ours too, but mapping them
    // gains no lemma and makes others ambiguous, so they are left alone.
    const chr: Readonly<Record<string, readonly string[]>> = {
      "4:37": ["4:36", "4:37"],
      "6:46": ["6:45", "6:46"],
    };
    return chr[ref];
  }
  if (book === "1macc") {
    // 1 Maccabees: its 9:13 begins at Καὶ ἐσάλπισαν οἱ παρὰ Ἰούδα (our 9:12's
    // end), its 9:67 at Καὶ ἐξήρξατο τύπτειν (our 9:66's end) and its 14:27
    // at Καὶ κατέγραψαν ἐν δέλτοις χαλκαῖς (inside our 14:26).
    const macc: Readonly<Record<string, readonly string[]>> = {
      "9:13": ["9:12", "9:13"],
      "9:67": ["9:66", "9:67"],
      "14:27": ["14:26", "14:27"],
    };
    return macc[ref];
  }
  if (book === "2chr") {
    // 2 Chronicles: its 4:22 runs on through Καὶ συνετελέσθη πᾶσα ἡ ἐργασία
    // (our 5:1's start) and its 11:22 through διενοεῖτο αὐτόν (our 11:23's
    // start). Its 28:3 begins at Καὶ τοῖς εἰδώλοις αὐτῶν (our 28:2's end),
    // its 28:16 runs on through καὶ ἐν τούτῳ and its 30:11 through καὶ εἰς
    // Ἰούδα (our next verses' starts), and its 33:19 begins at Ἰδοὺ ἐπὶ λόγων
    // (our 33:18's end). Its 31:5 also holds our 31:6's start (ἤνεγκαν οἱ
    // υἱοὶ Ἰσραὴλ καὶ Ἰούδα), but mapping that makes more lemmas ambiguous
    // than it places. Its 35:19, 36:2, 36:4 and 36:5 (our lettered verses)
    // are found by sameVerse.
    const chr: Readonly<Record<string, readonly string[]>> = {
      "4:22": ["4:22", "5:1"],
      "11:22": ["11:22", "11:23"],
      "28:3": ["28:2", "28:3"],
      "28:16": ["28:16", "28:17"],
      "30:11": ["30:11", "30:12"],
      "33:19": ["33:18", "33:19"],
    };
    return chr[ref];
  }
  if (book === "lev") {
    // Leviticus: its chapter 6 runs on to 6:40: its 6:31–40 are our 7:1–10,
    // and its 7:1–28 our 7:11–38 (the margins of every page compared). Its
    // 1:11 begins at Καὶ ἐπιθήσει τὴν χεῖρα (our 1:10's end), which sameVerse
    // finds; joining 1:10 to it would count αὐτοῦ 2° in the wrong verse.
    // Its 8:11 runs on through καὶ ἡγίασεν αὐτήν, which our text numbers
    // 8:10b after 8:11. Its 2:9, 2:11, 3:17, 11:10, 25:53 and 26:1 divide
    // otherwise than ours too; mapping them gained no lemma and made others
    // ambiguous, so they are left to sameVerse.
    if (ref === "8:11") return ["8:11", "8:10b"];
    const [c, v] = ref.split(":").map(Number);
    if (c === 6 && v > 30) return [`7:${v - 30}`];
    return c === 7 ? [`7:${v + 10}`] : undefined;
  }
  if (book === "josh") {
    // Joshua (margins of every page compared). Its 5:5 runs on through τῇ
    // Μαβδαρίτιδι (our 5:6), its 5:15 is in our 5:14 and its 5:16 is our 5:15.
    // Its 6:6 runs on through ἐναντίον Κυρίου (our 6:7) and its 6:7 is our 6:8.
    // Its 7:18, 19:20 and 24:6 begin at our last verse's end and its 18:18
    // holds the end of our 18:17 and the start of our 18:19. Its 12:15 has no
    // more numbers until 23. Its 15:60 begins at Θεκώ (our 15:59a) and its
    // 15:62 inside our 15:61. From 21:36 it numbers on without our verses:
    // its 21:43 is our 21:45. Its 8:30-35 stand after 9:2, as ours do.
    // Its 2:21, 5:12, 6:14, 8:19, 11:3, 11:16, 13:7-8 (it prints 8 twice),
    // 14:2, 15:11, 18:5 and 21:21 divide otherwise than ours too, but with the
    // notes placed in text order (`ORDERED`) mapping them gains no lemma. Its
    // 24:4 begins in our 24:3. Its 6:23, 7:12, 12:7, 13:31 and 21:28 have
    // words of ours that stand only in the next or last verse, so they are
    // held to their own verse.
    const josh: Readonly<Record<string, readonly string[]>> = {
      "5:5": ["5:5", "5:6"],
      "5:15": ["5:14"],
      "5:16": ["5:15"],
      "6:6": ["6:6", "6:7"],
      "6:7": ["6:8"],
      "6:23": ["6:23"],
      "7:12": ["7:12"],
      "7:18": ["7:17", "7:18"],
      "12:7": ["12:7"],
      "12:15": ["12:15", "12:16", "12:17", "12:18", "12:19", "12:20", "12:21-22"],
      "13:31": ["13:31"],
      "15:60": ["15:59a", "15:60"],
      "15:62": ["15:61", "15:62"],
      "18:18": ["18:17", "18:18", "18:19"],
      "19:20": ["19:19", "19:20"],
      "21:28": ["21:28"],
      "21:36": ["21:36", "21:37"],
      "21:37": ["21:38", "21:39"],
      "21:38": ["21:40"],
      "21:39": ["21:41"],
      "21:40": ["21:41", "21:42", "21:42a", "21:42b", "21:42c", "21:42d"],
      "21:41": ["21:43"],
      "21:42": ["21:44"],
      "21:43": ["21:45"],
      "24:4": ["24:3", "24:4"],
      "24:6": ["24:5", "24:6"],
    };
    return josh[ref];
  }
  if (book === "ps") {
    // Psalms (every leaf's text and margin compared): Holmes-Parsons give no
    // number to a title, filed here as c:0, so their verses run one or two
    // behind ours where the title is a verse of its own. The second half of
    // Ps 113, printed 1-18 again, is filed as 113:9-26. The verses in the table
    // begin or end elsewhere; every other verse is held to itself.
    const [c, v] = ref.split(":").map(Number);
    const verses: Readonly<Record<string, readonly string[]>> = {
      "9:29": ["9:30", "9:31"],
      "12:5": ["12:6"],
      "12:6": ["12:6"],
      "16:3": ["16:3", "16:4"],
      "17:0": ["17:1", "17:2"],
      "18:4": ["18:5", "18:6"],
      "21:11": ["21:11", "21:12"],
      "33:19": ["33:20", "33:21"],
      "40:6": ["40:7", "40:8"],
      "41:6": ["41:6", "41:7"],
      "43:7": ["43:7"],
      "44:4": ["44:4", "44:5"],
      "44:14": ["44:14", "44:15"],
      "54:5": ["54:5"],
      "63:2": ["63:2"],
      "64:8": ["64:8", "64:9"],
      "67:4": ["67:5", "67:6"],
      "68:17": ["68:17", "68:18"],
      "70:19": ["70:18", "70:19"],
      "71:3": ["71:3", "71:4"],
      "73:5": ["73:4", "73:5"],
      "75:11": ["75:12", "75:13"],
      "76:5": ["76:6", "76:7"],
      "89:12": ["89:11", "89:12"],
      "89:15": ["89:14", "89:15"],
      "91:14": ["91:15", "91:16"],
      "94:3": ["94:3", "94:4"],
      "94:7": ["94:7", "94:8"],
      "98:5": ["98:5", "98:6"],
      "100:1": ["100:1", "100:2"],
      "100:4": ["100:3", "100:4"],
      "101:24": ["101:24", "101:25"],
      "103:26": ["103:25", "103:26"],
      "115:14": ["115:4"],
      "117:4": ["117:3"],
      "118:51": ["118:50"],
      "118:95": ["118:94", "118:95"],
      "121:6": ["121:5", "121:6"],
      "129:7": ["129:6", "129:7"],
      "133:1": ["133:1", "133:2"],
      "135:23": ["135:22"],
      "138:12": ["138:11", "138:12"],
      "142:3": ["142:2", "142:3"],
      "144:13": ["144:13", "144:14"],
      "145:8": ["145:7", "145:8"],
    };
    if (verses[ref]) return verses[ref];
    const titled = new Set([
      3, 4, 5, 6, 7, 8, 9, 11, 12, 17, 18, 19, 20, 21, 29, 30, 33, 35, 37, 38, 39, 40, 41, 43, 44,
      45, 46, 47, 48, 52, 54, 55, 56, 57, 58, 60, 61, 62, 63, 64, 66, 67, 68, 69, 74, 75, 76, 79,
      80, 82, 83, 84, 87, 88, 91, 101, 107, 139, 141,
    ]);
    const shift = titled.has(c) ? 1 : [50, 51, 53, 59].includes(c) ? 2 : 0;
    if (v === 0) return shift === 2 ? [`${c}:1`, `${c}:2`] : [`${c}:1`];
    if (c === 10 && v >= 2) return [`10:${v - 1}`];
    if (c === 115) return [`115:${v - 9}`];
    if (c === 147) return [`147:${v - 11}`];
    return [`${c}:${v + shift}`];
  }
  if (book === "gen") {
    // Genesis (every note's numeral compared): whole verses differ in chapters
    // 3 and 6 (one ahead of ours) and from 36:44 to 37:35 (one behind). Its
    // 31:46-52 and 35:16, 21 stand in another order, our text lacks its 31:51,
    // and the rest below begin or end elsewhere. Where the margin of the text
    // and the notes disagree (30:39-42, 37:28-32), the notes are followed.
    // Every other verse is held to itself: the search next door hid errors.
    const [c, v] = ref.split(":").map(Number);
    if ((c === 3 || c === 6) && v >= 2) return [`${c}:${v - 1}`];
    if (c === 37 && v <= 35) return [`37:${v + 1}`];
    const verses: Readonly<Record<string, readonly string[]>> = {
      "3:1": ["2:25"],
      "6:1": ["5:32"],
      "8:3": ["8:3", "8:4"],
      "8:4": ["8:5"],
      "8:5": ["8:5"],
      "22:3": ["22:3", "22:4"],
      "23:5": ["23:5", "23:6"],
      "23:15": ["23:14", "23:15"],
      "24:18": ["24:18", "24:19"],
      "24:26": ["24:25"],
      "24:27": ["24:26", "24:27"],
      "27:44": ["27:44", "27:45"],
      "30:9": ["30:9", "30:10"],
      "31:46": ["31:46", "31:48a"],
      "31:48": ["31:51", "31:52a", "31:48b"],
      "31:50": ["31:50a"],
      "31:51": [],
      "31:52": ["31:52b"],
      "35:16": ["35:21", "35:16"],
      "35:21": ["35:22"],
      "36:44": ["37:1", "37:2"],
      "44:5": ["44:4", "44:5"],
      "47:4": ["47:4", "47:5", "47:6"],
      "47:5": ["47:6"],
      "47:6": ["47:6"],
      "49:24": ["49:24", "49:25"],
      "49:25": ["49:25"],
    };
    return verses[ref] ?? [ref];
  }
  if (book === "deut") {
    // Deuteronomy (every page's margins compared): the numbers differ only in
    // 14:14-28 (ours are one ahead), chapter 24 (its 24:1-2 are our 23:25 and
    // 23:24, its 24:3-24 our 24:1-22) and 32:1; eight verses begin or end
    // elsewhere. Every other verse is held to itself, as in Exodus.
    const [c, v] = ref.split(":").map(Number);
    if (c === 14 && v >= 14) return [`14:${v + 1}`];
    if (c === 24 && v >= 3) return [`24:${v - 2}`];
    const verses: Readonly<Record<string, readonly string[]>> = {
      "2:24": ["2:24", "2:25"],
      "4:29": ["4:29", "4:30"],
      "4:34": ["4:34", "4:35"],
      "6:3": ["6:3", "6:4"],
      "18:11": ["18:10", "18:11"],
      "20:15": ["20:15", "20:16"],
      "24:1": ["23:25"],
      "24:2": ["23:24"],
      "25:3": ["25:2", "25:3"],
      "29:8": ["29:7", "29:8"],
      "32:1": ["31:30", "32:1"],
    };
    return verses[ref] ?? [ref];
  }
  if (book === "exod") {
    // Exodus (every page's margins compared): the same order as ours, but its
    // numbers run straight on where ours keep the common ones, in chapters 20,
    // 21, 25, 28 and 35-40. Every other verse is held to itself: a neighbor
    // had the lemma's word three times in the trial (19:18, 30:8, 31:18), and
    // was wrong each time.
    const [c, v] = ref.split(":").map(Number);
    const run = EXODUS_RUNS.find(([rc, first, last]) => c === rc && v >= first && v <= last);
    return run ? [`${run[3]}:${v + run[4]}`] : (EXODUS[ref] ?? [ref]);
  }
  if (book === "num") {
    // Numbers (every page's margins compared): the same order as ours, but its
    // numbers run straight on where ours keep the common ones: Gad in chapter
    // 1, the ark's verses in 10, the tribes in 26. Its 12 ends a verse before
    // ours and its 29 a verse before ours. Its 3:28, 14:3, 15:14, 15:19,
    // 21:8, 21:17, 22:32, 23:4 and 35:15 begin at our last verse's end or run
    // on into our next. Its 15:10, 16:14 and 16:37 divide otherwise than ours
    // too, but mapping them gains no lemma. The verses mapped to themselves
    // have words of ours that stand only in the next or last verse.
    const verses: Readonly<Record<string, readonly string[]>> = {
      "1:36": ["1:24"],
      "1:37": ["1:25"],
      "2:31": ["2:31"],
      "3:28": ["3:27", "3:28"],
      "5:10": ["5:10"],
      "6:18": ["6:18"],
      "10:34": ["10:35"],
      "10:35": ["10:36"],
      "10:36": ["10:34"],
      "13:1": ["12:16"],
      "14:3": ["14:2", "14:3"],
      "15:14": ["15:14", "15:15"],
      "15:19": ["15:19", "15:20"],
      "17:8": ["17:8"],
      "21:8": ["21:7", "21:8"],
      "21:17": ["21:17", "21:18"],
      "21:19": ["21:19", "21:20"],
      "21:20": ["21:21"],
      "21:21": ["21:22"],
      "21:22": ["21:22"],
      "22:23": ["22:23"],
      "22:32": ["22:32", "22:33"],
      "23:4": ["23:3", "23:4"],
      "26:51": ["26:51"],
      "30:1": ["29:40"],
      "31:11": ["31:11"],
      "31:18": ["31:18"],
      "31:33": ["31:33"],
      "31:44": ["31:44"],
      "33:20": ["33:20"],
      "34:7": ["34:7"],
      "35:15": ["35:14", "35:15"],
      "36:1": ["36:1"],
    };
    if (verses[ref] !== undefined) return verses[ref];
    const [c, v] = ref.split(":").map(Number);
    if (c === 13 || c === 30) return [`${c}:${v - 1}`];
    if (c === 1) return v > 23 && v < 36 ? [`1:${v + 2}`] : undefined;
    if (c !== 26 || v < 15 || v > 47) return undefined;
    if (v < 24) return [`26:${v + 4}`];
    if (v < 28) return [`26:${v - 9}`];
    return [`26:${v < 32 ? v + 16 : v - 4}`];
  }
  if (book === "jer") {
    // Jeremiah: it prints the chapters in our order (the Greek one) but from
    // 25:34 to the end of 51 numbers them as the Greek does, where we give
    // the Hebrew numbers; the verses in them are mostly the Hebrew ones. A
    // second LI. 1-5 (our 45:1-5) is filed as 51:31-35, and 29:7 holds two
    // notes VII (our 47:7 and 49:7). VERSES are where a verse's bounds or
    // number differ too.
    const verses: Readonly<Record<string, readonly string[]>> = {
      "2:1": ["2:2"],
      "2:17": ["2:16", "2:17"],
      "2:37": ["2:36"],
      "5:17": ["5:16", "5:17"],
      "7:1": ["7:2"],
      "7:27": ["7:28"],
      "8:10": ["8:10", "8:13"],
      "10:5": ["10:4", "10:5a", "10:5b"],
      "23:6": ["23:6", "23:9"],
      "23:28": ["23:28", "23:29"],
      "25:34": ["49:34a"],
      "26:1": ["49:34b"],
      "26:22": ["46:22", "46:23"],
      "27:21": ["50:20", "50:21"],
      "29:6": ["47:5", "47:6"],
      "29:7": ["47:7", "49:7"],
      "32:19": ["25:19", "25:20"],
      "34:14": ["27:14", "27:15"],
      "34:18": ["27:18", "27:19"],
      "37:7": ["30:7", "30:8"],
      "37:15": ["30:16"],
      "39:21": ["32:21", "32:22"],
      "51:11": ["44:11", "44:12"],
    };
    if (verses[ref] !== undefined) return verses[ref];
    const [c, v] = ref.split(":").map(Number);
    if (c === 25) return v > 34 ? [`49:${v}`] : undefined; // Elam
    if (c === 26) return [`46:${v}`]; // Egypt
    if (c === 27 || c === 28) return [`${c + 23}:${v}`]; // Babylon
    if (c === 29) return [`${v > 7 ? 49 : 47}:${v}`]; // Edom, the Philistines
    if (c === 30) return [`49:${v}`]; // Ammon, Kedar, Damascus
    if (c === 31) return [`48:${v}`]; // Moab
    if (c === 51 && v > 30) return [`45:${v - 30}`]; // Baruch
    return c >= 32 && c <= 51 ? [`${c - 7}:${v}`] : undefined;
  }
  if (book === "isa") {
    // Isaiah (margins of every page compared). It prints no 3:22-23 and no
    // 40:7: its 3:21 runs from our 3:20 to 3:23 and its 40:8 holds our 40:7.
    // Its 23:17 and 41:14 begin at our last verse's end. Its 45:23 is the
    // start of ours, so its 45:24-26 are our 45:23-25. Its 1:12, 1:26, 3:9,
    // 8:2, 9:15, 10:17, 10:23, 14:1, 14:20, 17:3, 24:16, 32:14, 44:9, 45:9,
    // 46:1, 51:10 and 53:11 divide otherwise than ours too, but mapping them
    // gains no lemma.
    const isa: Readonly<Record<string, readonly string[]>> = {
      "3:21": ["3:20", "3:21", "3:22", "3:23"],
      "23:17": ["23:16", "23:17"],
      "40:8": ["40:7", "40:8"],
      "41:14": ["41:13", "41:14"],
      "45:24": ["45:23"],
      "45:25": ["45:24"],
      "45:26": ["45:25"],
    };
    return isa[ref];
  }
  if (book === "ezek") {
    // Ezekiel (margins of every page compared): its 2:1 begins at Αὕτη ἡ
    // ὅρασις (our 1:28's end). Its chapter 7 runs 1, 2, 3, 7, 8, 9, 3, 4, 5,
    // 10, in our order of verses; the first 3 is our 7:6 (filed there with
    // `hp-ref:`), and its 7:5 is our 7:10's start (Ἰδοὺ τὸ πέρας ἥκει). Its
    // 12:1 holds our 12:2 (it numbers no 2), its 27:18 runs on through ἔδωκαν
    // (our 27:19) and its 46:2 through ἕως ἑσπέρας (our 46:3). Its 32:19
    // begins at our 32:20, its 32:20 at τίνος κρείττων εἶ, and its 32:23 at
    // καὶ ἡ ταφὴ αὐτῶν (our 32:22). It prints no 33:25-26: its 33:27 begins at
    // our 33:25. Its 40:29 and 40:30 are both our 40:29. Its 14:22 and 27:9
    // have words of ours that stand only in the next or last verse, so they
    // are held to their own verse. Its 12:4, 21:19, 24:13, 27:32, 41:23, 46:22
    // and 47:4 divide otherwise than ours too, but mapping them gains no lemma.
    const ezek: Readonly<Record<string, readonly string[]>> = {
      "2:1": ["1:28", "2:1"],
      "7:5": ["7:10"],
      "12:1": ["12:1", "12:2"],
      "14:22": ["14:22"],
      "27:9": ["27:9"],
      "27:18": ["27:18", "27:19"],
      "32:19": ["32:20", "32:21"],
      "32:20": ["32:21"],
      "32:23": ["32:22", "32:23"],
      "33:27": ["33:25", "33:27"],
      "40:30": ["40:29"],
      "46:2": ["46:2", "46:3"],
    };
    return ezek[ref];
  }
  // The Twelve (margins of every page compared): in each chapter below one
  // verse of ours is two of H-P's, or one of H-P's starts the next chapter,
  // so from the joined verse on H-P's number is ours + 1. Hos 6:2 begins
  // Ὅτι αὐτὸς ἥρπακε (our 6:1's end), 6:3 Ὑγιάσει; Hos 14:1 Ἀφανισθήσεται
  // Σαμάρεια is our 13:16; Amos 6:10 begins Καὶ ὑπολειφθήσονται οἱ
  // κατάλοιποι (our 6:9's end), 6:11 Καὶ ἐρεῖ, Οὐκ ἔτι (inside our 6:10, so
  // our 6:10 alone); Jonah 2:1 Καὶ προσέταξε Κύριος κήτει is our 1:17; Hag
  // 2:1 Τῇ τετράδι καὶ εἰκάδι is our 1:15; Zech 3:3 begins Ἐπιτιμήσαι Κύριος
  // ἐν σοί (inside our 3:2). Malachi 4 prints 1, 2, 3, 5, 6, 4 as we do.
  const twelve: Readonly<Record<string, readonly [string, readonly string[]]>> = {
    "hos 6": ["6:2", ["6:1"]],
    "hos 14": ["14:1", ["13:16"]],
    "amos 6": ["6:10", ["6:9", "6:10"]],
    "jonah 2": ["2:1", ["1:17"]],
    "hag 2": ["2:1", ["1:15"]],
    "zech 3": ["3:3", ["3:2"]],
  };
  const [tc, tv] = ref.split(":").map(Number);
  const shift = twelve[`${book} ${tc}`];
  if (shift) {
    const [first, joined] = shift;
    const fv = Number(first.split(":")[1]);
    if (tv < fv) return undefined;
    return tv === fv ? joined : [`${tc}:${tv - 1}`];
  }
  if (book !== "3kgdms") return undefined;
  if (ref === "3:1") return [..."abcdefghiklmno"].map((l) => `2:35${l}`);
  const [c, v] = ref.split(":");
  return c === "20" ? [`21:${v}`] : c === "21" ? [`20:${v}`] : undefined;
}

/** What a reading does to our words MATCHED: `ROWS_HEADER`'s kind. */
export function kindOf(op: NoteLine["op"], reading: string, matched: string): string {
  if (op === "om") return "omission";
  if (op === "pr" || op === "+") return "addition";
  const [r, m] = [letters(reading), letters(matched)];
  if (r === m) return "agrees";
  return r.split(" ").sort().join(" ") === m.split(" ").sort().join(" ")
    ? "transposition"
    : "substitution";
}

/** Our words of each verse of a book (`c:v` to its words), from data/greek. */
export function readVerseWords(book: BookRow): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const l of readLines(`data/greek/${bookFileStem(book)}.tsv`).slice(1)) {
    const [ref, , , word] = splitTab(l);
    const cv = ref.split(".").slice(1).join(":");
    m.set(cv, [...(m.get(cv) ?? []), word]);
  }
  return m;
}

/** A lemma not our text: where it was matched by spelling, or not at all. */
export interface Mismatch {
  readonly leaf: number;
  readonly ref: string;
  readonly lemma: string;
  readonly matched: string;
  readonly status: string;
}

/**
 * The rows (`ROWS_HEADER`, without it) of one book's notes FILES (leaf and
 * text, in leaf order), matched to VERSES, and every lemma that is not our
 * text. `line` is the verse's place among the leaf's verses, `note` the
 * lemma's among the verse's notes; a note's readings share both. The
 * witnesses in FLAGGED (`readFlags`) have the status `interpreter`; an entry
 * that matches no row throws.
 */
export function hpRows(
  book: string,
  files: readonly { leaf: number; text: string }[],
  verses: ReadonlyMap<string, readonly string[]>,
  flagged: readonly NoteLine[] = []
): { rows: string[][]; mismatches: Mismatch[] } {
  const flags = new Set(flagged.flatMap((n) => n.witnesses.map((w) => witnessKey(n, w))));
  const matched = new Set<string>();
  const rows: string[][] = [];
  const mismatches: Mismatch[] = [];
  // The previous note's place in the same Holmes–Parsons verse, across
  // leaves (`locate`'s AFTER), for the books in ORDERED.
  let placed: { ref: string; at: Place | "start" } = { ref: "", at: "start" };
  for (const { leaf, text } of files) {
    let line = 0;
    let note = 0;
    let prev = null as { ref: string; lemma: string; at: string } | null;
    let lemmaSpan: [number, number] | null = null;
    let common = "";
    let status = "ok";
    for (const n of parseNotes(text, `${book} leaf ${leaf}`)) {
      if (
        book === "2esd" &&
        leaf <= LAST_NEHEMIAH_LEAF &&
        leaf >= NEHEMIAH_LEAF !== Number(n.ref.split(":")[0]) > 10
      )
        throw new Error(
          `2esd leaf ${leaf}: ref ${n.ref} on ${leaf >= NEHEMIAH_LEAF ? "a Nehemiah leaf: write our chapter, Nehemiah's plus 10" : "an Ezra leaf: Ezra's chapters are 1-10"}`
        );
      if (prev?.ref !== n.ref) [line, note] = [line + 1, 0];
      if (prev?.ref !== n.ref || prev.lemma !== n.lemma) {
        if (placed.ref !== n.ref) placed = { ref: n.ref, at: "start" };
        const l = locate(
          n.lemma,
          n.ref,
          verses,
          sixtineRefs(book, n.ref),
          ORDERED.has(book) ? placed.at : undefined
        );
        if (!("fail" in l)) placed = { ref: n.ref, at: l };
        [lemmaSpan, common, status] = "fail" in l ? [null, "", l.fail] : [l.span, l.ref, "ok"];
        const ws = verses.get(common) ?? [];
        const ours = lemmaSpan ? ws.slice(lemmaSpan[0] - 1, lemmaSpan[1]).join(" ") : "";
        if (
          !lemmaSpan ||
          !sameVerse(common, n.ref) ||
          (n.lemma !== "Tot. com." &&
            letters(ours) !== letters(n.lemma.replace(/\s+[0-9]+°$/u, "")))
        )
          mismatches.push({
            leaf,
            ref: n.ref,
            lemma: n.lemma,
            matched: ours,
            status: lemmaSpan
              ? sameVerse(common, n.ref)
                ? "spelling"
                : `verse ${common}`
              : status,
          });
      }
      const words = verses.get(common) ?? [];
      // An omission of part of the lemma (`καὶ ἐγένετο 2°] ∧ και`) is on
      // those words only, a note of its own.
      const part =
        lemmaSpan && n.op === "om" && n.reading
          ? matchLemma(n.reading.split(/\s+/u), words.slice(lemmaSpan[0] - 1, lemmaSpan[1]))
          : null;
      const span: [number, number] | null =
        part && !("fail" in part) && part.spans.length === 1 && lemmaSpan
          ? [lemmaSpan[0] + part.spans[0][0] - 1, lemmaSpan[0] + part.spans[0][1] - 1]
          : lemmaSpan;
      const at = span ? span.join("-") : "";
      if (prev?.ref !== n.ref || prev.lemma !== n.lemma || prev.at !== at) note += 1;
      prev = { ref: n.ref, lemma: n.lemma, at };
      const ours = span ? words.slice(span[0] - 1, span[1]).join(" ") : "";
      for (const w of n.witnesses) {
        const key = witnessKey(n, w);
        if (flags.has(key)) matched.add(key);
        rows.push([
          book,
          n.ref,
          String(leaf),
          String(line),
          String(note),
          n.lemma,
          span ? common : "",
          span ? (span[0] === span[1] ? `${span[0]}` : `${span[0]}-${span[1]}`) : "",
          ours,
          w,
          span
            ? kindOf(n.op, n.reading, ours)
            : n.op === "om"
              ? "omission"
              : n.op
                ? "addition"
                : "substitution",
          n.op,
          n.reading,
          n.marks,
          flags.has(key) ? "interpreter" : status,
        ]);
      }
    }
  }
  const stale = [...flags].filter((k) => !matched.has(k));
  if (stale.length > 0)
    throw new Error(
      `${FLAGS}: ${book}: an entry matches no row (ref, lemma, op, reading, witness must be as in ${HP}/notes/${book}/): ${stale.join("; ")}`
    );
  return { rows, mismatches };
}

/**
 * Notes FILES (`v<vol>-<leaf>.tsv`) by leaf, in leaf order. A page the cited
 * copy lacks, read from copy B (`v3-0095-b14.tsv`: copy B page 14, after
 * leaf 95), is joined to the leaf before it, after the leaf's own notes.
 */
export function joinNotesFiles(
  files: readonly { name: string; text: string }[]
): { leaf: number; text: string }[] {
  const parts = files
    .flatMap(({ name, text }) => {
      const m = /^v[0-9]+-([0-9]+)(?:-b([0-9]+))?\.tsv$/u.exec(name);
      return m ? [{ leaf: Number(m[1]), page: Number(m[2] ?? 0), text }] : [];
    })
    .sort((a, b) => a.leaf - b.leaf || a.page - b.page);
  return parts
    .filter((p, i) => parts[i - 1]?.leaf !== p.leaf)
    .map(({ leaf }) => ({
      leaf,
      text: parts
        .filter((p) => p.leaf === leaf)
        .map((p, i) => (i === 0 ? p.text : p.text.replace(`${NOTES_HEADER}\n`, "")))
        .join("\n"),
    }));
}

/** A book's notes files, in leaf order. */
export function notesFiles(id: string): { leaf: number; text: string }[] {
  const dir = `${HP}/notes/${id}`;
  if (!existsSync(dir)) return [];
  return joinNotesFiles(
    readdirSync(dir).map((name) => ({ name, text: readText(`${dir}/${name}`) }))
  );
}

/** The rows file's path for BOOK. */
export const rowsPath = (book: BookRow): string => `${HP}/${bookFileStem(book)}.tsv`;

/** The text of BOOK's rows file, and its mismatches. */
export function rowsText(book: BookRow): { text: string; mismatches: Mismatch[] } {
  const id = bookField(book, "id");
  const { rows, mismatches } = hpRows(id, notesFiles(id), readVerseWords(book), readFlags(id));
  return {
    text: [ROWS_HEADER, ...rows.map((r) => r.join("\t"))].map((l) => l + "\n").join(""),
    mismatches,
  };
}

const USAGE = `usage: npm run gsb:holmes-parsons -- rows|check BOOK

  rows BOOK    write ${HP}/NN-<id>.tsv from ${HP}/notes/<id>/, and list every
               lemma that is not our text (Holmes-Parsons prints the Sixtine);
               the readings in ${FLAGS} get the status
               interpreter, and an entry there that matches no row fails
  check BOOK   fail where the committed rows file is stale (run rows BOOK to fix)

BOOK is a book id from data/books.tsv with notes written (e.g. ruth).
The notes format and method: ${HP}/README.md.
`;

export function main(argv: readonly string[]): { stdout: string; stderr: string; code: number } {
  const [cmd, id] = argv;
  if (cmd === undefined || cmd === "-h" || cmd === "--help")
    return { stdout: USAGE, stderr: "", code: cmd === undefined ? 2 : 0 };
  const book = readBooks().find((b) => bookField(b, "id") === id);
  if ((cmd !== "rows" && cmd !== "check") || !book)
    return {
      stdout: "",
      stderr: `${!book ? `unknown book ${id ?? "(none)"}: give a book id from data/books.tsv\n` : ""}${USAGE}`,
      code: 2,
    };
  if (notesFiles(id).length === 0)
    return {
      stdout: "",
      stderr: `no notes for ${id}: write ${HP}/notes/${id}/v<vol>-<leaf>.tsv first (${HP}/README.md)\n`,
      code: 1,
    };
  const { text, mismatches } = rowsText(book);
  const result = writeIfChanged(rowsPath(book), text, cmd === "check");
  if (result === "stale")
    return {
      stdout: "",
      stderr: `${rowsPath(book)} is stale: run npm run gsb:holmes-parsons -- rows ${id}\n`,
      code: 1,
    };
  const report = mismatches.map(
    (m) => `${m.leaf}\t${m.ref}\t${m.status}\t${m.lemma}\t${m.matched || "-"}\n`
  );
  return {
    stdout:
      `${rowsPath(book)}: ${result}, ${text.split("\n").length - 2} rows\n` +
      `lemmas not our text (leaf, ref, status, Holmes-Parsons lemma, our words): ${report.length}\n` +
      report.join(""),
    stderr: "",
    code: 0,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.chdir(join(dirname(fileURLToPath(import.meta.url)), "..", ".."));
  const { stdout, stderr, code } = main(process.argv.slice(2));
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exitCode = code;
}
