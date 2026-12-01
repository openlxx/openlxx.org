import { QueryArrayConfig, QueryArrayResult } from "pg";

interface Client {
    query: (config: QueryArrayConfig) => Promise<QueryArrayResult>;
}

export const insertVersionQuery = `-- name: InsertVersion :one

INSERT INTO versions (ref, number, text, author)
SELECT $1, coalesce(max(number), 0) + 1, $2, $3
FROM versions WHERE ref = $1
ON CONFLICT (ref, number) DO NOTHING
RETURNING number`;

export interface InsertVersionArgs {
    ref: string;
    text: string;
    author: number;
}

export interface InsertVersionRow {
    number: number;
}

export async function insertVersion(client: Client, args: InsertVersionArgs): Promise<InsertVersionRow | null> {
    const result = await client.query({
        text: insertVersionQuery,
        values: [args.ref, args.text, args.author],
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

export const newestVersionQuery = `-- name: NewestVersion :one
SELECT number, text FROM versions WHERE ref = $1 ORDER BY number DESC LIMIT 1`;

export interface NewestVersionArgs {
    ref: string;
}

export interface NewestVersionRow {
    number: number;
    text: string;
}

export async function newestVersion(client: Client, args: NewestVersionArgs): Promise<NewestVersionRow | null> {
    const result = await client.query({
        text: newestVersionQuery,
        values: [args.ref],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        number: row[0],
        text: row[1]
    };
}

export const listVersionsQuery = `-- name: ListVersions :many
SELECT v.ref, v.number, v.text, u.display_name AS author, v.created_at
FROM versions v
JOIN users u ON u.id = v.author
WHERE v.ref = ANY($1::text[])
ORDER BY v.ref, v.number`;

export interface ListVersionsArgs {
    refs: string[];
}

export interface ListVersionsRow {
    ref: string;
    number: number;
    text: string;
    author: string;
    createdAt: Date;
}

export async function listVersions(client: Client, args: ListVersionsArgs): Promise<ListVersionsRow[]> {
    const result = await client.query({
        text: listVersionsQuery,
        values: [args.refs],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            ref: row[0],
            number: row[1],
            text: row[2],
            author: row[3],
            createdAt: row[4]
        };
    });
}

