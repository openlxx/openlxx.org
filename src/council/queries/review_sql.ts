import { QueryArrayConfig, QueryArrayResult } from "pg";

interface Client {
    query: (config: QueryArrayConfig) => Promise<QueryArrayResult>;
}

export const countActiveMembersQuery = `-- name: CountActiveMembers :one

SELECT count(*)::integer AS members FROM users WHERE active`;

export interface CountActiveMembersRow {
    members: number;
}

export async function countActiveMembers(client: Client): Promise<CountActiveMembersRow | null> {
    const result = await client.query({
        text: countActiveMembersQuery,
        values: [],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        members: row[0]
    };
}

export const countProgressQuery = `-- name: CountProgress :many
WITH newest AS (
  SELECT DISTINCT ON (ref) ref, number FROM versions ORDER BY ref, number DESC
), accepted AS (
  SELECT DISTINCT ON (ref) ref, number FROM acceptances ORDER BY ref, id DESC
), verses AS (
  SELECT n.ref, a.number IS NOT DISTINCT FROM n.number AS accepted
  FROM newest n
  LEFT JOIN accepted a ON a.ref = n.ref
), open AS (
  SELECT ref, count(*) AS threads FROM threads WHERE resolved_at IS NULL GROUP BY ref
)
SELECT regexp_replace(coalesce(v.ref, o.ref), '\.[^.]*$', '')::text AS chapter,
       count(*) FILTER (WHERE v.accepted)::int AS accepted,
       count(*) FILTER (WHERE NOT v.accepted)::int AS in_review,
       coalesce(sum(o.threads), 0)::int AS threads
FROM verses v
FULL JOIN open o ON o.ref = v.ref
GROUP BY 1`;

export interface CountProgressRow {
    chapter: string;
    accepted: number;
    inReview: number;
    threads: number;
}

export async function countProgress(client: Client): Promise<CountProgressRow[]> {
    const result = await client.query({
        text: countProgressQuery,
        values: [],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            chapter: row[0],
            accepted: row[1],
            inReview: row[2],
            threads: row[3]
        };
    });
}

