// Approvals and acceptance (#119). A member approves a version and can
// withdraw; a version is accepted when every active member approves it, or
// when an admin forces it with a public reason. Acceptance is recorded
// (db/migrations, acceptances) when the last approval lands or a deactivation
// completes it, under one lock (LockApprovals), so no two changes racing can
// both miss it. Withdrawing, joining and reactivating never complete an
// acceptance, nor undo one.

import pg from "pg";
import type { Db } from "./auth.js";
import {
  approve as approveQuery,
  forceAcceptance,
  lockApprovals,
  recordUnanimous,
} from "./queries/approvals_sql.js";
import { updateMember, type UpdateMemberArgs } from "./queries/admin_sql.js";

export const MAX_REASON = 1000;

/**
 * The /read/ and /study/ chapters the server has looked up (src/lib/site.ts readHandler,
 * #123), by address: the refs each shows and its page with the accepted text,
 * or null to serve the prerendered file. In memory: the server is one process.
 */
export const readCache = new Map<
  string,
  { readonly refs: ReadonlySet<string>; readonly html: Promise<string | null> }
>();

/** Drops the cached chapters that show REF (null: every chapter), once an acceptance may be recorded. */
function forget<T>(ref: string | null, result: T): T {
  for (const [key, { refs }] of readCache) if (ref === null || refs.has(ref)) readCache.delete(key);
  return result;
}

/**
 * Runs FN in one transaction. On a pool, on a client of its own; on a client
 * (tests, already in a transaction), on that client.
 */
export async function inTransaction<T>(db: Db, fn: (tx: Db) => Promise<T>): Promise<T> {
  if (!(db instanceof pg.Pool)) return fn(db);
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Approves vNUMBER of REF for MEMBER; false when there is no such version. */
export const approve = (
  db: Db,
  args: { readonly ref: string; readonly number: number; readonly member: number }
): Promise<boolean> =>
  inTransaction(db, async (tx) => {
    await lockApprovals(tx);
    const row = await approveQuery(tx, { ref: args.ref, number: args.number, userId: args.member });
    if (row) await recordUnanimous(tx, { ref: args.ref });
    return row !== null;
  }).then((done) => forget(args.ref, done));

/** An admin accepts vNUMBER of REF without full approval; false when it is already accepted or missing. */
export const forceAccept = (
  db: Db,
  args: {
    readonly ref: string;
    readonly number: number;
    readonly admin: number;
    readonly reason: string;
  }
): Promise<boolean> =>
  inTransaction(db, async (tx) => {
    await lockApprovals(tx);
    const row = await forceAcceptance(tx, {
      ref: args.ref,
      number: args.number,
      forcedBy: args.admin,
      reason: args.reason,
    });
    return row !== null;
  }).then((done) => forget(args.ref, done));

/**
 * Changes a member (UpdateMember). Deactivating someone lowers the number of
 * approvals a version needs, so it can complete acceptances: they are
 * recorded in the same transaction. Their approvals stay, and count again if
 * they are reactivated.
 */
export const changeMember = (db: Db, args: UpdateMemberArgs) =>
  inTransaction(db, async (tx) => {
    await lockApprovals(tx);
    const row = await updateMember(tx, args);
    if (row && !row.active) await recordUnanimous(tx, { ref: null });
    return row;
  }).then((row) => forget(null, row));
