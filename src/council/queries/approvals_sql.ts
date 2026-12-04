import { QueryArrayConfig, QueryArrayResult } from "pg";

interface Client {
    query: (config: QueryArrayConfig) => Promise<QueryArrayResult>;
}

export const lockApprovalsQuery = `-- name: LockApprovals :exec

SELECT pg_advisory_xact_lock(hashtext('council approvals'))`;

export interface LockApprovalsRow {
    pgAdvisoryXactLock: string;
}

export async function lockApprovals(client: Client): Promise<void> {
    await client.query({
        text: lockApprovalsQuery,
        values: [],
        rowMode: "array"
    });
}

export const approveQuery = `-- name: Approve :one
INSERT INTO approvals (ref, number, user_id)
SELECT v.ref, v.number, $1 FROM versions v
WHERE v.ref = $2 AND v.number = $3 AND v.aligned
ON CONFLICT (ref, user_id) DO UPDATE SET number = excluded.number, created_at = now()
RETURNING number`;

export interface ApproveArgs {
    userId: number;
    ref: string;
    number: number;
}

export interface ApproveRow {
    number: number;
}

export async function approve(client: Client, args: ApproveArgs): Promise<ApproveRow | null> {
    const result = await client.query({
        text: approveQuery,
        values: [args.userId, args.ref, args.number],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        number: row[0]
    };
}

export const withdrawQuery = `-- name: Withdraw :exec
DELETE FROM approvals WHERE ref = $1 AND user_id = $2`;

export interface WithdrawArgs {
    ref: string;
    userId: number;
}

export async function withdraw(client: Client, args: WithdrawArgs): Promise<void> {
    await client.query({
        text: withdrawQuery,
        values: [args.ref, args.userId],
        rowMode: "array"
    });
}

export const recordUnanimousQuery = `-- name: RecordUnanimous :many
WITH members AS (
  SELECT count(*) AS n FROM users WHERE active
), tally AS (
  SELECT a.ref, a.number, count(*) AS approvals
  FROM approvals a
  JOIN users u ON u.id = a.user_id
  JOIN versions v ON v.ref = a.ref AND v.number = a.number AND v.aligned
  WHERE u.active AND ($1::text IS NULL OR a.ref = $1::text)
  GROUP BY a.ref, a.number
)
INSERT INTO acceptances (ref, number)
SELECT t.ref, t.number
FROM tally t, members m
WHERE t.approvals = m.n
  AND NOT EXISTS (
    SELECT 1
    FROM (SELECT c.number, c.forced_by FROM acceptances c WHERE c.ref = t.ref ORDER BY c.id DESC LIMIT 1) newest
    WHERE newest.number = t.number AND newest.forced_by IS NULL
  )
RETURNING ref, number`;

export interface RecordUnanimousArgs {
    ref: string | null;
}

export interface RecordUnanimousRow {
    ref: string;
    number: number;
}

export async function recordUnanimous(client: Client, args: RecordUnanimousArgs): Promise<RecordUnanimousRow[]> {
    const result = await client.query({
        text: recordUnanimousQuery,
        values: [args.ref],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            ref: row[0],
            number: row[1]
        };
    });
}

export const forceAcceptanceQuery = `-- name: ForceAcceptance :one
INSERT INTO acceptances (ref, number, forced_by, reason)
SELECT v.ref, v.number, $1, $2
FROM versions v
WHERE v.ref = $3 AND v.number = $4 AND v.aligned
  AND (SELECT c.number FROM acceptances c WHERE c.ref = v.ref ORDER BY c.id DESC LIMIT 1)
    IS DISTINCT FROM v.number
RETURNING number`;

export interface ForceAcceptanceArgs {
    forcedBy: number | null;
    reason: string | null;
    ref: string;
    number: number;
}

export interface ForceAcceptanceRow {
    number: number;
}

export async function forceAcceptance(client: Client, args: ForceAcceptanceArgs): Promise<ForceAcceptanceRow | null> {
    const result = await client.query({
        text: forceAcceptanceQuery,
        values: [args.forcedBy, args.reason, args.ref, args.number],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        number: row[0]
    };
}

export const listApprovalsQuery = `-- name: ListApprovals :many
SELECT a.ref, a.number, u.display_name AS member
FROM approvals a
JOIN users u ON u.id = a.user_id
WHERE u.active AND a.ref = ANY($1::text[])
ORDER BY a.ref, lower(u.display_name)`;

export interface ListApprovalsArgs {
    refs: string[];
}

export interface ListApprovalsRow {
    ref: string;
    number: number;
    member: string;
}

export async function listApprovals(client: Client, args: ListApprovalsArgs): Promise<ListApprovalsRow[]> {
    const result = await client.query({
        text: listApprovalsQuery,
        values: [args.refs],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            ref: row[0],
            number: row[1],
            member: row[2]
        };
    });
}

export const listAcceptedQuery = `-- name: ListAccepted :many
SELECT DISTINCT ON (a.ref) a.ref, a.number, u.display_name AS forced_by, a.reason, a.created_at
FROM acceptances a
LEFT JOIN users u ON u.id = a.forced_by
WHERE a.ref = ANY($1::text[])
ORDER BY a.ref, a.id DESC`;

export interface ListAcceptedArgs {
    refs: string[];
}

export interface ListAcceptedRow {
    ref: string;
    number: number;
    forcedBy: string | null;
    reason: string | null;
    createdAt: Date;
}

export async function listAccepted(client: Client, args: ListAcceptedArgs): Promise<ListAcceptedRow[]> {
    const result = await client.query({
        text: listAcceptedQuery,
        values: [args.refs],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            ref: row[0],
            number: row[1],
            forcedBy: row[2],
            reason: row[3],
            createdAt: row[4]
        };
    });
}

export const listActiveMembersQuery = `-- name: ListActiveMembers :many
SELECT display_name FROM users WHERE active ORDER BY lower(display_name)`;

export interface ListActiveMembersRow {
    displayName: string;
}

export async function listActiveMembers(client: Client): Promise<ListActiveMembersRow[]> {
    const result = await client.query({
        text: listActiveMembersQuery,
        values: [],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            displayName: row[0]
        };
    });
}

export const countWaitingQuery = `-- name: CountWaiting :many
WITH newest AS (
  SELECT DISTINCT ON (ref) ref, number FROM versions ORDER BY ref, number DESC
), accepted AS (
  SELECT DISTINCT ON (ref) ref, number FROM acceptances ORDER BY ref, id DESC
), open AS (
  SELECT n.ref, n.number
  FROM newest n
  LEFT JOIN accepted a ON a.ref = n.ref
  WHERE a.number IS DISTINCT FROM n.number
)
SELECT u.id, (
  SELECT count(*) FROM open o
  WHERE NOT EXISTS (
    SELECT 1 FROM approvals p WHERE p.user_id = u.id AND p.ref = o.ref AND p.number = o.number
  )
)::int AS waiting
FROM users u
WHERE u.active`;

export interface CountWaitingRow {
    id: number;
    waiting: number;
}

export async function countWaiting(client: Client): Promise<CountWaitingRow[]> {
    const result = await client.query({
        text: countWaitingQuery,
        values: [],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            id: row[0],
            waiting: row[1]
        };
    });
}

