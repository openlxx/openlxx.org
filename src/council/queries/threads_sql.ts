import { QueryArrayConfig, QueryArrayResult } from "pg";

interface Client {
    query: (config: QueryArrayConfig) => Promise<QueryArrayResult>;
}

export const createThreadQuery = `-- name: CreateThread :one

WITH thread AS (
  INSERT INTO threads (ref, layer, first, last, version, quote, creator)
  VALUES (
    $3, $4, $5, $6, $7,
    $8, $1
  )
  RETURNING id
)
INSERT INTO comments (thread, author, body)
SELECT id, $1, $2 FROM thread
RETURNING thread`;

export interface CreateThreadArgs {
    author: number;
    body: string;
    ref: string;
    layer: string;
    first: number | null;
    last: number | null;
    version: number | null;
    quote: string;
}

export interface CreateThreadRow {
    thread: number;
}

export async function createThread(client: Client, args: CreateThreadArgs): Promise<CreateThreadRow | null> {
    const result = await client.query({
        text: createThreadQuery,
        values: [args.author, args.body, args.ref, args.layer, args.first, args.last, args.version, args.quote],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        thread: row[0]
    };
}

export const addCommentQuery = `-- name: AddComment :one
INSERT INTO comments (thread, author, body)
SELECT t.id, $1, $2 FROM threads t
WHERE t.id = $3 AND t.ref = $4
RETURNING comments.id`;

export interface AddCommentArgs {
    author: number;
    body: string;
    thread: number;
    ref: string;
}

export interface AddCommentRow {
    id: number;
}

export async function addComment(client: Client, args: AddCommentArgs): Promise<AddCommentRow | null> {
    const result = await client.query({
        text: addCommentQuery,
        values: [args.author, args.body, args.thread, args.ref],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        id: row[0]
    };
}

export const setResolvedQuery = `-- name: SetResolved :one
UPDATE threads
SET resolved_at = CASE WHEN $1::integer IS NULL THEN NULL ELSE now() END,
    resolved_by = $1::integer
WHERE id = $2 AND ref = $3
RETURNING id`;

export interface SetResolvedArgs {
    by: number | null;
    thread: number;
    ref: string;
}

export interface SetResolvedRow {
    id: number;
}

export async function setResolved(client: Client, args: SetResolvedArgs): Promise<SetResolvedRow | null> {
    const result = await client.query({
        text: setResolvedQuery,
        values: [args.by, args.thread, args.ref],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        id: row[0]
    };
}

export const listThreadsQuery = `-- name: ListThreads :many
SELECT t.id, t.ref, t.layer, t.first, t.last, t.version, t.quote,
       c.display_name AS creator, t.created_at, t.resolved_at,
       r.display_name AS resolver
FROM threads t
JOIN users c ON c.id = t.creator
LEFT JOIN users r ON r.id = t.resolved_by
WHERE t.ref = ANY($1::text[])
ORDER BY t.id`;

export interface ListThreadsArgs {
    refs: string[];
}

export interface ListThreadsRow {
    id: number;
    ref: string;
    layer: string;
    first: number | null;
    last: number | null;
    version: number | null;
    quote: string;
    creator: string;
    createdAt: Date;
    resolvedAt: Date | null;
    resolver: string | null;
}

export async function listThreads(client: Client, args: ListThreadsArgs): Promise<ListThreadsRow[]> {
    const result = await client.query({
        text: listThreadsQuery,
        values: [args.refs],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            id: row[0],
            ref: row[1],
            layer: row[2],
            first: row[3],
            last: row[4],
            version: row[5],
            quote: row[6],
            creator: row[7],
            createdAt: row[8],
            resolvedAt: row[9],
            resolver: row[10]
        };
    });
}

export const listCommentsQuery = `-- name: ListComments :many
SELECT m.id, m.thread, u.display_name AS author, m.body, m.created_at
FROM comments m
JOIN threads t ON t.id = m.thread
JOIN users u ON u.id = m.author
WHERE t.ref = $1
ORDER BY m.id`;

export interface ListCommentsArgs {
    ref: string;
}

export interface ListCommentsRow {
    id: number;
    thread: number;
    author: string;
    body: string;
    createdAt: Date;
}

export async function listComments(client: Client, args: ListCommentsArgs): Promise<ListCommentsRow[]> {
    const result = await client.query({
        text: listCommentsQuery,
        values: [args.ref],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            id: row[0],
            thread: row[1],
            author: row[2],
            body: row[3],
            createdAt: row[4]
        };
    });
}

