// Readable versions (#118): saving a verse's readable English never
// overwrites; it adds the next version. The table refuses UPDATE and DELETE
// (db/migrations, versions).

import { readableWords } from "./anchors.js";
import { parseFootnotes } from "./footnotes.js";
import {
  carryOver,
  coverage,
  type GreekWord,
  type Group,
  onWords,
  literalAlignment,
  storedGroups,
  type StoredGroup,
} from "./alignment.js";
import { inTransaction } from "./approvals.js";
import type { Db } from "./auth.js";
import {
  insertAlignment,
  insertVersion,
  listAlignment,
  listVersions,
  newestVersion,
} from "./queries/versions_sql.js";

export const MAX_VERSION = 2000;

/** A version's text as stored: Unix line ends, NFC, no space at either end. */
export const cleanVersion = (text: string): string =>
  text.replace(/\r\n?/g, "\n").trim().normalize("NFC");

/** Why cleaned text can't be saved, or null. */
export function versionProblem(text: string): string | null {
  if (!text) return "Write the verse before saving it.";
  if (text.length > MAX_VERSION)
    return `A version can be at most ${MAX_VERSION} characters; this one has ${text.length}.`;
  if (/[^\P{C}\n]/u.test(text))
    return "Remove unsupported control characters and save again. Only plain text and line breaks are allowed.";
  return parseFootnotes(text).problem;
}

/** A version's alignment as saved (#199): its groups, and whether they cover the verse. */
export interface VersionAlignment {
  readonly groups: readonly StoredGroup[];
  readonly aligned: boolean;
}

/** Groups as compared: Greek and readable words only. */
const sameGroups = (
  a: readonly { readonly greek: readonly number[]; readonly readable: readonly number[] }[],
  b: typeof a
) =>
  JSON.stringify(a.map((g) => [g.greek, g.readable])) ===
  JSON.stringify(b.map((g) => [g.greek, g.readable]));

/**
 * Saves TEXT, with its ALIGNMENT (none when not given), as the verse's next
 * version and returns its number, or, when both are the newest version's own,
 * that version's number with nothing saved. The alignment is written in the
 * same transaction: it is part of the version, and never changes after.
 * Two members saving at once both get a version: the one that loses the race
 * for a number takes the next.
 */
export const saveVersion = (
  db: Db,
  args: {
    readonly ref: string;
    readonly text: string;
    readonly author: number;
    readonly alignment?: VersionAlignment;
    /** Started from an AI suggestion (#260): shown in the version's history. */
    readonly fromAi?: boolean;
  }
): Promise<{ readonly number: number; readonly saved: boolean }> =>
  inTransaction(db, async (tx) => {
    const groups = args.alignment?.groups ?? [];
    for (let attempt = 0; attempt < 10; attempt++) {
      const newest = await newestVersion(tx, { ref: args.ref });
      if (newest?.text === args.text && newest.aligned === (args.alignment?.aligned ?? false)) {
        const rows = await listAlignment(tx, { refs: [args.ref] });
        if (
          sameGroups(
            rows.filter((r) => r.number === newest.number),
            groups
          )
        )
          return { number: newest.number, saved: false };
      }
      const row = await insertVersion(tx, {
        ref: args.ref,
        text: args.text,
        author: args.author,
        aligned: args.alignment?.aligned ?? false,
        fromAi: args.fromAi ?? false,
      });
      if (row) {
        if (groups.length)
          await insertAlignment(tx, {
            ref: args.ref,
            number: row.number,
            groups: JSON.stringify(groups),
          });
        return { number: row.number, saved: true };
      }
    }
    throw new Error(`Could not number a new version of ${args.ref}: too many saves at once.`);
  });

/** A verse as much as its alignment needs (ReviewItem in src/lib/site.ts). */
export interface AlignVerse {
  readonly ref: string;
  readonly words: readonly GreekWord[];
  readonly segments: readonly { readonly text: string; readonly ns: readonly number[] }[];
}

/** VERSE's Greek words (n) and, for TEXT, its readable word count: what an alignment covers. */
export const extent = (verse: AlignVerse, text: string) =>
  [verse.words.map((w) => w.n), readableWords(text).length] as const;

/** GROUPS of TEXT as saved: stored with their Greek and English, and whether they are complete. */
export function versionAlignment(
  verse: AlignVerse,
  text: string,
  groups: readonly Group[]
): VersionAlignment {
  const [ns, count] = extent(verse, text);
  return {
    groups: storedGroups(verse.words, text, groups),
    aligned: coverage(ns, count, groups).complete,
  };
}

/**
 * The draft alignment a new TEXT of VERSE starts with (#199, #156): carried
 * over from the version it was written from (FROM), when that one has an
 * alignment, else from the literal layer's segments. Changed words are left
 * unassigned.
 */
export async function draftAlignment(
  db: Db,
  verse: AlignVerse,
  text: string,
  from: number
): Promise<VersionAlignment> {
  // One after another: db may be a single client (#180).
  const versions = from ? await listVersions(db, { refs: [verse.ref] }) : [];
  const rows = from ? await listAlignment(db, { refs: [verse.ref] }) : [];
  const base = versions.find((v) => v.number === from);
  const groups = onWords(
    rows.filter((r) => r.number === from),
    verse.words.map((w) => w.n)
  );
  const source =
    base && groups.length ? { text: base.text, groups } : literalAlignment(verse.segments);
  return versionAlignment(verse, text, carryOver(source, text));
}
