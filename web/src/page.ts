// What each prerendered page is rendered from. web/prerender.ts builds one
// Page per URL, renders it on the server, and embeds it as window.__PAGE__ so
// the browser hydrates the same tree. A new kind of page adds a variant here
// and a case in Page.tsx.
import type { Group } from "../../src/council/alignment";
import type { Layer } from "../../src/council/anchors";
import type { Precedent, Suggestion } from "../../src/council/suggestions";
import type { Stats } from "./stats";

/** A chapter as a link: its address and its name ("Genesis 1"). */
export interface ChapterLink {
  href: string;
  title: string;
  /** The chapter's own label: "1". */
  label: string;
}

export interface Book {
  slug: string;
  href: string;
  english: string;
  greek: string;
  /** A second Greek text shown for comparison only (Sinaiticus Tobit). */
  comparison: boolean;
  notes: string | null;
  /** In printed order; empty while the book's Greek is not yet transcribed. */
  chapters: ChapterLink[];
}

export interface Verse {
  kind: "verse";
  /** "gen.1.1", as in data/ and gsb.sqlite; the council's tables key on it. */
  ref: string;
  /** The element id: the English Bible verse's, as on the KJV and BSB pages ("psalm-23-1"); see verseNumbers. */
  anchor: string;
  /** Its ids in the other numberings, where they differ ("lxx-psalm-22-1"). */
  anchors?: string[];
  verse: string;
  /** Its other numbers, shown small beside its own where they differ (#67). */
  numbers?: OtherNumbers;
  greek: string;
  /** The literal English; null while the verse is not yet translated. */
  english: string | null;
  /** The readable English; null where the council has not accepted it yet. */
  readable: string | null;
  draft: boolean;
  /** Where the Greek is set as poetry (Psalms): the word (n) each printed line starts at, and its kind. */
  lines?: Line[];
}

/** A printed line of poetry: `S` at the left edge, `S1` indented, `T` a line of a psalm's title. */
export interface Line {
  n: number;
  kind: "S" | "S1" | "T";
}

/** A verse whose lines are all title lines: a psalm's superscription. */
export const isTitle = (v: { lines?: Line[] }): boolean =>
  !!v.lines && v.lines.every((l) => l.kind === "T");

/** A verse's number in English Bibles and in Swete's Septuagint, where it differs from its own. */
export interface OtherNumbers {
  /** "23:1" (Psalm 22:2), "11:2" (Esther 1:1a). */
  english?: string;
  /** "32:1" (Jeremiah 25:15), "A:1" (Esther 1:1a). */
  lxx?: string;
}

/**
 * A verse's ids and other numbers (#67) from its book's SLUG, its REF
 * ("ps.22.2"), Swete's own number SWETE ("22:2", where the verse begins) and
 * its English one ENGLISH ("psalm.23.1"; null where English Bibles have no
 * such verse). The id is the English one, `psalm-23-1`, so links made for
 * the KJV and BSB pages land on the same verse; Swete's number adds
 * `lxx-psalm-22-2` where it differs, and a verse with no English number has
 * only that. A ref that is neither (Esther's additions, `esther-1-1a`) is an
 * id too. Swete's number names no half or lettered verse, so it differs only
 * where its chapter or verse number does (not for 3 Kgdms 2:35a).
 */
export function verseNumbers(
  slug: string,
  ref: string,
  swete: string | null,
  english: string | null
): { anchor: string; anchors?: string[]; numbers?: OtherNumbers } {
  const own = ref.split(".").slice(1).join(":");
  const base = (cv: string) => /^[^:]+:[0-9]+/.exec(cv)?.[0] ?? cv;
  const id = (cv: string) => `${slug}-${cv.toLowerCase().replace(":", "-")}`;
  const eng = english?.split(".");
  const engCv = eng ? `${eng[1]}:${eng[2]}` : null;
  const lxxId =
    swete !== null && (engCv === null || swete !== base(engCv) || eng?.[0] !== slug)
      ? `lxx-${id(swete)}`
      : null;
  const anchor = english ? english.replaceAll(".", "-") : (lxxId ?? id(own));
  const anchors = [lxxId, base(own) !== swete && own !== engCv ? id(own) : null].filter(
    (a): a is string => a !== null && a !== anchor
  );
  const numbers: OtherNumbers = {
    ...(engCv !== null && engCv !== own && { english: engCv }),
    ...(swete !== null && swete !== base(own) && { lxx: swete }),
  };
  return {
    anchor,
    ...(anchors.length > 0 && { anchors }),
    ...(Object.keys(numbers).length > 0 && { numbers }),
  };
}

