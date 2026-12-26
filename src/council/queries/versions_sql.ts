import { QueryArrayConfig, QueryArrayResult } from "pg";

interface Client {
    query: (config: QueryArrayConfig) => Promise<QueryArrayResult>;
}

export const insertVersionQuery = `-- name: InsertVersion :one

INSERT INTO versions (ref, number, text, author, aligned, from_ai)
SELECT $1, coalesce(max(number), 0) + 1, $2, $3, $4,
       $5
FROM versions WHERE ref = $1
ON CONFLICT (ref, number) DO NOTHING
RETURNING number`;

export interface InsertVersionArgs {
    ref: string;
    text: string;
    author: number;
    aligned: boolean;
    fromAi: boolean;
}

export interface InsertVersionRow {
    number: number;
}

export async function insertVersion(client: Client, args: InsertVersionArgs): Promise<InsertVersionRow | null> {
    const result = await client.query({
        text: insertVersionQuery,
        values: [args.ref, args.text, args.author, args.aligned, args.fromAi],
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
SELECT number, text, aligned FROM versions WHERE ref = $1 ORDER BY number DESC LIMIT 1`;

export interface NewestVersionArgs {
    ref: string;
}

export interface NewestVersionRow {
    number: number;
    text: string;
    aligned: boolean;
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
        text: row[1],
        aligned: row[2]
    };
}

export const listVersionsQuery = `-- name: ListVersions :many
SELECT v.ref, v.number, v.text, u.display_name AS author, v.created_at, v.aligned, v.from_ai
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
    aligned: boolean;
    fromAi: boolean;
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
            createdAt: row[4],
            aligned: row[5],
            fromAi: row[6]
        };
    });
}

export const insertAlignmentQuery = `-- name: InsertAlignment :exec
INSERT INTO alignment_groups (ref, number, ord, greek, readable, lemmas, forms, english)
SELECT $1, $2, g.ord - 1,
       ARRAY(SELECT jsonb_array_elements_text(g.value->'greek')::double precision),
       ARRAY(SELECT jsonb_array_elements_text(g.value->'readable')::int),
       g.value->>'lemmas', g.value->>'forms', g.value->>'english'
FROM jsonb_array_elements($3::jsonb) WITH ORDINALITY AS g (value, ord)`;

export interface InsertAlignmentArgs {
    ref: string;
    number: number;
    groups: any;
}

export async function insertAlignment(client: Client, args: InsertAlignmentArgs): Promise<void> {
    await client.query({
        text: insertAlignmentQuery,
        values: [args.ref, args.number, args.groups],
        rowMode: "array"
    });
}

export const listAlignmentQuery = `-- name: ListAlignment :many
SELECT ref, number, greek, readable FROM alignment_groups
WHERE ref = ANY($1::text[])
ORDER BY ref, number, ord`;

export interface ListAlignmentArgs {
    refs: string[];
}

export interface ListAlignmentRow {
    ref: string;
    number: number;
    greek: number[];
    readable: number[];
}

export async function listAlignment(client: Client, args: ListAlignmentArgs): Promise<ListAlignmentRow[]> {
    const result = await client.query({
        text: listAlignmentQuery,
        values: [args.refs],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            ref: row[0],
            number: row[1],
            greek: row[2],
            readable: row[3]
        };
    });
}

export const listRenderingsQuery = `-- name: ListRenderings :many
SELECT g.lemmas::text AS lemmas, g.forms::text AS forms, g.english,
       count(DISTINCT g.ref)::int AS uses,
       (array_agg(DISTINCT g.ref ORDER BY g.ref))[1:5]::text[] AS refs
FROM alignment_groups g
JOIN versions v ON v.ref = g.ref AND v.number = g.number AND v.aligned
WHERE g.lemmas = ANY($1::text[]) AND g.ref <> $2
  AND g.number = (SELECT c.number FROM acceptances c WHERE c.ref = g.ref ORDER BY c.id DESC LIMIT 1)
GROUP BY g.lemmas, g.forms, g.english
ORDER BY count(DISTINCT g.ref) DESC, g.english`;

export interface ListRenderingsArgs {
    keys: string[];
    ref: string;
}

export interface ListRenderingsRow {
    lemmas: string;
    forms: string;
    english: string;
    uses: number;
    refs: string[];
}

export async function listRenderings(client: Client, args: ListRenderingsArgs): Promise<ListRenderingsRow[]> {
    const result = await client.query({
        text: listRenderingsQuery,
        values: [args.keys, args.ref],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            lemmas: row[0],
            forms: row[1],
            english: row[2],
            uses: row[3],
            refs: row[4]
        };
    });
}

