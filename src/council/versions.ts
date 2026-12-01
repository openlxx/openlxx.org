// Readable versions (#118): saving a verse's readable English never
// overwrites; it adds the next version. The table refuses UPDATE and DELETE
// (db/migrations, versions).

import type { Db } from "./auth.js";
import { insertVersion, newestVersion } from "./queries/versions_sql.js";

export const MAX_VERSION = 2000;

/** A version's text as stored: Unix line ends, NFC, no space at either end. */
export const cleanVersion = (text: string): string =>
  text.replace(/\r\n?/g, "\n").trim().normalize("NFC");

/** Why cleaned text can't be saved, or null. */
export function versionProblem(text: string): string | null {
  if (!text) return "Write the verse before saving it.";
  if (text.length > MAX_VERSION)
    return `A version can be at most ${MAX_VERSION} characters; this one has ${text.length}.`;
  if (/[^\P{C}\n]/u.test(text)) return "A version can only have plain text and line breaks.";
  return null;
}

/**
 * Saves TEXT as the verse's next version and returns its number, or, when
 * TEXT is the newest version's own, that version's number with nothing saved.
 * Two members saving at once both get a version: the one that loses the race
 * for a number takes the next.
 */
export async function saveVersion(
  db: Db,
  args: { readonly ref: string; readonly text: string; readonly author: number }
): Promise<{ readonly number: number; readonly saved: boolean }> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const newest = await newestVersion(db, { ref: args.ref });
    if (newest?.text === args.text) return { number: newest.number, saved: false };
    const row = await insertVersion(db, args);
    if (row) return { number: row.number, saved: true };
  }
  throw new Error(`Could not number a new version of ${args.ref}: too many saves at once.`);
}