/** Where Swete prints other chapters inside this one (Jeremiah 25:13, then 49:34). */
export interface Interruption {
  kind: "interruption";
  chapters: ChapterLink[];
}

export interface Chapter {
  book: Pick<Book, "slug" | "href" | "english">;
  label: string;
  title: string;
  /** Its number in English Bibles where that differs: "Hebrew 23" (Psalm 22), "Nehemiah 4" (2 Esdras 14). */
  alt?: string;
  items: (Verse | Interruption)[];
  prev: ChapterLink | null;
  next: ChapterLink | null;
}

/** One Greek word of the study edition, with what its popup shows. Empty fields are left out. */
export interface StudyWord {
  n: number;
  pre?: string;
  word: string;
  post?: string;
  /** The English printed under the word: its literal segment's, on the segment's last Greek word. */
  gloss?: string;
  /** The English of the segment the word is translated in ("the heaven" for τὸν). */
  english?: string;
  /** The lemma the literal layer used, a key of StudyChapter.lemmas. */
  lemma?: string;
  /** Robinson code, a key of StudyChapter.parses. */
  tag?: string;
  /** The concordance sense used here (glosses.sense). */
  sense?: string;
  /** The word's audio file under AUDIO, and its IPA. */
  audio?: string;
  ipa?: string;
  /** Facts about the printed word in reader words ("Printed in capitals in Swete"). */
  notes?: string[];
}

export interface Sense {
  sense: string;
  /** '' when English leaves the word unrendered. */
  gloss: string;
  why: string;
}

export interface Lemma {
  /** The concordance's senses, the default first. */
  senses: Sense[];
  /** Dodson's brief gloss, when the lemma has a Strong's number. */
  lexicon?: string;
  audio?: string;
  ipa?: string;
}

/** A word where our text is not Swete's (#452): one of his left out or corrected (SWETE), or one put in (null). */
export interface Departure {
  n: number;
  status: "omitted" | "added" | "corrected";
  swete: string | null;
  /** The rule of data/README.md, "Our text" (`#222 rule 2`), and the manuscripts it rests on, as printed. */
  rule: string;
  witness: string;
}

/** "A, F and ℵ". */
export const listed = (xs: readonly string[]) =>
  xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;

/** Every manuscript in WITNESSES (`19 108 82`), once each: those with a number by it, then the rest. */
export const manuscriptsOf = (witnesses: readonly string[]) =>
  [...new Set(witnesses.flatMap((w) => w.split(" ").filter(Boolean)))].sort(
    (a, b) => (Number(a) || Infinity) - (Number(b) || Infinity) || a.localeCompare(b)
  );

export interface StudyVerse {
  kind: "verse";
  ref: string;
  anchor: string;
  anchors?: string[];
  verse: string;
  numbers?: OtherNumbers;
  english: string | null;
  readable: string | null;
  draft: boolean;
  lines?: Line[];
  /** Our text's words; none where it does not have the verse (#452). */
  words: StudyWord[];
  /** Where our text is not Swete's, which the notes and the compare view are on. */
  departures?: Departure[];
  /** The literal English cut into segments, each with the Greek words (n) it translates. */
  segments: { text: string; ns: number[] }[];
  /** The readable English cut the same way, where it is aligned to the Greek. */
  readableSegments?: { text: string; ns: number[] }[];
  /** Where other manuscripts read otherwise (#217): Swete's apparatus notes on this verse. */
  variants?: Variant[];
  /** Which manuscripts Swete's apparatus covers here (#217); absent where it is not loaded. */
  coverage?: Coverage;
  /**
   * Brooke–McLean's Greek manuscripts on this verse (#219): its notes where
   * its book is gathered (none where they record no variant), null where the
   * book is in its public-domain parts but not gathered yet, absent where the
   * edition does not cover it.
   */
  brookeMcLean?: Variant[] | null;
  /**
   * The manuscripts Brooke–McLean prints above its notes on this verse's
   * pages, extant on the whole of each (#217) and not said to omit the verse
   * (#445): one it doesn't cite reads as printed. Absent where none of its
   * notes falls on the verse.
   */
  brookeMcLeanExtant?: string[];
  /** The manuscripts its notes say omit the whole verse (#445). */
  brookeMcLeanLacking?: string[];
  /** Each witness's family on this verse (#217, rule 21), by its compare-view id (`B`, `bm:o`, `hp:19`). */
  families?: Record<string, string>;
  /** Holmes–Parsons's Greek manuscripts and Fathers on this verse (#220), the same way. */
  holmesParsons?: Variant[] | null;
}

