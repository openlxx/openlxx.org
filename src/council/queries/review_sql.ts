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

