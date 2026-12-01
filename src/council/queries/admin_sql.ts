import { QueryArrayConfig, QueryArrayResult } from "pg";

interface Client {
    query: (config: QueryArrayConfig) => Promise<QueryArrayResult>;
}

export const listMembersQuery = `-- name: ListMembers :many

SELECT id, display_name, role, active, last_seen_at
FROM users
ORDER BY active DESC, lower(display_name)`;

export interface ListMembersRow {
    id: number;
    displayName: string;
    role: string;
    active: boolean;
    lastSeenAt: Date | null;
}

export async function listMembers(client: Client): Promise<ListMembersRow[]> {
    const result = await client.query({
        text: listMembersQuery,
        values: [],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            id: row[0],
            displayName: row[1],
            role: row[2],
            active: row[3],
            lastSeenAt: row[4]
        };
    });
}

export const listPendingInvitesQuery = `-- name: ListPendingInvites :many
SELECT i.id, i.role, i.note, i.expires_at, u.display_name AS invited_by_name
FROM invites i
LEFT JOIN users u ON u.id = i.invited_by
WHERE i.used_at IS NULL AND i.expires_at > now()
ORDER BY i.created_at DESC`;

export interface ListPendingInvitesRow {
    id: number;
    role: string;
    note: string;
    expiresAt: Date;
    invitedByName: string | null;
}

export async function listPendingInvites(client: Client): Promise<ListPendingInvitesRow[]> {
    const result = await client.query({
        text: listPendingInvitesQuery,
        values: [],
        rowMode: "array"
    });
    return result.rows.map(row => {
        return {
            id: row[0],
            role: row[1],
            note: row[2],
            expiresAt: row[3],
            invitedByName: row[4]
        };
    });
}

export const revokeInviteQuery = `-- name: RevokeInvite :exec
DELETE FROM invites WHERE id = $1 AND used_at IS NULL`;

export interface RevokeInviteArgs {
    id: number;
}

export async function revokeInvite(client: Client, args: RevokeInviteArgs): Promise<void> {
    await client.query({
        text: revokeInviteQuery,
        values: [args.id],
        rowMode: "array"
    });
}

export const updateMemberQuery = `-- name: UpdateMember :one
WITH admins AS (
  SELECT id FROM users WHERE role = 'admin' AND active FOR UPDATE
), updated AS (
  UPDATE users u
  SET role = coalesce($1::text, u.role),
      active = coalesce($2::boolean, u.active)
  WHERE u.id = $3
    AND (
      (coalesce($1::text, u.role) = 'admin' AND coalesce($2::boolean, u.active))
      OR u.id NOT IN (SELECT id FROM admins)
      OR (SELECT count(*) FROM admins) > 1
    )
  RETURNING u.id, u.display_name, u.role, u.active
), ended AS (
  DELETE FROM sessions WHERE user_id IN (SELECT id FROM updated WHERE NOT active)
)
SELECT id, display_name, role, active FROM updated`;

export interface UpdateMemberArgs {
    role: string | null;
    active: boolean | null;
    id: number;
}

export interface UpdateMemberRow {
    id: number;
    displayName: string;
    role: string;
    active: boolean;
}

export async function updateMember(client: Client, args: UpdateMemberArgs): Promise<UpdateMemberRow | null> {
    const result = await client.query({
        text: updateMemberQuery,
        values: [args.role, args.active, args.id],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        id: row[0],
        displayName: row[1],
        role: row[2],
        active: row[3]
    };
}

export const getMemberQuery = `-- name: GetMember :one
SELECT id, display_name, role, active FROM users WHERE id = $1`;

export interface GetMemberArgs {
    id: number;
}

export interface GetMemberRow {
    id: number;
    displayName: string;
    role: string;
    active: boolean;
}

export async function getMember(client: Client, args: GetMemberArgs): Promise<GetMemberRow | null> {
    const result = await client.query({
        text: getMemberQuery,
        values: [args.id],
        rowMode: "array"
    });
    if (result.rows.length !== 1) {
        return null;
    }
    const row = result.rows[0];
    return {
        id: row[0],
        displayName: row[1],
        role: row[2],
        active: row[3]
    };
}