/**
 * A verse's manuscripts in Swete's apparatus: the one he prints (`text`),
 * those his margin says the notes collate (null where the margin siglum is
 * not written), and those collated elsewhere in the book but not on this page.
 */
export interface Coverage {
  text: string;
  collated: string[] | null;
  lacking: string[];
  /** Notes Swete prints on this verse that aren't placed on its words (#217). */
  unplaced?: number;
}

/**
 * One note of Swete's apparatus on words FROM..TO of a verse: each reading
 * in his notation (`om`, `pr X` adds before, `+ X` adds after, `=` reads our
 * text, else the words read instead) with the witnesses that read it.
 */
export interface Variant {
  from: number;
  to: number;
  /**
   * FULL: the reading in full words, where Swete abbreviates it (#272); null
   * where our words don't complete it. Absent where he prints it in full.
   */
  readings: [reading: string, witnesses: string[], full?: string | null][];
}

export interface StudyChapter extends Omit<Chapter, "items"> {
  /** The same chapter in the reading text. */
  readHref: string;
  items: (StudyVerse | Interruption)[];
  lemmas: Record<string, Lemma>;
  /** Each Robinson code in the chapter, decoded ("Verb, aorist active indicative, 3rd person singular"). */
  parses: Record<string, string>;
}

/** One lemma in the concordance: its senses, the forms it takes and the verses it is in. */
export interface LemmaEntry extends Lemma {
  lemma: string;
  /** How many words use each sense, by sense name. */
  senseUses: Record<string, number>;
  uses: number;
  /** The printed forms, the most used first. */
  forms: { form: string; uses: number }[];
  /** The verses it is in, by book in printed order, each verse once. */
  books: LemmaBook[];
}

/** A lemma's verses in one book. */
export interface LemmaBook {
  english: string;
  slug: string;
  verses: { href: string; label: string }[];
}

/** A letter of the concordance's index, with the page of its lemmas. */
export interface ConcordanceLetter {
  letter: string;
  href: string;
  lemmas: number;
}

/** A line of the concordance's index. */
export interface LemmaLink {
  lemma: string;
  href: string;
  uses: number;
  gloss?: string;
}

/** A Septuagint spelling with its audio: its most common printed form and how often it is used. */
export interface ListenWord {
  /** The key it is said and filed under (koineKey in src/gsb/koine.ts). */
  spelling: string;
  word: string;
  ipa: string;
  /** The file under AUDIO. */
  audio: string;
  uses: number;
}

/** A sound rule with the most used words that follow it. */
export interface ListenRule {
  title: string;
  note?: string;
  /** A letter rule's letters and the sound they make ("ε", "αι"; "ɛ"). */
  letters?: string[];
  sound?: string;
  examples: ListenWord[];
  /** No printed word follows the rule yet: the examples are lemmas. */
  lemmas: boolean;
}

/** The listen page (web/listen.ts). */
export interface Listen {
  vowels: ListenRule[];
  consonants: ListenRule[];
  context: ListenRule[];
  /** The most used words. */
  common: ListenWord[];
  /** How many audio files there are. */
  files: number;
  /** How espeak-ng says them (SETTINGS in src/gsb/audio.ts). */
  settings: string;
}

/** A file to download, under DATA. */
export interface DataFile {
  href: string;
  bytes: number;
}

/** A table or view of the database, with its rows (tables only) and what it holds. */
export interface DataTable {
  name: string;
  view: boolean;
  rows?: number;
  about: string;
}

