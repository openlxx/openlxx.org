import { QueryArrayConfig, QueryArrayResult } from "pg";

interface Client {
    query: (config: QueryArrayConfig) => Promise<QueryArrayResult>;
}

export const countAttentionQuery = `-- name: CountAttention :one

SELECT count(*)::int AS items FROM attention WHERE user_id = $1`;

export interface CountAttentionArgs {
    userId: number;
}

export interface CountAttentionRow {
    items: number;
}

export async function countAttention(client: Client, args: CountAttentionArgs): Promise<CountAttentionRow | null> {
    const result = await client.query({
        text: countAttentionQuery,
        values: [args.userId],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        items: row[0]
    };
}

export const listAttentionQuery = `-- name: ListAttention :many
SELECT a.kind::text AS kind, a.ref::text AS ref, a.thread, a.number, a.approved,
       a.at::timestamptz AS at, t.layer, t.quote,
       coalesce(CASE WHEN a.kind = 'thread' THEN (
         SELECT string_agg(DISTINCT u.display_name, ', ') FROM comments m
         JOIN users u ON u.id = m.author
         WHERE m.thread = a.thread AND m.author <> a.user_id AND m.created_at > a.since
       ) ELSE (
         SELECT u.display_name FROM versions v JOIN users u ON u.id = v.author
         WHERE v.ref = a.ref AND v.number = a.number
       ) END, '')::text AS who,
       (SELECT count(*) FROM approvals p JOIN users u ON u.id = p.user_id
        WHERE u.active AND p.ref = a.ref AND p.number = a.number)::int AS approvals
FROM attention a
LEFT JOIN threads t ON t.id = a.thread
WHERE a.user_id = $1
ORDER BY a.kind, a.at DESC, a.ref`;

export interface ListAttentionArgs {
    userId: number;
}

export interface ListAttentionRow {
    kind: string;
    ref: string;
    thread: number;
    number: number | null;
    approved: number | null;
    at: Date;
    layer: string | null;
    quote: string | null;
    who: string;
    approvals: number;
}

export async function listAttention(client: Client, args: ListAttentionArgs): Promise<ListAttentionRow[]> {
    const result = await client.query({
        text: listAttentionQuery,
        values: [args.userId],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            kind: row[0],
            ref: row[1],
            thread: row[2],
            number: row[3],
            approved: row[4],
            at: row[5],
            layer: row[6],
            quote: row[7],
            who: row[8],
            approvals: row[9]
        };
    });
}

export const markThreadsReadQuery = `-- name: MarkThreadsRead :many
INSERT INTO thread_reads (user_id, thread)
SELECT $1, t.id FROM threads t WHERE t.ref = $2
ON CONFLICT (user_id, thread) DO UPDATE SET read_at = now()
RETURNING thread`;

export interface MarkThreadsReadArgs {
    userId: number;
    ref: string;
}

export interface MarkThreadsReadRow {
    thread: number;
}

export async function markThreadsRead(client: Client, args: MarkThreadsReadArgs): Promise<MarkThreadsReadRow[]> {
    const result = await client.query({
        text: markThreadsReadQuery,
        values: [args.userId, args.ref],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            thread: row[0]
        };
    });
}

