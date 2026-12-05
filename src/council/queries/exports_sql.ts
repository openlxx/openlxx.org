import { QueryArrayConfig, QueryArrayResult } from "pg";

interface Client {
    query: (config: QueryArrayConfig) => Promise<QueryArrayResult>;
}

export const listAcceptedTextQuery = `-- name: ListAcceptedText :many

SELECT DISTINCT ON (a.ref) a.id, a.ref, a.number, a.reason, v.text, v.aligned
FROM acceptances a
JOIN versions v ON v.ref = a.ref AND v.number = a.number
WHERE a.ref = ANY($1::text[])
ORDER BY a.ref, a.id DESC`;

export interface ListAcceptedTextArgs {
    refs: string[];
}

export interface ListAcceptedTextRow {
    id: number;
    ref: string;
    number: number;
    reason: string | null;
    text: string;
    aligned: boolean;
}

export async function listAcceptedText(client: Client, args: ListAcceptedTextArgs): Promise<ListAcceptedTextRow[]> {
    const result = await client.query({
        text: listAcceptedTextQuery,
        values: [args.refs],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            id: row[0],
            ref: row[1],
            number: row[2],
            reason: row[3],
            text: row[4],
            aligned: row[5]
        };
    });
}

export const listResolvedCommentsQuery = `-- name: ListResolvedComments :many
SELECT t.id AS thread, t.ref, t.layer, t.first, t.quote, m.body
FROM threads t
JOIN comments m ON m.thread = t.id
WHERE t.ref = ANY($1::text[]) AND t.resolved_at IS NOT NULL
ORDER BY t.id, m.id`;

export interface ListResolvedCommentsArgs {
    refs: string[];
}

export interface ListResolvedCommentsRow {
    thread: number;
    ref: string;
    layer: string;
    first: number | null;
    quote: string;
    body: string;
}

export async function listResolvedComments(client: Client, args: ListResolvedCommentsArgs): Promise<ListResolvedCommentsRow[]> {
    const result = await client.query({
        text: listResolvedCommentsQuery,
        values: [args.refs],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            thread: row[0],
            ref: row[1],
            layer: row[2],
            first: row[3],
            quote: row[4],
            body: row[5]
        };
    });
}

export const markExportedQuery = `-- name: MarkExported :exec
INSERT INTO exports (book, acceptance) VALUES ($1, $2)
ON CONFLICT (book) DO UPDATE SET acceptance = excluded.acceptance, exported_at = now()`;

export interface MarkExportedArgs {
    book: string;
    acceptance: number;
}

export async function markExported(client: Client, args: MarkExportedArgs): Promise<void> {
    await client.query({
        text: markExportedQuery,
        values: [args.book, args.acceptance],
        rowMode: "array"
    });
}

export const listExportsQuery = `-- name: ListExports :many
SELECT e.book, e.exported_at,
       (SELECT count(*) FROM acceptances a
        WHERE a.id > e.acceptance AND a.ref LIKE e.book || '.%')::int AS newer
FROM exports e
ORDER BY e.book`;

export interface ListExportsRow {
    book: string;
    exportedAt: Date;
    newer: number;
}

export async function listExports(client: Client): Promise<ListExportsRow[]> {
    const result = await client.query({
        text: listExportsQuery,
        values: [],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            book: row[0],
            exportedAt: row[1],
            newer: row[2]
        };
    });
}