/** The data page (web/data.ts). */
export interface DataInfo {
  gz: DataFile;
  schema: DataFile;
  /** The English as plain text (web/plaintext.ts). */
  txt: DataFile;
  /** The USFM, USX and USJ zips, one per format and edition that has any verses (publishUsfm in web/data.ts). */
  usfm: readonly (DataFile & { edition: string; format: string; books: number })[];
  /** The database unpacked. */
  sqliteBytes: number;
  /** meta.updated: the latest transcription date. */
  updated: string;
  tables: DataTable[];
}

export type Page =
  | { kind: "home"; stats: Stats }
  /** The reading text's book index, or with study, the study edition's. */
  | { kind: "books"; books: Book[]; study?: boolean }
  | { kind: "book"; book: Book; study?: boolean }
  | { kind: "chapter"; chapter: Chapter }
  | { kind: "study"; chapter: StudyChapter }
  | { kind: "concordance"; letters: ConcordanceLetter[] }
  /** The concordance's lemmas under one letter. */
  | { kind: "letter"; letter: string; letters: ConcordanceLetter[]; lemmas: LemmaLink[] }
  /** One concordance page: lemmas that differ only in case share it (Λίβανος, λίβανος). */
  | { kind: "lemma"; entries: LemmaEntry[] }
  /** A lemma listed by book (byBook): its verses in one book. */
  | { kind: "lemma-book"; lemma: string; book: LemmaBook }
  /** The search page, rendered by the server for each query (web/search.ts). */
  | { kind: "search"; search: Search }
  /** The pronunciation guide, static. */
  | { kind: "listen"; listen: Listen }
  /** The data download and what is in it, static. */
  | { kind: "data"; data: DataInfo }
  /** How to connect an AI assistant to the MCP endpoint, and the API under it; static. */
  | { kind: "mcp" }
  /** A council account page, rendered by the server (src/council/accounts.ts). */
  | { kind: "account"; account: Account }
  /** A review page, rendered by the server for each request (web/review.ts). */
  | { kind: "review"; review: Review }
  /** The council's progress, /review/ and /review/<slug>/ (#122), rendered by the server. */
  | { kind: "progress"; progress: Progress }
  /** The council's members, invites and reset links, for admins (src/council/members.ts). */
  | { kind: "members"; members: Members }
  /** What needs the signed-in member (#121), rendered by the server (src/council/attention.ts). */
  | { kind: "attention"; attention: Attention };

/** Who is signed in to the council, on pages the server renders. Prerendered pages have none. */
export interface Viewer {
  name: string;
  admin: boolean;
  /** How many things need them (#121); absent when it was not counted. */
  attention?: number;
}

/**
 * One thing that needs the member, linked to its verse; dates are ISO strings.
 * A thread they took part in has new comments, by WHO; their approval is on
 * vAPPROVED and vNUMBER by WHO is newer (superseded); or vNUMBER waits for
 * their approval, with APPROVALS of the council's members given.
 */
export type AttentionItem = { verse: string; href: string; at: string } & (
  | { kind: "thread"; layer: Layer; quote: string; who: string }
  | { kind: "superseded"; number: number; approved: number; who: string }
  | { kind: "waiting"; number: number; approvals: number }
  | { kind: "align"; number: number; who: string }
);

/** The needs attention page: everything at once, grouped by kind on the page. */
export interface Attention {
  /** Active members, for "3 of 5". */
  members: number;
  items: AttentionItem[];
}

/**
 * The council's account pages. Each form posts back to its own address; a
 * failed post shows it again with `error` and what was typed (never a password).
 * A form that sets a password has a second box to confirm it; `confirmError`
 * says why that box was refused (#175).
 */
export type Account =
  | { form: "sign-in"; csrf: string; name: string; error?: string }
  | {
      form: "join";
      csrf: string;
      name: string;
      invitedBy: string | null;
      /** The boxes as sent, so a refused form keeps them. */
      cc0?: boolean;
      terms?: boolean;
      error?: string;
      confirmError?: string;
      /** The field the error is about (#176). */
      invalid?: "terms";
    }
  /** A reset link's form: `name` is the member's. */
  | { form: "reset"; csrf: string; name: string; error?: string; confirmError?: string }
  /** The signed-in member's page, with sign-out. */
  | { form: "account"; csrf: string; name: string; admin: boolean }
  /** An invite or reset link that has expired or been used. */
  | { form: "gone"; link: "invite" | "reset" };

export type Role = "member" | "admin";

/** The admin page. Dates are ISO strings. */
export interface Members {
  csrf: string;
  members: {
    id: number;
    name: string;
    role: Role;
    active: boolean;
    lastSeen: string | null;
    /** Verses whose newest version is not accepted and lacks their approval; null when inactive. */
    waiting: number | null;
  }[];
  invites: { id: number; role: Role; note: string; invitedBy: string | null; expires: string }[];
  /** A link just made, shown this once: the database keeps only its hash. */
  link?:
    | { kind: "invite"; role: Role; note: string; href: string }
    | {
        kind: "reset";
        name: string;
        href: string;
      };
  /** Why the last change was refused. */
  error?: string;
}

/** The council's account addresses (src/council/accounts.ts). */
export const SIGN_IN = "/review/sign-in/";
export const SIGN_OUT = "/review/sign-out/";
export const ACCOUNT = "/review/account/";
export const MEMBERS = "/review/members/";
export const ATTENTION = "/review/attention/";
/** At least this long; mirrors src/council/auth.ts. */
export const MIN_PASSWORD = 12;

/**
 * What the council database says, as the review pages show it. Later layers
 * (versions, approvals, threads) add their state here, by verse ref.
 */
export interface Council {
  /** Active members, admins included. */
  members: number;
  /** Each verse's readable versions by ref ("gen.1.1"), oldest first; a verse with none is absent. */
  versions: Record<string, Version[]>;
  /**
   * Each verse's comment threads (#120) by ref, oldest first. Comments come
   * only on a verse's own page.
   */
  threads?: Record<string, Thread[]>;
  /** The signed-in member's CSRF token: only with it does a verse's page show the edit form. */
  csrf?: string;
  /** On a verse's page, what its address asks for and what the last save did. */
  view?: VersionView;
  /** Each verse's approvals by active members, by ref; a member approves one version of a verse. */
  approvals?: Record<string, Approval[]>;
  /** Each verse's accepted version, by ref; a verse with none is absent. */
  accepted?: Record<string, Acceptance>;
  /** On a verse's page, the active members' names, for who approves what. */
  roster?: string[];
  /** The signed-in member, with csrf. */
  you?: { name: string; admin: boolean };
  /** With csrf: whether the server can ask a model for a suggested verse (#260). */
  ai?: boolean;
  /** On a verse's page, the next verse that needs the signed-in member (Needs attention, #121). */
  next?: { title: string; href: string };
  /** On a verse's page, how the council rendered its Greek in accepted verses (#201). */
  precedents?: Precedent[];
  /** On a verse's page with precedents, a suggested first version built from them (#202). */
  suggestion?: Suggestion | null;
}

/** An active member's approval (#119). */
export interface Approval {
  member: string;
  /** The version approved. */
  number: number;
}

/** A verse's accepted version (#119): its newest acceptance. */
export interface Acceptance {
  number: number;
  /** The admin who accepted it without full approval, and their public reason; null when unanimous. */
  forced: { by: string; reason: string } | null;
  /** When, ISO 8601. */
  at: string;
}

/** A readable version (#118): never changed once saved. */
export interface Version {
  /** v1, v2, ... within the verse. */
  number: number;
  text: string;
  /** The author's display name. */
  author: string;
  /** When it was saved, ISO 8601. */
  at: string;
  /** Whether its alignment to the Greek covers every word both ways (#200): only then can it be approved. */
  aligned: boolean;
  /** Its alignment's groups (src/council/alignment.ts), on a verse's own page; none before #199. */
  groups?: Group[];
  /** Started from an AI suggestion (#260). */
  fromAi?: boolean;
}

export interface VersionView {
  /** ?v=: the version shown as the readable layer. */
  open?: number;
  /** ?from=&to=: two versions compared. */
  compare?: [number, number];
  /** After a save: the version made, and the one the member started from. */
  saved?: { number: number; base: number };
  /** After a save of the newest version's own text: nothing was saved. */
  unchanged?: number;
  /** A save that was refused, shown again with what was typed. */
  draft?: { text: string; base: number; error: string };
  /** ?layer=: the layer a new thread is to be on, picked before its words. */
  layer?: Layer;
  /**
   * A thread or a reply that was refused, shown again with what was typed: a
   * reply has THREAD, a new thread its LAYER and the words picked.
   */
  comment?: {
    thread?: number;
    layer?: Layer;
    start?: number;
    end?: number;
    body: string;
    error: string;
  };
  /** An alignment of vNUMBER that was refused, shown again with the groups sent (#200). */
  aligning?: { number: number; groups: Group[]; error: string };
  /** An approval or acceptance that was refused, with the reason that was typed. */
  refused?: { error: string; number?: number; reason?: string };
}

/**
 * A comment thread (#120): on the whole verse, or on words FIRST to LAST of
 * one layer (src/council/anchors.ts), with the words it was started on.
 */
export interface Thread {
  id: number;
  layer: Layer;
  first?: number;
  last?: number;
  /** A readable thread's version. */
  version?: number;
  /** The words as they were when the thread was started; empty for the whole verse. */
  quote: string;
  /** Who started it, and when (ISO 8601). */
  by: string;
  at: string;
  resolved?: { by: string; at: string };
  /** Oldest first, the first the one it was started with; empty on a chapter's page. */
  comments: { author: string; body: string; at: string }[];
}

/** A comment is at most this long; mirrors src/council/threads.ts. */
export const MAX_COMMENT = 4000;

/** An admin's reason for accepting without full approval is at most this long; mirrors db/migrations. */
export const MAX_REASON = 1000;

/** A version's text is at most this long; mirrors db/migrations (versions). */
export const MAX_VERSION = 2000;

/**
 * A review page: the chapter drawn as the study edition draws it, and the
 * council's state. With VERSE, the one verse opened up.
 */
export interface Review {
  chapter: StudyChapter;
  /** The verse's label ("48a", "4-5"), on a verse's own page. */
  verse?: string;
  council: Council;
}

/** Verses in a book or chapter, and where the council is with them (#122). */
export interface Tally {
  verses: number;
  /** The newest version is the accepted one, by the council or an admin. */
  accepted: number;
  /** A version, not yet accepted. The rest have no version yet. */
  inReview: number;
  /** Open threads. */
  threads: number;
}

/**
 * The progress pages: /review/ lists the books, /review/<slug>/ the book's
 * chapters. KEY is the book's slug or the chapter's label.
 */
export interface Progress {
  book?: { slug: string; english: string };
  rows: (Tally & { key: string; name: string })[];
}

/** What a search looks in: Greek words as printed, lemmas, or the English. */
export type SearchKind = "greek" | "lemma" | "english";

/** A verse found: text and matched words alternate, so odd indexes are the matches. */
export interface SearchHit {
  /** "gen.1.21" */
  ref: string;
  /** The numbers (words.n) of the Greek words that matched; none for an English search. */
  words: number[];
  href: string;
  /** "Genesis 1:21" */
  label: string;
  greek: string[];
  english: string[] | null;
}

export interface Search {
  q: string;
  in: SearchKind;
  /** Absent for an empty query. */
  results?: {
    total: number;
    /** Verses found per book, in book order. */
    books: { english: string; count: number }[];
    /** Lemma searches: the lemmas the query matched, linked to the concordance. */
    lemmas: { lemma: string; href: string }[];
    hits: SearchHit[];
    /** 1-based; `pages` is 0 when nothing was found. */
    page: number;
    pages: number;
    /** Why nothing was searched ("More than 200 lemmas start with α"). */
    note?: string;
  };
  /** The database is missing or the query failed. */
  failed?: boolean;
}

/** The reading text's URL scheme: /read/, /read/<slug>/, /read/<slug>/<chapter>/. */
export const READ = "/read/";
export const bookHref = (slug: string) => `${READ}${slug}/`;
export const chapterHref = (slug: string, label: string) =>
  `${bookHref(slug)}${label.toLowerCase()}/`;
export const chapterTitle = (english: string, label: string) => `${english} ${label}`;

/** The study edition's URL scheme: /study/<slug>/<chapter>/, beside the reading text's. */
export const STUDY = "/study/";
export const studyHref = (slug: string, label: string) => `${STUDY}${slug}/${label.toLowerCase()}/`;
/** A study chapter's data (web/prerender.ts), which its page and the review pages' word details fetch. */
export const chapterJson = (slug: string, label: string) => `${studyHref(slug, label)}chapter.json`;
/** A reading-text chapter address as the study edition's. */
export const toStudy = (readHref: string) => STUDY + readHref.slice(READ.length);
/** Where the word and lemma audio (data/audio/word/) is served. */
export const AUDIO = "/audio/word/";
/** The concordance: /concordance/ and a page per lemma. */
export const CONCORDANCE = "/concordance/";
/**
 * Every use of a lemma: /concordance/μήν%20(ii)/. Lowercased, so lemmas that
 * differ only in case share a page, as they must on a case-insensitive disk.
 * Letters stay as they are (the browser sends them percent-encoded), which
 * keeps the index's 10,000 links a third of the size; anything else is encoded.
 */
export const concordanceHref = (lemma: string) =>
  `${CONCORDANCE}${lemma.toLowerCase().replace(/[^\p{L}\p{M}()]/gu, encodeURIComponent)}/`;

/** How many verses a lemma is in. */
export const verseCount = (e: LemmaEntry) => e.books.reduce((n, b) => n + b.verses.length, 0);
/**
 * A lemma in more verses than this lists its books, and each book's verses
 * get a page of their own: only the most common words (ὁ, καί, αὐτός, ἐν,
 * κύριος, σύ, ἐγώ), whose pages with every verse were each over 300 KB.
 */
export const BY_BOOK_OVER = 5_000;
export const byBook = (e: LemmaEntry) => verseCount(e) > BY_BOOK_OVER;
/** A lemma's verses in one book: /concordance/ὁ/genesis/. */
export const lemmaBookHref = (lemma: string, slug: string) => `${concordanceHref(lemma)}${slug}/`;

/** A lemma's letter: its first letter without accents or breathing, in capitals. */
export const letterOf = (lemma: string) => lemma.normalize("NFD")[0].toUpperCase();
/**
 * A letter's lemmas: /concordance/α/. No lemma is a bare letter (every Greek
 * word carries an accent or breathing), so these never meet a lemma's page;
 * concordancePages (web/concordance.ts) fails the build if one ever would.
 */
export const concordanceLetterHref = (letter: string) =>
  `${CONCORDANCE}${letter.toLowerCase().replace(/[^\p{L}\p{M}]/gu, encodeURIComponent)}/`;

/** The pronunciation guide. */
export const LISTEN = "/listen/";

/** The data page and the download: /data/, /data/gsb.sqlite.gz, /data/schema.sql, /data/gsb.txt. */
export const DATA = "/data/";

/** The MCP endpoint (src/lib/mcp.ts); a browser's GET gets the page on how to connect. */
export const MCP = "/mcp/";
/** The public API (src/lib/api.ts) and its OpenAPI description. */
export const API = "/api/v1/";
export const OPENAPI_JSON = "/api/v1/openapi.json";

/** The search page: /search/?q=κῆτος&kind=lemma, answered by the server. */
export const SEARCH = "/search/";
/** Verses per page of results. */
export const SEARCH_PAGE = 100;
export const searchHref = (q: string, kind: SearchKind, page = 1) =>
  `${SEARCH}?${new URLSearchParams({ q, kind, ...(page > 1 ? { page: String(page) } : {}) })}`;

/**
 * The council's review pages, rendered by the server: /review/<slug>/<chapter>/
 * and a verse's own, /review/<slug>/<chapter>/<verse>/ (/review/genesis/31/48a/).
 */
export const REVIEW = "/review/";
export const reviewBookHref = (slug: string) => `${REVIEW}${slug}/`;
export const reviewHref = (slug: string, label: string, verse?: string) =>
  `${REVIEW}${slug}/${label.toLowerCase()}/${verse === undefined ? "" : `${encodeURIComponent(verse)}/`}`;
